#!/usr/bin/env node
/**
 * Invariantes de integridad (Fase 2): ronda transaccional, confirmación
 * idempotente, Arquitecto, persistencia versionada/migraciones, JSON
 * corrupto, cuota, XP idempotente, sesión/día, prestigio con sobrante,
 * restauración anti-spoiler y perfiles estables.
 *
 * Importa la lógica real transpilada (scripts/ts-loader.mjs).
 * Sale con código 1 si algún invariante falla.
 */
import { importTs } from './ts-loader.mjs';

const gameLogic = await importTs('utils/gameLogic.ts');
const transaction = await importTs('utils/roundTransaction.ts');
const persistence = await importTs('utils/persistence.ts');
const wordSelection = await importTs('utils/lexicon/wordSelection.ts');
const renuncia = await importTs('utils/protocols/renuncia.ts');
const engine = await importTs('utils/progression/engine.ts');
const progStorage = await importTs('utils/progression/storage.ts');
const xpCurves = await importTs('utils/progression/xpCurves.ts');
const categories = await importTs('categories.ts');
// Catálogo diferido: estos tests ejercen pares canónicos.
await categories.loadCategoryCatalog();

let failures = 0;
const check = (name, cond, detail = '') => {
    console.log(`  ${cond ? 'OK  ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!cond) failures++;
};
const clone = (v) => JSON.parse(JSON.stringify(v));

const players = ['Ana', 'Berto', 'Carmen', 'David', 'Elena', 'Fede']
    .map((name, i) => ({ id: `p${i}`, name, avatarIdx: i, profileId: `prof-${i}` }));

const baseConfig = (history, extra = {}) => ({
    players,
    impostorCount: 2,
    useHintMode: true,
    useTrollMode: false,
    useArchitectMode: false,
    useOracleMode: false,
    useVanguardiaMode: false,
    useNexusMode: true,
    useRenunciaMode: false,
    useMagistradoMode: false,
    useSifonMode: false,
    usePrismaMode: false,
    usePrismaLiteMode: false,
    selectedCats: [],
    history,
    memoryModeConfig: { enabled: true, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
    categorySettings: { repetitionAvoidance: 'medium', rareBoost: false, favorites: [] },
    ...extra,
});

console.log('\n== RONDA TRANSACCIONAL ==');
{
    const history = persistence.emptyHistory();
    history.roundCounter = 7;
    const before = clone(history);
    const result = gameLogic.generateGameData(baseConfig(history));
    check('generar no muta el historial (stats/exhaustión/log intactos)',
        JSON.stringify(history) === JSON.stringify(before));
    check('pendingRound propone la ronda siguiente sin confirmar',
        result.pendingRound.roundNumber === 8 && result.pendingRound.confirmed === false);

    const confirmed = transaction.confirmRound(history, result.pendingRound, {
        gameData: result.players,
        renunciaData: result.renunciaData,
        sifonData: result.sifonData,
        prismaData: result.prismaData,
        magistradoData: result.magistradoData,
    });
    check('confirmar aplica ronda, log y exhaustión de la palabra final',
        confirmed.history.roundCounter === 8 &&
        confirmed.history.matchLogs.length === 1 &&
        confirmed.history.matchLogs[0].id === result.pendingRound.id &&
        confirmed.history.categoryExhaustion[result.pendingRound.categoryId]
            .usedWords.includes(result.pendingRound.wordPair.civ));
    check('confirmar mueve sesiones de todos los jugadores una vez',
        Object.values(confirmed.history.playerStats)
            .every(v => v.metrics.totalSessions === 1));

    const again = transaction.confirmRound(confirmed.history, result.pendingRound, {
        gameData: result.players,
    });
    check('confirmar dos veces = una (idempotente)',
        again.alreadyConfirmed === true &&
        again.history.roundCounter === 8 &&
        again.history.matchLogs.length === 1 &&
        Object.values(again.history.playerStats).every(v => v.metrics.totalSessions === 1));

    // Tope de vaults al confirmar: la mesa actual nunca se poda y
    // sobreviven los de más sesiones (noche 2026-12-14).
    const bigHistory = persistence.emptyHistory();
    bigHistory.roundCounter = 7;
    for (let i = 0; i < 600; i++) {
        bigHistory.playerStats['viejo' + i] = {
            uid: 'viejo' + i,
            metrics: { totalSessions: i, impostorRatio: 0, civilStreak: 0,
                totalImpostorWins: 0, quarantineRounds: 0, timesAsAlcalde: 0,
                prismaActiveCount: 0, prismaOverloadCount: 0, prismaEclipseCount: 0 },
            categoryDNA: {},
            sequenceAnalytics: { lastImpostorPartners: [], roleSequence: [], averageWaitTime: 0 },
        };
    }
    const bigResult = gameLogic.generateGameData(baseConfig(bigHistory));
    const bigConfirmed = transaction.confirmRound(bigHistory, bigResult.pendingRound, {
        gameData: bigResult.players,
    });
    check('confirmar acota playerStats a 500 conservando la mesa',
        Object.keys(bigConfirmed.history.playerStats).length === 500 &&
        players.every(p => p.name.toLowerCase() in bigConfirmed.history.playerStats) &&
        'viejo599' in bigConfirmed.history.playerStats &&
        !('viejo0' in bigConfirmed.history.playerStats));
}

console.log('\n== ARQUITECTO ==');
{
    const history = persistence.emptyHistory();
    // Blacklist + exhaustión: las opciones deben respetarlas.
    const allIds = categories.CATEGORY_IDS;
    const blocked = allIds[0];
    history.temporaryBlacklist = { [blocked]: 3 };
    const exhaustedCat = allIds[1];
    history.categoryExhaustion = {
        [exhaustedCat]: {
            usedWords: categories.CATEGORIES_DATA[exhaustedCat].map(w => w.civ),
            totalWords: categories.CATEGORIES_DATA[exhaustedCat].length,
            lastReset: Date.now(),
            cycleCount: 0,
        },
    };
    let respects = true;
    for (let i = 0; i < 50; i++) {
        const options = wordSelection.generateArchitectOptions([], history, []);
        for (const option of options) {
            if (option.categoryName === blocked) respects = false;
            if (option.categoryName === exhaustedCat) respects = false;
        }
        if (options[0].wordPair.civ === options[1].wordPair.civ) respects = false;
    }
    check('opciones del Arquitecto respetan blacklist/exhaustión y no se repiten', respects);

    // Regla de Jose (2026-12-15): el Arquitecto solo puede ser el
    // primer jugador; si es impostor no salta ni forzado. El orden
    // de paso sigue siendo el de setup.
    let architectOk = true;
    let architectRounds = 0;
    let orderKept = true;
    for (let i = 0; i < 60; i++) {
        const h = persistence.emptyHistory();
        const r = gameLogic.generateGameData(baseConfig(h, {
            useArchitectMode: true,
            debugOverrides: { forceArchitect: true },
        }));
        const arch = r.players.find(p => p.isArchitect);
        if (arch) {
            architectRounds++;
            if (arch.id !== players[0].id || arch.isImp) architectOk = false;
        } else if (!r.players[0].isImp) {
            // Forzado con el primero civil: debe saltar siempre.
            architectOk = false;
        }
        if (r.players.some((p, i) => p.id !== players[i].id)) orderKept = false;
    }
    check('Arquitecto solo el primer jugador, nunca impostor, y orden de setup intacto',
        architectOk && architectRounds > 0 && orderKept,
        `rondas con Arquitecto=${architectRounds}/60`);

    // Palabra elegida marcada; descartada no quemada.
    const h = persistence.emptyHistory();
    const r = gameLogic.generateGameData(baseConfig(h, {
        useArchitectMode: true,
        debugOverrides: { forceArchitect: true, forceImpostorIds: ['p4', 'p5'] },
    }));
    const options = wordSelection.generateArchitectOptions([], h, [r.wordPair.civ]);
    const chosen = options[0];
    const gameData = transaction.applyWordToGameData(
        r.players, chosen.categoryName, chosen.wordPair,
        { hintMode: true, memoryModeConfig: r.pendingRound.memoryModeConfig }
    );
    const pending = {
        ...r.pendingRound,
        categoryId: chosen.categoryName,
        wordPair: chosen.wordPair,
    };
    const confirmed = transaction.confirmRound(h, pending, { gameData });
    const usedChosen = confirmed.history.categoryExhaustion[chosen.categoryName]
        .usedWords.includes(chosen.wordPair.civ);
    const discardedBurned = Object.values(confirmed.history.categoryExhaustion)
        .some(e => e.usedWords.includes(r.pendingRound.initialWordPair.civ)) &&
        r.pendingRound.initialWordPair.civ !== chosen.wordPair.civ;
    check('Arquitecto: se marca la palabra elegida y no la descartada',
        usedChosen && !discardedBurned &&
        confirmed.history.matchLogs[0].word === chosen.wordPair.civ &&
        confirmed.history.matchLogs[0].architectDiscardedWord === r.pendingRound.initialWordPair.civ);
    check('memoria regenerada coherente tras Arquitecto',
        gameData.every(p => !p.memoryWords || p.isImp ||
            p.memoryWords[p.memoryCorrectIndex] === chosen.wordPair.civ));
}

console.log('\n== RENUNCIA / NEXUS / LOG FINAL ==');
{
    const history = persistence.emptyHistory();
    // Con 6 jugadores y 2 impostores, si ambos caen en los dos
    // últimos asientos no hay civil posterior que reciba la
    // transferencia y Renuncia no se ofrece (1 de cada 15 layouts):
    // forzarla salta la probabilidad, no la elegibilidad. Se
    // regenera hasta un layout elegible en vez de exigir que el
    // primer sorteo lo sea (era el fallo intermitente).
    let r = null;
    for (let attempt = 0; attempt < 50 && !r?.renunciaData; attempt++) {
        r = gameLogic.generateGameData(baseConfig(history, {
            useRenunciaMode: true,
            debugOverrides: { forceRenuncia: true },
        }));
    }
    check('Renuncia forzada genera candidato pendiente', !!r.renunciaData);
    if (r.renunciaData) {
        const candidateIndex = r.players.findIndex(p => p.id === r.renunciaData.candidatePlayerId);
        const applied = renuncia.applyRenunciaDecision(
            'transfer', r.players, r.renunciaData, r.pendingRound.wordPair,
            history.playerStats, true, candidateIndex,
            r.players.find(p => p.isArchitect)?.id, undefined
        );
        const withMemory = transaction.regenerateMemoryWords(
            applied.updatedGameData, r.pendingRound.categoryId,
            r.pendingRound.wordPair, r.pendingRound.memoryModeConfig
        );
        const gameData = transaction.recomputeNexusPartners(withMemory, true);
        const confirmed = transaction.confirmRound(history, r.pendingRound, {
            gameData,
            renunciaData: applied.updatedRenunciaData,
        });
        const log = confirmed.history.matchLogs[0];
        const transferred = gameData.find(p => p.id === applied.updatedRenunciaData.transferredToId);
        check('log refleja decisión, testigo y receptor finales',
            log.renunciaDecision === 'transfer' &&
            !!log.renunciaWitness && !!log.renunciaTransferredTo);
        check('Nexus recalculado tras transferencia',
            gameData.filter(p => p.isImp).every(p =>
                (p.nexusPartners || []).length === gameData.filter(q => q.isImp).length - 1));
        check('stats finales: receptor impostor, candidato civil',
            !!transferred && transferred.isImp &&
            confirmed.history.playerStats[transferred.name.toLowerCase()].metrics.civilStreak === 0);
    }
}

console.log('\n== PERSISTENCIA VERSIONADA ==');
{
    class FakeStorage {
        constructor() { this.map = new Map(); }
        get length() { return this.map.size; }
        key(i) { return [...this.map.keys()][i] ?? null; }
        getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
        setItem(k, v) { this.map.set(k, String(v)); }
        removeItem(k) { this.map.delete(k); }
    }
    const storage = new FakeStorage();

    // Migración legado: nombres antiguos → IDs sin perder favoritos.
    const defaults = {
        hintMode: false, trollMode: false, partyMode: false, architectMode: false,
        oracleMode: false, vanguardiaMode: false, nexusMode: false, passPhoneMode: false,
        shuffleEnabled: false, impostorEffects: true, revealMethod: 'hold',
        swipeSensitivity: 'medium', holdRevealSpeed: 'medium', hapticFeedback: true,
        soundEnabled: true, discreetRevealMode: true, selectedCategories: [],
        renunciaMode: false, protocolMagistrado: false, magistradoMinPlayers: 6,
        memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
        categoryRepetitionAvoidance: 'medium', rareCategoryBoost: false,
        rotationMode: false, favoriteCategories: [], explorerMode: false,
        allowReReveal: false, performanceMode: false, useSifonMode: false,
        usePrismaMode: false, usePrismaLiteMode: false, useTabbedLayout: false,
        disableUnlockPopups: false,
    };
    const migratedSettings = persistence.sanitizeSettings({
        selectedCategories: ['Objetos cotidianos', 'Comidas y bebidas', 'NoExiste'],
        favoriteCategories: ['cotidianos'],
        magistradoMinPlayers: 999,
        revealMethod: 'inventado',
        hintMode: 'sí',
    }, defaults);
    check('ajustes viejos migran a IDs sin perder selección/favoritos',
        JSON.stringify(migratedSettings.selectedCategories) ===
            JSON.stringify(['objetos-cotidianos', 'comidas-y-bebidas']) &&
        JSON.stringify(migratedSettings.favoriteCategories) ===
            JSON.stringify(['objetos-cotidianos']) &&
        migratedSettings.magistradoMinPlayers === 20 &&
        migratedSettings.revealMethod === 'hold' &&
        migratedSettings.hintMode === false);

    const migratedHistory = persistence.sanitizeHistory({
        roundCounter: '12',
        lastCategories: ['Objetos Cotidianos', 'objetos cotidianos'],
        categoryExhaustion: {
            'Objetos Cotidianos': { usedWords: ['Móvil'], totalWords: 1, lastReset: 1, cycleCount: 0 },
            'objetos cotidianos': { usedWords: ['Llaves', 'Inventada'], totalWords: 1, lastReset: 2, cycleCount: 1 },
        },
        temporaryBlacklist: { 'Comidas y bebidas': 3 },
        playerStats: {
            'José': { metrics: { totalSessions: 5, impostorRatio: 2, civilStreak: NaN } },
            jose: { metrics: { totalSessions: 2 } },
        },
        matchLogs: [{ id: 'x', round: 1, category: 'Animales', word: 'Perro', winner: 'civilians' }],
    });
    check('historial viejo: categorías fusionadas, blacklist a ID, NaN saneado',
        migratedHistory.roundCounter === 12 &&
        migratedHistory.lastCategories.length === 1 &&
        migratedHistory.categoryExhaustion['objetos-cotidianos'].usedWords.length === 2 &&
        migratedHistory.temporaryBlacklist['comidas-y-bebidas'] === 3 &&
        migratedHistory.playerStats.jose.metrics.totalSessions === 5 &&
        migratedHistory.playerStats.jose.metrics.impostorRatio === 1 &&
        migratedHistory.playerStats.jose.metrics.civilStreak === 0 &&
        migratedHistory.matchLogs[0].categoryId === 'animales' &&
        !('winner' in migratedHistory.matchLogs[0]));

    // JSON corrupto: respaldo acotado, no destruye lo demás.
    storage.setItem('impostor_progression_v1', '{corrupto');
    storage.setItem('otra_clave', 'intacta');
    const loaded = persistence.loadVersioned('impostor_progression_v1', storage);
    const backups = [...storage.map.keys()].filter(k => k.includes('.corrupt-'));
    check('JSON corrupto se respalda y no toca otras claves',
        loaded.data === null && loaded.recoveredFromCorrupt &&
        backups.length === 1 && storage.getItem('otra_clave') === 'intacta' &&
        storage.getItem('impostor_progression_v1') === null);
    for (let i = 0; i < 6; i++) {
        persistence.backupCorruptValue(storage, 'impostor_progression_v1', 'x', 1000 + i);
    }
    check('respaldos corruptos acotados a 3 por clave',
        [...storage.map.keys()].filter(k => k.includes('.corrupt-')).length <= 3);

    // Cuota: poda y reintento.
    class QuotaStorage extends FakeStorage {
        setItem(k, v) {
            if (v.length > 2000) {
                const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e;
            }
            super.setItem(k, v);
        }
    }
    const quota = new QuotaStorage();
    const bigHistory = persistence.emptyHistory();
    bigHistory.matchLogs = Array.from({ length: 100 }, (_, i) => ({
        id: `log-${i}`, timestamp: i, round: i, category: 'Animales', word: 'Perro',
        impostors: ['Ana'], civilians: ['Berto'], isTroll: false, trollScenario: null,
        paranoiaLevel: 0, breakProtocol: null, architect: null,
        telemetry: [{ playerId: 'p', playerName: 'Ana', baseWeight: 1, paranoiaAdjustment: 0, synergyPenalty: 0, finalWeight: 1, probabilityPercent: 50 }],
    }));
    const saved = persistence.saveVersioned('impostor_game_history_v2', bigHistory, {
        storage: quota,
        prune: persistence.pruneHistoryForQuota,
    });
    check('cuota al guardar: poda progresiva y reintento con éxito',
        saved.ok && saved.pruned && quota.getItem('impostor_game_history_v2') !== null);
    check('aviso de cuota: texto por almacén y desenlace real',
        persistence.storageWarningMessage('impostor_game_history_v2',
            { pruned: true, saved: true }).includes('reducido el historial') &&
        persistence.storageWarningMessage('impostor_user_categories_v1',
            { pruned: false, saved: false })
            .includes('no se ha podido guardar tus categorías propias') &&
        persistence.storageWarningMessage('clave_desconocida',
            { pruned: false, saved: false }).includes('algunos datos'));
}

console.log('\n== PROGRESIÓN ÍNTEGRA ==');
{
    const history = persistence.emptyHistory();
    const r = gameLogic.generateGameData(baseConfig(history));
    const confirmed = transaction.confirmRound(history, r.pendingRound, { gameData: r.players });
    const log = confirmed.history.matchLogs[0];
    const gameState = {
        phase: 'results',
        players,
        gameData: r.players,
        impostorCount: 2,
        currentPlayerIndex: 0,
        startingPlayer: r.designatedStarter,
        isTrollEvent: false,
        trollScenario: null,
        isArchitectRound: false,
        history: confirmed.history,
        settings: {
            hintMode: true, partyMode: false, memoryModeConfig: { enabled: true, difficulty: 'normal' },
            oracleMode: false, architectMode: false, protocolMagistrado: false,
            renunciaMode: false, useSifonMode: false, usePrismaMode: false,
            usePrismaLiteMode: false, nexusMode: true, vanguardiaMode: false,
            explorerMode: false, rotationMode: false, selectedCategories: [],
            debugState: undefined,
        },
        debugState: { isEnabled: false },
        partyState: { intensity: 'aperitivo', isHydrationLocked: false },
        theme: 'luminous',
        pendingRound: { ...r.pendingRound, confirmed: true },
    };
    const player = r.players[0];
    const prog = progStorage.createNewProgression(player.name.toLowerCase());
    const vault = confirmed.history.playerStats[player.name.toLowerCase()];
    const ctx = { sessionId: 'sesion-1', dayKey: '2026-12-13', now: Date.now() };
    const first = engine.evaluateProgression(
        player.name, prog, vault, log, player, gameState, r.players, ctx
    );
    const second = engine.evaluateProgression(
        player.name, first.updatedProgression, vault, log, player, gameState, r.players, ctx
    );
    check('XP idempotente por ronda (recargar en resultados no duplica)',
        first.updatedProgression.totalXpAllTime > 0 &&
        second.updatedProgression.totalXpAllTime === first.updatedProgression.totalXpAllTime &&
        second.unlocks.length === 0);
    check('sessionsPlayed incrementa y día se registra',
        first.updatedProgression.counters.sessionsPlayed === 1 &&
        first.updatedProgression.counters.roundsInDay === 1 &&
        first.updatedProgression.counters.lastDayKey === '2026-12-13');
    check('XP de protocolos según la ronda actual, no el máximo histórico',
        first.updatedProgression.xpLog.some(e =>
            e.reason.startsWith('Protocolos activos') &&
            e.amount === 12 * (log.protocols || []).length));

    // Nueva sesión y nuevo día: reseteos reales.
    const log2 = { ...log, id: 'otra-ronda', round: log.round + 1 };
    const third = engine.evaluateProgression(
        player.name, first.updatedProgression, vault, log2, player, gameState, r.players,
        { sessionId: 'sesion-2', dayKey: '2026-12-14', now: Date.now() }
    );
    check('nueva sesión/día: sessionsPlayed sube y contadores se resetean',
        third.updatedProgression.counters.sessionsPlayed === 2 &&
        third.updatedProgression.counters.consecutiveRoundsInSession === 1 &&
        third.updatedProgression.counters.roundsInDay === 1);

    // Prestigio conservando sobrante.
    let threshold = 0;
    for (let lvl = 1; lvl < xpCurves.getMaxLevel('base'); lvl++) {
        threshold += xpCurves.getXPForLevel(lvl, 'base');
    }
    const veteran = progStorage.createNewProgression('ana');
    veteran.xp = threshold - 5;
    veteran.totalXpAllTime = threshold - 5;
    veteran.level = xpCurves.calculateLevel(veteran.xp, 'base');
    const prestiged = engine.evaluateProgression(
        player.name, veteran, vault, { ...log, id: 'ronda-prestigio' },
        player, gameState, r.players, ctx
    );
    check('prestigio conserva el XP sobrante',
        prestiged.updatedProgression.era === 'prestidigitacion' &&
        prestiged.updatedProgression.prestigeCount === 1 &&
        prestiged.updatedProgression.xp > 0);
}

console.log('\n== RESTAURACIÓN ANTI-SPOILER Y PERFILES ==');
{
    const history = persistence.emptyHistory();
    const r = gameLogic.generateGameData(baseConfig(history));
    const snapshot = {
        schemaVersion: 2,
        savedAt: Date.now(),
        phase: 'revealing',
        players,
        gameData: r.players,
        impostorCount: 2,
        currentPlayerIndex: 2,
        startingPlayer: r.designatedStarter,
        isTrollEvent: false,
        trollScenario: null,
        isArchitectRound: false,
        pendingRound: r.pendingRound,
        renunciaData: r.renunciaData,
        sifonData: r.sifonData,
        prismaData: r.prismaData,
    };
    const restored = persistence.sanitizeInProgressRound(clone(snapshot));
    const prompt = persistence.resumePromptFor(restored);
    check('restauración serializa/deserializa y reanuda en el índice correcto',
        !!restored && restored.currentPlayerIndex === 2 &&
        prompt.nextPlayerName === r.players[2].name && prompt.total === players.length);
    check('la pantalla neutra no contiene rol ni palabra',
        !JSON.stringify(prompt).includes(r.pendingRound.wordPair.civ) &&
        !('role' in prompt) && !('word' in prompt) && !('isImp' in prompt));
    const gateSnapshot = clone(snapshot);
    gateSnapshot.currentPlayerIndex = 1;
    gateSnapshot.pendingNextIndex = 2;
    const gateRestored = persistence.sanitizeInProgressRound(gateSnapshot);
    const gatePrompt = persistence.resumePromptFor(gateRestored);
    check('recarga en la puerta nombra a quien recibe, no al anterior',
        gateRestored.pendingNextIndex === 2 &&
        gatePrompt.nextPlayerName === r.players[2].name && gatePrompt.index === 2);
    const badGateSnapshot = clone(snapshot);
    badGateSnapshot.pendingNextIndex = 99;
    check('pendingNextIndex corrupto se sanea a null',
        persistence.sanitizeInProgressRound(badGateSnapshot).pendingNextIndex === null);
    const confirmedSnapshot = clone(snapshot);
    confirmedSnapshot.pendingRound.confirmed = true;
    check('una ronda confirmada no se resucita',
        persistence.sanitizeInProgressRound(confirmedSnapshot) === null);

    // Coherencia interna de la ronda restaurada (noche 2026-12-14):
    // derivar de isImp/gameData y normalizar la fase a los datos.
    const civil = r.players.find(p => !p.isImp);
    const impostor = r.players.find(p => p.isImp);
    const oracleSnapshot = clone(snapshot);
    oracleSnapshot.phase = 'oracle';
    oracleSnapshot.currentPlayerIndex = 3;
    oracleSnapshot.oracleSetup = {
        oraclePlayerId: civil.id, availableHints: [],
        civilWord: r.pendingRound.wordPair.civ,
    };
    const oracleRestored = persistence.sanitizeInProgressRound(oracleSnapshot);
    check('Oráculo con 0 pistas se restaura en su fase (sin pantalla en blanco)',
        !!oracleRestored && oracleRestored.phase === 'oracle' &&
        oracleRestored.oracleSetup.availableHints.length === 0 &&
        oracleRestored.currentPlayerIndex === 0 &&
        persistence.resumePromptFor(oracleRestored).nextPlayerName === civil.name);
    const oracleNoSetup = clone(snapshot);
    oracleNoSetup.phase = 'oracle';
    oracleNoSetup.currentPlayerIndex = 2;
    delete oracleNoSetup.oracleSetup;
    const oracleDegraded = persistence.sanitizeInProgressRound(oracleNoSetup);
    check('fase Oráculo sin setup degrada a revelado desde el primero',
        !!oracleDegraded && oracleDegraded.phase === 'revealing' &&
        oracleDegraded.currentPlayerIndex === 0);
    const oracleImpostor = clone(oracleSnapshot);
    oracleImpostor.oracleSetup.oraclePlayerId = impostor.id;
    const oracleImpostorRestored = persistence.sanitizeInProgressRound(oracleImpostor);
    check('Oráculo impostor es corrupción: setup fuera y fase degradada',
        !!oracleImpostorRestored && !oracleImpostorRestored.oracleSetup &&
        oracleImpostorRestored.phase === 'revealing');
    const architectNoOptions = clone(snapshot);
    architectNoOptions.phase = 'architect';
    architectNoOptions.isArchitectRound = true;
    architectNoOptions.gameData[1].isArchitect = true;
    architectNoOptions.currentPlayerIndex = 1;
    architectNoOptions.pendingRound.architectOptions = null;
    const architectDegraded = persistence.sanitizeInProgressRound(architectNoOptions);
    check('Arquitecto sin opciones degrada a revelado con la palabra provisional',
        !!architectDegraded && architectDegraded.phase === 'revealing' &&
        architectDegraded.currentPlayerIndex === 0 &&
        !architectDegraded.isArchitectRound &&
        architectDegraded.gameData.every(p => !p.isArchitect));
    const architectOk = clone(architectNoOptions);
    architectOk.currentPlayerIndex = 0;
    architectOk.pendingRound.architectOptions = [
        { categoryName: r.pendingRound.categoryId, wordPair: r.pendingRound.wordPair },
        { categoryName: r.pendingRound.categoryId, wordPair: r.pendingRound.wordPair },
    ];
    const architectRestored = persistence.sanitizeInProgressRound(architectOk);
    check('Arquitecto con opciones restaura su fase y su índice',
        !!architectRestored && architectRestored.phase === 'architect' &&
        architectRestored.currentPlayerIndex === 1 &&
        architectRestored.isArchitectRound === true);
    const roleMismatch = clone(snapshot);
    roleMismatch.gameData[0].role = roleMismatch.gameData[0].isImp ? 'Civil' : 'Impostor';
    const roleRestored = persistence.sanitizeInProgressRound(roleMismatch);
    check('role se deriva de isImp al restaurar',
        !!roleRestored && roleRestored.gameData.every(p =>
            p.role === (p.isImp ? 'Impostor' : 'Civil')));
    // Revisión 2026-12-19: Nexus guarda nombres y Fiesta claves
    // estables; filtrarlos como IDs los borraba al restaurar.
    const nexusSnapshot = clone(snapshot);
    const imps = nexusSnapshot.gameData.filter(p => p.isImp);
    if (imps.length >= 2) {
        imps[0].nexusPartners = [imps[1].name, 'Fantasma', imps[0].name];
        imps[1].nexusPartners = [imps[0].name];
    }
    nexusSnapshot.pendingRound.partyRoleIds = {
        bartender: [nexusSnapshot.gameData[0].name.toLowerCase()],
        vip: ['fantasma'],
    };
    nexusSnapshot.gameData[0].memoryWords =
        Array.from({ length: 15 }, (_, i) => `Palabra ${i}`);
    nexusSnapshot.gameData[0].memoryCorrectIndex = 14;
    const nexusRestored = persistence.sanitizeInProgressRound(nexusSnapshot);
    check('restauración conserva Nexus (nombres), Fiesta (claves) y Memoria de 15',
        !!nexusRestored &&
        (imps.length < 2 || (
            nexusRestored.gameData.find(p => p.id === imps[0].id)
                .nexusPartners.join() === imps[1].name &&
            nexusRestored.gameData.find(p => p.id === imps[1].id)
                .nexusPartners.join() === imps[0].name)) &&
        nexusRestored.pendingRound.partyRoleIds.bartender.length === 1 &&
        nexusRestored.pendingRound.partyRoleIds.vip.length === 0 &&
        nexusRestored.gameData[0].memoryWords.length === 15 &&
        nexusRestored.gameData[0].memoryCorrectIndex === 14);
    const otherTable = clone(snapshot);
    otherTable.players = [...players].reverse();
    const tableRestored = persistence.sanitizeInProgressRound(otherTable);
    check('players de otra mesa se derivan de gameData en orden de paso',
        !!tableRestored && tableRestored.players.every((p, i) =>
            p.id === tableRestored.gameData[i].id));
    const noImpostor = clone(snapshot);
    noImpostor.gameData.forEach(p => { p.isImp = false; });
    check('ronda normal sin impostor no se resucita',
        persistence.sanitizeInProgressRound(noImpostor) === null);
    const fakeTroll = clone(snapshot);
    fakeTroll.isTrollEvent = true;
    fakeTroll.trollScenario = 'espejo_total';
    check('espejo_total sin todos impostores no se resucita',
        persistence.sanitizeInProgressRound(fakeTroll) === null);
    const realTroll = clone(snapshot);
    realTroll.isTrollEvent = true;
    realTroll.trollScenario = 'falsa_alarma';
    realTroll.gameData.forEach(p => { p.isImp = false; });
    const trollRestored = persistence.sanitizeInProgressRound(realTroll);
    check('falsa_alarma sin impostores sí se restaura como troll',
        !!trollRestored && trollRestored.isTrollEvent === true &&
        trollRestored.pendingRound.trollScenario === 'falsa_alarma');
    const badStarter = clone(snapshot);
    badStarter.startingPlayer = 'Fantasma';
    badStarter.pendingRound.designatedStarterId = 'fantasma';
    badStarter.pendingRound.designatedStarterName = 'Fantasma';
    const starterRestored = persistence.sanitizeInProgressRound(badStarter);
    check('quien empieza fantasma se normaliza a alguien de la mesa',
        !!starterRestored &&
        starterRestored.gameData.some(p => p.name === starterRestored.startingPlayer) &&
        starterRestored.pendingRound.designatedStarterName === starterRestored.startingPlayer);

    const profiles = persistence.migrateProfiles(
        [], ['José', 'Ana'], ['jose', 'ana', 'berto'], players
    );
    const again = persistence.migrateProfiles(profiles, ['José'], ['jose'], players);
    const jose = profiles.find(p => p.statsKey === 'jose');
    check('perfiles estables por ID vinculados a stats, migración idempotente',
        !!jose && jose.saved === true &&
        again.find(p => p.statsKey === 'jose').profileId === jose.profileId &&
        profiles.every(p => typeof p.profileId === 'string' && p.profileId.length > 0));
}

console.log(failures === 0 ? '\nIntegridad OK.' : `\n${failures} invariante(s) FALLO.`);
process.exit(failures === 0 ? 0 : 1);
