import { GameState } from '../../types';
import { architectTriggerCap } from '../core/balance';

/**
 * Probabilidad de que salte el Arquitecto esta ronda, dado que el
 * primer jugador es civil y elegible. Crece con las rondas desde el
 * último Arquitecto (enfriamiento de 1 ronda: si saltó la anterior,
 * esta no, y la ausencia no dice nada porque la mesa lo sabe), pero
 * nunca supera el tope anti-fuga de `architectTriggerCap`: la
 * ausencia no puede delatar al primer jugador como impostor más de
 * 4 puntos sobre el prior. La racha y la hora ya no empujan: son
 * datos públicos y harían q predecible ronda a ronda.
 */
export const architectTriggerProbability = (
    history: GameState['history'],
    playerCount: number,
    impostorCount: number
): number => {
    const currentRound = history.roundCounter + 1;
    const roundsSinceLast = currentRound - (history.lastArchitectRound || -999);
    if (roundsSinceLast <= 1) return 0;

    let baseProb = 0.18;
    if (roundsSinceLast >= 2 && roundsSinceLast <= 5) baseProb = 0.10;
    else if (roundsSinceLast > 10) baseProb = 0.25;
    if (currentRound > 10) baseProb = Math.max(baseProb, 0.20);

    return Math.min(baseProb, architectTriggerCap(playerCount, impostorCount));
};

export const calculateArchitectTrigger = (
    history: GameState['history'],
    playerCount: number,
    impostorCount: number
): boolean => Math.random() <
    architectTriggerProbability(history, playerCount, impostorCount);
