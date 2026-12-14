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

console.log(failures === 0 ? '\nTodo OK.' : `\n${failures} comprobación(es) FALLO.`);
process.exit(failures === 0 ? 0 : 1);
