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

// 2. CSS global: foco, objetivos, contraste, colores forzados.
const css = read('index.css');
ok(css.includes(':focus-visible') && css.includes('outline: 2px solid currentColor'),
    'foco visible global');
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
ok(identity.includes("role={!isHolding && !isOracleLockedOpen ? 'button' : undefined}"),
    'carta revelada sin rol botón: el contenido se puede leer');
ok(identity.includes("'Carta revelada.'") && !/aria-live[^>]*>\s*\{[^}]*player\.(word|role)/.test(identity),
    'aria-live neutro, sin rol/palabra');
const swipe = read('components/SwipeRevealCard.tsx');
ok(swipe.includes('revealedRef') && swipe.includes('color: readableOn(color)'),
    'swipe: foco al contenido al revelar y SIGUIENTE legible');
const memory = read('components/MemoryRevealCard.tsx');
ok(memory.includes('(palabra correcta)') && memory.includes('role="progressbar"'),
    'memoria: marca sr-only de la correcta y progreso semántico');
const oracle = read('components/views/OracleSelectionView.tsx');
ok(oracle.includes('e.detail === 0') && oracle.includes('headingRef'),
    'oráculo: puerta abrible sin mantener y foco al abrir');
const results = read('components/views/ResultsView.tsx');
ok(results.includes('decryptNow') && results.includes('aria-expanded={isExpanded}'),
    'resultados: descifrado sin mantener y filas con aria-expanded');

// 4. Diálogos que no usaban la trampa.
ok(read('components/views/SetupView.tsx').includes('hydrationDialogRef'),
    'hidratación: alertdialog con trampa de foco');
const debug = read('components/DebugConsole.tsx');
ok(debug.includes('shortcutsDialogRef') && debug.includes('simulatorDialogRef'),
    'debug: atajos y simulador con trampa de foco');
ok(read('components/manual/ManualView.tsx').includes('data-sidebar-close'),
    'manual: foco entra/sale del índice móvil');
ok(read('components/Onboarding.tsx').includes('data-dialog-initial'),
    'onboarding: foco inicial en el título del paso');

// 5. Movimiento reducido también en JS (duraciones), no solo CSS.
ok(read('components/CardShuffle.tsx').includes('prefersReducedMotion()'),
    'barajado: duración JS respeta ajuste in-app y modo ligero');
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

console.log(`\nAccesibilidad: ${checked - failures}/${checked} OK`);
if (failures > 0) process.exit(1);
