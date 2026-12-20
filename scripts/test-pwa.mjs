#!/usr/bin/env node
/**
 * PWA y resiliencia (bloque extra 3, mañana 2026-12-14):
 * - Helpers puros de instalación/multi-pestaña/theme-color.
 * - Guardas estáticas: actualización diferida a setup (nunca recargar
 *   en mitad de ronda), descubrimiento periódico de versiones,
 *   precache sin splash iOS, splash enlazados = generados, aviso
 *   multi-pestaña sin pisar estado y red de seguridad de arranque.
 * Lo que solo puede verse en dispositivo (prompt real, splash iOS,
 * offline tras primera carga) queda para el ojo de Jose.
 */
import fs from 'node:fs';
import { importTs } from './ts-loader.mjs';

const pwa = await importTs('utils/pwaSupport.ts');

let failures = 0;
const check = (name, cond, detail = '') => {
    console.log(`  ${cond ? 'OK  ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!cond) failures++;
};
const read = rel => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

console.log('== PWA Y RESILIENCIA ==');

// --- Detección de entorno ---
const mm = matches => query => ({ matches: matches.includes(query) });
check('standalone por display-mode',
    pwa.isStandaloneDisplay(mm(['(display-mode: standalone)']), undefined) === true);
check('standalone iOS por navigator.standalone',
    pwa.isStandaloneDisplay(mm([]), true) === true);
check('en pestaña del navegador no es standalone',
    pwa.isStandaloneDisplay(mm([]), false) === false &&
    pwa.isStandaloneDisplay(null, undefined) === false);
check('iOS por userAgent y iPadOS como Mac táctil',
    pwa.isIosDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', 'iPhone', 5) &&
    pwa.isIosDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 'MacIntel', 5) &&
    !pwa.isIosDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 'MacIntel', 0) &&
    !pwa.isIosDevice('Mozilla/5.0 (Linux; Android 14)', 'Linux armv8l', 5));

// --- Consejo de instalación: matriz completa ---
const advice = (standalone, hasPrompt, installed, isIos) =>
    pwa.installAdvice({ standalone, hasPrompt, installed, isIos });
check('consejo: instalada manda sobre todo',
    advice(true, true, false, true) === 'installed' &&
    advice(false, false, true, false) === 'installed');
check('consejo: prompt nativo si lo hay',
    advice(false, true, false, false) === 'prompt');
check('consejo: iOS sin prompt = manual',
    advice(false, false, false, true) === 'ios-manual');
check('consejo: resto = menú del navegador',
    advice(false, false, false, false) === 'browser-menu');
check('sin prompt capturado, promptInstall no promete nada',
    (await pwa.promptInstall()) === 'unavailable' &&
    pwa.getInstallState().hasPrompt === false);

// --- Multi-pestaña: qué claves avisan ---
check('multi-pestaña: datos de juego avisan',
    ['impostor_session_state_v1', 'impostor_game_history_v2',
     'impostor_in_progress_round_v1', 'impostor_settings_persist_v1',
     'impostor_progression_v1', 'impostor_user_categories_v1',
     'impostor_saved_players'].every(k => pwa.isSharedStorageKey(k)));
check('multi-pestaña: triviales y ajenas no avisan',
    ['impostor_theme_v1', 'impostor_volume_v1', 'impostor_active_mode_tab',
     'impostor_reduced_motion_v1', 'impostor_perf_snapshot_v1',
     'impostor_session_id_v1', 'impostor_theme_color_v1', 'otra_app_clave'].every(k => !pwa.isSharedStorageKey(k)));
check('multi-pestaña: respaldos corruptos no avisan, clear() sí',
    !pwa.isSharedStorageKey('impostor_game_history_v2.corrupt-123') &&
    pwa.isSharedStorageKey(null) === true);

// --- theme-color desde el fondo del tema ---
check('theme-color: sólido, degradado y fallback',
    pwa.themeColorFromBg('#F8FAFC') === '#F8FAFC' &&
    // Degradado diagonal: color arriba en el centro, no la esquina.
    pwa.themeColorFromBg('linear-gradient(180deg, #000000 0%, #ffffff 100%)') === '#000000' &&
    pwa.themeColorFromBg('linear-gradient(135deg, #000000 0%, #ffffff 100%)') === '#282828' &&
    pwa.themeColorFromBg('radial-gradient(circle, red, blue)') === '#000000' &&
    pwa.themeColorFromBg(undefined) === '#000000');

// --- Guardas estáticas: SW y actualización diferida ---
const pwaTs = read('pwa.ts');
const viteConfig = read('vite.config.ts');
check('SW en modo prompt (sin recarga automática)',
    viteConfig.includes("registerType: 'prompt'"));
check('actualización solo en setup y con espera (también al descubrirla)',
    pwaTs.includes("currentPhase !== 'setup'") &&
    pwaTs.includes('scheduleApplyPendingUpdate') &&
    !/onNeedRefresh\(\) \{\s*pendingUpdate = \(\) => updateSW\(true\);\s*applyPendingUpdate/.test(pwaTs));
check('fase SW desconocida al arrancar y escucha inmediata (sin recarga en revelado)',
    pwaTs.includes('let currentPhase: string | null = null') &&
    !pwaTs.includes("let currentPhase = 'setup'") &&
    read('index.tsx').indexOf('watchEntreveloPhase();') <
        read('index.tsx').indexOf('root.render('));
check('actualización no recarga sobre diálogo abierto ni campo con foco',
    pwaTs.includes('updateWouldInterrupt') &&
    pwaTs.includes('scheduleApplyPendingUpdate(5000)'));
check('snapshot restaurado pendiente no se borra al montar en setup',
    read('hooks/useGameState.ts').includes('!restoredRound &&'));
check('descubrimiento de versiones: periódico + al volver a primer plano',
    pwaTs.includes('registration.update()') &&
    pwaTs.includes('visibilitychange') &&
    pwaTs.includes('UPDATE_CHECK_INTERVAL_MS'));
check('almacenamiento persistente solicitado (anti-desalojo)',
    pwaTs.includes('storage.persist()'));
check('prompt de instalación capturado antes que el guard del SW',
    pwaTs.indexOf('captureInstallPrompt()') < pwaTs.indexOf("'serviceWorker' in navigator"));
check('precache: limpieza de cachés viejas y fallback de navegación',
    viteConfig.includes('cleanupOutdatedCaches: true') &&
    viteConfig.includes("navigateFallback: 'index.html'"));
check('precache sin splash ni apple-touch-icon iOS (los cachea iOS al instalar)',
    viteConfig.includes("'splash-*.png'") &&
    viteConfig.includes("'apple-touch-icon.png'"));
check('manifest: lang es-ES e iconos any+maskable',
    viteConfig.includes("lang: 'es-ES'") &&
    viteConfig.includes("purpose: 'maskable'") &&
    viteConfig.includes("purpose: 'any'"));

// --- Splash: generados = enlazados, con media query por tamaño ---
const indexHtml = read('index.html');
const generator = read('scripts/generate-icons.mjs');
const splashLinks = [...indexHtml.matchAll(/apple-touch-startup-image[^>]*href="splash-(\d+)x(\d+)\.png"/g)]
    .map(m => `${m[1]}x${m[2]}`);
const splashGenerated = [...generator.matchAll(/\[(\d+), (\d+)\],\s*\/\/ iPhone/g)]
    .map(m => `${m[1]}x${m[2]}`);
check('splash iOS: enlaces = tamaños generados (10)',
    splashLinks.length === 10 &&
    splashGenerated.length === 10 &&
    splashLinks.every(size => splashGenerated.includes(size)),
    splashLinks.join(' '));
check('apple-touch-icon y metas iOS presentes',
    indexHtml.includes('rel="apple-touch-icon"') &&
    indexHtml.includes('apple-mobile-web-app-capable'));
// Icono «velo» elegido por Jose (2026-12-16): círculo tangente en
// purpose any, 80 % central en maskable (zona segura) y favicon
// simplificado multita­maño para que el ojo se lea a 16 px.
check('icono velo: maskable en zona segura 80% y favicon 64/32/16',
    generator.includes('velo circular') &&
    generator.includes('renderMaster(512, { scale: 0.8 })') &&
    generator.includes('const favSizes = [64, 32, 16]') &&
    generator.includes('favicon: true'));

// --- App: aviso multi-pestaña sin pisar, theme-color dinámico ---
const appTsx = read('App.tsx');
const storageHandler = appTsx.slice(
    appTsx.indexOf("window.addEventListener('storage'") - 600,
    appTsx.indexOf("window.addEventListener('storage'") + 200
);
check('multi-pestaña: avisa sin recargar ni pisar estado',
    appTsx.includes('isSharedStorageKey(event.key)') &&
    appTsx.includes('Otra pestaña de Entrevelo') &&
    !storageHandler.includes('location.reload') &&
    !storageHandler.includes('setGameState'));
check('theme-color sigue al tema visible y tiñe html/body',
    appTsx.includes('themeColorFromBg(theme.bg)') &&
    appTsx.includes('document.body.style.backgroundColor = color') &&
    appTsx.includes("localStorage.setItem('impostor_theme_color_v1', color)"));
check('barra integrada: viewport-fit cover, translúcida iOS y color guardado pre-pintado',
    indexHtml.includes('viewport-fit=cover') &&
    indexHtml.includes('apple-mobile-web-app-status-bar-style" content="black-translucent"') &&
    indexHtml.includes("localStorage.getItem('impostor_theme_color_v1')"));
// Noche 2026-12-20: Material/fuente/contraste/texto grande/
// movimiento/ligero se aplicaban en efectos tras el primer
// pintado (fogonazo con el aspecto de fábrica). El script inline
// los deja puestos antes, solo con tipos exactos y sin aplicar
// ajustes de una versión futura; su hash CSP lo guarda
// test-seguridad.
check('arranque: atributos de ajustes antes del primer pintado',
    indexHtml.includes("localStorage.getItem('impostor_settings_persist_v1')") &&
    indexHtml.includes("root.setAttribute('data-material', 'on')") &&
    indexHtml.includes("root.setAttribute('data-material-scheme', scheme)") &&
    indexHtml.includes("'--ev-ui-font'") &&
    indexHtml.includes("root.setAttribute('data-contrast', 'high')") &&
    indexHtml.includes("root.setAttribute('data-text', 'large')") &&
    indexHtml.includes("root.setAttribute('data-motion', 'reduced')") &&
    indexHtml.includes("root.setAttribute('data-perf', 'low')") &&
    indexHtml.includes('s.schemaVersion <= 2') &&
    indexHtml.includes('background-color: inherit') &&
    !indexHtml.includes('class="bg-black'));

// --- Red de seguridad y UI de instalación ---
const indexTsx = read('index.tsx');
const boundary = read('components/ErrorBoundary.tsx');
check('ErrorBoundary envuelve la app, recarga solo a mano',
    indexTsx.includes('<ErrorBoundary>') &&
    boundary.includes('getDerivedStateFromError') &&
    boundary.includes('onClick={() => window.location.reload()}'));

// --- Fronteras locales: un chunk opcional caído no tumba la ronda ---
check('OptionalBoundary: desaparece o muestra fallback y desbloquea con onError',
    boundary.includes('export class OptionalBoundary') &&
    boundary.includes('this.props.onError?.()') &&
    boundary.includes('return this.props.fallback ?? null') &&
    boundary.includes('export function ChunkFallback') &&
    boundary.includes('role="alert"'));
const countBoundaries = src => (src.match(/<OptionalBoundary/g) || []).length;
check('App: 9 superficies opcionales con frontera (fondo, barajado, Fiesta, Magistrado, debug, desbloqueos, 3 drawers)',
    countBoundaries(appTsx) === 9 &&
    ['label="fondo"', 'label="barajado"', 'label="aviso Fiesta"',
     'label="anuncio Magistrado"', 'label="debug"', 'label="desbloqueos"',
     'label="ajustes"', 'label="categorías"', 'label="manual"']
        .every(label => appTsx.includes(label)));
check('las vistas de partida no van en frontera local (caen en la raíz)',
    !/label="(setup|revelado|resultados|oráculo|decisión)/.test(appTsx));
check('barajado caído salta la animación y completa la ronda igual',
    appTsx.includes('onError={handleShuffleError}') &&
    appTsx.includes('shuffleFailedRef.current = true') &&
    appTsx.includes('if (shuffleFailedRef.current) completeShuffle(result)'));
check('Magistrado/Fiesta/desbloqueos caídos desbloquean su flujo',
    appTsx.includes('onError={continueToResults}') &&
    appTsx.includes('dismissPartyMessage(); }}') &&
    appTsx.includes('onError={dismissUnlocks}'));
check('drawers caídos avisan solo si están abiertos',
    appTsx.includes('fallback={settingsOpen ? <ChunkFallback') &&
    appTsx.includes('fallback={categoriesOpen ? <ChunkFallback') &&
    appTsx.includes('fallback={howToPlayOpen ? <ChunkFallback'));
const setupView = read('components/views/SetupView.tsx');
check('SetupView: 5 fronteras (resumen de noche, 2 pestañas, estadísticas ×2) con aviso en línea',
    countBoundaries(setupView) === 5 &&
    setupView.includes('onError={() => setShowNightSummary(false)}') &&
    setupView.includes('InlineChunkFallback'));
const systemSection = read('components/settings/SystemSection.tsx');
check('Ajustes → Sistema: los 4 estados de instalación',
    ['installed', 'prompt', 'ios-manual', 'browser-menu']
        .every(state => systemSection.includes(`installAdvice === '${state}'`)) &&
    systemSection.includes('promptInstall()') &&
    systemSection.includes('Añadir a'));
const keywords = read('components/settings/settingsUtils.ts');
check('buscador de ajustes encuentra «instalar»/«offline»',
    keywords.includes('instalar instalacion offline'));
const manual = read('components/manual/manualData.ts');
check('manual documenta instalar y jugar sin conexión',
    manual.includes('Instalar y jugar sin conexión') &&
    manual.includes('nunca a mitad de una ronda'));

if (failures > 0) {
    console.error(`\n${failures} guarda(s) PWA en rojo.`);
    process.exit(1);
}
console.log('PWA y resiliencia en verde.');
