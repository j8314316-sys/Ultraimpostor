// Genera los iconos PWA de Entrevelo (carta + velo + ojo entrevisto)
// sin dependencias: rasterizador mínimo + codificador PNG con zlib de Node.
// Los PNG/ICO resultantes van a public/ y no se versionan (ver .gitignore);
// se regeneran en cada `npm run build` / `npm run dev`.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'public');
mkdirSync(publicDir, { recursive: true });

// --- PNG encoder -----------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0; // filter: none
    rgba.copy(raw, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- Dibujo (coordenadas normalizadas 0..1, supersampling x3) --------------
function roundedRectDist(x, y, x0, y0, x1, y1, r) {
  const cx = Math.max(x0 + r, Math.min(x, x1 - r));
  const cy = Math.max(y0 + r, Math.min(y, y1 - r));
  return Math.hypot(x - cx, y - cy) - r;
}
function blend(dst, i, [r, g, b], a) {
  dst[i] = dst[i] * (1 - a) + r * a;
  dst[i + 1] = dst[i + 1] * (1 - a) + g * a;
  dst[i + 2] = dst[i + 2] * (1 - a) + b * a;
  dst[i + 3] = 255;
}
function renderRgba(size, contentScale = 1) {
  const SS = 3;
  const S = size * SS;
  const px = new Float32Array(S * S * 4);
  const gold = [232, 197, 116];
  const violet = [139, 92, 246];
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      // coordenadas del contenido (con escala para maskable safe-zone)
      const x = 0.5 + (i / S - 0.5) / contentScale;
      const y = 0.5 + (j / S - 0.5) / contentScale;
      const idx = (j * S + i) * 4;
      // fondo negro con resplandor violeta/dorado
      const glowV = Math.max(0, 1 - Math.hypot(x - 0.68, y - 0.34) * 1.6);
      const glowG = Math.max(0, 1 - Math.hypot(x - 0.2, y - 0.72) * 1.9);
      px[idx] = 4 + violet[0] * glowV * 0.16 + gold[0] * glowG * 0.1;
      px[idx + 1] = 4 + violet[1] * glowV * 0.16 + gold[1] * glowG * 0.08;
      px[idx + 2] = 8 + violet[2] * glowV * 0.2 + gold[2] * glowG * 0.05;
      px[idx + 3] = 255;

      // carta
      const card = roundedRectDist(x, y, 0.24, 0.13, 0.76, 0.87, 0.045);
      if (card < 0) blend(px, idx, [10, 10, 16], 0.92);
      if (Math.abs(card) < 0.006) blend(px, idx, gold, 0.95);
      const inner = roundedRectDist(x, y, 0.275, 0.165, 0.725, 0.835, 0.035);
      if (Math.abs(inner) < 0.0022) blend(px, idx, gold, 0.55);

      // ojo entrevisto (antes del velo, que lo cubre parcialmente)
      const ex = 0.585, ey = 0.4;
      const eyeD = Math.hypot((x - ex) / 0.115, (y - ey) / 0.062);
      if (eyeD < 1) blend(px, idx, [226, 220, 240], 0.96);
      const irisD = Math.hypot(x - ex, y - ey);
      if (irisD < 0.045) blend(px, idx, violet, 0.98);
      if (irisD < 0.02) blend(px, idx, [5, 5, 10], 1);
      if (Math.hypot(x - (ex - 0.014), y - (ey - 0.016)) < 0.008) blend(px, idx, [255, 255, 255], 0.95);
      if (Math.abs(eyeD - 1) < 0.06) blend(px, idx, [20, 16, 28], 0.8);

      // velo diagonal translúcido con pliegues
      const veilEdge = 0.98 - y * 0.62; // x del borde del velo a esta altura
      if (x > veilEdge - 0.34 && card < 0.02) {
        const fold = 0.5 + 0.5 * Math.sin((x + y * 0.62) * 46);
        blend(px, idx, [38, 34, 48], 0.42 + fold * 0.16);
      }
      if (Math.abs(x - (veilEdge - 0.34)) < 0.004 && card < 0) blend(px, idx, [200, 190, 220], 0.35);
    }
  }
  // downsample
  const out = Buffer.alloc(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const o = (j * size + i) * 4;
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let dj = 0; dj < SS; dj++)
          for (let di = 0; di < SS; di++)
            sum += px[((j * SS + dj) * S + i * SS + di) * 4 + c];
        out[o + c] = Math.round(sum / (SS * SS));
      }
    }
  }
  return out;
}
function render(size, contentScale = 1) {
  return encodePng(size, size, renderRgba(size, contentScale));
}

// --- Splash de iOS (apple-touch-startup-image) ------------------------------
// Safari ignora el splash del manifest: sin estas imágenes la PWA
// instalada en iOS arranca con un fogonazo blanco. iOS solo usa la
// imagen cuyo tamaño coincide exactamente con el dispositivo (media
// query en index.html); las demás ni se descargan. No van al
// precache (globIgnores en vite.config): iOS las cachea al instalar.
// Composición: icono grande centrado sobre el negro del manifest,
// con el borde del cuadrado difuminado para que el resplandor del
// icono no recorte contra el fondo.
const SPLASH_SIZES = [
  [1290, 2796], // iPhone 14/15/16 Pro Max (430×932 @3)
  [1179, 2556], // iPhone 14/15/16 Pro (393×852 @3)
  [1284, 2778], // iPhone 12/13 Pro Max (428×926 @3)
  [1170, 2532], // iPhone 12/13/14 (390×844 @3)
  [1125, 2436], // iPhone X/XS/11 Pro (375×812 @3)
  [1242, 2688], // iPhone XS Max/11 Pro Max (414×896 @3)
  [828, 1792],  // iPhone XR/11 (414×896 @2)
  [1242, 2208], // iPhone 8 Plus (414×736 @3)
  [750, 1334],  // iPhone SE 2/3, 8 (375×667 @2)
  [640, 1136],  // iPhone SE 1 (320×568 @2)
];
function renderSplash(width, height, icon, iconSize) {
  const out = Buffer.alloc(width * height * 4);
  const bg = [4, 4, 8];
  const draw = Math.round(width * 0.66);
  const x0 = Math.round((width - draw) / 2);
  const y0 = Math.round((height - draw) / 2);
  const feather = Math.max(8, draw * 0.04);
  const sample = (u, v, c) => {
    const fx = Math.min(iconSize - 1.001, Math.max(0, u * iconSize - 0.5));
    const fy = Math.min(iconSize - 1.001, Math.max(0, v * iconSize - 0.5));
    const ix = Math.floor(fx), iy = Math.floor(fy);
    const tx = fx - ix, ty = fy - iy;
    const p = (dx, dy) => icon[((iy + dy) * iconSize + ix + dx) * 4 + c];
    return p(0, 0) * (1 - tx) * (1 - ty) + p(1, 0) * tx * (1 - ty) +
      p(0, 1) * (1 - tx) * ty + p(1, 1) * tx * ty;
  };
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const o = (j * width + i) * 4;
      const lx = i - x0, ly = j - y0;
      let r = bg[0], g = bg[1], b = bg[2];
      if (lx >= 0 && lx < draw && ly >= 0 && ly < draw) {
        const edge = Math.min(lx, ly, draw - 1 - lx, draw - 1 - ly);
        const a = Math.min(1, Math.max(0, edge / feather));
        const u = (lx + 0.5) / draw, v = (ly + 0.5) / draw;
        r = bg[0] * (1 - a) + sample(u, v, 0) * a;
        g = bg[1] * (1 - a) + sample(u, v, 1) * a;
        b = bg[2] * (1 - a) + sample(u, v, 2) * a;
      }
      out[o] = Math.round(r);
      out[o + 1] = Math.round(g);
      out[o + 2] = Math.round(b);
      out[o + 3] = 255;
    }
  }
  return encodePng(width, height, out);
}

const files = [
  ['icon-512.png', render(512)],
  ['icon-192.png', render(192)],
  ['apple-touch-icon.png', render(180)],
  ['icon-maskable-512.png', render(512, 0.8)],
];
for (const [name, data] of files) {
  writeFileSync(join(publicDir, name), data);
  console.log(`public/${name} (${data.length} bytes)`);
}
// favicon.ico con PNG embebido de 64px
const favPng = render(64);
const ico = Buffer.alloc(6 + 16);
ico.writeUInt16LE(0, 0); ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4);
ico[6] = 64; ico[7] = 64; ico[8] = 0; ico[9] = 0;
ico.writeUInt16LE(1, 10); ico.writeUInt16LE(32, 12);
ico.writeUInt32LE(favPng.length, 14); ico.writeUInt32LE(22, 18);
writeFileSync(join(publicDir, 'favicon.ico'), Buffer.concat([ico, favPng]));
console.log(`public/favicon.ico (${22 + favPng.length} bytes)`);

// Splash iOS: un solo render grande del icono, compuesto por tamaño.
const splashIcon = renderRgba(1024);
for (const [w, h] of SPLASH_SIZES) {
  const data = renderSplash(w, h, splashIcon, 1024);
  writeFileSync(join(publicDir, `splash-${w}x${h}.png`), data);
  console.log(`public/splash-${w}x${h}.png (${data.length} bytes)`);
}
