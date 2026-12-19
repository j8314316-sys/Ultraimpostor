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

/**
 * Retira caracteres de control y de dirección de texto (bidi) de un
 * texto visible: un nombre con U+202E se lee al revés en la puerta de
 * paso y puede suplantar a otro jugador; los controles C0/C1 no pintan
 * nada y solo ensucian claves y exportaciones. No se toca U+200C/U+200D
 * (ZWNJ/ZWJ): hacen falta en emoji compuestos y en algunos alfabetos.
 */
export const stripTextControls = (text: string): string =>
    text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '');

/**
 * Recorta a `max` grafemas sin partir emoji ni dejar surrogates
 * solitarios: `slice` corta por unidades UTF-16 y un nombre con
 * emoji al borde quedaba con medio carácter (� en la puerta).
 */
export const truncateText = (text: string, max: number): string => {
    if (max <= 0) return '';
    const Segmenter = (Intl as unknown as {
        Segmenter?: new (locale: string, options: { granularity: string }) => {
            segment: (input: string) => Iterable<{ segment: string }>;
        };
    }).Segmenter;
    if (Segmenter) {
        const parts: string[] = [];
        for (const part of new Segmenter('es', { granularity: 'grapheme' }).segment(text)) {
            if (parts.length >= max) break;
            parts.push(part.segment);
        }
        return parts.join('');
    }
    return Array.from(text).slice(0, max).join('');
};

/**
 * Escribe una clave propia en un registro aunque la clave sea
 * «__proto__»: la asignación normal cambiaría el prototipo del objeto
 * y la entrada se perdería (un jugador llamado así perdía sus
 * estadísticas y su progresión). Las claves vienen de nombres de
 * jugador y palabras propias, así que todo registro claveado por
 * texto del usuario debe escribir con esto y leer con `ownValue`.
 */
export const setOwnProperty = <T>(
    record: Record<string, T>,
    key: string,
    value: T
): void => {
    Object.defineProperty(record, key, {
        value, enumerable: true, writable: true, configurable: true,
    });
};

/**
 * Lee una clave propia sin heredar del prototipo: sin esto, un
 * jugador llamado «constructor» o «__proto__» sin historial heredaba
 * una función/objeto truthy donde se esperaba su vault/progresión.
 */
export const ownValue = <T>(
    record: Record<string, T> | undefined | null,
    key: string
): T | undefined =>
    record && Object.prototype.hasOwnProperty.call(record, key)
        ? record[key]
        : undefined;

/** Límite único de nombre visible, al crear y al recuperar. */
export const MAX_PLAYER_NAME_GRAPHEMES = 40;

/**
 * Nombre tal como entra en mesa y perfil: sin controles, recortado
 * y a 40 grafemas. Crear y recuperar usan esto mismo; antes crear
 * no limitaba y dos nombres que diferían tras el carácter 40 se
 * aceptaban para colisionar al recargar (auditoría externa).
 */
export const cleanPlayerName = (name: string): string =>
    truncateText(stripTextControls(name).trim(), MAX_PLAYER_NAME_GRAPHEMES);

export const normalizePlayerName = (name: string): string =>
    stripTextControls(name)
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
        // Truncar ANTES de deduplicar: dos nombres que solo difieren
        // tras el carácter 40 quedaban idénticos en la puerta y
        // compartían clave de estadísticas.
        const name = cleanPlayerName(entry.name);
        if (!name) continue;
        const nameKey = normalizePlayerName(name);
        if (seenNames.has(nameKey)) continue;
        seenNames.add(nameKey);
        // ID gigante (importación/corrupción): se regenera como el
        // repetido; conservarlo inflaba el almacén en cada guardado.
        let id = typeof entry.id === 'string' && entry.id && entry.id.length <= 128
            ? entry.id : createPlayerId();
        if (seenIds.has(id)) id = createPlayerId();
        seenIds.add(id);
        // Campos conocidos saneados: un avatarIdx negativo o un
        // profileId no-string de datos corruptos/importados no debe
        // llegar a la UI. El resto de campos los sanea quien conoce
        // el tipo concreto (p. ej. sanitizeInProgressRound).
        const clean = { ...entry, id, name } as unknown as Record<string, unknown>;
        if (typeof clean.avatarIdx === 'number' && Number.isFinite(clean.avatarIdx)) {
            clean.avatarIdx = Math.min(11, Math.max(0, Math.round(clean.avatarIdx)));
        } else {
            delete clean.avatarIdx;
        }
        if (typeof clean.profileId !== 'string' || !clean.profileId ||
            clean.profileId.length > 128) delete clean.profileId;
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
        const existing = ownValue(result, normalized);
        if (!existing || score(value) > score(existing)) {
            setOwnProperty(result, normalized, value);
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

/**
 * Lista de jugadores de mesa con lista blanca de campos: lo que entra
 * de persistencia o de una importación debug no arrastra campos
 * ajenos (un `word`/`role` plantado en el JSON viajaba en el estado,
 * se persistía en la sesión y salía en la siguiente exportación).
 */
export const sanitizePlayerList = (
    players: unknown
): Array<{ id: string; name: string; avatarIdx?: number; profileId?: string }> =>
    sanitizePlayers<NamedPlayer & { avatarIdx?: number; profileId?: string }>(players)
        .map(p => ({
            id: p.id,
            name: p.name,
            ...(p.avatarIdx !== undefined ? { avatarIdx: p.avatarIdx } : {}),
            ...(p.profileId ? { profileId: p.profileId } : {}),
        }));
