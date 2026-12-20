#!/usr/bin/env node
/**
 * Guardas de accesibilidad (bloque 4, mañana 2026-12-14).
 *
 * Chequeos estáticos sobre el código fuente: cada arreglo del
 * bloque deja aquí una guarda para que no vuelva en silencio.
 * No sustituye probar con TalkBack/teclado en el OnePlus 9.
 *
 * Invariante de secreto que atraviesa todo: ningún aria-live
 * anuncia rol/palabra; los anuncios son neutros («Carta
 * revelada.») y el contenido secreto solo existe en el DOM tras
 * el gesto de su dueño.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
let failures = 0;
let checked = 0;
const ok = (cond, label) => {
    checked++;
    if (cond) console.log(`OK  ${label}`);
    else { failures++; console.log(`FALLO  ${label}`); }
};

console.log('\n== ACCESIBILIDAD ==');

// 1. Núcleo: trampa de foco con visibilidad real y foco inicial
// preferente; hook de foco para vistas que sustituyen pantalla.
const dialog = read('hooks/useDialog.ts');
ok(dialog.includes('getClientRects') && dialog.includes('data-dialog-initial'),
    'useDialog: enfocables por caja real y [data-dialog-initial]');
ok(dialog.includes('export function useInitialFocus'),
    'useInitialFocus para puertas/decisiones/resultados');
ok(dialog.includes('dialogStack'), 'pila de diálogos (Escape solo cierra el superior)');
// El foco inicial va al título (tabIndex -1, fuera de la lista de
// controles y antes que el primero): la trampa envuelve por orden
// de documento, no solo en el primer/último control, o un
// Shift+Tab desde el título salía a la pantalla de detrás.
ok(dialog.includes('compareDocumentPosition') && dialog.includes('itemBefore') && dialog.includes('itemAfter'),
    'useDialog: la trampa envuelve también desde el título inicial y el contenedor');
// El Escape de un panel inline cancela el panel aunque el foco esté
// fuera de él (antes cerraba el drawer y la confirmación quedaba
// abierta para la próxima apertura), sin robar el Escape de un
// diálogo anidado encima ni actuar con el drawer cerrado (inert).
ok(dialog.includes('inlineAlertStack') && dialog.includes("window.addEventListener('keydown', onKeyDownCapture, true)"),
    'alertdialog inline: Escape propio en captura, con pila');
ok(dialog.includes("panel.closest('[inert]')") && dialog.includes('targetDialog !== panelDialog'),
    'alertdialog inline: no intercepta con drawer cerrado ni sobre diálogo anidado');

// 2. CSS global: foco, objetivos, contraste, colores forzados.
const css = read('index.css');
ok(css.includes(':focus-visible') && css.includes('outline: 2px solid currentColor') &&
    css.includes('box-shadow: 0 0 0 2px #ffffff, 0 0 0 4px #000000'),
    'foco visible global con doble anillo (contrasta en los 29 temas)');
ok(read('components/views/ResultsView.tsx').includes('onPointerCancel={handlePointerUpOrLeave}') &&
    read('components/views/ResultsView.tsx').includes('holdPointerIdRef'),
    'descifrar: pointercancel y segundo dedo no completan el gesto');
ok(css.includes('min-width: 2.75rem') && css.includes('min-height: 2.75rem'),
    'objetivos ≥44×44 en botones');
ok(css.includes('@media (forced-colors: active)'), 'colores forzados (High Contrast)');
ok(css.includes('@media (prefers-contrast: more)'), 'prefers-contrast del sistema');
ok(css.includes('[data-contrast="high"] .opacity-55:not([disabled])'),
    'contraste reforzado sin levantar deshabilitados');
ok(css.includes('[data-motion="reduced"]') && css.includes('prefers-reduced-motion'),
    'movimiento reducido: sistema y ajuste in-app');

// 3. Cartas secretas: alternativa sin mantener pulsado (teclado
// alterna, clic sintético de lector detail 0) y contenido legible
// al revelar (sin rol botón que lo vuelva presentacional).
const identity = read('components/IdentityCard.tsx');
ok(identity.includes('toggleReveal') && identity.includes('e.detail === 0'),
    'carta hold: Enter/clic de lector alterna revelar/ocultar');
ok(identity.includes("isHolding ? 'group' : 'button'")
    && identity.includes('Recorre su contenido con el lector'),
    'carta revelada como grupo etiquetado: contenido legible y Enter oculta');
ok(identity.includes("'Carta revelada.'") && !/aria-live[^>]*>\s*\{[^}]*player\.(word|role)/.test(identity),
    'aria-live neutro, sin rol/palabra');
const swipe = read('components/SwipeRevealCard.tsx');
ok(swipe.includes('revealedRef') && swipe.includes('color: readableOn(color)'),
    'swipe: foco al contenido al revelar y SIGUIENTE legible');
const memory = read('components/MemoryRevealCard.tsx');
ok(memory.includes('(palabra correcta)') && memory.includes('role="progressbar"'),
    'memoria: marca sr-only de la correcta y progreso semántico');
const oracle = read('components/views/OracleSelectionView.tsx');
ok(oracle.includes('e.detail === 0') && oracle.includes('shellRef'),
    'oráculo: puerta abrible sin mantener y foco neutro al abrir');
const results = read('components/views/ResultsView.tsx');
ok(results.includes('decryptNow') && results.includes('aria-expanded={isExpanded}'),
    'resultados: descifrado sin mantener y filas con aria-expanded');

// 4. Diálogos que no usaban la trampa.
ok(read('components/views/SetupView.tsx').includes('hydrationDialogRef'),
    'hidratación: alertdialog con trampa de foco');
const debug = read('components/DebugConsole.tsx');
ok(debug.includes('shortcutsDialogRef'),
    'debug: atajos con trampa de foco');
ok(debug.includes('useTabList(') && debug.includes('tabList.tabProps(tab.id)') &&
    debug.includes('tabList.panelProps(activeTab)') &&
    debug.includes('aria-label="Consola Centinela de depuración"') &&
    !debug.includes('transition-all'),
    'debug: pestañas APG, región nombrada y sin transition-all');
ok(read('components/manual/ManualView.tsx').includes('data-sidebar-close'),
    'manual: foco entra/sale del índice móvil');
// Escape con el índice abierto cierra solo el índice: captura en
// window, antes que el listener del diálogo en document (en el
// mismo nodo, registrado después, no lo detenía).
ok(read('components/manual/ManualView.tsx').includes("window.addEventListener('keydown', onKey, true)"),
    'manual: Escape cierra primero el índice, no el manual');
ok(read('components/Onboarding.tsx').includes('data-dialog-initial'),
    'onboarding: foco inicial en el título del paso');

// 5. Movimiento reducido también en JS (duraciones), no solo CSS.
ok(read('components/ShufflePassScene.tsx').includes('prefersReducedMotion()'),
    'barajado: movimiento reducido y modo ligero aterrizan en pase estático');
ok(read('components/MagistradoAnnouncement.tsx').includes('skipFanfare'),
    'magistrado: sin fanfarria con movimiento reducido');
ok(read('components/progression/PrestigeSequence.tsx').includes("reducedMotion ? 'reveal' : 'flash'"),
    'prestigio: sin destello ni un fotograma con movimiento reducido');

// 6. Confirmaciones de doble toque con tiempo suficiente.
const root = new URL('..', import.meta.url).pathname;
const walk = (dir) => readdirSync(dir).flatMap((entry) => {
    if (entry === 'node_modules' || entry === 'dist' || entry === '.git') return [];
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
});
const sources = walk(root).filter((f) => /\.tsx?$/.test(f));
let shortConfirms = 0;
for (const file of sources) {
    const text = readFileSync(file, 'utf8');
    if (/setConfirm\w*\(false\), (2500|3000|4000)\)/.test(text)) shortConfirms++;
    if (/setDeleteConfirmId\(null\), (2500|3000)\)/.test(text)) shortConfirms++;
}
ok(shortConfirms === 0, 'confirmaciones de doble toque ≥10 s (sin caducidad de 2,5–4 s)');

// 7. Contraste: acento como texto vía readableAccent y sin doble
// atenuación (theme.sub ya es AA; con opacity caía a ~3:1).
let rawAccentText = 0;
let dimmedSub = 0;
for (const file of sources.filter((f) => f.endsWith('.tsx'))) {
    const text = readFileSync(file, 'utf8');
    // También el acento crudo tras ternario (color: x ? theme.accent),
    // que la primera versión de esta guarda no veía (bloque 5).
    for (const m of text.match(/(?<![A-Za-z])color:[^},]*?(?:\?\s*|:\s*)theme\.accent\b/g) || []) {
        if (!m.includes('readableOn(')) rawAccentText++;
    }
    for (const tag of text.match(/<[A-Za-z][^<>]*>/g) || []) {
        if (tag.includes('theme.sub') &&
            /\bopacity-(20|25|30|35|40|45|50|55|60|65|70|75|80)\b/.test(tag) &&
            !tag.includes('disabled:opacity')) dimmedSub++;
    }
}
ok(rawAccentText === 0, `sin texto en acento crudo (readableAccent) — quedan ${rawAccentText}`);
ok(dimmedSub === 0, `sin theme.sub atenuado por opacidad — quedan ${dimmedSub}`);

// 8. Inputs: combobox del banco y errores asociados.
const setup = read('components/views/SetupView.tsx');
ok((setup.match(/role="combobox"/g) || []).length === 2 &&
   (setup.match(/role="listbox"/g) || []).length === 2,
    'autocompletado combobox/listbox en ambos layouts');
ok(setup.includes('aria-activedescendant') && setup.includes('player-name-error'),
    'combobox con activedescendant y error asociado');
ok(read('components/categorySelector/SavePresetModal.tsx').includes('category-set-error'),
    'guardar conjunto: error asociado al input');
ok(read('index.html').includes('lang="es-ES"'), 'lang es-ES');
ok(read('App.tsx').includes('<main'), 'landmark main');

// 9. Tablist completo (bloque 5): hook APG compartido y los seis
// sitios con pestañas de verdad. Filtros/decisiones/interruptores
// siguen con aria-pressed a propósito (no son pestañas).
const tabList = read('hooks/useTabList.ts');
ok(tabList.includes("role: 'tablist'") && tabList.includes("role: 'tab'") &&
   tabList.includes("role: 'tabpanel'") && tabList.includes("'aria-selected'") &&
   tabList.includes("'aria-controls'") && tabList.includes("'aria-labelledby'"),
    'useTabList: tablist/tab/tabpanel enlazados');
ok(tabList.includes('ArrowRight') && tabList.includes('ArrowLeft') &&
   tabList.includes("'Home'") && tabList.includes("'End'") &&
   tabList.includes('tabIndex: active === id ? 0 : -1'),
    'useTabList: flechas/Inicio/Fin y tabindex itinerante');
for (const [file, label] of [
    ['components/views/SetupView.tsx', 'setup inferior'],
    ['components/SettingsDrawer.tsx', 'ajustes'],
    ['components/GameModeWithTabs.tsx', 'modos'],
    ['components/progression/PlayerProfileView.tsx', 'perfil'],
    ['components/settings/VisualEngineSection.tsx', 'temas'],
    ['components/CategorySelector.tsx', 'lista/colecciones'],
]) {
    const text = read(file);
    ok(text.includes('tabListProps') && text.includes('tabProps(') && text.includes('panelProps('),
        `tablist completo en ${label}`);
}

// 10. Foco en setup (bloque 5): quitar/mover no pierde el foco a
// <body> ni al deshabilitarse el botón del borde; anuncios neutros
// del orden de paso para lector.
ok(setup.includes('handleRemovePlayerWithFocus') &&
   setup.includes('handleMovePlayerWithFocus') &&
   setup.includes('data-player-action') &&
   setup.includes('playerAnnouncementRegion'),
    'setup: foco y anuncio al quitar/mover/rotar jugadores');
ok(read('components/PlayerCardPremium.tsx').includes('data-player-action="remove"'),
    'tarjeta clásica: acciones localizables para devolver el foco');

// 11. Solo favoritas con deshacer (bloque 5): acceso rápido de mesa
// reversible, sin tocar el sorteo ni el secreto.
const categories = read('components/CategorySelector.tsx');
// Bloque C: el deshacer es común a toda acción en bloque.
ok(categories.includes('handleOnlyFavorites') && categories.includes('selectionUndo') &&
   categories.includes('Solo favoritas') && categories.includes('Deshacer'),
    'categorías: «Solo favoritas» en un toque, con deshacer');

// 12. Foco inicial neutro en pantallas secretas (noche 2026-12-14):
// el título de decisión/Oráculo dice el rol y TalkBack lee en voz
// alta el elemento enfocado al abrirse; el foco va a un contenedor
// neutro y el título es la siguiente parada al deslizar.
const decisionShell = read('components/DecisionShell.tsx');
const oracleView = read('components/views/OracleSelectionView.tsx');
ok(decisionShell.includes('aria-label={`Decisión privada de ${playerName}`}') &&
   decisionShell.includes('ref={shellRef}') &&
   !decisionShell.includes('headingRef'),
    'decisiones: foco inicial neutro, sin anunciar el rol');
ok(oracleView.includes('aria-label={`Carta privada de ${oraclePlayer.name}`}') &&
   oracleView.includes('ref={shellRef}') &&
   !oracleView.includes('headingRef'),
    'Oráculo: foco inicial neutro, sin anunciar el rol');
ok(read('hooks/useDialog.ts').includes('contenedor neutro'),
    'useInitialFocus documenta la regla del foco neutro');

// 13. Foco inicial en el encabezado, no en «Cerrar» (noche
// 2026-12-14): cada diálogo no secreto marca su título con
// tabIndex={-1} + data-dialog-initial. Sin marca a propósito:
// guardar conjunto (abre en el campo de nombre), Magistrado
// (botón principal al aparecer) e hidratación (el contenedor
// alertdialog anuncia título+descripción vía labelledby).
for (const [file, label, count] of [
    ['components/categorySelector/PreviewModal.tsx', 'vista previa de categoría', 1],
    ['components/manual/ManualView.tsx', 'manual', 1],
    ['components/progression/PlayerProfileView.tsx', 'perfil', 1],
    ['components/progression/PrestigeSequence.tsx', 'prestigio', 1],
    ['components/NightSummary.tsx', 'resumen de la noche', 1],
    ['components/SettingsDrawer.tsx', 'ajustes', 1],
    ['components/CategorySelector.tsx', 'categorías', 1],
    ['components/views/SetupView.tsx', 'progresión', 1],
    ['components/progression/UnlockNotification.tsx', 'desbloqueos', 1],
    ['components/PartyNotification.tsx', 'Fiesta altavoz (el mensaje)', 1],
    ['components/DebugConsole.tsx', 'atajos de debug', 1],
    ['components/views/ResultsView.tsx', 'revisar una carta', 1],
    ['App.tsx', 'ronda restaurada', 1],
    ['components/Onboarding.tsx', 'onboarding', 1],
    ['components/PlayerBank.tsx', 'banco de jugadores', 1],
]) {
    const text = read(file);
    const marks = (text.match(/tabIndex=\{-1\} data-dialog-initial|data-dialog-initial[^>]*tabIndex=\{-1\}|tabIndex=\{-1\}\s*\n?\s*data-dialog-initial/g) || []).length;
    ok(marks >= count, `foco inicial en el encabezado: ${label}`);
}
ok(dialog.includes('preferredVisible') && dialog.includes("closest('[aria-hidden=\"true\"], [inert]')"),
    'useDialog: la marca inicial debe ser visible de verdad');
// Excepciones deliberadas y secreto: sin marca.
const savePreset = read('components/categorySelector/SavePresetModal.tsx');
ok(!savePreset.includes('data-dialog-initial') && savePreset.includes('autoFocus'),
    'guardar conjunto: abre en el campo de nombre, sin marca');
const magistrado = read('components/MagistradoAnnouncement.tsx');
ok(!magistrado.includes('data-dialog-initial') && magistrado.includes('continueRef'),
    'Magistrado: foco al botón principal, sin marca');
ok(!setup.includes('id="hydration-title" tabIndex'),
    'hidratación: anuncia título+descripción, sin marca en el título');
for (const [file, label] of [
    ['components/DecisionShell.tsx', 'decisiones'],
    ['components/views/OracleSelectionView.tsx', 'Oráculo fase previa'],
    ['components/IdentityCard.tsx', 'carta hold'],
    ['components/SwipeRevealCard.tsx', 'carta swipe'],
]) {
    ok(!read(file).includes('data-dialog-initial'),
        `secreto sin marca de foco inicial: ${label}`);
}
ok(read('components/progression/PrestigeSequence.tsx').includes('continueRef'),
    'prestigio: Continuar recibe el foco al completarse');
const userCats = read('components/UserCategoriesPanel.tsx');
ok(userCats.includes('useInlineAlertDialog') && userCats.includes('data-alert-cancel') &&
   userCats.includes('data-inline-alert'),
    'descartar categoría propia: foco en la opción segura y Escape local');

// 14. Avisos que caducan (noche 2026-12-14): región viva
// persistente en App, un temporizador por aviso con pausa y
// cierre, importantes a 30 s; Fiesta pausa con tiempo restante.
const app = read('App.tsx');
ok(app.includes('data-live-region') && app.includes('aria-atomic="true"') &&
   app.includes('announceToast'),
    'App: región viva persistente para los avisos');
ok(app.includes('storage: 30000') && app.includes('catalog: 30000') &&
   !app.includes('setStorageWarning(null), 6000') &&
   !app.includes('setCatalogWarning(false), 6000'),
    'App: avisos importantes a 30 s, sin temporizadores que se pisan');
ok(app.includes('pauseToast') && app.includes('resumeToast') &&
   app.includes('Cerrar aviso:'),
    'App: avisos con pausa al enfocar/hover y cierre manual');
const partyHook = read('hooks/usePartyPrompts.ts');
ok(partyHook.includes('pausePartyMessage') && partyHook.includes('remainingRef') &&
   partyHook.includes('MAX_PAUSE_MS'),
    'Fiesta: pausa con tiempo restante y tope de 16 s');
const partyNotice = read('components/PartyNotification.tsx');
ok(partyNotice.includes('onMouseEnter={onPause}') &&
   partyNotice.includes('animationPlayState') &&
   partyNotice.includes('key={prompt}'),
    'Fiesta: pausa al enfocar/hover y barra sincronizada');

// 15. Oráculo dentro de la carta con texto grande: la sección
// central se encoge y desplaza por dentro; la carta no se encoge.
const roleContent = read('components/RoleContent.tsx');
ok(roleContent.includes('flex-1 min-h-0') && roleContent.includes('overflow-y-auto') &&
   roleContent.includes('touch-pan-y') && roleContent.includes('overscroll-contain') &&
   roleContent.includes('my-auto w-full flex flex-col items-center'),
    'Oráculo en carta: scroll interior contenido, centrado seguro');
ok(read('components/IdentityCard.tsx').includes('max-w-[364px]') &&
   read('components/IdentityCard.tsx').includes('maxHeight: reviewMode ? undefined : stretched ? 588 : 485'),
    'carta hold: tamaño completo intacto (no se arregla encogiendo)');

// 16. Memoria: las palabras perecederas se leen antes que los
// badges (DOM tras la lista, orden visual con order-*).
ok(memory.indexOf('badges.map') > memory.indexOf('<ul') &&
   memory.includes('order-2 shrink-0 flex flex-wrap') &&
   memory.includes('order-3 flex-1 min-h-0 overflow-y-auto'),
    'memoria: badges tras la lista en el DOM, visual intacto');

// 17. Multiplicador de tiempo de Memoria ×1/×1,5/×2 (noche
// 2026-12-14): helper único con redondeo al alza, saneado en los
// tres sitios que reconstruyen la config, importación con lista
// blanca que no resetea con copias antiguas y preset que conserva
// la preferencia.
const memoryTime = read('utils/memoryTime.ts');
ok(memoryTime.includes('Math.ceil(base * multiplier)') &&
   memoryTime.includes('[1, 1.5, 2]'),
    'memoria: segundos efectivos con redondeo al alza, solo ×1/×1,5/×2');
ok(read('types.ts').includes('timeMultiplier: MemoryTimeMultiplier'),
    'memoria: campo timeMultiplier en MemoryModeConfig');
const persistence = read('utils/persistence.ts');
ok((persistence.match(/sanitizeMemoryTimeMultiplier\(/g) || []).length >= 3,
    'memoria: saneado en ajustes, preset guardado y ronda pendiente');
ok(memory.includes('effectiveMemorySeconds(memoryConfig)') &&
   !memory.includes('memoryConfig.displayTime'),
    'memoria: la carta cuenta y anuncia los segundos efectivos');
const memorySection = read('components/settings/MemorySection.tsx');
ok(memorySection.includes('MEMORY_TIME_MULTIPLIERS.map') &&
   memorySection.includes('Tiempo extra para leer') &&
   memorySection.includes('aria-pressed={isActive}'),
    'memoria: selector de tiempo extra en ajustes, con aria-pressed');
ok(read('components/views/SetupView.tsx').includes('effectiveMemorySeconds(gameState.settings.memoryModeConfig)'),
    'memoria: la sala anuncia los segundos efectivos');
const system = read('components/settings/SystemSection.tsx');
ok(system.includes('currentMemoryTimeMultiplier') &&
   system.includes('m.timeMultiplier !== 1.5'),
    'memoria: importación valida el multiplicador y no resetea sin campo');
const presets = read('utils/experiencePresets.ts');
ok(presets.includes('memoryTimeMultiplier?: MemoryTimeMultiplier') &&
   presets.includes('sanitizeMemoryTimeMultiplier(context.memoryTimeMultiplier)'),
    'memoria: el preset conserva el tiempo extra de la mesa');
ok(read('hooks/useGameState.ts').includes('memoryTimeMultiplier: prev.settings.memoryModeConfig.timeMultiplier'),
    'memoria: aplicar preset pasa el multiplicador actual');
ok(read('hooks/useGameState.ts').includes('timeMultiplier: initialSettings.memoryModeConfig.timeMultiplier'),
    'memoria: perfiles antiguos heredan el multiplicador actual');


// 18. Confirmaciones de doble toque (noche 2026-12-14): ventana
// única de 30 s (TalkBack/texto grande), sin temporizadores
// sueltos sin limpieza en Oráculo/debug.
ok(read('utils/confirmWindow.ts').includes('CONFIRM_WINDOW_MS = 30000'),
    'confirmaciones: ventana única de 30 s');
ok(read('components/views/RevealingView.tsx').includes('setConfirmAbandon(false);\n    }, [gameState.currentPlayerIndex]);'),
    'confirmaciones: abandono armado no pasa al siguiente jugador');
for (const [file, label] of [
    ['components/settings/SettingsComponents.tsx', 'interruptor delicado'],
    ['components/views/OracleSelectionView.tsx', 'abandonar en Oráculo'],
    ['components/views/RevealingView.tsx', 'abandonar en revelado'],
    ['components/views/ResultsView.tsx', 'salir a la sala'],
    ['components/UserCategoriesPanel.tsx', 'borrar categoría propia'],
    ['components/CategorySelector.tsx', 'borrar conjunto'],
    ['components/DebugConsole.tsx', 'borrar historial (debug)'],
]) {
    const src = read(file);
    ok(src.includes('CONFIRM_WINDOW_MS') && !src.includes(', 10000)'),
        `confirmaciones: ${label} usa la ventana de 30 s`);
}

// 19. Pasada 04:55 (noche 2026-12-14): orden DOM de la tarjeta
// extendida, explicación de protocolo alcanzable y prestigio.
{
    const setup = read('components/views/SetupView.tsx');
    const grid = setup.slice(setup.indexOf('Extended Player Grid'));
    ok(grid.indexOf('{p.name}') > -1 &&
       grid.indexOf('{p.name}') < grid.indexOf("'order-4 mt-2"),
        'sala: TalkBack lee nombre/estadísticas antes que las acciones de la tarjeta extendida');
    const revealing = read('components/views/RevealingView.tsx');
    ok(revealing.includes('(hasSeenCurrentCard || decisionOpen)') &&
       !revealing.includes('cardVisible && protocolExplanation'),
        'explicación: tras ver la carta, no solo con ella visible (hold/Memoria)');
    ok((revealing.match(/setExplanationCovered\(true\)/g) || []).length >= 3 &&
       revealing.includes('useAutoHideOnBackground(\n        hasSeenCurrentCard && !cardVisible'),
        'explicación: se tapa al ocultar la carta y a segundo plano');
    const prestige = read('components/progression/PrestigeSequence.tsx');
    ok(!prestige.includes('tracking-[0.4em] opacity-50') &&
       prestige.includes("phase === 'done'"),
        'prestigio: nombre sin opacity-50 y flotación parada en fase final');
    ok(!identity.includes("willChange: 'opacity'") &&
       !prestige.includes("willChange: 'transform'\n"),
        'reposo: sin capas willChange permanentes en carta hold ni prestigio');
    // Auditoría de la misma pasada, sin hallazgos: ningún input o
    // textarea se queda solo con placeholder como nombre accesible.
    const tsxFiles = [];
    const walk = (dir) => {
        for (const entry of readdirSync(new URL(`../${dir}`, import.meta.url))) {
            const rel = `${dir}/${entry}`;
            if (statSync(new URL(`../${rel}`, import.meta.url)).isDirectory()) walk(rel);
            else if (entry.endsWith('.tsx')) tsxFiles.push(rel);
        }
    };
    walk('components');
    const unlabeled = [];
    for (const file of tsxFiles) {
        const src = read(file);
        for (const m of src.matchAll(/<(?:input|textarea)\b([\s\S]*?)\/>/g)) {
            if (!/aria-label|aria-labelledby|\bid=/.test(m[1])) unlabeled.push(file);
        }
    }
    ok(unlabeled.length === 0,
        'formularios: todo input/textarea con etiqueta (aria-label o label por id)');
    ok(read('components/manual/ManualView.tsx')
        .includes('aria-label="Anterior y siguiente sección"'),
        'manual: nav anterior/siguiente distinguible del índice en el rotor');
}

{
    // Noche 2026-12-14: etiquetas de estadísticas sin opacity que
    // las dejaba a 2,7-3,1:1 y targets de resultados a 44 px.
    ok(!read('components/settings/StatsSection.tsx')
        .includes('flex items-center gap-1 opacity-70'),
        'estadísticas: etiquetas «Más veces impostor» sin opacity (AA)');
    const results = read('components/views/ResultsView.tsx');
    ok(results.includes('min-h-[44px] px-2 -ml-2') &&
        results.includes('py-2 min-h-[44px]'),
        'resultados: «Volver» y «Ver Perfil» con target de 44 px');
    ok(results.includes('Sin impostor esta ronda') &&
        results.includes('impostorHintLabel(imp.word)'),
        'resultados: Falsa Alarma y pista clasificada, sin huecos');
}

{
    // Noche 2026-12-20: limpiar una búsqueda desmontaba el propio
    // botón y el foco caía a <body>. Vuelve al campo en los
    // cuatro buscadores (ajustes, manual, categorías, banco).
    ok(read('components/SettingsDrawer.tsx').includes('searchInputRef.current?.focus') &&
        read('components/manual/ManualView.tsx').includes('clearSearchAndFocus') &&
        read('components/CategorySelector.tsx').includes('searchInputRef.current?.focus') &&
        read('components/PlayerBank.tsx').includes('searchRef.current?.focus'),
        'limpiar búsqueda devuelve el foco al campo, no a <body>');
    // Resolver confirmaciones de borrado (confirmar/cancelar/
    // caducar) tampoco deja el foco en <body>.
    ok(read('hooks/useDialog.ts').includes('export function focusAfterRender') &&
        read('components/settings/PresetsSection.tsx').includes('data-delete-profile') &&
        read('components/CategorySelector.tsx').includes('data-delete-preset') &&
        read('components/UserCategoriesPanel.tsx').includes('data-delete-category') &&
        read('components/PlayerBank.tsx').includes('data-delete-bank'),
        'borrar/cancelar/caducar devuelve el foco al disparador o destino estable');
}

ok(read('components/ShufflePassScene.tsx').includes('useDialogA11y(true, finishOnce)'),
    'reparto: diálogo modal con trampa de foco, Escape salta');
ok(read('components/manual/ManualSection.tsx').includes('<h3 className="m-0">') &&
   !read('components/manual/ManualSection.tsx').includes("maxHeight: isOpen ? '2000px'"),
    'manual: subsecciones h3 y acordeón sin tope que recorte');
ok(read('components/DecisionShell.tsx').includes('aria-disabled={confirmDisabled}') &&
   read('components/DecisionShell.tsx').includes('role="radio"'),
    'decisiones: confirmar alcanzable y opciones radio');
ok(read('components/MagistradoAnnouncement.tsx').includes("phase === 'fanfare'"),
    'Magistrado: el lector no destripa la fanfarria');
ok(read('components/IdentityCard.tsx').includes('data-protocol-explanation'),
    'carta hold: tabular a la explicación no la tapa');

console.log(`\nAccesibilidad: ${checked - failures}/${checked} OK`);
if (failures > 0) process.exit(1);
