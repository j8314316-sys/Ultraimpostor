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
    adaptiveStep, adaptivePauseMs, initialAdaptiveState,
    BACKGROUND_MAX_DPR, BACKGROUND_FPS,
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
check('FPS fondo normal ≤ 24 (en ligero no anima)',
    BACKGROUND_FPS <= 24, `${BACKGROUND_FPS}`);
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
    bg.includes('BACKGROUND_FPS') &&
    bg.includes('BACKGROUND_MAX_PARTICLES_LOW'));
check('en ligero el canvas es un fotograma estático, sin bucle',
    bg.includes('prefersReducedMotion() || liveRef.current.performanceMode') &&
    !bg.includes('BACKGROUND_FPS_LOW'));
check('aura sin willChange permanente en los blobs',
    !bg.includes("willChange: 'transform'"));
check('Background sin filter blur CSS sobre el canvas',
    !/filter:\s*theme\.blur/.test(bg));
check('activar ligero reinicia el canvas (performanceMode en deps)',
    /\[theme\.particleType, theme\.name, performanceMode, reducedMotion\]/.test(bg));
check('canvas se para en reposo (data-idle) y reanuda al tocar',
    bg.includes("attributeFilter: ['data-idle']") &&
    /if \(stopped \|\| idle\) return;/.test(bg) &&
    bg.includes('idleObserver.disconnect()'));
check('pausa adaptativa: backoff sano y espera en ligero',
    adaptivePauseMs(initialAdaptiveState(), 0, 0) === 6000 &&
    adaptivePauseMs(initialAdaptiveState(), 4, 0) === 60000 &&
    adaptivePauseMs({ low: true, slowWindows: 0, fastWindows: 0, lowSince: 0 }, 0, 0) === 30000 &&
    adaptivePauseMs({ low: true, slowWindows: 0, fastWindows: 0, lowSince: 0 }, 0, 120000) === 15000);
const adaptive = fs.readFileSync(new URL('../hooks/useAdaptivePerformance.ts', import.meta.url), 'utf8');
check('ligero: resplandores con fundido por máscara, no formas sólidas',
    fs.readFileSync(new URL('../index.css', import.meta.url), 'utf8')
        .includes('[data-perf="low"] [class*="blur-"]:not([class*="backdrop-blur"])') &&
    fs.readFileSync(new URL('../index.css', import.meta.url), 'utf8')
        .includes('mask-image: radial-gradient(ellipse closest-side, #000 35%, transparent 72%)') &&
    fs.readFileSync(new URL('../index.css', import.meta.url), 'utf8')
        .includes('[data-perf="low"] [class*="drop-shadow"]') &&
    fs.readFileSync(new URL('../index.css', import.meta.url), 'utf8')
        .includes('[data-perf="low"] [class*="mix-blend-"]'));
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
check('wake lock en revelado/arquitecto/oráculo/reparto, no en setup',
    /useWakeLock\(\s*gameState\.phase === 'revealing' \|\|\s*gameState\.phase === 'architect' \|\|\s*gameState\.phase === 'oracle' \|\|[\s\S]*?isShuffling\s*\)/.test(app));
check('wake lock se suelta al limpiar y se re-pide al volver',
    wakeLock.includes("navigator.wakeLock.request('screen')") &&
    wakeLock.includes('current.release()') &&
    wakeLock.includes("document.addEventListener('visibilitychange', onVisibility)") &&
    wakeLock.includes('if (cancelled || expired || sentinel)'));
// Sin guarda de petición en vuelo, un bloqueo/desbloqueo rápido
// dejaba un sentinel huérfano con la pantalla encendida en reposo.
check('wake lock sin petición duplicada en vuelo (sin huérfanos)',
    wakeLock.includes('let requesting = false') &&
    wakeLock.includes('sentinel || requesting'));
// Revisión general 2026-12-19: abandonado a mitad de reparto, el
// bloqueo caduca a los 10 min sin tocar y un toque lo re-pide.
check('wake lock caduca sin tocar y se re-pide con actividad',
    wakeLock.includes('WAKE_LOCK_IDLE_RELEASE_MS = 10 * 60 * 1000') &&
    wakeLock.includes('expired = true') &&
    wakeLock.includes("window.addEventListener('pointerdown', onActivity") &&
    wakeLock.includes('if (cancelled || expired || sentinel)'));

const audio = fs.readFileSync(new URL('../utils/audio.ts', import.meta.url), 'utf8');
const audioHook = fs.readFileSync(new URL('../hooks/useAudioSystem.ts', import.meta.url), 'utf8');
check('audio ambiental para en reposo y no arranca en data-idle',
    audio.includes('handleAudioIdle') &&
    audio.includes("document.documentElement.dataset.idle === 'true'") &&
    audioHook.includes("attributeFilter: ['data-idle']") &&
    audioHook.includes('idleObserver.disconnect()'));
check('AudioContext se suspende en reposo tras el fundido, cancelable',
    audio.includes('idleSuspendEpoch') &&
    audio.includes('epoch !== idleSuspendEpoch') &&
    audio.includes("document.documentElement.dataset.idle !== 'true'"));
// Un efecto que vence con el móvil bloqueado no se encola: sonaría
// caducado al desbloquear. Y el estado 'interrupted' de iOS también
// se reanuda; un contexto cerrado se recrea.
check('efecto de sonido oculto se descarta, no suena al volver',
    audio.includes("if (typeof document !== 'undefined' && document.hidden) return;") &&
    audio.includes('performance.now() - startedAt < 400'));
check('audio reanuda interrupted y recrea contexto cerrado',
    audio.includes("!== 'running' && document.visibilityState === 'visible'") &&
    audio.includes("=== 'closed'"));
// El efecto del impostor en curso se cancela al ocultar: la
// sacudida/partículas congeladas se reanudaban al desbloquear en
// manos de la siguiente persona aunque la carta ya estuviera tapada.
const effects = fs.readFileSync(new URL('../utils/effects.ts', import.meta.url), 'utf8');
check('efecto en curso se cancela en segundo plano (confetti y shake)',
    effects.includes('loadedConfetti?.reset()') &&
    effects.includes("window.addEventListener('pagehide', cancelEffects)") &&
    effects.includes('window.clearTimeout(shakeTimeout)'));
const dialog = fs.readFileSync(new URL('../hooks/useDialog.ts', import.meta.url), 'utf8');
check('Escape solo cierra el diálogo superior de la pila',
    dialog.includes('const dialogStack') &&
    dialog.includes('if (!isTop()) return;') &&
    dialog.includes('dialogStack.splice(index, 1)'));


// --- Bloque 3 mañana 2026-12-14: arranque, fuentes, clases muertas ---
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// Motor de progresión fuera del arranque: import dinámico, precarga
// en revelado y manualChunks solo para motor/definiciones.
const useProg = read('hooks/useProgression.ts');
check('progresión: sin import estático del motor',
    !/from '\.\.\/utils\/progression\/engine'/.test(useProg) &&
    useProg.includes("await import('../utils/progression/engine')"));
check('progresión: precarga exportada y llamada en revelado',
    useProg.includes('export const preloadProgressionEngine') &&
    app.includes('preloadProgressionEngine()'));
const viteCfg = read('vite.config.ts');
check('manualChunks no fuerza chunk de progresión (arrastraba compartidos al preload)',
    !viteCfg.includes("return 'feature-progression'"));
check('progresión por defecto estable (memo de insignias)',
    useProg.includes('defaultProgressionsRef'));

// Fuentes solo woff2: nada de CSS de fontsource (emitía .woff muertos).
const indexTsx = read('index.tsx');
const fontsCss = read('fonts.css');
check('fuentes: index.tsx sin CSS de @fontsource, con fonts.css',
    !indexTsx.includes('@fontsource/') && indexTsx.includes("import './fonts.css'"));
check('fuentes: 37 @font-face y solo woff2',
    (fontsCss.match(/@font-face/g) || []).length === 37 &&
    !/\.woff'/.test(fontsCss) && !fontsCss.includes("format('woff')"));

// Arranque de useGameState: claves de pares perezosas y ajustes una vez.
const useGame = read('hooks/useGameState.ts');
check('CANONICAL_PAIR_KEYS perezoso (no al cargar el módulo)',
    useGame.includes('getCanonicalPairKeys') &&
    !/const CANONICAL_PAIR_KEYS/.test(useGame));
check('loadInitialSettings se ejecuta una sola vez en el arranque',
    (useGame.match(/loadInitialSettings\(\)/g) || []).length === 1 &&
    useGame.includes('settings: initialSettings'));

// Memo de setup con identidad de props estable.
check('PlayerCardPremium y ProgressionBadge con memo',
    read('components/PlayerCardPremium.tsx').includes('memo(({') &&
    read('components/progression/ProgressionBadge.tsx').includes('memo(({'));
const setup = read('components/views/SetupView.tsx');
check('handleMovePlayer/handleModeToggle con useCallback',
    setup.includes('const handleMovePlayer = useCallback') &&
    setup.includes('const handleModeToggle = useCallback'));
check('sin pulse-slow infinito sobre degradados enormes de setup',
    !setup.includes("animation: 'pulse-slow"));

// Clases animate-*/glitch-* usadas = definidas (global, Tailwind por
// defecto o <style> del mismo archivo). Las muertas continuas se
// retiraron; impostor-shake quedó finita.
{
    const tailwindDefaults = new Set(['animate-spin', 'animate-ping', 'animate-pulse', 'animate-bounce']);
    const globalCss = css + read('index.html');
    const walk = (dir) => fs.readdirSync(new URL(`../${dir}`, import.meta.url), { withFileTypes: true })
        .flatMap(e => e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]);
    const files = [...walk('components'), 'App.tsx'].filter(f => f.endsWith('.tsx'));
    const dead = [];
    for (const f of files) {
        const src = read(f);
        const used = new Set(src.match(/\b(?:animate-[a-z0-9-]+|glitch-[a-z0-9-]+)\b/g) || []);
        for (const cls of used) {
            if (tailwindDefaults.has(cls)) continue;
            if (globalCss.includes(`.${cls}`) || src.includes(`.${cls} {`) || src.includes(`.${cls}{`)) continue;
            dead.push(`${f}:${cls}`);
        }
    }
    check('sin clases animate-*/glitch-* muertas', dead.length === 0, dead.join(', '));
}
check('impostor-shake finita y apagada en modo ligero',
    /\.animate-impostor-shake \{ animation: entrevelo-impostor-shake 350ms ease-in-out 1; \}/.test(css) &&
    css.includes('[data-perf="low"] .animate-impostor-shake'));

// --- Bloque extra mañana 2026-12-14: cadena eager de categorías ---
// El catálogo completo (categoryCatalog + extensiones + stubs) solo
// entra por import dinámico; categories.ts es el registro ligero.
{
    const walkAll = (dir) => fs.readdirSync(new URL(`../${dir}`, import.meta.url), { withFileTypes: true })
        .flatMap(e => e.isDirectory() ? walkAll(`${dir}/${e.name}`) : [`${dir}/${e.name}`]);
    const srcFiles = [...walkAll('components'), ...walkAll('hooks'), ...walkAll('utils'),
        'App.tsx', 'index.tsx', 'categories.ts', 'categoryManifest.ts', 'constants.ts']
        .filter(f => /\.tsx?$/.test(f));
    const staticDataImports = [];
    for (const f of srcFiles) {
        const src = read(f);
        // Import estático (no `import type`, no dinámico) de los datos.
        for (const m of src.matchAll(/^import\s+(?!type\b)[^;]*?from\s+'([^']+)'/gm)) {
            if (/categoryCatalog|customCategories|stubCategoryExpansions/.test(m[1])) {
                staticDataImports.push(`${f} -> ${m[1]}`);
            }
        }
    }
    check('catálogo: ningún import estático de los datos fuera del chunk diferido',
        staticDataImports.length === 0, staticDataImports.join(', '));
    const registry = read('categories.ts');
    check('catálogo: categories.ts ligero (manifiesto + import dinámico)',
        registry.includes("from './categoryManifest'") &&
        registry.includes("import('./categoryCatalog')") &&
        !registry.includes('BASE_CATEGORIES'));
    check('manualChunks no fuerza chunk de categorías (arrastraba categoryId al preload)',
        !viteCfg.includes("return 'data-categories'"));
    check('catálogo: precarga en reposo y en revelado',
        (app.match(/preloadCategoryCatalog\(\)/g) || []).length >= 2 &&
        app.includes('requestIdleCallback'));
    check('catálogo: generar y reanudar esperan a la carga (sin generar vacío)',
        useGame.includes('await loadCategoryCatalog()') &&
        useGame.includes('catalogError: true') &&
        useGame.includes('generationInFlightRef'));
    // Registro custom antes de sanear en el arranque.
    const registerAt = useGame.indexOf('registerUserCategories(initialUserCategories)');
    const historyAt = useGame.indexOf('const initialHistory = loadInitialHistory()');
    const settingsAt = useGame.indexOf('const initialSettings = loadInitialSettings()');
    check('catálogo: registro custom previo al saneado de historial/ajustes',
        registerAt > 0 && registerAt < historyAt && registerAt < settingsAt);
    const persistence = read('utils/persistence.ts');
    check('catálogo: exhaustión pre-carga no se filtra contra vacío',
        persistence.includes('isCategoryCatalogLoaded()') &&
        persistence.includes('canonicalCategoryCivCount'));
}

// --- Fluidez 2026-12-14: primer pintado, apertura y compositor ---
{
    const setup = read('components/views/SetupView.tsx');
    check('fluidez: progresión y resumen fuera del primer pintado (lazy)',
        setup.includes("lazy(() => import('../settings/StatsSection')") &&
        setup.includes("lazy(() => import('../NightSummary')") &&
        !setup.includes("import { StatsSection }") &&
        !setup.includes("import { NightSummary }"));
    check('fluidez: lucide sin manualChunk (iconos por chunk que los usa)',
        !viteCfg.includes("return 'vendor-icons'"));
    check('fluidez: drawers precargados en reposo escalonado',
        app.includes('preloadSettingsDrawer') &&
        app.includes('preloadCategorySelector') &&
        app.includes('preloadManualView'));
    const manual = read('components/manual/ManualView.tsx');
    check('fluidez: progreso del manual por transform sin setState en scroll',
        manual.includes('progressBarRef') && !manual.includes('setScrollProgress'));
    const grid = read('components/categorySelector/CategoryGrid.tsx');
    check('fluidez: rejilla de categorías memoizada y content-visibility',
        grid.includes('const CategoryTile = memo(') &&
        grid.includes('contentVisibility'));
    const settings = read('components/SettingsDrawer.tsx');
    check('fluidez: buscador de ajustes diferido con secciones memoizadas',
        settings.includes('useDeferredValue') && settings.includes('memo(CategoryLogicSection)'));
    const identity = read('components/IdentityCard.tsx');
    check('fluidez: carta sin blur en el resplandor que sigue al gesto',
        !identity.includes("filter: 'blur(60px)'"));
    const party = read('components/PartyNotification.tsx');
    check('fluidez: cuenta atrás Fiesta por scaleX, no width',
        party.includes('transform: scaleX(0)') && !party.includes('to { width: 0%'));
    const swipe = read('components/SwipeRevealCard.tsx');
    check('fluidez: swipe sin fijar el body ni listener no pasivo',
        !swipe.includes("document.body.style.position = 'fixed'") &&
        !swipe.includes("{ passive: false }"));
    const settingsComp = read('components/settings/SettingsComponents.tsx');
    check('fluidez: volumen cuantizado a 1/20 con pointer events',
        settingsComp.includes('quantizeVolume') && settingsComp.includes('onPointerDown'));
    const memory = read('components/MemoryRevealCard.tsx');
    check('fluidez: Memoria cancela el hold si el sistema se queda el gesto',
        memory.includes('onPointerCancel={handleHoldEnd}'));
    const results = read('components/views/ResultsView.tsx');
    check('reposo: reloj ambiental sin tick en segundo plano',
        results.includes('const onVisibility = () => {') &&
        results.includes('if (document.hidden) stopTicking();'));
    const indexTsx = read('index.tsx');
    check('fluidez: registro SW en reposo, captura de instalación inmediata',
        indexTsx.includes('captureInstallPrompt();') &&
        indexTsx.includes('requestIdleCallback(() => registerEntreveloPwa()'));
}

// --- Noche 2026-12-14: reposo y segundo plano completos ---
{
    // data-idle pausa TODOS los bucles con nombre que apaga el
    // modo ligero (float/shimmer/spin-slow de la carta swipe en
    // espera faltaban), sin pausar el spinner de carga.
    const idle = css.slice(css.indexOf('[data-idle="true"]'),
        css.indexOf('}', css.indexOf('[data-idle="true"]')));
    check('reposo: data-idle pausa float/shimmer/shimmer-sweep/spin-slow',
        ['.animate-float', '.animate-shimmer', '.animate-shimmer-sweep',
            '.animate-spin-slow'].every(cls => idle.includes(cls)));
    check('reposo: data-idle no pausa el spinner (animate-spin a secas)',
        !/\.animate-spin(?![-\w])/.test(idle));
    // Fiesta en segundo plano: ni mensaje, ni vibración, ni
    // consulta de batería; la cadencia se reinicia al volver.
    const partyHook = read('hooks/usePartyPrompts.ts');
    check('segundo plano: Fiesta no dispara ni vibra oculta',
        (partyHook.match(/if \(document\.hidden[ )]/g) || []).length >= 3 &&
        partyHook.includes('lastPeriodicRef.current = Date.now();\n                return;'));
    const debug = read('components/DebugConsole.tsx');
    check('segundo plano: debug no se re-renderiza oculto',
        debug.includes('if (!document.hidden) setRefreshTick'));
    check('segundo plano: hidratación sin tick oculto (deadline manda)',
        app.includes('Oculta no se re-renderiza App 4 veces/s'));
    check('segundo plano: voz Fiesta se corta al ocultar',
        read('components/PartyNotification.tsx')
            .includes('if (document.hidden) window.speechSynthesis?.cancel();'));
    check('segundo plano: vibración central y confetti no disparan ocultos',
        read('utils/haptics.ts').includes('pattern !== 0') &&
        read('utils/haptics.ts').includes('document.hidden') &&
        read('utils/effects.ts').includes('document.hidden'));
    check('shake de effects definido en index.css (no en index.html)',
        css.includes('@keyframes shake') &&
        read('utils/effects.ts').includes("'shake 0.5s ease-in-out'"));
    // Disolución muerta retirada: marcaba SetupView desmontada y
    // sus keyframes (y otros 12 sin uso) vivían en index.html.
    const indexHtml = read('index.html');
    check('sin disolución muerta ni keyframes en index.html',
        !app.includes('isPixelating') &&
        !read('components/views/SetupView.tsx').includes('animate-dissolve') &&
        !indexHtml.includes('@keyframes'));
}

// Reposo del reloj (2026-12-19): la pantalla de debate puede
// quedarse 5-15 min estática sobre la mesa. Atenuado a los 60 s,
// desplazamiento anti-quemado cada minuto, wake lock soltado a los
// 10 min y primer toque que solo despierta.
{
    const clockRest = await importTs('utils/clockRest.ts');
    check('reposo del reloj: umbrales 60 s / 10 min / desplazamiento 60 s',
        clockRest.CLOCK_REST_AFTER_MS === 60000 &&
        clockRest.CLOCK_REST_WAKE_LOCK_RELEASE_MS === 600000 &&
        clockRest.CLOCK_REST_SHIFT_MS === 60000);
    check('reposo del reloj: fases por inactividad',
        clockRest.clockRestPhase(0) === 'awake' &&
        clockRest.clockRestPhase(59999) === 'awake' &&
        clockRest.clockRestPhase(60000) === 'resting' &&
        clockRest.clockRestPhase(599999) === 'resting' &&
        clockRest.clockRestPhase(600000) === 'released');
    const offsets = clockRest.CLOCK_REST_OFFSETS;
    check('reposo del reloj: desplazamiento corto, cíclico y sin saltos',
        offsets.length >= 4 &&
        offsets.every(o => Math.abs(o.x) <= 4 && Math.abs(o.y) <= 4) &&
        offsets.some(o => o.x !== 0 || o.y !== 0) &&
        clockRest.clockRestOffset(offsets.length).x === offsets[0].x &&
        clockRest.clockRestOffset(-1).x === offsets[offsets.length - 1].x);
    const read = p => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
    const hook = read('hooks/useClockRest.ts');
    check('reposo del reloj: temporizadores con limpieza total',
        hook.includes('window.clearTimeout(restTimer)') &&
        hook.includes('window.clearInterval(shiftTimer)') &&
        hook.includes("document.removeEventListener('visibilitychange', onVisibility)"));
    // Noche 2026-12-20: el wake lock del debate ya no cuelga del
    // reposo. Apagar «Reposo del reloj» quitaba también la pantalla
    // encendida en marcha que promete el manual, y revisar una
    // carta la soltaba. Lo pide ResultsView con useWakeLock (caduca
    // a los 10 min sin tocar) solo con el reloj en marcha y sin
    // descifrar, sin mirar el ajuste de reposo ni el modal.
    check('debate: wake lock en marcha, independiente del reposo',
        !hook.includes("navigator.wakeLock.request('screen')") &&
        read('components/views/ResultsView.tsx')
            .includes('useWakeLock(!isDecrypted && !clockManuallyPaused)') &&
        read('components/views/ResultsView.tsx')
            .includes('!isDecrypted && !showReReveal && !timerPaused') &&
        wakeLock.includes('WAKE_LOCK_IDLE_RELEASE_MS = 10 * 60 * 1000'));
    const results = read('components/views/ResultsView.tsx');
    check('reposo del reloj: primer toque solo despierta, click tragado',
        results.includes('onPointerDownCapture') &&
        results.includes('Primer toque en reposo: solo despierta') &&
        results.includes('suppressNextClickRef') &&
        !results.includes('Date.now() + 700') &&
        results.includes('onClickCapture') &&
        results.includes('onKeyDownCapture'));
    check('reposo del reloj: velo, desplazamiento y aviso accesible',
        results.includes('opacity: clockRest.resting ? 0.85 : 0') &&
        results.includes('ev-clock-rest') &&
        results.includes('translate(${clockRest.offset.x}px') &&
        results.includes('Toca para despertar') &&
        results.includes('aria-live="polite"'));
    check('reposo del reloj: solo en debate, sin modal, ajuste con defecto activado',
        results.includes('!isDecrypted && !showReReveal') &&
        results.includes('gameState.settings.clockRestEnabled ?? true') &&
        read('hooks/useGameState.ts').includes('clockRestEnabled: true') &&
        read('utils/persistence.ts').includes('clockRestEnabled: asBool(s.clockRestEnabled, true)') &&
        read('components/settings/SystemSection.tsx').includes('Reposo del reloj'));
    // Desvanecimiento suave (Jose, 2026-12-19): entrada larga
    // in-out, despertar corto ease-out, aviso con retraso y
    // desplazamiento en deriva lenta. Movimiento reducido y modo
    // ligero acortan por CSS global (!important sobre el inline).
    check('reposo del reloj: desvanecimiento suave entrada/despertar',
        clockRest.CLOCK_REST_FADE_IN_MS === 4000 &&
        clockRest.CLOCK_REST_FADE_OUT_MS === 600 &&
        clockRest.CLOCK_REST_HINT_DELAY_MS === 1600 &&
        clockRest.CLOCK_REST_HINT_FADE_IN_MS === 2000 &&
        clockRest.CLOCK_REST_HINT_FADE_OUT_MS === 300 &&
        clockRest.CLOCK_REST_SHIFT_TRANSITION_MS === 4000 &&
        results.includes('CLOCK_REST_FADE_IN_MS : CLOCK_REST_FADE_OUT_MS') &&
        results.includes("? 'var(--ev-ease-in-out)'") &&
        results.includes(": 'var(--ev-ease-out)'") &&
        results.includes('CLOCK_REST_HINT_DELAY_MS') &&
        !results.includes('duration-[1500ms]'));
    check('reposo del reloj: reducido/ligero acortan el fundido (CSS)',
        (() => {
            const css = fs.readFileSync(new URL('../index.css', import.meta.url), 'utf8');
            return css.includes('@media (prefers-reduced-motion: reduce)') &&
                css.includes('[data-motion="reduced"] *') &&
                css.includes('[data-perf="low"] *') &&
                css.includes('transition-duration: 0.01ms !important') &&
                css.includes('transition-duration: 80ms !important');
        })());
    check('reposo del reloj: bucles parados bajo el velo (CSS)',
        fs.readFileSync(new URL('../index.css', import.meta.url), 'utf8')
            .includes('.ev-clock-rest *'));
    // Scrollbar en reposo (Jose, 2026-12-19): los pasos del
    // desplazamiento con y>0 expandían el área de scroll del
    // contenedor overflow-y-auto y Brave enseñaba la barra un
    // minuto sí y otro no. El contenido desplazado va dentro de
    // una caja overflow-clip (shrink-0 para no recortar el scroll
    // genuino en pantallas bajas) y ambas regiones de ResultsView
    // ocultan la barra como el resto de la app.
    check('reposo del reloj: sin scrollbar por el desplazamiento',
        results.includes('overflow-y-auto overflow-x-hidden no-scrollbar') &&
        results.includes('min-h-full w-full shrink-0 overflow-clip') &&
        results.includes('flex-1 shrink-0 w-full items-center') &&
        results.indexOf('overflow-clip') <
            results.indexOf('translate(${clockRest.offset.x}px') &&
        fs.readFileSync(new URL('../index.css', import.meta.url), 'utf8')
            .includes('.no-scrollbar::-webkit-scrollbar { display: none; }'));
    // El reloj ya iba por marcas de tiempo: tras apagar la pantalla
    // o pasar a segundo plano muestra el transcurrido real.
    // Reloj más grande (Jose, 2026-12-19): dígito ~64×87 px a
    // 412 px en MM:SS y compacto ~47×64 con horas; la aritmética
    // debe caber en los 380 px útiles (412 - px-4) sin desbordar.
    check('reloj grande con presencia y sin desbordar a 412 px',
        results.includes("width: compact ? 'clamp(2.6rem, 11.5vw, 3.8rem)' : 'clamp(3.4rem, 15.5vw, 5rem)'") &&
        results.includes("fontSize: compact ? 'clamp(2rem, 9.5vw, 3.2rem)' : 'clamp(2.6rem, 12.5vw, 4.2rem)'") &&
        results.includes('compact={hh > 0}') &&
        results.includes('ev-nums') &&
        !results.includes('scale-90 sm:scale-100') &&
        (() => {
            const vw = 412, usable = vw - 32, gap = 6, colon = 12;
            const digit = Math.min(Math.max(3.4 * 16, 0.155 * vw), 5 * 16);
            const compact = Math.min(Math.max(2.6 * 16, 0.115 * vw), 3.8 * 16);
            const mmss = 4 * digit + 3 * gap + colon;
            const hhmmss = 6 * compact + 5 * gap + 2 * colon;
            return digit >= 60 && mmss <= usable && hhmmss <= usable;
        })());
    // Botón «Descifrar» con huella y anillo (Jose, 2026-12-19):
    // mismo hold de 1 s y misma acción; soltar vacía el anillo.
    check('descifrar: huella, anillo de progreso y mismo hold',
        results.includes('<Fingerprint size={22}') &&
        results.includes('md-decrypt-ring') &&
        results.includes('strokeDashoffset: isHoldingDecrypt ? 0 : 2 * Math.PI * 25') &&
        results.includes("'stroke-dashoffset 1000ms linear'") &&
        results.includes('window.setTimeout(decryptNow, 1000)') &&
        results.includes('"Descifrar"') &&
        results.includes('aria-label="Descifrar: mantén pulsado') &&
        !results.includes('"Mantener pulsado"') &&
        fs.readFileSync(new URL('../material.css', import.meta.url), 'utf8')
            .includes('.md-decrypt-ring'));
    // Sin cartel superior en la pantalla del reloj (Jose,
    // 2026-12-19): fuera Ronda/Jugadores/EN LA MESA.
    check('pantalla del reloj sin cartel superior',
        !results.includes('EN LA MESA') &&
        !results.includes('Ronda #'));
    // Tema estático «Negro OLED» (Jose, 2026-12-19): fondo negro
    // puro, en la categoría estática tras Pizarra Nocturna; el
    // contraste lo verifica test-contrast sobre los 29 temas.
    check('tema Negro OLED estático con fondo #000000',
        read('constants.ts').includes('name: "Negro OLED"') &&
        read('constants.ts').includes('bg: "#000000"') &&
        read('components/settings/settingsUtils.ts')
            .includes("'estático': ['clean_dark', 'oled', 'clean_light']") &&
        read('types.ts').includes("'oled'"));
    check('reloj ambiental por marcas de tiempo, no contando ticks',
        results.includes('accumulatedRef.current += (Date.now() - startedAtRef.current) / 1000') &&
        results.includes('En segundo plano no se ticka'));
}

console.log(failures === 0 ? '\nRendimiento OK.' : `\n${failures} comprobación(es) FALLO.`);
process.exit(failures === 0 ? 0 : 1);
