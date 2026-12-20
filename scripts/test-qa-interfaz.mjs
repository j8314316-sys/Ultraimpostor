#!/usr/bin/env node
/**
 * Regresiones de la re-QA de interfaz (2026-12-14, escritorio;
 * correcciones pensadas para OnePlus 9 ~412×915).
 *
 * Chequeos estáticos sobre el código fuente: cada arreglo de la
 * lista de la QA deja aquí una guarda para que no vuelva en
 * silencio. No sustituye la prueba en el móvil.
 */
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
let failures = 0;
let checked = 0;
const ok = (cond, label) => {
    checked++;
    if (cond) console.log(`OK  ${label}`);
    else { failures++; console.log(`FALLO  ${label}`); }
};

const ratio = (hexA, hexB) => {
    const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16));
    const lum = (c) => {
        const v = c.map((x) => x / 255)
            .map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
        return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    };
    const [x, y] = [lum(rgb(hexA)), lum(rgb(hexB))].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
};

console.log('\n== QA INTERFAZ 2026-12-14 ==');

// 1. Manchas del fondo contenidas y nombre legible en el reparto.
const bg = read('components/Background.tsx');
ok(!/opacity: isLuminous \? 0\.[456]/.test(bg), 'aura sin opacidades que lavan el texto');
ok(bg.includes("phase !== 'setup'"), 'aura atenuada fuera de setup (reparto/resultados)');
const card = read('components/IdentityCard.tsx');
ok(!card.includes("linear-gradient(135deg, #ffffff"), 'nombre sin degradado blanco que se lava');
ok(card.includes('color: theme.text'), 'nombre en color de texto del tema');
ok(card.includes('Mantener pulsado</p>') && card.includes('rounded-full border'), 'textos de acción sobre pastilla sólida');
const revealing = read('components/views/RevealingView.tsx');
ok(revealing.includes('background: theme.cardBg'), 'puerta neutra con fondo sólido');
// Abandonar vive en el pie en flujo de RevealingView (contenedor
// relativo de alto animado); dentro se desliza a la fila única en
// decisión, acotado al 46% para no pisar chip/puntos a 412px.
ok(/Abandonar ronda/.test(revealing) && revealing.includes('min-h-[44px] px-4 border text-xs')
    && revealing.includes("maxWidth: decisionStretched ? '46%' : '100%'")
    && !revealing.includes('absolute bottom-[calc(0.75rem')
    && !revealing.includes('fixed bottom'),
    'Abandonar ronda ≥44px, en el pie en flujo y sin desbordar a 412px');

// 2. Medalla/desbloqueo sobre panel sólido, sin blur.
const unlock = read('components/progression/UnlockNotification.tsx');
ok(unlock.includes("backgroundColor: '#0f172a'"), 'desbloqueo con panel sólido');
ok(!unlock.includes('backdropFilter'), 'desbloqueo sin backdrop-blur');

// 3. Interruptor apagado distinguible.
const toggle = read('components/settings/SettingsComponents.tsx');
ok(!toggle.includes("'rgba(255,255,255,0.1)'"), 'toggle y volumen apagados no son blanco sobre blanco');
ok(toggle.includes("withAlpha(theme.sub, '8C')"), 'toggle apagado con pista teñida y borde');

// 4. X de cierre sólida en ajustes y categorías.
for (const [file, label] of [['components/SettingsDrawer.tsx', 'ajustes'], ['components/CategorySelector.tsx', 'categorías']]) {
    const src = read(file);
    ok(!src.includes("withAlpha(theme.bg, '80')"), `X de ${label} sin fondo translúcido`);
    // Bloque C: en ajustes la X vive en la cabecera fija; en
    // categorías sigue flotante con su aire superior.
    ok(label === 'ajustes'
        ? src.includes('sticky top-0 z-30') && src.includes('aria-label="Cerrar ajustes"')
        : src.includes('pt-[calc(4.75rem+env(safe-area-inset-top))]'),
        `${label} con X sólida sin tapar contenido`);
}

// 5. EMPEZAR sin resplandor blur e input activo.
const setup = read('components/views/SetupView.tsx');
ok((setup.match(/blur-3xl/g) || []).length === 1, 'sin resplandor blur tras EMPEZAR (solo queda el radial del logo)');
ok(!setup.includes("withAlpha(theme.border, '80')"), 'input de jugador sin fondo gris de borde');
ok(setup.includes('placeholder:opacity-80'), 'placeholder del jugador legible');
const css = read('index.css');
ok(css.includes('::placeholder') && css.includes('color: inherit'), 'placeholder hereda color de texto');

// 6. Textos pegados: un solo nodo con plantilla / espacio real.
ok(read('components/PresetsScreen.tsx').includes("Sois ${table.playerCount}") , 'presets: «Sois N» con espacio y plural correcto');
ok(read('components/settings/CategoryLogicSection.tsx').includes('(de 2 a ${totalCategories - 1})'), 'anti-repetición: «de 2 a N» con espacios');
ok(read('components/settings/SystemSection.tsx').includes('hay ${players} en la mesa'), 'magistrado: «hay N en la mesa» con espacios');
ok(read('components/NightSummary.tsx').includes("{summary.totalRounds}{' '}"), 'resumen: número y etiqueta separados');
ok(read('components/views/ResultsView.tsx').includes("{totalSessions}{' '}"), 'resultados: número y etiqueta separados');

// 7. Iconos de categoría visibles y 44px.
const grid = read('components/categorySelector/CategoryGrid.tsx');
ok((grid.match(/size=\{20\}/g) || []).length >= 3, 'iconos de categoría a 20px visibles');
ok((grid.match(/w-11 h-11 shrink-0 rounded-full border/g) || []).length >= 3, 'acciones de categoría 44px con chip');

// 8. Manual: resaltado AA, Limpiar con texto.
const mark = read('components/manual/manualSearch.tsx');
ok(mark.includes("backgroundColor: '#fde047'") && ratio('#713f12', '#fde047') >= 4.5,
    `resaltado del manual AA (${ratio('#713f12', '#fde047').toFixed(1)}:1)`);
const manual = read('components/manual/ManualView.tsx');
ok(manual.includes('Limpiar') && (manual.match(/searchField\('manual-search-/g) || []).length === 2,
    'limpiar búsqueda con texto en escritorio y móvil, no otra X');
ok(read('components/manual/ManualSection.tsx').includes('leading-[1.2] pt-2'), 'título del manual sin acento recortado');
// Noche 2026-12-20: buscar montaba todas las secciones y cada
// ilustración se importaba aunque su subsección estuviera cerrada
// o fuera de pantalla (las 16 escenas de golpe).
{
    const section = read('components/manual/ManualSection.tsx');
    ok(section.includes('enabled={isOpen}') &&
        section.includes('IntersectionObserver') &&
        section.includes("rootMargin: '600px 0px'") &&
        section.includes('if (!enabled || !near) return;'),
        'manual: ilustraciones solo al abrir su subsección y acercarse a pantalla');
    ok(read('components/manual/ManualView.tsx').includes('useDeferredValue(searchQuery)') &&
        read('components/manual/manualSearch.tsx').includes('normalizedCache'),
        'manual: búsqueda diferida y resaltado con caché de normalización');
}

// 9. Encabezado de ajustes coherente con la pestaña.
const drawer = read('components/SettingsDrawer.tsx');
ok(drawer.includes("{searching ? 'Buscar ajustes' : activeTab}") && !drawer.includes('toUpperCase()'),
    'encabezado de ajustes según pestaña activa, en frase');
// Noche 2026-12-20: con el primer carácter la consulta diferida
// aún es '' y las secciones se montaban todas sin filtrar.
ok(drawer.includes('const sectionSearchQuery = !searching') &&
    !drawer.includes('searchQuery={deferredSearchQuery}'),
    'buscar ajustes filtra desde el primer carácter, sin montar todo');

// 10. Puerta de paso descrita con veracidad.
ok(read('components/settings/SensorialSection.tsx').includes('La primera carta siempre pide confirmar'),
    'descripción de la puerta aclara la primera carta');

// 11. Bloque 1 mañana 2026-12-14: pantallas y extremos.
// Avisos pastel fijos fuera de las pantallas auditadas (en temas
// claros caían a ~2:1); se usa alertTextColor según el tema.
for (const file of [
    'components/UserCategoriesPanel.tsx', 'components/NightSummary.tsx',
    'components/categorySelector/SavePresetModal.tsx', 'components/PlayerBank.tsx',
    'components/settings/PresetsSection.tsx', 'components/settings/MemorySection.tsx',
    'components/views/SetupView.tsx', 'components/views/ResultsView.tsx',
    'components/views/OracleSelectionView.tsx',
]) {
    const src = read(file);
    ok(!/text-(red|amber|green|pink|emerald)-(200|300|400)\b/.test(src),
        `${file.split('/').pop()} sin texto pastel fijo de aviso`);
    ok(src.includes('alertTextColor'), `${file.split('/').pop()} usa alertTextColor`);
}
// Blanco sobre casi nada / acento sin readableOn.
const preview = read('components/categorySelector/PreviewModal.tsx');
ok(preview.includes('readableOn(theme.accent)') && preview.includes('Desmarcar categoría')
    && preview.includes('color: theme.text'),
    'vista previa: desmarcar legible en temas claros');
ok(read('components/PartyNotification.tsx').includes('color: readableOn(theme.accent)'),
    'altavoz Fiesta: botón con readableOn');
ok(!read('components/PartyNotification.tsx').includes('p-4 pr-20'),
    'aviso Fiesta sin doble padding derecho');
const profile = read('components/progression/PlayerProfileView.tsx');
ok(profile.includes('${MEDALS.length}') && profile.includes('${TROPHIES.length}') &&
   profile.includes('${COLLECTIBLES.length}') && !profile.includes('/75'),
    'perfil: contadores desde el catálogo, no /75 a mano');
ok(profile.includes('readableAccent(theme)') && profile.includes('readableInkOnCard(theme, progression.rank.color)'),
    'perfil: acento y rango legibles sobre la tarjeta del tema');
ok(!profile.includes('opacity-30') && !profile.includes('opacity-20'),
    'perfil: bloqueados dentro del rango del contraste reforzado');
// Diálogos centrados con scroll seguro (m-auto/my-auto, no items-center).
for (const [file, label] of [
    ['components/categorySelector/PreviewModal.tsx', 'vista previa'],
    ['components/categorySelector/SavePresetModal.tsx', 'guardar conjunto'],
    ['components/progression/UnlockNotification.tsx', 'desbloqueo'],
    ['components/MagistradoAnnouncement.tsx', 'magistrado'],
]) {
    ok(/(m-auto|my-auto)/.test(read(file)), `${label}: centrado con margen auto (scroll seguro)`);
}
// Texto grande escala también los px; contraste reforzado cubre 75/80.
ok(css.includes('html[data-text="large"]') && read('App.tsx').includes("setAttribute('data-text', 'large')"),
    'texto grande escala etiquetas en px (data-text)');
ok(css.includes('[data-contrast="high"] .opacity-80') && css.includes('[data-contrast="high"] ::placeholder'),
    'contraste reforzado cubre opacidad 80 y placeholder');
ok(css.includes('.animate-flip-in') && css.includes('.animate-flip-out'),
    'volteo del temporizador definido en CSS');
// Estados vacíos y textos.
ok(read('components/settings/StatsSection.tsx').includes('El velo aún no guarda trayectorias'),
    'clasificación vacía explicada');
ok(read('components/settings/SettingsComponents.tsx').includes('cardSurface(theme)')
   && read('components/settings/SettingsComponents.tsx').includes('readableAccentOnTint'),
    'ajustes: cabecera sólida y acento AA sobre su tinte');
ok(read('components/settings/VisualEngineSection.tsx').includes('disabled={materialDesign}'),
    'Material activo: selector de temas bloqueado, guardado intacto');
ok(!read('components/settings/SettingsComponents.tsx').includes('withAlpha(theme.bg')
   && !read('components/DebugConsole.tsx').includes('withAlpha(theme.bg'),
    'sin withAlpha sobre degradado (color inválido)');
ok(read('App.tsx').includes('roundIdAtSchedule'),
    'avance diferido con token de ronda e índice');
ok(read('components/MemoryRevealCard.tsx').includes('onMemorizedRef'),
    'Memoria: callbacks en refs, sin atasco en reveal');
ok(read('components/IdentityCard.tsx').includes('activePointerId') &&
   read('components/SwipeRevealCard.tsx').includes('activePointerId'),
    'cartas: solo suelta el puntero que empezó el gesto');
ok(read('components/UserCategoriesPanel.tsx').includes('Todavía no tienes categorías propias'),
    'categorías propias: estado vacío');
ok(read('components/PlayerBank.tsx').includes('Ningún perfil guardado coincide'),
    'banco: vacío por búsqueda con texto propio');
ok(read('components/Onboarding.tsx').includes('Atrás') && read('components/Onboarding.tsx').includes('Saltar'),
    'onboarding con botones Atrás y Saltar');
ok(!setup.includes('Espere {hydrationTimer}'), 'hidratación en tú («Espera»)');
// Descargas con fallback a copiar, como la de ajustes.
ok(read('components/UserCategoriesPanel.tsx')
    .includes('No se pudo descargar; usa «Copiar»'),
    'descarga de categorías propias con fallback a copiar');

// Ciclo 5: menores objetivos con guarda.
ok(read('hooks/useGameState.ts').includes('forceImpostorIds: (prev.debugState.forceImpostorIds ?? [])'),
    'quitar jugador poda su forzado de Centinela');
ok(!read('hooks/useProgression.ts').includes("'sesion-sin-storage'"),
    'sin sessionStorage cada arranque es sesión nueva');
ok(read('components/settings/StatsSection.tsx').includes('stats.totalRounds > 0'),
    'estadísticas vacías no niegan rondas del historial');
ok(read('components/DebugConsole.tsx').includes("e.key === 'Escape' && !showShortcuts"),
    'Esc con ayuda de atajos cierra solo la ayuda');
ok(read('components/UserCategoriesPanel.tsx').includes('Pistas extra importadas'),
    'categorías propias: pistas extra visibles al editar');
ok(setup.includes('partyRoleNamesForTable') && !setup.includes('PARTY_ROLE_INFO[role].name'),
    'resumen Fiesta de setup sin «Bufón, Bufón»');

console.log(`\nQA interfaz: ${checked - failures}/${checked} OK`);
if (failures > 0) process.exit(1);
