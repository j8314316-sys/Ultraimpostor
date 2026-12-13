import { GameState, PartyIntensity, GamePlayer, SocialRole } from '../types';

/**
 * Modo Fiesta (Fase 1): roles sociales y mensajes de ambiente.
 * Principio de la app: reparte y ambienta, nunca arbitra ni asume
 * quién ganó. Por eso no hay «tribunal» por resultado: al llegar a
 * resultados solo hay un brindis de cierre neutro, y durante el
 * revelado ningún mensaje nombra roles, palabra ni estadísticas.
 * La lógica es pura y el azar es inyectable para testear sin
 * flakiness (scripts/test-fiesta.mjs).
 */

export type PartyRoleId = Exclude<SocialRole, 'civil'>;
export type PartyRoleHistory = Partial<Record<PartyRoleId, string[]>>;

export const PARTY_ROLE_INFO: Record<PartyRoleId, { name: string; power: string }> = {
    bartender: {
        name: 'Camarero',
        power: 'Una vez por ronda puedes mandar un trago a quien quieras.',
    },
    vip: {
        name: 'VIP',
        power: 'Una vez por ronda puedes librarte de un reto y pasarlo a otra persona.',
    },
    alguacil: {
        name: 'Alguacil',
        power: 'Una vez por ronda puedes imponer silencio de brindis: quien hable antes de brindar, bebe.',
    },
    bufon: {
        name: 'Bufón',
        power: 'Si haces reír a la mesa antes del debate, eliges quién brinda contigo.',
    },
};

// --- INTENSIDAD ---
const INTENSITY_THRESHOLDS = {
    aperitivo: 2, // Rondas fiesta de sesión 1-2
    hora_punta: 6, // 3-6; desde la 7, after_hours
};

/**
 * Intensidad según rondas Fiesta de la sesión (no el contador
 * global: una sesión nueva vuelve a aperitivo). La franja 04-11 h
 * impone resaca por seguridad.
 */
export const calculatePartyIntensity = (sessionPartyRound: number, now: Date = new Date()): PartyIntensity => {
    const hour = now.getHours();
    if (hour >= 4 && hour < 11) return 'resaca';
    if (sessionPartyRound <= INTENSITY_THRESHOLDS.aperitivo) return 'aperitivo';
    if (sessionPartyRound <= INTENSITY_THRESHOLDS.hora_punta) return 'hora_punta';
    return 'after_hours';
};

// --- ROLES SOCIALES: sorteo ponderado anti-repetición ---
/**
 * Pesos por recencia en ESE rol: quien lo tuvo en la ronda anterior
 * casi nunca repite; quien nunca lo ha tenido, favorecido. Igual
 * para los cuatro roles (antes VIP/Alguacil eran deterministas por
 * estadísticas: siempre la misma persona y filtraba datos).
 */
const RECENCY_WEIGHTS = [0.001, 0.1, 0.3];
const NEVER_WEIGHT = 3.0;
const BASE_WEIGHT = 100;

const weightFor = (playerId: string, recentIds: string[] | undefined): number => {
    const idx = recentIds ? recentIds.indexOf(playerId) : -1;
    if (idx === -1) return BASE_WEIGHT * NEVER_WEIGHT;
    if (idx < RECENCY_WEIGHTS.length) return BASE_WEIGHT * RECENCY_WEIGHTS[idx];
    return BASE_WEIGHT;
};

const weightedPick = <T extends { id: string }>(
    candidates: T[],
    recentIds: string[] | undefined,
    rng: () => number
): T | null => {
    if (candidates.length === 0) return null;
    const weights = candidates.map(p => weightFor(p.id, recentIds));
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
    const rolesToAssign: PartyRoleId[] = players.length < 4
        ? ['bartender']
        : ['bartender', 'vip', 'alguacil', 'bufon'];
    for (const role of rolesToAssign) {
        const candidates = players.filter(p => !assigned.has(p.id));
        const picked = weightedPick(candidates, roleHistory[role], rng);
        if (picked) assigned.set(picked.id, role);
    }
    return players.map(p => ({ ...p, partyRole: assigned.get(p.id) ?? 'civil' }));
};

/** IDs por rol para persistir en la transacción de ronda. */
export const partyRoleIdsFrom = (players: GamePlayer[]): PartyRoleHistory => {
    const ids: PartyRoleHistory = {};
    for (const p of players) {
        if (p.partyRole && p.partyRole !== 'civil') ids[p.partyRole] = [p.id];
    }
    return ids;
};

// --- OBJETIVO DE RETO: sorteo con memoria, sin datos de la ronda ---
/**
 * Antes {TARGET} salía de viewTime y ratio de impostor (determinista
 * y delataba comportamiento). Ahora es sorteo entre jugadores
 * evitando a los últimos objetivos de la sesión.
 */
export const pickPartyTarget = (
    players: Array<{ id: string; name: string }>,
    recentTargetIds: string[] = [],
    rng: () => number = Math.random
): { id: string; name: string } | null => {
    if (players.length === 0) return null;
    const fresh = players.filter(p => !recentTargetIds.includes(p.id));
    const pool = fresh.length > 0 ? fresh : players;
    return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
};

// --- BATERÍA (solo se consulta con Fiesta activo; ver hook) ---
export const getBatteryLevel = async (): Promise<number> => {
    if ('getBattery' in navigator) {
        try {
            // @ts-ignore: Battery Status API no está en lib.dom estándar
            const battery = await navigator.getBattery();
            return Math.round(battery.level * 100);
        } catch {
            return 100;
        }
    }
    return 100;
};

// --- MENSAJES ---
export interface PartyMessageOptions {
    rng?: () => number;
    /** IDs de objetivos recientes de la sesión (anti-repetición). */
    recentTargetIds?: string[];
    /** Se llama con el objetivo elegido para guardarlo en sesión. */
    onTargetPicked?: (playerId: string) => void;
    now?: Date;
}

const injectVariables = (
    template: string,
    gameState: GameState,
    battery: number,
    currentPlayerIndexOverride: number | undefined,
    options: PartyMessageOptions
): string => {
    const rng = options.rng ?? Math.random;
    let result = template;
    const now = options.now ?? new Date();
    const timeString = now.getHours() + ':' + (now.getMinutes() < 10 ? '0' : '') + now.getMinutes();

    if (result.includes('{TARGET}')) {
        const target = pickPartyTarget(gameState.players, options.recentTargetIds, rng);
        if (target) options.onTargetPicked?.(target.id);
        result = result.replace(/{TARGET}/g, target ? target.name : 'alguien');
    }
    if (result.includes('{RANDOM_PLAYER}')) {
        const randomP = gameState.players[Math.floor(rng() * gameState.players.length)];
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
    // {BARTENDER} solo fuera del revelado: nombrarlo durante el
    // reparto delataría un rol que aún no se ha visto en la carta.
    if (result.includes('{BARTENDER}')) {
        const barman = gameState.gameData.find(p => p.partyRole === 'bartender');
        result = result.replace(/{BARTENDER}/g, barman ? barman.name : 'el Camarero');
    }
    result = result.replace(/{BATTERY}/g, battery.toString());
    result = result.replace(/{TIME}/g, timeString);
    return result;
};

const PROMPTS: Record<PartyIntensity, string[]> = {
    aperitivo: [
        'CALIBRACIÓN: {TARGET}, tienes cara de sed. Inicia el protocolo con un trago corto.',
        'ROMPHIELO: {RANDOM_PLAYER}, cuenta un chiste malo o bebe un trago.',
        'DATOS: {PLAYER_1}, eres el primero en la lista. Bebe por liderazgo.',
        'Batería al {BATTERY}%. Si tienes menos energía que el móvil, bebe un trago.',
        'MODO CALENTAMIENTO: {BARTENDER}, manda un trago a quien veas más sobrio.',
    ],
    hora_punta: [
        'KARMA: {TARGET}, el sorteo te ha elegido. La mesa exige un sacrificio etílico.',
        'DUELO TÁCTICO: {RANDOM_PLAYER} elige a un rival. El primero en parpadear bebe 2 tragos.',
        'CAMARERO: {BARTENDER} elige a la persona más sospechosa. Esa persona bebe.',
        'Silencio incómodo detectado. El último en hablar bebe.',
        'Atención: Si llevas ropa blanca, el sistema te ha marcado. Bebe un trago.',
        'INMUNIDAD VIP: El VIP puede mandar un trago a quien quiera. Si no hay VIP, beben todos.',
    ],
    after_hours: [
        'CAOS TOTAL: {TARGET}, el sorteo no admite discusiones: trago largo.',
        'CADENA: {RANDOM_PLAYER} bebe. El jugador a su derecha también. Y el siguiente...',
        'BORRACHERA VISUAL: Si puedes leer esto sin cerrar un ojo, bebe un trago.',
        'El Camarero ({BARTENDER}) es la ley. Si dice que bebas, bebes.',
        'BUFÓN: El Bufón debe contar una historia vergonzosa o todos beben un trago por pena.',
    ],
    resaca: [
        'PROTOCOLO SEGURIDAD: Todos beben un trago de AGUA. Ahora.',
        'Silencio. Bajad el volumen. {RANDOM_PLAYER}, susurra tu defensa.',
        'La luz molesta. El primero en quejarse del brillo, bebe agua.',
    ],
};

/**
 * Durante el revelado, prompts neutros: nada de roles (Camarero,
 * VIP, Bufón), objetivos con datos ni instrucciones sobre la
 * palabra. Solo fiesta genérica y, como mucho, el nombre público
 * de quien tiene el móvil.
 */
const REVEALING_PROMPTS = [
    'Móvil entregado. {CURRENT_PLAYER}, si llevas algo rojo, bebe un trago antes de pasar el móvil.',
    '¡STOP! Antes de pasar el móvil, el último en brindar bebe un trago.',
    'Batería al {BATTERY}%. Si tienes menos energía que el móvil, bebe un trago.',
    'Silencio incómodo detectado. El último en hablar bebe un trago.',
    'Si puedes leer esto sin cerrar un ojo, bebe un trago.',
    'Cadena: quien tenga el móvil bebe, y el jugador a su derecha también.',
];

/**
 * Cierre neutro al llegar a resultados. Sin ganador ni perdedor: la
 * app no sabe cómo acabó la discusión en la mesa. Tampoco nombra al
 * impostor, porque la pantalla de resultados aún puede estar sin
 * descifrar.
 */
const CLOSING_PROMPTS = [
    'BRINDIS DE CIERRE: sea quien sea el impostor, la mesa brinda. {TARGET}, tú marcas el ritmo.',
    'FIN DE RONDA: {RANDOM_PLAYER} propone el brindis. El Camarero ({BARTENDER}) sirve.',
    'CIERRE FIESTA: un trago por la palabra que fue y por la que vendrá.',
    'PROTOCOLO DESCANSO: agua para todos antes de la siguiente ronda. El Bufón, que haga reír a la mesa.',
];

export type PartyMessagePhase = 'setup' | 'revealing' | 'results';

export const getPartyMessage = (
    phase: PartyMessagePhase,
    gameState: GameState,
    battery: number,
    currentPlayerIndexOverride?: number,
    options: PartyMessageOptions = {}
): string => {
    const rng = options.rng ?? Math.random;
    const pool = phase === 'revealing'
        ? REVEALING_PROMPTS
        : phase === 'results'
            ? CLOSING_PROMPTS
            : PROMPTS[gameState.partyState.intensity];
    if (!pool || pool.length === 0) return '';
    const template = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
    return injectVariables(template, gameState, battery, currentPlayerIndexOverride, options);
};
