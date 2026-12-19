#!/usr/bin/env node
/**
 * Contraste de temas (tercera oleada de revisión).
 *
 * Calcula el ratio WCAG de text/sub/accent sobre la tarjeta
 * efectiva (cardBg translúcida sobre cada parada del fondo,
 * quedándose con la peor) para los 29 temas de constants.ts.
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
// los 29 temas (antes withAlpha(cardBg,'F5') volvía blanco sólido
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
    console.log(`  ${surfaceFailures === 0 ? 'OK  ' : 'FALLO'} cardSurface e inkOnBackground AA en los 29 temas`);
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

// Tarjetas de jugador teñidas según el tema (decisión de Jose
// 2026-12-15): réplica de tintedPlayerColor (utils/color.ts) para
// exigir por aritmética, en los 29 temas y los 12 colores, que el
// nombre se lee (≥4,85:1 con readableOn), que ningún jugador se
// confunde con otro (distancia CIELAB ≥12 entre cualquier par) ni
// se funde con el fondo (≥18 contra cualquier parada), y que el
// tinte de verdad depende del tema (el mismo jugador cambia entre
// un tema pastel y uno terminal). Si cambia la fórmula en
// color.ts, hay que cambiarla aquí: la guarda de abajo exige que
// las constantes clave sigan presentes en la fuente.
{
    const colorSource = readFileSync(join(root, 'utils/color.ts'), 'utf8');
    const formulaMarkers = [
        'export const tintedPlayerColor',
        'Math.min(0.68, Math.max(0.55, 0.50 + 0.30 * accentHsl.s))',
        'Math.min(0.82, Math.max(0.56, 0.52 + 0.28 * accentHsl.s))',
        '(((slot * 6) % 9) - 4) * 0.022',
        'hueGap < 22',
        '>= 4.85',
    ];
    let tintFailures = 0;
    for (const marker of formulaMarkers) {
        if (!colorSource.includes(marker)) {
            tintFailures++;
            console.log(`  FALLO tintedPlayerColor sin «${marker}»: actualiza la réplica de test-contrast`);
        }
    }

    const rgbToHsl = (c) => {
        const [rn, gn, bn] = c.map((v) => v / 255);
        const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
        const l = (max + min) / 2;
        if (max === min) return { h: 0, s: 0, l };
        const d = max - min;
        const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        let h;
        if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
        else if (max === gn) h = ((bn - rn) / d + 2) * 60;
        else h = ((rn - gn) / d + 4) * 60;
        return { h, s, l };
    };
    const hslToRgb = (h, s, l) => {
        const c = (1 - Math.abs(2 * l - 1)) * s;
        const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
        const m = l - c / 2;
        const seg = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
            : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
        return seg.map((v) => Math.round((v + m) * 255));
    };
    const lab = (c) => {
        const f = (v) => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        const [r, g, b] = c.map(f);
        const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
        const y = r * 0.2126 + g * 0.7152 + b * 0.0722;
        const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
        const g3 = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
        const [fx, fy, fz] = [g3(x), g3(y), g3(z)];
        return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
    };
    const deltaE = (a, b) => {
        const [la, lb] = [lab(a), lab(b)];
        return Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]);
    };
    const tinted = (theme, baseHex, slot) => {
        const light = luminance(rgb(theme.text)) < 0.18;
        const accentHsl = rgbToHsl(rgb(theme.accent));
        const baseHsl = rgbToHsl(rgb(baseHex));
        let s = light
            ? Math.min(0.68, Math.max(0.55, 0.50 + 0.30 * accentHsl.s))
            : Math.min(0.82, Math.max(0.56, 0.52 + 0.28 * accentHsl.s));
        s *= 0.88 + 0.18 * baseHsl.s;
        let l = (light ? 0.67 : 0.55)
            + (baseHsl.l - 0.55) * 0.55
            + (((slot * 6) % 9) - 4) * 0.022;
        const hueGap = Math.min(
            Math.abs(baseHsl.h - accentHsl.h),
            360 - Math.abs(baseHsl.h - accentHsl.h)
        );
        if (accentHsl.s > 0.4 && hueGap < 22) {
            l += (1 - hueGap / 22) * (light ? -0.09 : 0.08);
        }
        l = Math.min(0.84, Math.max(0.34, l));
        s = Math.min(0.95, Math.max(0.3, s));
        let c = hslToRgb(baseHsl.h, s, l);
        for (let i = 0; i < 5; i++) {
            if (Math.max(ratio([0, 0, 0], c), ratio([255, 255, 255], c)) >= 4.85) break;
            l += luminance(c) > 0.183 ? 0.02 : -0.02;
            c = hslToRgb(baseHsl.h, s, Math.min(0.86, Math.max(0.32, l)));
        }
        return c;
    };

    const byTheme = new Map();
    for (const [, name, body] of themes) {
        const get = (key) => (body.match(new RegExp(`${key}:\\s*"([^"]+)"`)) || [])[1];
        const [bg, accent, text] = ['bg', 'accent', 'text'].map(get);
        if (!bg || !accent || !text) continue;
        const cols = playerColors.map((base, slot) => tinted({ accent, text }, base, slot));
        byTheme.set(name, cols);
        const stops = (bg.match(/#[0-9a-fA-F]{6}/g) || []).map(rgb);
        cols.forEach((c, slot) => {
            const nameRatio = Math.max(ratio([0, 0, 0], c), ratio([255, 255, 255], c));
            if (nameRatio < 4.85) {
                tintFailures++;
                console.log(`  FALLO ${name} jugador ${slot}: nombre ${nameRatio.toFixed(2)}:1 < 4,85:1`);
            }
            // Distintivo de posición: velo blanco 35 % si la tinta es
            // negra, negro 25 % si es blanca; el número también AA.
            const inkBlack = ratio([0, 0, 0], c) >= ratio([255, 255, 255], c);
            const badge = c.map((v) => inkBlack ? v * 0.65 + 255 * 0.35 : v * 0.75);
            const badgeRatio = ratio(inkBlack ? [0, 0, 0] : [255, 255, 255], badge);
            if (badgeRatio < 4.5) {
                tintFailures++;
                console.log(`  FALLO ${name} jugador ${slot}: distintivo ${badgeRatio.toFixed(2)}:1 < 4,5:1`);
            }
            for (const stop of stops) {
                if (deltaE(c, stop) < 18) {
                    tintFailures++;
                    console.log(`  FALLO ${name} jugador ${slot}: ΔE ${deltaE(c, stop).toFixed(1)} contra el fondo < 18`);
                }
            }
        });
        for (let i = 0; i < cols.length; i++) {
            for (let j = i + 1; j < cols.length; j++) {
                if (deltaE(cols[i], cols[j]) < 12) {
                    tintFailures++;
                    console.log(`  FALLO ${name} jugadores ${i}/${j}: ΔE ${deltaE(cols[i], cols[j]).toFixed(1)} < 12, se confunden`);
                }
            }
        }
    }
    // Inicial del jugador como texto sobre la tarjeta (carta
    // swipe): readableInkOnCard mezcla el tinte hacia theme.text
    // hasta AA contra la peor parada efectiva; sin eso el pastel
    // caía a ~1,1:1 en temas claros.
    const inkOnCard = (theme, c) => {
        const stops = (theme.bg.match(/#[0-9a-fA-F]{6}/g) || []).map(rgb);
        const cm = (theme.cardBg || '').match(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/);
        const effective = cm
            ? stops.map((st) => [1, 2, 3].map((i) => Number(cm[i]) * Number(cm[4]) + st[i - 1] * (1 - Number(cm[4]))))
            : stops;
        const text = rgb(theme.text);
        let ink = [...c];
        for (let i = 0; i < 24; i++) {
            if (Math.min(...effective.map((e) => ratio(ink, e))) >= 4.65) return ink;
            ink = ink.map((v, k) => v + (text[k] - v) * 0.12);
        }
        return text;
    };
    for (const [, name, body] of themes) {
        const get = (key) => (body.match(new RegExp(`${key}:\\s*"([^"]+)"`)) || [])[1];
        const [bg, cardBg, accent, text] = ['bg', 'cardBg', 'accent', 'text'].map(get);
        if (!bg || !accent || !text) continue;
        const stops = (bg.match(/#[0-9a-fA-F]{6}/g) || []).map(rgb);
        const cm = (cardBg || '').match(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/);
        const effective = cm
            ? stops.map((st) => [1, 2, 3].map((i) => Number(cm[i]) * Number(cm[4]) + st[i - 1] * (1 - Number(cm[4]))))
            : stops;
        playerColors.forEach((base, slot) => {
            const ink = inkOnCard({ bg, cardBg, text }, tinted({ accent, text }, base, slot));
            const worst = Math.min(...effective.map((e) => ratio(ink, e)));
            if (worst < 4.5) {
                tintFailures++;
                console.log(`  FALLO ${name} jugador ${slot}: inicial swipe ${worst.toFixed(2)}:1 < 4,5:1`);
            }
        });
    }
    // El tinte depende del tema: pastel frente a terminal no pueden
    // dar el mismo color para el mismo jugador.
    const pastel = byTheme.get('silk_soul');
    const terminal = byTheme.get('terminal84');
    if (!pastel || !terminal || pastel.every((c, i) => deltaE(c, terminal[i]) < 10)) {
        tintFailures++;
        console.log('  FALLO el tinte no depende del tema (Alma de Seda ≈ Terminal 1984)');
    }
    console.log(`  ${tintFailures === 0 ? 'OK  ' : 'FALLO'} tarjetas teñidas: nombre ≥4,85:1, ΔE entre jugadores ≥12 y contra el fondo ≥18 en los 29 temas`);
    failures += tintFailures;
}

if (failures > 0) process.exit(1);
