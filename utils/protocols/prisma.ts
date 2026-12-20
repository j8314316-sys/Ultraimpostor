import { GamePlayer, CategoryData, PrismaData, PrismaDecision, InfinityVault, MatchLog } from '../../types';
import { statsKeyForName } from '../identity';
import { shouldApplyDecision } from './decisionGuard';
import { impostorHintWord, pickHints } from '../lexicon/wordSelection';

/**
 * PROTOCOLO PRISMA: El Dilema del Infiltrado Solitario
 *
 * Se activa solo si hay exactamente 1 Impostor y no es el último en revelar.
 *
 * Dos sendas:
 *  - overload:  (SOBRECARGA) El impostor recibe 2 pistas. Las pistas se filtran
 *               a los civiles que revelen después de él (Resplandor del Prisma),
 *               nunca al civil inmediato: si el impostor revela el primero,
 *               ese civil sabría que el único anterior es el impostor y la
 *               promesa «sin saber quién eres» sería falsa. Si el inmediato
 *               es el único civil posterior, no hay filtración esa ronda.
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
    playerStats: Record<string, InfinityVault> | undefined,
    designatedStarter: string | undefined,
    _paranoiaLevel: number | undefined,
    last3Logs: MatchLog[] | undefined,
    expectedActivePlayerId: string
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
        const hints = pickHints(wordPair, 2);
        // Sin pistas reales no hay filtración que registrar: la
        // lista va vacía, sin testigo ni exposición (auditoría 3).
        // La decisión se ejecutó; lo que no ocurrió es la fuga.
        const leaked = hints;

        updatedPrismaData.leakedHints = leaked;

        let targetCivilianIndex = -1;
        if (prismaData.isLite && leaked.length > 0) {
            let civiliansAfter = updatedGameData
                .map((p, idx) => ({ p, idx }))
                .filter(({ p, idx }) => !p.isImp && idx > activeImpIndex);
            
            // El civil inmediato nunca es testigo: si el impostor es
            // el primero en revelar, identificaría al único anterior.
            // Sin alternativa (mesa mínima) no hay testigo esa ronda.
            civiliansAfter = civiliansAfter.filter(({ idx }) => idx !== activeImpIndex + 1);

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
                    word: leaked.length > 1 ? `PISTAS: 1) ${leaked[0]} | 2) ${leaked[1]}` : impostorHintWord(leaked[0] ?? 'Sin pista en esta categoría'),
                    prismaChoice: 'overload',
                    oracleChosen: false,
                    oracleTriggered: false
                };
            }
            if (leaked.length > 0 && !p.isImp && index > activeImpIndex) {
                if (prismaData.isLite && leaked.length > 0) {
                    if (index === targetCivilianIndex) {
                        return { ...p, leakedPrismaHints: leaked };
                    }
                } else if (index > activeImpIndex + 1) {
                    // Civil posterior no inmediato: recibe filtración
                    // (Resplandor del Prisma). El inmediato queda fuera
                    // siempre; si es el único posterior, nadie la recibe.
                    return { ...p, leakedPrismaHints: leaked };
                }
            }
            return p;
        });
    } else if (decision === 'eclipse') {
        // Como el silencio de Sifón: Vanguardia conserva la bandera
        // de iniciador; solo pierde la compensación.
        updatedGameData = updatedGameData.map(p => {
            if (p.id === prismaData.activePlayerId) {
                return {
                    ...p,
                    word: 'MODO FANTASMA — SIN PISTAS',
                    prismaChoice: 'eclipse',
                    oracleChosen: false,
                    oracleTriggered: false,
                    vanguardiaExcludedCategory: undefined
                };
            }
            return p;
        });
    }

    return { updatedGameData, updatedPrismaData };
};
