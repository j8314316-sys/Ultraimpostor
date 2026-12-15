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
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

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

// Texto sobre acento y sobre colores de jugador: readableOn elige
// negro o blanco; el mejor de los dos debe superar AA (≥4,5:1).
const readableRatio = (bgHex) => Math.max(ratio([0, 0, 0], rgb(bgHex)), ratio([255, 255, 255], rgb(bgHex)));
let onFailures = 0;
for (const [, name, body] of themes) {
    const accent = (body.match(/accent:\s*"([^"]+)"/) || [])[1];
    if (accent && readableRatio(accent) < 4.5) {
        onFailures++;
        console.log(`  FALLO ${name} texto sobre accent: ${readableRatio(accent).toFixed(2)}:1 < 4,5:1`);
    }
}
const playerColors = [...source.matchAll(/PLAYER_COLORS = \[([\s\S]*?)\];/g)]
    .flatMap((m) => [...m[1].matchAll(/#[0-9a-fA-F]{6}/g)].map((x) => x[0]));
for (const color of playerColors) {
    if (readableRatio(color) < 4.5) {
        onFailures++;
        console.log(`  FALLO color de jugador ${color}: ${readableRatio(color).toFixed(2)}:1 < 4,5:1`);
    }
}
console.log(`  ${onFailures === 0 ? 'OK  ' : 'FALLO'} texto sobre accent y ${playerColors.length} colores de jugador ≥4,5:1 con readableOn`);
failures += onFailures;

// Guardia estática: cardBg/border son rgba() y bg puede ser
// degradado; pegar un sufijo hex (`${theme.cardBg}F5`) produce un
// color inválido que el navegador descarta. Debe usarse withAlpha.
const root = new URL('..', import.meta.url).pathname;
const walk = (dir) => readdirSync(dir).flatMap((entry) => {
    if (entry === 'node_modules' || entry === 'dist' || entry === '.git') return [];
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
});
const badSuffix = /\$\{(?:theme|tConfig)\.(?:cardBg|border|bg)\}[0-9A-Fa-f]{2}/;
let suffixFailures = 0;
for (const file of walk(root).filter((f) => /\.(tsx?|jsx?)$/.test(f))) {
    const text = readFileSync(file, 'utf8');
    if (badSuffix.test(text)) {
        suffixFailures++;
        console.log(`  FALLO sufijo hex sobre color no-hex en ${file.replace(root, '')}: usa withAlpha`);
    }
}
console.log(`  ${suffixFailures === 0 ? 'OK  ' : 'FALLO'} sin sufijos hex sobre cardBg/border/bg (withAlpha en su lugar)`);
failures += suffixFailures;

// Caja «PALABRA CIVIL» del Oráculo en carta y badges NUEVO (noche
// 2026-12-14): blanco fijo sobre black/20 daba 1,7:1 en temas claros
// y blanco sobre emerald/red-500, 2,5/3,8:1 a 11 px. La caja usa
// colores de tema (validados arriba en los 28) y los badges, el 700
// (5,5/6,5:1 con blanco).
{
    const role = readFileSync(join(root, 'components/RoleContent.tsx'), 'utf8');
    const setup = readFileSync(join(root, 'components/views/SetupView.tsx'), 'utf8');
    const tabs = readFileSync(join(root, 'components/GameModeWithTabs.tsx'), 'utf8');
    const ok = !role.includes('bg-black/20') &&
        role.includes('PALABRA CIVIL') &&
        setup.includes('bg-emerald-700 text-white') &&
        tabs.includes('bg-red-700 text-white') &&
        !setup.includes('bg-emerald-500 text-white') &&
        !tabs.includes('bg-red-500 text-white');
    console.log(`  ${ok ? 'OK  ' : 'FALLO'} Oráculo en carta con colores de tema y badges NUEVO AA`);
    if (!ok) failures++;
}

// Superficie opaca y tinta sobre fondo (auditoría en vivo
// 2026-12-15): cardSurface compone cardBg sobre la primera parada
// del fondo; text/sub deben cumplir AA sobre esa composición en
// los 28 temas (antes withAlpha(cardBg,'F5') volvía blanco sólido
// el cristal de Aura/Deep Space: blanco sobre blanco). Y la tinta
// de cabecera ajustada por inkOnBackground debe llegar a 4,5:1
// contra la primera parada (Jardín de Cristal estaba a 1,05:1).
{
    let surfaceFailures = 0;
    const inkAdjusted = (theme, color, min = 4.5) => {
        const stops = (theme.bg.match(/#[0-9a-fA-F]{6}/g) || []).map(rgb);
        const stop = stops[0];
        let c = rgb(color).map(Number);
        const ratioStop = (x) => ratio(x, stop);
        if (ratioStop(c) >= min) return c;
        const target = luminance(stop) < 0.18 ? 255 : 0;
        for (let i = 0; i < 40; i++) {
            c = c.map(v => v + (target - v) * 0.14);
            if (ratioStop(c) >= min) break;
        }
        return c;
    };
    for (const [, name, body] of themes) {
        const get = (key) => (body.match(new RegExp(`${key}:\\s*"([^"]+)"`)) || [])[1];
        const [bg, card, text, sub] = ['bg', 'cardBg', 'text', 'sub'].map(get);
        if (!bg || !text || !sub) continue;
        const stop = rgb((bg.match(/#[0-9a-fA-F]{6}/g) || [])[0]);
        const cm = (card || '').match(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/);
        const surface = cm
            ? [1, 2, 3].map(i => Number(cm[i]) * Number(cm[4]) + stop[i - 1] * (1 - Number(cm[4])))
            : stop;
        for (const [label, fg] of [['text', text], ['sub', sub]]) {
            const value = ratio(rgb(fg), surface);
            if (value < 4.5) {
                surfaceFailures++;
                console.log(`  FALLO ${name} ${label} sobre cardSurface: ${value.toFixed(2)}:1 < 4,5:1`);
            }
        }
        const inkRatio = ratio(inkAdjusted({ bg }, sub), stop);
        if (inkRatio < 4.5) {
            surfaceFailures++;
            console.log(`  FALLO ${name} tinta de cabecera sobre fondo: ${inkRatio.toFixed(2)}:1 < 4,5:1`);
        }
    }
    console.log(`  ${surfaceFailures === 0 ? 'OK  ' : 'FALLO'} cardSurface e inkOnBackground AA en los 28 temas`);
    failures += surfaceFailures;

    // Ningún panel puede volver a subir el alfa del cristal.
    let alphaFailures = 0;
    for (const file of walk(root).filter((f) => /\.(tsx?|jsx?)$/.test(f) && !f.endsWith('utils/color.ts'))) {
        const text = readFileSync(file, 'utf8');
        if (/withAlpha\(theme\.cardBg/.test(text)) {
            alphaFailures++;
            console.log(`  FALLO withAlpha(theme.cardBg) en ${file.replace(root, '')}: usa cardSurface`);
        }
    }
    console.log(`  ${alphaFailures === 0 ? 'OK  ' : 'FALLO'} sin withAlpha sobre cardBg (cardSurface en su lugar)`);
    failures += alphaFailures;
}

if (failures > 0) process.exit(1);
