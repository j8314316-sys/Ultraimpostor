#!/usr/bin/env node
/** Lógica pura sin cobertura previa: oráculo, color, buscador, vocalis. */
import fs from 'node:fs';
import { importTs } from './ts-loader.mjs';

const categoriesMod = await importTs('categories.ts');
await categoriesMod.loadCategoryCatalog();
const { buildOracleOptions, oracleConfirmDelayMs } = await importTs('utils/oracleHints.ts');
const { parseColor, withAlpha, readableOn, contrastRatio, alertTextColor, readableOnDark, readableAccent } = await importTs('utils/color.ts');
const { normalizeSearchText, matchesSearchText } = await importTs('utils/searchText.ts');
const { matchesSearch: matchesSettings, SECTION_KEYWORDS, searchNotices, hasSearchResults } = await importTs('components/settings/settingsUtils.ts');
const { runVocalisProtocol, vocalisWeight, vocalisImpostorStarterProbability, STARTER_IMPOSTOR_BIAS_FACTORS } = await importTs('utils/protocols/vocalis.ts');
const { pickExcludedCategory, pickOracleExtraHint } = await importTs('utils/protocols/vanguardia.ts');
const { sanitizeSettings } = await importTs('utils/persistence.ts');
const { sanitizePlayers, truncateText, cleanPlayerName, findDuplicatePlayer } = await importTs('utils/identity.ts');
const { sanitizeInProgressRound } = await importTs('utils/persistence.ts');
const { getPlayerInitials } = await importTs('utils/playerHelpers.ts');
const { getTheme, THEMES } = await importTs('constants.ts');
const { mergePendingUnlocks, MAX_PENDING_UNLOCKS } = await importTs('utils/progression/unlockQueue.ts');
const { pruneProfiles, sanitizeProfiles, sanitizeSettingsPresets, sanitizeCategoryPresets } = await importTs('utils/persistence.ts');
const { resolveCategoryIdsWithReport } = await importTs('utils/categoryId.ts');
const { pickHints, impostorHintWord, generateVanguardHints, NO_CATEGORY_HINT } = await importTs('utils/lexicon/wordSelection.ts');
const { impostorHintLabel } = await importTs('utils/resultsLabels.ts');
const { nightSummaryShareText } = await importTs('utils/nightSummary.ts');
const { planImportSelection } = await importTs('utils/importSelection.ts');

let failures = 0;
const check = (name, cond) => {
    console.log(`  ${cond ? 'OK  ' : 'FALLO'} ${name}`);
    if (!cond) failures++;
};

console.log('== PURO ==');
// Oráculo: 3 opciones, sin duplicados, nunca la palabra real.
for (const [cat, word] of [['animales', 'Perro'], ['comidas-y-bebidas', 'Pizza']]) {
    const opts = buildOracleOptions(cat, word);
    check(`oráculo ${cat}: 3 opciones únicas sin la palabra`,
        opts.length === 3 && new Set(opts).size === 3 &&
        !opts.some(o => o.toLowerCase() === word.toLowerCase()));
}
check('oráculo sin par real: ninguna pista inventada',
    buildOracleOptions('comida', 'Pizza').length === 0 &&
    buildOracleOptions('animales', 'PalabraInexistente').length === 0);
// Lote A (2026-12-24): en discreto elegir pista no impone espera
// (firma temporal); fuera de discreto se conserva la de siempre.
// Hold y swipe pasan por la misma función, sin 1200 suelto.
check('oráculo en discreto: sin espera al elegir pista; fuera, 1200 ms',
    oracleConfirmDelayMs(true) === 0 && oracleConfirmDelayMs(false) === 1200 &&
    ['components/IdentityCard.tsx', 'components/SwipeRevealCard.tsx'].every(rel => {
        const src = fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
        return src.includes('oracleConfirmDelayMs(') && !src.includes('1200');
    }));
// Lote A (2026-12-24): importar no reescribe la selección. Parcial:
// intacta y lo nuevo/fusionado en desmarcada queda fuera; completa
// explícita: «todas» se mantiene añadiendo solo lo nuevo; sin
// filtro: lista intacta y entra todo.
{
    const existing = ['animales', 'custom:vieja', 'custom:desmarcada'];
    const imported = [
        { id: 'custom:nueva', name: 'Nueva' },
        { id: 'custom:desmarcada', name: 'Desmarcada' },
        { id: 'custom:vieja', name: 'Vieja' },
    ];
    const partial = planImportSelection(['animales', 'custom:vieja'], existing, imported);
    const complete = planImportSelection(existing, existing, [imported[0]]);
    const unfiltered = planImportSelection([], existing, imported);
    const panel = fs.readFileSync(
        new URL('../components/UserCategoriesPanel.tsx', import.meta.url), 'utf8');
    check('importar con selección parcial: no la toca ni reactiva desmarcadas',
        JSON.stringify(partial.nextSelected) === JSON.stringify(['animales', 'custom:vieja']) &&
        JSON.stringify(partial.enteredSelection) === JSON.stringify(['Vieja']) &&
        JSON.stringify(partial.notSelectedSelection) === JSON.stringify(['Nueva', 'Desmarcada']) &&
        panel.includes('Quedan sin seleccionar, tu selección no cambia'));
    check('importar con selección completa/sin filtro: entra en juego con coherencia',
        JSON.stringify(complete.nextSelected) ===
            JSON.stringify([...existing, 'custom:nueva']) &&
        JSON.stringify(complete.enteredSelection) === JSON.stringify(['Nueva']) &&
        complete.notSelectedSelection.length === 0 &&
        unfiltered.nextSelected.length === 0 &&
        unfiltered.enteredSelection.length === 3 &&
        unfiltered.notSelectedSelection.length === 0);
}
// Color: parseo y contraste en casos borde.
check('parseColor hex/rgba/inválido',
    parseColor('#ff0000')?.r === 255 &&
    parseColor('rgba(0, 128, 255, 0.5)')?.a === 0.5 &&
    parseColor('linear-gradient(red, blue)') === null &&
    parseColor('') === null);
check('withAlpha sobre hex y sobre inválido',
    withAlpha('#ff0000', 0.5).includes('255') && typeof withAlpha('basura', 0.5) === 'string');
check('readableOn claro/oscuro y contraste máximo',
    readableOn('#ffffff') === '#000000' && readableOn('#000000') === '#ffffff' &&
    contrastRatio('#000000', '#ffffff') > 20);
// Avisos por tema (bloque 1, 2026-12-14): en los 29 temas, el color
// de aviso se lee sobre el extremo de su lado (tarjeta clara si el
// texto del tema es oscuro, oscura si es claro) y readableOnDark
// deja cualquier acento/rango legible sobre el panel casi negro.
{
    let alertOk = true;
    let darkOk = true;
    for (const theme of Object.values(THEMES)) {
        const darkText = contrastRatio(theme.text, '#000000') < contrastRatio(theme.text, '#ffffff');
        for (const kind of ['error', 'warning', 'success', 'party']) {
            const ratio = contrastRatio(alertTextColor(theme.text, kind), darkText ? '#ffffff' : '#0a0a0a');
            if (ratio < 4.5) alertOk = false;
        }
        if (contrastRatio(readableOnDark(theme.accent), '#0a0a0a') < 4.5) darkOk = false;
    }
    for (const rankColor of ['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#4b5563', 'basura']) {
        if (contrastRatio(readableOnDark(rankColor), '#0a0a0a') < 4.5) darkOk = false;
    }
    check('alertTextColor ≥4,5:1 en los 29 temas (4 tipos)', alertOk);
    // Acento como texto pequeño (bloque 4): readableAccent ≥4,5:1
    // contra la tarjeta efectiva (cardBg sobre cada parada del fondo).
    let accentOk = true;
    for (const theme of Object.values(THEMES)) {
        const stops = (theme.bg.match(/#[0-9a-fA-F]{6}/g) || []).map(parseColor).filter(Boolean);
        const card = parseColor(theme.cardBg);
        const fg = readableAccent(theme);
        for (const stop of stops) {
            const eff = card
                ? `rgb(${Math.round(card.r * card.a + stop.r * (1 - card.a))}, ${Math.round(card.g * card.a + stop.g * (1 - card.a))}, ${Math.round(card.b * card.a + stop.b * (1 - card.a))})`
                : theme.bg;
            if (contrastRatio(fg, eff) < 4.5) accentOk = false;
        }
    }
    check('readableAccent ≥4,5:1 en los 29 temas', accentOk);
    check('readableOnDark ≥4,5:1 para acentos y rangos oscuros', darkOk);
}
// Buscador sin acentos.
check('buscador ignora acentos y mayúsculas',
    normalizeSearchText('Categoría') === 'categoria' &&
    matchesSearchText('Categoría propia', 'categoria') &&
    !matchesSearchText('Fiesta', 'xyz'));
// Buscador de ajustes por prefijo de palabra (bloque C): «tema» no
// es «sistema», «xp» no es «explorador»/«exportar»; sinónimos de
// mesa y callejones con línea informativa.
{
    const hits = (q) => Object.entries(SECTION_KEYWORDS)
        .filter(([, kw]) => matchesSettings(q, kw)).map(([id]) => id);
    check('ajustes: «tema» solo Visual, no Sistema/Categorías',
        JSON.stringify(hits('tema')) === JSON.stringify(['visual']));
    check('ajustes: «xp» solo Estadísticas, no explorador/exportar',
        JSON.stringify(hits('xp')) === JSON.stringify(['estadisticas']));
    check('ajustes: sinónimos claro/música/privacidad',
        hits('claro').includes('visual') && hits('música').includes('sensorial')
        && hits('privacidad').includes('sistema'));
    check('ajustes: medallas/desbloqueos/progresión → Estadísticas',
        hits('medallas').includes('estadisticas')
        && hits('desbloqueos').includes('estadisticas')
        && hits('progresión').includes('estadisticas')
        && !hits('progresión').includes('interfaz'));
    check('ajustes: «borrar datos» encuentra Sistema',
        hits('borrar datos').includes('sistema'));
    check('ajustes: plural y guion tolerados (mínimos, anti-repetición)',
        hits('mínimos').includes('magistrado')
        && hits('anti-repetición').includes('categorias'));
    check('ajustes: callejones con aviso (agua, reloj, propias, privacidad)',
        searchNotices('pausa de agua').some(t => t.includes('cada 5 rondas'))
        && searchNotices('reloj').some(t => t.includes('resultados'))
        && searchNotices('crear propias').some(t => t.includes('Tus categorías'))
        && searchNotices('borrar datos').some(t => t.includes('este dispositivo'))
        && hasSearchResults('reloj') && !hasSearchResults('xyzzy'));
}
// Vocalis: anti-repetición por clave estable tras re-añadir.
const players = ['Ana', 'Luis', 'Marta', 'Pablo'].map((name, i) => ({ id: `nuevo-${i}`, name }));
const history = { lastStartingPlayers: ['ana', 'luis', 'marta'] };
let pabloStarts = 0;
for (let i = 0; i < 200; i++) {
    if (runVocalisProtocol(players, history, false)?.name === 'Pablo') pabloStarts++;
}
check('vocalis favorece a quien nunca empezó (clave estable)', pabloStarts > 80);
// Vocalis asume que la mesa siguió la sugerencia (Jose,
// 2026-12-19): el historial cuenta al sugerido de cada ronda
// confirmada como quien empezó, y el freno anti-repetición frena
// de verdad. Antes la entropía de nombre se sumaba tras el factor
// 0,001: repetir era ~0,65 % en mesa de 6 con el resto fuera de
// ventana (hasta ~1,3 % según el nombre) y había sesgo permanente
// por nombre (19,3 % frente a 14,4 % con historial igualado).
// Monte Carlo con semilla sobre vocalisWeight, escenario declarado.
{
    let seed = 123456789;
    const rnd = () => {
        seed |= 0; seed = seed + 0x6D2B79F5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
    const probRepeat = (positions, n = 200000) => {
        let hits = 0;
        for (let i = 0; i < n; i++) {
            const w = positions.map(p => vocalisWeight(p, rnd()));
            let ticket = rnd() * w.reduce((a, b) => a + b, 0);
            for (let j = 0; j < w.length; j++) {
                ticket -= w[j];
                if (ticket <= 0) { if (j === 0) hits++; break; }
            }
        }
        return hits / n * 100;
    };
    const repeatOutside = probRepeat([0, -1, -1, -1, -1, -1]);
    const repeatWindow = probRepeat([0, 1, 2, 3, 4, 5]);
    check('vocalis: repetir iniciador ~0,006 % (mesa 6, resto fuera de ventana)',
        repeatOutside > 0 && repeatOutside < 0.02);
    check('vocalis: repetir iniciador ~0,03 % (mesa 6, posiciones 0-5)',
        repeatWindow > 0 && repeatWindow < 0.08);
    // Sin sesgo por nombre: el peso solo depende de la antigüedad.
    check('vocalis: peso sin nombre, factores exactos',
        Math.abs(vocalisWeight(0, 0.5) - 0.1) < 1e-9 &&
        Math.abs(vocalisWeight(1, 0.5) - 5) < 1e-9 &&
        Math.abs(vocalisWeight(2, 0.5) - 25) < 1e-9 &&
        Math.abs(vocalisWeight(3, 0.5) - 100) < 1e-9 &&
        Math.abs(vocalisWeight(-1, 0.5) - 300) < 1e-9 &&
        !fs.readFileSync(new URL('../utils/protocols/vocalis.ts', import.meta.url), 'utf8')
            .includes('charCodeAt'));
    // La asunción, explícita y consistente: historial al confirmar
    // y manual sin la redacción antigua.
    const manual = fs.readFileSync(
        new URL('../components/manual/manualData.ts', import.meta.url), 'utf8');
    check('vocalis: asume la sugerencia seguida (historial y manual)',
        fs.readFileSync(new URL('../utils/roundTransaction.ts', import.meta.url), 'utf8')
            .includes('Vocalis asume que la mesa siguió la sugerencia') &&
        manual.includes('la app asume que se siguió') &&
        manual.includes('«Puede empezar»') &&
        !manual.includes('si queréis, puede empezar'));
}
// Ajustes de Jose (2026-12-19): sesgo del iniciador impostor sin
// Vanguardia y compensación Vanguardia elegible.
{
    // Probabilidad resultante, escenario canónico pesos igualados:
    // k·m/(k·m+n−k). Normal = k/n exacto en todas las mesas.
    let normalOk = true;
    for (let n = 4; n <= 8; n++) for (const k of [1, 2]) {
        if (Math.abs(vocalisImpostorStarterProbability(n, k, 'normal') - k / n) > 1e-12) normalOk = false;
    }
    check('sesgo iniciador: Normal = k/n exacto (mesas 4-8, k=1-2)', normalOk);
    check('sesgo iniciador: cifras por nivel en 6/1',
        Math.abs(vocalisImpostorStarterProbability(6, 1, 'very_low') * 100 - 4.76) < 0.01 &&
        Math.abs(vocalisImpostorStarterProbability(6, 1, 'low') * 100 - 9.09) < 0.01 &&
        Math.abs(vocalisImpostorStarterProbability(6, 1, 'high') * 100 - 28.57) < 0.01 &&
        Math.abs(vocalisImpostorStarterProbability(6, 1, 'very_high') * 100 - 44.44) < 0.01 &&
        STARTER_IMPOSTOR_BIAS_FACTORS.normal === 1);
    // Neutro idéntico a hoy: misma secuencia de azar, mismo elegido
    // con y sin pasar impostores/nivel normal.
    const seq = [0.42, 0.1, 0.9, 0.3, 0.7, 0.2, 0.55, 0.05, 0.8, 0.35, 0.65, 0.15];
    const runSeeded = (opts) => {
        let i = 0; const orig = Math.random;
        Math.random = () => seq[i++ % seq.length];
        try {
            const six = ['A', 'B', 'C', 'D', 'E', 'F'].map((name, j) => ({ id: `p${j}`, name }));
            return runVocalisProtocol(six, { lastStartingPlayers: [] }, false, opts)?.id;
        } finally { Math.random = orig; }
    };
    check('sesgo iniciador: neutro idéntico al sorteo de siempre',
        runSeeded({}) === runSeeded({ impostorIds: ['p0'], starterImpostorBias: 'normal' }));
    // Monte Carlo: el sesgo mueve la frecuencia hacia la fórmula.
    const six = ['A', 'B', 'C', 'D', 'E', 'F'].map((name, j) => ({ id: `p${j}`, name }));
    let impStarts = 0; const N = 4000;
    for (let i = 0; i < N; i++) {
        if (runVocalisProtocol(six, { lastStartingPlayers: [] }, false,
            { impostorIds: ['p0'], starterImpostorBias: 'very_low' })?.id === 'p0') impStarts++;
    }
    check('sesgo iniciador: Muy baja en 6/1 ≈4,8 % (Monte Carlo)',
        impStarts / N > 0.02 && impStarts / N < 0.08);
    // Categoría excluida: nunca la real; con selección ≥3 sale de la
    // selección; con 2 sale de fuera (no revela por eliminación).
    const all = ['a', 'b', 'c', 'd', 'e', 'f'];
    let exclOk = true;
    for (let i = 0; i < 500; i++) {
        const r = () => (i % 97) / 97;
        const e1 = pickExcludedCategory('a', ['a', 'b', 'c'], all, r);
        const e2 = pickExcludedCategory('a', ['a', 'b'], all, r);
        const e3 = pickExcludedCategory('a', [], all, r);
        if (e1 === 'a' || !['b', 'c'].includes(e1)) exclOk = false;
        if (e2 === 'a' || e2 === 'b') exclOk = false;
        if (e3 === 'a' || !all.includes(e3)) exclOk = false;
    }
    check('vanguardia: categoría excluida nunca es la real ni revela con 2', exclOk);
    // Extra del Oráculo sorteada: salen las dos opciones posibles.
    const extras = new Set();
    for (let i = 0; i < 200; i++) extras.add(pickOracleExtraHint(['X', 'Y', 'Z'], 'X'));
    check('vanguardia: extra del Oráculo sorteada, no primera del catálogo',
        extras.has('Y') && extras.has('Z') && !extras.has('X'));
    // Saneado: defecto neutro/segunda pista y corrupto cae a defecto.
    const defaults = { starterImpostorBias: 'normal', vanguardiaCompensation: 'second_hint', memoryModeConfig: {} };
    const clean = sanitizeSettings({ starterImpostorBias: 'basura', vanguardiaCompensation: 42 }, defaults);
    const kept = sanitizeSettings({ starterImpostorBias: 'low', vanguardiaCompensation: 'excluded_category' }, defaults);
    check('ajustes quién empieza: saneado con defecto neutro',
        clean.starterImpostorBias === 'normal' &&
        clean.vanguardiaCompensation === 'second_hint' &&
        kept.starterImpostorBias === 'low' &&
        kept.vanguardiaCompensation === 'excluded_category');
    // Textos: la caja no promete pista adicional con una sola y la
    // excluida se dice en claro; ajustes explican el coste.
    const role = fs.readFileSync(new URL('../components/RoleContent.tsx', import.meta.url), 'utf8');
    const section = fs.readFileSync(new URL('../components/settings/VocalisSection.tsx', import.meta.url), 'utf8');
    check('vanguardia: carta honesta y ajustes con coste explicado',
        role.includes('La palabra no es de') &&
        role.includes("player.word.startsWith('PISTAS:')") &&
        section.includes('quién empieza empieza a decir algo sobre su rol') &&
        section.includes('Categoría excluida'));
}
// Saneado adversarial de jugadores.
const cleaned = sanitizePlayers([
    { id: 'a', name: 'Ana', avatarIdx: -1, profileId: 42 },
    { id: 'b', name: 'Luis', avatarIdx: 99 },
    ...Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, name: `Extra ${i}` })),
]);
check('sanitizePlayers acota avatar/perfil y nº de jugadores',
    cleaned.length === 20 && cleaned[0].avatarIdx === 0 &&
    cleaned[0].profileId === undefined && cleaned[1].avatarIdx === 11);
// Ronda restaurada con opcionales corruptos no explota.
const round = sanitizeInProgressRound({
    pendingRound: {
        id: 'r1', roundNumber: 1, categoryId: 'animales',
        wordPair: { civ: 'Perro', imp: 'Lobo', hint: 'Animal' },
    },
    gameData: [
        { id: 'a', name: 'Ana', role: 'Civil', word: 'Perro', realWord: 'Perro', isImp: false, partyRole: 'x', nexusPartners: 'x', leakedSifonHints: 'x' },
        { id: 'b', name: 'Luis', role: 'Civil', word: 'Perro', realWord: 'Perro', isImp: false },
        { id: 'c', name: 'Marta', role: 'Impostor', word: 'PISTA', realWord: 'Perro', isImp: true },
    ],
    players: [],
    currentPlayerIndex: 0,
});
check('ronda restaurada: opcionales corruptos saneados',
    !!round && round.gameData[0].partyRole === undefined &&
    round.gameData[0].nexusPartners === undefined &&
    round.gameData[0].leakedSifonHints === undefined);

// Iniciales: espacios repetidos y emoji no rompen el avatar.
check('iniciales con doble espacio, emoji y vacío',
    getPlayerInitials('Ana  Luz') === 'AL' &&
    getPlayerInitials('  Ana\tLuz ') === 'AL' &&
    getPlayerInitials('🚀Ana') === '🚀A' &&
    getPlayerInitials('') === '?' &&
    getPlayerInitials('Ana') === 'AN');
// Tema heredado del prototipo («toString» importado) cae a luminous.
check('getTheme rechaza nombres del prototipo',
    getTheme('toString').bg === THEMES.luminous.bg &&
    getTheme('constructor').bg === THEMES.luminous.bg);

// Cola de desbloqueos: al pasar del tope se agrupa por jugador, no se pierde.
{
    const mk = (player, i) => ({
        type: 'trophy', id: `t${player}${i}`, name: `Trofeo ${i}`,
        description: `${player}: Trofeo ${i}`, xpGained: 10,
    });
    const many = [];
    for (let i = 0; i < 50; i++) many.push(mk('Ana', i), mk('Luis', i));
    const merged = mergePendingUnlocks([], many);
    const totalXp = merged.reduce((sum, e) => sum + e.xpGained, 0);
    check('cola de desbloqueos agrupa sin perder XP ni pasarse del tope',
        merged.length <= MAX_PENDING_UNLOCKS && totalXp === 1000 &&
        merged.some(e => e.name.includes('desbloqueos')));
    const prestige = { type: 'prestige', id: 'prestige_1', name: 'Prestigio', description: 'Ana: x', xpGained: 0 };
    const withPrestige = mergePendingUnlocks([prestige], many);
    check('el prestigio nunca se agrupa en el resumen',
        withPrestige.some(e => e.type === 'prestige'));
    check('cola bajo el tope queda intacta',
        mergePendingUnlocks([mk('Ana', 1)], [mk('Luis', 2)]).length === 2);
    // Nombre con «: »: el destinatario viaja en su campo y agrupa bien.
    const colon = [];
    for (let i = 0; i < 70; i++) colon.push({
        type: 'trophy', id: `c${i}`, name: `Trofeo ${i}`,
        description: `Detalle ${i}`, playerName: 'Ana: la roja', xpGained: 5,
    });
    const colonMerged = mergePendingUnlocks([], colon);
    check('desbloqueos de «Ana: la roja» agrupan bajo su nombre entero',
        colonMerged.length <= MAX_PENDING_UNLOCKS &&
        colonMerged.some(e => e.playerName === 'Ana: la roja' && e.name.includes('desbloqueos')) &&
        colonMerged.reduce((sum, e) => sum + e.xpGained, 0) === 350);
}
// Banco de perfiles: la poda protege guardados aunque sean antiguos.
{
    const profiles = Array.from({ length: 205 }, (_, i) => ({
        profileId: `p${i}`, name: `User ${i}`, createdAt: i,
        lastSeenAt: i, statsKey: `user ${i}`, saved: i < 3,
    }));
    const pruned = pruneProfiles(profiles);
    check('poda de perfiles conserva guardados antiguos y recientes',
        pruned.length === 200 && pruned.some(p => p.profileId === 'p0') &&
        pruned.some(p => p.profileId === 'p204') && !pruned.some(p => p.profileId === 'p3'));
    const raw = [
        ...Array.from({ length: 210 }, (_, i) => ({ name: `Extra ${i}`, lastSeenAt: i, saved: false })),
        { name: 'Guardada', lastSeenAt: 1, saved: true },
    ];
    const sanitized = sanitizeProfiles(raw);
    check('saneado de perfiles no pierde un guardado al final de la lista',
        sanitized.length === 200 && sanitized.some(p => p.name === 'Guardada'));
}
// Importar ajustes: categorías desconocidas contadas, no calladas.
{
    const report = resolveCategoryIdsWithReport(
        ['animales', 'custom:de-otro-movil', 'Animales', 'inventada'],
        new Set(['animales', 'comida']));
    check('informe de categorías desconocidas al importar',
        report.ids.join() === 'animales' && report.unknown === 2);
}

// Manifiestos ligeros de arranque sincronizados con los datos reales:
// un ID ausente podaría referencias/logros guardados al cargar.
{
    const { CANONICAL_CATEGORY_MANIFEST, CANONICAL_CATEGORY_ID_SET } =
        await importTs('categoryManifest.ts');
    const cat = await importTs('categories.ts');
    check('manifiesto de categorías = catálogo canónico (ids, nombres, conteos)',
        CANONICAL_CATEGORY_MANIFEST.length === cat.CANONICAL_CATEGORY_IDS.length &&
        CANONICAL_CATEGORY_MANIFEST.every((entry, i) =>
            entry.id === cat.CANONICAL_CATEGORY_IDS[i] &&
            entry.name === cat.CANONICAL_CATEGORY_NAMES[entry.id] &&
            entry.pairs === cat.CANONICAL_CATEGORIES_DATA[entry.id].length &&
            entry.civs === new Set(
                cat.CANONICAL_CATEGORIES_DATA[entry.id].map(w => w.civ)).size) &&
        CANONICAL_CATEGORY_ID_SET.size === CANONICAL_CATEGORY_MANIFEST.length);
    const manifest = await importTs('utils/progressionManifest.ts');
    const { MEDALS } = await importTs('utils/progression/medals.ts');
    const { TROPHIES } = await importTs('utils/progression/trophies.ts');
    const { COLLECTIBLES, SETS } = await importTs('utils/progression/collectibles.ts');
    const sameIds = (a, defs) =>
        a.length === defs.length && a.every((id, i) => id === defs[i].id);
    check('manifiesto de progresión = definiciones reales (medallas/trofeos/coleccionables/sets)',
        sameIds(manifest.MEDAL_IDS, MEDALS) &&
        sameIds(manifest.TROPHY_IDS, TROPHIES) &&
        sameIds(manifest.COLLECTIBLE_IDS, COLLECTIBLES) &&
        sameIds(manifest.SET_IDS, SETS));
}

// Barajado uniforme (noche 2026-12-14): ordenar con comparador
// aleatorio sesgaba «Sorpréndeme» y la vista previa de categoría.
// Guarda doble: ningún sort aleatorio en el código y shuffleArray
// reparte la inclusión de forma uniforme (RNG con semilla, sin
// aleatoriedad real en el test).
{
    const { readFileSync, readdirSync } = await import('node:fs');
    const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap(e =>
        e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]);
    const biased = [...walk('components'), ...walk('hooks'), ...walk('utils')]
        .filter(f => /\.tsx?$/.test(f))
        .filter(f => /sort\(\s*\(\)\s*=>\s*Math\.random/.test(readFileSync(f, 'utf8')));
    check('sin barajado sesgado sort(() => Math.random()) en el código',
        biased.length === 0);

    const { shuffleArray } = await importTs('utils/utils/helpers.ts');
    const realRandom = Math.random;
    let seed = 20261214;
    Math.random = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    try {
        const n = 52, k = 15, trials = 20000;
        const counts = new Array(n).fill(0);
        const base = [...Array(n).keys()];
        for (let t = 0; t < trials; t++) {
            shuffleArray(base).slice(0, k).forEach(x => counts[x]++);
        }
        const expected = trials * k / n;
        // ±6% relativo: el sesgo antiguo desviaba +50% la primera.
        check('shuffleArray: inclusión uniforme al elegir 15 de 52',
            counts.every(c => Math.abs(c - expected) < expected * 0.06) &&
            shuffleArray(base).length === n &&
            new Set(shuffleArray(base)).size === n);
    } finally {
        Math.random = realRandom;
    }
}

// Truncado por grafemas y saneados que no parten identidad.
{
    const family = '👨‍👩‍👧‍👦';
    check('truncateText: no parte emoji compuesto ni deja surrogates',
        truncateText(`Ana${family}Luis`, 4) === `Ana${family}` &&
        truncateText('a'.repeat(50), 40).length === 40 &&
        truncateText('hola', 0) === '');
    const longA = `${'A'.repeat(40)}-uno`;
    const longB = `${'A'.repeat(40)}-dos`;
    const deduped = sanitizePlayers([
        { id: '1', name: longA }, { id: '2', name: longB }, { id: '3', name: 'Bea' }]);
    check('sanitizePlayers: deduplica tras truncar a 40',
        deduped.length === 2 && deduped[0].name === 'A'.repeat(40));
    const emojiName = sanitizePlayers([{ id: '1', name: `${'B'.repeat(39)}${family}extra` }]);
    check('sanitizePlayers: emoji al borde queda entero',
        emojiName[0].name === `${'B'.repeat(39)}${family}`);
    const presetDefaults = {
        hintMode: false, trollMode: false, partyMode: false,
        partyIntensity: 'auto', partyMessageFrequency: 'normal',
        partyAlcoholFree: false, partyVoiceEnabled: false, partySpeakerMode: false,
        architectMode: false, oracleMode: false, vanguardiaMode: false,
        nexusMode: false, passPhoneMode: true, shuffleEnabled: false,
        impostorEffects: true, revealMethod: 'hold', swipeSensitivity: 'medium',
        holdRevealSpeed: 'medium', hapticFeedback: true, soundEnabled: true,
        discreetRevealMode: true, selectedCategories: [], renunciaMode: false,
        protocolMagistrado: false, magistradoMinPlayers: 6,
        memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
        categoryRepetitionAvoidance: 'medium', rareCategoryBoost: false,
        rotationMode: false, favoriteCategories: [], explorerMode: false,
        allowReReveal: false, performanceMode: false, performancePreference: 'auto',
        largeText: false, highContrast: false,
        useSifonMode: false, usePrismaMode: false, usePrismaLiteMode: false,
        useTabbedLayout: false, disableUnlockPopups: false,
    };
    const presets = sanitizeSettingsPresets([
        { id: 'dup', name: 'Uno', settings: {} }, { id: 'dup', name: 'Dos', settings: {} }], presetDefaults);
    const catPresets = sanitizeCategoryPresets([
        { id: 'dup', name: 'Uno', categories: [] }, { id: 'dup', name: 'Dos', categories: [] }]);
    check('presets con ID repetido: se regenera el segundo (borrar uno no borra ambos)',
        presets.length === 2 && presets[0].id !== presets[1].id &&
        catPresets.length === 2 && catPresets[0].id !== catPresets[1].id);
    const profiles = sanitizeProfiles([
        { profileId: 'dup', name: 'Jose', statsKey: '  JOSE  ', saved: true },
        { profileId: 'dup', name: 'Bea', statsKey: 'bea', saved: true }]);
    check('perfiles: statsKey normalizada y profileId repetido regenerado',
        profiles.length === 2 && profiles[0].statsKey === 'jose' &&
        profiles[0].profileId !== profiles[1].profileId);
}

// pickHints (Prisma/Sifón/Vanguardia): sin sesgo posicional, la
// tercera pista del catálogo también sale; sin duplicados ni
// placeholders.
{
    const pair = { civ: 'Perro', imp: 'Gato', hints: ['ladra', 'hueso', 'correa'] };
    const seen = { ladra: 0, hueso: 0, correa: 0 };
    let dup = false;
    for (let i = 0; i < 3000; i++) {
        const picked = pickHints(pair, 2);
        if (picked.length !== 2 || new Set(picked).size !== 2) dup = true;
        for (const h of picked) seen[h]++;
    }
    check('pickHints: 2 pistas únicas y la tercera también sale (~2/3)',
        !dup && Object.values(seen).every(n => n > 1700 && n < 2300));
    check('pickHints: placeholders y vacías fuera, degrada a lo que hay',
        pickHints({ civ: 'X', imp: 'Y', hints: ['Sin Pista', '  '] }, 2).length === 0 &&
        pickHints({ civ: 'X', imp: 'Y', hints: ['única'] }, 2).join() === 'única' &&
        pickHints({ civ: 'X', imp: 'Y', hints: ['eco', ' eco ', 'eco'] }, 2).join() === 'eco');
}

// Resultados veraces (noche 2026-12-14): marcadores sin pista y
// Falsa Alarma sin impostor no se etiquetan como pista/impostor.
check('etiqueta de pista clasifica fantasma, sifonado y pista real',
    impostorHintLabel('MODO FANTASMA — SIN PISTAS') === 'Modo fantasma — sin pistas' &&
    impostorHintLabel('Tu compañero impostor Ana te ha robado la pista')
        === 'Tu compañero impostor Ana te ha robado la pista' &&
    impostorHintLabel('PISTA: ladra') === 'Pista: ladra' &&
    impostorHintLabel('ERES EL IMPOSTOR') === 'Impostor sin pista' &&
    impostorHintLabel('') === 'Impostor sin pista');
check('compartir resumen de Falsa Alarma dice «sin impostor», sin hueco',
    nightSummaryShareText({
        totalRounds: 1, shownRounds: 1, startedAt: null, endedAt: null,
        categories: [], protocols: [], spoilersRevealed: true,
        rounds: [{ id: 'r1', round: 1, timestamp: 0, categoryName: 'Animales',
            isTroll: true, protocols: [], word: 'Perro', impostors: [] }],
    }, { includeSpoilers: true }).includes('sin impostor'));
{
    const hits = (q) => Object.entries(SECTION_KEYWORDS)
        .filter(([, kw]) => matchesSettings(q, kw)).map(([id]) => id);
    check('ajustes: silenciar/notificaciones/háptica/impulso/prestigio encuentran su control',
        hits('silenciar').includes('interfaz') &&
        hits('notificaciones').includes('interfaz') &&
        hits('háptica').includes('revelacion') &&
        hits('impulso').includes('categorias') &&
        hits('prestigio').includes('estadisticas'));
}

// Auditoría externa 2026-12-19: nombre con el mismo límite al crear
// y al recuperar; ronda restaurada sin propiedades ajenas; ausencia
// de pista sin presentarse como pista.
{
    const longA = 'Á'.repeat(40) + 'X';
    const longB = 'Á'.repeat(40) + 'Y';
    const family = '👨‍👩‍👧‍👦';
    check('nombre: crear y recuperar truncan igual a 40 grafemas',
        cleanPlayerName(longA) === cleanPlayerName(longB) &&
        sanitizePlayers([{ id: '1', name: longA }, { id: '2', name: longB }]).length === 1 &&
        findDuplicatePlayer([{ id: '1', name: cleanPlayerName(longA) }], cleanPlayerName(longB)) !== undefined &&
        cleanPlayerName(`María ${family.repeat(50)}`).includes(family));
    const restored = sanitizeInProgressRound({
        pendingRound: { id: 'r-audit', categoryId: 'animales',
            wordPair: { civ: 'Perro', imp: 'Gato', hints: ['Ladra'] },
            initialWordPair: { civ: 'Perro', imp: 'Gato' } },
        gameData: [1, 2, 3].map(i => ({ id: 'p' + i, name: 'Jug' + i,
            word: i === 1 ? 'PISTA: Ladra' : 'Perro', realWord: 'Perro',
            isImp: i === 1, category: 'animales', evil: 'x',
            secretExtra: { a: 1 }, constructor: 'y' })),
        players: [1, 2, 3].map(i => ({ id: 'p' + i, name: 'Jug' + i, evil: 'x' })),
        currentPlayerIndex: 0,
    });
    check('ronda restaurada: lista blanca, sin propiedades inesperadas',
        restored !== null &&
        restored.gameData.every(p => !('evil' in p) && !('secretExtra' in p) &&
            !Object.prototype.hasOwnProperty.call(p, 'constructor')) &&
        restored.players.every(p => !('evil' in p)));
    check('sin pista: estado explícito, nunca «PISTA: Sin pista…»',
        impostorHintWord(NO_CATEGORY_HINT) === 'SIN PISTA EN ESTA CATEGORÍA' &&
        impostorHintWord('Ladra') === 'PISTA: Ladra' &&
        generateVanguardHints({ civ: 'X', imp: 'Y', hints: [] }) === 'SIN PISTA EN ESTA CATEGORÍA' &&
        impostorHintLabel('SIN PISTA EN ESTA CATEGORÍA') === 'Sin pista en esta categoría' &&
        impostorHintLabel('PISTA: Sin pista en esta categoría') === 'Sin pista en esta categoría');
}

if (failures > 0) { console.log(`Puro: ${failures} FALLOS`); process.exit(1); }
console.log('Puro OK.');
