// Genera los iconos PWA de Entrevelo: el velo circular con el ojo
// dorado entrevisto, elegido por Jose el 2026-12-16 (propuesta 2
// «velo» de las sugerencias de icono; imagen de referencia generada
// fuera del repo). Se recrea proceduralmente, sin dependencias:
// rasterizador mínimo + codificador PNG con zlib de Node, igual que
// el icono anterior (carta + velo + ojo). Así el script regenera
// todo en cada `npm run build` / `npm run dev` sin versionar
// binarios (los PNG/ICO de public/ están en .gitignore) y el motivo
// sale nítido a cualquier tamaño.
//
// Composición por destino:
// - icon-512 / icon-192 / apple-touch (purpose any): el círculo del
//   velo aprovecha todo el lienzo, tangente a los bordes, sobre
//   negro (el background_color del manifest).
// - icon-maskable-512: el círculo ocupa el 80 % central (zona
//   segura maskable) y el negro rellena hasta los bordes sin
//   costuras, para que cualquier recorte (círculo, squircle) lo
//   deje entero.
// - favicon.ico (64/32/16): variante simplificada y más cerrada
//   (ojo más grande, bordes más gruesos, sin pliegues ni rayos)
//   para que el ojo se lea a 16 px.
// - splash-*.png de iOS: icono centrado sobre negro.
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
    chunk('IDAT', deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- Dibujo del velo (coordenadas del motivo 0..1) -------------------------
// El círculo del velo tiene centro (0.5, 0.5) y radio 0.5 en el
// espacio del motivo; `scale` es la fracción del lienzo que ocupa
// su diámetro (1 = tangente a los bordes, 0.8 = zona segura).
const clamp01 = v => Math.min(1, Math.max(0, v));
const smoothstep = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const mixColor = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// Semiancho de la abertura del velo a cada altura: nace en el ápice
// superior y se abre hacia abajo, como en la imagen de referencia.
const APEX_Y = 0.035;
function openingHalfWidth(y) {
  const t = clamp01((y - APEX_Y) / (1.02 - APEX_Y));
  return Math.min(0.36, 0.438 * Math.pow(t, 1.93));
}
function openingSlope(y) {
  const t = clamp01((y - APEX_Y) / (1.02 - APEX_Y));
  return (0.438 * 1.93 * Math.pow(t, 0.93)) / (1.02 - APEX_Y);
}

// Parámetros que solo dependen de la fila, calculados una vez por
// fila: el generador corre en cada build y no debe tardar segundos.
function rowParams(y) {
  return {
    y,
    w: openingHalfWidth(y),
    slope: openingSlope(y),
    veil: mixColor([27, 31, 50], [7, 8, 15], smoothstep(0.05, 0.95, y)),
    opening: mixColor([10, 10, 18], [3, 3, 7], smoothstep(0.1, 0.9, y)),
    foldFade: smoothstep(0.18, 0.38, y) * (1 - smoothstep(0.82, 0.98, y)),
    foldBend: 0.05 * Math.pow(Math.max(0, y - 0.3), 2),
    vignette: smoothstep(0.78, 1, y) * 0.55,
    // El ribete se afina hacia el ápice para que nazca en punta,
    // como en la referencia, y no en dos puntas romas.
    apexTaper: 0.25 + 0.75 * smoothstep(APEX_Y, APEX_Y + 0.14, y),
  };
}
const FOLDS = [[0.07, 0.025, 0.62], [0.15, 0.04, 0.54], [0.24, 0.055, 0.46]];

function shadeMotif(x, row, favicon) {
  const { y, w } = row;
  // Fuera del círculo: negro del manifest, sin halos.
  const dx = x - 0.5;
  const dy = y - 0.5;
  const r = Math.hypot(dx, dy);
  if (r > 0.5) return [0, 0, 0];

  const adx = Math.abs(dx);
  const inOpening = adx < w;

  // Base: velo azul marino con degradado vertical; la abertura es
  // casi negra con resplandor cálido alrededor del ojo.
  let col = inOpening ? [...row.opening] : [...row.veil];

  // Pliegues del telón: bandas oscuras curvas paralelas al borde
  // de la abertura (fuera en el favicon, donde solo ensuciarían).
  if (!favicon && !inOpening && row.foldFade > 0) {
    for (const [offset, width, alpha] of FOLDS) {
      const d = Math.abs(adx - (w + offset + row.foldBend));
      if (d < width * 3) {
        const a = alpha * row.foldFade * Math.exp(-(d * d) / (2 * width * width));
        col = mixColor(col, [4, 5, 10], a);
      }
    }
  }

  // Ojo entrevisto, centrado en la abertura.
  const eyeCy = 0.505;
  const eyeHw = favicon ? 0.185 : 0.125;
  const eyeHh = favicon ? 0.098 : 0.062;
  const eyeDx = dx / eyeHw;
  const eyeHalfH = Math.abs(eyeDx) < 1 ? eyeHh * Math.pow(1 - eyeDx * eyeDx, 0.62) : 0;
  const eyeDy = Math.abs(y - eyeCy);
  const inEye = Math.abs(eyeDx) < 1 && eyeDy < eyeHalfH;

  // Resplandor cálido del ojo sobre la abertura y los rayos que
  // caen desde él entre los bordes del velo.
  const eyeDist = Math.hypot(dx, y - eyeCy);
  const glow = eyeDist < 0.55 ? Math.exp(-(eyeDist * eyeDist) / (2 * 0.17 * 0.17)) : 0;
  col = mixColor(col, [122, 84, 32], glow * 0.4);
  if (!favicon && inOpening && y > eyeCy + 0.03) {
    const angle = Math.atan2(dx, y - eyeCy);
    if (Math.abs(angle) < 0.95) {
      const stripe = Math.pow(0.5 + 0.5 * Math.cos(angle * 36), 6);
      const a = stripe * 0.32 * Math.exp(-eyeDist * 2.1) * smoothstep(0.03, 0.1, y - eyeCy);
      col = mixColor(col, [232, 197, 116], a);
    }
  }

  // Interior del ojo: oscuro con luz cálida; pupila vertical clara.
  if (inEye) {
    col = mixColor([16, 12, 8], [58, 40, 16], glow);
    const pupil = Math.hypot(dx / (favicon ? 0.026 : 0.017), (y - eyeCy) / (favicon ? 0.062 : 0.047));
    if (pupil < 1) col = mixColor([255, 214, 110], [255, 250, 205], 1 - pupil);
  }

  // Bordes dorados: contorno del ojo y ribetes del velo. El dorado
  // brilla más cerca del ojo, como en la referencia.
  const gold = mixColor([198, 152, 74], [255, 224, 150], glow);
  const eyeEdge = Math.abs(eyeDy - eyeHalfH);
  const eyeStroke = favicon ? 0.02 : 0.013;
  if (Math.abs(eyeDx) < 1.06 && eyeEdge < eyeStroke) {
    col = mixColor(col, gold, smoothstep(eyeStroke, eyeStroke * 0.35, eyeEdge));
  }
  const edgeDist = Math.abs(adx - w) / Math.sqrt(1 + row.slope * row.slope);
  const edgeStroke = (favicon ? 0.02 : 0.011) * row.apexTaper;
  if (y > APEX_Y && edgeDist < edgeStroke) {
    col = mixColor(col, gold, smoothstep(edgeStroke, edgeStroke * 0.35, edgeDist));
  }

  // Viñeta inferior y filo del círculo apenas más claro que el
  // negro, para que el círculo se lea sobre fondos oscuros.
  col = mixColor(col, [2, 2, 5], row.vignette);
  col = mixColor(col, [44, 48, 70], smoothstep(0.492, 0.5, r) * 0.5);
  return col;
}

function renderMaster(size, { scale = 1, favicon = false, ss = 2 } = {}) {
  const SS = ss; // supersampling
  const S = size * SS;
  const px = new Float32Array(S * S * 4);
  for (let j = 0; j < S; j++) {
    const y = 0.5 + ((j + 0.5) / S - 0.5) / scale;
    const row = rowParams(y);
    for (let i = 0; i < S; i++) {
      const x = 0.5 + ((i + 0.5) / S - 0.5) / scale;
      const [r, g, b] = shadeMotif(x, row, favicon);
      const idx = (j * S + i) * 4;
      px[idx] = r;
      px[idx + 1] = g;
      px[idx + 2] = b;
      px[idx + 3] = 255;
    }
  }
  return downsample(px, S, size);
}

// Reducción por media de área (de un buffer cuadrado flotante o
// de bytes a otro tamaño cuadrado menor).
function downsample(src, srcSize, dstSize) {
  const out = Buffer.alloc(dstSize * dstSize * 4);
  const ratio = srcSize / dstSize;
  for (let j = 0; j < dstSize; j++) {
    const y0 = j * ratio;
    const y1 = y0 + ratio;
    for (let i = 0; i < dstSize; i++) {
      const x0 = i * ratio;
      const x1 = x0 + ratio;
      const o = (j * dstSize + i) * 4;
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        let area = 0;
        for (let sy = Math.floor(y0); sy < Math.ceil(y1); sy++) {
          const wy = Math.min(y1, sy + 1) - Math.max(y0, sy);
          for (let sx = Math.floor(x0); sx < Math.ceil(x1); sx++) {
            const wx = Math.min(x1, sx + 1) - Math.max(x0, sx);
            sum += src[(sy * srcSize + sx) * 4 + c] * wx * wy;
            area += wx * wy;
          }
        }
        out[o + c] = Math.round(sum / area);
      }
    }
  }
  return out;
}
const resize = (rgba, from, to) => (from === to ? rgba : downsample(rgba, from, to));

// --- Splash de iOS (apple-touch-startup-image) ------------------------------
// Safari ignora el splash del manifest: sin estas imágenes la PWA
// instalada en iOS arranca con un fogonazo blanco. iOS solo usa la
// imagen cuyo tamaño coincide exactamente con el dispositivo (media
// query en index.html); las demás ni se descargan. No van al
// precache (globIgnores en vite.config): iOS las cachea al instalar.
// Composición: el círculo del velo grande centrado sobre el negro
// del manifest; como el fondo del icono ya es ese negro, no hay
// costura que difuminar.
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
  for (let p = 0; p < width * height; p++) out[p * 4 + 3] = 255; // negro opaco
  const draw = Math.round(width * 0.78);
  const x0 = Math.round((width - draw) / 2);
  const y0 = Math.round((height - draw) / 2);
  // Mapas bilineales por eje, calculados una vez (esto corre en
  // cada build para 10 tamaños de splash).
  const axis = new Array(draw);
  for (let i = 0; i < draw; i++) {
    const f = Math.min(iconSize - 1.001, Math.max(0, ((i + 0.5) / draw) * iconSize - 0.5));
    const idx = Math.floor(f);
    axis[i] = [idx, f - idx];
  }
  for (let j = 0; j < draw; j++) {
    const [iy, ty] = axis[j];
    const rowA = iy * iconSize;
    const rowB = (iy + 1) * iconSize;
    for (let i = 0; i < draw; i++) {
      const [ix, tx] = axis[i];
      const o = ((y0 + j) * width + x0 + i) * 4;
      const p00 = (rowA + ix) * 4;
      const p10 = p00 + 4;
      const p01 = (rowB + ix) * 4;
      const p11 = p01 + 4;
      for (let c = 0; c < 3; c++) {
        out[o + c] = Math.round(
          icon[p00 + c] * (1 - tx) * (1 - ty) + icon[p10 + c] * tx * (1 - ty) +
          icon[p01 + c] * (1 - tx) * ty + icon[p11 + c] * tx * ty,
        );
      }
    }
  }
  return encodePng(width, height, out);
}

// Un maestro por variante; el resto son reducciones suyas. El
// maestro «any» va a 1024 sin supersampling: la reducción por
// media de área a 512/192/180 ya antialiasa, y el splash lo usa
// casi a tamaño real. Así el generador no añade segundos al build.
const masterAny = renderMaster(1024, { ss: 1 });
const masterMaskable = renderMaster(512, { scale: 0.8 });
// Favicon algo más cerrado que el icono: el círculo rebasa el
// lienzo y el ojo gana presencia a 16-32 px.
const masterFavicon = renderMaster(256, { scale: 1.08, favicon: true });

const files = [
  ['icon-512.png', encodePng(512, 512, resize(masterAny, 1024, 512))],
  ['icon-192.png', encodePng(192, 192, resize(masterAny, 1024, 192))],
  ['apple-touch-icon.png', encodePng(180, 180, resize(masterAny, 1024, 180))],
  ['icon-maskable-512.png', encodePng(512, 512, masterMaskable)],
];
for (const [name, data] of files) {
  writeFileSync(join(publicDir, name), data);
  console.log(`public/${name} (${data.length} bytes)`);
}

// favicon.ico con PNG embebidos de 64, 32 y 16 px (variante
// simplificada, para que el ojo se lea en la pestaña).
const favSizes = [64, 32, 16];
const favPngs = favSizes.map(s => encodePng(s, s, resize(masterFavicon, 256, s)));
const icoHeader = Buffer.alloc(6 + 16 * favSizes.length);
icoHeader.writeUInt16LE(0, 0);
icoHeader.writeUInt16LE(1, 2);
icoHeader.writeUInt16LE(favSizes.length, 4);
let icoOffset = icoHeader.length;
favSizes.forEach((s, i) => {
  const e = 6 + 16 * i;
  icoHeader[e] = s;
  icoHeader[e + 1] = s;
  icoHeader[e + 2] = 0;
  icoHeader[e + 3] = 0;
  icoHeader.writeUInt16LE(1, e + 4);
  icoHeader.writeUInt16LE(32, e + 6);
  icoHeader.writeUInt32LE(favPngs[i].length, e + 8);
  icoHeader.writeUInt32LE(icoOffset, e + 12);
  icoOffset += favPngs[i].length;
});
const ico = Buffer.concat([icoHeader, ...favPngs]);
writeFileSync(join(publicDir, 'favicon.ico'), ico);
console.log(`public/favicon.ico (${ico.length} bytes)`);

// Splash iOS desde el maestro «any».
for (const [w, h] of SPLASH_SIZES) {
  const data = renderSplash(w, h, masterAny, 1024);
  writeFileSync(join(publicDir, `splash-${w}x${h}.png`), data);
  console.log(`public/splash-${w}x${h}.png (${data.length} bytes)`);
}
