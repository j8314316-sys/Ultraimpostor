import { CategoryData, GameState, WordDifficultyLevel, WordDifficultySetting } from '../../types';

/**
 * Dificultad de la palabra para el impostor (Jose, 2026-12-19).
 *
 * Cada palabra se clasifica como fácil / normal / difícil DENTRO de
 * su categoría: la categoría ya la elige la mesa y marca el terreno
 * (no es lo mismo «difícil» en Objetos Cotidianos que en Filosofía),
 * y así toda categoría con palabras suficientes tiene los tres
 * niveles y el ajuste nunca se queda sin candidatas. La puntuación
 * es determinista y se deriva solo de lo que el catálogo ya tiene:
 *
 *   score = 0,35·rareza de pistas + 0,20·ambigüedad + 0,20·rareza
 *           de la palabra + 0,10·longitud + 0,05·confundibilidad
 *           con su par + 0,10·escasez de pistas
 *
 * - Rareza de pistas: pistas poco frecuentes en todo el catálogo
 *   («Resonancia», «Palés») delatan una palabra periférica, difícil
 *   de disimular; pistas comunes («Agua», «Casa») acompañan a
 *   palabras centrales que se disimulan con generalidades.
 * - Ambigüedad: pistas compartidas con muchas palabras de la
 *   categoría dejan muchos candidatos vivos: cuesta fijar la
 *   palabra exacta aunque se disimule bien.
 * - Rareza de la palabra: una palabra que el propio catálogo usa
 *   como pista de otras es vocabulario común de la mesa; una que
 *   nunca aparece como pista es un sustantivo específico.
 * - Longitud: señal débil de especificidad (capada; los nombres
 *   propios largos no deben dominar: una primera fórmula basada en
 *   longitud ponía «Britney Spears» como difícil y «Sitar» como
 *   fácil, y se descartó midiendo el catálogo entero).
 * - Confundibilidad: cercanía ortográfica con el par `imp` del
 *   catálogo (el señuelo que el autor consideró más parecido).
 * - Escasez de pistas: menos de 3 pistas (categorías propias) deja
 *   al impostor con menos ayuda.
 *
 * Nivel = tercil de la puntuación dentro de la categoría (empates
 * por orden alfabético, determinista). Categorías con menos de 6
 * palabras no tienen señal para terciles: todo normal, y el ajuste
 * degrada a «como siempre» en esa categoría en vez de forzar.
 *
 * Medido sobre el catálogo canónico (2.991 pares, 52 categorías) y
 * revisado a ojo por categoría en docs/DIFICULTAD-PALABRA.md.
 */

export const WORD_DIFFICULTY_LEVELS: readonly WordDifficultyLevel[] =
    ['easy', 'normal', 'hard'];

/** Mínimo de palabras para que los terciles signifiquen algo. */
export const MIN_WORDS_FOR_DIFFICULTY = 6;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

const normalizeKey = (text: string): string =>
    text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

const realHintList = (pair: CategoryData): string[] => {
    const hints = [...(pair.hints || [])];
    if (pair.hint && !hints.includes(pair.hint)) hints.push(pair.hint);
    return [...new Set(hints.map(h => h.trim()).filter(h => h.length > 0))];
};

const editDistance = (a: string, b: string): number => {
    const rows = Array.from({ length: a.length + 1 }, (_, i) => {
        const row = new Array<number>(b.length + 1).fill(0);
        row[0] = i;
        return row;
    });
    for (let j = 0; j <= b.length; j++) rows[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            rows[i][j] = Math.min(
                rows[i - 1][j] + 1,
                rows[i][j - 1] + 1,
                rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
            );
        }
    }
    return rows[a.length][b.length];
};

/**
 * Frecuencia global de cada pista en el catálogo cargado. Se cachea
 * por huella del contenido (categorías, civ y pistas): clavear solo
 * por nº total de pares dejaba la caché obsoleta al editar una
 * categoría propia sin cambiar el total, hasta recargar la app.
 * La huella recorre el catálogo una vez por selección de palabra
 * (2.991 pares: coste despreciable frente a clasificar).
 */
let cachedFrequency: { fingerprint: number; freq: Map<string, number> } | null = null;

const catalogFingerprint = (catalog: Record<string, CategoryData[]>): number => {
    // FNV-1a sobre ids, civ y pistas reales; el orden de inserción
    // del registro es estable para un mismo estado del catálogo.
    let hash = 0x811c9dc5;
    const mix = (text: string): void => {
        for (let i = 0; i < text.length; i++) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 0x01000193);
        }
        hash ^= 0x1f;
        hash = Math.imul(hash, 0x01000193);
    };
    for (const [categoryId, pairs] of Object.entries(catalog)) {
        mix(categoryId);
        for (const pair of pairs) {
            mix(pair.civ);
            for (const hint of realHintList(pair)) mix(hint);
        }
    }
    return hash >>> 0;
};

export const globalHintFrequency = (
    catalog: Record<string, CategoryData[]>
): Map<string, number> => {
    const fingerprint = catalogFingerprint(catalog);
    if (cachedFrequency && cachedFrequency.fingerprint === fingerprint) {
        return cachedFrequency.freq;
    }
    const freq = new Map<string, number>();
    for (const pairs of Object.values(catalog)) {
        for (const pair of pairs) {
            for (const hint of realHintList(pair)) {
                const key = normalizeKey(hint);
                freq.set(key, (freq.get(key) || 0) + 1);
            }
        }
    }
    cachedFrequency = { fingerprint, freq };
    return freq;
};

export interface WordDifficultyInfo {
    level: WordDifficultyLevel;
    /** Puntuación 0..1 (mayor = más difícil para el impostor). */
    score: number;
}

/**
 * Clasifica todas las palabras de una categoría. Devuelve un mapa
 * por `civ` (las civ son únicas dentro de una categoría tras la
 * deduplicación del catálogo y el saneado de propias).
 */
export const classifyCategoryWords = (
    pairs: CategoryData[],
    hintFrequency: Map<string, number>
): Map<string, WordDifficultyInfo> => {
    const result = new Map<string, WordDifficultyInfo>();
    if (pairs.length === 0) return result;

    const inCategoryFreq = new Map<string, number>();
    for (const pair of pairs) {
        for (const hint of realHintList(pair)) {
            const key = normalizeKey(hint);
            inCategoryFreq.set(key, (inCategoryFreq.get(key) || 0) + 1);
        }
    }
    const maxGlobalFreq = Math.max(2, ...hintFrequency.values());
    const logMaxGlobal = Math.log(1 + maxGlobalFreq);
    const logCategorySize = Math.log(Math.max(2, pairs.length));

    const scored = pairs.map(pair => {
        const hints = realHintList(pair);
        const hintRarity = hints.length === 0
            ? 0.7
            : 1 - hints.reduce(
                (sum, hint) => sum + Math.log(1 + (hintFrequency.get(normalizeKey(hint)) || 0)) / logMaxGlobal,
                0
            ) / hints.length;
        const ambiguity = hints.length === 0
            ? 0.5
            : hints.reduce(
                (sum, hint) => sum + Math.log(Math.max(1, inCategoryFreq.get(normalizeKey(hint)) || 1)) / logCategorySize,
                0
            ) / hints.length;
        const civAsHint = hintFrequency.get(normalizeKey(pair.civ)) || 0;
        const wordRarity = 1 / (1 + Math.log(1 + civAsHint));
        const length = clamp01((pair.civ.replace(/\s/g, '').length - 3) / 10);
        const imp = pair.imp || '';
        const confusability = imp
            ? 1 - editDistance(normalizeKey(pair.civ), normalizeKey(imp)) /
                Math.max(pair.civ.length, imp.length, 1)
            : 0.3;
        const hintScarcity = clamp01((3 - hints.length) / 3);
        const score =
            0.35 * hintRarity +
            0.20 * ambiguity +
            0.20 * wordRarity +
            0.10 * length +
            0.05 * confusability +
            0.10 * hintScarcity;
        return { civ: pair.civ, score };
    });

    if (pairs.length < MIN_WORDS_FOR_DIFFICULTY) {
        for (const entry of scored) {
            result.set(entry.civ, { level: 'normal', score: entry.score });
        }
        return result;
    }

    const ranked = [...scored].sort((a, b) =>
        a.score - b.score || a.civ.localeCompare(b.civ, 'es'));
    // Redondeo al tercio más cercano: con 26 palabras salen 9/8/9
    // en vez de 8/10/8, y ningún nivel se desvía más de ~2 puntos.
    const easyCount = Math.round(ranked.length / 3);
    const hardStart = ranked.length - easyCount;
    ranked.forEach((entry, index) => {
        const level: WordDifficultyLevel =
            index < easyCount ? 'easy' : index >= hardStart ? 'hard' : 'normal';
        result.set(entry.civ, { level, score: entry.score });
    });
    return result;
};

/** Nivel y puntuación de una palabra concreta de su categoría. */
export const wordDifficultyOf = (
    categoryPairs: CategoryData[],
    pair: CategoryData,
    hintFrequency: Map<string, number>
): WordDifficultyInfo =>
    classifyCategoryWords(categoryPairs, hintFrequency).get(pair.civ) ??
    { level: 'normal', score: 0.5 };

/**
 * Multiplicador de peso por nivel cuando la ronda pide un nivel
 * objetivo. Ponderación suave, no filtro duro: con terciles iguales
 * el nivel pedido sale ~84 % de las veces, el intermedio ~14 % y el
 * opuesto ~2 %. Así la anti-repetición y la exhaustión siguen
 * mandando (una palabra quemada no resucita por ser del nivel) y una
 * categoría sin palabras del nivel degrada sola a lo más parecido
 * que tenga, sin bucles ni repeticiones forzadas.
 */
export const difficultyWeightMultiplier = (
    target: WordDifficultyLevel | null | undefined,
    level: WordDifficultyLevel
): number => {
    if (!target) return 1;
    if (level === target) return 6;
    const distance = Math.abs(
        WORD_DIFFICULTY_LEVELS.indexOf(level) -
        WORD_DIFFICULTY_LEVELS.indexOf(target)
    );
    return distance === 1 ? 1 : 0.15;
};

// --- Automático ---------------------------------------------------

export interface AutoDifficultyContext {
    history: GameState['history'];
    playerCount: number;
    impostorCount: number;
    hintMode: boolean;
    /** Protocolos activos que dan información al impostor. */
    infoProtocolCount: number;
    now?: number;
}

export interface AutoDifficultyProbabilities {
    easy: number;
    normal: number;
    hard: number;
    /** Rondas confirmadas de la sesión actual que alimentan la rampa. */
    sessionRounds: number;
}

/** Pausa tras la cual el Automático vuelve a calentar desde fácil. */
export const AUTO_SESSION_GAP_MS = 4 * 60 * 60 * 1000;

/**
 * Probabilidades del nivel objetivo en Automático. Solo usa señales
 * que la app observa sin saber quién ganó: rondas confirmadas de la
 * sesión (marca de tiempo del historial), tamaño de mesa y de
 * reparto, protocolos de información activos y niveles de las
 * últimas rondas. Nunca resultados: la app no sabe quién ganó.
 *
 * Rampa suave: la primera ronda de la noche tiende a fácil
 * (55/35/10) y hacia la ronda 12 se estabiliza en 15/40/45, sin
 * clavarse en difícil. Ajustes pequeños (±5-10 puntos): sin Pistas
 * el impostor ya va a ciegas y la palabra afloja; con dos o más
 * protocolos que le dan información puede apretar; mesas grandes y
 * repartos con muchos impostores aflojan un poco. Freno
 * anti-racha: tras dos rondas difíciles seguidas el objetivo
 * difícil desaparece (la palabra real aún puede caer en el tercil
 * difícil por la ponderación suave, ~1 de cada 8), y tras dos
 * fáciles la fácil casi desaparece.
 * Ningún nivel supera el 60 %: la mesa no puede predecir la ronda.
 */
export const autoDifficultyProbabilities = (
    context: AutoDifficultyContext
): AutoDifficultyProbabilities => {
    const now = context.now ?? Date.now();
    const logs = [...(context.history.matchLogs || [])]
        .filter(log => log.timestamp <= now)
        .sort((a, b) => b.timestamp - a.timestamp);
    // Sesión = rondas desde la última pausa larga ENTRE rondas,
    // no ventana deslizante de 4 h: una noche larga sin pausa no
    // debe enfriar la rampa sola, y tras una pausa la rampa
    // recalienta aunque el historial sea veterano.
    const sessionLogs: typeof logs = [];
    if (logs.length > 0 && now - logs[0].timestamp <= AUTO_SESSION_GAP_MS) {
        sessionLogs.push(logs[0]);
        for (let i = 1; i < logs.length; i++) {
            if (logs[i - 1].timestamp - logs[i].timestamp > AUTO_SESSION_GAP_MS) break;
            sessionLogs.push(logs[i]);
        }
    }
    let sessionRounds = sessionLogs.length;
    // Cambio de mesa grande (entran/salen 3+): recalentar un poco,
    // la mesa nueva no hereda la rampa de la anterior.
    const lastLog = logs[0];
    if (lastLog && sessionRounds > 2) {
        const lastTableSize = (lastLog.impostors?.length || 0) +
            (lastLog.civilians?.length || 0);
        if (lastTableSize > 0 && Math.abs(lastTableSize - context.playerCount) >= 3) {
            sessionRounds = 2;
        }
    }

    const ramp = Math.min(1, sessionRounds / 12);
    let easy = 0.55 - 0.40 * ramp;
    let hard = 0.10 + 0.35 * ramp;

    if (!context.hintMode) { easy += 0.10; hard -= 0.05; }
    if (context.infoProtocolCount >= 2) { hard += 0.05; easy -= 0.05; }
    if (context.playerCount >= 9) { easy += 0.05; hard -= 0.05; }
    if (context.playerCount > 0 &&
        context.impostorCount / context.playerCount >= 0.34) {
        easy += 0.05; hard -= 0.05;
    }

    let normal = Math.max(0.05, 1 - easy - hard);
    // Freno anti-racha sobre niveles realmente jugados EN ESTA
    // sesión: tras una pausa larga, la racha de la noche anterior
    // no debe enfriar el calentamiento.
    const lastLevels = sessionLogs
        .map(log => log.wordDifficultyLevel)
        .filter((level): level is WordDifficultyLevel => !!level)
        .slice(0, 2);
    if (lastLevels.length === 2 && lastLevels.every(level => level === 'hard')) {
        normal += hard;
        hard = 0;
    } else if (lastLevels.length === 2 && lastLevels.every(level => level === 'easy')) {
        normal += easy * 0.75;
        easy *= 0.25;
    }

    // Tope de predictibilidad: ningún nivel pasa del 60 % ni tras
    // normalizar (el exceso se reparte entre los otros dos).
    const capped = [Math.max(0, easy), Math.max(0.05, normal), Math.max(0, hard)];
    for (let pass = 0; pass < 3; pass++) {
        const total = capped[0] + capped[1] + capped[2];
        const normalized = capped.map(value => value / total);
        const over = normalized.findIndex(value => value > 0.60);
        if (over === -1) {
            return {
                easy: normalized[0],
                normal: normalized[1],
                hard: normalized[2],
                sessionRounds,
            };
        }
        const excess = normalized[over] - 0.60;
        capped[over] = 0.60 * total;
        const others = [0, 1, 2].filter(index => index !== over);
        const othersTotal = others.reduce((sum, index) => sum + capped[index], 0);
        for (const index of others) {
            capped[index] += othersTotal > 0
                ? excess * total * (capped[index] / othersTotal)
                : excess * total / others.length;
        }
    }
    const total = capped[0] + capped[1] + capped[2];
    return {
        easy: capped[0] / total,
        normal: capped[1] / total,
        hard: capped[2] / total,
        sessionRounds,
    };
};

/**
 * Nivel objetivo de la ronda según el ajuste. `normal` devuelve
 * null: es el comportamiento de siempre, sin ponderar (defecto de
 * fábrica, no cambia el juego de nadie). `easy`/`hard` piden su
 * tercil; `auto` sortea el objetivo con las probabilidades de
 * arriba (su «normal» sí es el tercil intermedio).
 */
export const resolveDifficultyTarget = (
    setting: WordDifficultySetting | undefined,
    context: AutoDifficultyContext,
    rng: () => number = Math.random
): WordDifficultyLevel | null => {
    switch (setting) {
        case 'easy': return 'easy';
        case 'hard': return 'hard';
        case 'auto': {
            const probabilities = autoDifficultyProbabilities(context);
            const roll = rng();
            if (roll < probabilities.easy) return 'easy';
            if (roll < probabilities.easy + probabilities.normal) return 'normal';
            return 'hard';
        }
        default: return null;
    }
};
