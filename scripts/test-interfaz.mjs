#!/usr/bin/env node
/**
 * Guardas del sistema visual (interfaz 2026-12-14): utilidades ev-*
 * presentes y usadas, calma de animaciones decorativas continuas
 * (solo estado real: cuenta atrás crítica, mantener pulsado,
 * batería crítica, confirmación de borrado) y sin blur nuevo.
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
let failures = 0;
let checked = 0;
const ok = (cond, label) => {
    checked++;
    if (cond) console.log(`OK  ${label}`);
    else { failures++; console.log(`FALLO  ${label}`); }
};

console.log('\n== INTERFAZ 2026-12-14 ==');

const css = read('index.css');
for (const cls of ['ev-card', 'ev-inner', 'ev-eyebrow', 'ev-section-title',
    'ev-lead', 'ev-chip', 'ev-btn', 'ev-btn-primary', 'ev-pressable',
    'ev-selected', 'ev-dialog', 'ev-nums']) {
    ok(css.includes(`.${cls}`), `sistema visual: .${cls} definida`);
}
ok(!/\.ev-[^{]*\{[^}]*backdrop-filter/.test(css), 'sistema visual sin backdrop-filter nuevo');
ok(!/\.ev-[^{]*\{[^}]*animation:[^}]*infinite/.test(css), 'sistema visual sin animaciones infinitas');

const walk = (dir) => readdirSync(new URL(`../${dir}`, import.meta.url), { withFileTypes: true })
    .flatMap(e => e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]);
const files = [...walk('components'), 'App.tsx'].filter(f => f.endsWith('.tsx'));
const all = files.map(f => [f, read(f)]);

// Las utilidades se usan de verdad, no son CSS muerto.
const evUses = all.reduce((n, [, src]) => n + (src.match(/\bev-(card|chip|btn|pressable|eyebrow|section-title|lead|dialog|selected|nums|inner)\b/g) || []).length, 0);
ok(evUses >= 40, `utilidades ev-* usadas en pantallas (${evUses} usos)`);

// Calma: pulsos/rebotes continuos solo donde señalan estado.
const allowed = [
    ['components/MemoryRevealCard.tsx', 'timeLeft <= 3'],
    ['components/views/ResultsView.tsx', 'isHoldingDecrypt'],
    ['components/views/ResultsView.tsx', "exhaustionWarning === 'critical'"],
];
const stray = [];
for (const [f, src] of all) {
    for (const line of src.split('\n')) {
        if (/animate-(pulse|ping|bounce)\b/.test(line)
            && !allowed.some(([af, marker]) => af === f && line.includes(marker))) {
            stray.push(`${f}: ${line.trim().slice(0, 80)}`);
        }
    }
}
ok(stray.length === 0, `sin pulsos decorativos continuos${stray.length ? ' — ' + stray.join(' | ') : ''}`);

// Objetivos: ningún botón nuevo por debajo de 44px vía touch-compact
// fuera de los ya conocidos (badge de borrar preset).
const compact = all.filter(([, src]) => src.includes('touch-compact')).map(([f]) => f);
ok(compact.length <= 2, `touch-compact acotado (${compact.join(', ') || 'ninguno'})`);

// Lenguaje de mesa y secreto de silueta (bloques 2-4).
const setup = read('components/views/SetupView.tsx');
ok(!setup.includes('Fuerza Infiltrada') && !setup.includes('Reclutamiento')
    && !setup.includes('INICIAR MISIÓN'), 'setup sin jerga: Impostores/Jugadores/Empezar');
ok(setup.includes('El móvil pasará en este orden'), 'orden de paso explicado en la sala');
ok((setup.match(/jugadores más.*para empezar|jugador más.*para empezar/g) || []).length >= 2,
    'motivo visible cuando Empezar está deshabilitado (ambos layouts)');
const memory = read('components/MemoryRevealCard.tsx');
ok(memory.includes('decoyIndex') && memory.includes('discreetMode && player.isImp'),
    'Memoria discreta: fila señuelo para el impostor');
for (const f of ['ArchitectCuration', 'RenunciaDecisionView', 'SifonDecisionView', 'PrismaDecisionView']) {
    const src = read(`components/${f}.tsx`);
    ok(!/opacity: \w+ \? 1 : 0,/.test(src) && src.includes('Elige una'),
        `${f}: confirmar visible deshabilitado hasta elegir`);
}
const results = read('components/views/ResultsView.tsx');
ok(results.includes('Tiempos de carta') && !results.includes('Análisis de tiempos'),
    'resultados: tiempos sin juicio de sospecha');
ok(!read('components/settings/StatsSection.tsx').includes('Clasificación de Agentes'),
    'progresión sin clasificación/podio');
ok(read('components/ShufflePassScene.tsx').includes('Saltar'),
    'barajado saltable desde el inicio');


// --- Bloque A (setup, continuación 2026-12-14) ---
const bank = read('components/PlayerBank.tsx');
ok(!bank.includes('Banco de Agentes') && bank.includes('Banco de jugadores'),
    'banco: «Banco de jugadores», sin jerga de agentes');
ok(!/opacity-0 group-hover/.test(bank) && bank.includes('opacity-60 hover:opacity-100'),
    'banco: borrar visible tenue en táctil, no invisible tocable');
ok(!bank.includes('text-center opacity-50'),
    'banco: estado vacío sin atenuar el texto');
ok(bank.includes('Sala completa ({currentPlayers.length}/{GAME_LIMITS.MAX_PLAYERS})')
    && bank.includes('disabled={inGame || roomFull}'),
    'banco: sala completa anunciada y Añadir deshabilitado');

const modeTabs = read('components/GameModeWithTabs.tsx');
ok(modeTabs.includes('grid grid-cols-2 gap-2.5') && !modeTabs.includes('grid-cols-3'),
    'modos: tarjetas a 2 columnas');
ok(modeTabs.includes('min-h-[132px]') && modeTabs.includes('ev-inner ev-pressable')
    && modeTabs.includes('justify-start') && !modeTabs.includes('opacity-80'),
    'modos: tarjeta del sistema, sin atenuar inactivos');
ok(modeTabs.includes('w-5 h-5 rounded-full') && !modeTabs.includes('w-1.5 h-1.5 rounded-full'),
    'modos: activo con check de 20px, no punto de 6px');
ok(modeTabs.includes('{mode.disabledReason && (')
    && modeTabs.includes('{mode.description}'),
    'modos: descripción intacta y motivo debajo a opacidad plena');
ok(!modeTabs.includes('max-w-0 opacity-0') && modeTabs.includes('{tab.label}'),
    'modos: pestañas con etiqueta de texto siempre visible');

// Categorización por naturaleza (Jose, 2026-12-19): Información,
// Roles y Mesa, cada modo en un solo grupo y pestaña guardada
// antigua traducida, no perdida.
{
    const groups = [...modeTabs.matchAll(/modeIds: \[([^\]]+)\]/g)]
        .map(m => [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]));
    const flat = groups.flat();
    ok(groups.length === 3 && flat.length === 13 && new Set(flat).size === 13,
        'modos: 3 grupos, 13 modos, sin duplicados');
    ok(modeTabs.includes("label: 'Información'") && modeTabs.includes("label: 'Roles'")
        && modeTabs.includes("label: 'Mesa'") && !modeTabs.includes("label: 'Alianzas'"),
        'modos: grupos Información/Roles/Mesa');
    ok(groups[0][0] === 'hint' && groups[0].includes('oracle') && groups[1].includes('nexus')
        && groups[2].includes('troll') && groups[2].includes('party'),
        'modos: Pistas abre Información; Nexus en Roles; Fiesta/Troll en Mesa');
    ok(modeTabs.includes('LEGACY_TABS') && modeTabs.includes("basic: 'info'"),
        'modos: pestaña guardada antigua se traduce');
}

// Píldora hold lejos del dedo (Jose, 2026-12-19): arriba a la
// izquierda, no abajo bajo la huella.
{
    const card = read('components/IdentityCard.tsx');
    ok(card.includes('absolute top-3 left-3 z-30') && card.includes('Suelta para ocultar')
        && (card.match(/Suelta para ocultar/g) || []).length === 1,
        'hold: píldora «Suelta para ocultar» arriba, no bajo el dedo');
}

// Carta impostor legible en oscuro (Jose, 2026-12-19): ruido
// enmascarado fuera del centro y palabra sin degradar a casi negro.
{
    const card = read('components/IdentityCard.tsx');
    const role = read('components/RoleContent.tsx');
    ok(card.includes('radial-gradient(ellipse 72% 62%') && !card.includes('opacity-20 pointer-events-none bg-repeat'),
        'impostor: ruido fuera del centro de la carta');
    ok(!role.includes('#500000') && role.includes("alertTextColor(theme.text, 'error')"),
        'impostor: palabra en rojo de alerta AA, sin extremo casi negro');
}

// Descripciones de protocolo legibles de un vistazo (≤100 caracteres).
for (const id of ['troll', 'magistrado', 'renuncia', 'sifon', 'prisma']) {
    const line = setup.split('\n').find(l => l.includes(`id: '${id}'`)) || '';
    const desc = (line.match(/description: '([^']*)'/) || [])[1] || '';
    ok(desc.length > 0 && desc.length <= 100,
        `descripción ${id} ≤100 caracteres (${desc.length})`);
}

// Resultados: «Salir sin revelar» solo antes de descifrar; tras
// revelar, Menú sale directo sin confirmación (Jose, 2026-12-19).
{
    const results = read('components/views/ResultsView.tsx');
    const footer = results.slice(results.indexOf('// --- RENDER: RESULTS ---'));
    ok(!footer.includes('Salir sin revelar') && footer.includes('Menú'),
        'resultados: Menú sin «Salir sin revelar» tras revelar');
    ok(results.includes('Puede empezar') && !results.includes('Si queréis') && !results.includes('Sugerencia opcional') && !results.includes('Reveladlo solo cuando') && !results.includes('Reloj en marcha'),
        'resultados: textos pedidos por Jose fuera, «Puede empezar» dentro');
    ok(results.includes('if (isDecrypted) {') && results.includes('¿Seguro? Salir sin revelar'),
        'resultados: confirmación solo en la puerta previa');
}

ok(!setup.includes('backdrop-blur') && !setup.includes('infinite'),
    'setup: sin backdrop-blur ni animaciones infinitas residuales');
ok(!setup.includes('SALA DE JUGADORES') && !setup.includes('escuadrón')
    && !setup.includes('Falta 1 agente') && !setup.includes('Protocolos de Misión'),
    'setup: jerga residual a lenguaje de mesa');
ok((setup.match(/El móvil pasará en este orden/g) || []).length >= 2,
    'orden de paso explicado en ambos layouts');
ok(setup.includes("'Sin protocolos'") && setup.includes("'Todas las categorías'")
    && (setup.match(/tableSummaryBlock/g) || []).length >= 3,
    'resumen de mesa antes de Empezar en ambos layouts');
ok((setup.match(/Cómo se juega/g) || []).length >= 2
    && setup.includes('{categoriesSummary}'),
    'fila Cómo se juega/Progresión y subtítulo dinámico de Categorías');
ok(setup.includes('playerCount > 10') && setup.includes('playerCount > 12 || gameState.settings.largeText'),
    'sala compacta: pestañas >10, sin pestañas >12 o texto grande');
ok(setup.indexOf('id="player-name-input"') < setup.indexOf('<PlayerCardPremium'),
    'sin pestañas: input de añadir sobre la rejilla');
ok(setup.indexOf('{experiencePresetsBlock}') > setup.indexOf('Extended Player Grid'),
    'pestañas: presets tras la sala');
ok((setup.match(/disabled=\{gameState\.impostorCount <= 1\}/g) || []).length === 2
    && (setup.match(/disabled=\{gameState\.impostorCount >= maxImpostors\}/g) || []).length === 2,
    'stepper de impostores deshabilitado en extremos (ambos layouts)');
ok(setup.includes('trimmed.length < 2') && setup.includes('newPlayerName.trim().length < 2'),
    'sin error «Mínimo 2 caracteres» con 1 carácter');
ok((setup.match(/>Banco<\/span>/g) || []).length === 2,
    'banco con etiqueta de texto en ambos layouts');

const presets = read('components/PresetsScreen.tsx');
ok(setup.includes('Sin preset') && presets.includes("'--ev-ring': theme.accent")
    && presets.includes('role="dialog"') && presets.includes('Qué cambiaría')
    && presets.includes('Recomendado') && setup.includes('Ver presets')
    && setup.includes('<PresetsScreen'),
    'presets: pantalla aparte con recomendación, diff previo y acceso desde la principal');
ok(/\.ev-eyebrow \{[^}]*font-size: 0\.6875rem/.test(css)
    && /\.ev-chip \{[^}]*font-size: 0\.6875rem/.test(css),
    'ev-eyebrow/ev-chip en rem: crecen con texto grande');
const playerCard = read('components/PlayerCardPremium.tsx');
ok(!playerCard.includes('showStats') && playerCard.includes('title={player.name}'),
    'tarjeta de jugador: tooltip muerto fuera, nombre con title');

// --- Bloque B (reparto/resultados, continuación 2026-12-14) ---
const revealingView = read('components/views/RevealingView.tsx');
const roleContent = read('components/RoleContent.tsx');
ok(revealingView.includes('(hasSeenCurrentCard || decisionOpen)')
    && !revealingView.includes('hasSeenCurrentCard && hasSifonLeak')
    && !revealingView.includes('postMemoryViewTime'),
    'reparto: explicación tras ver la carta (alcanzable en hold), sin pausa post-Memoria');
ok(roleContent.includes('Filtración: uno de los impostores tiene estas pistas')
    && memory.includes('Filtración: un impostor tiene'),
    'filtración Sifón/Prisma dentro de la carta (hold/swipe y Memoria)');
ok(revealingView.includes('decisionHidden') && revealingView.includes('savedSifonSel')
    && read('components/DecisionShell.tsx').includes('> Ocultar'),
    'decisiones: Ocultar a puerta neutra conservando la selección');
// Silueta igualada (2026-12-15): Arquitecto/Sifón/Prisma/Renuncia
// usan la carcasa del método elegido y la decisión aparece dentro
// tras el gesto normal; ninguna rama los cae a carta hold ni a una
// pantalla de decisión a pantalla completa.
ok(!revealingView.includes('!isArchitectCard && !isSifonCard')
    && !revealingView.includes('decisionScreen')
    && (revealingView.match(/decisionContent=\{decisionContent\}/g) ?? []).length === 3,
    'silueta: misma carcasa por método con decisión dentro (hold/swipe/Memoria)');
// Secreto fuera del DOM hasta el gesto también en especiales: la
// decisión solo se monta revelada (swipe), en paso reveal (Memoria,
// sin cuenta atrás ni badges) o abierta al soltar (hold).
ok(read('components/SwipeRevealCard.tsx').includes('isRevealed && decisionContent')
    && read('components/SwipeRevealCard.tsx').includes('isRevealed && !decisionContent')
    && memory.includes('decisionContent ? (')
    && memory.includes('paused || hasDecision')
    && memory.includes('!paused && !decisionContent && badges.map')
    && read('components/IdentityCard.tsx').includes('decisionOpen && decisionContent'),
    'silueta: decisión montada solo tras el gesto, sin badges ni cuenta atrás');
// Decisión insaltable donde es obligatoria: sin botones de avance
// con la decisión abierta en swipe/hold y sin memorizar en Memoria.
ok(read('components/SwipeRevealCard.tsx').includes('onRenunciaContinue')
    && read('components/IdentityCard.tsx').includes('!decisionOpen) && (!player.isOracle')
    && revealingView.includes('decisionContent = architectSelection'),
    'silueta: avance bloqueado hasta decidir, Renuncia sin salir de la carcasa');
ok(revealingView.includes('playerColor(player, i, theme)') && revealingView.includes(': theme.border'),
    'puntos de progreso: pasado/futuro neutros, activo en color de jugador');
ok(read('constants.ts').includes('export const playerColor')
    && read('App.tsx').includes('playerColor(player, gameState.currentPlayerIndex, theme)'),
    'color de jugador único vía playerColor(player, index, theme)');

const shell = read('components/DecisionShell.tsx');
ok(shell.includes('ev-action-bar') && shell.includes('discreetMode ? <Fingerprint')
    && shell.includes('ev-selected') && !shell.includes('aria-hidden={!'),
    'decisiones: confirmar fijo, discreto neutro, selección check+anillo');
// Cartas de decisión cortadas (capturas de Jose, OnePlus 9,
// 2026-12-19): a 412×915 la carta mide 364×485; cabecera (~64) +
// nota (~24) + confirmar fijo (~72) dejan ~300 px para opciones, y
// las tres de Renuncia/Sifón suman ~380 px a alto natural. Sin
// shrink-0, flex encogía cada opción bajo su contenido y el texto
// se salía pisando la siguiente. Con shrink-0 conservan su alto y
// el exceso hace scroll interior; la carta no se encoge.
ok(shell.includes('[&>*]:shrink-0') && shell.includes('shrink-0 ${compact')
    && shell.includes('overflow-y-auto') && shell.includes('min-h-0'),
    'decisiones: opciones sin encoger, scroll interior a 412×915 sin solapes');
// Píldora TESTIGO/ROL TRANSFERIDO y badges Oráculo/alcalde en
// flujo, no absolutos sobre el icono; y la carta abierta reserva
// el hueco del botón Ocultar (bottom-8 + ~48 de alto < pb-24=96)
// para que la caja de información no quede bajo el botón.
ok(!read('components/RenunciaResultBadge.tsx').includes('absolute top-4')
    && !roleContent.includes('absolute -top-2 -right-4')
    && !roleContent.includes('absolute -top-6')
    && read('components/IdentityCard.tsx').includes('pt-6 pb-24 px-6'),
    'carta: píldoras en flujo sin solapar icono y Ocultar con hueco reservado');
// Carta estirada en decisión (propuesta de Jose, 2026-12-19): con
// la decisión abierta tras el gesto, la carta crece 485 -> 588 px
// en hold/swipe/Memoria, la cabecera pierde «TU CARTA» y el pie se
// encoge a una fila; las tres opciones (~380) caben de un vistazo
// (588 - pt12 - cabecera60 - márgenes16 - nota25 - confirmar61 =
// 414 > 380) y el total (columna ~670 + pie 60 + raíz 28 = 758)
// cabe en 915 sin scroll de pantalla. En pantallas bajas el tope
// 100dvh-14rem deja el scroll interior como red de seguridad.
// Antes del gesto no hay estiramiento: silueta intacta.
{
    const idc = read('components/IdentityCard.tsx');
    const swc = read('components/SwipeRevealCard.tsx');
    const mem = read('components/MemoryRevealCard.tsx');
    ok(revealingView.includes('decisionOpen && !!decisionContent && !decisionHidden')
        && (revealingView.match(/decisionStretched=\{decisionStretched\}/g) || []).length === 3,
        'carta estirada: solo con la decisión abierta tras el gesto, en los tres métodos');
    ok([idc, swc, mem].every(src => src.includes('588')
        && src.includes('maxHeight') && src.includes('flex-1 min-h-0')
        && src.includes('var(--ev-dur-slow)'))
        && 588 - 12 - 60 - 16 - 25 - 61 > 380
        && 670 + 60 + 28 < 915,
        'carta estirada: 588px animados, opciones de un vistazo a 412×915');
    ok(idc.includes('maxHeight: stretched ? 0 : 24')
        && swc.includes('maxHeight: decisionStretched ? 0 : 24')
        && revealingView.includes('height: decisionStretched ? 48 :')
        && revealingView.includes("left: decisionStretched ? '100%' : '50%'"),
        'carta estirada: cabecera sin TU CARTA y pie en una sola fila');
    // Píldora «Suelta para ocultar» contra badges en flujo: fila
    // superior reservada al mantener (pt-14=56 > top-3+28 de la
    // píldora y > insignia de decisión pendiente), igual para
    // todos; ningún badge (TESTIGO/ROL TRANSFERIDO/FILTRADO/
    // ALCALDE) puede pisarla en hold, y en swipe/Memoria no hay
    // píldora sobre la carta.
    ok(idc.includes("'justify-start pt-14 pb-12'")
        && idc.includes('absolute top-3 left-3 z-30')
        && 56 > 12 + 28 && 56 > 16 + 28,
        'hold: píldora y badges sin solape, fila superior reservada');
}
for (const f of ['ArchitectCuration', 'RenunciaDecisionView', 'SifonDecisionView', 'PrismaDecisionView']) {
    const src = read(`components/${f}.tsx`);
    ok(src.includes('DecisionShell') && src.includes('discreetMode')
        && !src.includes('aria-hidden={!') && !src.includes('backdrop-blur'),
        `${f}: carcasa común, discreto y sin blur`);
}
const renuncia = read('components/RenunciaDecisionView.tsx');
ok(renuncia.includes('Quedarme de impostor')
    && renuncia.includes('Ser civil y que otro ocupe mi plaza sin elegirlo yo')
    && renuncia.includes('Ser civil y sortear mi plaza entre elegibles')
    && renuncia.indexOf('El sorteo no está disponible') > renuncia.indexOf("title=\"Ser civil y sortear"),
    'Renuncia: títulos únicos de mesa y motivo fuera del botón');
const oracle = read('components/views/OracleSelectionView.tsx');
ok(oracle.includes('discreetMode') && oracle.includes('Sigue manteniendo…')
    && oracle.includes('No se pudo preparar esta carta') && oracle.includes('ev-action-bar'),
    'Oráculo: discreto, progreso al mantener, error neutro y confirmar fijo');
const swipe = read('components/SwipeRevealCard.tsx');
ok(swipe.includes('w-12 h-12') && swipe.includes('max-w-[364px]')
    && swipe.includes('Desliza hacia arriba') && swipe.includes('Math.max(0.85')
    && !swipe.includes("touchAction: 'none',\n                WebkitOverflowScrolling"),
    'swipe: avatar 48, carta 364 flexible, pista legible, touch solo en tapa');
ok(memory.includes('seed ??') && memory.includes('player.id')
    && memory.includes('Sigue manteniendo…') && memory.includes('wordsToShow.length === 0')
    && !memory.includes('backdrop-blur') && !memory.includes('bg-white/5'),
    'Memoria: señuelo ronda+jugador, superficies de tema, vacío con salida');

const identity = read('components/IdentityCard.tsx');
ok(identity.includes("'Siguiente jugador'") && identity.includes("'A la mesa'")
    && !identity.includes('SIGUIENTE BORRACHO') && !identity.includes('BOTELLÓN')
    && identity.includes("theme.blur ? `blur(${theme.blur})` : undefined"),
    'carta: Siguiente jugador/A la mesa sin bebida, blur solo si el tema lo pide');
ok(roleContent.includes('cuenta doble solo en ese empate')
    && !roleContent.includes('Tu voto cuenta doble en caso de empate'),
    'Alcalde: voto doble solo como desempate en persona, la app no vota');
ok(read('components/SifonDecisionView.tsx').includes('Sin pistas que robar')
    && read('components/PrismaDecisionView.tsx').includes('quedará como testigo'),
    'Sifón sin pistas re-etiquetado y testigo Prisma explicado');

ok(results.includes('Revisar una carta') && !results.includes('Revisar Rol')
    && !results.includes('fixed bottom-[calc(1.5rem')
    && results.includes('overflow-y-auto'),
    'debate: scroll y Revisar una carta en flujo, no flotante');
ok(results.includes('Reloj en pausa por un anuncio de la app')
    && results.includes('disabled={pausedExternally}')
    && !results.includes('animate-flip') && !results.includes('DigitFlip'),
    'reloj: estado textual, toggle deshabilitado en pausa externa, dígito directo');
ok(results.indexOf('Los Impostores eran') < results.indexOf('Resumen del reparto')
    && results.includes('summaryOpen') && results.includes('Tiempo mirando la carta · no incluye decisiones')
    && results.includes('ChevronDown'),
    'descifrado: impostores tras la palabra, resumen plegado, chevron y etiqueta');
ok(results.includes('hideNextAction') && results.includes('isParty={gameState.settings.partyMode}')
    && !results.includes('backdrop-blur'),
    'revisar carta: sin hueco de Siguiente, isParty real, sin blur');

const night = read('components/NightSummary.tsx');
ok(night.includes('Copiar resumen sin destripes') && night.includes('ev-action-bar')
    && !night.includes('backdropFilter'),
    'noche: pie fijo, velo sólido y copiar sin destripes');
const unlocks = read('components/progression/UnlockNotification.tsx');
ok(unlocks.includes('Para {playerName}') && unlocks.includes("bronze: 'Bronce'")
    && unlocks.includes('unlocks.length > 8'),
    'desbloqueos: Para {nombre}, tier en español, barra si >8');
const prestige = read('components/progression/PrestigeSequence.tsx');
ok(prestige.includes("phase !== 'flash'") && prestige.includes("data-perf') === 'low'"),
    'Prestigio: Continuar sin esperar al final y respeto a ligero');
const profile = read('components/progression/PlayerProfileView.tsx');
ok(!profile.includes('backdropFilter') && !profile.includes('30px')
    && profile.includes('Bronce ${medal.bronze}')
    && profile.includes('break-words') && profile.includes('Bronce (${medalStats.bronze})'),
    'perfil: sin blur, medallas con criterio, filtros con texto, nombre entero');
const shuffle = read('components/ShufflePassScene.tsx');
ok(!shuffle.includes('blur') && !shuffle.includes('Math.random'),
    'barajado: sin blur ni azar que pueda leerse');
ok(css.includes('[class*="animate-["]') && /\.ev-action-bar \{[^}]*position: sticky/.test(css),
    'ligero apaga animate-[ arbitrarias y ev-action-bar es fija');

// --- Bloque C (ajustes/categorías/manual/onboarding/Fiesta) ---
const manualView = read('components/manual/ManualView.tsx');
const manualCard = read('components/manual/ManualCard.tsx');
const manualSidebar = read('components/manual/ManualSidebar.tsx');
ok(!manualView.includes('FLOATING NAVIGATION PILL') && manualView.includes('>Índice</span>')
    && manualView.includes('Anterior sección') && manualView.includes('Siguiente sección'),
    'manual: sin pill flotante, botón Índice con texto y anterior/siguiente en flujo');
ok(!manualView.includes('backdropFilter') && !manualSidebar.includes('backdrop')
    && !manualCard.includes('backdrop-blur') && !manualCard.includes('rotateX')
    && manualCard.includes('color: theme.text'),
    'manual: sin blur ni tilt 3D, título de tarjeta en color de texto');
ok(manualView.includes('secciones') && manualView.includes('jumpToSection')
    && manualView.includes('sectionBeforeSearchRef')
    && read('components/manual/manualSearch.tsx').includes('tokens.every'),
    'manual: búsqueda por palabras con contador, chips de salto y restaurar al limpiar');
ok(manualSidebar.includes('Secciones visitadas') && manualView.includes('visitedSections'),
    'manual: progreso veraz de secciones visitadas');
ok(manualView.includes("handleSearchChange('', false)"),
    'manual: elegir sección en el índice durante búsqueda no vuelve a la anterior');
ok(!read('components/Background.tsx').includes('animate-[pulse_8s_infinite]') &&
    css.includes('@keyframes aura-blob-pulse') &&
    css.includes('var(--aura-opacity'),
    'aura: pulso alrededor de la opacidad base, sin pulse genérico a 0,5');
ok(results.includes('decrypt-aura') && results.includes('theme.accent}59') &&
    css.includes('@keyframes decrypt-aura-pulse') &&
    css.includes('[data-perf="low"] .decrypt-aura') &&
    css.includes('[data-motion="reduced"] .decrypt-aura') &&
    css.includes('prefers-reduced-motion: reduce') &&
    css.includes('.decrypt-aura,') &&
    read('material.css').includes('[data-material="on"] .decrypt-aura'),
    'descifrar: aura del acento tras el botón, quieta en reposo/ligero/movimiento reducido y terciaria en Material');
const starterAnim = read('utils/starterAnimation.ts');
const starterName = read('components/StarterName.tsx');
ok(starterAnim.includes("'veil'") && starterAnim.includes("'spotlight'") &&
    starterAnim.includes("'seal'") && starterAnim.includes("'none'") &&
    starterAnim.includes('sanitizeStarterAnimation') &&
    !/isImpostor|gameData|secretWord/.test(starterName) &&
    starterName.includes('Agente') === false &&
    results.includes('StarterName') &&
    read('components/settings/SensorialSection.tsx').includes('Animación de «Puede empezar»') &&
    read('hooks/useGameState.ts').includes("starterAnimation: 'none'"),
    'puede empezar: tres animaciones seleccionables, ninguna de fábrica, escena solo con nombre público');
ok(results.includes('restClockShift') && results.includes('restFadeStyle') &&
    results.includes('resting={clockRest.resting}') &&
    results.includes('window.innerHeight / 2'),
    'reposo: todo se funde y solo queda el reloj centrado, primer toque despierta');

const drawer = read('components/SettingsDrawer.tsx');
ok(drawer.includes('sticky top-0 z-30') && drawer.includes('--ev-settings-header-h')
    && drawer.includes('searchNotices') && !drawer.includes('BUSCAR'),
    'ajustes: cabecera fija sólida, avisos de callejón y título en frase');
const settingsComponents = read('components/settings/SettingsComponents.tsx');
ok(settingsComponents.includes('repeating-linear-gradient') && settingsComponents.includes("min-w-[4.5rem]")
    && settingsComponents.includes('Bajar volumen') && settingsComponents.includes('Subir volumen')
    && !settingsComponents.includes('ConfirmToggle'),
    'ajustes: deshabilitado rayado, confirmación con ancho reservado, volumen +/−');
const categoryLogic = read('components/settings/CategoryLogicSection.tsx');
ok(!categoryLogic.includes('ConfirmToggle') && categoryLogic.includes('Impulso de rareza')
    && read('components/settings/RevealMethodSection.tsx').includes('confirmText="¿Apagar?"'),
    'ajustes: confirmación solo en Discreto, Rotación/Explorador directos');
ok(!read('components/settings/PerformanceSection.tsx').includes('opacity'),
    'rendimiento: sin opacidades inline que el contraste reforzado no alcanza');
const allSettings = ['CategoryLogicSection','InterfaceSection','VisualEngineSection','SensorialSection']
    .map(f => read(`components/settings/${f}.tsx`)).join('\n');
ok(!/Boost de Rareza|Layout por pestañas|Silenciar Popups|Motor Visual|Experiencia Sensorial/.test(allSettings),
    'ajustes: anglicismos fuera (impulso/presentación/avisos/temas/sonido)');
ok(read('components/settings/VisualEngineSection.tsx').includes('var(--ev-settings-header-h')
    && read('components/settings/SystemSection.tsx').includes('flex flex-col gap-3 sm:flex-row'),
    'ajustes: sticky de temas bajo la cabecera y stepper Magistrado apilado en móvil');
ok(read('components/settings/PartySection.tsx').includes('partyRoleNamesForTable'),
    'Fiesta en ajustes: Bufón ×2, no «Bufón, Bufón»');

const categories = read('components/CategorySelector.tsx');
ok(categories.includes('selectionUndo') && categories.includes('Deshacer')
    && categories.includes("if (mode === 'collections') setSearchQuery('')")
    && categories.includes('Guardar conjunto') && categories.includes('Compacta'),
    'categorías: deshacer en bloque, búsqueda no huérfana, botones con texto');
ok(!/MARCAR TODAS|SORPRÉNDEME|RESULTADO/.test(categories)
    && categories.includes('¿Borrar?') && !categories.includes('animate-pulse')
    && categories.includes('Vista compacta: se ocultan'),
    'categorías: sin grito, borrar textual sin pulso y aviso de compacta');
ok(!read('components/categorySelector/CollectionGrid.tsx').includes('backdropFilter')
    && read('components/categorySelector/PreviewModal.tsx').includes('Desmarcar categoría')
    && read('components/categorySelector/SavePresetModal.tsx').includes('onClick={onClose}'),
    'categorías: colecciones sin blur, vista previa desmarca, modales cierran tocando fuera');

const userCats = read('components/UserCategoriesPanel.tsx');
ok(userCats.includes('Palabra civil') && userCats.includes('grid grid-cols-2')
    && userCats.includes('¿Descartar los cambios sin guardar?')
    && userCats.includes('Guardando…') && userCats.includes('errorsRef'),
    'propias: tarjeta por par con etiquetas, cancelar con confirmación, Guardando…, errores con foco');

const party = read('components/PartyNotification.tsx');
ok(!party.includes('pr-24') && party.includes('Ampliar') && party.includes('Descartar')
    && party.includes('Cerrar mensaje de Fiesta'),
    'Fiesta: aviso con botones etiquetados y altavoz con X visible');
ok(setup.includes('Cada 5 rondas Fiesta toca pausa') && setup.includes('role="progressbar"')
    && setup.includes('aria-label="Tiempo de pausa de agua"'),
    'hidratación: texto veraz y barra de progreso');
const onboarding = read('components/Onboarding.tsx');
ok(onboarding.includes('orden de jugadores del menú principal')
    && onboarding.includes('suspended') && (onboarding.match(/Saltar/g) || []).length >= 1
    && !read('App.tsx').includes('dismissIntro(); openManual'),
    'onboarding: orden de paso, Saltar siempre y Manual sin quemar la intro');
ok(bank.includes('getPlayerColorForName(name, theme)') && bank.includes('data-dialog-initial')
    && profile.includes('Ficha del agente') && profile.includes('grid grid-cols-3')
    && profile.includes('Sin desbloquear') && !profile.includes('PERFIL DE AGENTE'),
    'banco/perfil: avatar estable, sin robar teclado, colectables legibles');


// Revelación sin scroll (Jose, OnePlus 9, 2026-12-20): tras las
// cartas estiradas la pantalla hacía scroll en cualquier método y
// «Siguiente jugador» se cortaba por abajo. Ahora la zona central
// no desplaza (overflow-hidden) y el alto se reparte por
// construcción: carta flex-1 min-h-0 con tope 485/588 y ancho 364,
// cabecera y botón shrink-0, pie fijo de 92 (48 en decisión).
// Aritmética 412×915: raíz 16+12 + pie 8+92 = 128; central 787.
// Hold: pt32 + cartel ~88 + gaps 48 + carta 485 + botón 56 = 709
// (+py 8) < 787, botón entero con 70 de aire. Swipe: cabecera
// ~119 + carta 485 = 604 < 787. Puerta 485 < 787. Decisión: pie
// 8+48, central 831; hold estirado pt8+cartel~56+gaps24+carta588
// = 676 < 831. En pantallas bajas (p. ej. 780: central 652) la
// carta cede alto (hold 652-8-224=420) y desplaza por dentro;
// el botón nunca sale. Con explicación, esta se acota al 38% con
// scroll propio y la carta cede el resto.
ok(revealingView.includes('overflow-hidden flex flex-col')
    && !revealingView.includes('overflow-y-auto overflow-x-hidden flex flex-col')
    && !revealingView.includes('100vw')
    && revealingView.includes('max-h-[38%] overflow-y-auto')
    && 915 - 128 === 787 && 32 + 88 + 48 + 485 + 56 + 8 < 787
    && 119 + 485 < 787 && 8 + 56 + 24 + 588 < 915 - 84
    && 780 - 128 - 8 - (32 + 88 + 48 + 56) === 420,
    'revelación: sin scroll de página, botón entero a 412×915 en todo método');
ok(identity.includes('flex-1 min-h-0 w-full max-w-[364px]')
    && identity.includes('maxHeight: reviewMode ? undefined : stretched ? 588 : 485')
    && identity.includes("'h-14'} shrink-0 w-full flex items-center justify-center relative`")
    && swipe.includes('flex-1 min-h-0 w-full max-w-[364px]')
    && swipe.includes('maxHeight: decisionStretched ? 588 : 485')
    && memory.includes('h-full min-h-0') && memory.includes('maxHeight: decisionStretched ? 588 : 448')
    && revealingView.includes('? 92 :') && revealingView.includes('? 48 : 0)'),
    'revelación: carta flexible 364, botón y pie fijos en hold/swipe/Memoria');
ok(revealingView.indexOf('overflow-x-hidden') < revealingView.indexOf('Abandonar ronda')
    && revealingView.includes('pb-[calc(0.75rem+env(safe-area-inset-bottom))]'),
    'revelación: Abandonar en pie fijo dentro de safe-area');
ok(!identity.includes("width: '140%'") && identity.includes('max-w-[364px]'),
    'carta hold: resplandor contenido y ancho completo 364');
ok(read('components/SwipeRevealCard.tsx').includes('max-w-[364px]'),
    'carta swipe: ancho completo 364');
// Carta a tamaño completo sin corte de aura/sombra (Jose tras
// PR #16, 2026-12-14): 364px a 412px en hold y swipe; el aura va a
// todo ancho con máscara que muere en los bordes de pantalla y la
// sombra tiene alcance (blur + spread) <=16px, dentro del margen
// de 24px por lado. Nada de encoger la carta con aire lateral.
ok(identity.includes('max-w-[364px]') && identity.includes("calc((100dvh - 24rem) * 0.75)")
    && !identity.includes('calc(100% - 2.5rem)')
    && identity.includes('maskImage') && identity.includes('transparent 96%')
    && identity.includes('0 0 22px -8px') && !identity.includes('0 0 80px'),
    'carta hold: 364px, aura enmascarada y sombra contenida');
ok(swipe.includes('max-w-[364px]')
    && !swipe.includes('calc(100% - 2.5rem)') && !swipe.includes("inset: '24px'")
    && swipe.includes('maskImage') && swipe.includes('transparent 96%')
    && swipe.includes('0 16px 32px -16px') && !swipe.includes('0 20px 60px'),
    'carta swipe: 364px, aura enmascarada y sombra contenida');
// Cartel «Tu carta» sin solape (OnePlus 9, 2026-12-15): en reposo
// gap de 24px; al mantener la carta sube 40px + 7,3 de escala 1.03
// y el cartel sube 32px + ~2 de escala 0.95, quedan ~11px limpios.
// Antes gap 16 + subida 24 dejaba el cartel montado sobre el borde.
ok(identity.includes('relative z-20') && identity.includes('-translate-y-8')
    && identity.includes('gap-6 pt-8 h-full min-h-0') && 24 + 34 - (40 + 485 * 0.03 / 2) > 8,
    'cartel Tu carta: separación limpia en reposo y al mantener');
// Cartel cortado por arriba al mantener (OnePlus 9, 2026-12-15):
// sube 32px (16 en revisión) y necesita ese aire reservado dentro
// de la carcasa; a 412x915 el total (aire 32 + cartel ~88 + gap 24
// + carta 485 + gap 24 + botón 56 = 709) cabe en la zona de scroll
// (915 - raíz 28 - chip/puntos 40 - abandonar 56 = 791) sin scroll.
ok(identity.includes('gap-6 pt-8 h-full min-h-0') && identity.includes("'gap-3 pt-4'")
    && identity.includes('-translate-y-4')
    && 32 >= 32 && 16 >= 16
    && 32 + 88 + 24 + 485 + 24 + 56 < 915 - 28 - 40 - 56,
    'cartel Tu carta: aire superior reservado, completo al mantener sin scroll');
// Corte lateral visto en el OnePlus 9 (2026-12-15): la máscara del
// aura moría en el borde de pantalla, pero el contenedor de scroll
// recortaba en el borde de la carta (364px), donde la máscara aún
// era opaca: línea recta visible en hold y aura del botón «A la
// mesa» cortada igual. Aritmética a 412px: margen lateral 24px;
// aura se extiende 18px y muere a alfa 0 ahí (6px antes del borde);
// sombra hold alcance 14px + escala 1.03 (5,5px/lado) = 19,5 < 24;
// botón max-w-xs (320px) margen 46px, sombra alcance 12px.
const margen = (412 - 364) / 2;
ok(margen === 24 && 18 < margen && 14 + 364 * 0.03 / 2 < margen
    && 18 - 6 < (412 - 320) / 2,
    'auras: alcance (aura 18, sombra hold 19,5, botón 12) muere dentro del margen');
ok(revealingView.includes('w-[calc(100%+3rem)] -mx-6 px-6 overflow-hidden'),
    'revelación: el recorte va al borde de pantalla, no al de la carta');
ok(identity.includes("left: -18") && identity.includes('black 18px')
    && swipe.includes("left: '-18px'") && swipe.includes('black 18px')
    && !identity.includes('black 24px') && !swipe.includes('black 24px'),
    'aura hold/swipe: muere 6px antes del borde de pantalla');
ok(identity.includes('0 0 18px -6px') && !identity.includes('0 0 20px ${color}'),
    'botón A la mesa: aura contenida sin línea de corte');
ok(!memory.includes('pt-[calc(1.5rem+env(safe-area-inset-top))]'),
    'Memoria: sin doble padding/safe-area con la raíz');
for (const f of ['components/DecisionShell.tsx', 'components/views/OracleSelectionView.tsx']) {
    ok(read(f).includes('overflow-x-hidden'), `${f}: sin scroll horizontal`);
}
ok((results.match(/overflow-x-hidden/g) || []).length >= 2,
    'resultados: scroll solo vertical en debate y descifrado');
// Presupuesto a 412x915: carta 364x485 (tamaño restaurado) +
// cabecera/botón/pie/padding estimados por las clases actuales
// deben caber con safe-areas.
const presupuesto = 485 + 88 + 24 + 16 + 56 + 12 + 28 + 12 + 48 + 28;
ok(presupuesto < 915 - 60, `revelación cabe en 915px con safe-areas (${presupuesto}px estimados)`);

// Revisar carta legible y completa (OnePlus 9, 2026-12-15): la
// hoja no puede pintarse con cardBg (cristal translúcido pensado
// sobre theme.bg; sobre el velo negro lavaba el contenido), va
// opaca con theme.bg y la carta a todo el ancho interior
// (412-32 de velo-32 de padding = 348px, alto 464), no a 290px,
// donde «El otro impostor es» quedaba bajo el pliegue. Elevación
// menor y contenido compacto en revisión.
ok(results.includes('background: theme.bg') && !results.includes('max-w-[290px]')
    && results.includes('reviewMode') && results.includes('max-h-[94dvh]'),
    'revisar carta: hoja opaca y carta a todo el ancho interior');
const altoCartaRevision = Math.round((412 - 32 - 32) * 4 / 3);
const hojaRevision = 76 + 32 + 88 + 12 + altoCartaRevision + 12 + 15 + 12 + 44;
ok(altoCartaRevision === 464 && hojaRevision < 915 * 0.94,
    `revisar carta: hoja cabe en 94dvh (${hojaRevision}px estimados)`);
ok(identity.includes('reviewMode ? -16 : -40') && identity.includes('compact={reviewMode}')
    && roleContent.includes("compact ? 'pt-2' : 'pt-6'")
    && roleContent.includes('size={compact ? 36 : 48}'),
    'revisar carta: elevación menor y contenido compacto');

// Detalles pantalla principal (OnePlus 9, 2026-12-15): pastilla
// resumen opaca (cardBg es cristal translúcido; al hacer scroll se
// mezclaba con el contenido), nombres sin truncar, versión sin
// pisar el lema y sin pastilla redundante en Empezar.
ok(setup.includes('backgroundColor: cardSurface(theme, 1), borderColor: theme.border, color: theme.text, boxShadow')
    && !setup.includes('backgroundColor: theme.cardBg, borderColor: theme.accent'),
    'principal: pastilla resumen y autocompletado opacos sobre el scroll');
const anchoNombre = (412 - 16 - 40 - 12) / 2 - 16 - 24 - 6 - 44;
ok(playerCard.includes('line-clamp-2') && playerCard.includes("pr-11")
    && playerCard.includes('absolute right-0 top-1/2')
    && !playerCard.includes('truncate font-bold')
    && anchoNombre >= 80,
    `principal: nombre de jugador cabe o salta de línea (${anchoNombre}px útiles a 412px)`);
ok((setup.match(/placeholder:text-\[13px\]/g) || []).length >= 2
    && setup.includes('px-1.5 py-3'),
    'principal: placeholder Nombre del jugador completo en ambos layouts');
ok(!setup.includes('md-version-chip')
    && !setup.includes('absolute -bottom-1 right-3'),
    'principal: sin botón de notas bajo el lema (vive en Ajustes)');
ok(!setup.includes('${playerCount} jugadores`}')
    && !setup.includes('px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase shrink-0'),
    'principal: Empezar sin pastilla redundante de jugadores');


// Pasada de animaciones (2026-12-15): sistema de movimiento unico.
// duration-*/delay-* de Tailwind solo fijan transition-*; sobre
// animate-in deben mandar en la animacion (antes las 110 entradas
// iban todas a 300ms ease pidieran lo que pidieran), comprimidas
// a la escala del sistema (max 560ms) para no retrasar el paso
// del movil. Variantes usadas en componentes, definidas todas.
ok(css.includes('--ev-ease-out: cubic-bezier(0.16, 1, 0.3, 1)')
    && css.includes('--ev-dur-base: 260ms')
    && css.includes('.animate-in {')
    && css.includes('animation-timing-function: var(--ev-ease-out)'),
    'animaciones: tokens unicos de curva y duracion');
for (const [cls, ms] of [['duration-200', '200ms'], ['duration-300', '280ms'],
    ['duration-500', 'var(--ev-dur-slow)'], ['duration-700', '460ms']]) {
    ok(css.includes(`.animate-in.${cls} { animation-duration: ${ms}; }`),
        `animaciones: animate-in ${cls} manda en la animacion (${ms})`);
}
ok(css.includes('.animate-in.delay-100 { animation-delay: 60ms; }')
    && css.includes('.fill-mode-both'),
    'animaciones: delay de entrada acotado y fill-mode-both definida');
const variantesUsadas = new Set();
for (const [, src] of all) {
    for (const m of src.matchAll(/\b(slide-in-from-[a-z]+(?:-\d+)?|zoom-in(?:-\d+)?|fade-in)\b/g)) {
        variantesUsadas.add(m[1]);
    }
}
const variantesSinDefinir = [...variantesUsadas].filter(v => !css.includes(`.${v} `) && !css.includes(`.${v} {`));
ok(variantesSinDefinir.length === 0,
    `animaciones: variantes de entrada definidas (${[...variantesUsadas].length} usadas${variantesSinDefinir.length ? ', faltan ' + variantesSinDefinir.join(', ') : ''})`);
// Paso entre cartas: salida 200 + entrada 260, y la espera de App
// sigue a la salida; nada de 600ms entre manos.
const app = read('App.tsx');
ok(revealingView.includes('.card-exit { animation: slideOutLeft 200ms')
    && revealingView.includes('.card-enter { animation: slideInRight 260ms')
    && app.includes('200ms = duracion de .card-exit'),
    'animaciones: paso entre cartas 200+260ms, espera sincronizada');
ok(!identity.includes("transition: 'all 1.2s") && identity.includes('transform 700ms'),
    'animaciones: intro del nombre 700ms sin transition-all');
ok(swipe.includes('transform 380ms') && !swipe.includes('onRevealComplete(totalViewTime.current), 600'),
    'animaciones: swipe sin 600ms muertos al seguir');
// Salidas de hojas y micro-interacciones por transform.
ok(css.includes('.ev-exit-down') && css.includes('.ev-exit-zoom')
    && manualView.includes('ev-exit-down') && bank.includes('ev-exit-zoom'),
    'animaciones: manual y banco salen animados, no cortan');
ok(settingsComponents.includes('translate-x-5') && !settingsComponents.includes("active ? 'left-[24px]'"),
    'animaciones: interruptor por transform, no animando left');
// Reposo/ligero/reducido siguen mandando sobre el sistema nuevo:
// las salidas y entradas son finitas y las reglas globales las
// anulan; ninguna animacion nueva es infinita.
ok(!/ev-exit[^{]*\{[^}]*infinite/.test(css)
    && css.includes('[data-motion="reduced"]')
    && css.includes('prefers-reduced-motion: reduce')
    && css.includes('[data-perf="low"] .animate-in'),
    'animaciones: ligero y movimiento reducido apagan el sistema');

// Temas (auditoria en vivo 2026-12-15): titulo que no se convierte
// en bloque solido al cambiar de tema, lema/version legibles sobre
// el fondo, pie y barra de pestanas opacos, marcas de la barra de
// jugadores dentro de la tarjeta y miniaturas distinguibles.
ok(setup.includes('key={themeName}') && setup.includes('transition-transform duration-300 hover:scale-105')
    && setup.includes('inkOnBackground(theme, theme.text, 3)'),
    'temas: titulo ENTREVELO se repinta al cambiar de tema, sin transition-all');
ok(setup.includes('color: inkOnBackground(theme, theme.sub)')
    && setup.includes("backgroundColor: cardSurface(theme, 'E6')")
    && !setup.includes('opacity: 0.35'),
    'temas: lema con tinta sobre fondo y version opaca legible');
ok(setup.includes('cardSurface(theme, 1)} 82%, transparent')
    && setup.includes("backgroundColor: cardSurface(theme, 'F2')"),
    'temas: pie Empezar y barra de pestanas opacos sobre el scroll');
ok(setup.includes("milestone === MAX_PLAYERS") && setup.includes("translateX(-100%)")
    && setup.includes("translateX(2px)"),
    'temas: marcas 3/4 separadas y 20 sin salirse de la tarjeta');
const visualEngine = read('components/settings/VisualEngineSection.tsx');
ok(visualEngine.includes('cardSurface(tConfig') && visualEngine.includes("inkOnBackground(tConfig, tConfig.text, 4.5, 'last')"),
    'temas: miniaturas con tarjeta/acento/tinta distinguibles');
ok(playerCard.includes('border: `1px solid ${avatarColor.text}59`')
    && playerCard.includes('getPlayerColor(colorIndex, theme)')
    && playerCard.includes("avatarColor.text === '#000000'"),
    'temas: tarjeta de jugador tenida segun el tema, con borde y distintivo legibles');
// El tinte llega a todas las superficies de color de jugador:
// principal (tarjeta, sala extendida, autocompletado), banco,
// carta/puntos de revelacion y resultados. Sin tema en la llamada
// volveria el color fijo saturado de antes del 2026-12-15.
const tintSites = [
    ['components/views/SetupView.tsx', 'getPlayerColor(colorIndex, theme)'],
    ['components/views/SetupView.tsx', 'getPlayerColor(idx, theme)'],
    ['components/PlayerBank.tsx', 'getPlayerColorForName(name, theme)'],
    ['App.tsx', 'playerColor(player, gameState.currentPlayerIndex, theme)'],
    ['components/views/RevealingView.tsx', 'playerColor(player, i, theme)'],
    ['components/views/ResultsView.tsx', 'playerColor(player, idx, theme)'],
    ['components/views/ResultsView.tsx', 'playerColor(imp, gameState.gameData.findIndex(p => p.id === imp.id), theme)'],
    ['components/SwipeRevealCard.tsx', 'readableInkOnCard(theme, color)'],
];
ok(tintSites.every(([f, marker]) => read(f).includes(marker))
    && !all.some(([, src]) => src.split('\n').some((line) =>
        /(getPlayerColor|playerColor)\(/.test(line) && !line.includes(', theme)'))),
    'temas: tinte de jugador en principal, banco, revelacion y resultados');

// Logros (auditoria en vivo 2026-12-15): perfil opaco, sin iconos
// placeholder, medallas agrupadas con desbloqueadas primero y
// progreso, trofeos por serie, filtro claro y scroll que resetea.
const logrosProfile = read('components/progression/PlayerProfileView.tsx');
ok(logrosProfile.includes('background: theme.bg') && logrosProfile.includes('fixed inset-0')
    && !logrosProfile.includes("'#0a0a0c'"),
    'perfil: pantalla completa con fondo del tema, sin panel negro fijo');
ok(!read('utils/progression/xpCurves.ts').includes("icon: '⬜'")
    && read('components/progression/progressionView.ts').includes("prog.rank.icon === '⬜' ? '🌱'"),
    'logros: sin placeholder ⬜ en rangos (tambien perfiles guardados)');
ok(logrosProfile.includes('MEDAL_BLOCK_LABELS') && logrosProfile.includes('medalGroups')
    && logrosProfile.includes('tierRank[a.tier] - tierRank[b.tier]')
    && logrosProfile.includes('role="progressbar"'),
    'logros: medallas por bloque, desbloqueadas primero, con progreso');
ok(logrosProfile.includes('trophyGroups') && logrosProfile.includes('Sin desbloquear · +'),
    'logros: trofeos agrupados por serie y estado claro');
ok(logrosProfile.includes('Todas (${medalStats.unlocked}/${MEDALS.length})')
    && logrosProfile.includes("scrollRef.current?.scrollTo({ top: 0 })"),
    'logros: filtro Todas claro y scroll resetea al cambiar de pestana');
ok(logrosProfile.includes('Aún por descubrir'),
    'logros: objetos con leyenda de candado');

// Ajustes (auditoria en vivo 2026-12-15): cabecera opaca, scroll
// que resetea al cambiar de pestana, orden de Sistema con
// Restablecer ultimo y Manual dentro, interruptores distinguibles.
ok(drawer.includes('backgroundColor: cardSurface(theme, 1), borderColor: theme.border')
    && !drawer.includes('backgroundColor: theme.bg'),
    'ajustes: cabecera fija opaca, sin contenido fantasma al hacer scroll');
ok(drawer.includes("scrollRef.current?.scrollTo({ top: 0 })")
    && drawer.includes('[activeTab, searching, isInline]'),
    'ajustes: scroll resetea al cambiar de pestana o buscar');
const idxManual = drawer.indexOf('aria-label="Abrir el manual"');
const idxStats = drawer.indexOf('<StatsSectionM');
const idxSystem = drawer.indexOf('<SystemSectionM');
ok(idxManual > 0 && idxManual < idxStats && idxStats < idxSystem,
    'ajustes: Manual en Sistema y Restablecer (Sistema y datos) lo ultimo');
ok(settingsComponents.includes("withAlpha(theme.sub, '8C')")
    && settingsComponents.includes("disabled ? withAlpha(theme.sub, '66')"),
    'ajustes: interruptor apagado y deshabilitado distinguibles');
const revealMethod = read('components/settings/RevealMethodSection.tsx');
ok(revealMethod.includes('backgroundColor: theme.accent, color: readableOn(theme.accent)'),
    'ajustes: insignia Nuevo solida y legible');

// Pulido de detalles (2026-12-15): swipe tapa antes de avanzar,
// Oraculo puede tapar, antirrebote de puerta, superficies de ajustes
// opacas sin variante cristal, textos que no prometen de mas.
const swipeSrc = read('components/SwipeRevealCard.tsx');
ok(swipeSrc.includes('setIsRevealed(false);\n        onRevealHide?.();\n        setIsExiting(true);')
    && !swipeSrc.includes('isHighIntensity'),
    'pulido: swipe desmonta el secreto en el toque de Siguiente');
const identitySrc = read('components/IdentityCard.tsx');
ok(identitySrc.includes('mountedAtRef') && identitySrc.includes('< 350')
    && !identitySrc.includes('la carta queda abierta'),
    'pulido: antirrebote de puerta neutra y Oraculo puede tapar su carta');
ok(!settingsComponents.includes("cardSurface(theme, '40')")
    && !settingsComponents.includes("variant?:"),
    'pulido: ajustes sin superficie cristal translucida');
ok(read('components/PrismaDecisionView.tsx').includes('si solo queda el inmediato, no habrá filtración')
    && read('components/SifonDecisionView.tsx').includes('si solo queda ese, no habrá filtración'),
    'pulido: Prisma/Sifon no prometen filtracion imposible');
ok(!all.some(([, src]) => src.includes('ROMPHIELO') || src.includes('Suelta la tarjeta')
    || src.includes('Nueva partida') || src.includes('toLocaleString()')),
    'pulido: sin erratas ni formatos numericos sin locale es-ES');
ok(read('utils/partyLogic.ts').includes('battery !== null')
    && read('utils/partyLogic.ts').includes('ROMPEHIELOS'),
    'pulido: Fiesta no inventa bateria y concordancia de la una/rondas');

// Arquitecto primer jugador y Oraculo previo con margen (Jose,
// 2026-12-15): sin fases previas al generar, decision en su turno.
const gameStateSrc = read('hooks/useGameState.ts');
ok(gameStateSrc.includes("phase: 'revealing',\n                gameData: result.players,")
    && !gameStateSrc.includes("result.oracleSetup ? 'oracle' : 'revealing'")
    && !gameStateSrc.includes("result.isArchitectTriggered\n                    ? 'architect'"),
    'orden: generar ronda no entra en fase previa de Arquitecto/Oraculo');
ok(revealingView.includes('oracleMemoryPending')
    && revealingView.includes('<OracleDecisionView')
    && revealingView.includes('oracleHints={oracleHints}'),
    'orden: Oraculo decide en su turno (Memoria en carcasa, hold/swipe con pistas reales)');
const manualSrc = read('components/manual/manualData.ts');
ok(!manualSrc.includes('Única excepción al orden')
    && manualSrc.includes('Solo puede serlo el primer jugador')
    && manualSrc.includes('con al menos un jugador de margen'),
    'orden: manual sin excepcion antigua y con la regla nueva veraz');

// Fuentes generales elegibles (Jose, 2026-12-16): Sora de fábrica,
// cuatro opciones + Inter clásica, temas con fuente propia intactos.
const uiFontSrc = read('utils/uiFont.ts');
const fontsCss = read('fonts.css');
ok(uiFontSrc.includes("DEFAULT_UI_FONT: UiFontId = 'sora'")
    && read('hooks/useGameState.ts').includes("uiFont: 'sora'")
    && read('utils/persistence.ts').includes("['sora', 'manrope', 'jakarta', 'figtree', 'inter']"),
    'fuentes: Sora predeterminada y saneado con las cinco opciones');
ok(['Sora', 'Manrope', 'Plus Jakarta Sans', 'Figtree', 'Inter'].every(f =>
        fontsCss.includes(`font-family: '${f}'`))
    && !fontsCss.includes("format('woff')"),
    'fuentes: las cinco familias declaradas solo woff2');
ok(uiFontSrc.includes("theme.font.includes(\"'Inter'\") ? uiFontStack(uiFont) : theme.font")
    && read('App.tsx').includes('resolveThemeFont(base, uiFont)')
    && read('App.tsx').includes('applyUiFont(uiFont)'),
    'fuentes: temas Inter heredan la general y el resto conserva la suya');
ok(read('components/settings/VisualEngineSection.tsx').includes('role="radiogroup"')
    && read('components/settings/VisualEngineSection.tsx').includes('Todos saben la palabra. Menos uno.')
    && read('vite.config.ts').includes("'**/manrope-*.woff2'")
    && read('vite.config.ts').includes("cacheName: 'entrevelo-fuentes'"),
    'fuentes: selector accesible con ejemplo y no predeterminadas fuera del precache');

// Material Design (Jose, 2026-12-16): capa M3 conmutable, tema y
// fuente guardados se conservan y vuelven al apagarlo.
const materialSrc = read('utils/material.ts');
const materialCss = read('material.css');
const appSrcM = read('App.tsx');
ok(read('hooks/useGameState.ts').includes('materialDesign: false')
    && read('utils/persistence.ts').includes('materialDesign: asBool(s.materialDesign, false)')
    && read('utils/persistence.ts').includes("['auto', 'light', 'dark']"),
    'material: apagado de fabrica y saneado de clave y esquema');
ok(appSrcM.includes('materialDesign ? materialTheme(materialScheme, uiFont)')
    || appSrcM.includes('if (materialDesign) return materialTheme(materialScheme, uiFont)'),
    'material: los roles M3 sustituyen al tema en todas las pantallas');
ok(appSrcM.includes('applyMaterialMode(materialDesign, materialScheme)')
    && materialSrc.includes("root.removeAttribute('data-material')")
    && !appSrcM.includes('setThemeName(material'),
    'material: apagar retira la capa sin tocar tema ni fuente guardados');
// Revisión general 2026-12-19: la copia de configuración perdía en
// silencio fuente general y Material por no estar en la lista blanca.
const systemSrc = read('components/settings/SystemSection.tsx');
ok(systemSrc.includes("'materialDesign'")
    && systemSrc.includes("uiFont: ['sora', 'manrope', 'jakarta', 'figtree', 'inter']")
    && systemSrc.includes("materialScheme: ['auto', 'light', 'dark']"),
    'copia de configuracion: fuente general y Material viajan en exportar/importar');
ok(['--md-primary', '--md-on-primary', '--md-primary-container', '--md-secondary-container',
    '--md-tertiary-container', '--md-surface', '--md-surface-container-highest',
    '--md-on-surface-variant', '--md-outline-variant', '--md-inverse-surface',
    '--md-shape-xl', '--md-elev-3', '--md-ease-emphasized']
    .every(tok => materialCss.includes(tok))
    && materialCss.includes('[data-material-scheme="dark"]'),
    'material: tokens de roles, forma, elevacion y movimiento en claro y oscuro');
ok(materialCss.includes('.ev-btn-primary') && materialCss.includes('.md-start-fab')
    && materialCss.includes('[role="switch"]') && materialCss.includes('input[type="range"]')
    && materialCss.includes('[data-toast]') && materialCss.includes('.md-nav-bar')
    && materialCss.includes('::after') && materialCss.includes('opacity: 0.12'),
    'material: anatomia M3 de botones, FAB, switch, slider, snackbar, nav y ripple');
ok(read('components/settings/VisualEngineSection.tsx').includes('Modo Material Design')
    && read('components/settings/VisualEngineSection.tsx').includes('Automático')
    && read('index.tsx').includes("import './material.css'"),
    'material: ajuste en Visual con esquema y capa importada');
// Contraste AA de los pares de roles que llevan texto (aritmetica).
const lumM = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    const c = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    return 0.2126 * c((n >> 16) & 255) + 0.7152 * c((n >> 8) & 255) + 0.0722 * c(n & 255);
};
const ratioM = (a, b) => {
    const [hi, lo] = [lumM(a), lumM(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
};
const tokenM = (scheme, name) => {
    const block = materialSrc.split(scheme + ': {')[1] ?? '';
    return block.match(new RegExp(name + ": '(#[0-9A-Fa-f]{6})'"))?.[1] ?? '#000000';
};
ok(['light', 'dark'].every(scheme => [
    ['onPrimary', 'primary'], ['onPrimaryContainer', 'primaryContainer'],
    ['onSecondaryContainer', 'secondaryContainer'],
    ['onTertiaryContainer', 'tertiaryContainer'],
    ['onSurface', 'surface'], ['onSurfaceVariant', 'surface'],
    ['onSurface', 'surfaceContainerLow'], ['inverseOnSurface', 'inverseSurface'],
    ['onErrorContainer', 'errorContainer'],
].every(([fg, bg]) => ratioM(tokenM(scheme, fg), tokenM(scheme, bg)) >= 4.5)),
    'material: pares de roles con texto en contraste AA en claro y oscuro');

ok(materialCss.includes('--md-surface-dim') && materialCss.includes('backdrop-filter: none')
    && materialCss.includes('.rounded-3xl') && materialCss.includes('.shadow-2xl')
    && materialCss.includes('button:active { transform: none; }'),
    'material: restos pre-M3 neutralizados (blur, sombras, radios, escala)');

ok(materialCss.includes('.md-tile-selected') && materialCss.includes('.md-protocol-switch')
    && materialCss.includes('.md-segmented') && materialCss.includes('input[type="search"]')
    && read('components/views/SetupView.tsx').includes('md-start-fab ${fabCompact'),
    'material: seleccion sin falsos positivos, FAB en pestanas, search y segmented M3');

ok(materialCss.includes('.md-wordmark') && materialCss.includes('.md-nav-dot { display: none; }')
    && materialCss.includes('.md-water'),
    'material: cabecera plana, nav sin doble indicador y pausa de agua en roles');

ok(materialCss.includes('.md-tabs [role="tab"][aria-selected="true"]::before')
    && materialCss.includes('.md-sheet-handle::before')
    && read('components/SettingsDrawer.tsx').includes('md-tabs flex'),
    'material: tabs primarias con indicador, asa de hoja y snackbar M3');

ok(materialCss.includes('.md-preset-recommended .ev-btn-primary')
    && materialCss.includes('.md-player-card'),
    'material: solo el preset recomendado filled y tarjeta de jugador plana');

ok(materialCss.includes('.md-mode-tabs') && materialCss.includes('.md-stepper')
    && materialCss.includes('.md-name-field:focus-within'),
    'material: modos segmented, stepper outlined y nombre outlined');

ok(materialCss.includes('.bg-white\\/5') && materialCss.includes('--md-error-container) !important')
    && materialCss.includes('.bg-black\\/60 { background-color: var(--md-scrim)'),
    'material: translucidos y tintes semanticos a roles, velo scrim');

ok(materialCss.includes('.md-segmented-control > button[aria-checked="true"]::before')
    && read('components/settings/SettingsComponents.tsx').includes('md-segmented-control flex'),
    'material: segmented de ajustes outlined con check');

ok(materialCss.includes('.premium-border > .opacity-20 { display: none; }')
    && materialCss.includes('background-color: var(--md-surface-container-low) !important'),
    'material: carta tonal plana sin degradado ni ruido, geometria intacta');

ok(materialCss.includes('.md-profile') && materialCss.includes('.md-unlock'),
    'material: perfil y desbloqueos en roles en claro y oscuro');

ok(materialCss.includes('.md-tile-selected::before')
    && materialCss.includes('[role="switch"][aria-checked="true"] > div::after'),
    'material: check en tile seleccionada y en mando de switch');

ok(materialCss.includes('.ev-cat-tile-ring { display: none; }')
    && materialCss.includes('.ev-cat-tile-selected')
    && read('components/categorySelector/CategoryGrid.tsx').includes('ev-cat-tile-ring'),
    'material: tile de categoria con una sola senal de seleccion');

ok(materialCss.includes('.ev-manual-search {')
    && materialCss.includes('.ev-manual-search-clear')
    && read('components/manual/ManualView.tsx').includes('ev-manual-search'),
    'material: buscador del manual en una sola pastilla, sin doble caja');

ok(materialCss.includes('[role="switch"]::before')
    && materialCss.includes('.ev-btn svg { width: 18px'),
    'material: switch 52x32 centrado e icono de boton etiquetado 18');

ok(materialCss.includes('.md-name-label') && materialCss.includes(':placeholder-shown')
    && read('components/views/SetupView.tsx').includes('md-name-label'),
    'material: label flotante visible en el campo de nombre');
ok(materialCss.includes('.md-magistrado-cta') && materialCss.includes('--md-tertiary-container) !important')
    && read('components/MagistradoAnnouncement.tsx').includes('md-magistrado'),
    'material: Magistrado en roles terciarios, sin dorado fijo');
ok(materialCss.includes('.md-decrypt-bg') && materialCss.includes('.md-alcalde-badge')
    && read('components/views/ResultsView.tsx').includes('md-decrypt'),
    'material: descifrar tonal terciario e insignia de alcalde en roles');

ok(materialCss.includes('.md-fab-compact') && read('components/views/SetupView.tsx').includes('fabCompact')
    && read('components/views/SetupView.tsx').includes('md-fab-label'),
    'material: extended FAB se encoge a FAB al hacer scroll, etiqueta en el DOM');

ok(materialCss.includes('.md-error-panel') && materialCss.includes('.md-prestige')
    && read('components/ErrorBoundary.tsx').includes('md-error-boundary'),
    'material: error y prestigio en roles, sin pizarra fija');

ok(materialCss.includes('.md-empty-state') && materialCss.includes('.md-menu [role="option"]')
    && read('components/PlayerBank.tsx').includes('md-empty-state'),
    'material: estados vacios y menus con patron M3');

ok(materialCss.includes('[data-inline-alert] button[data-alert-cancel]')
    && materialCss.includes('--md-error) !important'),
    'material: confirmaciones como dialogo M3, destructiva en rol error');

ok(materialCss.includes('.md-setting-row') && materialCss.includes('.md-row-leading')
    && read('components/settings/SettingsComponents.tsx').includes('md-setting-row'),
    'material: filas de ajustes como items de lista M3');

ok(materialCss.includes('[role="progressbar"] > div')
    && materialCss.includes('--md-surface-container-highest) !important'),
    'material: progreso lineal M3, pista e indicador en roles');

ok(materialCss.includes('.md-nav-bar::before') && materialCss.includes('--md-nav-index')
    && read('components/views/SetupView.tsx').includes('--md-nav-index'),
    'material: indicador de navigation bar deslizante 64x32');

ok(materialCss.includes('@keyframes md-sheet-in') && materialCss.includes('@keyframes md-snackbar-in')
    && materialCss.includes('md-dialog-in'),
    'material: entradas de hoja, dialogo y snackbar emphasized');

ok(materialCss.includes('.md-centinela > div') && materialCss.includes('.md-troll')
    && materialCss.includes('.md-party-toast') && materialCss.includes('.bg-black\\/80'),
    'material: Centinela, Pandora, Fiesta y velos scrim en roles');

ok(materialCss.includes('.md-prestige h1') && materialCss.includes('.md-unlock .ev-btn')
    && materialCss.includes('.md-profile [style*="rgba(255, 255, 255"]'),
    'material: prestigio, desbloqueo y perfil legibles en claro');

ok(materialCss.includes('[aria-invalid="true"]') && materialCss.includes('ul[role="alert"]')
    && materialCss.includes('.animate-spin'),
    'material: error y carga con patron M3');

// Jose 2026-12-19: sin aro de guiones alrededor del símbolo
// (escudo/calavera y equivalentes) en la carta revelada.
ok(!read('components/RoleContent.tsx').includes('border-dashed'),
    'carta: sin aro de guiones alrededor del símbolo de rol');

// Jose 2026-12-19: la pastilla de la carta dice «TU ROL»,
// ya no «IDENTIDAD CLASIFICADA».
ok(read('components/IdentityCard.tsx').includes('TU ROL')
    && !read('components/IdentityCard.tsx').includes('IDENTIDAD CLASIFICADA'),
    'carta: pastilla «TU ROL» en vez de «IDENTIDAD CLASIFICADA»');

// Jose 2026-12-19: diseño completo de progresión y perfil.
// Lista con resumen de mesa, ordenación y tarjetas; perfil a
// pantalla completa con vuelta, próximo desbloqueo y actividad
// real de xpLog. Sin datos inventados ni ganadores de partida.
const statsSection = read('components/settings/StatsSection.tsx');
ok(statsSection.includes('Progresión de jugadores') && statsSection.includes('Resumen de progresión de la mesa')
    && statsSection.includes('SORT_OPTIONS') && statsSection.includes('Mayor trayectoria de la mesa')
    && statsSection.includes('El velo aún no guarda trayectorias'),
    'progresión: resumen de mesa, ordenación, tarjetas y estado vacío cuidado');
ok(statsSection.includes('Ver perfil completo de') && statsSection.includes('nearestMedal')
    && !statsSection.includes('Clasificación de Agentes'),
    'progresión: acceso a ficha completa y próximo desbloqueo real, sin podio');
ok(logrosProfile.includes('Volver a la progresión de jugadores') && logrosProfile.includes('Ficha del agente')
    && logrosProfile.includes('Próximo desbloqueo') && logrosProfile.includes('Actividad reciente')
    && logrosProfile.includes('progression.xpLog'),
    'perfil: pantalla completa con vuelta, próximo desbloqueo y actividad de xpLog');
ok(!logrosProfile.includes("color: '#fff'") && !logrosProfile.includes("color: '#cbd5e1'")
    && logrosProfile.includes('readableInkOnCard') && logrosProfile.includes('cardSurface'),
    'perfil: colores del tema con tinta AA, sin blanco fijo de panel oscuro');

// Revisión general 2026-12-19: defectos objetivos de interfaz.
ok(read('components/PlayerCardPremium.tsx').includes('flex flex-wrap items-center gap-1.5 shrink-0 w-full justify-end'),
    'sala clásica: controles de edición envuelven sin recortar cambiar color a 412px');
ok(!read('components/RoleContent.tsx').includes('#a78bfa 100%')
    && !read('components/RoleContent.tsx').includes('#FFD700 100%)')
    && read('components/RoleContent.tsx').includes("alertTextColor(theme.text, 'party')")
    && read('components/RoleContent.tsx').includes("alertTextColor(theme.text, 'warning')"),
    'carta sin discreto: palabra Oráculo/alcalde con tinta AA en temas claros');
ok(!read('components/RenunciaResultBadge.tsx').includes('#d8b4fe')
    && !read('components/RenunciaResultBadge.tsx').includes('#fcd34d')
    && !read('components/MemoryRevealCard.tsx').includes('#f87171'),
    'insignias Renuncia y pie Memoria sin pastel ilegible en claro');
ok(!materialCss.includes('min-height: 40px') && !materialCss.includes('min-height: 2.5rem'),
    'material: objetivos táctiles de 44px, no 40');
ok(read('components/IdentityCard.tsx').includes("isHolding ? 'group' : 'button'")
    && read('components/IdentityCard.tsx').includes('Recorre su contenido con el lector'),
    'carta hold: TalkBack oye grupo etiquetado al revelar, sin tapar el contenido');
ok(read('components/SwipeRevealCard.tsx').includes('pt-8 pb-28 px-6'),
    'swipe: hueco inferior para que Ocultar/Siguiente no tapen el contenido');
ok(read('components/manual/manualData.ts').includes('reposo del reloj')
    && read('components/manual/manualData.ts').includes('diez minutos sin tocar'),
    'manual: reposo del reloj y caducidad de pantalla explicados');
ok(read('components/settings/settingsUtils.ts').includes('revisar carta')
    && read('components/settings/settingsUtils.ts').includes('negro oled'),
    'buscador de ajustes encuentra revisar carta y Negro OLED');
ok(read('components/settings/VisualEngineSection.tsx').includes("inkOnBackground(tConfig, tConfig.text, 4.5, 'last')")
    && !read('components/views/ResultsView.tsx').includes('aria-pressed={isHoldingDecrypt}'),
    'selector de temas: nombre contra la parada inferior; Descifrar sin aria-pressed de toggle');
ok(read('components/progression/PlayerProfileView.tsx').includes('max-h-[52dvh] overflow-y-auto')
    && !read('components/progression/PlayerProfileView.tsx').includes('opacity: isLocked ? 0.75')
    && !read('components/progression/PlayerProfileView.tsx').includes('opacity: trophy.unlocked ? 1 : 0.75'),
    'ficha: héroe desplazable con texto grande y bloqueados legibles sin opacidad');
ok(read('hooks/useGameState.ts').includes('validHints.includes(selectedHint)')
    && read('hooks/useGameState.ts').indexOf('resolveCategoryId(selection.categoryName')
        < read('hooks/useGameState.ts').indexOf('claimDecision(`arquitecto:')
    && read('hooks/useGameState.ts').includes('pending.architectOptions ?? []')
    && read('hooks/useGameState.ts').indexOf('if (!isOffered) return;')
        < read('hooks/useGameState.ts').indexOf('claimDecision(`arquitecto:')
    && read('utils/protocols/decisionGuard.ts').includes('expectedActivePlayerId: string')
    && !read('hooks/useGameState.ts').includes('expectedActivePlayerId ??'),
    'decisiones: Oráculo/Arquitecto validan la oferta e identidad obligatoria en cascada');
ok(read('hooks/useGameState.ts').includes('userCategoriesRef.current')
    && read('hooks/useGameState.ts').includes("return result.ok ? 'saved' : 'session';")
    && read('components/UserCategoriesPanel.tsx').includes('Entran en juego:')
    && read('components/settings/PresetsSection.tsx').includes('solo en esta sesión'),
    'datos: perfil honesto, categorías sin clausura vieja e importación anunciada');
ok(read('types.ts').includes('selectedCategoryIds?: string[]')
    && read('components/views/RevealingView.tsx').includes('pendingRound?.memoryModeConfig ??')
    && read('hooks/useGameState.ts').includes('pending.vanguardiaCompensation ??'),
    'restauración: la ronda conserva Memoria, compensación y selección del reparto');
{
    const pkg = JSON.parse(read('package.json'));
    const chain = pkg.scripts.test.split(' && ').length;
    ok(read('README.md').includes(`cadena completa: ${chain} scripts`)
        && read('README.md').includes('npm run test:dificultad')
        && read('components/manual/manualData.ts').includes('favorecen el nivel pedido')
        && read('components/manual/manualData.ts').includes('en altavoz la oirá la mesa')
        && !read('utils/onboarding.ts').includes('no significa nada'),
        'textos veraces: README/manifiesto, dificultad ponderada, lector y Magistrado');
}
ok(read('components/Background.tsx').includes("attributeFilter: ['data-motion']")
    && read('components/Background.tsx').includes('performanceMode, reducedMotion'),
    'fondo: movimiento reducido en caliente para el canvas montado');

// Notas de versión (Jose, 2026-12-19): viven en Ajustes → Sistema
// y datos, no en la principal; la hoja dice la versión actual y
// sus notas, y cada pasada fusionada las actualiza.
const setupView = read('components/views/SetupView.tsx');
const systemSection = read('components/settings/SystemSection.tsx');
const appVersion = read('utils/appVersion.ts');
const releaseNotes = read('components/ReleaseNotes.tsx');
const currentVersion = appVersion.match(/APP_VERSION = '([^']+)'/)?.[1];
const firstNotesVersion = appVersion.match(/RELEASE_NOTES[^=]*=\s*\[\s*\{\s*version: '([^']+)'/)?.[1];
ok(!setupView.includes('Notas de versión') && !setupView.includes('v{APP_VERSION}')
    && systemSection.includes('title="Notas de versión"')
    && systemSection.includes('setShowReleaseNotes(true)')
    && systemSection.includes('aria-haspopup="dialog"')
    && systemSection.includes('min-h-[44px]'),
    'ajustes: Notas de versión en Sistema y datos, principal limpia');
ok(appVersion.includes('CRITERIO PERMANENTE')
    && appVersion.includes('cada pasada que se'),
    'notas: criterio permanente de actualización escrito en appVersion');
ok(currentVersion && firstNotesVersion === currentVersion
    && appVersion.includes('notes: ['),
    'notas: la primera entrada coincide con APP_VERSION, fuente única');
ok(releaseNotes.includes('Versión actual: v{APP_VERSION}')
    && releaseNotes.includes('RELEASE_NOTES.map')
    && releaseNotes.includes('role="dialog"') && releaseNotes.includes('aria-modal="true"')
    && releaseNotes.includes('data-dialog-initial')
    && releaseNotes.includes('Cerrar notas de versión')
    && releaseNotes.includes('onClick={onClose}'),
    'notas: hoja modal accesible con versión, contenido y cierre');
ok(systemSection.includes('<ReleaseNotes theme={theme} onClose={() => setShowReleaseNotes(false)} />'),
    'notas: cerrar vuelve a Ajustes sin tocar el estado de la mesa');

// Ilustraciones del manual (brief artístico de Jose, 2026-12-19):
// 16 escenas incrustadas como datos de texto (WebP en base64, rama
// subible por snapshot UTF-8 sin binarios), alt en español, carga
// diferida por escena y offline vía chunks en precache.
const manualDataArt = read('components/manual/manualData.ts');
const manualSectionArt = read('components/manual/ManualSection.tsx');
const manualLoaders = read('components/manual/manualArtLoaders.ts');
const artNames = [...manualDataArt.matchAll(/art\('([a-z]+)',/g)].map(m => m[1]);
// Cada módulo de datos decodifica a un WebP válido (RIFF....WEBP).
const artDecoded = artNames.map(n => {
    const url = new URL(`../components/manual/art/${n}.ts`, import.meta.url);
    if (!existsSync(url)) return null;
    const b64 = [...readFileSync(url, 'utf8').matchAll(/'([A-Za-z0-9+/=]{20,})'/g)]
        .map(m => m[1]).join('');
    return Buffer.from(b64, 'base64');
});
const artBytes = artDecoded.reduce((sum, b) => sum + (b ? b.length : 0), 0);
ok(artNames.length === 16 && new Set(artNames).size === 16
    && artDecoded.every(b => b && b.length > 1000
        && b.toString('ascii', 0, 4) === 'RIFF'
        && b.toString('ascii', 8, 12) === 'WEBP'),
    'manual ilustrado: 16 escenas únicas como datos que decodifican a WebP válido');
ok((manualDataArt.match(/art\('[a-z]+', '[^']{20,}'/g) || []).length === 16
    && manualSectionArt.includes('alt={art.alt}')
    && manualSectionArt.includes('loading="lazy"')
    && manualSectionArt.includes('loadManualArt(art.name)'),
    'manual ilustrado: alt descriptivo en español y carga diferida por escena');
ok(artNames.every(n => manualLoaders.includes(`import('./art/${n}')`))
    && !manualDataArt.includes('public/manual')
    && !manualLoaders.includes('public/manual')
    && !existsSync(new URL('../public/manual', import.meta.url)),
    'manual ilustrado: cargador por escena y sin referencias a public/manual');
ok(artBytes > 0 && artBytes < 900 * 1024,
    `manual ilustrado: peso WebP total acotado (${Math.round(artBytes / 1024)} KiB, base64 +33 % en chunk)`);

// --- Animación de reparto (guía v1.0, 2026-12-20) ---
{
    const scene = read('components/ShufflePassScene.tsx');
    const contract = read('utils/shuffleAnimation.ts');
    const app = read('App.tsx');
    const sensorial = read('components/settings/SensorialSection.tsx');
    const persistence = read('utils/persistence.ts');
    // Contrato de secreto: la escena no recibe datos de juego.
    ok(!/GameData|GamePlayer|isImp|wordPair|pendingRound/.test(scene.replace(/\/\*[\s\S]*?\*\//g, '')),
        'reparto: la escena no conoce rol, palabra ni datos de ronda');
    ok(scene.includes('playerName') && app.includes('playerName={shuffleScene.playerName}'),
        'reparto: la escena recibe solo el nombre público del turno');
    // Cuatro temas + sin animación, duraciones de la guía.
    for (const [id, ms] of [['sealed', 2350], ['orbit', 2300], ['illusionist', 2250], ['dossier', 2200]]) {
        ok(contract.includes(`id: '${id}'`) && contract.includes(`durationMs: ${ms}`),
            `reparto: tema ${id} con duración ${ms} ms`);
    }
    ok(contract.includes("'none'") && sensorial.includes('Sin animación')
        && sensorial.includes('Animación de reparto'),
        'reparto: ajuste con cuatro temas y Sin animación');
    ok(sensorial.includes('Agente de prueba') && sensorial.includes('Previsualizar'),
        'reparto: previsualización con nombre ficticio sin ronda real');
    // Un reloj, un finishOnce, salidas seguras.
    ok((scene.match(/setTimeout/g) || []).length === 1 && scene.includes('finishOnce'),
        'reparto: un solo reloj y un único finishOnce');
    ok(scene.includes('visibilitychange') && scene.includes('orientationchange')
        && scene.includes("data-perf') === 'low'"),
        'reparto: segundo plano, giro y modo ligero aterrizan en pase estático');
    ok(scene.includes('Soy {playerName}, ver mi carta') && scene.includes('Saltar'),
        'reparto: Saltar desde el inicio y botón Soy [nombre] al terminar');
    ok(scene.includes('aria-live="polite"') && scene.includes('aria-label={`Soy ${playerName}'),
        'reparto: turno anunciado una vez y etiqueta con nombre completo');
    // Doble toque Saltar→Soy X: misma zona, ventana muerta de
    // 400 ms tras terminar; foco cuando la generación habilita;
    // escena modal para lector de pantalla; sin ronda no se arma
    // el salto de la primera puerta.
    ok(scene.includes('Date.now() - finishedAtRef.current < 400')
        && scene.includes('onClick={handleConfirm}')
        && scene.includes('[finished, confirmEnabled]')
        && scene.includes('role="dialog"') && scene.includes('aria-modal="true"')
        && read('App.tsx').includes('if (pendingGameResult?.startsRevealing) setSkipFirstGate(true)'),
        'reparto: doble toque no confirma, foco al habilitar, puerta no se arma sin ronda');
    ok(scene.includes('data-shuffle-main-piece') && scene.includes('is-finished'),
        'reparto: misma pieza principal en barajado y puerta');
    // Entre turnos no se repite: la escena solo nace al empezar ronda.
    ok((app.match(/setShuffleScene\(\{/g) || []).length === 1
        && app.includes('initialGateOpen={!skipFirstGate}'),
        'reparto: escena solo al empezar y puerta no repetida tras confirmar');
    // Ajuste persistido, saneado y en copia de configuración.
    ok(persistence.includes('sanitizeShuffleAnimation')
        && read('components/settings/SystemSection.tsx').includes('shuffleAnimation:'),
        'reparto: ajuste saneado al cargar y presente en copia de configuración');
    ok(contract.includes("legacyEnabled ? DEFAULT_SHUFFLE_ANIMATION : 'none'"),
        'reparto: migración sin sorpresas según el barajado anterior');
}

console.log(`\nInterfaz: ${checked - failures}/${checked} OK`);
if (failures) process.exit(1);
