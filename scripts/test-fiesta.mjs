#!/usr/bin/env node
/**
 * Modo Fiesta fase 1: roles ponderados anti-repetición, intensidad
 * por sesión, mensajes que no delatan en revelado y cierre neutro
 * sin ganador. Azar con semilla (mulberry32) para no tener flakiness.
 */
import { importTs } from './ts-loader.mjs';

const party = await importTs('utils/partyLogic.ts');
const {
    assignPartyRoles, calculatePartyIntensity, getPartyMessage,
    pickPartyTarget, partyRoleIdsFrom, PARTY_ROLE_INFO,
} = party;

let failures = 0;
const check = (name, cond, detail = '') => {
    console.log(`  ${cond ? 'OK  ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!cond) failures++;
};

const mulberry32 = (seed) => () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const players = (n) => Array.from({ length: n }, (_, i) => ({
    id: `p${i}`, name: `Jugador${i}`, partyRole: undefined,
}));
const emptyHistory = { lastBartenders: [], partyRoleHistory: {} };

console.log('\n== FIESTA: ROLES ==');
{
    const rng = mulberry32(42);
    const assigned = assignPartyRoles(players(6), emptyHistory, rng);
    const roles = assigned.map(p => p.partyRole).filter(r => r !== 'civil');
    check('6 jugadores: 4 roles sociales distintos',
        roles.length === 4 && new Set(roles).size === 4, roles.join(','));
    const small = assignPartyRoles(players(3), emptyHistory, mulberry32(7));
    check('3 jugadores: solo Camarero',
        small.filter(p => p.partyRole === 'bartender').length === 1 &&
        small.every(p => p.partyRole === 'bartender' || p.partyRole === 'civil'));
    check('ids por rol para la transacción',
        Object.keys(partyRoleIdsFrom(assigned)).length === 4);
    check('nombre y poder en español para los 4 roles',
        ['bartender', 'vip', 'alguacil', 'bufon'].every(r =>
            PARTY_ROLE_INFO[r].name.length > 0 && PARTY_ROLE_INFO[r].power.length > 10));
}

// Anti-repetición: quien tuvo cada rol la ronda anterior casi nunca
// repite; y a lo largo de muchas rondas el reparto rota (antes VIP y
// Alguacil eran siempre la misma persona por estadísticas).
{
    const rng = mulberry32(1234);
    let history = { lastBartenders: [], partyRoleHistory: {} };
    const counts = { bartender: {}, vip: {}, alguacil: {}, bufon: {} };
    let immediateRepeats = 0;
    let lastByRole = {};
    for (let round = 0; round < 400; round++) {
        const assigned = assignPartyRoles(players(6), history, rng);
        const ids = partyRoleIdsFrom(assigned);
        for (const role of Object.keys(counts)) {
            const id = ids[role][0];
            counts[role][id] = (counts[role][id] || 0) + 1;
            if (lastByRole[role] === id) immediateRepeats++;
            lastByRole[role] = id;
            history.partyRoleHistory[role] =
                [id, ...(history.partyRoleHistory[role] || [])].slice(0, 10);
        }
        history.lastBartenders = history.partyRoleHistory.bartender;
    }
    check('sin repetición inmediata apreciable (400 rondas × 4 roles)',
        immediateRepeats <= 8, `repeticiones=${immediateRepeats}`);
    for (const role of Object.keys(counts)) {
        const values = Object.values(counts[role]);
        check(`${role} rota entre toda la mesa`,
            values.length === 6 && Math.min(...values) >= 25,
            `min=${Math.min(...values)} max=${Math.max(...values)}`);
    }
}

console.log('\n== FIESTA: INTENSIDAD Y OBJETIVO ==');
{
    const at = (h) => new Date(2026, 11, 13, h, 0);
    check('ronda fiesta 1-2: aperitivo', calculatePartyIntensity(1, at(22)) === 'aperitivo');
    check('ronda fiesta 3-6: hora punta', calculatePartyIntensity(5, at(23)) === 'hora_punta');
    check('ronda fiesta 7+: after hours', calculatePartyIntensity(9, at(1)) === 'after_hours');
    check('04-11 h: resaca', calculatePartyIntensity(9, at(5)) === 'resaca');

    const rng = mulberry32(99);
    const pool = players(5);
    let recent = [];
    let repeats = 0;
    let last = null;
    for (let i = 0; i < 200; i++) {
        const target = pickPartyTarget(pool, recent, rng);
        if (target.id === last) repeats++;
        last = target.id;
        recent = [target.id, ...recent].slice(0, 3);
    }
    check('{TARGET} no repite seguido y rota', repeats === 0, `repeticiones=${repeats}`);
}

console.log('\n== FIESTA: MENSAJES SIN DELATAR ==');
{
    const gameData = players(6).map((p, i) => ({
        ...p,
        isImp: i === 0,
        partyRole: ['civil', 'bartender', 'vip', 'alguacil', 'bufon', 'civil'][i],
    }));
    const state = {
        players: gameData,
        gameData,
        currentPlayerIndex: 2,
        partyState: { intensity: 'hora_punta' },
    };
    const forbidden = ['Camarero', 'VIP', 'Alguacil', 'Bufón', 'bartender', 'impostor'];
    let leaks = 0;
    for (let seed = 0; seed < 200; seed++) {
        const msg = getPartyMessage('revealing', state, 80, 2, { rng: mulberry32(seed) });
        if (!msg || forbidden.some(w => msg.toLowerCase().includes(w.toLowerCase()))) leaks++;
    }
    check('revelado: ningún mensaje nombra roles ni impostor', leaks === 0, `fugas=${leaks}`);

    // Cierre neutro: sin ganador/perdedor ni nombre del impostor.
    let badClosing = 0;
    for (let seed = 0; seed < 200; seed++) {
        const msg = getPartyMessage('results', state, 80, undefined, { rng: mulberry32(seed) });
        if (!msg || /ganador|ganó|perdedor|perdió|victoria|derrota|impostor es/i.test(msg)) badClosing++;
    }
    check('resultados: brindis de cierre neutro, sin ganador ni impostor',
        badClosing === 0, `malos=${badClosing}`);

    const setupMsg = getPartyMessage('setup', state, 80, undefined, { rng: mulberry32(3) });
    check('setup: mensaje de ambiente no vacío', setupMsg.length > 0, setupMsg);
}

if (failures > 0) {
    console.error(`\nFIESTA: ${failures} fallo(s)`);
    process.exit(1);
}
console.log('\nFIESTA: todo en verde');
