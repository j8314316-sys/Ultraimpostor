import { GamePlayer, CategoryData, PrismaData, PrismaDecision, InfinityVault, MatchLog } from '../../types';
import { statsKeyForName } from '../identity';
import { shouldApplyDecision } from './decisionGuard';
import { realHints } from '../lexicon/wordSelection';

/**
 * PROTOCOLO PRISMA: El Dilema del Infiltrado Solitario
 *
 * Se activa solo si hay exactamente 1 Impostor y no es el último en revelar.
 *
 * Dos sendas:
 *  - overload:  (SOBRECARGA) El impostor recibe 2 pistas. Las pistas se filtran
 *               a todos los civiles que revelen después de él (Resplandor del Prisma).
 *  - eclipse:   (ECLIPSE) El impostor juega sin ninguna pista (0 pistas).
 */

export const isEligibleForPrisma = (players: GamePlayer[]): boolean => {
    const impostors = players.filter(p => p.isImp);
    if (impostors.length !== 1) return false;

    const impostorIndex = players.findIndex(p => p.isImp);
    if (impostorIndex === -1) return false;

    // Regla del Último: Al menos un civil después de él en el orden de revelación
    return impostorIndex < players.length - 1;
};

export const applyPrismaDecision = (
    decision: PrismaDecision,
    gameData: GamePlayer[],
    prismaData: PrismaData,
    wordPair: CategoryData,
    playerStats?: Record<string, InfinityVault>,
    designatedStarter?: string,
    _paranoiaLevel?: number,
    last3Logs?: MatchLog[],
    expectedActivePlayerId?: string
): { updatedGameData: GamePlayer[]; updatedPrismaData: PrismaData } => {
    // Idempotencia: una decisión ya resuelta no se reaplica.
    if (!shouldApplyDecision(prismaData.decision, prismaData.activePlayerId, expectedActivePlayerId)) {
        return { updatedGameData: gameData, updatedPrismaData: prismaData };
    }
    const updatedPrismaData: PrismaData = {
        ...prismaData,
        leakedHints: [...prismaData.leakedHints],
        decision,
        timestamp: Date.now()
    };
    let updatedGameData = [...gameData];

    const activeImpIndex = updatedGameData.findIndex(
        p => p.id === prismaData.activePlayerId
    );

    if (activeImpIndex === -1) {
        // Sin IDs ni nombres en consola: el secreto no va a logs.
        console.error('[PRISMA] activePlayerId no encontrado en gameData');
        return { updatedGameData, updatedPrismaData };
    }

    if (decision === 'overload') {
        const hints = realHints(wordPair).slice(0, 2);
        const leaked = hints.length > 0 ? hints : ['Sin pista en esta categoría'];

        updatedPrismaData.leakedHints = leaked;

        let targetCivilianIndex = -1;
        if (prismaData.isLite) {
            let civiliansAfter = updatedGameData
                .map((p, idx) => ({ p, idx }))
                .filter(({ p, idx }) => !p.isImp && idx > activeImpIndex);
            
            // Capa 2 y 3: Exclude immediate next player if there are others available
            if (civiliansAfter.length > 2) {
                civiliansAfter = civiliansAfter.filter(({ idx }) => idx !== activeImpIndex + 1);
            }

            if (civiliansAfter.length > 0) {
                // Algoritmo ISD v2.0
                let totalWeight = 0;
                const candidatesWithWeight = civiliansAfter.map(candidate => {
                    const civilKey = statsKeyForName(candidate.p.name);
                    const vault = playerStats?.[civilKey];
                    
                    const rachaCivil = vault?.metrics?.civilStreak || 0;
                    const factorKarma = Math.log(rachaCivil + 2);
                    
                    const ratioImp = vault?.metrics?.impostorRatio || 0;
                    const factorRatio = Math.min(3, 1 / (ratioImp + 0.1));
                    
                    const distancia = Math.abs(candidate.idx - activeImpIndex);
                    const coefEspacial = 1 - (1 / (distancia + 1.5));
                    
                    const factorVocalis = (candidate.p.name === designatedStarter) ? 0.35 : 1.0;
                    
                    const wasTestigo = last3Logs?.some(log => log.prismaWitness === candidate.p.name) || false;
                    const coefSaturacion = wasTestigo ? 0.40 : 1.15;
                    
                    const isd = factorKarma * factorRatio * factorVocalis * coefEspacial * coefSaturacion;
                    totalWeight += isd;
                    
                    return { ...candidate, isd };
                });
                
                let randomVal = Math.random() * totalWeight;
                for (const candidate of candidatesWithWeight) {
                    randomVal -= candidate.isd;
                    if (randomVal <= 0) {
                        targetCivilianIndex = candidate.idx;
                        updatedPrismaData.witnessPlayerId = candidate.p.id;
                        break;
                    }
                }
                
                // Fallback
                if (targetCivilianIndex === -1 && candidatesWithWeight.length > 0) {
                    targetCivilianIndex = candidatesWithWeight[candidatesWithWeight.length - 1].idx;
                    updatedPrismaData.witnessPlayerId = candidatesWithWeight[candidatesWithWeight.length - 1].p.id;
                }
            }
        }

        updatedGameData = updatedGameData.map((p, index) => {
            if (p.id === prismaData.activePlayerId) {
                return {
                    ...p,
                    word: leaked.length > 1 ? `PISTAS: 1) ${leaked[0]} | 2) ${leaked[1]}` : `PISTA: ${leaked[0]}`,
                    prismaChoice: 'overload',
                    oracleChosen: false,
                    oracleTriggered: false
                };
            }
            if (!p.isImp && index > activeImpIndex) {
                if (prismaData.isLite) {
                    if (index === targetCivilianIndex) {
                        return { ...p, leakedPrismaHints: leaked };
                    }
                } else {
                    // Civil revelando después del impostor: recibe filtración (Resplandor del Prisma)
                    return { ...p, leakedPrismaHints: leaked };
                }
            }
            return p;
        });
    } else if (decision === 'eclipse') {
        updatedGameData = updatedGameData.map(p => {
            if (p.id === prismaData.activePlayerId) {
                return {
                    ...p,
                    word: 'MODO FANTASMA — SIN PISTAS',
                    prismaChoice: 'eclipse',
                    oracleChosen: false,
                    oracleTriggered: false,
                    isVanguardia: false
                };
            }
            return p;
        });
    }

    return { updatedGameData, updatedPrismaData };
};
