#!/usr/bin/env node
/**
 * Contraste de temas (tercera oleada de revisión).
 *
 * Calcula el ratio WCAG de text/sub/accent sobre la tarjeta
 * efectiva (cardBg translúcida sobre cada parada del fondo,
 * quedándose con la peor) para los 28 temas de constants.ts.
 * Exige AA para texto normal (≥4,5:1) en text/sub y ≥3:1 en
 * accent (etiquetas grandes/negrita y elementos gráficos).
 * Si un color nuevo rompe el ratio, este test lo caza antes
 * de que llegue a la mesa.
 */
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../constants.ts', import.meta.url), 'utf8');
const themes = [...source.matchAll(/^    (\w+): \{([\s\S]*?)^    \},?$/gm)];

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.substr(i, 2), 16));
const luminance = (c) => {
    const v = c
        .map((x) => x / 255)
        .map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
};
const ratio = (a, b) => {
    const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
};

let failures = 0;
let checked = 0;
console.log('\n== CONTRASTE DE TEMAS ==');
for (const [, name, body] of themes) {
    const get = (key) => {
        const m = body.match(new RegExp(`${key}:\\s*"([^"]+)"`));
        return m ? m[1] : null;
    };
    const [bg, card, text, sub, accent] = ['bg', 'cardBg', 'text', 'sub', 'accent'].map(get);
    if (!text || !sub || !accent || !bg) continue;
    const stops = (bg.match(/#[0-9a-fA-F]{6}/g) || []).map(rgb);
    const cm = (card || '').match(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/);
    const effective = cm
        ? stops.map((st) => [
              Number(cm[1]) * Number(cm[4]) + st[0] * (1 - Number(cm[4])),
              Number(cm[2]) * Number(cm[4]) + st[1] * (1 - Number(cm[4])),
              Number(cm[3]) * Number(cm[4]) + st[2] * (1 - Number(cm[4])),
          ])
        : stops;
    const worst = (fg) => Math.min(...effective.map((e) => ratio(rgb(fg), e)));
    const cases = [
        ['text', worst(text), 4.5],
        ['sub', worst(sub), 4.5],
        ['accent', worst(accent), 3.0],
    ];
    checked++;
    for (const [label, value, min] of cases) {
        if (value < min) {
            failures++;
            console.log(`  FALLO ${name} ${label}: ${value.toFixed(2)}:1 < ${min}:1`);
        }
    }
}
console.log(`  ${failures === 0 ? 'OK  ' : 'FALLO'} ${checked} temas con text/sub ≥4,5:1 y accent ≥3:1`);
if (failures > 0) process.exit(1);
