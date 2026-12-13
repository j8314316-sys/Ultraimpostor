import { Player, InfinityVault, RenunciaData, RenunciaDecision, GamePlayer, CategoryData, GameState } from '../../types';
import { getVault } from '../core/vault';
import { generateSmartHint } from '../lexicon/wordSelection';
import { statsKeyForName } from '../identity';
import { calculateRenunciaProbabilityValue } from '../core/balance';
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
    if (!shouldApplyDecision(renunciaData.decision, candidateId)) {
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
            const updatedGameData = gameData.map(p => {
                if (p.id === candidateId) {
                    return {
                        ...p,
                        isImp: false,
                        role: 'Civil' as const,
                        word: p.realWord,
                        hasRejectedImpRole: true
                    };
                }
                return p;
            });
            
            const newImpostorCount = updatedGameData.filter(p => p.isImp).length;
            if (newImpostorCount === 0) {
                // Preferir a alguien que aún no ha revelado (índice
                // posterior al candidato); solo si no hay nadie, se
                // recurre a un civil ya revelado para no dejar la
                // ronda sin impostor.
                let forcedImpostorIndex = updatedGameData.findIndex((p, idx) =>
                    idx > candidateRevealIndex &&
                    p.id !== candidateId &&
                    p.id !== architectId &&
                    p.id !== oracleId
                );
                if (forcedImpostorIndex === -1) {
                    forcedImpostorIndex = updatedGameData.findIndex(p =>
                        p.id !== candidateId &&
                        p.id !== architectId &&
                        p.id !== oracleId
                    );
                }
                
                if (forcedImpostorIndex !== -1) {
                    const hint = generateSmartHint(wordPair);
                    updatedGameData[forcedImpostorIndex] = {
                        ...updatedGameData[forcedImpostorIndex],
                        isImp: true,
                        role: 'Impostor',
                        word: useHintMode ? `PISTA: ${hint}` : "ERES EL IMPOSTOR"
                    };
                }
            }
            
            return {
                updatedGameData,
                updatedRenunciaData: {
                    ...renunciaData,
                    decision: 'reject',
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
            
            // Restricción: El receptor debe ser un jugador posterior en el orden de revelación (index > candidateIndex)
            const eligiblePlayers = gameData.filter((p, index) => 
                index > candidateIndex &&
                !p.isImp && 
                p.id !== architectId &&
                p.id !== oracleId
            );
            
            if (eligiblePlayers.length === 0) {
                return applyRenunciaDecision('reject', gameData, renunciaData, wordPair, stats, useHintMode, candidateRevealIndex, architectId, oracleId);
            }
            
            const sortedByKarma = [...eligiblePlayers].sort((a, b) => {
                const vaultA = getVault(statsKeyForName(a.name), stats);
                const vaultB = getVault(statsKeyForName(b.name), stats);
                return (vaultB?.metrics.civilStreak || 0) - (vaultA?.metrics.civilStreak || 0);
            });
            
            const newImpostor = sortedByKarma[0];
            
            const updatedGameData = gameData.map(p => {
                if (p.id === candidateId) {
                    return {
                        ...p,
                        isImp: false,
                        role: 'Civil' as const,
                        word: p.realWord,
                        isWitness: true
                    };
                }
                
                if (p.id === newImpostor.id) {
                    const hint = generateSmartHint(wordPair);
                    return {
                        ...p,
                        isImp: true,
                        role: 'Impostor' as const,
                        word: useHintMode ? `PISTA: ${hint}` : "ERES EL IMPOSTOR",
                        wasTransferred: true
                    };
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
