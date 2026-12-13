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
function render(size, contentScale = 1) {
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
  return encodePng(size, size, out);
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
