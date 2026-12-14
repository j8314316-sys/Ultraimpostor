/**
 * Identidad de jugador (Fase 1).
 *
 * Dentro de una ronda, un jugador se identifica por su `id` único.
 * Entre sesiones, las estadísticas históricas (vault INFINITUM y
 * progresión XP) se siguen claveando por el nombre normalizado, porque
 * el banco de jugadores guarda nombres y un id nuevo al re-añadir a la
 * misma persona perdería su historial. La normalización (trim, espacios
 * colapsados, minúsculas y sin acentos) hace que "José", " jose " y
 * "JOSE" sean la misma identidad: no pueden coexistir en una partida y
 * comparten estadísticas. Los almacenes guardados con la clave antigua
 * (trim + minúsculas, con acentos) se migran al cargar con
 * `rekeyByNormalizedName`, sin borrar datos: si dos claves antiguas
 * colisionan al normalizar, se conserva la entrada con más historial.
 */

export const normalizePlayerName = (name: string): string =>
    name
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

/** Clave de estadísticas históricas para un jugador (ver cabecera). */
export const statsKeyForName = (name: string): string => normalizePlayerName(name);

/**
 * Clave estable para historiales de anti-repetición entre rondas
 * (iniciador, roles Fiesta, compañeros Nexus, paranoia espacial).
 * El `id` de jugador se regenera al quitar y re-añadir a la misma
 * persona, así que guardar ids ahí reseteaba la anti-repetición;
 * la clave de historial es la misma que la de estadísticas.
 * Los historiales antiguos con ids simplemente no coinciden con
 * nadie y caducan solos por el tope de la lista.
 */
export const stableHistoryKey = (player: { name: string }): string =>
    statsKeyForName(player.name);

let fallbackCounter = 0;

/** ID único no colisionable en altas rápidas (antes: Date.now()). */
export const createPlayerId = (): string => {
    const cryptoObj = globalThis.crypto;
    if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
        return cryptoObj.randomUUID();
    }
    fallbackCounter += 1;
    return `p_${Date.now().toString(36)}_${fallbackCounter.toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
};

export interface NamedPlayer {
    id: string;
    name: string;
}

/** Jugador ya presente con el mismo nombre normalizado, si existe. */
export const findDuplicatePlayer = <T extends NamedPlayer>(
    players: T[],
    candidateName: string
): T | undefined => {
    const key = normalizePlayerName(candidateName);
    if (!key) return undefined;
    return players.find(p => normalizePlayerName(p.name) === key);
};

/**
 * Sanea una lista de jugadores cargada de persistencia: descarta
 * entradas inválidas, duplicados por nombre normalizado (se queda la
 * primera) y regenera ids ausentes o repetidos.
 */
export const sanitizePlayers = <T extends NamedPlayer>(players: unknown): T[] => {
    if (!Array.isArray(players)) return [];
    const seenNames = new Set<string>();
    const seenIds = new Set<string>();
    const result: T[] = [];
    for (const raw of players) {
        if (!raw || typeof raw !== 'object') continue;
        const entry = raw as T;
        if (typeof entry.name !== 'string' || !entry.name.trim()) continue;
        const nameKey = normalizePlayerName(entry.name);
        if (seenNames.has(nameKey)) continue;
        seenNames.add(nameKey);
        let id = typeof entry.id === 'string' && entry.id ? entry.id : createPlayerId();
        if (seenIds.has(id)) id = createPlayerId();
        seenIds.add(id);
        // Campos conocidos saneados: un avatarIdx negativo o un
        // profileId no-string de datos corruptos/importados no debe
        // llegar a la UI. El resto de campos los sanea quien conoce
        // el tipo concreto (p. ej. sanitizeInProgressRound).
        const clean = { ...entry, id, name: entry.name.trim().slice(0, 40) } as unknown as Record<string, unknown>;
        if (typeof clean.avatarIdx === 'number' && Number.isFinite(clean.avatarIdx)) {
            clean.avatarIdx = Math.min(11, Math.max(0, Math.round(clean.avatarIdx)));
        } else {
            delete clean.avatarIdx;
        }
        if (typeof clean.profileId !== 'string' || !clean.profileId) delete clean.profileId;
        result.push(clean as T);
        if (result.length >= 20) break;
    }
    return result;
};

/**
 * Migración suave de un almacén claveado por nombre: re-clavea cada
 * entrada a su nombre normalizado. Ante colisión (p. ej. "josé" y
 * "jose" guardados por separado) conserva la de mayor `score`
 * (más sesiones / más XP) para no duplicar ni perder el historial
 * principal. No toca el resto de campos.
 */
export const rekeyByNormalizedName = <T>(
    record: Record<string, T> | undefined | null,
    score: (value: T) => number
): Record<string, T> => {
    const result: Record<string, T> = {};
    if (!record || typeof record !== 'object') return result;
    for (const [key, value] of Object.entries(record)) {
        const normalized = normalizePlayerName(key);
        if (!normalized) continue;
        const existing = result[normalized];
        if (!existing || score(value) > score(existing)) {
            result[normalized] = value;
        }
    }
    return result;
};

/** Acota el número de impostores a un rango jugable: 1..min(5, jugadores-1). */
export const clampImpostorCount = (count: number, playerCount: number): number => {
    const max = Math.max(1, Math.min(5, playerCount - 1));
    if (!Number.isFinite(count)) return 1;
    return Math.min(max, Math.max(1, Math.round(count)));
};

/** Filtra una lista persistida de categorías a las que existen, sin duplicados. */
export const sanitizeCategoryList = (
    categories: unknown,
    validCategories: ReadonlySet<string>
): string[] => {
    if (!Array.isArray(categories)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const cat of categories) {
        if (typeof cat !== 'string') continue;
        if (!validCategories.has(cat) || seen.has(cat)) continue;
        seen.add(cat);
        result.push(cat);
    }
    return result;
};
