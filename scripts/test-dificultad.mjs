#!/usr/bin/env node
/**
 * Dificultad de la palabra (Jose, 2026-12-19): guardas con cálculo
 * sobre el catálogo real y simulación sembrada del Automático.
 * Diseño y cifras en docs/DIFICULTAD-PALABRA.md.
 */
import { readFileSync } from 'node:fs';
import { importTs, repoRoot } from './ts-loader.mjs';
import { join } from 'node:path';

const categories = await importTs('categories.ts');
await categories.loadCategoryCatalog();
const difficulty = await importTs('utils/lexicon/wordDifficulty.ts');
const selection = await importTs('utils/lexicon/wordSelection.ts');
const persistence = await importTs('utils/persistence.ts');

let failures = 0;
const check = (name, cond, detail = '') => {
    console.log(`  ${cond ? 'OK  ' : 'FALLO'} ${name}${detail ? ` (${detail})` : ''}`);
    if (!cond) failures++;
};

console.log('== DIFICULTAD DE LA PALABRA ==');

const data = categories.CATEGORIES_DATA;
const names = categories.CATEGORY_NAMES;
const freq = difficulty.globalHintFrequency(data);

// --- Distribución sobre el catálogo entero ---
const totals = { easy: 0, normal: 0, hard: 0 };
let pairs = 0;
let categoriesWithAllLevels = 0;
let worstShareDeviation = 0;
const byCategory = {};
for (const [id, words] of Object.entries(data)) {
    const levels = difficulty.classifyCategoryWords(words, freq);
    const counts = { easy: 0, normal: 0, hard: 0 };
    for (const info of levels.values()) counts[info.level]++;
    byCategory[names[id]] = { words, levels, counts };
    pairs += words.length;
    for (const level of ['easy', 'normal', 'hard']) {
        totals[level] += counts[level];
        worstShareDeviation = Math.max(
            worstShareDeviation, Math.abs(counts[level] / words.length - 1 / 3));
    }
    if (counts.easy > 0 && counts.normal > 0 && counts.hard > 0) {
        categoriesWithAllLevels++;
    }
}
check('catálogo completo clasificado', pairs === 2991 && Object.keys(data).length === 52,
    `${pairs} pares, ${Object.keys(data).length} categorías`);
check('toda categoría tiene los tres niveles', categoriesWithAllLevels === 52);
check('terciles dentro de cada categoría (desviación ≤ redondeo, < 3 puntos)',
    worstShareDeviation < 0.03, `máx ${(worstShareDeviation * 100).toFixed(1)} pp`);
check('distribución global ~33/33/33',
    ['easy', 'normal', 'hard'].every(level =>
        Math.abs(totals[level] / pairs - 1 / 3) < 0.01),
    `F${totals.easy} N${totals.normal} D${totals.hard}`);

// --- Ejemplos que la mesa esperaría ---
const levelOf = (category, civ) => byCategory[category].levels.get(civ)?.level;
const scoreOf = (category, civ) => byCategory[category].levels.get(civ)?.score;
check('«Azul» fácil y «Hexágono» difícil en Colores',
    levelOf('Colores y Formas', 'Azul') === 'easy' &&
    levelOf('Colores y Formas', 'Hexágono') === 'hard');
check('«Móvil» más fácil que «Destornillador» en Objetos',
    scoreOf('Objetos Cotidianos', 'Móvil') < scoreOf('Objetos Cotidianos', 'Destornillador') &&
    levelOf('Objetos Cotidianos', 'Destornillador') === 'hard');
check('«Perro» y «Gato» no son difíciles en Animales',
    levelOf('Animales', 'Perro') !== 'hard' && levelOf('Animales', 'Gato') !== 'hard');
check('«Oro» más fácil que «Nitrógeno» en Elementos',
    scoreOf('Elementos Químicos', 'Oro') < scoreOf('Elementos Químicos', 'Nitrógeno'));
check('«Utilitarismo» difícil y «Razón» no en Filosofía',
    levelOf('Filosofía', 'Utilitarismo') === 'hard' &&
    levelOf('Filosofía', 'Razón') !== 'hard');
check('determinista: reclasificar da lo mismo',
    JSON.stringify([...difficulty.classifyCategoryWords(data[Object.keys(data)[0]], freq)])
    === JSON.stringify([...difficulty.classifyCategoryWords(data[Object.keys(data)[0]], freq)]));

// --- Caché de frecuencias: editar sin cambiar el total invalida ---
{
    const mk = hint => ({
        propia: [
            { civ: 'Uno', imp: 'Dos', hint, hints: [hint] },
            { civ: 'Tres', imp: 'Cuatro', hint: 'Común', hints: ['Común'] },
        ],
    });
    const before = difficulty.globalHintFrequency(mk('Vieja'));
    const after = difficulty.globalHintFrequency(mk('Nueva'));
    check('editar una pista sin cambiar el nº de pares refresca la frecuencia',
        before.get('vieja') === 1 && !before.has('nueva') &&
        after.get('nueva') === 1 && !after.has('vieja'));
    check('sin cambios, la caché devuelve el mismo mapa',
        difficulty.globalHintFrequency(mk('Nueva')) === after);
    // Restaurar la caché al catálogo real para el resto de guardas.
    difficulty.globalHintFrequency(data);
}

// --- Categoría pequeña: sin señal, todo normal ---
const tiny = difficulty.classifyCategoryWords(
    [{ civ: 'Uno', imp: 'Dos', hints: ['Número'] },
     { civ: 'Tres', imp: 'Cuatro', hints: [] }],
    freq
);
check('categoría de <6 palabras: todo normal (degradación honesta)',
    [...tiny.values()].every(info => info.level === 'normal'));

// --- Defecto idéntico a hoy ---
check('sin objetivo el multiplicador es 1 en los tres niveles',
    ['easy', 'normal', 'hard'].every(level =>
        difficulty.difficultyWeightMultiplier(null, level) === 1));
const emptyHistory = {
    roundCounter: 0, lastWords: [], lastCategories: [], globalWordUsage: {},
    playerStats: {}, lastTrollRound: 0, lastArchitectRound: 0,
    lastStartingPlayers: [], lastBartenders: [], pastImpostorIds: [],
    paranoiaLevel: 0, coolingDownRounds: 0, lastBreakProtocol: null,
    matchLogs: [],
};
check('Normal resuelve a sin objetivo (como siempre)',
    difficulty.resolveDifficultyTarget('normal', {
        history: emptyHistory, playerCount: 6, impostorCount: 1,
        hintMode: true, infoProtocolCount: 0,
    }) === null);
const hookSource = readFileSync(join(repoRoot, 'hooks/useGameState.ts'), 'utf8');
check('defecto de fábrica: wordDifficulty normal',
    /wordDifficulty: 'normal'/.test(hookSource));

// --- Ponderación suave medida en selección real ---
const objetosId = Object.keys(data).find(id => names[id] === 'Objetos Cotidianos');
const sampleLevels = (target, rounds = 4000) => {
    const counts = { easy: 0, normal: 0, hard: 0 };
    for (let i = 0; i < rounds; i++) {
        const picked = selection.selectLexiconWord(
            [objetosId], emptyHistory, { difficultyTarget: target });
        counts[picked.wordDifficulty.level]++;
    }
    return counts;
};
const hardSample = sampleLevels('hard');
const nullSample = sampleLevels(null);
check('objetivo Difícil: ~84 % difícil, sin cerrar la puerta',
    hardSample.hard / 4000 > 0.78 && hardSample.hard / 4000 < 0.90 &&
    hardSample.easy > 0,
    `D${(hardSample.hard / 40).toFixed(1)}% N${(hardSample.normal / 40).toFixed(1)}% F${(hardSample.easy / 40).toFixed(1)}%`);
check('sin objetivo: terciles ~33/33/33 (distribución de siempre)',
    ['easy', 'normal', 'hard'].every(level =>
        Math.abs(nullSample[level] / 4000 - 1 / 3) < 0.04),
    `F${(nullSample.easy / 40).toFixed(1)}% N${(nullSample.normal / 40).toFixed(1)}% D${(nullSample.hard / 40).toFixed(1)}%`);

// --- Degradación: nivel agotado no bloquea ni repite forzado ---
const objetosLevels = byCategory['Objetos Cotidianos'].levels;
const burnedExceptEasy = [...objetosLevels.entries()]
    .filter(([, info]) => info.level !== 'easy').map(([civ]) => civ);
const exhaustedHistory = {
    ...emptyHistory,
    categoryExhaustion: {
        [objetosId]: {
            usedWords: burnedExceptEasy,
            totalWords: data[objetosId].length,
            lastReset: 0, cycleCount: 0,
        },
    },
};
let degradedOk = true;
for (let i = 0; i < 200; i++) {
    const picked = selection.selectLexiconWord(
        [objetosId], exhaustedHistory, { difficultyTarget: 'hard' });
    if (picked.wordDifficulty.level !== 'easy') degradedOk = false;
}
check('sin palabras del nivel (quemadas): degrada a lo disponible, sin bucle',
    degradedOk);

// --- Arquitecto respeta el objetivo ---
let architectHard = 0;
const architectRounds = 1000;
for (let i = 0; i < architectRounds; i++) {
    const options = selection.generateArchitectOptions(
        [objetosId], emptyHistory, [], [], 'hard');
    for (const option of options) {
        if (objetosLevels.get(option.wordPair.civ)?.level === 'hard') architectHard++;
    }
}
check('opciones del Arquitecto con objetivo Difícil: mayoría difíciles',
    architectHard / (architectRounds * 2) > 0.7,
    `${(architectHard / (architectRounds * 2) * 100).toFixed(1)}%`);

// --- Arquitecto en fallback (todo quemado): pondera, no «la primera» ---
{
    const easyCivs = [...objetosLevels.entries()]
        .filter(([, info]) => info.level === 'easy').map(([civ]) => civ).slice(0, 6);
    const hardCivs = [...objetosLevels.entries()]
        .filter(([, info]) => info.level === 'hard').map(([civ]) => civ).slice(0, 6);
    const allowed = new Set([...easyCivs, ...hardCivs]);
    const allCivs = data[objetosId].map(w => w.civ);
    const fallbackHistory = {
        ...emptyHistory,
        categoryExhaustion: {
            [objetosId]: {
                usedWords: allCivs, totalWords: allCivs.length,
                lastReset: 0, cycleCount: 0,
            },
        },
    };
    const excluded = allCivs.filter(civ => !allowed.has(civ));
    let hardPicks = 0;
    let totalPicks = 0;
    const distinct = new Set();
    for (let i = 0; i < 500; i++) {
        const options = selection.generateArchitectOptions(
            [objetosId], fallbackHistory, excluded, [], 'hard');
        for (const option of options) {
            totalPicks++;
            distinct.add(option.wordPair.civ);
            if (objetosLevels.get(option.wordPair.civ)?.level === 'hard') hardPicks++;
        }
    }
    check('fallback del Arquitecto pondera por nivel y no repite la primera',
        hardPicks / totalPicks > 0.8 && distinct.size > 4,
        `${(hardPicks / totalPicks * 100).toFixed(1)}% difíciles, ${distinct.size} distintas`);
}

// --- Automático: rampa, topes, frenos, pausa, mesa nueva ---
const now = Date.now();
const logAt = (minutesAgo, level, players = 6) => ({
    id: `log-${minutesAgo}-${level}`, timestamp: now - minutesAgo * 60000,
    round: 1, category: 'Objetos Cotidianos', word: 'Silla',
    impostors: ['A'], civilians: Array.from({ length: players - 1 }, (_, i) => `C${i}`),
    isTroll: false, trollScenario: null, paranoiaLevel: 0, breakProtocol: null,
    architect: null, wordDifficultyLevel: level,
});
const autoContext = (logs, extra = {}) => ({
    history: { ...emptyHistory, matchLogs: logs },
    playerCount: 6, impostorCount: 1, hintMode: true,
    infoProtocolCount: 0, now, ...extra,
});
const start = difficulty.autoDifficultyProbabilities(autoContext([]));
const late = difficulty.autoDifficultyProbabilities(autoContext(
    Array.from({ length: 12 }, (_, i) => logAt(120 - i * 5, 'normal'))));
check('Automático arranca suave y aprieta con la noche',
    start.easy > start.hard && late.hard > late.easy &&
    start.sessionRounds === 0 && late.sessionRounds === 12,
    `r0 F${(start.easy * 100).toFixed(0)}/N${(start.normal * 100).toFixed(0)}/D${(start.hard * 100).toFixed(0)} → r12 F${(late.easy * 100).toFixed(0)}/N${(late.normal * 100).toFixed(0)}/D${(late.hard * 100).toFixed(0)}`);
check('ningún nivel supera el 60 % (no predecible)',
    [start, late,
     difficulty.autoDifficultyProbabilities(autoContext([], { hintMode: false })),
     difficulty.autoDifficultyProbabilities(autoContext(
        Array.from({ length: 20 }, (_, i) => logAt(200 - i * 5, 'easy')),
        { infoProtocolCount: 3 })),
    ].every(p => Math.max(p.easy, p.normal, p.hard) <= 0.6001));
const afterTwoHard = difficulty.autoDifficultyProbabilities(autoContext(
    [logAt(5, 'hard'), logAt(15, 'hard'),
     ...Array.from({ length: 10 }, (_, i) => logAt(30 + i * 5, 'normal'))]));
check('freno anti-racha: tras dos difíciles, difícil imposible',
    afterTwoHard.hard === 0);
const afterPause = difficulty.autoDifficultyProbabilities(autoContext(
    Array.from({ length: 12 }, (_, i) => logAt(60 * 6 + i * 5, 'hard'))));
check('pausa larga (>4 h): la rampa vuelve a calentar',
    afterPause.sessionRounds === 0 && afterPause.easy > afterPause.hard);
const newTable = difficulty.autoDifficultyProbabilities(autoContext(
    Array.from({ length: 12 }, (_, i) => logAt(120 - i * 5, 'normal', 6)),
    { playerCount: 10 }));
check('cambio de mesa grande: recalentamiento parcial',
    newTable.sessionRounds === 2);
// Noche larga sin pausa (>4 h de rondas seguidas): la sesión no
// se enfría sola; y tras pausa, dos fáciles de anoche no suprimen
// el calentamiento.
const longNight = difficulty.autoDifficultyProbabilities(autoContext(
    Array.from({ length: 14 }, (_, i) => logAt(10 + i * 25, 'normal'))));
check('noche larga sin pausa: la sesión sigue contando',
    longNight.sessionRounds === 14 && longNight.hard > longNight.easy,
    `sesión ${longNight.sessionRounds}`);
const pauseAfterEasy = difficulty.autoDifficultyProbabilities(autoContext(
    [logAt(60 * 6, 'easy'), logAt(60 * 6 + 10, 'easy')]));
check('pausa tras dos fáciles: calienta igual, sin freno de anoche',
    pauseAfterEasy.sessionRounds === 0 && pauseAfterEasy.easy > 0.5,
    `F${(pauseAfterEasy.easy * 100).toFixed(0)}`);
check('sin Pistas afloja; con protocolos de información aprieta',
    difficulty.autoDifficultyProbabilities(autoContext([], { hintMode: false })).easy > start.easy &&
    difficulty.autoDifficultyProbabilities(autoContext([], { infoProtocolCount: 2 })).hard > start.hard);

// --- Simulación sembrada: 20 rondas típicas ---
let seed = 20261220;
const rng = () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const nights = 5000;
const perRound = Array.from({ length: 20 }, () => ({ easy: 0, normal: 0, hard: 0 }));
let maxHardStreak = 0;
let nightsWithHard = 0;
for (let night = 0; night < nights; night++) {
    const logs = [];
    let streak = 0;
    let sawHard = false;
    for (let round = 0; round < 20; round++) {
        const target = difficulty.resolveDifficultyTarget('auto', {
            history: { ...emptyHistory, matchLogs: logs },
            playerCount: 6, impostorCount: 1, hintMode: true,
            infoProtocolCount: 1, now: now + round * 10 * 60000,
        }, rng);
        perRound[round][target]++;
        streak = target === 'hard' ? streak + 1 : 0;
        maxHardStreak = Math.max(maxHardStreak, streak);
        if (target === 'hard') sawHard = true;
        logs.unshift(logAt(0, target));
        logs[0].timestamp = now + round * 10 * 60000;
    }
    if (sawHard) nightsWithHard++;
}
const share = (round, level) => perRound[round][level] / nights;
const overall = { easy: 0, normal: 0, hard: 0 };
for (const round of perRound) for (const level of ['easy', 'normal', 'hard']) overall[level] += round[level];
console.log(`  simulación 20 rondas × ${nights} noches: ` +
    `ronda1 F${(share(0, 'easy') * 100).toFixed(0)}/N${(share(0, 'normal') * 100).toFixed(0)}/D${(share(0, 'hard') * 100).toFixed(0)} ` +
    `ronda10 F${(share(9, 'easy') * 100).toFixed(0)}/N${(share(9, 'normal') * 100).toFixed(0)}/D${(share(9, 'hard') * 100).toFixed(0)} ` +
    `ronda20 F${(share(19, 'easy') * 100).toFixed(0)}/N${(share(19, 'normal') * 100).toFixed(0)}/D${(share(19, 'hard') * 100).toFixed(0)} ` +
    `total F${(overall.easy / (nights * 20) * 100).toFixed(1)}/N${(overall.normal / (nights * 20) * 100).toFixed(1)}/D${(overall.hard / (nights * 20) * 100).toFixed(1)}`);
check('simulación: la noche empieza fácil y termina apretando',
    share(0, 'easy') > 0.45 && share(19, 'hard') > share(19, 'easy'));
check('simulación: nunca tres difíciles seguidas (freno)',
    maxHardStreak <= 2, `racha máx ${maxHardStreak}`);
check('simulación: casi toda noche llega a difícil alguna vez',
    nightsWithHard / nights > 0.95, `${(nightsWithHard / nights * 100).toFixed(1)}%`);

// --- Persistencia y presets ---
const defaults = {
    hintMode: false, trollMode: false, partyMode: false,
    partyIntensity: 'auto', partyMessageFrequency: 'normal',
    partyAlcoholFree: false, partyVoiceEnabled: false, partySpeakerMode: false,
    architectMode: false, oracleMode: false, vanguardiaMode: false,
    starterImpostorBias: 'normal', vanguardiaCompensation: 'second_hint',
    impostorRestMode: false, wordDifficulty: 'normal',
    nexusMode: false, passPhoneMode: true, shuffleEnabled: false,
    impostorEffects: true, revealMethod: 'hold', swipeSensitivity: 'medium',
    holdRevealSpeed: 'medium', hapticFeedback: true, soundEnabled: true,
    discreetRevealMode: true, selectedCategories: [], renunciaMode: false,
    protocolMagistrado: false, magistradoMinPlayers: 6,
    memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5, timeMultiplier: 1 },
    categoryRepetitionAvoidance: 'medium', rareCategoryBoost: false,
    rotationMode: false, favoriteCategories: [], explorerMode: false,
    allowReReveal: false, performanceMode: false, performancePreference: 'auto',
    largeText: false, highContrast: false,
    useSifonMode: false, usePrismaMode: false, usePrismaLiteMode: false,
    useTabbedLayout: false, disableUnlockPopups: false,
};
check('persistencia: auto se conserva, valor corrupto cae a normal',
    persistence.sanitizeSettings({ wordDifficulty: 'auto' }, defaults).wordDifficulty === 'auto' &&
    persistence.sanitizeSettings({ wordDifficulty: 'extrema' }, defaults).wordDifficulty === 'normal' &&
    persistence.sanitizeSettings({}, defaults).wordDifficulty === 'normal');
const presetsSource = readFileSync(join(repoRoot, 'utils/experiencePresets.ts'), 'utf8');
check('los presets no gobiernan la dificultad (sin imponerla)',
    !presetsSource.includes('wordDifficulty'));
const systemSource = readFileSync(
    join(repoRoot, 'components/settings/SystemSection.tsx'), 'utf8');
check('copia de configuración incluye wordDifficulty',
    systemSource.includes("wordDifficulty: ['easy', 'normal', 'hard', 'auto']"));

// --- Sin fuga en carta ni resultados ---
const cardSources = [
    'components/IdentityCard.tsx', 'components/SwipeRevealCard.tsx',
    'components/RoleContent.tsx',
].map(path => readFileSync(join(repoRoot, path), 'utf8')).join('\n');
check('la carta no anuncia la dificultad',
    !cardSources.includes('wordDifficulty'));

if (failures > 0) {
    console.log(`\n${failures} guardas de dificultad en FALLO`);
    process.exit(1);
}
console.log('\nDificultad de la palabra: todas las guardas en verde');
