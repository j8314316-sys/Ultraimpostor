#!/usr/bin/env node
/**
 * Modo Fiesta fase 1: roles ponderados anti-repetición, intensidad
 * por sesión, mensajes que no delatan en revelado y cierre neutro
 * sin ganador. Azar con semilla (mulberry32) para no tener flakiness.
 */
import { importTs } from './ts-loader.mjs';
import { readFileSync } from 'node:fs';

const party = await importTs('utils/partyLogic.ts');
const {
    assignPartyRoles, calculatePartyIntensity, getPartyMessage,
    pickPartyTarget, partyRoleIdsFrom, PARTY_ROLE_INFO,
    partyRolesForTable, partyRoleNamesForTable, partyRolePower, partyMessageIntervalMs, PARTY_NO_HOLDER,
    drawFromBag, PARTY_PROMPT_POOLS,
} = party;
const persistence = await importTs('utils/persistence.ts');
const { sanitizeSettings } = persistence;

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
    check('04-11 h con sesión larga: resaca', calculatePartyIntensity(9, at(5)) === 'resaca');
    check('04-11 h sesión nueva: no impone resaca', calculatePartyIntensity(1, at(5)) === 'aperitivo');
    check('manual manda sea la hora que sea',
        calculatePartyIntensity(1, at(5), 'after_hours') === 'after_hours' &&
        calculatePartyIntensity(9, at(22), 'resaca') === 'resaca' &&
        calculatePartyIntensity(9, at(5), 'aperitivo') === 'aperitivo');
    check('frecuencias de mensajes',
        partyMessageIntervalMs('off') === null &&
        partyMessageIntervalMs('low') === 240000 &&
        partyMessageIntervalMs('normal') === 120000 &&
        partyMessageIntervalMs('high') === 60000);

    const rng = mulberry32(99);
    const pool = players(5);
    let recent = [];
    let repeats = 0;
    let last = null;
    for (let i = 0; i < 200; i++) {
        const target = pickPartyTarget(pool, recent, rng);
        if (target.id === last) repeats++;
        last = target.id;
        recent = [target.name.toLowerCase(), ...recent].slice(0, 3); // clave estable de historial
    }

    // Quitar y re-añadir (id nuevo, mismo nombre) no resetea la
    // anti-repetición: el historial va por clave estable, no por id.
    let bartenderRepeats = 0;
    for (let seed = 1; seed <= 200; seed++) {
        const readded = players(6).map(p => ({ ...p, id: `nuevo-${p.id}` }));
        const a = assignPartyRoles(readded,
            { lastBartenders: ['jugador0'], partyRoleHistory: { bartender: ['jugador0'] } },
            mulberry32(seed));
        if (a.find(p => p.partyRole === 'bartender')?.name === 'Jugador0') bartenderRepeats++;
    }
    check('Fiesta: re-añadir no resetea anti-repetición', bartenderRepeats <= 2,
        `repeticiones=${bartenderRepeats}/200`);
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
        partyState: { intensity: 'hora_punta', sessionPartyRounds: 4 },
        settings: { partyIntensity: 'auto', partyAlcoholFree: false, selectedCategories: [] },
    };
    const forbidden = ['Camarero', 'VIP', 'Alguacil', 'Bufón', 'Cronista', 'Anfitrión', 'bartender', 'impostor'];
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

console.log('\n== FIESTA: ROLES QUE ESCALAN (FASE 3) ==');
{
    check('3 jugadores: solo Camarero', partyRolesForTable(3).join() === 'bartender');
    check('4-7: los cuatro clásicos', partyRolesForTable(7).length === 4);
    check('8-11: +Cronista', partyRolesForTable(8).includes('cronista') && partyRolesForTable(11).length === 5);
    check('12-15: +Anfitrión', partyRolesForTable(12).includes('anfitrion') && partyRolesForTable(15).length === 6);
    check('16-20: segundo Bufón, 7 especiales',
        partyRolesForTable(20).filter(r => r === 'bufon').length === 2 && partyRolesForTable(20).length === 7);
    check('resumen 16+: «Bufón ×2», sin duplicar el nombre',
        partyRoleNamesForTable(16).includes('Bufón ×2') &&
        partyRoleNamesForTable(16).filter(n => n.startsWith('Bufón')).length === 1 &&
        partyRoleNamesForTable(6).includes('Bufón'));
    // Recencia que caduca sin el rol en mesa: tras 3 rondas Fiesta
    // sin VIP, la última VIP vuelve a pesar como base (antes ×0,001
    // para siempre: salía ~0 % de las veces).
    {
        const mesa = ['Ana', 'Beto', 'Cora', 'Dario', 'Elena', 'Fede']
            .map((name, i) => ({ id: `p${i}`, name }));
        const hist = { lastBartenders: [], partyRoleHistory: {
            vip: [PARTY_NO_HOLDER, PARTY_NO_HOLDER, PARTY_NO_HOLDER, 'ana'],
        } };
        let anaVip = 0; const N = 4000; const rng = mulberry32(99);
        for (let i = 0; i < N; i++) {
            const a = assignPartyRoles(mesa, hist, rng);
            if (a[0].partyRole === 'vip') anaVip++;
        }
        check('periódico Fiesta suprimido sobre escena/diálogos',
        readFileSync(new URL('../hooks/usePartyPrompts.ts', import.meta.url), 'utf8')
            .includes('suppressedRef.current'));
    check('recencia Fiesta caduca sin el rol en mesa', anaVip / N > 0.03,
            `Ana VIP ${(anaVip / N * 100).toFixed(1)} %`);
    }
    const big = assignPartyRoles(players(20), emptyHistory, mulberry32(5));
    const ids = partyRoleIdsFrom(big);
    check('20 jugadores: 7 especiales, 2 Bufones distintos',
        big.filter(p => p.partyRole !== 'civil').length === 7 &&
        ids.bufon.length === 2 && ids.bufon[0] !== ids.bufon[1] &&
        ids.cronista.length === 1 && ids.anfitrion.length === 1);
    check('nombre y poder (con y sin alcohol) para todos los roles',
        Object.keys(PARTY_ROLE_INFO).every(r =>
            PARTY_ROLE_INFO[r].name.length > 0 &&
            partyRolePower(r, false).length > 10 &&
            partyRolePower(r, true).length > 10 &&
            !/trago|bebe|alcohol/i.test(partyRolePower(r, true))));
    // Anti-repetición también en roles nuevos (mesa de 12).
    const rng = mulberry32(777);
    let history = { lastBartenders: [], partyRoleHistory: {} };
    let repeats = 0; let last = {};
    for (let round = 0; round < 300; round++) {
        const assigned = assignPartyRoles(players(12), history, rng);
        const roundIds = partyRoleIdsFrom(assigned);
        for (const [role, list] of Object.entries(roundIds)) {
            if (last[role] === list[0]) repeats++;
            last[role] = list[0];
            history.partyRoleHistory[role] = [...list, ...(history.partyRoleHistory[role] || [])].slice(0, 10);
        }
    }
    check('roles nuevos sin repetición inmediata apreciable', repeats <= 6, `repeticiones=${repeats}`);
    // Dos Bufones (16+): ambos titulares de la ronda anterior pesan
    // igual (recencia en rondas, no en posición en la lista).
    {
        const history = {
            lastBartenders: [],
            partyRoleHistory: { bufon: ['jugador0', 'jugador1'] },
        };
        let first = 0, second = 0;
        for (let t = 0; t < 4000; t++) {
            const assigned = assignPartyRoles(players(16), history, mulberry32(5000 + t));
            if (assigned[0].partyRole === 'bufon') first++;
            if (assigned[1].partyRole === 'bufon') second++;
        }
        check('Bufones de anoche simétricos (ni ×100 de diferencia)',
            first < 40 && second < 40 && Math.abs(first - second) < 30,
            `primero=${first} segundo=${second} de 4000`);
    }
}

console.log('\n== FIESTA: SIN ALCOHOL Y BOLSA (FASE 2) ==');
{
    const alcoholWords = /alcohol|trago|cerveza|vino|copa|botella|borrach|beb(e|er|ida)(?!\s+(un\s+)?(vaso\s+de\s+)?agua)/i;
    const pools = [
        ...Object.values(PARTY_PROMPT_POOLS.alcoholFree),
        PARTY_PROMPT_POOLS.revealingAlcoholFree,
        PARTY_PROMPT_POOLS.closingAlcoholFree,
    ];
    const bad = pools.flat().filter(t => alcoholWords.test(t));
    check('pool sin alcohol: ningún mensaje menciona beber alcohol', bad.length === 0, bad.join(' | '));
    check('pool sin alcohol completo por intensidad',
        Object.values(PARTY_PROMPT_POOLS.alcoholFree).every(pool => pool.length >= 8) &&
        PARTY_PROMPT_POOLS.revealingAlcoholFree.length >= 8 &&
        PARTY_PROMPT_POOLS.closingAlcoholFree.length >= 8);
    // Ampliación bloque extra 2: ningún pool baja de 8 (resaca/cierre
    // repetían cada 5-6 mensajes) y sin plantillas duplicadas dentro
    // de cada variante (con/sin alcohol son equivalentes a propósito).
    const variantPools = [
        [...Object.values(PARTY_PROMPT_POOLS.alcohol).flat(),
            ...PARTY_PROMPT_POOLS.revealing, ...PARTY_PROMPT_POOLS.closing],
        [...Object.values(PARTY_PROMPT_POOLS.alcoholFree).flat(),
            ...PARTY_PROMPT_POOLS.revealingAlcoholFree, ...PARTY_PROMPT_POOLS.closingAlcoholFree],
    ];
    check('pools Fiesta ≥8 por intensidad/fase y sin duplicados internos',
        Object.values(PARTY_PROMPT_POOLS.alcohol).every(pool => pool.length >= 8) &&
        PARTY_PROMPT_POOLS.revealing.length >= 8 &&
        PARTY_PROMPT_POOLS.closing.length >= 8 &&
        variantPools.every(pool => new Set(pool).size === pool.length),
        variantPools.map(pool => pool.length).join('+'));
    check('Cronista, Anfitrión y Alguacil también salen en mensajes',
        ['Cronista', 'Anfitrión', 'Alguacil'].every(role =>
            variantPools.every(pool => pool.some(t => t.includes(role)))));

    // Mesa de 3 (solo Camarero): ningún mensaje nombra roles ausentes.
    const smallState = {
        players: players(3), gameData: players(3), currentPlayerIndex: 0,
        partyState: { intensity: 'hora_punta', sessionPartyRounds: 4 },
        settings: { partyIntensity: 'auto', partyAlcoholFree: false, selectedCategories: [] },
    };
    let absentLeaks = 0;
    for (let seed = 0; seed < 300; seed++) {
        const msg = getPartyMessage('setup', smallState, 80, undefined, { rng: mulberry32(seed) });
        if (!msg || /VIP|Bufón|Cronista|Anfitrión|Alguacil/.test(msg)) absentLeaks++;
    }
    check('mesa de 3: mensajes sin roles ausentes', absentLeaks === 0, `fugas=${absentLeaks}`);

    // Bolsa: cada plantilla sale una vez antes de repetir.
    const bags = new Map();
    const pool = PARTY_PROMPT_POOLS.alcoholFree.hora_punta;
    const drawn = Array.from({ length: pool.length }, () => drawFromBag('k', pool, bags, mulberry32(11)));
    check('bolsa sin repetición hasta agotar el pool',
        new Set(drawn).size === pool.length);
    const secondRound = Array.from({ length: pool.length }, () => drawFromBag('k', pool, bags, mulberry32(12)));
    check('bolsa se rebaraja al agotarse', new Set(secondRound).size === pool.length);
    // Bolsa de otra mesa: al encoger el pool, las plantillas que ya
    // no valen no salen aunque quedaran en la bolsa.
    const staleBags = new Map([['k', ['ALGUACIL manda', 'Batería al {BATTERY}%', 'Vale']]]);
    const pruned = Array.from({ length: 3 }, () =>
        drawFromBag('k', ['Vale', 'También vale'], staleBags, mulberry32(13)));
    check('bolsa podada contra el pool actual (mesa/batería)',
        pruned.every(t => t === 'Vale' || t === 'También vale'), pruned.join('|'));

    // Mensajes sin alcohol vía getPartyMessage en todas las fases.
    const gameData = players(8).map((p, i) => ({ ...p, isImp: i === 0, partyRole: 'civil' }));
    const state = {
        players: gameData, gameData, currentPlayerIndex: 1,
        partyState: { intensity: 'after_hours', sessionPartyRounds: 8 },
        settings: { partyIntensity: 'auto', partyAlcoholFree: true, selectedCategories: [] },
    };
    let badMsgs = 0;
    const msgBags = new Map();
    for (let seed = 0; seed < 300; seed++) {
        for (const phase of ['setup', 'revealing', 'results']) {
            const msg = getPartyMessage(phase, state, 50, 1, { rng: mulberry32(seed), bags: msgBags });
            if (!msg || alcoholWords.test(msg)) badMsgs++;
            if (phase === 'revealing' && /Camarero|VIP|Alguacil|Bufón|Cronista|Anfitrión|impostor/i.test(msg)) badMsgs++;
        }
    }
    check('mensajes sin alcohol y sin delatar en revelado', badMsgs === 0, `malos=${badMsgs}`);

    // Intensidad manual llega al pool de setup.
    const manual = { ...state, settings: { ...state.settings, partyIntensity: 'resaca', partyAlcoholFree: false } };
    const resacaPool = PARTY_PROMPT_POOLS.alcohol.resaca;
    let manualOk = true;
    for (let seed = 0; seed < 50; seed++) {
        const msg = getPartyMessage('setup', manual, 50, undefined, { rng: mulberry32(seed), now: new Date(2026, 11, 13, 22, 0) });
        if (!resacaPool.some(t => msg.startsWith(t.split('{')[0].slice(0, 12)))) manualOk = false;
    }
    check('intensidad manual Resaca manda en setup', manualOk);

    // Resaca manual: revelado y cierre también bajan a agua.
    {
        const resaca = { ...state, settings: { ...state.settings, partyIntensity: 'resaca', partyAlcoholFree: false } };
        let bad = 0;
        for (let seed = 0; seed < 200; seed++) {
            for (const phase of ['revealing', 'results']) {
                const msg = getPartyMessage(phase, resaca, 50, 1, { rng: mulberry32(seed + 5000) });
                if (!msg || /\bbebe\b|trago/i.test(msg)) bad++;
            }
        }
        check('Resaca: revelado y cierre sin tragos', bad === 0, `malos=${bad}`);
    }
    // Contador real: el cierre no dice «0 rondas» en la primera.
    {
        const sealed = { ...state, partyState: { intensity: 'aperitivo', sessionPartyRounds: 0 },
            settings: { ...state.settings, partyAlcoholFree: false } };
        let sawZero = 0; let sawOne = 0;
        for (let seed = 0; seed < 400; seed++) {
            const msg = getPartyMessage('results', sealed, 50, undefined,
                { rng: mulberry32(seed + 9000), nightRounds: 1 });
            if (msg.includes('0 rondas')) sawZero++;
            if (msg.includes('1 ronda Fiesta')) sawOne++;
        }
        check('cierre con contador real (1, no 0)', sawZero === 0 && sawOne > 0, `cero=${sawZero} uno=${sawOne}`);
    }
    // Sin categoría única no sale la instrucción imposible, y el
    // duelo de miradas nunca es contra uno mismo.
    {
        const multi = { ...state, settings: { ...state.settings, partyIntensity: 'after_hours', partyAlcoholFree: false } };
        let badCategory = 0; let selfDuel = 0; let duels = 0;
        for (let seed = 0; seed < 600; seed++) {
            const msg = getPartyMessage('setup', multi, 50, undefined, { rng: mulberry32(seed + 20000) });
            if (msg.includes('la categoría de la ronda')) badCategory++;
            const duel = msg.match(/DUELO DE MIRADAS: (\S+) contra (\S+)\./);
            if (duel) { duels++; if (duel[1] === duel[2]) selfDuel++; }
        }
        check('sin categoría única no se nombra la categoría', badCategory === 0, `malos=${badCategory}`);
        check('duelo de miradas nunca contra uno mismo', duels > 0 && selfDuel === 0, `duelos=${duels} propios=${selfDuel}`);
    }
}

console.log('\n== FIESTA: AJUSTES SANEADOS ==');
{
    const defaults = {
        partyMode: false, partyIntensity: 'auto', partyMessageFrequency: 'normal',
        partyAlcoholFree: false, partyVoiceEnabled: false, partySpeakerMode: false,
        hintMode: false, trollMode: false, architectMode: false, oracleMode: false,
        vanguardiaMode: false, nexusMode: false, passPhoneMode: true, shuffleEnabled: false,
        impostorEffects: true, revealMethod: 'hold', swipeSensitivity: 'medium',
        holdRevealSpeed: 'medium', hapticFeedback: true, soundEnabled: true,
        discreetRevealMode: true, selectedCategories: [], renunciaMode: false,
        protocolMagistrado: false, magistradoMinPlayers: 6,
        memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
        categoryRepetitionAvoidance: 'medium', rareCategoryBoost: false,
        allowReReveal: false, performanceMode: false,
        useSifonMode: false, usePrismaMode: false, usePrismaLiteMode: false,
    };
    const loaded = sanitizeSettings({
        partyMode: true, partyIntensity: 'resaca', partyMessageFrequency: 'high',
        partyAlcoholFree: true, partyVoiceEnabled: true, partySpeakerMode: true,
    }, defaults);
    check('ajustes Fiesta sobreviven al saneado (perfiles/exportar)',
        loaded.partyIntensity === 'resaca' && loaded.partyMessageFrequency === 'high' &&
        loaded.partyAlcoholFree === true && loaded.partyVoiceEnabled === true &&
        loaded.partySpeakerMode === true);
    const junk = sanitizeSettings({ partyIntensity: 'fiesta-total', partyMessageFrequency: 99, partyAlcoholFree: 'sí' }, defaults);
    check('ajustes Fiesta inválidos caen a defecto',
        junk.partyIntensity === 'auto' && junk.partyMessageFrequency === 'normal' && junk.partyAlcoholFree === false);
}

if (failures > 0) {
    console.error(`\nFIESTA: ${failures} fallo(s)`);
    process.exit(1);
}
console.log('\nFIESTA: todo en verde');
