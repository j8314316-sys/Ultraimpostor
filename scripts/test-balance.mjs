#!/usr/bin/env node
/**
 * Balance y progresión con datos (mañana 2026-12-14, bloque extra 4):
 * simulaciones sembradas reproducibles sobre la lógica real
 * (generateGameData + decisiones como en el hook + confirmRound) y
 * regresiones de los arreglos del bloque:
 * - Paranoia: concentración solo con repetición real en la ventana
 *   (en mesas grandes el bonus era automático sin que nadie
 *   repitiera) y mesa de 3 sin adyacencia vacua (la puntuación
 *   quedaba clavada en 70 y rompía al acabar cada enfriamiento).
 * - Renuncia: el receptor nunca está en cuarentena si hay otro
 *   receptor válido (era la única puerta trasera que repetía
 *   impostor de una ronda a la siguiente).
 * - Pandora Fiesta: el bonus de fiesta tardía cuenta rondas Fiesta
 *   de la sesión, no el contador histórico.
 * - XP: los protocolos contados se topan en 4 (la «ronda rica» con
 *   la que se calibró la curva en xpCurves).
 * Las cifras completas (presets × mesas 3-20, multi-impostor,
 * Fiesta, XP por perfil) están en docs/MANANA-2026-12-14.md.
 */
import { importTs } from './ts-loader.mjs';

const gameLogic = await importTs('utils/gameLogic.ts');
const transaction = await importTs('utils/roundTransaction.ts');
const persistence = await importTs('utils/persistence.ts');
const categories = await importTs('categories.ts');
await categories.loadCategoryCatalog();
const presets = await importTs('utils/experiencePresets.ts');
const renunciaMod = await importTs('utils/protocols/renuncia.ts');
const sifonMod = await importTs('utils/protocols/sifon.ts');
const prismaMod = await importTs('utils/protocols/prisma.ts');
const balance = await importTs('utils/core/balance.ts');
const architectMod = await importTs('utils/protocols/architect.ts');
const wordSel = await importTs('utils/lexicon/wordSelection.ts');
const xpCalculator = await importTs('utils/progression/xpCalculator.ts');

let failures = 0;
const check = (name, cond, detail = '') => {
    console.log(`  ${cond ? 'OK  ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!cond) failures++;
};
const mulberry32 = seed => () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
let rng = mulberry32(1);
const seedRng = s => { rng = mulberry32(s); Math.random = rng; };
const players = n => Array.from({ length: n }, (_, i) => ({
    id: `p${i}`, name: `Jugador${i}`, avatarIdx: i % 12,
}));

console.log('\n== PARANOIA: CONCENTRACIÓN Y MESA DE 3 ==');
{
    // Mesa grande, ventana sin repeticiones ni adyacencias: solo
    // longevidad (20). Antes caían +20 de «concentración» gratis.
    const sinRepeticion = balance.calculateParanoiaScoreFromIndices(
        [0, 5, 10, 15, 2], 20, 30, 20);
    check('concentración: sin repetición en la ventana no hay bonus (mesa de 20)',
        sinRepeticion === 20, `score=${sinRepeticion}`);
    const conRepeticion = balance.calculateParanoiaScoreFromIndices(
        [0, 5, 0, 10, 15], 20, 30, 20);
    check('concentración: repetir en la ventana sí suma',
        conRepeticion === 40, `score=${conRepeticion}`);
    // Ventana corta (ausentes filtrados): normalizar por su tamaño
    // real, no por 5. [0,3,0] en mesa de 6: esperado 0,5, ratio 4.
    const ventanaCorta = balance.calculateParanoiaScoreFromIndices(
        [0, 3, 0], 6, 30, 20);
    check('concentración: ventana corta normaliza por su tamaño',
        ventanaCorta === 40, `score=${ventanaCorta}`);
    // Mesa de 3 sin rotación consistente: antes 70 siempre.
    const sinRotacion = balance.calculateParanoiaScoreFromIndices(
        [0, 1, 0, 2, 0], 3, 30, 20);
    check('mesa de 3: sin rotación consistente no se rompe por adyacencia vacua',
        sinRotacion <= 64, `score=${sinRotacion}`);
    const conRotacion = balance.calculateParanoiaScoreFromIndices(
        [0, 2, 1, 0, 2], 3, 30, 20);
    check('mesa de 3: rotación consistente sí es patrón',
        conRotacion > 64, `score=${conRotacion}`);
}

console.log('\n== RENUNCIA: RECEPTOR FUERA DE CUARENTENA ==');
{
    const mk = (id, name, isImp) => ({
        id, name, role: isImp ? 'Impostor' : 'Civil',
        word: isImp ? 'PISTA: x' : 'Perro', realWord: 'Perro', isImp,
        category: 'animales', areScore: 0, impostorProbability: 0, viewTime: 0,
    });
    // Candidato en el asiento 2; detrás, un civil en cuarentena
    // (Jugador3, impostor la ronda anterior) y uno libre (Jugador4).
    const gameData = [
        mk('p0', 'Jugador0', false), mk('p1', 'Jugador1', false),
        mk('p2', 'Jugador2', true), mk('p3', 'Jugador3', false),
        mk('p4', 'Jugador4', false), mk('p5', 'Jugador5', true),
    ];
    const vault = quarantineRounds => ({
        metrics: { totalSessions: 5, impostorRatio: 0.2, civilStreak: 1, quarantineRounds },
        categoryDNA: {}, sequenceAnalytics: { roleSequence: [], lastImpostorPartners: [] },
    });
    const stats = { jugador3: vault(1), jugador4: vault(0) };
    const renunciaData = {
        candidatePlayerId: 'p2', originalImpostorIds: ['p2', 'p5'],
        decision: 'pending', timestamp: 0, hasSeenInitialRole: true,
    };
    const wordPair = { civ: 'Perro', imp: 'Gato', hints: ['ladra'] };
    let quarantinedReceiver = 0, trials = 0;
    for (const decision of ['transfer', 'reject']) {
        for (let t = 0; t < 100; t++) {
            seedRng(31000 + t);
            const res = renunciaMod.applyRenunciaDecision(
                decision, gameData, { ...renunciaData }, wordPair,
                stats, true, 2, undefined, undefined);
            trials++;
            if (res.updatedRenunciaData.transferredToId === 'p3') quarantinedReceiver++;
        }
    }
    check('Renuncia: la plaza nunca recae en quien está en cuarentena si hay alternativa',
        quarantinedReceiver === 0, `${quarantinedReceiver}/${trials}`);
}

console.log('\n== PANDORA FIESTA: SESIÓN, NO HISTORIAL ==');
{
    const base = {
        players: players(8), impostorCount: 2, useHintMode: true,
        useTrollMode: true, useArchitectMode: false, useOracleMode: false,
        useVanguardiaMode: false, useNexusMode: true, useRenunciaMode: false,
        useMagistradoMode: false, magistradoMinPlayers: 6, useSifonMode: false,
        usePrismaMode: false, usePrismaLiteMode: false, selectedCats: [],
        isPartyMode: true,
        memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
        categorySettings: { repetitionAvoidance: 'medium', rareBoost: false, rotationMode: false, favorites: [], explorerMode: false },
    };
    const trollRate = partySessionRound => {
        seedRng(20261214);
        const history = persistence.emptyHistory();
        history.roundCounter = 500; // dispositivo veterano
        let troll = 0;
        const trials = 600;
        for (let i = 0; i < trials; i++) {
            const r = gameLogic.generateGameData({ ...base, history, partySessionRound });
            if (r.isTrollEvent) troll++;
        }
        return troll / trials;
    };
    const early = trollRate(1);
    const late = trollRate(10);
    check('Pandora: primera ronda Fiesta de la noche sin bonus de fiesta tardía',
        early < 0.2, `troll=${(early * 100).toFixed(1)}%`);
    check('Pandora: fiesta tardía de sesión sí sube el Troll',
        late > early + 0.08, `troll=${(late * 100).toFixed(1)}%`);
}

console.log('\n== XP: TOPE DE PROTOCOLOS CONTADOS ==');
{
    const ctx = count => ({
        participated: true, wasImpostor: false, isNewCategory: false,
        activeProtocolCount: count, civilStreak: 3, impStreak: 0,
        wasAlcalde: false, renunciaActivated: false, wasTrollEvent: false,
    });
    const rich = xpCalculator.calculateRoundXP(ctx(4), 'base');
    const overloaded = xpCalculator.calculateRoundXP(ctx(8), 'base');
    check('XP: contar más de 4 protocolos no da más XP (ronda rica = 78)',
        rich.total === 78 && overloaded.total === rich.total,
        `4 protocolos=${rich.total}, 8 protocolos=${overloaded.total}`);
}

console.log('\n== SIMULACIÓN SEMBRADA: PARANOIA 8 JUGADORES ==');
{
    // 20 sesiones × 25 rondas con decisiones como en el hook.
    seedRng(4242);
    const n = 8, sessions = 20, roundsPerSession = 25;
    const impCounts = Array(n).fill(0);
    let rounds = 0, nonTroll = 0, troll = 0, repeats = 0, repeatPairs = 0;
    let magistrado = 0, magistradoElig = 0, sifon = 0, sifonElig = 0;
    for (let s = 0; s < sessions; s++) {
        let history = persistence.emptyHistory();
        let prevImp = null, prevTroll = true;
        for (let round = 0; round < roundsPerSession; round++) {
            const snap = presets.buildPresetSnapshot('paranoia', {
                playerCount: n, magistradoMinPlayers: 6,
            });
            const cfg = {
                players: players(n), impostorCount: snap.impostorCount,
                useHintMode: snap.hintMode, useTrollMode: snap.trollMode,
                useArchitectMode: snap.architectMode, useOracleMode: snap.oracleMode,
                useVanguardiaMode: snap.vanguardiaMode, useNexusMode: snap.nexusMode,
                useRenunciaMode: snap.renunciaMode,
                useMagistradoMode: snap.protocolMagistrado, magistradoMinPlayers: 6,
                useSifonMode: snap.useSifonMode, usePrismaMode: snap.usePrismaMode,
                usePrismaLiteMode: snap.usePrismaLiteMode,
                selectedCats: snap.selectedCategories, isPartyMode: false,
                memoryModeConfig: snap.memoryModeConfig,
                categorySettings: {
                    repetitionAvoidance: snap.categoryRepetitionAvoidance,
                    rareBoost: snap.rareCategoryBoost, rotationMode: snap.rotationMode,
                    favorites: [], explorerMode: snap.explorerMode,
                },
                history,
            };
            const r = gameLogic.generateGameData(cfg);
            let gameData = r.players;
            let renunciaData = r.renunciaData, sifonData = r.sifonData;
            if (renunciaData) {
                const roll = rng();
                const decision = roll < 0.5 ? 'accept' : roll < 0.75 ? 'reject' : 'transfer';
                const idx = gameData.findIndex(p => p.id === renunciaData.candidatePlayerId);
                const res = renunciaMod.applyRenunciaDecision(
                    decision, gameData, renunciaData, r.wordPair,
                    history.playerStats, cfg.useHintMode, idx,
                    gameData.find(p => p.isArchitect)?.id,
                    gameData.find(p => p.isOracle)?.id);
                gameData = res.updatedGameData;
                renunciaData = res.updatedRenunciaData;
            }
            let guard = 0;
            while (sifonData && sifonData.decision === 'pending' && guard++ < 10) {
                const roll = rng();
                const decision = roll < 0.4 ? 'sifon' : roll < 0.7 ? 'integrity' : 'silence';
                const res = sifonMod.applySifonDecision(
                    decision, gameData, sifonData, r.wordPair, sifonData.activePlayerId);
                gameData = res.updatedGameData;
                sifonData = res.updatedSifonData;
            }
            rounds++;
            if (r.isTrollEvent) {
                troll++;
            } else {
                nonTroll++;
                const finalImps = new Set(gameData.filter(p => p.isImp).map(p => p.id));
                gameData.forEach((p, i) => { if (p.isImp) impCounts[i]++; });
                if (prevImp && !prevTroll) {
                    repeatPairs++;
                    for (const id of finalImps) if (prevImp.has(id)) repeats++;
                }
                prevImp = finalImps;
                magistradoElig++;
                if (r.magistradoData) magistrado++;
                if (!r.renunciaData && sifonMod.getNextSifonCandidate(r.players, -1)) sifonElig++;
                if (r.sifonData) sifon++;
            }
            prevTroll = r.isTrollEvent;
            history = transaction.confirmRound(history, r.pendingRound, {
                gameData, renunciaData, sifonData,
                prismaData: r.prismaData, magistradoData: r.magistradoData,
            }).history;
        }
    }
    const shares = impCounts.map(c => 100 * c / nonTroll);
    const expected = 100 * impCounts.reduce((a, b) => a + b, 0) / nonTroll / n;
    const maxDev = Math.max(...shares.map(s => Math.abs(s - expected)));
    check(`justicia por asiento en ${rounds} rondas (desviación máx. ≤6 pp)`,
        maxDev <= 6, `esperado=${expected.toFixed(1)}% desvMax=${maxDev.toFixed(1)}pp`);
    check('sin repetición inmediata de impostor (cuarentena + Renuncia)',
        repeats === 0, `${repeats} repeticiones en ${repeatPairs} pares`);
    check('Magistrado anuncia en torno al 85 % de rondas elegibles',
        magistrado / magistradoElig > 0.72 && magistrado / magistradoElig < 0.96,
        `${magistrado}/${magistradoElig}`);
    check('Sifón se ofrece en torno al 60 % de rondas elegibles',
        sifon / sifonElig > 0.42 && sifon / sifonElig < 0.78,
        `${sifon}/${sifonElig}`);
    check('Troll en Paranoia en torno al 10 % de rondas',
        troll / rounds > 0.04 && troll / rounds < 0.2,
        `${troll}/${rounds}`);
    // Prisma elegible ≈ 60 %: mesa de 6, 1 impostor, sin Troll.
    seedRng(777);
    let prisma = 0, prismaElig = 0;
    for (let i = 0; i < 400; i++) {
        const r = gameLogic.generateGameData({
            players: players(6), impostorCount: 1, useHintMode: true,
            useTrollMode: false, useArchitectMode: false, useOracleMode: false,
            useVanguardiaMode: false, useNexusMode: false, useRenunciaMode: false,
            useMagistradoMode: false, magistradoMinPlayers: 6, useSifonMode: false,
            usePrismaMode: true, usePrismaLiteMode: false, selectedCats: [],
            isPartyMode: false,
            memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
            categorySettings: { repetitionAvoidance: 'medium', rareBoost: false, rotationMode: false, favorites: [], explorerMode: false },
            history: persistence.emptyHistory(),
        });
        if (prismaMod.isEligibleForPrisma(r.players)) prismaElig++;
        if (r.prismaData) prisma++;
    }
    check('Prisma se ofrece en torno al 60 % de rondas elegibles',
        prisma / prismaElig > 0.45 && prisma / prismaElig < 0.75,
        `${prisma}/${prismaElig}`);
}


console.log('\n== FILTRACIÓN SIN IDENTIFICAR (decisión 1, 2026-12-15) ==');
{
    const pair = { civ: 'Perro', imp: 'Lobo', hints: ['h1', 'h2', 'h3'] };
    const mk = (roles) => roles.map((isImp, i) => ({
        id: `p${i}`, name: `Jugador${i}`, avatarIdx: i, role: isImp ? 'Impostor' : 'Civil',
        word: isImp ? 'PISTA: h1' : 'Perro', realWord: 'Perro', isImp,
        category: 'x', areScore: 0, impostorProbability: 0, viewTime: 0,
    }));
    const leakedIdx = (ps, key) => ps.map((p, i) => p[key]?.length ? i : -1).filter(i => i >= 0);

    // Prisma completo, impostor primero: el inmediato (1) no recibe;
    // los demás civiles posteriores sí.
    let r = prismaMod.applyPrismaDecision('overload', mk([true, false, false, false]),
        { activePlayerId: 'p0', decision: 'pending', leakedHints: [] }, pair, {}, undefined, 0, [], 'p0');
    check('Prisma: el civil inmediato nunca recibe la filtración',
        JSON.stringify(leakedIdx(r.updatedGameData, 'leakedPrismaHints')) === '[2,3]',
        `reciben=${leakedIdx(r.updatedGameData, 'leakedPrismaHints')}`);

    // Prisma completo, único civil posterior = inmediato: sin filtración.
    r = prismaMod.applyPrismaDecision('overload', mk([false, false, true, false]),
        { activePlayerId: 'p2', decision: 'pending', leakedHints: [] }, pair, {}, undefined, 0, [], 'p2');
    check('Prisma mesa mínima: sin alternativa no hay filtración',
        leakedIdx(r.updatedGameData, 'leakedPrismaHints').length === 0);

    // Prisma Lite mesa de 3, impostor primero: testigo es el tercero,
    // nunca el inmediato (antes quedaba expuesto).
    let liteOk = true;
    for (let t = 0; t < 50; t++) {
        seedRng(31000 + t);
        r = prismaMod.applyPrismaDecision('overload', mk([true, false, false]),
            { activePlayerId: 'p0', decision: 'pending', leakedHints: [], isLite: true },
            pair, {}, undefined, 0, [], 'p0');
        if (JSON.stringify(leakedIdx(r.updatedGameData, 'leakedPrismaHints')) !== '[2]') liteOk = false;
    }
    check('Prisma Lite mesa de 3: testigo nunca el inmediato', liteOk);

    // Prisma Lite, único civil posterior = inmediato: sin testigo.
    r = prismaMod.applyPrismaDecision('overload', mk([false, true, false]),
        { activePlayerId: 'p1', decision: 'pending', leakedHints: [], isLite: true },
        pair, {}, undefined, 0, [], 'p1');
    check('Prisma Lite sin alternativa: sin testigo esa ronda',
        leakedIdx(r.updatedGameData, 'leakedPrismaHints').length === 0 &&
        !r.updatedPrismaData.witnessPlayerId);

    // Sifón, sifonador primero: el primer civil posterior no recibe;
    // el siguiente sí. El aliado queda sifonado igual.
    let s = sifonMod.applySifonDecision('sifon', mk([true, false, false, true]),
        { activePlayerId: 'p0', decision: 'pending', leakedHints: [], siphonedImpostorsIds: [] },
        pair, 'p0');
    check('Sifón: el primer civil tras el sifonador no recibe filtración',
        JSON.stringify(leakedIdx(s.updatedGameData, 'leakedSifonHints')) === '[2]' &&
        s.updatedGameData[3].isSiphoned === true,
        `reciben=${leakedIdx(s.updatedGameData, 'leakedSifonHints')}`);

    // Sifón, único civil posterior: sin filtración, aliado sifonado.
    s = sifonMod.applySifonDecision('sifon', mk([true, false, true]),
        { activePlayerId: 'p0', decision: 'pending', leakedHints: [], siphonedImpostorsIds: [] },
        pair, 'p0');
    check('Sifón sin alternativa: no se entrega filtración',
        leakedIdx(s.updatedGameData, 'leakedSifonHints').length === 0 &&
        s.updatedGameData[2].isSiphoned === true);

    // Revisión 2026-12-19: silencio/eclipse/aliado sifonado pierden
    // la compensación, no la bandera de iniciador Vanguardia.
    const vanguard = (roles, idx) => mk(roles).map((p, i) => i === idx
        ? { ...p, isVanguardia: true, vanguardiaExcludedCategory: 'Animales' } : p);
    const silence = sifonMod.applySifonDecision('silence', vanguard([true, false, false], 0),
        { activePlayerId: 'p0', decision: 'pending', leakedHints: [], siphonedImpostorsIds: [] },
        pair, 'p0');
    const eclipse = prismaMod.applyPrismaDecision('eclipse', vanguard([true, false, false], 0),
        { activePlayerId: 'p0', decision: 'pending', leakedHints: [] }, pair, {}, undefined, 0, [], 'p0');
    const ally = sifonMod.applySifonDecision('sifon', vanguard([true, false, false, true], 3),
        { activePlayerId: 'p0', decision: 'pending', leakedHints: [], siphonedImpostorsIds: [] },
        pair, 'p0');
    // Auditoría 3: sin pistas reales, Sobrecarga/Sifón se ejecutan
    // pero no filtran: sin testigo, sin exposición, sin víctima.
    const noPair = { civ: 'Alfa', imp: 'Beta', hints: [] };
    const np = prismaMod.applyPrismaDecision('overload', mk([true, false, false, false]),
        { activePlayerId: 'p0', decision: 'pending', leakedHints: [] }, noPair, {}, undefined, 0, [], 'p0');
    const npl = prismaMod.applyPrismaDecision('overload', mk([true, false, false, false]),
        { activePlayerId: 'p0', decision: 'pending', leakedHints: [], isLite: true }, noPair, {}, undefined, 0, [], 'p0');
    const ns = sifonMod.applySifonDecision('sifon', mk([true, false, false, true]),
        { activePlayerId: 'p0', decision: 'pending', leakedHints: [], siphonedImpostorsIds: [] }, noPair, 'p0');
    check('sin pistas: ni filtración ni testigo ni exposición ni víctima',
        np.updatedPrismaData.leakedHints.length === 0 &&
        np.updatedGameData.every(p => !(p.leakedPrismaHints?.length)) &&
        !npl.updatedPrismaData.witnessPlayerId &&
        npl.updatedGameData.every(p => !(p.leakedPrismaHints?.length)) &&
        ns.updatedSifonData.leakedHints.length === 0 &&
        ns.updatedSifonData.siphonedImpostorsIds.length === 0 &&
        ns.updatedGameData.every(p => !p.isSiphoned && !(p.leakedSifonHints?.length)) &&
        np.updatedGameData[0].word === 'SIN PISTA EN ESTA CATEGORÍA');

    const siphoner = sifonMod.applySifonDecision('sifon', vanguard([true, false, false, false], 0),
        { activePlayerId: 'p0', decision: 'pending', leakedHints: [], siphonedImpostorsIds: [] },
        pair, 'p0');
    check('sifonador Vanguardia: pistas robadas sin categoría excluida (sin doble compensación)',
        siphoner.updatedGameData[0].isVanguardia === true &&
        !siphoner.updatedGameData[0].vanguardiaExcludedCategory);
    check('Vanguardia conserva iniciador tras silencio/eclipse/sifonado',
        silence.updatedGameData[0].isVanguardia === true &&
        !silence.updatedGameData[0].vanguardiaExcludedCategory &&
        eclipse.updatedGameData[0].isVanguardia === true &&
        !eclipse.updatedGameData[0].vanguardiaExcludedCategory &&
        ally.updatedGameData[3].isVanguardia === true &&
        ally.updatedGameData[3].isSiphoned === true);
}


console.log('\n== ARQUITECTO: EXCLUSIÓN TEMPORAL (decisión 2, 2026-12-15) ==');
{
    const catId = Object.keys(categories.CATEGORIES_DATA)
        .find(id => (categories.CATEGORIES_DATA[id]?.length ?? 0) >= 10);
    const words = categories.CATEGORIES_DATA[catId].map(w => w.civ);
    const history = persistence.emptyHistory();
    history.architectCooldownWords = words.slice(0, -1);
    const libre = words[words.length - 1];

    let okSel = true;
    for (let t = 0; t < 100; t++) {
        seedRng(41000 + t);
        const sel = wordSel.selectLexiconWord([catId], history, {});
        if (sel.wordPair.civ !== libre) okSel = false;
    }
    check('selección normal: lo ofrecido y no elegido no sale la ronda siguiente', okSel);
    check('puerta del Arquitecto: la exclusión cuenta en las palabras disponibles',
        wordSel.architectAvailableWordCount([catId], history, libre) === 0);

    // Con al menos 2 palabras libres, ninguna opción es de la exclusión
    // (con 1 sola libre la segunda opción no tendría alternativa y la
    // puerta del protocolo ya impediría que el Arquitecto saliera).
    history.architectCooldownWords = words.slice(0, -3);
    let okOpt = true;
    for (let t = 0; t < 50; t++) {
        seedRng(42000 + t);
        const opts = wordSel.generateArchitectOptions([catId], history, []);
        if (opts.some(o => history.architectCooldownWords.includes(o.wordPair.civ))) okOpt = false;
    }
    check('opciones del Arquitecto: tampoco reofrecen lo excluido si hay alternativa', okOpt);

    // Confirmar una ronda con Arquitecto deja la exclusión puesta;
    // confirmar la siguiente sin Arquitecto la caduca.
    seedRng(43000);
    const r = gameLogic.generateGameData({
        players: players(6), impostorCount: 1, useHintMode: true,
        useTrollMode: false, useArchitectMode: true, useOracleMode: false,
        useVanguardiaMode: false, useNexusMode: false, useRenunciaMode: false,
        useMagistradoMode: false, magistradoMinPlayers: 6, useSifonMode: false,
        usePrismaMode: false, usePrismaLiteMode: false, selectedCats: [],
        isPartyMode: false,
        memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
        categorySettings: { repetitionAvoidance: 'medium', rareBoost: false, rotationMode: false, favorites: [], explorerMode: false },
        history: persistence.emptyHistory(),
        debugOverrides: { forceArchitect: true },
    });
    const offered = ['OfrecidaA', 'OfrecidaB', r.pendingRound.wordPair.civ];
    const pending = { ...r.pendingRound, architectId: r.players.find(p => p.isArchitect)?.id ?? 'p0', architectOfferedWords: offered };
    const conf = transaction.confirmRound(persistence.emptyHistory(), pending, { gameData: r.players });
    check('al confirmar: exclusión = ofrecidas menos la elegida',
        JSON.stringify(conf.history.architectCooldownWords) === '["OfrecidaA","OfrecidaB"]',
        `cooldown=${conf.history.architectCooldownWords}`);
    const pending2 = { ...pending, id: pending.id + '-2', roundNumber: pending.roundNumber + 1, architectId: undefined, architectOfferedWords: [] };
    const conf2 = transaction.confirmRound(conf.history, pending2, { gameData: r.players });
    check('una ronda después sin Arquitecto: la exclusión caduca',
        conf2.history.architectCooldownWords.length === 0);
    // Poda de uso global: el límite declarado es exacto aunque la
    // palabra actual no esté entre las más usadas (auditoría externa).
    const bigHistory = persistence.emptyHistory();
    bigHistory.globalWordUsage = Object.fromEntries(
        Array.from({ length: 3005 }, (_, i) => [`x|palabra${i}`, 10000 - i]));
    const conf3 = transaction.confirmRound(bigHistory,
        { ...pending, id: pending.id + '-3', roundNumber: pending.roundNumber + 2 },
        { gameData: r.players });
    const usageKeys = Object.keys(conf3.history.globalWordUsage);
    check('poda globalWordUsage: nunca más de 3.000 y la actual se conserva',
        usageKeys.length <= 3000 &&
        usageKeys.some(k => k.endsWith('|' + pending.wordPair.civ)),
        `entradas=${usageKeys.length}`);
}


console.log('\n== PESO POR RACHA COMPRIMIDO (decisión 3, 2026-12-15) ==');
{
    const w = balance.streakWeight;
    check('curva de racha: 1 en 0, monótona y con asíntota 2,5',
        w(0) === 1 && w(1) > w(0) && w(4) > w(1) && w(15) > w(4) &&
        w(15) < 2.2 && w(1000) < 2.5,
        `s1=${w(1).toFixed(2)} s4=${w(4).toFixed(2)} s15=${w(15).toFixed(2)}`);

    // La ausencia del Oráculo ya no se simula con el diseño antiguo
    // (cualquier civil, fase previa nombrada): el diseño nuevo se
    // mide en el bloque ARQUITECTO/ORÁCULO EN ORDEN de abajo.
}


console.log('\n== ROTACIÓN + ARQUITECTO (decisión 4, 2026-12-15) ==');
{
    const cats = Object.keys(categories.CATEGORIES_DATA)
        .filter(id => (categories.CATEGORIES_DATA[id]?.length ?? 0) >= 10)
        .slice(0, 3);
    const history = persistence.emptyHistory();
    history.rotationIndex = 0;
    check('siguiente de rotación: la que toca tras la actual',
        wordSel.nextRotationCategory(cats, history, []) === cats[1] &&
        wordSel.nextRotationCategory(cats, { ...history, rotationIndex: 2 }, []) === cats[0] &&
        wordSel.nextRotationCategory([], history, []) === null);
    check('siguiente de rotación con favoritas: favoritas primero en el ciclo',
        wordSel.nextRotationCategory(cats, history, [cats[2]]) === cats[0]);

    // Las opciones del Arquitecto excluyendo la siguiente de rotación
    // nunca la ofrecen si quedan otras categorías.
    let ok = true;
    for (let t = 0; t < 100; t++) {
        seedRng(61000 + t);
        const next = wordSel.nextRotationCategory(cats, history, []);
        const opts = wordSel.generateArchitectOptions(cats, history, [], [next]);
        if (opts.some(o => o.categoryName === next)) ok = false;
    }
    check('opciones del Arquitecto: nunca la categoría siguiente de rotación', ok);
}


console.log('\n== PISTA COMPARTIDA POR RONDA (decisión 5, 2026-12-15) ==');
{
    let rounds = 0, distinct = 0;
    for (let t = 0; t < 200; t++) {
        seedRng(71000 + t);
        const r = gameLogic.generateGameData({
            players: players(8), impostorCount: 3, useHintMode: true,
            useTrollMode: false, useArchitectMode: false, useOracleMode: false,
            useVanguardiaMode: false, useNexusMode: false, useRenunciaMode: false,
            useMagistradoMode: false, magistradoMinPlayers: 6, useSifonMode: false,
            usePrismaMode: false, usePrismaLiteMode: false, selectedCats: [],
            isPartyMode: false,
            memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
            categorySettings: { repetitionAvoidance: 'medium', rareBoost: false, rotationMode: false, favorites: [], explorerMode: false },
            history: persistence.emptyHistory(),
        });
        if (r.isTrollEvent) continue;
        rounds++;
        const hints = new Set(r.players.filter(p => p.isImp).map(p => p.word));
        if (hints.size !== 1) distinct++;
    }
    check('todos los impostores comparten la misma pista de la ronda',
        rounds > 150 && distinct === 0, `${rounds} rondas, ${distinct} con pistas distintas`);

    // Al reaplicar la palabra del Arquitecto, también compartida.
    const pair = { civ: 'Perro', imp: 'Lobo', hints: ['h1', 'h2', 'h3'] };
    const ps = [true, true, false].map((isImp, i) => ({
        id: `p${i}`, name: `Jugador${i}`, avatarIdx: i, role: isImp ? 'Impostor' : 'Civil',
        word: 'x', realWord: 'Perro', isImp, category: 'x', areScore: 0,
        impostorProbability: 0, viewTime: 0,
    }));
    let okApply = true;
    for (let t = 0; t < 50; t++) {
        seedRng(72000 + t);
        const out = transaction.applyWordToGameData(ps, 'x', pair, { hintMode: true });
        if (out[0].word !== out[1].word) okApply = false;
    }
    check('Arquitecto reaplica la palabra con pista compartida', okApply);

    // Sobrecarga/Sifón sortean entre las 3 pistas (pickHints): la
    // tercera también sale (guarda explícita de la mitad ya hecha).
    const seen = new Set();
    for (let t = 0; t < 300; t++) {
        seedRng(73000 + t);
        wordSel.pickHints(pair, 2).forEach(h => seen.add(h));
    }
    check('pickHints sortea entre las 3 pistas del catálogo', seen.size === 3,
        `vistas=${[...seen].join(',')}`);
}


console.log('\n== ARQUITECTO PRIMER JUGADOR Y ORÁCULO PREVIO CON MARGEN (Jose, 2026-12-15) ==');
{
    // Tope anti-fuga del Arquitecto: la ausencia sube el prior del
    // primer jugador como máximo 4 puntos, en toda mesa.
    let capOk = true;
    for (let n = 3; n <= 12; n++) {
        for (let k = 1; k <= Math.min(3, n - 1); k++) {
            const q = balance.architectTriggerCap(n, k);
            const post = balance.architectAbsencePosterior(n, k, q);
            if (post > k / n + 0.0401 || q < 0 || q > 0.4) capOk = false;
            const hist = persistence.emptyHistory();
            hist.roundCounter = 20;
            hist.lastArchitectRound = 0;
            if (architectMod.architectTriggerProbability(hist, n, k) > q + 1e-9) capOk = false;
            hist.lastArchitectRound = 20;
            if (architectMod.architectTriggerProbability(hist, n, k) !== 0) capOk = false;
        }
    }
    check('Arquitecto: ausencia ambigua (posterior del 1.º ≤ prior + 4 puntos) y enfriamiento',
        capOk,
        `mesa6 q=${balance.architectTriggerCap(6, 1).toFixed(3)} posterior=${(balance.architectAbsencePosterior(6, 1, balance.architectTriggerCap(6, 1)) * 100).toFixed(1)}% prior=16,7%`);

    // Enumeración exacta del diseño del Oráculo (1 impostor, sin
    // exclusiones, rachas iguales): frecuencia, posterior si se
    // supiera el Oráculo y posterior si se supiera la ausencia.
    const oracleExact = (n) => {
        const joint = Array.from({ length: n }, () => Array(n).fill(0));
        const absent = Array(n).fill(0);
        for (let imp = 0; imp < n; imp++) {
            const elig = [];
            for (let o = 0; o < n; o++) {
                if (imp - o >= balance.ORACLE_MIN_DISTANCE) elig.push(o);
            }
            if (!elig.length) { absent[imp] = 1; continue; }
            const r = balance.oracleTriggerProbability(elig.length);
            absent[imp] = 1 - r;
            const tw = elig.reduce((s, o) => s + balance.oraclePositionWeight(o), 0);
            for (const o of elig) joint[imp][o] = r * balance.oraclePositionWeight(o) / tw;
        }
        const freq = joint.flat().reduce((a, b) => a + b, 0) / n;
        const absTot = absent.reduce((a, b) => a + b, 0) / n;
        const absEarly = ((absent[0] + absent[1]) / n) / absTot;
        let expMax = 0;
        for (let o = 0; o < n; o++) {
            const tot = joint.reduce((s, row) => s + row[o], 0) / n;
            if (!tot) continue;
            expMax += tot * Math.max(...joint.map(row => (row[o] / n) / tot));
        }
        return { freq, absEarly, expMax: expMax / freq };
    };
    const m6 = oracleExact(6);
    const m8 = oracleExact(8);
    check('Oráculo mesa de 6: frecuencia viva y fugas acotadas en el peor caso',
        m6.freq > 0.33 && m6.freq < 0.46 && m6.expMax < 0.40 && m6.absEarly < 0.60,
        `frecuencia=${(m6.freq * 100).toFixed(0)}% pos. más probable si se supiera=${(m6.expMax * 100).toFixed(0)}% P(imp en 2 primeras|ausencia)=${(m6.absEarly * 100).toFixed(0)}%`);
    check('Oráculo mesa de 8: frecuencia viva y fugas acotadas en el peor caso',
        m8.freq > 0.42 && m8.freq < 0.58 && m8.expMax < 0.28 && m8.absEarly < 0.52,
        `frecuencia=${(m8.freq * 100).toFixed(0)}% pos. más probable si se supiera=${(m8.expMax * 100).toFixed(0)}% P(imp en 2 primeras|ausencia)=${(m8.absEarly * 100).toFixed(0)}%`);

    // Generador real sembrado: invariantes y sesgo por posición.
    const cfgFor = (n, k, extra = {}) => ({
        players: players(n), impostorCount: k,
        useHintMode: true, useTrollMode: false,
        useArchitectMode: true, useOracleMode: true,
        useVanguardiaMode: false, useNexusMode: k > 1,
        useRenunciaMode: false, useMagistradoMode: false,
        magistradoMinPlayers: 6, useSifonMode: false,
        usePrismaMode: false, usePrismaLiteMode: false,
        selectedCats: [], isPartyMode: false,
        memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
        categorySettings: { repetitionAvoidance: 'medium', rareBoost: false, favorites: [], explorerMode: false },
        history: persistence.emptyHistory(),
        ...extra,
    });
    for (const [n, k] of [[4, 1], [6, 1], [6, 2], [8, 2], [10, 2]]) {
        seedRng(77000 + n * 100 + k);
        const rounds = 1500;
        let arch = 0, archBad = 0, oracle = 0, oracleBad = 0;
        let noArch = 0, noArchFirstImp = 0;
        const impByPos = Array(n).fill(0);
        for (let t = 0; t < rounds; t++) {
            const r = gameLogic.generateGameData(cfgFor(n, k));
            const archIdx = r.players.findIndex(p => p.isArchitect);
            if (archIdx >= 0) {
                arch++;
                if (archIdx !== 0 || r.players[0].isImp || r.players[0].isAlcalde) archBad++;
            } else {
                noArch++;
                if (r.players[0].isImp) noArchFirstImp++;
            }
            const oracleIdx = r.players.findIndex(p => p.isOracle);
            const firstImp = r.players.findIndex(p => p.isImp);
            if (oracleIdx >= 0) {
                oracle++;
                if (r.players[oracleIdx].isImp || firstImp - oracleIdx < 2 ||
                    oracleIdx === archIdx) oracleBad++;
            }
            r.players.forEach((p, i) => { if (p.isImp) impByPos[i]++; });
        }
        const prior = k / n;
        const absencePost = noArchFirstImp / noArch;
        const posRates = impByPos.map(c => c / rounds);
        const maxDev = Math.max(...posRates.map(rate => Math.abs(rate - prior)));
        check(`mesa ${n}/${k}: Arquitecto solo 1.º civil, Oráculo con margen, sin sesgo de posición`,
            archBad === 0 && oracleBad === 0 && arch > 0 && oracle > 0 &&
            absencePost <= prior + 0.07 && maxDev < 0.045,
            `arquitecto=${(arch / rounds * 100).toFixed(0)}% oráculo=${(oracle / rounds * 100).toFixed(0)}% P(1.º imp|sin Arq.)=${(absencePost * 100).toFixed(1)}% prior=${(prior * 100).toFixed(1)}% desv. máx. posición=${(maxDev * 100).toFixed(1)}pp`);
    }

    // Centinela: forzar Arquitecto no rompe la regla del primer jugador.
    seedRng(88001);
    const forcedImpFirst = gameLogic.generateGameData(cfgFor(6, 1, {
        debugOverrides: { forceArchitect: true, forceImpostorIds: ['p0'] },
    }));
    const forcedCivilFirst = gameLogic.generateGameData(cfgFor(6, 1, {
        debugOverrides: { forceArchitect: true, forceImpostorIds: ['p5'] },
    }));
    check('Centinela: Arquitecto forzado solo salta si el primer jugador es civil',
        !forcedImpFirst.players.some(p => p.isArchitect) &&
        forcedCivilFirst.players[0].isArchitect === true);
}

console.log('\n== DESCANSO DE IMPOSTORES (Jose, 2026-12-19) ==');
{
    // Historial realista: 20 sesiones, impostor anterior en
    // cuarentena, impostor de hace 2 rondas con racha 1.
    const restHistory = (n, k) => {
        const h = persistence.emptyHistory();
        for (let i = 0; i < n; i++) {
            const prev = i < k, two = i >= k && i < 2 * k;
            h.playerStats[`jugador${i}`] = {
                metrics: { totalSessions: 20, impostorRatio: k / n,
                    civilStreak: prev ? 0 : two ? 1 : 2,
                    quarantineRounds: prev ? 1 : 0 },
                categoryDNA: {},
                sequenceAnalytics: { roleSequence: prev ? [true, false, false]
                    : two ? [false, true, false] : [false, false, false],
                    lastImpostorPartners: [] },
            };
        }
        const names = players(n).map(p => p.name);
        // Orden real del historial: más reciente primero
        // (roundTransaction antepone). Los registros viejos del
        // final nombran a jugadores «frescos»: si el descanso
        // leyera el final del array en vez del principio, los
        // penalizaría a ellos y esta guarda caería.
        h.matchLogs = [
            { impostors: names.slice(0, k), isTroll: false },
            { impostors: names.slice(k, 2 * k), isTroll: false },
            { impostors: names.slice(2 * k, 3 * k), isTroll: false },
            { impostors: names.slice(3 * k, 4 * k), isTroll: false },
        ];
        return h;
    };
    const restCfg = (n, k, rest, extra = {}) => ({
        players: players(n), impostorCount: k, useHintMode: true,
        useTrollMode: false, useArchitectMode: false, useOracleMode: false,
        useVanguardiaMode: false, impostorRestMode: rest,
        useNexusMode: false, useRenunciaMode: false, useMagistradoMode: false,
        useSifonMode: false, usePrismaMode: false, usePrismaLiteMode: false,
        selectedCats: [], history: restHistory(n, k), ...extra,
    });
    const repeatRate = (n, k, rest) => {
        let two = 0; const T = 2000;
        for (let t = 0; t < T; t++) {
            seedRng(900000 + t);
            const r = gameLogic.generateGameData(restCfg(n, k, rest));
            if (r.players[k].isImp) two++;
        }
        return two / T;
    };
    const off61 = repeatRate(6, 1, false), on61 = repeatRate(6, 1, true);
    const off62 = repeatRate(6, 2, false), on62 = repeatRate(6, 2, true);
    check('descanso: repetir de hace 2 rondas cae ~a la mitad (6/1 y 6/2)',
        on61 < off61 * 0.75 && on62 < off62 * 0.75,
        `6/1 ${(off61 * 100).toFixed(1)}%→${(on61 * 100).toFixed(1)}% · 6/2 ${(off62 * 100).toFixed(1)}%→${(on62 * 100).toFixed(1)}%`);
    // Degradación: casi todos recientes → reparto completo igual.
    let degradedOk = true;
    for (let t = 0; t < 50; t++) {
        seedRng(910000 + t);
        const r = gameLogic.generateGameData(restCfg(4, 2, true));
        if (r.players.filter(p => p.isImp).length !== 2) degradedOk = false;
    }
    check('descanso: mesa casi toda reciente reparte sin bloquear', degradedOk);
    // Forzado Centinela y cuarentena intactos con el modo activo.
    seedRng(920001);
    const forced = gameLogic.generateGameData(restCfg(6, 1, true, {
        debugOverrides: { forceImpostorIds: ['p1'] },
    }));
    check('descanso: el forzado de Centinela manda igual',
        forced.players[1].isImp === true);
    // Ciego/Leteo rompen el patrón: el descanso no reintroduce la
    // memoria reciente que la ruptura quita. Sin cuarentena en la
    // mesa de prueba, Ciego es uniforme: el de hace 2 rondas sale
    // ~1/6 con descanso igual que sin él.
    const blindRate = (rest) => {
        let hits = 0; const T = 2000;
        for (let t = 0; t < T; t++) {
            seedRng(930000 + t);
            const cfg = restCfg(6, 1, rest, {
                debugOverrides: { forceBreakProtocol: 'blind' },
            });
            // Sin cuarentena: en Ciego solo ella pondera.
            Object.values(cfg.history.playerStats).forEach(v => {
                v.metrics.quarantineRounds = 0;
            });
            if (gameLogic.generateGameData(cfg).players[1].isImp) hits++;
        }
        return hits / T;
    };
    const blindOff = blindRate(false), blindOn = blindRate(true);
    check('descanso: no rompe Ciego (uniforme con y sin descanso)',
        Math.abs(blindOn - blindOff) < 0.03 && blindOn > 0.12,
        `sin ${(blindOff * 100).toFixed(1)}% · con ${(blindOn * 100).toFixed(1)}%`);
    // Ciego con 2 impostores: la penalización por compañero
    // anterior tampoco pondera el 2º sorteo (solo la cuarentena).
    // Jugador1 «fue compañero de todos»: si la sinergia aplicara,
    // saldría ~24 % en vez del 33 % uniforme en 6/2.
    let blindPairHits = 0; const BT = 3000;
    for (let t = 0; t < BT; t++) {
        seedRng(940000 + t);
        const cfg = restCfg(6, 2, false, {
            debugOverrides: { forceBreakProtocol: 'blind' },
        });
        Object.values(cfg.history.playerStats).forEach(v => {
            v.metrics.quarantineRounds = 0;
        });
        cfg.history.playerStats['jugador1'].sequenceAnalytics.lastImpostorPartners =
            ['jugador0', 'jugador2', 'jugador3', 'jugador4', 'jugador5'];
        if (gameLogic.generateGameData(cfg).players[1].isImp) blindPairHits++;
    }
    check('Ciego 6/2 uniforme pese a compañeros anteriores',
        Math.abs(blindPairHits / BT - 1 / 3) < 0.035,
        `${(blindPairHits / BT * 100).toFixed(1)}% (uniforme 33,3%)`);
}


console.log(failures === 0 ? '\nTodo OK.' : `\n${failures} comprobación(es) FALLO.`);
process.exit(failures === 0 ? 0 : 1);
