#!/usr/bin/env node
/**
 * Flujos completos de lógica (segunda oleada de revisión):
 * generar → revelar (invariantes de carta) → confirmar → otra ronda,
 * encadenando historial real, para cada preset de experiencia y
 * varias mesas, más combinaciones de protocolos y eventos forzados.
 *
 * La app solo reparte/revela: ningún invariante depende de quién
 * gane en la mesa. Sale con código 1 si algo falla.
 */
import { importTs } from './ts-loader.mjs';

const gameLogic = await importTs('utils/gameLogic.ts');
const transaction = await importTs('utils/roundTransaction.ts');
const persistence = await importTs('utils/persistence.ts');
const presets = await importTs('utils/experiencePresets.ts');
const categories = await importTs('categories.ts');
// Catálogo diferido: estos tests ejercen pares canónicos.
await categories.loadCategoryCatalog();

let failures = 0;
const check = (name, cond, detail = '') => {
    console.log(`  ${cond ? 'OK  ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!cond) failures++;
};

const makePlayers = n => Array.from({ length: n }, (_, i) => ({
    id: `p${i}`, name: `Jugador${i}`, avatarIdx: i, profileId: `prof-${i}`,
}));

const configFromSnapshot = (snap, players, history, extra = {}) => ({
    players,
    impostorCount: snap.impostorCount,
    useHintMode: snap.hintMode,
    useTrollMode: snap.trollMode,
    useArchitectMode: snap.architectMode,
    useOracleMode: snap.oracleMode,
    useVanguardiaMode: snap.vanguardiaMode,
    useNexusMode: snap.nexusMode,
    useRenunciaMode: snap.renunciaMode,
    useMagistradoMode: snap.protocolMagistrado,
    magistradoMinPlayers: snap.magistradoMinPlayers,
    useSifonMode: snap.useSifonMode,
    usePrismaMode: snap.usePrismaMode,
    usePrismaLiteMode: snap.usePrismaLiteMode,
    selectedCats: snap.selectedCategories,
    history,
    isPartyMode: snap.partyMode,
    memoryModeConfig: snap.memoryModeConfig,
    categorySettings: {
        repetitionAvoidance: snap.categoryRepetitionAvoidance,
        rareBoost: snap.rareCategoryBoost,
        rotationMode: snap.rotationMode,
        favorites: [],
        explorerMode: snap.explorerMode,
    },
    ...extra,
});

const baseSnap = {
    impostorCount: 2, hintMode: true, trollMode: false, partyMode: false,
    architectMode: false, oracleMode: false, vanguardiaMode: false,
    nexusMode: true, passPhoneMode: true, shuffleEnabled: true,
    discreetRevealMode: true, selectedCategories: [],
    renunciaMode: false, protocolMagistrado: false, magistradoMinPlayers: 6,
    memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
    categoryRepetitionAvoidance: 'medium', rareCategoryBoost: false,
    rotationMode: false, explorerMode: false, allowReReveal: false,
    useSifonMode: false, usePrismaMode: false, usePrismaLiteMode: false,
};

/** Invariantes de una ronda generada (antes de confirmar). */
const roundProblems = (result, players, impostorCount) => {
    const problems = [];
    if (result.players.length !== players.length) problems.push('nº cartas');
    const ids = new Set(result.players.map(p => p.id));
    if (ids.size !== players.length) problems.push('ids únicos');
    // Orden de paso = orden de setup, siempre (Jose, 2026-12-13):
    // ningún modo ni protocolo reordena las cartas.
    if (result.players.some((p, i) => p.id !== players[i]?.id)) {
        problems.push('orden de revelado ≠ orden de setup');
    }
    if (!result.isTrollEvent) {
        const imps = result.players.filter(p => p.isImp);
        if (imps.length !== impostorCount) problems.push(`impostores=${imps.length}≠${impostorCount}`);
        for (const p of result.players) {
            if (!p.word) problems.push(`sin palabra ${p.id}`);
            if (p.isImp && p.word === p.realWord) problems.push(`impostor ve la civil ${p.id}`);
            if (!p.isImp && p.word !== p.realWord) problems.push(`civil no ve la civil ${p.id}`);
        }
        // Nexus: compañeros por NOMBRE, solo entre impostores.
        for (const p of result.players) {
            for (const partnerName of p.nexusPartners || []) {
                const partner = result.players.find(q => q.name === partnerName);
                if (!p.isImp || !partner?.isImp || partnerName === p.name) {
                    problems.push(`nexus inválido ${p.id}->${partnerName}`);
                }
            }
        }
    }
    const catId = result.pendingRound.categoryId;
    if (!categories.CATEGORY_IDS.includes(catId)) problems.push(`categoría ${catId}`);
    const inCatalog = (categories.CATEGORIES_DATA[catId] || [])
        .some(pair => pair.civ === result.pendingRound.wordPair.civ);
    if (!inCatalog) problems.push('palabra fuera de catálogo');
    // designatedStarter es el NOMBRE de quien empieza a hablar.
    if (!result.players.some(p => p.name === result.designatedStarter)) {
        problems.push('starter inválido');
    }
    return problems;
};

const confirm = (history, result) => transaction.confirmRound(history, result.pendingRound, {
    gameData: result.players,
    renunciaData: result.renunciaData,
    sifonData: result.sifonData,
    prismaData: result.prismaData,
    magistradoData: result.magistradoData,
}).history;

console.log('\n== FLUJO POR PRESET Y MESA (4 rondas encadenadas) ==');
for (const preset of presets.EXPERIENCE_PRESETS) {
    for (const n of [3, 5, 8, 12]) {
        const players = makePlayers(n);
        const snap = presets.buildPresetSnapshot(preset.id, {
            playerCount: n, magistradoMinPlayers: 6,
        });
        let history = persistence.emptyHistory();
        const problems = [];
        let normalRounds = 0;
        for (let round = 0; round < 4; round++) {
            const before = JSON.stringify(history);
            const result = gameLogic.generateGameData(
                configFromSnapshot(snap, players, history));
            if (JSON.stringify(history) !== before) problems.push('generar muta historial');
            problems.push(...roundProblems(result, players, snap.impostorCount));
            if (!result.isTrollEvent) normalRounds++;
            history = confirm(history, result);
            if (history.roundCounter !== round + 1) problems.push('roundCounter');
        }
        const sessions = Object.values(history.playerStats)
            .map(v => v.metrics.totalSessions);
        // Las rondas troll no cuentan sesiones (no afectan a INFINITUM).
        if (!sessions.every(s => s === normalRounds)) {
            problems.push(`sesiones ${sessions.join(',')}≠${normalRounds}`);
        }
        check(`${preset.name} · ${n} jugadores · 4 rondas`,
            problems.length === 0, [...new Set(problems)].slice(0, 4).join('; '));
    }
}

console.log('\n== COMBINACIONES DE PROTOCOLOS (30 rondas cada una) ==');
const combos = [
    ['todo activado, 2 impostores', {
        architectMode: true, oracleMode: true, vanguardiaMode: true,
        renunciaMode: true, protocolMagistrado: true, useSifonMode: true,
        trollMode: true,
        memoryModeConfig: { enabled: true, difficulty: 'hard', displayTime: 8, wordCount: 7, highlightIntensity: 0.5 },
    }, 8],
    ['prisma + prisma lite, 1 impostor', {
        impostorCount: 1, usePrismaMode: true, usePrismaLiteMode: true,
        oracleMode: true, architectMode: true,
    }, 6],
    ['renuncia + sifón a la vez (excluyentes)', {
        renunciaMode: true, useSifonMode: true,
    }, 7],
    ['magistrado con mínimo inalcanzable', {
        protocolMagistrado: true, magistradoMinPlayers: 20,
    }, 5],
    ['sin pistas + oráculo/vanguardia (elegibilidad)', {
        hintMode: false, oracleMode: true, vanguardiaMode: true,
    }, 6],
    ['fiesta + troll', { partyMode: true, trollMode: true }, 9],
    ['mesa mínima, 1 impostor, todo lo elegible', {
        impostorCount: 1, architectMode: true, oracleMode: true,
        vanguardiaMode: true, usePrismaMode: true,
    }, 3],
];
for (const [name, extra, n] of combos) {
    const players = makePlayers(n);
    const snap = { ...baseSnap, ...extra };
    let history = persistence.emptyHistory();
    history.roundCounter = 15; // rondas tardías: paranoia/ruptura posibles
    const problems = [];
    for (let round = 0; round < 30; round++) {
        const result = gameLogic.generateGameData(
            configFromSnapshot(snap, players, history));
        problems.push(...roundProblems(result, players, snap.impostorCount));
        history = confirm(history, result);
    }
    check(name, problems.length === 0,
        [...new Set(problems)].slice(0, 4).join('; '));
}

console.log('\n== EVENTOS FORZADOS (debug) ==');
{
    const players = makePlayers(6);
    for (const forceBreakProtocol of ['pandora', 'mirror', 'blind', 'leteo']) {
        let history = persistence.emptyHistory();
        history.roundCounter = 20;
        let ok = true;
        for (let i = 0; i < 10; i++) {
            const result = gameLogic.generateGameData(configFromSnapshot(
                baseSnap, players, history,
                { debugOverrides: { forceBreakProtocol } }));
            if (roundProblems(result, players, 2).length) ok = false;
            history = confirm(history, result);
        }
        check(`ruptura forzada ${forceBreakProtocol}: 10 rondas íntegras`, ok);
    }
    for (const key of ['forceArchitect', 'forceRenuncia', 'forceSifon', 'forcePrisma', 'forcePrismaLite']) {
        const snap = { ...baseSnap, impostorCount: key.includes('Prisma') ? 1 : 2 };
        let history = persistence.emptyHistory();
        let ok = true;
        for (let i = 0; i < 10; i++) {
            const result = gameLogic.generateGameData(configFromSnapshot(
                snap, players, history, { debugOverrides: { [key]: true } }));
            if (roundProblems(result, players, snap.impostorCount).length) ok = false;
            history = confirm(history, result);
        }
        check(`${key}: 10 rondas íntegras`, ok);
    }
}

console.log('\n== ABANDONAR Y REGENERAR ==');
{
    const players = makePlayers(5);
    let history = persistence.emptyHistory();
    const first = gameLogic.generateGameData(
        configFromSnapshot(baseSnap, players, history));
    // Abandonar: no confirmar. Regenerar no debe quemar nada.
    const second = gameLogic.generateGameData(
        configFromSnapshot(baseSnap, players, history));
    check('abandonar no deja huella y regenerar funciona',
        history.roundCounter === 0 && history.matchLogs.length === 0 &&
        roundProblems(second, players, 2).length === 0);
    history = confirm(history, second);
    check('confirmar la regenerada cuenta una sola ronda',
        history.roundCounter === 1 && history.matchLogs.length === 1 &&
        history.matchLogs[0].id === second.pendingRound.id &&
        first.pendingRound.id !== second.pendingRound.id);
}

console.log('\n== NOCHE: PROTOCOLOS DE DECISIÓN ==');
{
    const players = makePlayers(6);
    // Cuarentena de 1 ronda: con 2, en 6/2 la pareja quedaba forzada.
    let history = persistence.emptyHistory();
    const first = gameLogic.generateGameData(configFromSnapshot(baseSnap, players, history));
    history = confirm(history, first);
    const quarantined = Object.values(history.playerStats)
        .filter(v => v.metrics.quarantineRounds > 0);
    check('cuarentena tras ronda normal = 1 ronda y solo impostores',
        quarantined.length === 2 && quarantined.every(v => v.metrics.quarantineRounds === 1),
        JSON.stringify(quarantined.map(v => v.metrics.quarantineRounds)));
    // Prisma sin Pistas no se ofrece ni forzado.
    const noHints = { ...baseSnap, impostorCount: 1, hintMode: false, usePrismaMode: true };
    let prismaSinPistas = 0;
    for (let i = 0; i < 20; i++) {
        const r = gameLogic.generateGameData(configFromSnapshot(
            noHints, players, persistence.emptyHistory(),
            { debugOverrides: { forcePrisma: true } }));
        if (r.prismaData) prismaSinPistas++;
    }
    check('Prisma sin Pistas nunca se ofrece', prismaSinPistas === 0);
    // Sifón solo si hay civil posterior al activo (filtración real).
    let sifonGratis = 0;
    for (let i = 0; i < 60; i++) {
        const r = gameLogic.generateGameData(configFromSnapshot(
            baseSnap, players, persistence.emptyHistory(),
            { debugOverrides: { forceSifon: true } }));
        if (r.sifonData) {
            const idx = r.players.findIndex(p => p.id === r.sifonData.activePlayerId);
            if (!r.players.some((p, j) => j > idx && !p.isImp)) sifonGratis++;
        }
    }
    check('Sifón nunca es gratis (siempre hay civil posterior)', sifonGratis === 0);

    // Oráculo previo al impostor con margen (Jose, 2026-12-15):
    // siempre civil, al menos un jugador entre él y el primer
    // impostor, y ausencia ambigua (puede no salir aunque haya
    // margen de sobra). Mesa de 6 con 2 impostores: frecuencia
    // esperada ~16 % (el primer impostor suele ir pronto).
    const oracleSnap = { ...baseSnap, oracleMode: true };
    let oracleRounds = 0;
    let oracleMarginBroken = 0;
    let noOracleWithMargin = 0;
    let oracleNotCivil = 0;
    for (let i = 0; i < 400; i++) {
        const r = gameLogic.generateGameData(configFromSnapshot(
            oracleSnap, players, persistence.emptyHistory()));
        const oracleIndex = r.players.findIndex(p => p.isOracle);
        const firstImpIndex = r.players.findIndex(p => p.isImp);
        if (oracleIndex >= 0) {
            oracleRounds++;
            if (r.players[oracleIndex].isImp) oracleNotCivil++;
            if (firstImpIndex - oracleIndex < 2) oracleMarginBroken++;
            if (!r.oracleSetup || r.oracleSetup.oraclePlayerId !== r.players[oracleIndex].id) {
                oracleMarginBroken++;
            }
        } else if (firstImpIndex >= 3) {
            noOracleWithMargin++;
        }
    }
    check('Oráculo: civil, previo al primer impostor con margen y ausencia ambigua',
        oracleRounds > 30 && oracleMarginBroken === 0 &&
        noOracleWithMargin > 20 && oracleNotCivil === 0,
        `rondas=${oracleRounds} margenRoto=${oracleMarginBroken} ausenciaConMargen=${noOracleWithMargin}`);

    // Memoria ya no anula Oráculo/Vanguardia (preset Paranoia veraz):
    // la pista prometida se muestra en la carta de memoria.
    const memorySnap = {
        ...baseSnap, oracleMode: true, vanguardiaMode: true,
        memoryModeConfig: { enabled: true, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
    };
    let memoryOracle = 0;
    let memoryVanguardia = 0;
    let memoryWordsOk = true;
    for (let i = 0; i < 200; i++) {
        const r = gameLogic.generateGameData(configFromSnapshot(
            memorySnap, players, persistence.emptyHistory()));
        if (r.players.some(p => p.isOracle)) memoryOracle++;
        if (r.players.some(p => p.isVanguardia && p.word.startsWith('PISTAS:'))) memoryVanguardia++;
        if (r.players.some(p => !p.memoryWords?.length)) memoryWordsOk = false;
    }
    check('Memoria + Oráculo/Vanguardia: ambos pueden salir',
        memoryOracle > 15 && memoryVanguardia > 5 && memoryWordsOk,
        `oráculo=${memoryOracle} vanguardia=${memoryVanguardia}`);

    // Troll Civil Solitario no determinista con rachas empatadas y
    // Nexus real en Espejo Total (compañeros + protocolo registrado).
    const civilIds = new Set();
    for (let i = 0; i < 120; i++) {
        const r = gameLogic.generateGameData(configFromSnapshot(
            baseSnap, players, persistence.emptyHistory(),
            { debugOverrides: { forceTroll: 'civil_solitario' } }));
        const civil = r.players.filter(p => !p.isImp);
        if (civil.length === 1) civilIds.add(civil[0].id);
    }
    check('Civil Solitario: el único civil no es siempre el primero',
        civilIds.size >= 4, `civiles distintos=${civilIds.size}`);
    const espejo = gameLogic.generateGameData(configFromSnapshot(
        baseSnap, players, persistence.emptyHistory(),
        { debugOverrides: { forceTroll: 'espejo_total' } }));
    // Nexus no se activa en Troll: listaría a toda la mesa (Espejo)
    // o identificaría al civil por eliminación (Civil Solitario).
    check('Espejo Total sin Nexus: secreto del evento intacto',
        espejo.players.every(p => p.isImp && !p.nexusPartners?.length) &&
        !espejo.pendingRound.protocols.includes('nexus') &&
        espejo.pendingRound.nexusMode === false);
    const falsa = gameLogic.generateGameData(configFromSnapshot(
        baseSnap, players, persistence.emptyHistory(),
        { debugOverrides: { forceTroll: 'falsa_alarma' } }));
    check('Falsa Alarma: sin Nexus fantasma',
        falsa.players.every(p => !p.isImp && !p.nexusPartners?.length) &&
        !falsa.pendingRound.protocols.includes('nexus') &&
        falsa.pendingRound.nexusMode === false);
}

console.log('\n== TELEMETRÍA MULTI-IMPOSTOR ==');
{
    // La foto de telemetría es del primer sorteo: probabilidades que
    // suman 100 y sin penalización de sinergia (esa es del 2º sorteo).
    // Antes la referencia compartida se sobrescribía en cada sorteo.
    const players = makePlayers(8);
    let ok = true;
    for (let i = 0; i < 30 && ok; i++) {
        const r = gameLogic.generateGameData(configFromSnapshot(
            { ...baseSnap, impostorCount: 3 }, players, persistence.emptyHistory()));
        const t = r.pendingRound.telemetry || [];
        const sum = t.reduce((a, x) => a + x.probabilityPercent, 0);
        ok = t.length === 8 && Math.abs(sum - 100) < 0.5 &&
            t.every(x => x.synergyPenalty === 0 && x.finalWeight === x.baseWeight);
    }
    check('telemetría multi-impostor: foto del primer sorteo', ok);
}

// Carrera salida/nueva partida (noche 2026-12-14): confirmar salir
// a la sala y pulsar «Nueva partida» en <400 ms no abandona la
// ronda nueva; el temporizador es cancelable y con guarda de fase.
{
    const fs = await import('node:fs');
    const app = fs.readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    check('salida a la sala cancelable al empezar y con guarda de fase',
        app.includes('backToSetupTimerRef') &&
        app.includes('gameStateRef.current.phase !== phaseAtSchedule') &&
        (app.match(/clearTimeout\(backToSetupTimerRef\.current\)/g) || []).length >= 2);
}

if (failures > 0) {
    console.log(`\nFlujos: ${failures} FALLOS`);
    process.exit(1);
}
console.log('\nFlujos OK.');
