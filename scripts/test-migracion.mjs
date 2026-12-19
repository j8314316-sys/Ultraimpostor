#!/usr/bin/env node
/**
 * Migración de instalaciones viejas (extra 7, mañana 2026-12-14).
 *
 * Simula el arranque completo de useGameState sobre una instalación
 * anterior: almacenes legados sin sobre (pre-Fase 2, categorías por
 * nombre visible), propias/presets/conjuntos de Fase 3, progresión
 * con contadores antiguos, historial del catálogo de 3.045 pares
 * (pares retirados y civ renombradas en usedWords) y el catálogo
 * diferido aún sin cargar. Después reproduce los guardados de
 * montaje (los efectos de persistencia escriben al arrancar: lo que
 * el saneado pode ahí se pierde en disco), carga el chunk del
 * catálogo y reabre (segundo arranque) comprobando que nada se ha
 * perdido ni podado por el camino.
 */
import { readFileSync } from 'node:fs';
import { importTs } from './ts-loader.mjs';

const categories = await importTs('categories.ts');
const persistence = await importTs('utils/persistence.ts');
const userCats = await importTs('utils/userCategories.ts');
const onboarding = await importTs('utils/onboarding.ts');
const progStorage = await importTs('utils/progression/storage.ts');
const identity = await importTs('utils/identity.ts');

let failures = 0;
let checks = 0;
const check = (name, cond) => {
    checks++;
    console.log(`  ${cond ? 'OK  ' : 'FALLO'} ${name}`);
    if (!cond) failures++;
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

console.log('== MIGRACIÓN DE INSTALACIONES VIEJAS ==');

const defaults = {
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

const mkStorage = (init) => {
    const map = new Map(Object.entries(init));
    return {
        getItem: k => map.get(k) ?? null,
        setItem: (k, v) => map.set(k, v),
        removeItem: k => map.delete(k),
        key: i => [...map.keys()][i] ?? null,
        get length() { return map.size; },
        _map: map,
    };
};
const envelope = data => JSON.stringify({ schemaVersion: 2, savedAt: 1000, data });

// --- Instalación vieja completa -------------------------------------
// Legado sin sobre: ajustes/historial/sesión/banco/presets/conjuntos/
// progresión de antes de Fase 2, con categorías por nombre visible.
// Con sobre v2: propias y onboarding (Fase 3) y ronda en curso.
const storage = mkStorage({
    impostor_user_categories_v1: envelope([{
        id: 'custom:familia', name: 'Familia', createdAt: 10, updatedAt: 20,
        pairs: [
            { civ: 'Abuela', imp: 'Tía', hints: ['Casa'] },
            { civ: 'Primo', imp: 'Sobrino', hint: 'Familia' },
        ],
    }]),
    impostor_settings_persist_v1: JSON.stringify({
        hintMode: true, trollMode: true, performanceMode: true,
        passPhoneMode: false, revealMethod: 'swipe',
        selectedCategories: ['Animales', 'Comidas y Bebidas', 'custom:familia'],
        favoriteCategories: ['Personas famosas y marcas', 'custom:familia'],
        rotationMode: true, explorerMode: true,
        memoryModeConfig: { enabled: true, difficulty: 'hard', displayTime: 8, wordCount: 6, highlightIntensity: 0.8 },
        experiencePresetId: 'paranoia',
        experiencePresetBackup: {
            impostorCount: 2, selectedCategories: ['Animales', 'custom:familia'],
            favoriteCategories: ['custom:familia'],
        },
    }),
    impostor_game_history_v2: JSON.stringify({
        roundCounter: 640,
        lastWords: ['Cuchara', 'Pc', 'Spiderman', 'Perro'],
        lastCategories: ['Animales', 'custom:familia'],
        globalWordUsage: {
            'objetos-cotidianos|Cuchara': 3, 'ciencia-y-tecnologia|Pc': 2,
            'ciencia-y-tecnologia|PC': 1, 'superheroes|Spiderman': 4, Perro: 5,
        },
        categoryExhaustion: {
            'Objetos Cotidianos': { usedWords: ['Cuchara', 'Silla'], totalWords: 95, lastReset: 10, cycleCount: 2 },
            'ciencia-y-tecnologia': { usedWords: ['Pc'], totalWords: 100, lastReset: 10, cycleCount: 0 },
            superheroes: { usedWords: ['Spiderman', 'Ironman', 'Batmovil'], totalWords: 124, lastReset: 10, cycleCount: 1 },
            'custom:familia': { usedWords: ['Abuela'], totalWords: 2, lastReset: 10, cycleCount: 0 },
        },
        categoryUsageStats: {
            Animales: { totalTimesSelected: 9, lastSelectedRound: 600, averageWordsPerSelection: 1, exhaustionRate: 0.5 },
        },
        playerStats: {
            'José': {
                uid: 'josé',
                metrics: { totalSessions: 50, impostorRatio: 0.2, civilStreak: 3, totalImpostorWins: 7, quarantineRounds: 1 },
                categoryDNA: { Animales: { timesAsImpostor: 4, lastTimeAsImpostor: 99, affinityScore: 2 } },
                sequenceAnalytics: { lastImpostorPartners: ['ana'], roleSequence: [true, false], averageWaitTime: 12 },
            },
        },
        lastTrollRound: 630, lastArchitectRound: 620,
        lastStartingPlayers: ['jose'], pastImpostorIds: ['jose'], lastBartenders: ['ana'],
        paranoiaLevel: 40, coolingDownRounds: 0, lastBreakProtocol: null,
        matchLogs: [{
            id: 'log1', timestamp: 1000, round: 640, category: 'Animales',
            winner: 'civilians', word: 'Cuchara', impostors: ['José'],
            civilians: ['Ana'], isTroll: false, trollScenario: null,
            paranoiaLevel: 10, breakProtocol: null, architect: null,
            protocols: ['hints'], entropyLevel: 5,
        }],
        rotationIndex: 3,
        temporaryBlacklist: { Animales: 2, 'custom:familia': 1 },
        explorerDeck: ['Animales', 'custom:familia'],
        usedTrollHints: Array.from({ length: 620 }, (_, i) => 'hint' + i),
        confirmedRoundIds: Array.from({ length: 260 }, (_, i) => 'r' + i),
        nightRounds: [{
            id: 'n1', timestamp: Date.now() - 1000, round: 640,
            categoryId: 'Animales', categoryName: 'Animales', protocols: [],
            word: 'Perro', impostors: ['José'], playersCount: 4, isTroll: false,
        }],
        nightRoundsTotal: 640,
    }),
    impostor_session_state_v1: JSON.stringify({
        players: [
            { id: 'p1', name: 'José', avatarIdx: 1 },
            { id: 'p2', name: 'Ana', avatarIdx: 2 },
            { id: 'p3', name: 'Marta', avatarIdx: 3 },
        ],
        impostorCount: 1,
    }),
    impostor_saved_players: JSON.stringify(['José', 'Ana', 'Luis']),
    impostor_settings_presets: JSON.stringify([{
        id: 'preset1', name: 'Noche', createdAt: 5,
        settings: {
            hintMode: true, performanceMode: true,
            selectedCategories: ['Animales', 'custom:familia'],
            favoriteCategories: ['Animales'],
        },
    }]),
    impostor_category_presets: JSON.stringify([{
        id: 'conjunto1', name: 'Casa', emoji: '🏠', createdAt: 5,
        categories: ['Animales', 'custom:familia'],
    }]),
    impostor_progression_v1: JSON.stringify({
        'José': {
            uid: 'josé', xp: 5000, totalXpAllTime: 6000, level: 99,
            era: 'prestidigitacion', prestigeCount: 1,
            medals: { a01: 'gold', e13: 'silver' },
            trophies: ['t01'], collectibles: ['col_01', 'col_50'],
            firstSeenAt: 1, lastSeenAt: 2,
            xpLog: [{ round: 640, amount: 120, reason: 'ronda', timestamp: 3 }],
            counters: {
                sessionsPlayed: 40, konamiActivated: true,
                categoryRoundCounts: { Animales: 5, 'custom:familia': 3 },
                distinctCategoriesPlayed: ['Animales', 'custom:familia'],
                distinctCategoriesInSession: ['Comidas y Bebidas'],
                completedCollectionIds: ['s01'],
                soloImpostorWithNPlayers: Array.from({ length: 260 }, (_, i) => (i % 18) + 3),
            },
            appliedRoundIds: Array.from({ length: 260 }, (_, i) => 'r' + i),
        },
    }),
    impostor_onboarding_v1: envelope({
        version: 1, introSeen: true, seenProtocols: ['nexus', 'renuncia'],
    }),
    // Ronda en curso con un par retirado del catálogo nuevo: debe
    // restaurarse tal cual (el secreto de la ronda no se toca).
    impostor_in_progress_round_v1: envelope({
        phase: 'revealing', currentPlayerIndex: 1, impostorCount: 1,
        players: [
            { id: 'p1', name: 'José' }, { id: 'p2', name: 'Ana' }, { id: 'p3', name: 'Marta' },
        ],
        gameData: [
            { id: 'p1', name: 'José', role: 'Civil', word: 'Cuchara', realWord: 'Cuchara', isImp: false, category: 'objetos-cotidianos' },
            { id: 'p2', name: 'Ana', role: 'Civil', word: 'Cuchara', realWord: 'Cuchara', isImp: false, category: 'objetos-cotidianos' },
            { id: 'p3', name: 'Marta', role: 'Impostor', word: 'PISTA: Cubierto', realWord: 'Cuchara', isImp: true, category: 'objetos-cotidianos' },
        ],
        pendingRound: {
            id: 'r-en-curso', roundNumber: 641, categoryId: 'objetos-cotidianos',
            wordPair: { civ: 'Cuchara', imp: 'Tenedor', hints: ['Cubierto'] },
            initialCategoryId: 'objetos-cotidianos',
            initialWordPair: { civ: 'Cuchara', imp: 'Tenedor', hints: ['Cubierto'] },
            architectOfferedWords: ['Pc', 'Silla'],
        },
    }),
});

// --- Arranque 1: orden de useGameState, catálogo aún sin cargar ----
check('antes de cargar: catálogo diferido fuera del arranque',
    !categories.isCategoryCatalogLoaded());

const boot = (store) => {
    const userCategories = userCats.sanitizeUserCategories(
        persistence.loadVersioned('impostor_user_categories_v1', store).data,
        Object.values(categories.CANONICAL_CATEGORY_NAMES));
    categories.registerUserCategories(userCategories);
    const history = persistence.sanitizeHistory(
        persistence.loadVersioned('impostor_game_history_v2', store).data);
    const settings = persistence.sanitizeSettings(
        persistence.loadVersioned('impostor_settings_persist_v1', store).data, defaults);
    const sessionRaw = persistence.loadVersioned('impostor_session_state_v1', store).data;
    const session = {
        players: identity.sanitizePlayerList(sessionRaw?.players),
        impostorCount: sessionRaw?.impostorCount,
    };
    const onboardingState = onboarding.sanitizeOnboarding(
        persistence.loadVersioned('impostor_onboarding_v1', store).data);
    const profiles = persistence.migrateProfiles(
        persistence.sanitizeProfiles(
            persistence.loadVersioned('impostor_player_profiles_v1', store).data),
        persistence.loadVersioned('impostor_saved_players', store).data ?? [],
        Object.keys(history.playerStats),
        session.players);
    const presets = persistence.sanitizeSettingsPresets(
        persistence.loadVersioned('impostor_settings_presets', store).data, defaults);
    const conjuntos = persistence.sanitizeCategoryPresets(
        persistence.loadVersioned('impostor_category_presets', store).data);
    const progressions = persistence.sanitizeProgressions(
        persistence.loadVersioned('impostor_progression_v1', store).data,
        progStorage.createNewProgression);
    const restored = persistence.sanitizeInProgressRound(
        persistence.loadVersioned('impostor_in_progress_round_v1', store).data);
    return { userCategories, history, settings, session, onboardingState, profiles, presets, conjuntos, progressions, restored };
};

// Guardados de montaje: los efectos de persistencia escriben cada
// almacén al arrancar, así que esto es lo que quedaría en disco.
const mountSave = (store, state, protectCustomReferences = false) => {
    // Como useGameState: con carga no fiable, el guardado de montaje
    // de las propias (lista inicial vacía) no se escribe.
    if (!(protectCustomReferences && state.userCategories.length === 0)) {
        persistence.saveVersioned('impostor_user_categories_v1', state.userCategories, { storage: store });
    }
    persistence.saveVersioned('impostor_onboarding_v1', state.onboardingState, { storage: store });
    persistence.saveVersioned('impostor_player_profiles_v1', state.profiles, { storage: store });
    persistence.saveVersioned('impostor_saved_players',
        state.profiles.filter(p => p.saved).map(p => p.name), { storage: store });
    persistence.saveVersioned('impostor_settings_presets', state.presets,
        { storage: store, protectCustomReferences });
    persistence.saveVersioned('impostor_category_presets', state.conjuntos,
        { storage: store, protectCustomReferences });
    persistence.saveVersioned('impostor_game_history_v2', state.history,
        { storage: store, prune: persistence.pruneHistoryForQuota, protectCustomReferences });
    persistence.saveVersioned('impostor_settings_persist_v1', state.settings,
        { storage: store, protectCustomReferences });
    persistence.saveVersioned('impostor_session_state_v1', state.session, { storage: store });
    persistence.saveVersioned('impostor_progression_v1', state.progressions, { storage: store });
};

const first = boot(storage);

check('propias: ID, pares y pista suelta migrada a hints',
    first.userCategories.length === 1 &&
    first.userCategories[0].id === 'custom:familia' &&
    first.userCategories[0].pairs.length === 2 &&
    eq(first.userCategories[0].pairs[1].hints, ['Familia']));
check('ajustes legados: nombres visibles → IDs, propia conservada',
    eq(first.settings.selectedCategories, ['animales', 'comidas-y-bebidas', 'custom:familia']) &&
    eq(first.settings.favoriteCategories, ['personas-famosas-y-marcas', 'custom:familia']));
check('ajustes legados: performanceMode → preferencia on, resto intacto',
    first.settings.performancePreference === 'on' &&
    first.settings.performanceMode === true &&
    first.settings.hintMode && first.settings.trollMode &&
    first.settings.passPhoneMode === false &&
    first.settings.revealMethod === 'swipe' &&
    first.settings.memoryModeConfig.difficulty === 'hard');
check('ajustes legados: Rotación manda sobre Explorador, snapshot con propia',
    first.settings.rotationMode === true && first.settings.explorerMode === false &&
    eq(first.settings.experiencePresetBackup.selectedCategories, ['animales', 'custom:familia']) &&
    eq(first.settings.experiencePresetBackup.favoriteCategories, ['custom:familia']));
check('historial pre-carga: exhaustión intacta (retiradas y renombradas)',
    eq(first.history.categoryExhaustion['objetos-cotidianos'].usedWords, ['Cuchara', 'Silla']) &&
    eq(first.history.categoryExhaustion['ciencia-y-tecnologia'].usedWords, ['PC']) &&
    eq(first.history.categoryExhaustion.superheroes.usedWords, ['Spider-Man', 'Iron Man', 'Batmóvil']) &&
    eq(first.history.categoryExhaustion['custom:familia'].usedWords, ['Abuela']));
check('historial: referencias por nombre → ID en todo el almacén',
    eq(first.history.lastCategories, ['animales', 'custom:familia']) &&
    first.history.temporaryBlacklist.animales === 2 &&
    first.history.temporaryBlacklist['custom:familia'] === 1 &&
    eq(first.history.explorerDeck, ['animales', 'custom:familia']) &&
    first.history.categoryUsageStats.animales.totalTimesSelected === 9 &&
    first.history.playerStats.jose.categoryDNA.animales.timesAsImpostor === 4 &&
    first.history.matchLogs[0].categoryId === 'animales' &&
    first.history.nightRounds[0].categoryId === 'animales');
check('historial: contadores y registros conservados',
    first.history.roundCounter === 640 &&
    first.history.nightRoundsTotal === 640 &&
    first.history.playerStats.jose.metrics.totalSessions === 50 &&
    first.history.matchLogs.length === 1 &&
    first.history.matchLogs[0].word === 'Cuchara');
check('historial: civ renombradas migran en lastWords y uso global (sumando)',
    eq(first.history.lastWords, ['Cuchara', 'PC', 'Spider-Man', 'Perro']) &&
    first.history.globalWordUsage['ciencia-y-tecnologia|PC'] === 3 &&
    first.history.globalWordUsage['superheroes|Spider-Man'] === 4 &&
    first.history.globalWordUsage.Perro === 5);
check('topes append: se conserva lo reciente, no lo antiguo',
    first.history.confirmedRoundIds.length === 200 &&
    first.history.confirmedRoundIds[0] === 'r60' &&
    first.history.confirmedRoundIds.at(-1) === 'r259' &&
    first.history.usedTrollHints.length === 500 &&
    first.history.usedTrollHints.at(-1) === 'hint619');
check('sesión: orden de mesa = orden del menú principal, intacto',
    eq(first.session.players.map(p => p.name), ['José', 'Ana', 'Marta']) &&
    first.session.impostorCount === 1);
check('perfiles: banco viejo + estadísticas + sesión sin perder a nadie',
    eq(first.profiles.map(p => p.name), ['José', 'Ana', 'Luis', 'Marta']) &&
    eq(first.profiles.filter(p => p.saved).map(p => p.name), ['José', 'Ana', 'Luis']) &&
    first.profiles[0].statsKey === 'jose');
check('presets y conjuntos legados: nombres → IDs con propia',
    eq(first.presets[0].settings.selectedCategories, ['animales', 'custom:familia']) &&
    eq(first.presets[0].settings.favoriteCategories, ['animales']) &&
    eq(first.conjuntos[0].categories, ['animales', 'custom:familia']));
const prog = first.progressions.jose;
check('progresión legada: XP/era/prestigio/logros conservados',
    prog.xp === 5000 && prog.totalXpAllTime === 6000 &&
    prog.era === 'prestidigitacion' && prog.prestigeCount === 1 &&
    prog.medals.a01 === 'gold' && prog.medals.e13 === 'silver' &&
    eq(prog.trophies, ['t01']) && eq(prog.collectibles, ['col_01', 'col_50']) &&
    prog.xpLog.length === 1);
check('progresión legada: contadores por nombre → ID y propia conservada',
    prog.counters.sessionsPlayed === 40 &&
    prog.counters.categoryRoundCounts.animales === 5 &&
    prog.counters.categoryRoundCounts['custom:familia'] === 3 &&
    eq(prog.counters.distinctCategoriesPlayed, ['animales', 'custom:familia']) &&
    eq(prog.counters.distinctCategoriesInSession, ['comidas-y-bebidas']) &&
    eq(prog.counters.completedCollectionIds, ['s01']) &&
    prog.counters.soloImpostorWithNPlayers.length === 200 &&
    prog.appliedRoundIds.at(-1) === 'r259');
check('onboarding y ronda en curso con par retirado: intactos',
    first.onboardingState.introSeen === true &&
    eq(first.onboardingState.seenProtocols, ['nexus', 'renuncia']) &&
    !!first.restored &&
    first.restored.pendingRound.wordPair.civ === 'Cuchara' &&
    eq(first.restored.pendingRound.architectOfferedWords, ['PC', 'Silla']) &&
    first.restored.currentPlayerIndex === 1);

mountSave(storage, first);
const diskSettings = JSON.parse(storage.getItem('impostor_settings_persist_v1'));
check('guardado de montaje: sobre v2 y selección/favoritas en disco',
    diskSettings.schemaVersion === 2 &&
    eq(diskSettings.data.selectedCategories, ['animales', 'comidas-y-bebidas', 'custom:familia']) &&
    eq(diskSettings.data.favoriteCategories, ['personas-famosas-y-marcas', 'custom:familia']));

// --- Chunk diferido + reapertura ------------------------------------
check('carga del catálogo diferido: 2.991 pares',
    await categories.loadCategoryCatalog() === true &&
    Object.values(categories.CANONICAL_CATEGORIES_DATA)
        .reduce((sum, pairs) => sum + pairs.length, 0) === 2991);

const second = boot(storage);
check('reapertura: selección, favoritas, presets y conjuntos intactos',
    eq(second.settings.selectedCategories, first.settings.selectedCategories) &&
    eq(second.settings.favoriteCategories, first.settings.favoriteCategories) &&
    eq(second.presets[0].settings.selectedCategories, ['animales', 'custom:familia']) &&
    eq(second.conjuntos[0].categories, ['animales', 'custom:familia']) &&
    second.userCategories.length === 1 &&
    second.userCategories[0].pairs.length === 2);
check('reapertura tras cargar: retiradas podadas, renombradas siguen quemadas',
    eq(second.history.categoryExhaustion['objetos-cotidianos'].usedWords, ['Silla']) &&
    eq(second.history.categoryExhaustion['ciencia-y-tecnologia'].usedWords, ['PC']) &&
    eq(second.history.categoryExhaustion.superheroes.usedWords, ['Spider-Man', 'Iron Man', 'Batmóvil']) &&
    eq(second.history.categoryExhaustion['custom:familia'].usedWords, ['Abuela']) &&
    second.history.categoryExhaustion['objetos-cotidianos'].cycleCount === 2);
check('reapertura: historial, progresión, perfiles y sesión sin pérdidas',
    second.history.roundCounter === 640 &&
    second.history.playerStats.jose.metrics.totalSessions === 50 &&
    second.progressions.jose.xp === 5000 &&
    second.progressions.jose.medals.a01 === 'gold' &&
    eq(second.profiles.map(p => p.name), ['José', 'Ana', 'Luis', 'Marta']) &&
    eq(second.session.players.map(p => p.name), ['José', 'Ana', 'Marta']));
mountSave(storage, second);
const third = boot(storage);
check('tercer arranque idempotente: mismos datos que el segundo',
    eq(third.settings, second.settings) &&
    eq(third.history.categoryExhaustion, second.history.categoryExhaustion) &&
    third.progressions.jose.xp === 5000 &&
    eq(third.profiles.map(p => p.name), ['José', 'Ana', 'Luis', 'Marta']));

// --- Versión futura y corrupción ------------------------------------
for (const [label, raw] of [
    ['v3 con data', JSON.stringify({ schemaVersion: 3, savedAt: 1, data: { x: 1 } })],
    ['v3 sin data (sobre nuevo)', JSON.stringify({ schemaVersion: 3, savedAt: 1, settings: { hintMode: true } })],
    ['v2.5 decimal', JSON.stringify({ schemaVersion: 2.5, data: { x: 1 } })],
    ['v3 reordenado', JSON.stringify({ data: { x: 1 }, schemaVersion: 3 })],
    ['v3 como texto', JSON.stringify({ schemaVersion: '3', data: { x: 1 } })],
]) {
    const store = mkStorage({ k: raw });
    const loaded = persistence.loadVersioned('k', store);
    const saved = persistence.saveVersioned('k', { nuevo: true }, { storage: store });
    check(`futuro ${label}: no se interpreta ni se sobrescribe`,
        loaded.futureVersion === true && loaded.data === null &&
        saved.ok === false && saved.blockedFutureVersion === true &&
        store.getItem('k') === raw);
}
{
    const store = mkStorage({
        impostor_progression_v1: '{roto',
        impostor_settings_persist_v1: JSON.stringify({ hintMode: true }),
    });
    const loaded = persistence.loadVersioned('impostor_progression_v1', store);
    check('corrupto en un almacén: respaldo y el resto intacto',
        loaded.recoveredFromCorrupt === true &&
        [...store._map.keys()].some(k => k.startsWith('impostor_progression_v1.corrupt-')) &&
        JSON.parse(store.getItem('impostor_settings_persist_v1')).hintMode === true);
}

// --- Propias corruptas/futuras: la poda no se hace permanente ------
// Extra 8: si solo el almacén de propias viene corrupto o de una
// versión futura, las referencias custom: de ajustes/presets/
// conjuntos/historial se podan al sanear en memoria; los guardados
// de montaje NO deben escribir esa poda en disco.
{
    const unreliable = persistence.userCategoriesLoadIsUnreliable;
    check('bandera propias: futuro/corrupto/forma rara = no fiable; lista/vacío = fiable',
        unreliable({ data: null, recoveredFromCorrupt: false, fromVersion: 3, futureVersion: true }) &&
        unreliable({ data: null, recoveredFromCorrupt: true, fromVersion: 1 }) &&
        unreliable({ data: { no: 'lista' }, recoveredFromCorrupt: false, fromVersion: 2 }) &&
        !unreliable({ data: [], recoveredFromCorrupt: false, fromVersion: 2 }) &&
        !unreliable({ data: null, recoveredFromCorrupt: false, fromVersion: 2 }));

    const dependent = {
        impostor_settings_persist_v1: envelope({
            selectedCategories: ['animales', 'custom:familia'],
            favoriteCategories: ['custom:familia'],
        }),
        impostor_settings_presets: envelope([{
            id: 'p1', name: 'Noche', createdAt: 5,
            settings: { selectedCategories: ['custom:familia'] },
        }]),
        impostor_category_presets: envelope([{
            id: 'c1', name: 'Casa', emoji: '🏠', createdAt: 5,
            categories: ['animales', 'custom:familia'],
        }]),
        impostor_game_history_v2: envelope({
            roundCounter: 10,
            lastCategories: ['custom:familia'],
            temporaryBlacklist: { 'custom:familia': 2 },
            explorerDeck: ['custom:familia'],
            categoryExhaustion: {
                'custom:familia': { usedWords: ['Abuela'], totalWords: 2, lastReset: 1, cycleCount: 0 },
            },
        }),
        impostor_progression_v1: envelope({
            jose: {
                uid: 'jose', xp: 100,
                counters: {
                    categoryRoundCounts: { 'custom:familia': 3 },
                    distinctCategoriesPlayed: ['custom:familia'],
                },
            },
        }),
    };

    for (const [label, rawCustom] of [
        ['futuro', JSON.stringify({ schemaVersion: 3, savedAt: 1, data: [{ id: 'custom:familia' }] })],
        ['corrupto', '{roto'],
    ]) {
        const store = mkStorage({
            impostor_user_categories_v1: rawCustom,
            ...dependent,
        });
        const before = Object.fromEntries(
            Object.keys(dependent).map(k => [k, store.getItem(k)]));
        const load = persistence.loadVersioned('impostor_user_categories_v1', store);
        const protect = unreliable(load);
        // Sin propias registradas, el saneado poda en memoria…
        categories.registerUserCategories([]);
        const state = {
            userCategories: [],
            onboardingState: onboarding.sanitizeOnboarding(null),
            profiles: [],
            presets: persistence.sanitizeSettingsPresets(
                persistence.loadVersioned('impostor_settings_presets', store).data, defaults),
            conjuntos: persistence.sanitizeCategoryPresets(
                persistence.loadVersioned('impostor_category_presets', store).data),
            history: persistence.sanitizeHistory(
                persistence.loadVersioned('impostor_game_history_v2', store).data),
            settings: persistence.sanitizeSettings(
                persistence.loadVersioned('impostor_settings_persist_v1', store).data, defaults),
            session: { players: [], impostorCount: 1 },
            progressions: persistence.sanitizeProgressions(
                persistence.loadVersioned('impostor_progression_v1', store).data,
                progStorage.createNewProgression),
        };
        const prunedInMemory =
            eq(state.settings.selectedCategories, ['animales']) &&
            eq(state.conjuntos[0].categories, ['animales']) &&
            !('custom:familia' in state.history.categoryExhaustion);
        mountSave(store, state, protect);
        const diskIntact = ['impostor_settings_persist_v1', 'impostor_settings_presets',
            'impostor_category_presets', 'impostor_game_history_v2']
            .every(k => store.getItem(k) === before[k]);
        check(`propias ${label}: poda solo en memoria, disco dependiente intacto`,
            protect && prunedInMemory && diskIntact);
        check(`propias ${label}: progresión sí guarda y conserva custom:`,
            state.progressions.jose.counters.categoryRoundCounts['custom:familia'] === 3 &&
            store.getItem('impostor_progression_v1').includes('custom:familia'));
        if (label === 'futuro') {
            check('propias futuro: su almacén tampoco se toca',
                store.getItem('impostor_user_categories_v1') === rawCustom);
        } else {
            check('propias corrupto: respaldo creado',
                [...store._map.keys()].some(k =>
                    k.startsWith('impostor_user_categories_v1.corrupt-')));
            check('propias corrupto: el montaje no escribe la lista vacía encima',
                store.getItem('impostor_user_categories_v1') === null);
        }
    }
    // El guardado protegido se rechaza explícitamente, no en silencio.
    const blocked = persistence.saveVersioned('k', { x: 1 },
        { storage: mkStorage({}), protectCustomReferences: true });
    check('guardado protegido: rechazado con blockedCustomReferences',
        blocked.ok === false && blocked.blockedCustomReferences === true);
}

// --- Cableado extra 8 (guardas estáticas) ----------------------------
{
    const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
    const useGame = read('hooks/useGameState.ts');
    const app = read('App.tsx');
    const tabs = read('components/GameModeWithTabs.tsx');
    const useProg = read('hooks/useProgression.ts');
    check('cableado: bandera de propias bloquea los 4 guardados dependientes',
        (useGame.match(/protectCustomReferences: userCategoriesUnreliable/g) || []).length === 4 &&
        useGame.includes('userCategoriesLoadIsUnreliable(result)') &&
        app.includes('userCategoriesUnreliable'));
    check('cableado: tema/pestaña desconocidos no se pisan al montar',
        app.includes("!Object.prototype.hasOwnProperty.call(THEMES, stored)") &&
        tabs.includes("!Object.keys(TABS).includes(stored)"));
    check('cableado: progresión precarga en fases previas y reintenta el chunk',
        app.includes("gameState.phase === 'architect'") &&
        useProg.includes('attempt >= 3'));
}

// --- Descarte al sanear propias: se detecta para respaldar y avisar ---
{
    const valid = [{ id: 'custom:familia', name: 'Familia', pairs: [{ civ: 'Abuela', imp: 'Tía', hints: ['Familia'] }] }];
    const kept = userCats.sanitizeUserCategories(valid, ['Animales']);
    check('propias válidas: el saneado no descarta nada',
        eq(userCats.countDroppedUserCategoryData(valid, kept), { categories: 0, pairs: 0 }));
    const colliding = [...valid, { id: 'custom:animales', name: 'Animales', pairs: [{ civ: 'Gato', imp: 'Perro', hints: ['Mascota'] }] }];
    const afterCollision = userCats.sanitizeUserCategories(colliding, ['Animales']);
    check('propia que ahora colisiona con el catálogo: descarte detectado',
        afterCollision.length === 1 &&
        userCats.countDroppedUserCategoryData(colliding, afterCollision).categories === 1);
    const badPair = [{ id: 'custom:x', name: 'Xis', pairs: [
        { civ: 'Gato', imp: 'Perro', hints: ['Mascota'] }, { civ: 'Luna', imp: 'Sol', hints: ['Luna'] }] }];
    const afterBadPair = userCats.sanitizeUserCategories(badPair, []);
    check('par que ya no valida: descarte de pares detectado',
        userCats.countDroppedUserCategoryData(badPair, afterBadPair).pairs >= 1);
    check('crudo no-lista: sin descarte que respaldar (lo cubre carga no fiable)',
        eq(userCats.countDroppedUserCategoryData({ no: 'lista' }, []), { categories: 0, pairs: 0 }));
    const useGame = readFileSync(new URL('../hooks/useGameState.ts', import.meta.url), 'utf8');
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    check('cableado: descarte al cargar respalda el crudo y avisa una vez',
        useGame.includes('backupCorruptValue(localStorage, USER_CATEGORIES_STORAGE_KEY, droppedRaw)') &&
        useGame.includes('droppedBackupFailed') &&
        useGame.includes('userCategoriesDroppedOnLoad') &&
        app.includes('USER_CATEGORIES_DROPPED_WARNING'));
}

// --- Corruptos sin respaldo: no se pisan y se avisa una vez --------
// Si el respaldo del corrupto falla (cuota), el original se quedaba
// en su clave pero el guardado de montaje con defaults lo destruía
// en silencio; y con respaldo bueno nadie avisaba de que ese
// almacén había empezado de cero.
{
    const quotaStorage = (init) => {
        const store = mkStorage(init);
        const realSet = store.setItem;
        store.setItem = (k, v) => {
            if (k.includes('.corrupt-')) throw new Error('QuotaExceededError');
            realSet(k, v);
        };
        return store;
    };
    const store = quotaStorage({ impostor_game_history_v2: '{roto' });
    const loaded = persistence.loadVersioned('impostor_game_history_v2', store);
    check('corrupto sin respaldo: la carga lo marca',
        loaded.recoveredFromCorrupt === true && loaded.corruptBackupFailed === true &&
        store.getItem('impostor_game_history_v2') === '{roto');
    const blocked = persistence.saveVersioned('impostor_game_history_v2',
        { roundCounter: 0 }, { storage: store });
    check('corrupto sin respaldo: el guardado de montaje no pisa el original',
        blocked.ok === false && blocked.blockedCorrupt === true &&
        store.getItem('impostor_game_history_v2') === '{roto');
    // Borrado explícito del original: el bloqueo se levanta solo.
    store.removeItem('impostor_game_history_v2');
    const after = persistence.saveVersioned('impostor_game_history_v2',
        { roundCounter: 0 }, { storage: store });
    check('corrupto sin respaldo: retirado el original, se vuelve a guardar',
        after.ok === true &&
        JSON.parse(store.getItem('impostor_game_history_v2')).data.roundCounter === 0);

    // Con respaldo bueno y versión futura: entran en el aviso único.
    const backed = mkStorage({ impostor_settings_persist_v1: '{roto' });
    persistence.loadVersioned('impostor_settings_persist_v1', backed);
    const futureStore = mkStorage({
        impostor_session_state_v1: JSON.stringify({ schemaVersion: 3, data: {} }),
    });
    persistence.loadVersioned('impostor_session_state_v1', futureStore);
    const unbacked = quotaStorage({ impostor_progression_v1: '{roto' });
    persistence.loadVersioned('impostor_progression_v1', unbacked);
    const message = persistence.corruptLoadWarningMessage() || '';
    check('aviso de ilegibles: respaldado, sin respaldo y futuro nombrados',
        message.includes('los ajustes') && message.includes('respaldado') &&
        message.includes('la progresión') && message.includes('no se guardará en esta sesión') &&
        message.includes('la mesa') && message.includes('versión más nueva'));
    check('aviso de ilegibles: las propias respaldadas no se duplican',
        !message.includes('tus categorías propias'));

    // Forma imposible pero parseable: mismo trato que corrupto.
    const shapeStore = quotaStorage({ impostor_game_history_v2: envelope(42) });
    const shapeLoaded = persistence.loadVersioned(
        'impostor_game_history_v2', shapeStore, 'object');
    const shapeBlocked = persistence.saveVersioned('impostor_game_history_v2',
        { roundCounter: 0 }, { storage: shapeStore });
    check('forma imposible sin respaldo: bloquea y conserva el original',
        shapeLoaded.recoveredFromCorrupt === true &&
        shapeLoaded.corruptBackupFailed === true &&
        shapeBlocked.blockedCorrupt === true &&
        shapeStore.getItem('impostor_game_history_v2') === envelope(42));
    const legacyShape = mkStorage({ impostor_settings_presets: '{"no":"lista"}' });
    const legacyLoaded = persistence.loadVersioned(
        'impostor_settings_presets', legacyShape, 'array');
    check('forma imposible legada: se respalda como corrupto',
        legacyLoaded.recoveredFromCorrupt === true &&
        legacyLoaded.corruptBackupFailed === false &&
        [...legacyShape._map.keys()].some(k =>
            k.startsWith('impostor_settings_presets.corrupt-')));
    const validShape = mkStorage({
        impostor_game_history_v2: envelope({ roundCounter: 3 }),
        impostor_player_profiles_v1: envelope([]),
        impostor_onboarding_v1: envelope(null),
    });
    check('formas válidas (y data null): cargan sin marca de corrupto',
        persistence.loadVersioned('impostor_game_history_v2', validShape, 'object')
            .data.roundCounter === 3 &&
        eq(persistence.loadVersioned('impostor_player_profiles_v1', validShape, 'array').data, []) &&
        persistence.loadVersioned('impostor_onboarding_v1', validShape, 'object')
            .recoveredFromCorrupt === false);

    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    const useGameSrc = readFileSync(new URL('../hooks/useGameState.ts', import.meta.url), 'utf8');
    const progSrc = readFileSync(new URL('../utils/progression/storage.ts', import.meta.url), 'utf8');
    check('cableado: las 11 cargas de la app declaran su forma esperada',
        (useGameSrc.match(/loadVersioned<unknown>\([^)]*, undefined, '(object|array)'\)/g) || []).length === 10 &&
        progSrc.includes("loadVersioned<unknown>(STORAGE_KEY, undefined, 'object')"));
    check('cableado: App avisa una vez de los almacenes ilegibles al montar',
        app.includes('corruptLoadWarningMessage()') &&
        app.includes("scheduleToast('corrupt'") &&
        app.includes("key: 'corrupt' as ToastKey"));

    // Fuzz con semilla: cargar/guardar nunca lanza, nunca pisa un
    // corrupto sin respaldo ni un almacén de versión futura.
    let seed = 20261215;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const raws = ['{roto', '42', '"texto"', 'true', 'null', '[]', '{}', '[1,2]',
        '{"schemaVersion":2,"data":42}', '{"schemaVersion":2,"data":[]}',
        '{"schemaVersion":2,"data":{}}', '{"schemaVersion":3,"data":{}}',
        '{"schemaVersion":2}', '{"a":1}', '', '{"schemaVersion":"2","data":{"x":1}}'];
    const fuzzKeys = ['impostor_game_history_v2', 'impostor_settings_persist_v1',
        'impostor_player_profiles_v1', 'impostor_progression_v1'];
    let violations = 0;
    for (let i = 0; i < 1500; i++) {
        const key = fuzzKeys[Math.floor(rnd() * fuzzKeys.length)];
        const raw = raws[Math.floor(rnd() * raws.length)];
        const shape = rnd() < 0.5 ? 'object' : 'array';
        const store = rnd() < 0.5
            ? quotaStorage({ [key]: raw })
            : mkStorage({ [key]: raw });
        try {
            const loaded = persistence.loadVersioned(key, store, shape);
            const before = store.getItem(key);
            const saved = persistence.saveVersioned(key,
                shape === 'array' ? [] : { nuevo: 1 }, { storage: store });
            if (saved.blockedCorrupt && store.getItem(key) !== before) violations++;
            if (loaded.corruptBackupFailed && before === raw && saved.ok) violations++;
            if (loaded.futureVersion && store.getItem(key) !== raw) violations++;
        } catch { violations++; }
    }
    check('fuzz cargar/guardar (1.500 casos): sin excepciones ni pisadas',
        violations === 0);
}

if (failures > 0) {
    console.error(`\nMigración: ${failures} de ${checks} comprobaciones rotas.`);
    process.exit(1);
}
console.log(`Migración OK (${checks} comprobaciones).`);
