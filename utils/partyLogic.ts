import {
    GameState, PartyIntensity, PartyIntensitySetting, PartyMessageFrequency,
    GamePlayer, SocialRole,
} from '../types';
import { stableHistoryKey } from './identity';

/**
 * Modo Fiesta (fases 1-3): roles sociales y mensajes de ambiente.
 * Principio de la app: reparte y ambienta, nunca arbitra ni asume
 * quién ganó. Por eso no hay «tribunal» por resultado: al llegar a
 * resultados solo hay un brindis de cierre neutro, y durante el
 * revelado ningún mensaje nombra roles, palabra ni estadísticas.
 * La bebida es opt-in (partyMode) y puede apagarse del todo con
 * partyAlcoholFree: entonces los retos son sociales, sin alcohol.
 * La lógica es pura y el azar es inyectable para testear sin
 * flakiness (scripts/test-fiesta.mjs).
 */

export type PartyRoleId = Exclude<SocialRole, 'civil'>;
export type PartyRoleHistory = Partial<Record<PartyRoleId, string[]>>;

export interface PartyRoleInfo {
    name: string;
    power: string;
    /** Poder equivalente cuando la mesa juega sin alcohol. */
    powerAlcoholFree: string;
}

export const PARTY_ROLE_INFO: Record<PartyRoleId, PartyRoleInfo> = {
    bartender: {
        name: 'Camarero',
        power: 'Una vez por ronda puedes mandar un trago a quien quieras.',
        powerAlcoholFree: 'Una vez por ronda puedes encargar un reto social a quien quieras.',
    },
    vip: {
        name: 'VIP',
        power: 'Una vez por ronda puedes librarte de un reto y pasarlo a otra persona.',
        powerAlcoholFree: 'Una vez por ronda puedes librarte de un reto y pasarlo a otra persona.',
    },
    alguacil: {
        name: 'Alguacil',
        power: 'Una vez por ronda puedes imponer silencio de brindis: quien hable antes de brindar, bebe.',
        powerAlcoholFree: 'Una vez por ronda puedes imponer silencio de brindis con agua: quien hable antes, hace mímica.',
    },
    bufon: {
        name: 'Bufón',
        power: 'Si haces reír a la mesa antes del debate, eliges quién brinda contigo.',
        powerAlcoholFree: 'Si haces reír a la mesa antes del debate, eliges quién hace el reto contigo.',
    },
    cronista: {
        name: 'Cronista',
        power: 'Al cerrar la ronda, cuentas la anécdota de la noche en una frase. Si la mesa aplaude, eliges quién brinda contigo.',
        powerAlcoholFree: 'Al cerrar la ronda, cuentas la anécdota de la noche en una frase. Si la mesa aplaude, eliges quién hace el reto contigo.',
    },
    anfitrion: {
        name: 'Anfitrión',
        power: 'Una vez por ronda puedes declarar «pausa de agua»: todo el mundo brinda con agua y respira.',
        powerAlcoholFree: 'Una vez por ronda puedes declarar «pausa de agua»: todo el mundo brinda con agua y respira.',
    },
};

export const partyRolePower = (role: PartyRoleId, alcoholFree: boolean): string =>
    alcoholFree ? PARTY_ROLE_INFO[role].powerAlcoholFree : PARTY_ROLE_INFO[role].power;

/**
 * Roles que entran según tamaño de mesa (fase 3): la proporción de
 * especiales se mantiene entre un tercio y algo más de la mitad.
 * 3: solo Camarero · 4-7: los cuatro clásicos · 8-11: +Cronista ·
 * 12-15: +Anfitrión · 16-20: segundo Bufón.
 */
export const partyRolesForTable = (playerCount: number): PartyRoleId[] => {
    if (playerCount < 4) return ['bartender'];
    const roles: PartyRoleId[] = ['bartender', 'vip', 'alguacil', 'bufon'];
    if (playerCount >= 8) roles.push('cronista');
    if (playerCount >= 12) roles.push('anfitrion');
    if (playerCount >= 16) roles.push('bufon');
    return roles;
};

/** Nombres para resúmenes: «Bufón ×2», nunca «Bufón, Bufón». */
export const partyRoleNamesForTable = (playerCount: number): string[] => {
    const counts = new Map<string, number>();
    for (const role of partyRolesForTable(playerCount)) {
        const name = PARTY_ROLE_INFO[role].name;
        counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts.entries()].map(([name, count]) =>
        count > 1 ? `${name} ×${count}` : name);
};

// --- INTENSIDAD ---
const INTENSITY_THRESHOLDS = {
    aperitivo: 2, // Rondas fiesta de sesión 1-2
    hora_punta: 6, // 3-6; desde la 7, after_hours
};

export const PARTY_INTENSITY_LABELS: Record<PartyIntensity, string> = {
    aperitivo: 'Aperitivo',
    hora_punta: 'Hora punta',
    after_hours: 'After hours',
    resaca: 'Resaca',
};

/**
 * Intensidad de la noche. En manual manda el ajuste, sea la hora
 * que sea. En automático sube con las rondas Fiesta de la sesión
 * (una sesión nueva vuelve a aperitivo) y la franja 04-11 h solo
 * sugiere resaca si la sesión ya lleva al menos 3 rondas Fiesta:
 * desayunar jugando no es resaca.
 */
export const calculatePartyIntensity = (
    sessionPartyRound: number,
    now: Date = new Date(),
    setting: PartyIntensitySetting = 'auto'
): PartyIntensity => {
    if (setting !== 'auto') return setting;
    const hour = now.getHours();
    if (hour >= 4 && hour < 11 && sessionPartyRound >= 3) return 'resaca';
    if (sessionPartyRound <= INTENSITY_THRESHOLDS.aperitivo) return 'aperitivo';
    if (sessionPartyRound <= INTENSITY_THRESHOLDS.hora_punta) return 'hora_punta';
    return 'after_hours';
};

/** Intervalo de mensajes periódicos en setup según frecuencia. */
export const partyMessageIntervalMs = (frequency: PartyMessageFrequency): number | null => {
    switch (frequency) {
        case 'off': return null;
        case 'low': return 240_000;
        case 'high': return 60_000;
        default: return 120_000;
    }
};

// --- ROLES SOCIALES: sorteo ponderado anti-repetición ---
/**
 * Pesos por recencia en ESE rol: quien lo tuvo en la ronda anterior
 * casi nunca repite; quien nunca lo ha tenido, favorecido. Igual
 * para todos los roles (antes VIP/Alguacil eran deterministas por
 * estadísticas: siempre la misma persona y filtraba datos).
 */
const RECENCY_WEIGHTS = [0.001, 0.1, 0.3];
/**
 * Marcador de «ronda Fiesta sin este rol en la mesa» en el
 * historial: sin él, si la mesa encoge y el rol desaparece, su
 * último titular quedaba penalizado ×0,001 para siempre (la
 * recencia no caducaba). Más largo que el límite de nombre (40
 * grafemas): ninguna clave de jugador puede coincidir.
 */
export const PARTY_NO_HOLDER = '·sin-titular·esta-ronda-fiesta·no-es-un-jugador·';
const NEVER_WEIGHT = 3.0;
const BASE_WEIGHT = 100;

const weightFor = (
    playerId: string,
    recentIds: string[] | undefined,
    // Titulares por ronda de ese rol (Bufón ×2 desde 16): la
    // recencia se mide en rondas, no en posición en la lista, o
    // los dos Bufones de anoche pesarían ×0,001 y ×0,1 (100×).
    holdersPerRound = 1
): number => {
    const idx = recentIds ? recentIds.indexOf(playerId) : -1;
    if (idx === -1) return BASE_WEIGHT * NEVER_WEIGHT;
    // Cada marcador sin titular es una ronda entera; el resto se
    // agrupa por titulares por ronda.
    const before = recentIds!.slice(0, idx);
    const absentRounds = before.filter(id => id === PARTY_NO_HOLDER).length;
    const roundsAgo = absentRounds +
        Math.floor((idx - absentRounds) / Math.max(1, holdersPerRound));
    if (roundsAgo < RECENCY_WEIGHTS.length) return BASE_WEIGHT * RECENCY_WEIGHTS[roundsAgo];
    return BASE_WEIGHT;
};

const weightedPick = <T extends { id: string; name: string }>(
    candidates: T[],
    recentIds: string[] | undefined,
    rng: () => number,
    holdersPerRound = 1
): T | null => {
    if (candidates.length === 0) return null;
    const weights = candidates.map(p => weightFor(stableHistoryKey(p), recentIds, holdersPerRound));
    const total = weights.reduce((a, b) => a + b, 0);
    let ticket = rng() * total;
    for (let i = 0; i < candidates.length; i++) {
        ticket -= weights[i];
        if (ticket <= 0) return candidates[i];
    }
    return candidates[candidates.length - 1];
};

export const assignPartyRoles = (
    players: GamePlayer[],
    history: GameState['history'],
    rng: () => number = Math.random
): GamePlayer[] => {
    const roleHistory: PartyRoleHistory = history.partyRoleHistory ?? {
        // Migración suave: el historial antiguo solo guardaba Camarero.
        bartender: history.lastBartenders ?? [],
    };
    const assigned = new Map<string, PartyRoleId>();
    const roles = partyRolesForTable(players.length);
    for (const role of roles) {
        const candidates = players.filter(p => !assigned.has(p.id));
        // El segundo Bufón tampoco repite al primero de esta ronda:
        // ya está en `assigned` y queda fuera de candidatos.
        const picked = weightedPick(
            candidates, roleHistory[role], rng,
            roles.filter(r => r === role).length
        );
        if (picked) assigned.set(picked.id, role);
    }
    return players.map(p => ({ ...p, partyRole: assigned.get(p.id) ?? 'civil' }));
};

/** IDs por rol para persistir en la transacción de ronda. */
export const partyRoleIdsFrom = (players: GamePlayer[]): PartyRoleHistory => {
    const ids: PartyRoleHistory = {};
    for (const p of players) {
        if (p.partyRole && p.partyRole !== 'civil') {
            ids[p.partyRole] = [...(ids[p.partyRole] ?? []), stableHistoryKey(p)];
        }
    }
    return ids;
};

// --- OBJETIVO DE RETO: sorteo con memoria, sin datos de la ronda ---
export const pickPartyTarget = (
    players: Array<{ id: string; name: string }>,
    recentTargetIds: string[] = [],
    rng: () => number = Math.random
): { id: string; name: string } | null => {
    if (players.length === 0) return null;
    const fresh = players.filter(p => !recentTargetIds.includes(stableHistoryKey(p)));
    const pool = fresh.length > 0 ? fresh : players;
    return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
};

// --- BATERÍA (solo se consulta con Fiesta activo; ver hook) ---
export const getBatteryLevel = async (): Promise<number | null> => {
    if ('getBattery' in navigator) {
        try {
            // @ts-ignore: Battery Status API no está en lib.dom estándar
            const battery = await navigator.getBattery();
            return Math.round(battery.level * 100);
        } catch {
            return null;
        }
    }
    // Sin Battery API no se inventa un 100 %: las plantillas de
    // bateria simplemente no salen.
    return null;
};

// --- MENSAJES ---
export interface PartyMessageOptions {
    rng?: () => number;
    /** IDs de objetivos recientes de la sesión (anti-repetición). */
    recentTargetIds?: string[];
    /** Se llama con el objetivo elegido para guardarlo en sesión. */
    onTargetPicked?: (playerId: string) => void;
    now?: Date;
    /** Retos sociales sin alcohol (ajuste partyAlcoholFree). */
    alcoholFree?: boolean;
    /**
     * Bolsa anti-repetición por pool (clave → plantillas restantes).
     * Vive en el hook (sesión); cada plantilla sale una vez antes de
     * rebarajar el pool.
     */
    bags?: Map<string, string[]>;
    /** Nombre público de la categoría en juego, si se conoce sin delatar. */
    categoryName?: string;
    /**
     * Contador real de rondas Fiesta de la sesión. La superficie
     * visible lee la foto sellada (contador anterior a confirmar),
     * pero el contador no deriva de roles: sin esto el brindis de
     * cierre de la primera ronda decía «0 rondas Fiesta».
     */
    nightRounds?: number;
}

/** Saca una plantilla de la bolsa del pool, rebarajando al agotarla. */
export const drawFromBag = (
    poolKey: string,
    pool: string[],
    bags: Map<string, string[]>,
    rng: () => number
): string => {
    let bag = bags.get(poolKey);
    // Podar contra el pool actual: la bolsa vive toda la sesión y
    // el pool cambia con la mesa (roles presentes) y la batería;
    // sin podar salían plantillas de otra mesa («ALGUACIL…» en
    // mesa de 3, «Batería al %» sin dato).
    if (bag && bag.length > 0) {
        const valid = new Set(pool);
        bag = bag.filter(template => valid.has(template));
        bags.set(poolKey, bag);
    }
    if (!bag || bag.length === 0) {
        bag = [...pool];
        for (let i = bag.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [bag[i], bag[j]] = [bag[j], bag[i]];
        }
        bags.set(poolKey, bag);
    }
    return bag.pop() as string;
};

const injectVariables = (
    template: string,
    gameState: GameState,
    battery: number | null,
    currentPlayerIndexOverride: number | undefined,
    options: PartyMessageOptions,
    phase: PartyMessagePhase = 'setup'
): string => {
    const rng = options.rng ?? Math.random;
    let result = template;
    const now = options.now ?? new Date();
    const timeString = now.getHours() + ':' + (now.getMinutes() < 10 ? '0' : '') + now.getMinutes();

    let targetId: string | undefined;
    if (result.includes('{TARGET}')) {
        const target = pickPartyTarget(gameState.players, options.recentTargetIds, rng);
        targetId = target?.id;
        if (target) options.onTargetPicked?.(stableHistoryKey(target));
        result = result.replace(/{TARGET}/g, target ? target.name : 'alguien');
    }
    if (result.includes('{RANDOM_PLAYER}')) {
        // Duelo contra uno mismo: con {TARGET} en la plantilla, el
        // rival se sortea entre los demás (antes 1/6 en mesa de 6).
        const rivals = targetId
            ? gameState.players.filter(p => p.id !== targetId)
            : gameState.players;
        const randomP = rivals[Math.floor(rng() * rivals.length)];
        result = result.replace(/{RANDOM_PLAYER}/g, randomP ? randomP.name : 'alguien');
    }
    // {CURRENT_PLAYER}: quien tiene el móvil según el orden de
    // revelado (gameData), no según la lista de setup.
    if (result.includes('{CURRENT_PLAYER}')) {
        const idx = currentPlayerIndexOverride ?? gameState.currentPlayerIndex;
        const currentP = gameState.gameData[idx] ?? gameState.players[idx];
        result = result.replace(/{CURRENT_PLAYER}/g, currentP ? currentP.name : 'el jugador actual');
    }
    if (result.includes('{PLAYER_1}')) {
        const firstPlayer = gameState.players[0];
        result = result.replace(/{PLAYER_1}/g, firstPlayer ? firstPlayer.name : 'el primer jugador');
    }
    // {BARTENDER} solo en resultados: en setup aún no hay Camarero
    // de esta ronda y gameData es la ronda anterior (nombrarlo era
    // señalar a quien lo fue, no a quien lo es); en revelado
    // delataría un rol que aún no se ha visto en la carta.
    if (result.includes('{BARTENDER}')) {
        const barman = phase === 'results'
            ? gameState.gameData.find(p => p.partyRole === 'bartender')
            : undefined;
        result = result.replace(/{BARTENDER}/g, barman ? barman.name : 'el Camarero');
    }
    // {CATEGORY}: nombre público de la categoría; nunca la palabra.
    result = result.replace(/{CATEGORY}/g, options.categoryName || 'la categoría de la ronda');
    const nightRounds = options.nightRounds ?? gameState.partyState.sessionPartyRounds ?? 0;
    result = result.replace(/{NIGHT_ROUNDS} rondas/g, nightRounds === 1 ? '1 ronda' : `${nightRounds} rondas`);
    result = result.replace(/{NIGHT_ROUNDS}/g, String(nightRounds));
    result = result.replace(/{BATTERY}/g, battery === null ? '' : battery.toString());
    result = result.replace(/{TIME}/g, timeString);
    // Concordancia de la una: «es la 1:05», «a la 1:05».
    if (now.getHours() === 1) {
        result = result
            .replace(/\bson las 1:/g, 'es la 1:')
            .replace(/\bSon las 1:/g, 'Es la 1:')
            .replace(/\ba las 1:/g, 'a la 1:');
    }
    return result;
};

const PROMPTS: Record<PartyIntensity, string[]> = {
    aperitivo: [
        'CALIBRACIÓN: {TARGET}, tienes cara de sed. Inicia el protocolo con un trago corto.',
        'ROMPEHIELOS: {RANDOM_PLAYER}, cuenta un chiste malo o bebe un trago.',
        'DATOS: {PLAYER_1}, eres el primero en la lista. Bebe por liderazgo.',
        'Batería al {BATTERY} %. Si tienes menos energía que el móvil, bebe un trago.',
        'MODO CALENTAMIENTO: {BARTENDER}, manda un trago a quien veas más sobrio.',
        'APERITIVO: {TARGET}, brinda por {CATEGORY}. Trago corto y a repartir.',
        'BRINDIS DE MESA: a las {TIME} empieza la noche. Quien no brinde, bebe.',
        'CALENTAMIENTO: {RANDOM_PLAYER}, imita el sonido de abrir una botella o bebe un trago.',
        'ALGUACIL: silencio de brindis en cuanto el Alguacil levante la copa. Quien hable antes de brindar, bebe.',
        'CRONISTA: el Cronista ya está tomando notas mentales. {RANDOM_PLAYER}, dale material: brinda y cuenta algo breve.',
        'ANFITRIÓN: el Anfitrión puede declarar pausa de agua cuando la mesa lo necesite. De momento, {TARGET}, trago corto.',
    ],
    hora_punta: [
        'KARMA: {TARGET}, el sorteo te ha elegido. La mesa exige un sacrificio etílico.',
        'DUELO TÁCTICO: {RANDOM_PLAYER} elige a un rival. El primero en parpadear bebe 2 tragos.',
        'CAMARERO: {BARTENDER} elige a la persona más sospechosa. Esa persona bebe.',
        'Silencio incómodo detectado. El último en hablar bebe.',
        'Atención: si llevas ropa blanca, el sistema te ha marcado. Bebe un trago.',
        'INMUNIDAD VIP: el VIP puede pasar su trago a quien quiera. Que lo use con cabeza.',
        'HORA PUNTA: llevamos {NIGHT_ROUNDS} rondas Fiesta. {TARGET}, trago de celebración.',
        'CATEGORÍA EN JUEGO: quien no sepa decir algo de {CATEGORY} en cinco segundos, bebe.',
        'RELOJ: son las {TIME}. {RANDOM_PLAYER}, bebe por cada hora que llevéis despiertos… solo un trago, no exageremos.',
        'ALGUACIL: el Alguacil manda en los brindis. Quien brinde sin su permiso, bebe otro trago.',
        'CRONISTA: {TARGET}, el Cronista te está mirando. Haz algo digno de la anécdota de la noche o bebe.',
        'ANFITRIÓN: pausa de agua si el Anfitrión la declara. Si nadie la declara, {RANDOM_PLAYER} brinda por la mesa.',
    ],
    after_hours: [
        'CAOS TOTAL: {TARGET}, el sorteo no admite discusiones: trago largo.',
        'CADENA: {RANDOM_PLAYER} bebe. El jugador a su derecha también. Y el siguiente...',
        'BORRACHERA VISUAL: Si puedes leer esto sin cerrar un ojo, bebe un trago.',
        'El Camarero ({BARTENDER}) es la ley. Si dice que bebas, bebes.',
        'BUFÓN: El Bufón debe contar una historia vergonzosa o todos beben un trago por pena.',
        'DESPUÉS DE HORAS: {NIGHT_ROUNDS} rondas y seguís aquí. Brindis general, trago corto.',
        'DUELO DE MIRADAS: {TARGET} contra {RANDOM_PLAYER}. Quien ría primero, bebe.',
        'ÚLTIMA CATEGORÍA: {CATEGORY} manda. Quien falle al nombrarla de memoria, bebe.',
        'BUFÓN: el Bufón elige a su compañero de brindis. Si no hace reír a nadie, bebe él.',
        'CRONISTA: la anécdota de la noche se está escribiendo sola. {TARGET}, trago largo por el capítulo de hoy.',
        'ALGUACIL: silencio de brindis, orden del Alguacil. El primero que hable, bebe.',
    ],
    resaca: [
        'PROTOCOLO SEGURIDAD: Todos beben un trago de AGUA. Ahora.',
        'Silencio. Bajad el volumen. {RANDOM_PLAYER}, susurra tu defensa.',
        'La luz molesta. El primero en quejarse del brillo, bebe agua.',
        'RESACA: {TARGET}, reparte agua como si fuera oro. La mesa te lo agradecerá mañana.',
        'MODO SUAVE: brindis con agua y a bajar el ritmo. Son las {TIME}.',
        'ANFITRIÓN: el Anfitrión declara pausa de agua oficial. Todo el mundo respira y bebe agua.',
        'CRONISTA: {RANDOM_PLAYER}, resume la noche en una frase bajito. La mesa brinda con agua.',
        'MODO SUAVE: {TARGET}, elige la música tranquila de fondo. Brindis con agua y sin prisa.',
    ],
};

/**
 * Pool sin alcohol: retos sociales equivalentes por intensidad.
 * Ningún mensaje menciona alcohol ni beberlo; el agua sí puede
 * aparecer como brindis. Lo garantiza scripts/test-fiesta.mjs.
 */
const PROMPTS_ALCOHOL_FREE: Record<PartyIntensity, string[]> = {
    aperitivo: [
        'ROMPEHIELOS: {RANDOM_PLAYER}, cuenta un chiste malo o haz mímica de un animal durante diez segundos.',
        'CALIBRACIÓN: {TARGET}, preséntate como si fueras un personaje de {CATEGORY}.',
        'DATOS: {PLAYER_1}, eres el primero en la lista. Elige el saludo oficial de la mesa.',
        'Batería al {BATTERY} %. Si tienes menos energía que el móvil, haz cinco sentadillas.',
        'MODO CALENTAMIENTO: {BARTENDER}, encarga un reto social a quien veas más dormido.',
        'BRINDIS CON AGUA: a las {TIME} empieza la noche. Todo el mundo brinda con agua.',
        'CONFESIÓN LIGERA: {TARGET}, di tu placer culpable más inofensivo o imita a un presentador de teletienda.',
        'CALENTAMIENTO: {RANDOM_PLAYER}, di el abecedario al revés hasta donde llegues. La mesa cuenta.',
        'ALGUACIL: silencio de brindis con agua en cuanto el Alguacil levante la mano. Quien hable antes, hace mímica.',
        'CRONISTA: el Cronista ya está tomando notas mentales. {RANDOM_PLAYER}, dale material: cuenta algo breve y gracioso.',
        'ANFITRIÓN: el Anfitrión puede declarar pausa de agua cuando la mesa lo necesite. De momento, {TARGET}, elige el saludo de la ronda.',
    ],
    hora_punta: [
        'KARMA SOCIAL: {TARGET}, el sorteo te ha elegido: mímica de {CATEGORY} hasta que alguien acierte.',
        'DUELO TÁCTICO: {RANDOM_PLAYER} elige a un rival. El primero en parpadear hace una imitación.',
        'CAMARERO: {BARTENDER} elige a la persona más sospechosa. Esa persona cuenta una anécdota vergonzosa.',
        'Silencio incómodo detectado. El último en hablar hace mímica de una película.',
        'Atención: si llevas ropa blanca, el sistema te ha marcado. Baila diez segundos.',
        'INMUNIDAD VIP: el VIP puede pasar su reto a quien quiera. Que lo use con cabeza.',
        'HORA PUNTA: llevamos {NIGHT_ROUNDS} rondas Fiesta. {TARGET}, elige la canción mental de la mesa y tararéala.',
        'CATEGORÍA EN JUEGO: quien no sepa decir algo de {CATEGORY} en cinco segundos, hace mímica.',
        'RELOJ: son las {TIME}. {RANDOM_PLAYER}, cuenta qué harías con una hora extra esta noche.',
        'ALGUACIL: el Alguacil manda en los brindis con agua. Quien brinde sin su permiso, hace una imitación.',
        'CRONISTA: {TARGET}, el Cronista te está mirando. Haz algo digno de la anécdota de la noche.',
        'ANFITRIÓN: pausa de agua si el Anfitrión la declara. Si nadie la declara, {RANDOM_PLAYER} propone un brindis con agua.',
    ],
    after_hours: [
        'CAOS TOTAL: {TARGET}, el sorteo no admite discusiones: mímica imposible, la mesa juzga.',
        'CADENA: {RANDOM_PLAYER} empieza una historia con una frase. Cada jugador añade otra.',
        'VISIÓN NOCTURNA: si puedes leer esto sin cerrar un ojo, guiña a la mesa y haz una reverencia.',
        'El Camarero ({BARTENDER}) es la ley. Si te encarga un reto social, lo haces.',
        'BUFÓN: el Bufón debe contar una historia vergonzosa o todos hacen mímica por pena.',
        'DESPUÉS DE HORAS: {NIGHT_ROUNDS} rondas y seguís aquí. Brindis con agua y foto mental de la mesa.',
        'DUELO DE MIRADAS: {TARGET} contra {RANDOM_PLAYER}. Quien ría primero, imita al otro.',
        'ÚLTIMA CATEGORÍA: {CATEGORY} manda. Quien falle al nombrarla de memoria, hace mímica.',
        'BUFÓN: el Bufón elige compañero de reto. Si no hace reír a nadie, reto para él.',
        'CRONISTA: la anécdota de la noche se está escribiendo sola. {TARGET}, ponle título en voz alta.',
        'ALGUACIL: silencio de brindis con agua, orden del Alguacil. El primero que hable, hace mímica.',
    ],
    resaca: [
        'PROTOCOLO SEGURIDAD: brindis con agua para todos. Ahora.',
        'Silencio. Bajad el volumen. {RANDOM_PLAYER}, susurra tu defensa.',
        'La luz molesta. El primero en quejarse del brillo, reparte agua.',
        'RESACA: {TARGET}, reparte agua como si fuera oro. La mesa te lo agradecerá mañana.',
        'MODO SUAVE: brindis con agua y a bajar el ritmo. Son las {TIME}.',
        'ANFITRIÓN: el Anfitrión declara pausa de agua oficial. Todo el mundo respira.',
        'CRONISTA: {RANDOM_PLAYER}, resume la noche en una frase bajito. La mesa brinda con agua.',
        'MODO SUAVE: {TARGET}, elige la música tranquila de fondo. Brindis con agua y sin prisa.',
    ],
};

/**
 * Durante el revelado, prompts neutros: nada de roles (Camarero,
 * VIP, Bufón, Cronista, Anfitrión), objetivos con datos ni
 * instrucciones sobre la palabra. Solo fiesta genérica y, como
 * mucho, el nombre público de quien tiene el móvil.
 */
const REVEALING_PROMPTS = [
    'Móvil entregado. {CURRENT_PLAYER}, si llevas algo rojo, bebe un trago antes de pasar el móvil.',
    '¡ALTO! Antes de pasar el móvil, el último en brindar bebe un trago.',
    'Batería al {BATTERY} % y la mesa al cien por cien. Quien tenga el móvil, trago corto.',
    'Silencio incómodo detectado. El último en hablar bebe un trago.',
    'Si puedes leer esto sin cerrar un ojo, bebe un trago.',
    'Cadena: quien tenga el móvil bebe, y el jugador a su derecha también.',
    'Pase de móvil con estilo: {CURRENT_PLAYER}, brinda antes de entregarlo o bebe un trago.',
    'La mesa aguanta la respiración. El último en soltar el aire, bebe un trago.',
    'Son las {TIME}. Quien tenga el móvil, trago corto y a seguir pasando.',
    'Regla de la casa: móvil en mano, trago en la otra. Sin derramar.',
];

const REVEALING_PROMPTS_ALCOHOL_FREE = [
    'Móvil entregado. {CURRENT_PLAYER}, si llevas algo rojo, saluda a la mesa como una estrella antes de pasar el móvil.',
    '¡ALTO! Antes de pasar el móvil, brindis con agua de toda la mesa.',
    'Batería al {BATTERY} %. Si tienes menos energía que el móvil, estírate como un gato.',
    'Silencio incómodo detectado. El último en hablar hace mímica de un aplauso.',
    'Si puedes leer esto sin cerrar un ojo, guiña a quien tengas enfrente.',
    'Cadena: quien tenga el móvil choca los cinco con el jugador a su derecha.',
    'Pase de móvil con estilo: {CURRENT_PLAYER}, saluda a la mesa antes de entregarlo.',
    'La mesa aguanta la respiración. El último en soltar el aire, hace mímica de un pez.',
    'Son las {TIME}. Quien tenga el móvil, brindis con agua y a seguir pasando.',
    'Regla de la casa: móvil en mano, sonrisa en la otra. Sin derramar ni una.',
];

/**
 * Cierre neutro al llegar a resultados. Sin ganador ni perdedor: la
 * app no sabe cómo acabó la discusión en la mesa. Tampoco nombra al
 * impostor, porque la pantalla de resultados aún puede estar sin
 * descifrar.
 */
const CLOSING_PROMPTS = [
    'BRINDIS DE CIERRE: la mesa brinda por la ronda. {TARGET}, tú marcas el ritmo.',
    'FIN DE RONDA: {RANDOM_PLAYER} propone el brindis y la mesa sirve.',
    'CIERRE FIESTA: un trago por la palabra que fue y por la que vendrá.',
    'PROTOCOLO DESCANSO: agua para todos antes de la siguiente ronda. El Bufón, que haga reír a la mesa.',
    'CIERRE: {NIGHT_ROUNDS} rondas Fiesta esta noche. Brindis por la ronda y a la siguiente.',
    'CRONISTA: que el Cronista cuente la anécdota de la ronda en una frase. Brindis de la mesa.',
    'CIERRE FIESTA: {TARGET} elige quién brinda a su salud. Trago corto y a la siguiente.',
    'FIN DE RONDA: agua primero, brindis después. La noche sigue.',
];

const CLOSING_PROMPTS_ALCOHOL_FREE = [
    'BRINDIS DE CIERRE: la mesa brinda con agua por la ronda. {TARGET}, tú marcas el ritmo.',
    'FIN DE RONDA: {RANDOM_PLAYER} propone el brindis con agua y reparte los retos.',
    'CIERRE FIESTA: una ovación por la palabra que fue y por la que vendrá.',
    'PROTOCOLO DESCANSO: agua para todos antes de la siguiente ronda. El Bufón, que haga reír a la mesa.',
    'CIERRE: {NIGHT_ROUNDS} rondas Fiesta esta noche. Brindis con agua por la ronda y a la siguiente.',
    'CRONISTA: que el Cronista cuente la anécdota de la ronda en una frase. Brindis con agua de la mesa.',
    'CIERRE FIESTA: {TARGET} elige quién le hace un reto amistoso. Y a la siguiente.',
    'FIN DE RONDA: agua primero, ovación después. La noche sigue.',
];

/** Pools exportados para tests (sin alcohol / no delación). */
export const PARTY_PROMPT_POOLS = {
    alcohol: PROMPTS,
    alcoholFree: PROMPTS_ALCOHOL_FREE,
    revealing: REVEALING_PROMPTS,
    revealingAlcoholFree: REVEALING_PROMPTS_ALCOHOL_FREE,
    closing: CLOSING_PROMPTS,
    closingAlcoholFree: CLOSING_PROMPTS_ALCOHOL_FREE,
};

export type PartyMessagePhase = 'setup' | 'revealing' | 'results';

export const getPartyMessage = (
    phase: PartyMessagePhase,
    gameState: GameState,
    battery: number | null,
    currentPlayerIndexOverride?: number,
    options: PartyMessageOptions = {}
): string => {
    const rng = options.rng ?? Math.random;
    const alcoholFree = options.alcoholFree ?? gameState.settings.partyAlcoholFree ?? false;
    const sessionRounds = options.nightRounds ?? gameState.partyState.sessionPartyRounds ?? 0;
    // En setup el mensaje anuncia la ronda que viene; en revelado y
    // resultados, la que se está jugando.
    const intensity = calculatePartyIntensity(
        phase === 'setup' ? sessionRounds + 1 : Math.max(1, sessionRounds),
        options.now ?? new Date(),
        gameState.settings.partyIntensity ?? 'auto'
    );
    // Resaca baja el ritmo en TODAS las fases: revelado y cierre
    // usaban siempre los pools con alcohol y pedían un trago en
    // cada pase de móvil justo cuando la mesa quiere agua.
    const softPools = alcoholFree || intensity === 'resaca';
    const rawPool = phase === 'revealing'
        ? (softPools ? REVEALING_PROMPTS_ALCOHOL_FREE : REVEALING_PROMPTS)
        : phase === 'results'
            ? (softPools ? CLOSING_PROMPTS_ALCOHOL_FREE : CLOSING_PROMPTS)
            : (alcoholFree ? PROMPTS_ALCOHOL_FREE[intensity] : PROMPTS[intensity]);
    // Nada de citar roles que no están en esta mesa (mesa de 3: solo
    // Camarero; sin VIP ni Bufón que valgan).
    const presentRoles = new Set<PartyRoleId>(
        phase === 'setup'
            ? partyRolesForTable(gameState.players.length)
            : gameState.gameData.map(p => p.partyRole).filter((r): r is PartyRoleId => !!r && r !== 'civil')
    );
    const roleMentions: Array<[RegExp, PartyRoleId]> = [
        [/\bVIP\b/, 'vip'],
        [/Bufón/, 'bufon'],
        [/Cronista/, 'cronista'],
        [/Anfitrión/, 'anfitrion'],
        [/Alguacil/, 'alguacil'],
    ];
    const pool = (rawPool || []).filter(template =>
        roleMentions.every(([pattern, role]) => !pattern.test(template) || presentRoles.has(role)) &&
        (battery !== null || !template.includes('{BATTERY}')) &&
        // Sin categoría única conocida no se nombra «la categoría
        // de la ronda» en la sala: la instrucción era imposible.
        (!!options.categoryName || !template.includes('{CATEGORY}'))
    );
    if (pool.length === 0) return '';
    const poolKey = `${phase}:${intensity}:${softPools ? 'sin' : 'con'}`;
    const template = options.bags
        ? drawFromBag(poolKey, pool, options.bags, rng)
        : pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
    return injectVariables(template, gameState, battery, currentPlayerIndexOverride, options, phase);
};
