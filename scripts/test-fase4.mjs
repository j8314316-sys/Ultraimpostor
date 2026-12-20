#!/usr/bin/env node
/**
 * Invariantes de Fase 4 (pulido: accesibilidad, rendimiento,
 * fuentes/audio). Comprobaciones sin navegador, sobre el código
 * fuente y la lógica real de saneado de ajustes:
 *
 * - Zoom permitido (sin maximum-scale / user-scalable=no).
 * - Sin dependencia de Google Fonts ni de archivos de audio
 *   inexistentes; fuentes auto-hospedadas vía @fontsource.
 * - Confetti fuera del arranque (import dinámico) y dependencias
 *   QR/dnd-kit sin uso eliminadas.
 * - prefers-reduced-motion presente en CSS y en efectos/canvas.
 * - Revelado accesible: teclado + aria-live en ambas cartas, y el
 *   secreto no se monta antes de revelar (placeholder neutro).
 * - Sin Math.random en el render de las cartas de revelado (solo
 *   en useMemo con semilla por montaje).
 * - Migración de ajustes: performancePreference y accesibilidad
 *   se sanean sin romper datos antiguos.
 */
import { readFileSync, existsSync } from 'node:fs';
import { importTs } from './ts-loader.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

let failures = 0;
const check = (name, cond, detail = '') => {
    console.log(`  ${cond ? 'OK  ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!cond) failures++;
};

console.log('== ACCESIBILIDAD ==');
const indexHtml = read('index.html');
check('viewport permite zoom',
    !indexHtml.includes('maximum-scale') && !indexHtml.includes('user-scalable=no'));
check('sin Google Fonts en index.html',
    !indexHtml.includes('fonts.googleapis.com') && !indexHtml.includes('fonts.gstatic.com'));

const indexCss = read('index.css');
check('prefers-reduced-motion en CSS', indexCss.includes('prefers-reduced-motion: reduce'));
check('foco visible global', indexCss.includes(':focus-visible'));
check('texto mínimo 11px para etiquetas diminutas',
    indexCss.includes('.text-\\[8px\\]') && indexCss.includes('font-size: 11px'));

const identity = read('components/IdentityCard.tsx');
const swipe = read('components/SwipeRevealCard.tsx');
check('carta hold: alternativa de teclado (Enter/Espacio)',
    identity.includes("e.key === 'Enter'") && identity.includes('onKeyDown'));
check('carta swipe: alternativa de teclado y botón explícito',
    swipe.includes("e.key === 'Enter'") && swipe.includes('Mostrar carta'));
check('aria-live tras revelar en ambas cartas',
    identity.includes('aria-live="polite"') && swipe.includes('aria-live="polite"'));
check('secreto fuera del DOM antes de revelar (swipe)',
    swipe.includes('Placeholder neutro') && swipe.includes('isRevealed ? ('));
check('sin setState de arrastre por pointermove en cartas',
    !identity.includes('setDragPosition') && !swipe.includes('setDragY') && !swipe.includes('setProgress('));

// Regresión nocturna: el Oráculo que ya eligió en la fase previa no
// puede quedar bloqueado en su turno con el método «mantener», y el
// Arquitecto debe ver su carta normal fuera de la fase de decisión.
const revealing = read('components/views/RevealingView.tsx');
const roleContent = read('components/RoleContent.tsx');
check('Oráculo ya decidido puede abrir su carta hold y avanzar',
    !identity.includes('if (oracleSelectionMade && player.isOracle) return;')
    && revealing.includes('!currentPlayer.isOracle || currentPlayer.oracleHintChosen'));
check('Arquitecto ve su carta fuera de la decisión',
    roleContent.includes('if (specialHoldType) {')
    && !roleContent.includes('if (player.isArchitect || specialHoldType)'));
const memoryCard = read('components/MemoryRevealCard.tsx');
const setupView = read('components/views/SetupView.tsx');
check('Memoria muestra pista de Oráculo/Vanguardia/Sifón/Prisma',
    memoryCard.includes('Pista del Oráculo') && memoryCard.includes('Tus pistas:')
    && !setupView.includes('Incompatible con Memoria'));
check('filtración dentro de la carta, sin pausa post-Memoria que delate',
    !revealing.includes('postMemoryViewTime')
    && revealing.includes('(hasSeenCurrentCard || decisionOpen)')
    && memoryCard.includes('Filtración: un impostor tiene')
    && roleContent.includes('Filtración: uno de los impostores tiene estas pistas'));
const app = read('App.tsx');
check('salir sin revelar no destapa desbloqueos ni última ronda',
    app.includes('lastDecryptedRoundId') && app.includes('nightSummaryExcludeRoundId')
    && !app.includes("const unlocksVisible = gameState.phase === 'setup'"));
const statsSection = read('components/settings/StatsSection.tsx');
const profileView = read('components/progression/PlayerProfileView.tsx');
check('estadísticas veraces: veces, récord y sesiones',
    statsSection.includes('impostorTimes(vault) > impostorTimes(mostImpostor)')
    && statsSection.includes('civilStreakMax')
    && profileView.includes('progression.counters.sessionsPlayed') && profileView.includes("'Sesiones'")
    && !profileView.includes('sessionsPlayed || progression.counters.consecutiveRoundsInSession'));
const settingsDrawer = read('components/SettingsDrawer.tsx');
const presetsSection = read('components/settings/PresetsSection.tsx');
const systemSection = read('components/settings/SystemSection.tsx');
const manualSection = read('components/manual/ManualSection.tsx');
const manualView = read('components/manual/ManualView.tsx');
const unlockNotification = read('components/progression/UnlockNotification.tsx');
check('ajustes/manual/desbloqueos accesibles sin IDs duplicados ni anidados',
    presetsSection.includes('useId') && !presetsSection.includes('id="nuevo-perfil-nombre"')
    && systemSection.includes('importTextId') && !systemSection.includes('id="importar-config-texto"')
    // Bloque 5: patrón tablist completo (antes se prohibía role=tab
    // suelto sin paneles ni flechas; ahora va con useTabList).
    && settingsDrawer.includes('tabs.tabProps(tab.id)')
    && settingsDrawer.includes('tabs.panelProps(')
    && manualSection.includes('hidden={!isOpen}') && manualSection.includes('aria-controls=')
    && manualSection.includes('<h3 className="m-0">')
    // Bloque C: fuera la pill flotante; anterior/siguiente en flujo.
    && manualView.includes('Anterior sección') && !manualView.includes('FLOATING NAVIGATION PILL')
    && unlockNotification.includes("currentIndex < unlocks.length - 1 ? 'Siguiente' : 'Cerrar'")
    && !unlockNotification.includes('onClick={handleNext}\n        >'));
const settingsComponents = read('components/settings/SettingsComponents.tsx');
const partySection = read('components/settings/PartySection.tsx');
const visualSection = read('components/settings/VisualEngineSection.tsx');
const nightSummary = read('components/NightSummary.tsx');
const onboarding = read('components/Onboarding.tsx');
check('412px: segmentado Fiesta, temas, volumen, resumen y onboarding sin desborde',
    settingsComponents.includes('grid grid-cols-3') && partySection.includes('wrap')
    && visualSection.includes('grid grid-cols-3 gap-1.5') && !visualSection.includes('min-w-[80px]')
    && settingsComponents.includes('touch-none') && settingsComponents.includes('setPointerCapture')
    && nightSummary.includes('summary.shownRounds < summary.totalRounds')
    && nightSummary.includes('min-w-0 break-words')
    && onboarding.includes('my-auto'));
const debugConsole = read('components/DebugConsole.tsx');
check('debug veraz: reparto forzado real, INFINITUM sin probabilidad inventada y tick real',
    debugConsole.includes('Forzar impostores')
    && !debugConsole.includes('Prototipo sin efecto')
    && debugConsole.includes('telemetría guardada')
    && !debugConsole.includes('Estimación burda')
    && debugConsole.includes('setRefreshTick')
    && !debugConsole.includes('alert(')
    && !debugConsole.includes('cursor-move')
    && debugConsole.includes('env(safe-area-inset-top)'));
const useGameState = read('hooks/useGameState.ts');
check('perfil con categoría borrada avisa si cae a todas',
    useGameState.includes('droppedCategories') && useGameState.includes('fellBackToAll')
    && presetsSection.includes('ahora entran todas'));
const swipeCard = read('components/SwipeRevealCard.tsx');
const progressionEngine = read('utils/progression/engine.ts');
check('viewTime comparable: swipe mide lectura y Memoria no da medallas de tiempo',
    swipeCard.includes('viewTime mide lectura con la carta visible')
    && swipeCard.includes('accumulateViewTime')
    && progressionEngine.includes('memoryRound'));
const playerCard = read('components/PlayerCardPremium.tsx');
check('tarjeta de jugador: controles 44px, nombres accesibles y texto legible',
    playerCard.includes('avatarColor.text')
    && playerCard.includes('en el orden de paso')
    && playerCard.includes('en el orden de paso')
    && !playerCard.includes('w-7 h-7'));
const categorySelector = read('components/CategorySelector.tsx');
check('conjuntos de categorías en fuente única (useGameState)',
    useGameState.includes('STORAGE_KEY_CATEGORY_PRESETS')
    && categorySelector.includes('categoryPresets = []')
    && !categorySelector.includes("loadVersioned<unknown>('impostor_category_presets')"));
const appSource = read('App.tsx');
check('sin alert/confirm nativos: avisos inline y reset en dos pasos',
    !appSource.includes('alert(') && !debugConsole.includes('confirm(')
    && debugConsole.includes('confirmReset'));
const playerBank = read('components/PlayerBank.tsx');
check('setup/banco/perfil: safe-area inferior, aria y limpiar búsqueda',
    setupView.includes('pb-[calc(12rem+env(safe-area-inset-bottom))]')
    && setupView.includes('aria-pressed={active}')
    && playerBank.includes('Limpiar búsqueda del banco')
    && playerBank.includes('handleClose'));
const resultsView = read('components/views/ResultsView.tsx');
check('consulta de rol tras puerta y diálogos alcanzables',
    resultsView.includes('gateConfirmedFor')
    && resultsView.includes('ver mi carta')
    && !debugConsole.includes('Simulación uniforme de juguete'));
check('modo discreto: badges y pie de Memoria neutros',
    roleContent.includes('discreetMode={discreetMode}')
    && memoryCard.includes('memoriza las palabras')
    && !memoryCard.includes('MEMORIZA PARA DISIMULAR')
    && memoryCard.includes('min-h-[44px] flex items-center justify-center border'));

// Math.random solo dentro de useMemo (semilla por montaje), no en JSX.
const randomOutsideMemo = (src) => {
    const withoutMemo = src.replace(/useMemo\([\s\S]*?\n    \);/g, '');
    return withoutMemo.includes('Math.random');
};
check('sin Math.random en render de la carta swipe', !randomOutsideMemo(swipe));
check('sin Math.random en render de la carta hold', !identity.includes('Math.random'));

const dialogHook = read('hooks/useDialog.ts');
check('diálogos: trampa de foco + Escape + inert',
    dialogHook.includes("'Escape'") && dialogHook.includes('inert')
    && dialogHook.includes('previouslyFocused'));

console.log('== RENDIMIENTO ==');
const effects = read('utils/effects.ts');
check('confetti con import dinámico (fuera del arranque)',
    effects.includes("await import('canvas-confetti')")
    && !read('App.tsx').includes("from 'canvas-confetti'")
    && !read('components/views/SetupView.tsx').includes("from 'canvas-confetti'"));
check('confetti respeta prefers-reduced-motion',
    effects.includes('prefersReducedMotion'));

const pkg = JSON.parse(read('package.json'));
const deps = { ...pkg.dependencies, ...pkg.devDependencies };
check('dependencias sin uso eliminadas (QR/dnd-kit)',
    !deps['html5-qrcode'] && !deps['qrcode.react']
    && !deps['@dnd-kit/core'] && !deps['@dnd-kit/sortable']);
check('fuentes @fontsource declaradas',
    Boolean(deps['@fontsource/inter'] && deps['@fontsource/playfair-display']
        && deps['@fontsource/jetbrains-mono']));
check('solo subconjunto latin de fuentes (fonts.css, woff2)',
    read('fonts.css').includes('inter-latin-400-normal.woff2')
    && !read('fonts.css').includes('latin-ext')
    && read('index.tsx').includes("import './fonts.css'"));

const background = read('components/Background.tsx');
// Presupuesto 2026-12-13: DPR ≤1 vía constante y reinicio también
// al cambiar el modo ligero (sin eso no se aligeraba el canvas);
// sigue sin reiniciar por fase/color.
check('canvas: DPR acotado y sin reinicio por fase/color',
    background.includes('Math.min(window.devicePixelRatio || 1, BACKGROUND_MAX_DPR)')
    && background.includes('[theme.particleType, theme.name, performanceMode, reducedMotion]'));
check('canvas respeta prefers-reduced-motion',
    background.includes('prefersReducedMotion()'));

const results = read('components/views/ResultsView.tsx');
check('reloj ambiental con estado local (AmbientClock)',
    results.includes('const AmbientClock') && !results.includes('setTimerSeconds'));

console.log('== AUDIO ==');
const audio = read('utils/audio.ts');
check('sin referencias a archivos de audio inexistentes',
    !audio.includes('.mp3') && !audio.includes('.ogg') && !audio.includes('.m4a')
    && !existsSync(new URL('../public/background.mp3', import.meta.url)));
check('audio sintetizado WebAudio con pausa en segundo plano',
    audio.includes('AudioContext') && audio.includes('handleAudioVisibility'));
check('efectos neutros idénticos por rol',
    audio.includes("'reveal'") && audio.includes('IDÉNTICOS para todos los roles'));

console.log('== AJUSTES (migración Fase 4) ==');
const persistence = await importTs('utils/persistence.ts');
const defaults = {
    hintMode: false, trollMode: false, partyMode: false, architectMode: false,
    oracleMode: false, vanguardiaMode: false, nexusMode: false,
    passPhoneMode: false, shuffleEnabled: false, impostorEffects: true,
    revealMethod: 'hold', swipeSensitivity: 'medium', holdRevealSpeed: 'medium',
    hapticFeedback: true, soundEnabled: true, discreetRevealMode: true,
    selectedCategories: [], renunciaMode: false, protocolMagistrado: false,
    magistradoMinPlayers: 6,
    memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
    categoryRepetitionAvoidance: 'medium', rareCategoryBoost: false,
    rotationMode: false, favoriteCategories: [], explorerMode: false,
    allowReReveal: false, performanceMode: false, performancePreference: 'auto',
    largeText: false, highContrast: false,
    useSifonMode: false, usePrismaMode: false, usePrismaLiteMode: false,
    useTabbedLayout: false, disableUnlockPopups: false,
};
const legacyPerf = persistence.sanitizeSettings({ performanceMode: true }, defaults);
check('modo rendimiento manual antiguo migra a «siempre»',
    legacyPerf.performancePreference === 'on');
const legacyPlain = persistence.sanitizeSettings({}, defaults);
check('sin ajuste previo: rendimiento adaptativo «auto»',
    legacyPlain.performancePreference === 'auto'
    && legacyPlain.largeText === false && legacyPlain.highContrast === false);
const garbage = persistence.sanitizeSettings(
    { performancePreference: 'turbo', largeText: 'sí', highContrast: 1 }, defaults);
check('valores corruptos de Fase 4 se sanean',
    garbage.performancePreference === 'auto'
    && garbage.largeText === false && garbage.highContrast === false);

if (failures > 0) {
    console.error(`\nFase 4: ${failures} invariante(s) roto(s).`);
    process.exit(1);
}
console.log('\nFase 4 OK.');
