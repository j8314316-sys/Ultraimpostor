#!/usr/bin/env node
/**
 * Simulación de balance de Entrevelo (Fase 1) + invariantes.
 *
 * Uso: `npm run simulate` (o `node scripts/simulate-balance.mjs`).
 *
 * Importa la lógica REAL de utils/core/balance.ts, utils/identity.ts y
 * utils/protocols/decisionGuard.ts transpilándolas con el paquete
 * `typescript` (devDependency ya presente). Las fórmulas "antes" son
 * réplicas fieles del código anterior a la Fase 1, solo para comparar.
 * RNG con semilla fija: la salida es reproducible.
 *
 * Sale con código 1 si algún invariante falla.
 */
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

async function importTs(relPath) {
    const source = readFileSync(join(root, relPath), 'utf8');
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
    });
    const dir = mkdtempSync(join(tmpdir(), 'entrevelo-sim-'));
    const file = join(dir, relPath.replace(/[\\/]/g, '_') + '.mjs');
    writeFileSync(file, outputText);
    return import(pathToFileURL(file).href);
}

const balance = await importTs('utils/core/balance.ts');
const identity = await importTs('utils/identity.ts');
const guard = await importTs('utils/protocols/decisionGuard.ts');

// RNG determinista (mulberry32)
function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a |= 0; a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const pct = (x) => `${(x * 100).toFixed(1)}%`;
let failures = 0;
const check = (name, cond) => {
    console.log(`  ${cond ? 'OK  ' : 'FALLO'} ${name}`);
    if (!cond) failures++;
};

// ---------------------------------------------------------------------------
// 1. PARANOIA
// Antes: máximo 40+15+20=75, umbral ruptura >90, bonus Pandora >80.
// ---------------------------------------------------------------------------
function paranoiaOld(past, n, round) {
    if (past.length < 4) return 0;
    const last = past.slice(0, 5);
    if (last.length < 3) return 0;
    let hits = 0;
    for (let i = 0; i < last.length - 1; i++) {
        const d = Math.abs(last[i] - last[i + 1]);
        if (d === 1 || d === n - 1) hits++;
    }
    const thr = n <= 4 ? 3 : 2;
    let s = 0;
    if (hits >= thr) s += 20;
    if (hits > thr) s += 20;
    const freq = {};
    last.forEach((i) => { freq[i] = (freq[i] || 0) + 1; });
    const nf = Math.max(...Object.values(freq)) / (5 / n);
    if (nf >= 2.5) s += 15; else if (nf >= 1.8) s += 5;
    if (round > 8) s += (round % 5) * 5;
    return Math.min(100, s);
}

function simulateParanoia({ players, impostors, scoreFn, threshold, sessions = 4000, rounds = 30, seed = 42 }) {
    const rnd = mulberry32(seed);
    let late = 0, lateBreak = 0, early = 0, earlyBreak = 0, maxScore = 0;
    for (let s = 0; s < sessions; s++) {
        const past = [];
        let cooling = 0;
        for (let round = 1; round <= rounds; round++) {
            const score = scoreFn(past, players, round);
            maxScore = Math.max(maxScore, score);
            const brk = score > threshold && cooling === 0;
            if (round >= 11) { late++; if (brk) lateBreak++; }
            if (round <= 5) { early++; if (brk) earlyBreak++; }
            if (brk) cooling = 3; else if (cooling > 0) cooling--;
            const chosen = new Set();
            while (chosen.size < impostors) chosen.add(Math.floor(rnd() * players));
            for (const imp of chosen) past.unshift(imp);
        }
    }
    return { lateRate: lateBreak / late, earlyRate: earlyBreak / early, maxScore };
}

console.log('\n== PARANOIA (sesiones de 30 rondas, enfriamiento 3 tras ruptura) ==');
console.log('escenario        antes(>90)  después(>64)  máx.antes  máx.después  rupturas rondas 1-5 (después)');
for (const [players, impostors] of [[4, 1], [5, 1], [6, 1], [6, 2], [8, 1], [8, 2], [10, 3]]) {
    const before = simulateParanoia({ players, impostors, scoreFn: paranoiaOld, threshold: 90 });
    const after = simulateParanoia({
        players, impostors, threshold: balance.PARANOIA_BREAK_THRESHOLD,
        scoreFn: (past, n, r) => balance.calculateParanoiaScoreFromIndices(past.slice(0, 5), n, r, past.length),
    });
    console.log(
        `${players} jug/${impostors} imp`.padEnd(17) +
        pct(before.lateRate).padStart(8) + pct(after.lateRate).padStart(13) +
        String(before.maxScore).padStart(11) + String(after.maxScore).padStart(13) +
        pct(after.earlyRate).padStart(16)
    );
    check(`paranoia ${players}/${impostors}: ruptura tardía real pero baja (0,5%-12%)`,
        after.lateRate > 0.005 && after.lateRate < 0.12);
    check(`paranoia ${players}/${impostors}: sin rupturas en rondas 1-5`, after.earlyRate === 0);
}

// ---------------------------------------------------------------------------
// 2. RENUNCIA
// Antes: se leía la racha tras resetearla a 0 -> karma +0,40 siempre.
// ---------------------------------------------------------------------------
function renunciaOldBug(round, fatigue) {
    const p = 0.10 + 0.40 + round * 0.02 + (fatigue ? 0.15 : 0);
    return Math.max(0.05, Math.min(0.85, p));
}
console.log('\n== RENUNCIA: probabilidad de que se ofrezca, por racha civil previa ==');
console.log('racha previa   ronda 3   ronda 10   ronda 30   (con fatiga de rol en ronda 10)');
for (const streak of [0, 1, 3, 6, 8, 12]) {
    const at = (round, times) => balance.calculateRenunciaProbabilityValue({
        priorCivilStreak: streak, currentRound: round, totalImpostorTimes: times,
    }).probability;
    console.log(
        String(streak).padEnd(14) +
        pct(at(3, 1)).padStart(7) + pct(at(10, 2)).padStart(11) +
        pct(at(30, 6)).padStart(11) + pct(at(10, 6)).padStart(14)
    );
}
console.log(`antes (bug, racha reseteada): ronda 3 ${pct(renunciaOldBug(3, false))}, ` +
    `ronda 10 ${pct(renunciaOldBug(10, false))} / con fatiga ${pct(renunciaOldBug(10, true))}, ` +
    `ronda 30 ${pct(renunciaOldBug(30, true))} — igual para cualquier racha`);
const rLow = balance.calculateRenunciaProbabilityValue({ priorCivilStreak: 0, currentRound: 10, totalImpostorTimes: 2 }).probability;
const rHigh = balance.calculateRenunciaProbabilityValue({ priorCivilStreak: 10, currentRound: 10, totalImpostorTimes: 2 }).probability;
check('renuncia: racha corta > racha larga', rLow > rHigh);
check('renuncia: techo <= 75% y suelo >= 5%',
    balance.calculateRenunciaProbabilityValue({ priorCivilStreak: 0, currentRound: 999, totalImpostorTimes: 99 }).probability <= 0.75 &&
    balance.calculateRenunciaProbabilityValue({ priorCivilStreak: 99, currentRound: 1, totalImpostorTimes: 0 }).probability >= 0.05);

// ---------------------------------------------------------------------------
// 3. INFINITUM
// Escenario: 6 jugadores, 1 impostor. Cinco veteranos (30 sesiones,
// ratio ~1/6, rachas civiles variadas) y un jugador nuevo que fue civil
// en su primera ronda. Probabilidad de ser impostor en la ronda 2.
// Antes: ratio con suelo 0,01 -> peso ~11.000, casi determinista.
// ---------------------------------------------------------------------------
function infinitumOldWeight({ streak, ratio, seq }) {
    const vFk = 100 * Math.log(streak + 2) * (1 / Math.max(ratio, 0.01));
    let vRs = 1.0;
    if (seq[0]) vRs = 0.05; else if (seq[1]) vRs = 0.30; else if (seq[2]) vRs = 0.60;
    return vFk * vRs;
}
function infinitumNewWeight({ streak, impostorTimes, sessions, seq, groupSize }) {
    return balance.calculateInfinitumWeightValue({
        civilStreak: streak,
        impostorRatio: balance.smoothedImpostorRatio(impostorTimes, sessions, groupSize),
        roleSequence: seq,
    });
}

console.log('\n== INFINITUM: probabilidad de impostor en la ronda siguiente ==');
{
    const rnd = mulberry32(7);
    const veterans = Array.from({ length: 5 }, (_, i) => ({
        streak: 1 + i, ratio: 1 / 6, impostorTimes: 5, sessions: 30,
        seq: [false, false, i === 0, false],
    }));
    const newcomer = { streak: 1, ratio: 0, impostorTimes: 0, sessions: 1, seq: [false] };

    // Con ruido (0..30% del peso medio) como en el juego, Monte Carlo.
    const trial = (weightFn, cap) => {
        let wins = 0;
        const trials = 20000;
        for (let t = 0; t < trials; t++) {
            const all = [newcomer, ...veterans];
            let weights = all.map((p) => {
                const base = weightFn(p);
                return base + rnd() * 30; // ruido aproximado del llamante
            });
            if (cap) weights = balance.capWeightsRelative(weights);
            const total = weights.reduce((a, b) => a + b, 0);
            let ticket = rnd() * total;
            for (let i = 0; i < weights.length; i++) {
                ticket -= weights[i];
                if (ticket <= 0) { if (i === 0) wins++; break; }
            }
        }
        return wins / trials;
    };
    const beforeP = trial((p) => infinitumOldWeight(p), false);
    const afterP = trial((p) => infinitumNewWeight({ ...p, groupSize: 6 }), true);
    const veteranP = (1 - afterP) / 5;
    console.log(`jugador nuevo tras 1 ronda civil (6 jugadores): antes ${pct(beforeP)} -> después ${pct(afterP)}`);
    console.log(`veterano medio después: ${pct(veteranP)} (uniforme sería ${pct(1 / 6)})`);
    check('infinitum: nuevo algo por encima del veterano, no determinista',
        afterP > veteranP && afterP < 0.45);

    // Veterano que nunca ha sido impostor en 30 rondas (racha 30).
    const neverImp = { streak: 30, ratio: 0, impostorTimes: 0, sessions: 30, seq: [false, false, false, false] };
    const wBefore = infinitumOldWeight(neverImp);
    const vetWeights = veterans.map((p) => infinitumNewWeight({ ...p, groupSize: 6 }));
    const capped = balance.capWeightsRelative([infinitumNewWeight({ ...neverImp, groupSize: 6 }), ...vetWeights]);
    const pNever = capped[0] / capped.reduce((a, b) => a + b, 0);
    console.log(`veterano nunca impostor en 30 rondas: peso antes ${Math.round(wBefore).toLocaleString('es-ES')}, ` +
        `probabilidad después (con tope 3,5x mediana) ${pct(pNever)}`);
    check('infinitum: nunca-impostor favorecido pero no seguro (<60%)', pNever > 1 / 6 && pNever < 0.6);
}

// ---------------------------------------------------------------------------
// 4. INVARIANTES: identidad, clamp, categorías, idempotencia
// ---------------------------------------------------------------------------
console.log('\n== INVARIANTES ==');
check('duplicados: "José" / " jose " / "JOSE" son la misma identidad',
    identity.normalizePlayerName('José') === identity.normalizePlayerName(' jose ') &&
    identity.normalizePlayerName('JOSE') === 'jose');
check('duplicados: findDuplicatePlayer detecta acentos y espacios',
    !!identity.findDuplicatePlayer([{ id: '1', name: 'Ana María' }], ' ana  maria '));
const ids = new Set(Array.from({ length: 5000 }, () => identity.createPlayerId()));
check('ids: 5000 altas rápidas sin colisión', ids.size === 5000);
check('clamp impostores: 4 jug. y 3 imp. -> 3; 6 jug. y 9 imp. -> 5; 0 -> 1',
    identity.clampImpostorCount(3, 4) === 3 &&
    identity.clampImpostorCount(9, 6) === 5 &&
    identity.clampImpostorCount(0, 6) === 1 &&
    identity.clampImpostorCount(2, 3) === 2);
check('categorías persistidas inexistentes se filtran sin romper',
    JSON.stringify(identity.sanitizeCategoryList(['Animales', 'NoExiste', 'Animales', 42], new Set(['Animales']))) === '["Animales"]');
const sanitized = identity.sanitizePlayers([
    { id: 'a', name: 'José' }, { id: 'a', name: 'Jose' }, { name: 'Ana' }, { id: 'b', name: '  ' }, 'basura',
]);
check('sesión guardada: duplicados fuera, ids únicos regenerados',
    sanitized.length === 2 && new Set(sanitized.map((p) => p.id)).size === 2);
const migrated = identity.rekeyByNormalizedName(
    { 'josé': { totalSessions: 10 }, jose: { totalSessions: 3 }, ana: { totalSessions: 1 } },
    (v) => v.totalSessions
);
check('migración stats: "josé"+"jose" -> "jose" conservando el historial mayor',
    migrated.jose.totalSessions === 10 && migrated.ana.totalSessions === 1 && !('josé' in migrated));
check('idempotencia: decisión resuelta no se reaplica',
    guard.shouldApplyDecision('pending', 'p1', 'p1') === true &&
    guard.shouldApplyDecision('accept', 'p1', 'p1') === false &&
    guard.shouldApplyDecision('pending', 'p2', 'p1') === false);
const capped = balance.capWeightsRelative([10000, 100, 110, 90, 105, 95]);
check('tope de peso: máximo 3,5x la mediana', Math.max(...capped) <= 3.5 * 102.5 + 0.001);

console.log(failures === 0 ? '\nTodo OK.' : `\n${failures} invariante(s) FALLO.`);
process.exit(failures === 0 ? 0 : 1);
