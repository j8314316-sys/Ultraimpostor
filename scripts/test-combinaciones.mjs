#!/usr/bin/env node
/**
 * Protocolos en combinación (mañana 2026-12-14, bloque 2): invariantes
 * con semilla fija en mesas de 3, 4, 6, 10 y 20, multi-impostor,
 * decisiones aplicadas como en el hook y regresiones de los arreglos
 * del bloque (Magistrado probabilístico, Oráculo sin pistas,
 * Arquitecto+Explorador, puerta del Arquitecto, pista troll,
 * Fiesta sin camarero caducado). Reproducible: Math.random sembrado.
 */
import { readFileSync } from 'node:fs';
import { importTs, repoRoot } from './ts-loader.mjs';

const gameLogic = await importTs('utils/gameLogic.ts');
const transaction = await importTs('utils/roundTransaction.ts');
const persistence = await importTs('utils/persistence.ts');
const categories = await importTs('categories.ts');
// Catálogo diferido: estos tests ejercen pares canónicos.
await categories.loadCategoryCatalog();
const renunciaMod = await importTs('utils/protocols/renuncia.ts');
const sifonMod = await importTs('utils/protocols/sifon.ts');
const prismaMod = await importTs('utils/protocols/prisma.ts');
const wordSel = await importTs('utils/lexicon/wordSelection.ts');
const party = await importTs('utils/partyLogic.ts');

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
const seedRng = s => { Math.random = mulberry32(s); };
const players = n => Array.from({ length: n }, (_, i) => ({
    id: `p${i}`, name: `Jugador${i}`, avatarIdx: i % 12,
}));
const base = {
    impostorCount: 1, useHintMode: true, useTrollMode: false,
    useArchitectMode: false, useOracleMode: false, useVanguardiaMode: false,
    useNexusMode: false, useRenunciaMode: false, useMagistradoMode: false,
    magistradoMinPlayers: 6, useSifonMode: false, usePrismaMode: false,
    usePrismaLiteMode: false, selectedCats: [], isPartyMode: false,
    memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
    categorySettings: { repetitionAvoidance: 'medium', rareBoost: false, rotationMode: false, favorites: [], explorerMode: false },
};
const cfg = (n, history, extra = {}) => ({ ...base, players: players(n), history, ...extra });
const confirm = (history, r, gameData = r.players, pending = r.pendingRound) =>
    transaction.confirmRound(history, pending, {
        gameData, renunciaData: r.renunciaData, sifonData: r.sifonData,
        prismaData: r.prismaData, magistradoData: r.magistradoData,
    }).history;

console.log('\n== BARRIDO SEMBRADO: MESAS × COMBOS ==');
{
    const combos = [
        ['todo pistas', { useArchitectMode: true, useOracleMode: true, useVanguardiaMode: true, useNexusMode: true, useRenunciaMode: true, useMagistradoMode: true, useSifonMode: true, usePrismaMode: true, useTrollMode: true }],
        ['todo+fiesta+memoria', { useArchitectMode: true, useOracleMode: true, useVanguardiaMode: true, useNexusMode: true, useRenunciaMode: true, useMagistradoMode: true, useSifonMode: true, usePrismaLiteMode: true, useTrollMode: true, isPartyMode: true, memoryModeConfig: { enabled: true, difficulty: 'hard', displayTime: 7, wordCount: 5, highlightIntensity: 0.2 } }],
        ['sin pistas', { useHintMode: false, useArchitectMode: true, useOracleMode: true, useVanguardiaMode: true, useNexusMode: true, useRenunciaMode: true, useMagistradoMode: true, useSifonMode: true, usePrismaMode: true }],
    ];
    const problems = [];
    let rounds = 0;
    for (const [name, extra] of combos) {
        for (const n of [3, 4, 6, 10, 20]) {
            for (const imp of [1, 2, 3, 5]) {
                if (imp >= n) continue;
                seedRng(1000 + n * 100 + imp * 17 + name.length);
                let history = persistence.emptyHistory();
                history.roundCounter = 12;
                for (let round = 0; round < 25; round++) {
                    const r = gameLogic.generateGameData(cfg(n, history, { ...extra, impostorCount: imp }));
                    rounds++;
                    const ps = r.players;
                    const imps = ps.filter(p => p.isImp);
                    if (ps.some((p, i) => p.id !== `p${i}`)) problems.push(`orden ${name} n=${n}`);
                    if (!r.isTrollEvent && imps.length !== imp) problems.push(`impostores ${name} n=${n} imp=${imp}`);
                    if (r.renunciaData && r.sifonData) problems.push('renuncia+sifón');
                    if (r.prismaData && imps.length !== 1) problems.push('prisma multi');
                    for (const p of ps) {
                        if (!p.isImp && p.word !== p.realWord) problems.push(`civil palabra ${name}`);
                        if (p.isImp && p.word === p.realWord) problems.push(`impostor palabra ${name}`);
                        if ((p.isAlcalde || p.isArchitect || p.isOracle) && p.isImp) problems.push(`especial impostor ${name}`);
                        const expectNexus = (!r.isTrollEvent && extra.useNexusMode && imps.length > 1 && p.isImp)
                            ? imps.filter(q => q.id !== p.id).map(q => q.name).sort().join() : '';
                        if ([...(p.nexusPartners || [])].sort().join() !== expectNexus) problems.push(`nexus ${name} n=${n}`);
                        if (extra.memoryModeConfig?.enabled) {
                            const mw = p.memoryWords || [];
                            if (!p.isImp && mw[p.memoryCorrectIndex] !== p.realWord) problems.push('memoria civil');
                            if (p.isImp && mw.includes(p.realWord)) problems.push('memoria impostor con real');
                        }
                    }
                    if (ps.some(p => p.isOracle) && !r.oracleSetup && !r.isTrollEvent) {
                        problems.push('oráculo sin setup');
                    }
                    history = confirm(history, r);
                }
            }
        }
    }
    check(`invariantes en ${rounds} rondas sembradas`, problems.length === 0,
        [...new Set(problems)].slice(0, 4).join('; '));
}

console.log('\n== DECISIONES APLICADAS (como el hook) ==');
{
    const problems = [];
    // Renuncia: receptor hereda solo la pista del Oráculo, no la extra de Vanguardia
    seedRng(50001);
    let renunciaChecked = 0;
    for (let trial = 0; trial < 80 && renunciaChecked < 5; trial++) {
        const r = gameLogic.generateGameData(cfg(8, persistence.emptyHistory(), {
            impostorCount: 2, useNexusMode: true, useVanguardiaMode: true,
            debugOverrides: { forceRenuncia: true },
        }));
        if (!r.renunciaData) continue;
        const candIdx = r.players.findIndex(p => p.id === r.renunciaData.candidatePlayerId);
        const ps = r.players.map(p => p.id === r.renunciaData.candidatePlayerId
            ? { ...p, isVanguardia: true, oracleChosen: true, oracleTriggered: true, word: 'PISTAS: horno | queso' }
            : p);
        const res = renunciaMod.applyRenunciaDecision('transfer', ps, r.renunciaData,
            r.wordPair, {}, true, candIdx, undefined, undefined);
        const recv = res.updatedGameData.find(p => p.id === res.updatedRenunciaData.transferredToId);
        renunciaChecked++;
        if (!recv?.isImp || recv.word !== 'PISTA: horno' || recv.isVanguardia) {
            problems.push(`receptor renuncia: ${recv?.word} vang=${recv?.isVanguardia}`);
        }
    }
    check('Renuncia+Vanguardia+Oráculo: receptor con una sola pista',
        renunciaChecked > 0 && problems.length === 0, problems.join('; '));

    // Auditoría 3: Renuncia forzada con Nexus no puede caer en un
    // impostor que otro ya vio como aliado en su carta.
    let nexusForced = 0, nexusBad = 0;
    for (let trial = 0; trial < 200; trial++) {
        seedRng(61000 + trial);
        const r = gameLogic.generateGameData(cfg(8, persistence.emptyHistory(), {
            impostorCount: 2, useNexusMode: true,
            debugOverrides: { forceRenuncia: true },
        }));
        if (!r.renunciaData) continue;
        nexusForced++;
        const firstImp = r.players.find(p => p.isImp);
        if (r.renunciaData.candidatePlayerId !== firstImp.id) nexusBad++;
        // Tras transferir, ningún aliado mostrado a un impostor
        // anterior puede dejar de ser impostor en el estado final.
        const candIdx = r.players.findIndex(p => p.id === r.renunciaData.candidatePlayerId);
        const res = renunciaMod.applyRenunciaDecision('transfer', r.players, r.renunciaData,
            r.wordPair, {}, true, candIdx, undefined, undefined);
        const finalImps = new Set(res.updatedGameData.filter(p => p.isImp).map(p => p.name));
        for (const p of r.players.slice(0, candIdx)) {
            if (p.isImp && (p.nexusPartners || []).some(n => !finalImps.has(n))) nexusBad++;
        }
    }
    check(`Renuncia forzada+Nexus: candidato primer impostor (${nexusForced} rondas)`,
        nexusForced > 20 && nexusBad === 0, `mal=${nexusBad}`);

    // Sifón cascada integridad cierra; filtración solo a civiles posteriores
    let sifonProblems = 0, sifonRounds = 0;
    for (const imp of [2, 3, 5]) {
        for (let trial = 0; trial < 30; trial++) {
            seedRng(70000 + imp * 100 + trial);
            const r = gameLogic.generateGameData(cfg(10, persistence.emptyHistory(), {
                impostorCount: imp, debugOverrides: { forceSifon: true },
            }));
            if (!r.sifonData) continue;
            sifonRounds++;
            let ps = r.players, sd = r.sifonData, guard = 0;
            while (sd.decision === 'pending' && guard++ < 10) {
                const res = sifonMod.applySifonDecision('integrity', ps, sd, r.wordPair, sd.activePlayerId);
                ps = res.updatedGameData; sd = res.updatedSifonData;
            }
            if (guard >= 10 || ps.filter(p => p.isImp).length !== imp) sifonProblems++;
            const activeIdx = r.players.findIndex(p => p.id === r.sifonData.activePlayerId);
            const res = sifonMod.applySifonDecision('sifon', r.players, r.sifonData, r.wordPair, r.sifonData.activePlayerId);
            if (res.updatedGameData.some((p, i) => p.leakedSifonHints && (p.isImp || i <= activeIdx))) sifonProblems++;
            // Decisión 2026-12-15: el primer civil tras el sifonador
            // nunca recibe; sin otro civil posterior no hay filtración.
            const civAfter = r.players.filter((p, i) => !p.isImp && i > activeIdx);
            const leakedSifon = res.updatedGameData.filter(p => p.leakedSifonHints?.length);
            if (civAfter.length >= 2 && leakedSifon.length !== civAfter.length - 1) sifonProblems++;
            if (civAfter.length < 2 && leakedSifon.length !== 0) sifonProblems++;
            if (leakedSifon.some(p => p.id === civAfter[0]?.id)) sifonProblems++;
        }
    }
    check(`Sifón cascada y filtración (${sifonRounds} rondas)`, sifonProblems === 0);

    // Prisma Lite: exactamente un testigo posterior en sobrecarga
    let prismaProblems = 0, prismaRounds = 0;
    for (let trial = 0; trial < 80; trial++) {
        seedRng(90000 + trial);
        const r = gameLogic.generateGameData(cfg(6, persistence.emptyHistory(), {
            impostorCount: 1, debugOverrides: { forcePrismaLite: true },
        }));
        if (!r.prismaData) continue;
        const idx = r.players.findIndex(p => p.id === r.prismaData.activePlayerId);
        if (idx === 5) continue; // force debug puede caer último; la elegibilidad real lo impide
        prismaRounds++;
        const res = prismaMod.applyPrismaDecision('overload', r.players, r.prismaData,
            r.wordPair, {}, r.designatedStarter, 0, [], r.prismaData.activePlayerId);
        const leaked = res.updatedGameData.filter(p => p.leakedPrismaHints?.length);
        // Decisión 2026-12-15: testigo nunca el inmediato; si es el
        // único civil posterior, esa ronda no hay testigo.
        const civAfter = r.players.filter((p, i) => !p.isImp && i > idx);
        if (civAfter.length >= 2 && leaked.length !== 1) prismaProblems++;
        if (civAfter.length < 2 && leaked.length !== 0) prismaProblems++;
        if (leaked.some(p => p.id === civAfter[0]?.id)) prismaProblems++;
    }
    check(`Prisma Lite un testigo no inmediato (${prismaRounds} rondas)`, prismaProblems === 0);
}

console.log('\n== MAGISTRADO PROBABILÍSTICO ==');
{
    seedRng(424242);
    let present = 0, absent = 0, badAlcalde = 0;
    for (let i = 0; i < 400; i++) {
        const r = gameLogic.generateGameData(cfg(8, persistence.emptyHistory(), {
            impostorCount: 2, useMagistradoMode: true,
        }));
        if (r.magistradoData) {
            present++;
            const alcalde = r.players.find(p => p.id === r.magistradoData.alcaldePlayerId);
            if (!alcalde || alcalde.isImp || !alcalde.isAlcalde) badAlcalde++;
        } else absent++;
    }
    check('Magistrado anuncia en la mayoría pero no siempre (ausencia ambigua)',
        present > 280 && absent > 20 && badAlcalde === 0,
        `presente=${present}/400 ausente=${absent}`);
}

console.log('\n== ORÁCULO Y ARQUITECTO CON CATEGORÍAS PROPIAS ==');
{
    categories.registerUserCategories([
        { id: 'custom:sinpistas', name: 'SinPistas', pairs: [
            { civ: 'ALFA', imp: 'BETA' },
            { civ: 'GAMMA', imp: 'DELTA', hints: ['griega', 'letra', 'tercera'] },
            { civ: 'ZETA', imp: 'ETA', hints: ['griega', 'letra', 'sexta'] },
        ], createdAt: 1, updatedAt: 1 },
        { id: 'custom:mini', name: 'Mini', pairs: [
            { civ: 'tortilla', imp: 'revuelto', hint: 'huevo' },
        ], createdAt: 1, updatedAt: 1 },
    ]);
    let oracleRounds = 0, oracleNoSetup = 0, archOracle = 0, archOracleNoSetup = 0;
    for (let trial = 0; trial < 200; trial++) {
        seedRng(28000 + trial);
        const r = gameLogic.generateGameData(cfg(6, persistence.emptyHistory(), {
            selectedCats: ['custom:sinpistas'], useArchitectMode: true, useOracleMode: true,
            debugOverrides: { forceArchitect: true },
        }));
        if (r.players.some(p => p.isOracle)) {
            oracleRounds++;
            if (!r.oracleSetup) oracleNoSetup++;
            if (r.isArchitectTriggered) {
                archOracle++;
                if (!r.oracleSetup) archOracleNoSetup++;
            }
        }
    }
    check('Oráculo siempre con setup previo, también sin pistas y con Arquitecto',
        oracleRounds > 50 && oracleNoSetup === 0 && archOracleNoSetup === 0,
        `oráculo=${oracleRounds} conArquitecto=${archOracle}`);

    // Puerta Arquitecto: categoría de 1 par no dispara ni forzado
    seedRng(31337);
    const mini = gameLogic.generateGameData(cfg(5, persistence.emptyHistory(), {
        selectedCats: ['custom:mini'], useArchitectMode: true,
        debugOverrides: { forceArchitect: true },
    }));
    check('Arquitecto no sale con una sola palabra disponible', !mini.isArchitectTriggered);

    // Pista troll nunca es la palabra real (civ = pista troll)
    let trollEq = 0, trollCards = 0;
    for (let trial = 0; trial < 200; trial++) {
        seedRng(21000 + trial);
        const r = gameLogic.generateGameData(cfg(6, persistence.emptyHistory(), {
            selectedCats: ['custom:mini'], debugOverrides: { forceTroll: 'espejo_total' },
        }));
        for (const p of r.players) {
            trollCards++;
            if (p.word.replace(/^PISTA:\s*/, '').toLowerCase() === p.realWord.toLowerCase()) trollEq++;
        }
    }
    check('pista Troll nunca es la palabra real', trollEq === 0, `${trollCards} cartas`);
    categories.registerUserCategories([]);
}

console.log('\n== ARQUITECTO + EXPLORADOR / ROTACIÓN ==');
{
    seedRng(2024);
    const cats = categories.CATEGORY_IDS.slice(0, 6);
    let history = persistence.emptyHistory();
    const played = [];
    for (let i = 0; i < 6; i++) {
        const r = gameLogic.generateGameData(cfg(6, history, {
            selectedCats: cats, useArchitectMode: true,
            debugOverrides: { forceArchitect: true },
            categorySettings: { repetitionAvoidance: 'medium', rareBoost: false, rotationMode: false, favorites: [], explorerMode: true },
        }));
        const options = wordSel.generateArchitectOptions(cats, history,
            [r.wordPair.civ], history.explorerDeck || []);
        const sel = options[0];
        const gd = transaction.applyWordToGameData(r.players, sel.categoryName, sel.wordPair, { hintMode: true });
        const pending = { ...r.pendingRound, categoryId: sel.categoryName, wordPair: sel.wordPair, architectOptions: null };
        played.push(sel.categoryName);
        history = confirm(history, r, gd, pending);
    }
    check('Explorador+Arquitecto: ciclo de 6 sin repetir categoría jugada',
        new Set(played).size === 6, played.join(','));
    check('deck marca las categorías jugadas',
        [...(history.explorerDeck || [])].sort().join() === [...played].sort().join(),
        JSON.stringify(history.explorerDeck));

    // Rotación+Explorador: el deck no acumula duplicados
    seedRng(556);
    const cats4 = categories.CATEGORY_IDS.slice(0, 4);
    let h2 = persistence.emptyHistory();
    for (let i = 0; i < 10; i++) {
        const r = gameLogic.generateGameData(cfg(6, h2, {
            selectedCats: cats4,
            categorySettings: { repetitionAvoidance: 'medium', rareBoost: false, rotationMode: true, favorites: [], explorerMode: true },
        }));
        h2 = confirm(h2, r);
    }
    check('Rotación+Explorador: deck intacto (manda Rotación)',
        (h2.explorerDeck || []).length === 0, JSON.stringify(h2.explorerDeck));

    // Opciones Arquitecto: fallback respeta excluidas si hay alternativa
    let reoffered = 0;
    for (let trial = 0; trial < 100; trial++) {
        seedRng(6000 + trial);
        const history3 = persistence.emptyHistory();
        const first = wordSel.generateArchitectOptions([], history3, []);
        const offered = first.map(o => o.wordPair.civ);
        const second = wordSel.generateArchitectOptions([], history3, offered);
        if (second.some(o => offered.includes(o.wordPair.civ))) reoffered++;
        if (second[0].wordPair.civ === second[1].wordPair.civ) reoffered++;
    }
    check('opciones Arquitecto no reofrecen ni duplican con pool amplio', reoffered === 0);
}

console.log('\n== FIESTA: SECRETO Y CAMARERO NO CADUCADO ==');
{
    seedRng(2468);
    const state = {
        players: players(6),
        // Camarero de la ronda anterior que ya no está en la mesa:
        // si setup lo nombra, es el dato caducado, no un objetivo.
        gameData: players(6).map((p, i) => ({
            ...p, name: i === 2 ? 'ExCamarero' : p.name,
            partyRole: i === 2 ? 'bartender' : 'civil', isImp: i === 0,
            word: 'X', realWord: 'X', role: 'Civil', category: 'x',
            areScore: 0, impostorProbability: 0, viewTime: 0,
        })),
        currentPlayerIndex: 0,
        settings: { partyMode: true, partyAlcoholFree: false, partyIntensity: 'auto', selectedCategories: [] },
        partyState: { sessionPartyRounds: 3 },
    };
    let stale = 0, leaks = 0;
    const bags = new Map();
    for (let i = 0; i < 200; i++) {
        const msg = party.getPartyMessage('setup', state, 80, undefined, { rng: Math.random, bags });
        if (msg.includes('ExCamarero')) stale++;
    }
    for (const phase of ['revealing', 'results']) {
        for (let i = 0; i < 300; i++) {
            const msg = party.getPartyMessage(phase, state, 80, 1, { rng: Math.random, bags: new Map() });
            if (/impostor/i.test(msg)) leaks++;
            if (phase === 'revealing' && /Camarero|VIP|Bufón|Cronista|Anfitrión|Alguacil/i.test(msg)) leaks++;
        }
    }
    check('setup Fiesta no nombra al Camarero de la ronda anterior', stale === 0);
    check('revelado/resultados Fiesta no nombran «impostor» ni roles en revelado', leaks === 0);
}

console.log('\n== CUARENTENA Y ENFRIAMIENTO PANDORA ==');
{
    seedRng(31060);
    let history = persistence.emptyHistory();
    history.roundCounter = 20;
    let prevImps = new Set(), repeats = 0, lastTroll = -99, coolingViolations = 0;
    for (let i = 0; i < 300; i++) {
        const r = gameLogic.generateGameData(cfg(6, history, { impostorCount: 2, useTrollMode: true }));
        if (r.isTrollEvent) {
            if (i - lastTroll <= 2) coolingViolations++;
            lastTroll = i;
        } else {
            const imps = new Set(r.players.filter(p => p.isImp).map(p => p.id));
            if ([...imps].some(id => prevImps.has(id))) repeats++;
            prevImps = imps;
        }
        history = confirm(history, r);
    }
    check('cuarentena: ningún impostor repite a la siguiente (6/2)', repeats === 0);
    check('Pandora descansa al menos dos rondas tras un Troll', coolingViolations === 0);
}

console.log('\n== TEXTOS QUE NO MIENTEN (guardas estáticas) ==');
{
    const read = rel => readFileSync(`${repoRoot}/${rel}`, 'utf8');
    const setup = read('components/views/SetupView.tsx');
    check('setup Troll no promete Nexus en ronda Troll',
        !setup.includes('quedan Fiesta, Memoria, Nexus'));
    check('setup Magistrado exige también 3 civiles',
        setup.includes('Requiere al menos 3 civiles'));
    const sifonView = read('components/SifonDecisionView.tsx');
    check('Sifón Integridad según siguiente candidato real',
        sifonView.includes('hasNextCandidate'));
    check('Sifón/Prisma honestos con 0 pistas',
        sifonView.includes('Esta categoría no tiene pistas') &&
        read('components/PrismaDecisionView.tsx').includes('Sin pista que ganar'));
    check('Memoria avisa del rol transferido',
        read('components/MemoryRevealCard.tsx').includes('Rol transferido'));
    const manual = read('components/manual/manualData.ts');
    check('manual sin «sorteados sin repetir» ni distractores siempre de la categoría',
        !manual.includes('sorteados sin repetir') &&
        !manual.includes('entre distractores de la misma categoría'));
    // Textos veraces tras los bloques de la mañana (extra 2): la cifra
    // del Magistrado, Solo favoritas y la carta con lector están en el
    // manual (y por tanto en su buscador, que indexa todo el contenido).
    check('manual documenta Magistrado 85 %, Solo favoritas y lector de pantalla',
        manual.includes('85 %') &&
        manual.includes('Solo favoritas') &&
        manual.includes('lector de pantalla') &&
        manual.includes('TalkBack'));
    const settingsUtils = read('components/settings/settingsUtils.ts');
    check('buscador de ajustes encuentra favoritas y lector',
        settingsUtils.includes('favoritas') &&
        settingsUtils.includes('lector talkback'));
    // Coherencia entre bloques (extra 6): Renuncia sin cuarentena y
    // tope de XP documentados donde la mesa los lee, y README al día
    // con lo cambiado el 2026-12-14 (sin la cifra de bundle antigua
    // ni el «mantener Enter/Espacio» que el bloque 4 sustituyó).
    check('manual documenta Renuncia fuera de cuarentena y tope de 4 protocolos XP',
        manual.includes('fuera de la cuarentena') &&
        manual.includes('hasta 4 protocolos por ronda'));
    check('setup y onboarding dan la cifra del Magistrado (85 %)',
        setup.includes('85 % de las rondas elegibles') &&
        read('utils/onboarding.ts').includes('85 % de las rondas elegibles'));
    const readme = read('README.md');
    check('README coherente: 2.991 pares, favoritas, instalar, lector, scripts nuevos',
        readme.includes('2.991 pares') &&
        readme.includes('Solo favoritas') &&
        readme.includes('Instalar Entrevelo') &&
        readme.includes('lector de pantalla') &&
        readme.includes('test:seguridad') &&
        !readme.includes('mantener Enter/Espacio') &&
        !readme.includes('tercera oleada'));
}

// --- Centinela: impostores forzados (reparto de un solo uso) ---
{
    let ok = true;
    for (let seed = 1; seed <= 30; seed++) {
        seedRng(seed * 7919);
        const r = gameLogic.generateGameData(cfg(6, persistence.emptyHistory(), {
            impostorCount: 2,
            debugOverrides: { forceImpostorIds: ['p3'] },
        }));
        const imps = r.players.filter(p => p.isImp);
        if (imps.length !== 2 || !imps.some(p => p.id === 'p3')) ok = false;
        if (r.players.some((p, i) => p.id !== `p${i}`)) ok = false;
    }
    check('centinela: el impostor forzado siempre entra y el resto se sortea', ok);

    seedRng(4242);
    const capped = gameLogic.generateGameData(cfg(6, persistence.emptyHistory(), {
        impostorCount: 1,
        debugOverrides: { forceImpostorIds: ['p1', 'p2', 'p2', 'fantasma'] },
    }));
    check('centinela: forzados acotados al nº de impostores, sin duplicados ni fantasmas',
        capped.players.filter(p => p.isImp).length === 1 &&
        capped.players.find(p => p.isImp).id === 'p1');

    seedRng(99);
    const troll = gameLogic.generateGameData(cfg(6, persistence.emptyHistory(), {
        impostorCount: 1,
        debugOverrides: { forceTroll: 'falsa_alarma', forceImpostorIds: ['p0'] },
    }));
    check('centinela: en ronda Troll manda el escenario, no el reparto forzado',
        troll.isTrollEvent && troll.players.every(p => !p.isImp));
}

if (failures > 0) {
    console.log(`\nCombinaciones: ${failures} FALLOS`);
    process.exit(1);
}
console.log('\nCombinaciones OK.');
