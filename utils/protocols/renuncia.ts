import { Player, InfinityVault, RenunciaData, RenunciaDecision, GamePlayer, CategoryData, GameState } from '../../types';
import { getVault } from '../core/vault';
import { generateSmartHint, impostorHintWord } from '../lexicon/wordSelection';
import { statsKeyForName } from '../identity';
import { calculateRenunciaProbabilityValue, streakWeight } from '../core/balance';
import { shouldApplyDecision } from './decisionGuard';

interface RenunciaTelemetry {
    baseProb: number;
    vectorKarma: number;
    vectorSession: number;
    vectorFailure: number;
    finalProb: number;
    candidateStreak: number;
    impostorLosses: number;
}

/**
 * Probabilidad de ofrecer Renuncia. IMPORTANTE: `stats` debe ser el
 * historial PREVIO a la ronda; si se pasan las estadísticas ya
 * actualizadas, la racha civil del candidato vale 0 (acaba de salir
 * impostor) y el karma sale siempre máximo (bug corregido en Fase 1).
 */
export const calculateRenunciaProbability = (
    candidatePlayer: Player,
    currentRound: number,
    stats: Record<string, InfinityVault>,
    _history: GameState['history']
): { probability: number; telemetry: RenunciaTelemetry } => {
    const candidateVault = getVault(statsKeyForName(candidatePlayer.name), stats);
    const candidateStreak = candidateVault.metrics.civilStreak;
    const totalImpostorTimes = Math.round(
        candidateVault.metrics.totalSessions * candidateVault.metrics.impostorRatio
    );

    const result = calculateRenunciaProbabilityValue({
        priorCivilStreak: candidateStreak,
        currentRound,
        totalImpostorTimes,
    });

    return {
        probability: result.probability,
        telemetry: {
            baseProb: result.baseProb,
            vectorKarma: result.vectorKarma,
            vectorSession: result.vectorSession,
            vectorFailure: result.vectorFailure,
            finalProb: result.probability,
            candidateStreak,
            impostorLosses: totalImpostorTimes
        }
    };
};


/**
 * Receptor válido de la plaza de impostor: civil que aún no ha
 * revelado (índice posterior al candidato) y que no es Arquitecto,
 * Oráculo ni alcalde. El alcalde nunca recibe la plaza: su rol es
 * público al anunciarse y lo delataría como impostor forzado.
 * Tampoco quien está en cuarentena (fue impostor en la ronda
 * anterior): la Renuncia era la única puerta trasera que repetía
 * impostor de una ronda a la siguiente pese a la cuarentena
 * (medido 2026-12-14: ~2,5 % de las plazas de impostor en mesas
 * con Renuncia eran repetición inmediata). Solo si no queda ningún
 * receptor fuera de cuarentena se recurre a uno en cuarentena
 * (mesa imposible o estado restaurado), antes que romper la ronda.
 */
const isValidReceiver = (
    p: GamePlayer,
    index: number,
    candidateRevealIndex: number,
    candidateId: string,
    architectId?: string,
    oracleId?: string,
    stats?: Record<string, InfinityVault>,
    allowQuarantine = false
): boolean =>
    index > candidateRevealIndex &&
    p.id !== candidateId &&
    !p.isImp &&
    !p.isAlcalde &&
    !p.isArchitect &&
    !p.isOracle &&
    p.id !== architectId &&
    p.id !== oracleId &&
    (allowQuarantine || !stats ||
        getVault(statsKeyForName(p.name), stats).metrics.quarantineRounds === 0);

const validReceivers = (
    gameData: GamePlayer[],
    candidateRevealIndex: number,
    candidateId: string,
    architectId: string | undefined,
    oracleId: string | undefined,
    stats: Record<string, InfinityVault>
): GamePlayer[] => {
    const fresh = gameData.filter((p, idx) =>
        isValidReceiver(p, idx, candidateRevealIndex, candidateId, architectId, oracleId, stats));
    if (fresh.length > 0) return fresh;
    return gameData.filter((p, idx) =>
        isValidReceiver(p, idx, candidateRevealIndex, candidateId, architectId, oracleId, stats, true));
};

/** El candidato deja de ser impostor: se limpian los flags de impostor. */
const asCivilAfterRenuncia = (p: GamePlayer, extra: Partial<GamePlayer>): GamePlayer => ({
    ...p,
    isImp: false,
    role: 'Civil' as const,
    word: p.realWord,
    isVanguardia: false, vanguardiaExcludedCategory: undefined,
    oracleChosen: false,
    oracleTriggered: false,
    nexusPartners: undefined,
    ...extra,
});

/**
 * El receptor hereda la plaza: hereda la pista del candidato (la
 * del Oráculo con sus marcas, o la estándar compartida de la ronda;
 * si el candidato era Vanguardia sin Oráculo, la primera de sus dos).
 * Nunca hereda Vanguardia (no es
 * quien empieza a hablar por ese protocolo): si el candidato era
 * Vanguardia con pista del Oráculo, su carta llevaba dos pistas
 * («PISTAS: oráculo | extra») y el receptor se queda solo con la
 * del Oráculo, que es la primera.
 */
const asImpostorAfterRenuncia = (
    p: GamePlayer,
    candidate: GamePlayer,
    wordPair: CategoryData,
    useHintMode: boolean,
    extra: Partial<GamePlayer>
): GamePlayer => ({
    ...p,
    isImp: true,
    role: 'Impostor' as const,
    word: candidate.word.startsWith('PISTAS:')
        ? `PISTA: ${candidate.word.replace(/^PISTAS:\s*/, '').split(' | ')[0]}`
        : candidate.word.startsWith('PISTA:') || /^SIN PISTA/i.test(candidate.word)
            ? candidate.word
            : useHintMode ? impostorHintWord(generateSmartHint(wordPair)) : 'ERES EL IMPOSTOR',
    oracleChosen: !!candidate.oracleChosen,
    oracleTriggered: !!candidate.oracleTriggered,
    isVanguardia: false, vanguardiaExcludedCategory: undefined,
    ...extra,
});

export const applyRenunciaDecision = (
    decision: RenunciaDecision,
    gameData: GamePlayer[],
    renunciaData: RenunciaData,
    wordPair: CategoryData,
    stats: Record<string, InfinityVault>,
    useHintMode: boolean,
    candidateRevealIndex: number,
    architectId?: string,
    oracleId?: string
): {
    updatedGameData: GamePlayer[];
    updatedRenunciaData: RenunciaData;
    actualImpostorCount: number;
} => {
    
    const candidateId = renunciaData.candidatePlayerId;

    // Idempotencia: una decisión ya resuelta no se reaplica.
    if (!shouldApplyDecision(renunciaData.decision, candidateId, candidateId)) {
        return {
            updatedGameData: gameData,
            updatedRenunciaData: renunciaData,
            actualImpostorCount: gameData.filter(p => p.isImp).length
        };
    }

    switch (decision) {
        case 'accept': {
            return {
                updatedGameData: gameData,
                updatedRenunciaData: {
                    ...renunciaData,
                    decision: 'accept',
                    timestamp: Date.now()
                },
                actualImpostorCount: gameData.filter(p => p.isImp).length
            };
        }
        
        case 'reject': {
            const candidate = gameData.find(p => p.id === candidateId);
            if (!candidate) {
                return {
                    updatedGameData: gameData,
                    updatedRenunciaData: renunciaData,
                    actualImpostorCount: gameData.filter(p => p.isImp).length
                };
            }
            // Rechazar no reduce el número de impostores: la plaza pasa
            // a un sustituto forzado entre los civiles que aún no han
            // revelado (nunca Arquitecto/Oráculo/alcalde), elegido al
            // azar para que el candidato no sepa quién es. La
            // elegibilidad al generar ya exige que ese receptor exista;
            // si por un estado restaurado no lo hubiera, solo se recurre
            // a un civil ya revelado cuando la ronda quedaría sin
            // impostor.
            const eligible = validReceivers(
                gameData, candidateRevealIndex, candidateId, architectId, oracleId, stats
            );
            let substitute = eligible.length > 0
                ? eligible[Math.floor(Math.random() * eligible.length)]
                : undefined;
            if (!substitute && gameData.filter(p => p.isImp).length <= 1) {
                substitute = gameData.find(p =>
                    p.id !== candidateId && !p.isImp && !p.isAlcalde &&
                    !p.isArchitect && !p.isOracle &&
                    p.id !== architectId && p.id !== oracleId
                );
            }

            const updatedGameData = gameData.map(p => {
                if (p.id === candidateId) {
                    return asCivilAfterRenuncia(p, { hasRejectedImpRole: true });
                }
                if (substitute && p.id === substitute.id) {
                    return asImpostorAfterRenuncia(p, candidate, wordPair, useHintMode, { wasTransferred: true });
                }
                return p;
            });

            return {
                updatedGameData,
                updatedRenunciaData: {
                    ...renunciaData,
                    decision: 'reject',
                    transferredToId: substitute?.id,
                    timestamp: Date.now()
                },
                actualImpostorCount: updatedGameData.filter(p => p.isImp).length
            };
        }
        
        case 'transfer': {
            const candidateIndex = gameData.findIndex(p => p.id === renunciaData.candidatePlayerId);
            
            // ✅ Validar que el candidato existe para evitar índices -1
            if (candidateIndex === -1) {
                console.error('Renuncia Transfer: Candidate not found in gameData');
                // Fallback de seguridad: tratar como rechazo para no romper el juego
                return applyRenunciaDecision('reject', gameData, renunciaData, wordPair, stats, useHintMode, candidateRevealIndex, architectId, oracleId);
            }
            
            // Receptor válido: civil posterior sin revelar, nunca
            // Arquitecto, Oráculo ni alcalde.
            const eligiblePlayers = validReceivers(
                gameData, candidateIndex, candidateId, architectId, oracleId, stats
            );
            
            if (eligiblePlayers.length === 0) {
                return applyRenunciaDecision('reject', gameData, renunciaData, wordPair, stats, useHintMode, candidateRevealIndex, architectId, oracleId);
            }
            
            // Sorteo ponderado por racha civil (no argmax): el
            // candidato no debe poder predecir al receptor mirando
            // las estadísticas de la mesa.
            const weighted = eligiblePlayers.map(p => ({
                player: p,
                weight: streakWeight(getVault(statsKeyForName(p.name), stats)?.metrics.civilStreak || 0),
            }));
            const totalWeight = weighted.reduce((sum, w) => sum + w.weight, 0);
            let ticket = Math.random() * totalWeight;
            let newImpostor = weighted[weighted.length - 1].player;
            for (const item of weighted) {
                ticket -= item.weight;
                if (ticket <= 0) { newImpostor = item.player; break; }
            }
            
            const candidate = gameData[candidateIndex];
            const updatedGameData = gameData.map(p => {
                if (p.id === candidateId) {
                    return asCivilAfterRenuncia(p, { isWitness: true });
                }
                if (p.id === newImpostor.id) {
                    return asImpostorAfterRenuncia(p, candidate, wordPair, useHintMode, { wasTransferred: true });
                }
                return p;
            });
            
            return {
                updatedGameData,
                updatedRenunciaData: {
                    ...renunciaData,
                    decision: 'transfer',
                    witnessPlayerId: candidateId,
                    transferredToId: newImpostor.id,
                    timestamp: Date.now()
                },
                actualImpostorCount: updatedGameData.filter(p => p.isImp).length
            };
        }
        
        default:
            return {
                updatedGameData: gameData,
                updatedRenunciaData: renunciaData,
                actualImpostorCount: gameData.filter(p => p.isImp).length
            };
    }
};
