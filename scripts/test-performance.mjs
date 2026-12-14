#!/usr/bin/env node
/**
 * Protección del presupuesto de rendimiento (revisión 2026-12-13,
 * tras el calentamiento en OnePlus 9 / Brave):
 * - La decisión adaptativa no oscila con FPS simulados.
 * - El CSS de modo ligero no impone backdrop-filter blur ni sombra
 *   a todos los elementos (causa raíz del bug de interfaz+calor).
 * - El canvas de fondo respeta DPR/FPS/partículas del presupuesto
 *   y no lleva filter blur CSS.
 */
import fs from 'node:fs';
import { importTs } from './ts-loader.mjs';

const budget = await importTs('utils/performanceBudget.ts');
const {
    adaptiveStep, initialAdaptiveState,
    BACKGROUND_MAX_DPR, BACKGROUND_FPS, BACKGROUND_FPS_LOW,
    BACKGROUND_MAX_PARTICLES, BACKGROUND_MAX_PARTICLES_LOW,
    ADAPTIVE_MIN_LOW_MS,
} = budget;

let failures = 0;
const check = (name, cond, detail = '') => {
    console.log(`  ${cond ? 'OK  ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!cond) failures++;
};

console.log('\n== PRESUPUESTO DE RENDIMIENTO ==');
check('DPR del fondo ≤ 1', BACKGROUND_MAX_DPR <= 1, `${BACKGROUND_MAX_DPR}`);
check('FPS fondo normal ≤ 24 y ligero ≤ 12',
    BACKGROUND_FPS <= 24 && BACKGROUND_FPS_LOW <= 12,
    `${BACKGROUND_FPS}/${BACKGROUND_FPS_LOW}`);
check('partículas acotadas (normal/ligero)',
    BACKGROUND_MAX_PARTICLES <= 60 && BACKGROUND_MAX_PARTICLES_LOW <= 20,
    `${BACKGROUND_MAX_PARTICLES}/${BACKGROUND_MAX_PARTICLES_LOW}`);

// Simulación: ventanas cada 8 s (2 s medición + 6 s pausa).
const runWindows = (medians, baselineMs = 1000 / 120) => {
    let state = initialAdaptiveState();
    const transitions = [];
    medians.forEach((median, i) => {
        const next = adaptiveStep(state, median, i * 8000, baselineMs);
        if (next.low !== state.low) transitions.push(i);
        state = next;
    });
    return { state, transitions };
};

// Dispositivo lento sostenido: entra una vez y se queda.
{
    const { state, transitions } = runWindows(Array(30).fill(40));
    check('lento sostenido: entra en ligero una sola vez',
        state.low && transitions.length === 1, `transiciones=${transitions}`);
}
// Dispositivo rápido: nunca entra.
{
    const { state, transitions } = runWindows(Array(30).fill(8));
    check('rápido sostenido: nunca entra en ligero',
        !state.low && transitions.length === 0);
}
// El ciclo que oscilaba: lento -> ligero -> rápido (por el propio
// ligero) -> antes salía y volvía a entrar. Ahora la estancia
// mínima y el umbral de salida lo impiden durante la ventana.
{
    const medians = [40, 40, 40, ...Array(6).fill(8), ...Array(10).fill(40)];
    const { transitions } = runWindows(medians);
    check('sin oscilación entra/sale con recuperación breve',
        transitions.length === 1, `transiciones=${transitions}`);
}
// Recuperación real y larga: sale tras la estancia mínima.
{
    const windowsNeeded = Math.ceil(ADAPTIVE_MIN_LOW_MS / 8000) + 4;
    const medians = [40, 40, 40, ...Array(windowsNeeded).fill(8)];
    const { state, transitions } = runWindows(medians);
    check('recuperación larga: sale de ligero una vez',
        !state.low && transitions.length === 2, `transiciones=${transitions}`);
}
// QA web 2026-12-13: un escritorio de 120 Hz limitado a 60 fps
// (mediana 16,7 ms) va fluido; entrar en ligero ahí es un falso
// positivo. Debe entrar solo al caer de ~50 fps sostenidos.
{
    const { state, transitions } = runWindows(Array(10).fill(16.7), 1000 / 120);
    check('120 Hz a 60 fps estables: no entra en ligero (sin falso positivo)',
        !state.low && transitions.length === 0, `transiciones=${transitions}`);
    const slow = runWindows(Array(10).fill(22), 1000 / 120);
    check('120 Hz cayendo a ~45 fps sostenidos: entra en ligero',
        slow.state.low && slow.transitions.length === 1, `transiciones=${slow.transitions}`);
}
// En pantalla de 60 Hz, mediana 16,7 ms es ir perfecto: ni entra
// ni se queda atrapado dentro (antes salir exigía <12 ms, imposible).
{
    const ok = runWindows(Array(10).fill(16.7), 1000 / 60);
    check('60 Hz a 60 fps: nunca entra en ligero', !ok.state.low);
    const windowsNeeded = Math.ceil(ADAPTIVE_MIN_LOW_MS / 8000) + 4;
    const recovered = runWindows(
        [40, 40, 40, ...Array(windowsNeeded).fill(16.7)], 1000 / 60);
    check('60 Hz recuperado: puede salir de ligero',
        !recovered.state.low && recovered.transitions.length === 2,
        `transiciones=${recovered.transitions}`);
}

// CSS del modo ligero: nada de imponer blur/sombra universales.
const css = fs.readFileSync(new URL('../index.css', import.meta.url), 'utf8');
const perfBlock = css.slice(css.indexOf('[data-perf="low"]'), css.indexOf('/* ===', css.indexOf('[data-perf="low"]')));
check('data-perf no impone backdrop-filter: blur',
    !/backdrop-filter:\s*blur/.test(perfBlock));
check('data-perf apaga backdrop-filter (none)',
    /backdrop-filter:\s*none\s*!important/.test(perfBlock));
check('data-perf no impone box-shadow a todo (*)',
    !/\[data-perf="low"\] \*[^}]*box-shadow/.test(perfBlock));
check('data-perf no pausa animaciones inline en el fotograma 0',
    !/animation-play-state:\s*paused/.test(perfBlock));
// Reposo: pausa solo bucles decorativos, nunca entradas finitas ni
// en modo ligero (donde ya están completadas/apagadas).
const idleBlock = css.slice(css.indexOf('[data-idle="true"]'), css.indexOf('}', css.indexOf('[data-idle="true"]')));
check('data-idle pausa bucles sin tocar entradas ni ligero',
    /animation-play-state:\s*paused/.test(idleBlock) &&
    !idleBlock.includes('.animate-in') &&
    idleBlock.includes(':not([data-perf="low"])'));

// Canvas de fondo: presupuesto aplicado y sin filter blur.
const bg = fs.readFileSync(new URL('../components/Background.tsx', import.meta.url), 'utf8');
check('Background usa el presupuesto (DPR/FPS/partículas)',
    bg.includes('BACKGROUND_MAX_DPR') &&
    bg.includes('BACKGROUND_FPS_LOW') &&
    bg.includes('BACKGROUND_MAX_PARTICLES_LOW'));
check('Background sin filter blur CSS sobre el canvas',
    !/filter:\s*theme\.blur/.test(bg));
check('activar ligero reinicia el canvas (performanceMode en deps)',
    /\[theme\.particleType, theme\.name, performanceMode\]/.test(bg));
check('canvas se para en reposo (data-idle) y reanuda al tocar',
    bg.includes("attributeFilter: ['data-idle']") &&
    /if \(stopped \|\| idle\) return;/.test(bg) &&
    bg.includes('idleObserver.disconnect()'));
const adaptive = fs.readFileSync(new URL('../hooks/useAdaptivePerformance.ts', import.meta.url), 'utf8');
check('adaptativo no mide en reposo (lectura falsa de sano)',
    adaptive.includes("document.documentElement.dataset.idle === 'true'"));
const app = fs.readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
check('mover el ratón despierta el reposo sin re-armar en activo',
    app.includes("window.addEventListener('pointermove', wakeOnMove") &&
    app.includes("if (root.hasAttribute('data-idle')) wake();"));

// Wake Lock: pantalla encendida solo al pasar el móvil (revelado y
// decisiones previas), nunca en setup/debate; se suelta al salir y
// se vuelve a pedir al volver a primer plano.
const wakeLock = fs.readFileSync(new URL('../hooks/useWakeLock.ts', import.meta.url), 'utf8');
check('wake lock solo en revelado/arquitecto/oráculo, no en reposo',
    /useWakeLock\(\s*gameState\.phase === 'revealing' \|\|\s*gameState\.phase === 'architect' \|\|\s*gameState\.phase === 'oracle'\s*\)/.test(app));
check('wake lock se suelta al limpiar y se re-pide al volver',
    wakeLock.includes("navigator.wakeLock.request('screen')") &&
    wakeLock.includes('current.release()') &&
    wakeLock.includes("document.addEventListener('visibilitychange', onVisibility)") &&
    wakeLock.includes('if (cancelled)'));

const audio = fs.readFileSync(new URL('../utils/audio.ts', import.meta.url), 'utf8');
const audioHook = fs.readFileSync(new URL('../hooks/useAudioSystem.ts', import.meta.url), 'utf8');
check('audio ambiental para en reposo y no arranca en data-idle',
    audio.includes('handleAudioIdle') &&
    audio.includes("document.documentElement.dataset.idle === 'true'") &&
    audioHook.includes("attributeFilter: ['data-idle']") &&
    audioHook.includes('idleObserver.disconnect()'));
const dialog = fs.readFileSync(new URL('../hooks/useDialog.ts', import.meta.url), 'utf8');
check('Escape solo cierra el diálogo superior de la pila',
    dialog.includes('const dialogStack') &&
    dialog.includes('if (!isTop()) return;') &&
    dialog.includes('dialogStack.splice(index, 1)'));

console.log(failures === 0 ? '\nRendimiento OK.' : `\n${failures} comprobación(es) FALLO.`);
process.exit(failures === 0 ? 0 : 1);
