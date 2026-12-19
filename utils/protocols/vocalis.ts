import { Player, GameState, StarterImpostorBias } from '../../types';
import { stableHistoryKey } from '../identity';

/**
 * Vocalis: quién empieza a hablar.
 *
 * Asunción explícita (decisión de Jose, 2026-12-19): en este caso
 * específico la app asume que la mesa siguió la sugerencia. El
 * historial (`history.lastStartingPlayers`, escrito en
 * `confirmRound` con el iniciador designado de cada ronda
 * confirmada, Troll incluido) trata al sugerido como quien
 * efectivamente empezó a hablar, y la anti-repetición se apoya en
 * esa base. La sugerencia sigue siendo opcional en la mesa; lo que
 * se asume es solo a efectos del historial.
 *
 * Sorteo ponderado con memoria, probabilístico: sin rotación
 * garantizada. De fábrica no mira quién fue impostor; sin
 * Arquitecto, P(iniciador impostor) = k/n con pesos igualados. Con
 * Arquitecto se le excluye el 90 % de las veces y, como es civil,
 * la probabilidad sube un poco (mesa 6/1: 19,7 % frente a 16,7 %;
 * revisión 2026-12-19, decisión de Jose si se compensa). Solo si
 * la mesa ajusta en Ajustes
 * la probabilidad de que empiece el impostor sin Vanguardia
 * (Jose, 2026-12-19) el peso de los impostores se multiplica por
 * el factor del nivel; con Vanguardia activo el ajuste no actúa,
 * porque ahí la compensación ya cubre abrir a ciegas. Coste
 * honesto del ajuste: si la mesa lo conoce, quién empieza empieza
 * a decir algo sobre su rol (fuga cuantificada en
 * vocalisImpostorStarterProbability).
 * El peso no depende del nombre: la antigua entropía de nombre se
 * sumaba tras el factor de antigüedad y desarmaba el freno 0,001
 * (repetir iniciador era ~0,65 % en mesa de 6 con el resto fuera
 * de ventana, y hasta ~1,3 % según el nombre, en vez de ~0,006 %),
 * además de dar ventaja permanente a quien se llamara de una
 * manera (19,3 % frente a 14,4 % con historial igualado en mesa
 * de 6). El ruido multiplicativo por ronda ya rompe empates sin
 * sesgo fijo.
 */

/** Peso base de cada candidato antes de factores y ruido. */
export const VOCALIS_BASE_WEIGHT = 100;

/** Factor según hace cuántas rondas confirmadas empezó (0 = la última). */
export const VOCALIS_RECENCY_FACTORS: readonly number[] = [0.001, 0.05, 0.25];

/** Factor de quien no aparece en la ventana de historial (10 rondas). */
export const VOCALIS_OUTSIDE_WINDOW_FACTOR = 3.0;

/** Ruido multiplicativo por ronda: uniforme en [0,8, 1,2). */
export const VOCALIS_NOISE_MIN = 0.8;
export const VOCALIS_NOISE_SPAN = 0.4;

/**
 * Peso de un candidato según su posición en el historial de
 * iniciadores (-1 = fuera de ventana) y un ruido uniforme [0, 1).
 * Puro y sin nombre: dos jugadores con la misma antigüedad pesan
 * lo mismo en esperanza, se llamen como se llamen.
 */
export const vocalisWeight = (lastStartRound: number, noise01: number): number => {
    const factor = lastStartRound === -1
        ? VOCALIS_OUTSIDE_WINDOW_FACTOR
        : VOCALIS_RECENCY_FACTORS[lastStartRound] ?? 1.0;
    return VOCALIS_BASE_WEIGHT * factor *
        (VOCALIS_NOISE_MIN + noise01 * VOCALIS_NOISE_SPAN);
};

/**
 * Multiplicador del peso de cada impostor en el sorteo según el
 * ajuste de la mesa. 'normal' = 1: comportamiento exacto de
 * siempre, mismos pesos y mismos sorteos.
 */
export const STARTER_IMPOSTOR_BIAS_FACTORS: Record<StarterImpostorBias, number> = {
    very_low: 0.25,
    low: 0.5,
    normal: 1,
    high: 2,
    very_high: 4,
};

/**
 * P(iniciador impostor) resultante con pesos de antigüedad
 * igualados (escenario canónico: nadie en la ventana o todos en
 * la misma posición, sin Arquitecto): k·m / (k·m + (n−k)).
 * Con historial desigual la anti-repetición sigue mandando sobre
 * cada peso individual; esto es la fuga de referencia del ajuste.
 */
export const vocalisImpostorStarterProbability = (
    players: number,
    impostors: number,
    bias: StarterImpostorBias
): number => {
    const m = STARTER_IMPOSTOR_BIAS_FACTORS[bias] ?? 1;
    const k = Math.max(0, Math.min(impostors, players));
    const denom = k * m + (players - k);
    return denom > 0 ? (k * m) / denom : 0;
};

export interface VocalisOptions {
    architectId?: string;
    /** IDs de los impostores de esta ronda (solo para el sesgo). */
    impostorIds?: readonly string[];
    /** Nivel elegido en Ajustes; 'normal' no sesga nada. */
    starterImpostorBias?: StarterImpostorBias;
}

export const runVocalisProtocol = (
    players: Player[],
    history: GameState['history'],
    isParty: boolean,
    options: VocalisOptions = {}
): Player => {
    const { architectId, impostorIds, starterImpostorBias } = options;
    if (isParty) {
        const sortedByLength = [...players].sort((a, b) => b.name.length - a.name.length);
        const maxLength = sortedByLength[0].name.length;
        const candidates = sortedByLength.filter(p => p.name.length === maxLength);
        return candidates[Math.floor(Math.random() * candidates.length)];
    }

    let candidates = players;
    if (architectId && players.length > 2) {
        if (Math.random() < 0.9) {
            candidates = players.filter(p => p.id !== architectId);
        }
    }

    // Sesgo opt-in de la mesa: multiplica solo el peso de los
    // impostores. En 'normal' el factor es 1 y el sorteo es
    // idéntico al de siempre, incluidos los consumos de azar.
    const biasFactor = STARTER_IMPOSTOR_BIAS_FACTORS[starterImpostorBias ?? 'normal'] ?? 1;
    const impostorIdSet = biasFactor !== 1 && impostorIds
        ? new Set(impostorIds)
        : null;
    const weightedCandidates = candidates.map(p => ({
        player: p,
        weight: vocalisWeight(
            history.lastStartingPlayers.indexOf(stableHistoryKey(p)),
            Math.random()
        ) * (impostorIdSet?.has(p.id) ? biasFactor : 1),
    }));

    const totalWeight = weightedCandidates.reduce((sum, item) => sum + item.weight, 0);
    let ticket = Math.random() * totalWeight;

    for (const item of weightedCandidates) {
        ticket -= item.weight;
        if (ticket <= 0) return item.player;
    }

    return weightedCandidates[weightedCandidates.length - 1].player;
};
