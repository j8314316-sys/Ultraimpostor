#!/usr/bin/env node
/**
 * Revisión de modos, lote C: datos, persistencia y progresión.
 * Memoria sin cuelgues, pesos de categoría, pistas que delatan,
 * alcanzabilidad de logros, curva XP, contadores en su escala,
 * persistencia robusta, categorías propias y resumen de la noche.
 * La app solo reparte/revela: ningún criterio depende de ganar.
 */
import { importTs } from './ts-loader.mjs';

const categories = await importTs('categories.ts');
// Catálogo diferido: estos tests ejercen pares canónicos.
await categories.loadCategoryCatalog();
const memory = await importTs('utils/memoryWordGenerator.ts');
const wordSelection = await importTs('utils/lexicon/wordSelection.ts');
const persistence = await importTs('utils/persistence.ts');
const engine = await importTs('utils/progression/engine.ts');
const progStorage = await importTs('utils/progression/storage.ts');
const xpCurves = await importTs('utils/progression/xpCurves.ts');
const xpCalculator = await importTs('utils/progression/xpCalculator.ts');
const medals = await importTs('utils/progression/medals.ts');
const trophies = await importTs('utils/progression/trophies.ts');
const collectibles = await importTs('utils/progression/collectibles.ts');
const userCategories = await importTs('utils/userCategories.ts');
const night = await importTs('utils/nightSummary.ts');
const categoryId = await importTs('utils/categoryId.ts');

let failures = 0;
const check = (name, cond, detail = '') => {
    console.log(`  ${cond ? 'OK  ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!cond) failures++;
};
const clone = (v) => JSON.parse(JSON.stringify(v));

console.log('\n== MEMORIA SIN CUELGUES ==');
{
    categories.registerUserCategories([{
        id: 'custom:mini', name: 'Mini',
        pairs: [{ civ: 'Uno', imp: 'Dos', hints: ['Número'] }],
    }]);
    const civil = memory.generateMemoryWords('custom:mini', 'Uno', false, 'extreme', 7);
    const imp = memory.generateMemoryWords('custom:mini', 'Uno', true, 'extreme', 7);
    check('categoría de 1 par: conjunto completo y único',
        civil.displayWords.length === 7 &&
        new Set(civil.displayWords).size === 7 &&
        civil.displayWords[civil.correctIndex] === 'Uno' &&
        imp.displayWords.length === 7 &&
        new Set(imp.displayWords).size === 7 &&
        !imp.displayWords.includes('Uno'));
    const easy = memory.generateMemoryWords('animales', 'Perro', false, 'easy', 5);
    const animalCivs = new Set(categories.CATEGORIES_DATA['animales'].map(p => p.civ));
    check('easy: distractores de otras categorías',
        easy.displayWords.filter(w => w !== 'Perro').every(w => !animalCivs.has(w)));
    const hard = memory.generateMemoryWords('animales', 'Perro', false, 'hard', 5);
    check('hard: distractores de la misma categoría',
        hard.displayWords.every(w => animalCivs.has(w)));
    categories.registerUserCategories([]);
    // Grafías de la misma palabra: la lista del impostor nunca
    // contiene la secreta disfrazada («Pérro» si la real es «perro»)
    // ni distractores duplicados entre sí.
    categories.registerUserCategories([{
        id: 'custom:grafias', name: 'Grafías',
        pairs: [
            { civ: 'perro', imp: 'lobo', hints: ['Animal'] },
            { civ: 'Pérro', imp: 'zorro', hints: ['Animal'] },
            { civ: 'GATO', imp: 'tigre', hints: ['Animal'] },
            { civ: 'gato', imp: 'león', hints: ['Animal'] },
            { civ: 'Casa', imp: 'Piso', hints: ['Hogar'] },
            { civ: 'Árbol', imp: 'Flor', hints: ['Naturaleza'] },
            { civ: 'arbol', imp: 'Hoja', hints: ['Naturaleza'] },
        ],
    }]);
    const norm = w => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    let grafiasOk = true;
    for (let i = 0; i < 200; i++) {
        const set = memory.generateMemoryWords('custom:grafias', 'perro', true, 'hard', 5);
        const keys = set.displayWords.map(norm);
        if (keys.includes('perro') || new Set(keys).size !== keys.length) grafiasOk = false;
    }
    check('Memoria: sin la secreta con otra grafía ni duplicados normalizados', grafiasOk);
    categories.registerUserCategories([]);
}

console.log('\n== CATEGORÍAS: PESOS, LASTWORDS, EXHAUSTIÓN, USO GLOBAL ==');
{
    const stub = 'series-de-exito'; // ampliada: ≥25 pares
    const big = 'profesiones'; // 134 pares
    const words = categories.CATEGORIES_DATA[stub];
    const history = persistence.emptyHistory();
    let bigCount = 0;
    const N = 3000;
    for (let i = 0; i < N; i++) {
        const sel = wordSelection.selectLexiconWord([stub, big], history, {});
        if (sel.categoryName === big) bigCount++;
    }
    // Peso √n: P(big) = √134/(√134+√n_stub); con n_stub=27 da ~69%.
    const expected = Math.sqrt(134) / (Math.sqrt(134) + Math.sqrt(words.length));
    check('peso por tamaño √n: la grande sale en su proporción',
        Math.abs(bigCount / N - expected) < 0.05,
        `grande ${(bigCount / N * 100).toFixed(0)}% esperado ${(expected * 100).toFixed(0)}%`);

    // lastWords en selección normal + prioridad de no usadas:
    // todas usadas menos la última.
    const h2 = persistence.emptyHistory();
    const lastWord = words[words.length - 1];
    h2.categoryExhaustion = {
        [stub]: {
            usedWords: words.slice(0, -1).map(w => w.civ),
            totalWords: words.length, lastReset: 0, cycleCount: 0,
        },
    };
    h2.lastWords = [lastWord.civ];
    let alwaysUnused = true;
    for (let i = 0; i < 50; i++) {
        const sel = wordSelection.selectLexiconWord([stub], h2, {});
        if (sel.wordPair.civ !== lastWord.civ) alwaysUnused = false;
    }
    check('reset de exhaustión conserva la no usada como prioritaria',
        alwaysUnused);
    const h3 = persistence.emptyHistory();
    h3.lastWords = words.slice(0, -1).map(w => w.civ);
    let avoidsRecent = true;
    for (let i = 0; i < 50; i++) {
        const sel = wordSelection.selectLexiconWord([stub], h3, {});
        if (sel.wordPair.civ !== lastWord.civ) avoidsRecent = false;
    }
    check('lastWords aplicado en selección normal', avoidsRecent);

    // globalWordUsage: clave categoría|civ con migración suave
    const usage = { [words[0].civ]: 7 };
    check('uso global acepta clave antigua solo-civ',
        categoryId.globalWordUsageCount(usage, stub, words[0].civ) === 7);
    usage[categoryId.globalWordUsageKey(stub, words[0].civ)] = 9;
    check('uso global claveado categoría|civ manda sobre la antigua',
        categoryId.globalWordUsageCount(usage, stub, words[0].civ) === 9 &&
        categoryId.globalWordUsageCount(usage, big, words[0].civ) === 7);

    check('uso global: civ constructor/__proto__ no hereda del prototipo',
        categoryId.globalWordUsageCount({}, 'custom:x', 'constructor') === 0 &&
        categoryId.globalWordUsageCount({}, 'custom:x', '__proto__') === 0 &&
        Number.isFinite(categoryId.globalWordUsageCount(
            { constructor: 'basura' }, 'custom:x', 'constructor')));

    // Favoritos en rotación: primero en el ciclo
    const h4 = persistence.emptyHistory();
    const rot = wordSelection.selectLexiconWord([stub, big], h4, {
        rotationMode: true, favorites: [big],
    });
    check('favoritos primero en rotación', rot.categoryName === big);
}

console.log('\n== PISTAS QUE DELATAN ==');
{
    const bad = [];
    for (const [id, pairs] of Object.entries(categories.CANONICAL_CATEGORIES_DATA)) {
        for (const pair of pairs) {
            const hints = [...(pair.hints || []), ...(pair.hint ? [pair.hint] : [])];
            const keys = hints.map(h => categoryId.normalizeCategoryKey(h));
            if (new Set(keys).size !== keys.length) bad.push(`${id}: dup ${pair.civ}`);
            for (const hint of hints) {
                const k = categoryId.normalizeCategoryKey(hint);
                if (k === categoryId.normalizeCategoryKey(pair.civ) ||
                    k === categoryId.normalizeCategoryKey(pair.imp)) {
                    bad.push(`${id}: ${pair.civ}/${pair.imp} pista ${hint}`);
                }
            }
        }
    }
    check('sin pistas = civ/imp ni duplicadas en un par', bad.length === 0, bad.join('; '));
}

console.log('\n== ALCANZABILIDAD Y CURVA XP ==');
{
    const d01 = medals.MEDALS.find(m => m.id === 'd01');
    check('d01 oro ≤ 52 categorías canónicas',
        d01.gold <= categories.CANONICAL_CATEGORY_IDS.length, `oro=${d01.gold}`);
    const goldPossible = medals.MEDALS.filter(m => m.gold !== null).length;
    const t75 = trophies.TROPHIES.find(t => t.id === 't75');
    const fakeProg = { medals: {}, collectibles: [], level: 1, era: 'base', totalXpAllTime: 0 };
    for (let i = 0; i < goldPossible; i++) fakeProg.medals[`m${i}`] = 'gold';
    check('t75 alcanzable con los oros posibles (≤69)',
        goldPossible <= 69 && t75.evaluate({}, {}, fakeProg),
        `oros posibles=${goldPossible}`);
    const t68 = trophies.TROPHIES.find(t => t.id === 't68');
    fakeProg.collectibles = Array.from({ length: 70 }, (_, i) => `col_${i}`);
    check('t68 alcanzable sin exigir col_75 (70 coleccionables)',
        t68.evaluate({}, {}, fakeProg));

    const rich = xpCalculator.calculateRoundXP({
        participated: true, wasImpostor: false, isNewCategory: false,
        activeProtocolCount: 4, civilStreak: 3, impStreak: 0,
        wasAlcalde: false, renunciaActivated: false, wasTrollEvent: false,
    }, 'base');
    const baseTotal = xpCurves.getXPToCompleteEra('base');
    const richRounds = baseTotal / rich.total;
    check('prestigio en ~300-500 rondas ricas',
        richRounds >= 300 && richRounds <= 500,
        `era base=${baseTotal} XP, ronda rica=${rich.total} XP → ${richRounds.toFixed(0)} rondas`);
    console.log(`  totales por era: base=${baseTotal}, ` +
        `prestidigitación=${xpCurves.getXPToCompleteEra('prestidigitacion')}, ` +
        `élite=${xpCurves.getXPToCompleteEra('prestidigitacion_elite')}`);
}

// Fábrica mínima para evaluar progresión
const players = ['Ana', 'Berto', 'Carmen', 'David']
    .map((name, i) => ({ id: `p${i}`, name, profileId: `prof-${i}` }));
const makeGame = (extra = {}) => ({
    phase: 'results',
    players,
    gameData: players.map((p, i) => ({
        ...p, role: i === 0 ? 'Impostor' : 'Civil', word: 'X', realWord: 'Perro',
        isImp: i === 0, category: 'animales', areScore: 0,
        impostorProbability: 0, viewTime: 3000,
    })),
    impostorCount: 1,
    currentPlayerIndex: 0,
    startingPlayer: 'Ana',
    isTrollEvent: false,
    trollScenario: null,
    isArchitectRound: false,
    history: persistence.emptyHistory(),
    settings: {
        hintMode: true, partyMode: false, memoryModeConfig: { enabled: false, difficulty: 'normal' },
        oracleMode: false, architectMode: false, protocolMagistrado: false,
        renunciaMode: false, useSifonMode: false, usePrismaMode: false,
        usePrismaLiteMode: false, nexusMode: false, vanguardiaMode: false,
        explorerMode: false, rotationMode: false, selectedCategories: [],
    },
    debugState: { isEnabled: false },
    partyState: { intensity: 'aperitivo', consecutiveHardcoreRounds: 0, isHydrationLocked: false },
    theme: 'luminous',
    pendingRound: null,
    ...extra,
});
const makeLog = (extra = {}) => ({
    id: `log-${Math.random()}`, timestamp: Date.now(), round: 1,
    category: 'Animales', categoryId: 'animales', word: 'Perro',
    impostors: ['Ana'], civilians: ['Berto', 'Carmen', 'David'],
    isTroll: false, trollScenario: null, paranoiaLevel: 0,
    breakProtocol: null, architect: null, protocols: ['hints'],
    entropyLevel: 0, ...extra,
});
const vault = {
    uid: 'ana',
    metrics: { totalSessions: 1, impostorRatio: 0, civilStreak: 0, totalImpostorWins: 0, quarantineRounds: 0 },
    categoryDNA: {},
    sequenceAnalytics: { lastImpostorPartners: [], roleSequence: [], averageWaitTime: 0 },
};
const ctx = { sessionId: 's1', dayKey: '2026-12-13', now: Date.now() };
const evaluate = (prog, game, playerIdx, logExtra = {}, context = ctx) =>
    engine.evaluateProgression(
        players[playerIdx].name, prog, clone(vault), makeLog(logExtra),
        game.gameData[playerIdx], game, game.gameData, context
    );

console.log('\n== CONTADORES EN SU ESCALA ==');
{
    // Oráculo: oracleConfirmed solo para el Oráculo
    const game = makeGame();
    game.gameData[1].isOracle = true;
    game.gameData[1].oracleHintChosen = true;
    game.gameData[0].oracleChosen = true; // impostor que recibió la pista
    const oracleProg = evaluate(progStorage.createNewProgression('berto'), game, 1);
    const impProg = evaluate(progStorage.createNewProgression('ana'), game, 0);
    check('oracleConfirmed cuenta al Oráculo, no al impostor',
        oracleProg.updatedProgression.counters.oracleConfirmedCount === 1 &&
        impProg.updatedProgression.counters.oracleConfirmedCount === 0);

    // Tema real vía contexto
    const themed = evaluate(progStorage.createNewProgression('ana'), makeGame(), 0, {},
        { ...ctx, theme: 'noir' });
    check('tema aplicado cuenta en themeRoundCounts',
        themed.updatedProgression.counters.themeRoundCounts['noir'] === 1);

    // viewTime ms → segundos; 0 fuera de ventana
    const g2 = makeGame();
    g2.gameData[0].viewTime = 2500;
    const vtProg = evaluate(progStorage.createNewProgression('ana'), g2, 0);
    check('viewTime convertido de ms a segundos',
        Math.abs(vtProg.updatedProgression.counters.totalViewTimeSeconds - 2.5) < 0.001 &&
        vtProg.updatedProgression.counters.viewTimesLast10[0] === 2.5);
    const g3 = makeGame();
    g3.gameData[0].viewTime = 0;
    const zeroProg = evaluate(progStorage.createNewProgression('ana'), g3, 0);
    check('viewTime=0 no entra en la ventana de últimas 10',
        zeroProg.updatedProgression.counters.viewTimesLast10.length === 0);

    // Paranoia 0-100 / entropía 0-1
    const low = evaluate(progStorage.createNewProgression('ana'), makeGame(), 0,
        { paranoiaLevel: 50, entropyLevel: 0.5 });
    const high = evaluate(progStorage.createNewProgression('ana'), makeGame(), 0,
        { paranoiaLevel: 95, entropyLevel: 1 });
    check('umbrales paranoia/entropía en su escala',
        low.updatedProgression.counters.highParanoiaCount === 0 &&
        low.updatedProgression.counters.highEntropyCount === 0 &&
        high.updatedProgression.counters.highParanoiaCount === 1 &&
        high.updatedProgression.counters.highEntropyCount === 1 &&
        high.updatedProgression.counters.impWithParanoiaGt7Count === 1);

    // Party: solo con partyMode; hidratación alcanzable en la 5ª de sesión
    const partyGame = makeGame();
    partyGame.settings.partyMode = true;
    partyGame.partyState.intensity = 'after_hours';
    // 5ª ronda Fiesta de la sesión: la pausa de hidratación real
    // se activó al confirmar (useGameState) y progresión la cuenta.
    partyGame.partyState.sessionPartyRounds = 5;
    partyGame.partyState.isHydrationLocked = true;
    const prog = progStorage.createNewProgression('ana');
    prog.counters.consecutiveRoundsInSession = 4;
    prog.counters.lastSessionId = 's1';
    const party = evaluate(prog, partyGame, 0);
    check('hidratación cuenta en la 5ª ronda fiesta de la sesión (e13/col_50)',
        party.updatedProgression.counters.hydrationLockedCount === 1 &&
        party.updatedProgression.counters.partyModeCount === 1);
    const noParty = evaluate(progStorage.createNewProgression('ana'), makeGame(), 0);
    check('sin partyMode no cuentan afterHours/resaca/hidratación',
        noParty.updatedProgression.counters.partyAfterHoursCount === 0 &&
        noParty.updatedProgression.counters.partyResacaCount === 0 &&
        noParty.updatedProgression.counters.hydrationLockedCount === 0);

    // Trofeos con valores nuevos: t20 (500 XP) en la misma ronda
    const richProg = progStorage.createNewProgression('ana');
    richProg.totalXpAllTime = 480;
    richProg.xp = 480;
    const t20 = evaluate(richProg, makeGame(), 0);
    check('trofeo evaluado con la XP nueva, sin retraso de una ronda',
        t20.updatedProgression.trophies.includes('t20'));

    // XP de tiers saltados acumulada: a15 locked→gold paga 50+100+150
    const explorerProg = progStorage.createNewProgression('ana');
    explorerProg.counters.explorerModeCount = 14;
    const g4 = makeGame();
    g4.settings.explorerMode = true;
    const jumped = evaluate(explorerProg, g4, 0);
    const a15 = jumped.unlocks.find(u => u.id === 'a15');
    check('tiers saltados acumulan su XP (locked→gold = 300)',
        !!a15 && a15.xpGained === 300, a15 ? `xp=${a15.xpGained}` : 'sin unlock');

    // col_75 alcanzable: 65 coleccionables + 50 trofeos
    const collector = progStorage.createNewProgression('ana');
    collector.collectibles = collectibles.COLLECTIBLES.slice(0, 65).map(c => c.id);
    collector.trophies = trophies.TROPHIES.slice(0, 50).map(t => t.id);
    const col75 = evaluate(collector, makeGame(), 0);
    check('col_75 alcanzable con 65 coleccionables y 50 trofeos',
        col75.updatedProgression.collectibles.includes('col_75'));
}

console.log('\n== PERSISTENCIA ROBUSTA ==');
{
    class FakeStorage {
        constructor() { this.map = new Map(); }
        getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
        setItem(k, v) { this.map.set(k, String(v)); }
        removeItem(k) { this.map.delete(k); }
        key(i) { return [...this.map.keys()][i] ?? null; }
        get length() { return this.map.size; }
    }
    // Versión futura: no se interpreta ni se sobrescribe
    const future = new FakeStorage();
    future.setItem('k', JSON.stringify({ schemaVersion: 99, savedAt: 1, data: { x: 1 } }));
    const loadedFuture = persistence.loadVersioned('k', future);
    const savedFuture = persistence.saveVersioned('k', { x: 2 }, { storage: future });
    check('schemaVersion futura intacta (arranque en memoria)',
        loadedFuture.data === null && loadedFuture.futureVersion === true &&
        savedFuture.ok === false && savedFuture.blockedFutureVersion === true &&
        JSON.parse(future.getItem('k')).data.x === 1);

    // Guardar lo mismo no reescribe (amplificación al montar)
    class CountingStorage extends FakeStorage {
        constructor() { super(); this.writes = 0; }
        setItem(k, v) { this.writes++; super.setItem(k, v); }
    }
    const counting = new CountingStorage();
    persistence.saveVersioned('k', { x: [1, 2], y: 'a' }, { storage: counting });
    const again = persistence.saveVersioned('k', { x: [1, 2], y: 'a' }, { storage: counting });
    persistence.saveVersioned('k', { x: [1, 3], y: 'a' }, { storage: counting });
    check('saveVersioned no reescribe datos idénticos',
        again.ok === true && counting.writes === 2, `writes=${counting.writes}`);

    // Respaldo corrupto fallido: el original se conserva
    class BackupFailStorage extends FakeStorage {
        setItem(k, v) {
            if (k.includes('.corrupt-')) throw new Error('quota');
            super.setItem(k, v);
        }
    }
    const corrupt = new BackupFailStorage();
    corrupt.setItem('k', '{corrupto');
    persistence.loadVersioned('k', corrupt);
    check('si el respaldo corrupto falla, no se borra el original',
        corrupt.getItem('k') === '{corrupto');

    // Saneado: listas blancas, contadores-objeto a números, nivel derivado
    const sanitized = persistence.sanitizeProgression({
        xp: 1000, totalXpAllTime: 1000, level: 1, era: 'base',
        medals: { a01: 'gold', inventada: 'gold', e13: 'silver' },
        trophies: ['t01', 't99'],
        collectibles: ['col_50', 'col_99'],
        counters: {
            coImpostorPairs: { berto: '3', carmen: { x: 1 } },
            themeRoundCounts: { noir: '4' },
            completedCollectionIds: ['s01', 's99'],
            distinctCategoriesPlayed: ['animales', 'custom:familia'],
            viewTimesLast10: [0, 2, 0, 3],
        },
    }, 'ana', progStorage.createNewProgression);
    check('saneado con listas blancas (conserva e13/col_50 ganados)',
        sanitized.medals.a01 === 'gold' && sanitized.medals.e13 === 'silver' &&
        !('inventada' in sanitized.medals) &&
        sanitized.trophies.join() === 't01' &&
        sanitized.collectibles.join() === 'col_50' &&
        sanitized.counters.completedCollectionIds.join() === 's01');
    check('nombre visible de progresión conserva acentos y exige mismo uid',
        persistence.sanitizeProgression(
            { displayName: 'María José' }, 'maria jose',
            progStorage.createNewProgression).displayName === 'María José' &&
        persistence.sanitizeProgression(
            { displayName: 'Otra Persona' }, 'maria jose',
            progStorage.createNewProgression).displayName === undefined);
    check('contadores-objeto saneados a números',
        sanitized.counters.coImpostorPairs.berto === 3 &&
        !('carmen' in sanitized.counters.coImpostorPairs) &&
        sanitized.counters.themeRoundCounts.noir === 4);
    check('nivel/rango derivados de xp+era y custom conservada',
        sanitized.level === xpCurves.calculateLevel(1000, 'base') &&
        sanitized.level > 1 &&
        sanitized.counters.distinctCategoriesPlayed.includes('custom:familia') &&
        sanitized.counters.viewTimesLast10.join() === '2,3');

    // Telemetría capada al sanear
    const weights = Object.fromEntries(
        categories.CANONICAL_CATEGORY_IDS.map((id, i) => [id, 100 - i]));
    const hist = persistence.sanitizeHistory({
        matchLogs: [{
            id: 'x', round: 1, category: 'Animales', word: 'Perro',
            categorySelectionTelemetry: {
                candidateCategories: categories.CANONICAL_CATEGORY_IDS,
                weights,
                finalProbabilities: weights,
                selectionReason: 'standard_weighted',
            },
        }],
    });
    check('telemetría de 52 categorías recortada al sanear (≤9)',
        Object.keys(hist.matchLogs[0].categorySelectionTelemetry.weights).length <= 9);

    // Tope de perfiles por lastSeenAt
    const many = {};
    for (let i = 0; i < 250; i++) {
        many[`user${i}`] = { xp: 0, totalXpAllTime: 0, lastSeenAt: i, counters: {} };
    }
    const capped = persistence.sanitizeProgressions(many, progStorage.createNewProgression);
    check('tope de perfiles de progresión con poda lastSeenAt',
        Object.keys(capped).length === 200 && !!capped.user249 && !capped.user0);
}

console.log('\n== CATEGORÍAS PROPIAS ==');
{
    const sanitized = userCategories.sanitizeUserCategories([{
        id: 'custom:familia', name: 'Familia',
        pairs: [
            { civ: 'Abuela', imp: 'Tía', hints: ['Familia'] },
            { civ: 'Primo', imp: 'Hermano', hints: ['Primo'] }, // delata
            { civ: 'Casa', imp: 'Piso', hints: ['Hogar'] },
        ],
    }], []);
    check('saneado reutiliza validación: fuera el par que delata, quedan los buenos',
        sanitized.length === 1 && sanitized[0].pairs.length === 2);

    const tooBig = userCategories.parseUserCategoriesImport(
        'x'.repeat(userCategories.MAX_IMPORT_TEXT_LENGTH + 1),
        { canonicalNames: [], existing: [] });
    check('importación con tope de tamaño y error claro',
        tooBig.inputs.length === 0 && tooBig.errors[0].message.includes('demasiado grande'));
    const manyEntries = JSON.stringify(Array.from({ length: 35 }, (_, i) => ({
        name: `Cat ${i}`, pairs: [{ civ: 'A', imp: 'B', hints: ['Pista'] }],
    })));
    const cappedImport = userCategories.parseUserCategoriesImport(
        manyEntries, { canonicalNames: [], existing: [] });
    check('importación con tope de entradas y error claro',
        cappedImport.inputs.length <= userCategories.MAX_IMPORT_ENTRIES &&
        cappedImport.errors.some(e => e.message.includes('máximo')));

    const pruned = userCategories.pruneCategoryReferences({
        selectedCategories: ['animales', 'custom:x'],
        favoriteCategories: ['custom:x'],
        explorerDeck: ['custom:x', 'animales'],
        temporaryBlacklist: { 'custom:x': 2, animales: 1 },
    }, 'custom:x');
    check('limpiar referencias al borrar (selección/favoritos/explorador/blacklist)',
        pruned.selectedCategories.join() === 'animales' &&
        pruned.favoriteCategories.length === 0 &&
        pruned.explorerDeck.join() === 'animales' &&
        !('custom:x' in pruned.temporaryBlacklist));
    const presets = [
        { id: 'p1', name: 'Uno', categories: ['animales', 'custom:x'] },
        { id: 'p2', name: 'Dos', categories: ['animales'] },
    ];
    const prunedPresets = userCategories.pruneCategoryPresets(presets, 'custom:x');
    check('borrar una propia la quita de los conjuntos en el momento',
        prunedPresets[0].categories.join() === 'animales' &&
        prunedPresets[1] === presets[1] &&
        userCategories.pruneCategoryPresets(presets, 'custom:otra') === presets);
}

console.log('\n== RESUMEN DE LA NOCHE ==');
{
    const now = Date.now();
    const record = (id, ts, round) => ({
        id, timestamp: ts, round, categoryId: 'animales', categoryName: 'Animales',
        protocols: [], word: 'Perro', impostors: ['Ana'], playersCount: 4, isTroll: false,
    });
    const summary = night.summarizeNight([
        record('b', now - 1000, 2),
        record('a', now - 2000, 1),
        record('futuro', now + 3600_000, 3),
    ], { now, totalRounds: 75 });
    check('ordenado, futuros descartados y total aparte del cap',
        summary.rounds.map(r => r.id).join() === 'a,b' &&
        summary.totalRounds === 75 && summary.shownRounds === 2);
    const total = night.nightTotalAfterAppend(
        [record('a', now - 1000, 1)], record('b', now, 2), 70);
    check('total de noche crece aparte de los registros conservados', total === 71);
}

console.log(failures === 0 ? '\nRevisión lote C OK.' : `\n${failures} comprobación(es) FALLO.`);
process.exit(failures === 0 ? 0 : 1);
