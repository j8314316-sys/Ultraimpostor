import { Player, GameState } from '../../types';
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
 * garantizada, sin mirar quién fue impostor y sin acoplarse al
 * reparto (salvo la exclusión del Arquitecto, que se mantiene).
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

export const runVocalisProtocol = (
    players: Player[],
    history: GameState['history'],
    isParty: boolean,
    architectId?: string
): Player => {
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

    const weightedCandidates = candidates.map(p => ({
        player: p,
        weight: vocalisWeight(
            history.lastStartingPlayers.indexOf(stableHistoryKey(p)),
            Math.random()
        ),
    }));

    const totalWeight = weightedCandidates.reduce((sum, item) => sum + item.weight, 0);
    let ticket = Math.random() * totalWeight;

    for (const item of weightedCandidates) {
        ticket -= item.weight;
        if (ticket <= 0) return item.player;
    }

    return weightedCandidates[weightedCandidates.length - 1].player;
};
