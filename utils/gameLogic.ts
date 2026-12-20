import { CATEGORIES_DATA, CATEGORY_IDS, categoryDisplayName } from '../categories';
import { GamePlayer, Player, InfinityVault, TrollScenario, CategoryData, SelectionTelemetry, OracleSetupData, GameState, RenunciaData, MagistradoData, SifonData, PrismaData, PendingRound, StarterImpostorBias, VanguardiaCompensation, WordDifficultySetting } from '../types';
import { resolveDifficultyTarget } from './lexicon/wordDifficulty';
import { assignPartyRoles, partyRoleIdsFrom, type PartyRoleHistory } from './partyLogic';
import { generateMemoryWords } from './memoryWordGenerator';

// MODULOS IMPORTADOS
import { shuffleArray } from './utils/helpers';
import { getVault } from './core/vault';
import { calculateParanoiaScore, detectLinearPattern } from './core/paranoia';
import { calculateInfinitumWeight, applySynergyFactor } from './core/infinitum';
import { selectAlcalde } from './protocols/magistrado';
import { calculateRenunciaProbability } from './protocols/renuncia';
import { getNextSifonCandidate } from './protocols/sifon';
import { runVocalisProtocol } from './protocols/vocalis';
import { pickExcludedCategory } from './protocols/vanguardia';
import { calculateArchitectTrigger } from './protocols/architect';
import { isEligibleForPrisma } from './protocols/prisma';
import { selectLexiconWord, generateSmartHint, generateVanguardHints, impostorHintWord, realHints, architectAvailableWordCount, nextRotationCategory } from './lexicon/wordSelection';
import { TROLL_HINTS } from '../trollHints';
import { clampImpostorCount, createPlayerId, normalizePlayerName, stableHistoryKey, statsKeyForName } from './identity';
import { capWeightsRelative, streakWeight, PARANOIA_BREAK_THRESHOLD, PARANOIA_PANDORA_THRESHOLD, SIFON_TRIGGER_PROBABILITY, PRISMA_TRIGGER_PROBABILITY, PANDORA_MAX_PROBABILITY_PERCENT, MAGISTRADO_TRIGGER_PROBABILITY, ORACLE_MIN_DISTANCE, oracleTriggerProbability, oraclePositionWeight } from './core/balance';

interface GameConfig {
    players: Player[];
    impostorCount: number;
    useHintMode: boolean;
    useTrollMode: boolean;
    useArchitectMode: boolean;
    useOracleMode: boolean;
    useVanguardiaMode: boolean;
    /** Sesgo iniciador impostor sin Vanguardia (defecto normal). */
    starterImpostorBias?: StarterImpostorBias;
    /** Compensación Vanguardia (defecto segunda pista). */
    vanguardiaCompensation?: VanguardiaCompensation;
    /** Descanso de impostores (defecto apagado): factor ×0,25 si fue
     *  impostor en la ronda anterior y ×0,5 si fue hace dos, sobre
     *  el peso INFINITUM. Sin efecto si no queda alternativa. */
    impostorRestMode?: boolean;
    /** Dificultad de la palabra (defecto normal = como siempre). */
    wordDifficulty?: WordDifficultySetting;
    useNexusMode: boolean;
    useRenunciaMode: boolean;
    useMagistradoMode: boolean;
    useSifonMode: boolean;
    usePrismaMode: boolean;
    usePrismaLiteMode: boolean;
    magistradoMinPlayers?: number;
    selectedCats: string[];
    history: GameState['history'];
    debugOverrides?: {
        forceTroll: TrollScenario | null;
        forceArchitect: boolean;
        forceRenuncia?: boolean;
        forceSifon?: boolean;
        forcePrisma?: boolean;
        forcePrismaLite?: boolean;
        forceBreakProtocol?: 'pandora' | 'mirror' | 'blind' | 'leteo' | null;
        /** Impostores forzados (Centinela, un solo uso): ids de jugador. */
        forceImpostorIds?: string[];
    }
    isPartyMode?: boolean;
    /**
     * Ronda Fiesta de la SESIÓN actual (1 = primera de la noche),
     * para el bonus de Pandora de fiesta tardía. Sin este dato se
     * usa el contador histórico, que era el comportamiento anterior:
     * en un dispositivo veterano el bonus (+20) estaba activo desde
     * la primera ronda Fiesta de cada noche (medido 2026-12-14:
     * Troll en el 16-17 % de rondas Fiesta frente al ~10 % del
     * preset sin modo Fiesta). El hook pasa sessionPartyRounds + 1.
     */
    partySessionRound?: number;
    memoryModeConfig?: GameState['settings']['memoryModeConfig'];
    categorySettings?: {
        repetitionAvoidance: 'none' | 'soft' | 'medium' | 'hard';
        rareBoost: boolean;
        rotationMode?: boolean;
        favorites?: string[];
        explorerMode?: boolean;
    };
}

const getCivilStreakStdDev = (players: Player[], stats: Record<string, InfinityVault>): number => {
    const streaks = players.map(p => getVault(statsKeyForName(p.name), stats).metrics.civilStreak);
    const mean = streaks.reduce((a, b) => a + b, 0) / (streaks.length || 1);
    const variance = streaks.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / (streaks.length || 1);
    return Math.sqrt(variance);
};

const calculatePandoraProbability = (
    useTrollMode: boolean,
    isPartyMode: boolean,
    partySessionRound: number,
    players: Player[],
    history: GameState['history'],
    paranoiaLevel: number
): number => {
    if (!useTrollMode) return 0;
    
    let prob = 7.5; // Base
    
    const consecutiveNormalRounds = history.consecutiveNormalRounds || 0;
    if (consecutiveNormalRounds > 3) {
        prob += 2.5 * (consecutiveNormalRounds - 3);
    }
    
    const lastSetupDuration = history.lastSetupDuration || 0;
    if (lastSetupDuration > 0 && lastSetupDuration < 25) {
        prob += 4.5;
    }
    
    const N = players.length;
    const lastRoundDurations = history.lastRoundDurations || [];
    
    if (lastRoundDurations.length >= 2) {
        const last2 = lastRoundDurations.slice(-2);
        const avg = (last2[0] + last2[1]) / 2;
        if (avg < 15 * N) {
            prob += 3.0;
        }
    }
    
    if (lastRoundDurations.length >= 1) {
        const last = lastRoundDurations[lastRoundDurations.length - 1];
        if (last > 50 * N) {
            prob += 1.5;
        }
    }
    
    const stdDev = getCivilStreakStdDev(players, history.playerStats);
    if (stdDev < 1.2) {
        prob += 3.0;
    }
    
    if (paranoiaLevel > PARANOIA_PANDORA_THRESHOLD) {
        prob *= 1.5;
    }
    
    // Fiesta tardía = ronda Fiesta de la sesión, no histórica.
    if (isPartyMode && partySessionRound >= 6) {
        prob += 20.0;
    }

    // Tope duro (fiesta tardía incluida): ver balance.ts.
    return Math.min(PANDORA_MAX_PROBABILITY_PERCENT, prob);
};

/**
 * Genera una ronda SIN confirmar nada (Fase 2): devuelve los jugadores
 * y una PendingRound. El historial solo cambia en confirmRound, al
 * completar el revelado con el estado final de los protocolos.
 */
export const generateGameData = (config: GameConfig): {
    players: GamePlayer[];
    isTrollEvent: boolean;
    trollScenario: TrollScenario | null;
    isArchitectTriggered: boolean;
    designatedStarter: string;
    pendingRound: PendingRound;
    oracleSetup?: OracleSetupData;
    renunciaData?: RenunciaData;
    sifonData?: SifonData;
    magistradoData?: MagistradoData;
    prismaData?: PrismaData;
    wordPair: CategoryData;
} => {
    const { useHintMode, useTrollMode, useArchitectMode, useOracleMode, useVanguardiaMode, starterImpostorBias, vanguardiaCompensation, impostorRestMode, wordDifficulty, useNexusMode, useRenunciaMode, useMagistradoMode, useSifonMode, usePrismaMode, usePrismaLiteMode, selectedCats, history, debugOverrides, isPartyMode, memoryModeConfig, categorySettings } = config;

    // Validación de entrada (Fase 1): identidad por id, sin duplicados
    // por nombre normalizado, rangos acotados. La UI ya impide llegar
    // aquí con menos de 3 jugadores; si ocurre, fallar claro es mejor
    // que repartir una ronda corrupta.
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    const players = config.players.filter(player => {
        const nameKey = normalizePlayerName(player.name);
        if (!player.id || !nameKey || seenIds.has(player.id) || seenNames.has(nameKey)) return false;
        seenIds.add(player.id);
        seenNames.add(nameKey);
        return true;
    });
    if (players.length < 3) {
        throw new Error('Entrevelo necesita al menos 3 jugadores con nombres distintos para repartir.');
    }
    const impostorCount = clampImpostorCount(config.impostorCount, players.length);
    const magistradoMinPlayers = Math.min(20, Math.max(3, Math.round(config.magistradoMinPlayers ?? 6)));

    const currentRound = history.roundCounter + 1;
    
    // --- STEP 1: DETECT TROLL EVENT ---
    let isTrollEvent = false;
    let trollScenario: TrollScenario | null = null;

    if (debugOverrides?.forceTroll) {
        isTrollEvent = true;
        trollScenario = debugOverrides.forceTroll;
    }

    const pastImpostorIds = history.pastImpostorIds || [];
    const paranoiaLevel = calculateParanoiaScore(pastImpostorIds, players, currentRound);
    
    // Acotado a 0-4: un historial importado/corrupto con un valor
    // enorme dejaría el factor negativo y bloquearía las rupturas
    // durante cientos de rondas.
    const coolingRounds = Math.min(4, Math.max(0, Math.floor(history.coolingDownRounds || 0)));
    const coolingFactor = coolingRounds > 0 ? (1 - (coolingRounds * 0.25)) : 1.0;

    let breakProtocolType: 'pandora' | 'mirror' | 'blind' | 'leteo' | null = null;
    let leteoGrade: 0 | 1 | 2 | 3 = 0;
    let entropyLevel = 0;
    
    const partySessionRound = config.partySessionRound ?? currentRound;
    const pandoraProb = calculatePandoraProbability(useTrollMode, !!isPartyMode, partySessionRound, players, history, paranoiaLevel);
    const pandoraTriggered = Math.random() * 100 < pandoraProb;
    
    if (!isTrollEvent && (debugOverrides?.forceBreakProtocol || (paranoiaLevel > PARANOIA_BREAK_THRESHOLD && coolingRounds === 0) || (pandoraTriggered && coolingRounds === 0))) {
        if (debugOverrides?.forceBreakProtocol) {
            breakProtocolType = debugOverrides.forceBreakProtocol;
            if (breakProtocolType === 'pandora') {
                isTrollEvent = true;
            } else if (breakProtocolType === 'leteo') {
                leteoGrade = 3;
                entropyLevel = 1.0;
            }
        } else {
            const hasLinearPattern = detectLinearPattern(pastImpostorIds, players);
            const leteoTriggered = Math.random() * 100 < 25 && paranoiaLevel > PARANOIA_BREAK_THRESHOLD;
            
            if (paranoiaLevel > PARANOIA_BREAK_THRESHOLD && leteoTriggered) {
                breakProtocolType = 'leteo';
                leteoGrade = 3; 
                entropyLevel = 1.0;
            } else if (pandoraTriggered) {
                breakProtocolType = 'pandora';
                isTrollEvent = true;
            } else if (paranoiaLevel > PARANOIA_BREAK_THRESHOLD) {
                const roll = Math.random() * 100;
                if (roll < 25) {
                    breakProtocolType = 'leteo';
                    leteoGrade = hasLinearPattern ? 2 : 1;
                    entropyLevel = hasLinearPattern ? 0.6 : 0.3;
                } else if (roll < 60) {
                    breakProtocolType = 'mirror';
                } else {
                    breakProtocolType = 'blind';
                }
            }
        }
    }

    // --- STEP 2: SELECT CATEGORY & WORD ---
    // Dificultad de la palabra: el objetivo se resuelve una vez por
    // ronda (Automático sortea el suyo con señales observables, sin
    // asumir quién ganó) y solo pondera la palabra dentro de la
    // categoría elegida como siempre. Normal = sin objetivo.
    const wordDifficultySetting = wordDifficulty ?? 'normal';
    const difficultyTarget = resolveDifficultyTarget(wordDifficultySetting, {
        history,
        playerCount: players.length,
        impostorCount,
        hintMode: !!useHintMode,
        infoProtocolCount: [
            useOracleMode, useVanguardiaMode, useSifonMode,
            usePrismaMode, usePrismaLiteMode,
        ].filter(Boolean).length,
    });
    const {
        categoryName: catName,
        wordPair,
        telemetry: categoryTelemetry,
        rotationIndexAfter,
        explorerDeckAfter,
        wordDifficulty: chosenWordDifficulty
    } = selectLexiconWord(
        selectedCats,
        history,
        { ...categorySettings, difficultyTarget }
    );
    const pendingWordDifficulty = {
        setting: wordDifficultySetting,
        target: difficultyTarget,
        level: chosenWordDifficulty.level,
        score: chosenWordDifficulty.score,
    };

    // --- STEP 3: HANDLE TROLL SCENARIO ---
    if (isTrollEvent) {
        if (!trollScenario) { 
            if (isPartyMode && partySessionRound >= 6) {
                const roll = Math.random() * 100;
                if (roll < 35) trollScenario = 'falsa_alarma';
                else if (roll < 70) trollScenario = 'espejo_total';
                else trollScenario = 'civil_solitario';
            } else {
                const roll = Math.random() * 100;
                if (roll < 65) trollScenario = 'espejo_total';
                else if (roll < 82.5) trollScenario = 'civil_solitario';
                else trollScenario = 'falsa_alarma';
            }
        }

        const catDataList = CATEGORIES_DATA[catName];
        // La palabra troll es la seleccionada respetando exhaustión.
        const trollBasePair = wordPair;
        const noiseIndex = Math.floor(Math.random() * players.length);

        const generateBabylonHint = (playerIndex: number, specificPair?: CategoryData): string => {
            if (!useHintMode) return "ERES EL IMPOSTOR";
            if (playerIndex === noiseIndex) {
                const otherCats = CATEGORY_IDS.filter(c => c !== catName && (CATEGORIES_DATA[c]?.length ?? 0) > 0);
                const noiseCat = otherCats[Math.floor(Math.random() * otherCats.length)];
                const noisePair = CATEGORIES_DATA[noiseCat][0];
                const noiseHint = noisePair.hints ? noisePair.hints[0] : (noisePair.hint || "RUIDO");
                return `PISTA: ${noiseHint} (RUIDO)`;
            }
            const pairToUse = specificPair || catDataList[Math.floor(Math.random() * catDataList.length)];
            return Math.random() > 0.5 ? `PISTA: ${categoryDisplayName(catName)}` : impostorHintWord(generateSmartHint(pairToUse));
        };

        let localUsedTrollHints = history.usedTrollHints ? [...history.usedTrollHints] : [];

        const getTrollHint = (fallback: string) => {
            if (!useHintMode) return "ERES EL IMPOSTOR";
            if (TROLL_HINTS && TROLL_HINTS.length > 0) {
                // La pista troll nunca es la palabra real (hay pistas
                // troll que son civ de alguna categoría, y en una
                // categoría propia la civ puede coincidir tal cual).
                const realKey = normalizePlayerName(trollBasePair.civ);
                const usableHints = TROLL_HINTS.filter(
                    h => normalizePlayerName(h) !== realKey);
                const availableHints = usableHints.filter(h => !localUsedTrollHints.includes(h));
                let pool = availableHints;

                if (pool.length === 0) {
                    localUsedTrollHints = [];
                    pool = usableHints;
                }
                
                const selectedHint = pool[Math.floor(Math.random() * pool.length)];
                localUsedTrollHints.push(selectedHint);
                
                return `PISTA: ${selectedHint}`;
            }
            return fallback;
        };

        let trollPlayers: GamePlayer[] = [];
        
        // Civil Solitario: sorteo ponderado hacia rachas civiles bajas.
        // Antes era argmax determinista y con rachas empatadas (al
        // empezar, todas a 0) el único civil era siempre el primer
        // jugador de setup: predecible en el escenario más raro.
        const streaks = players.map(p =>
            getVault(statsKeyForName(p.name), history.playerStats).metrics.civilStreak);
        const maxStreak = Math.max(0, ...streaks);
        const civilWeights = players.map((player, i) => ({
            player,
            weight: 1 + maxStreak - streaks[i],
        }));
        const pickCivilSolitario = () => {
            const total = civilWeights.reduce((sum, w) => sum + w.weight, 0);
            let ticket = Math.random() * total;
            for (const item of civilWeights) {
                ticket -= item.weight;
                if (ticket <= 0) return item.player;
            }
            return civilWeights[civilWeights.length - 1].player;
        };
        
        const lastImpIds = history.pastImpostorIds.slice(0, 2); // Ex-impostors
        
        if (trollScenario === 'espejo_total') {
            trollPlayers = players.map((p, idx) => {
                // lastArchitectRound es un número de ronda, no un id:
                // la antigua comparación con p.id nunca era cierta.
                const isExImp = lastImpIds.includes(stableHistoryKey(p)) || lastImpIds.includes(p.id);
                const diffPair = catDataList[Math.floor(Math.random() * catDataList.length)]; // Hardest hints
                const fallback = generateBabylonHint(idx, isExImp ? diffPair : trollBasePair);
                return { ...p, role: 'Impostor', word: getTrollHint(fallback), realWord: trollBasePair.civ, isImp: true, category: catName, areScore: 0, impostorProbability: 100, viewTime: 0 };
            });
        } else if (trollScenario === 'civil_solitario') {
            const civilPlayer = pickCivilSolitario() || players[0];
            trollPlayers = players.map((p, idx) => {
                const fallback = generateBabylonHint(idx);
                return { ...p, role: p.id === civilPlayer.id ? 'Civil' : 'Impostor', word: p.id === civilPlayer.id ? trollBasePair.civ : getTrollHint(fallback), realWord: trollBasePair.civ, isImp: p.id !== civilPlayer.id, category: catName, areScore: 0, impostorProbability: p.id === civilPlayer.id ? 0 : 100, viewTime: 0 };
            });
        } else { // falsa_alarma
            trollPlayers = players.map(p => ({ ...p, role: 'Civil', word: trollBasePair.civ, realWord: trollBasePair.civ, isImp: false, category: catName, areScore: 0, impostorProbability: 0, viewTime: 0, isGlitchy: lastImpIds.includes(stableHistoryKey(p)) || lastImpIds.includes(p.id) }));
        }

        // Troll + Memoria: cada carta lleva sus palabras de memoria
        // coherentes con su rol troll; sin esto la carta de memoria
        // salía vacía. (La alternativa era excluir Memoria en troll,
        // pero generarlas mantiene el modo que el grupo activó.)
        if (memoryModeConfig?.enabled) {
            trollPlayers = trollPlayers.map(p => {
                const mem = generateMemoryWords(
                    catName,
                    trollBasePair.civ,
                    p.isImp,
                    memoryModeConfig.difficulty,
                    memoryModeConfig.wordCount
                );
                return { ...p, memoryWords: mem.displayWords, memoryCorrectIndex: mem.correctIndex };
            });
        }
        // Orden de paso = orden de setup, siempre (decisión de Jose,
        // 2026-12-13): ningún modo baraja el orden de revelado. La
        // animación de barajado es solo visual.
        // Nexus no se activa en Troll: en Espejo Total listaría a
        // toda la mesa y en Civil Solitario el único nombre ausente
        // identificaría al civil por eliminación. El secreto del
        // evento manda sobre el protocolo.
        const trollNexusActive = false;
        const vocalisStarter = runVocalisProtocol(players, history, false);

        let bartenderId: string | undefined;
        let partyRoleIds: PartyRoleHistory | undefined;
        if (isPartyMode) {
            trollPlayers = assignPartyRoles(trollPlayers, history);
            bartenderId = trollPlayers.find(p => p.partyRole === 'bartender')?.id;
            partyRoleIds = partyRoleIdsFrom(trollPlayers);
        }

        const pendingRound: PendingRound = {
            id: createPlayerId(),
            roundNumber: currentRound,
            createdAt: Date.now(),
            categoryId: catName,
            wordPair: trollBasePair,
            initialCategoryId: catName,
            initialWordPair: trollBasePair,
            isTrollEvent: true,
            trollScenario,
            breakProtocol: breakProtocolType || 'manual',
            leteoGrade: 0,
            entropyLevel: 0,
            paranoiaLevel: 0,
            coolingDownRounds: 2,
            designatedStarterId: vocalisStarter.id,
            designatedStarterName: vocalisStarter.name,
            bartenderId,
            partyRoleIds,
            categorySelectionTelemetry: categoryTelemetry,
            nexusMode: trollNexusActive,
            hintMode: !!useHintMode,
            memoryModeConfig,
            vanguardiaCompensation,
            selectedCategoryIds: selectedCats ? [...selectedCats] : undefined,
            rotationMode: !!categorySettings?.rotationMode,
            explorerMode: !!categorySettings?.explorerMode,
            rotationIndexAfter,
            explorerDeckAfter,
            usedTrollHintsAfter: localUsedTrollHints,
            roundStartTime: Date.now(),
            architectOptions: null,
            architectRegenCount: 0,
            architectOfferedWords: [],
            protocols: [
                ...(useHintMode ? ['hints'] : []),
                'troll',
                ...(isPartyMode ? ['party'] : []),
                ...(memoryModeConfig?.enabled ? ['memory'] : []),
                ...(trollNexusActive ? ['nexus'] : []),
            ],
            wordDifficulty: pendingWordDifficulty,
            confirmed: false,
        };

        return {
            players: trollPlayers,
            isTrollEvent: true,
            trollScenario,
            isArchitectTriggered: false,
            designatedStarter: vocalisStarter.name,
            pendingRound,
            wordPair: trollBasePair
        };
    }

    // --- STEP 4: NORMAL GAME LOGIC ---
    const workingHistory = history;
    const currentStats = history.playerStats;
    const shuffledPlayers = shuffleArray(players);

    let calculationStats: Record<string, InfinityVault> = currentStats;
    
    if (breakProtocolType === 'leteo' && leteoGrade > 0) {
        calculationStats = JSON.parse(JSON.stringify(currentStats));
        // Solo la mesa actual: atenuar historiales de gente que no
        // está jugando no cambia el reparto y ensucia el cálculo.
        const tableVaults = players.map(p =>
            getVault(statsKeyForName(p.name), calculationStats));
        if (leteoGrade >= 1) {
            tableVaults.forEach(v => { v.sequenceAnalytics.roleSequence = []; });
        }
        if (leteoGrade >= 2) {
            const avgStreak = tableVaults.reduce((a, v) => a + v.metrics.civilStreak, 0)
                / (tableVaults.length || 1);
            tableVaults.forEach(v => { v.metrics.civilStreak = avgStreak; });
        }
        if (leteoGrade >= 3) {
            // Olvido completo: sin esto el grado 3 era idéntico al 2
            // salvo el enfriamiento, y el ratio histórico, la
            // afinidad de categoría y los compañeros Nexus seguían
            // haciendo el reparto predecible. Todos parten del prior
            // de la mesa (K/N) con la misma experiencia ficticia; la
            // cuarentena se conserva, como en Ciego, para que quien
            // acaba de ser impostor no repita por la puerta de atrás.
            const avgSessions = tableVaults.reduce((a, v) => a + v.metrics.totalSessions, 0)
                / (tableVaults.length || 1);
            const priorRatio = players.length > 0 ? impostorCount / players.length : 0;
            tableVaults.forEach(v => {
                v.metrics.totalSessions = avgSessions;
                v.metrics.impostorRatio = priorRatio;
                v.categoryDNA = {};
                v.sequenceAnalytics.lastImpostorPartners = [];
            });
        }
    }

    let totalEstimatedWeight = 0;
    shuffledPlayers.forEach(p => {
        const key = statsKeyForName(p.name);
        const vault = getVault(key, calculationStats);
        totalEstimatedWeight += calculateInfinitumWeight(p, vault, catName, currentRound, coolingFactor, 0, 0, workingHistory.categoryUsageStats, players.length, impostorCount); 
    });
    const avgWeight = totalEstimatedWeight / (shuffledPlayers.length || 1);

    const playerWeights: { player: Player, weight: number, vault: InfinityVault, telemetry: SelectionTelemetry }[] = [];
    
    shuffledPlayers.forEach(p => {
        const key = statsKeyForName(p.name);
        const vault = getVault(key, calculationStats);
        let weight = 0;

        if (breakProtocolType === 'blind') {
            // Ciego ignora el historial, pero no la cuarentena: quien
            // acaba de ser impostor no repite por la puerta de atrás.
            weight = vault.metrics.quarantineRounds > 0 ? 0.01 : 100;
        } else {
            // Sin peso plano para jugadores nuevos: el prior bayesiano
            // de INFINITUM ya les da una probabilidad razonable.
            weight = calculateInfinitumWeight(
                p,
                vault,
                catName,
                currentRound,
                coolingFactor,
                avgWeight,
                entropyLevel,
                workingHistory.categoryUsageStats,
                players.length,
                impostorCount
            );
        }
        
        playerWeights.push({ 
            player: p, 
            weight, 
            vault: getVault(key, currentStats),
            telemetry: {
                playerId: p.id,
                playerName: p.name,
                baseWeight: weight,
                paranoiaAdjustment: 0,
                synergyPenalty: 0,
                finalWeight: weight,
                probabilityPercent: 0
            } 
        });
    });

    // Descanso de impostores (Jose, 2026-12-19; apagado de
    // fábrica): quien fue impostor en las últimas 2 rondas
    // confirmadas (rol final, sin contar Troll) pesa menos.
    // Degradación honesta: si los no recientes no bastan para
    // cubrir los impostores, no se reduce a nadie. La cuarentena
    // (0,01) y los forzados de Centinela quedan como están.
    const restFactorById = new Map<string, number>();
    // Ciego sortea sin ponderar y Leteo atenúa/olvida el historial
    // reciente: aplicar el descanso encima reintroduciría justo la
    // memoria que la ruptura viene a quitar (la cuarentena, en
    // cambio, se conserva en ambos por diseño).
    if (impostorRestMode && breakProtocolType !== 'blind'
        && breakProtocolType !== 'leteo') {
        // matchLogs va de más reciente a más antiguo
        // (roundTransaction antepone): las dos últimas rondas son
        // las dos primeras entradas, no las dos últimas del array.
        const recentLogs = (history.matchLogs || [])
            .filter(log => !log.isTroll).slice(0, 2);
        const factorFor = (name: string): number => {
            const key = statsKeyForName(name);
            const inLog = (log?: { impostors: string[] }) =>
                !!log?.impostors.some(n => statsKeyForName(n) === key);
            if (inLog(recentLogs[0])) return 0.25;
            if (inLog(recentLogs[1])) return 0.5;
            return 1;
        };
        const freshCount = players.filter(p => factorFor(p.name) === 1).length;
        if (freshCount >= impostorCount) {
            playerWeights.forEach(pw => {
                const factor = factorFor(pw.player.name);
                restFactorById.set(pw.player.id, factor);
                if (factor < 1 && pw.weight > 0.1) pw.weight *= factor;
            });
        }
    }

    // Tope de peso relativo (3,5x la mediana): nadie es casi seguro.
    // Mirror se aplica después a propósito: es la ruptura del patrón.
    const cappedWeights = capWeightsRelative(playerWeights.map(pw => pw.weight));
    playerWeights.forEach((pw, i) => {
        pw.weight = cappedWeights[i];
        pw.telemetry.baseWeight = cappedWeights[i];
        pw.telemetry.finalWeight = cappedWeights[i];
    });

    if (breakProtocolType === 'mirror') {
        // Mirror elige al de menor peso, pero nunca a alguien en
        // cuarentena (peso 0,01) si hay alternativa: la cuarentena
        // existe precisamente para que no repita de inmediato.
        const sorted = [...playerWeights].sort((a, b) => a.weight - b.weight);
        const mirrorTarget = sorted.find(pw => pw.weight > 0.1
            && (restFactorById.get(pw.player.id) ?? 1) === 1)
            ?? sorted.find(pw => pw.weight > 0.1) ?? sorted[0];
        if (mirrorTarget) mirrorTarget.weight = 999999;
    }

    const uniqueCandidates = playerWeights.filter((v, i, a) => a.findIndex(t => (t.player.id === v.player.id)) === i);

    const selectedImpostors: Player[] = [];
    const selectedIds: string[] = [];
    const telemetryData: SelectionTelemetry[] = [];

    // Centinela: impostores forzados entran antes del sorteo y el
    // resto se sortea con normalidad (sinergia incluida). Se validan
    // contra la mesa actual y se acotan al nº de impostores: un id
    // de un jugador que ya no está no reparte nada. En rondas Troll
    // manda el escenario y esto no se aplica (retorno anticipado).
    const forcedImpostorIds = [...new Set(debugOverrides?.forceImpostorIds ?? [])]
        .filter(id => players.some(p => p.id === id))
        .slice(0, impostorCount);
    for (const id of forcedImpostorIds) {
        const pw = uniqueCandidates.find(c => c.player.id === id);
        if (!pw) continue;
        selectedImpostors.push(pw.player);
        selectedIds.push(pw.player.id);
        telemetryData.push({ ...pw.telemetry, finalWeight: pw.weight, probabilityPercent: 100 });
    }

    for (let i = selectedImpostors.length; i < impostorCount; i++) {
        let availableCandidates = uniqueCandidates.filter(pw => !selectedIds.includes(pw.player.id));
        if (availableCandidates.length === 0) break;

        if (i > 0) {
            availableCandidates = availableCandidates.map(pw => {
                const selectedKeys = players
                    .filter(p => selectedIds.includes(p.id))
                    .map(p => stableHistoryKey(p));
                // Leteo grado 3 es olvido completo y Ciego ignora el
                // historial: la penalización por compañero anterior
                // tampoco aplica en ninguno, o el 2º sorteo no es
                // uniforme (en Ciego solo manda la cuarentena).
                const newWeight = leteoGrade === 3 || breakProtocolType === 'blind'
                    ? pw.weight
                    : applySynergyFactor(pw.weight, pw.vault, selectedKeys, players.length);
                // Telemetría clonada por sorteo: compartir el objeto
                // hacía que cada sorteo posterior sobrescribiera
                // finalWeight/probabilityPercent del primero, y el
                // registro guardado no reflejaba ningún sorteo real.
                return {
                    ...pw,
                    weight: newWeight,
                    telemetry: { ...pw.telemetry, synergyPenalty: pw.weight - newWeight },
                };
            });
        }

        const totalWeight = availableCandidates.reduce((sum, pw) => sum + pw.weight, 0);
        
        if (totalWeight <= 0 || isNaN(totalWeight)) {
            availableCandidates.forEach(pw => {
                pw.weight = 100;
                pw.telemetry.finalWeight = 100;
                pw.telemetry.probabilityPercent = (100 / availableCandidates.length);
            });
        } else {
            availableCandidates.forEach(pw => {
                pw.telemetry.finalWeight = pw.weight;
                pw.telemetry.probabilityPercent = (pw.weight / totalWeight) * 100;
            });
        }
        
        availableCandidates.forEach(pw => {
            if (!telemetryData.find(t => t.playerId === pw.player.id)) {
                // Foto del primer sorteo en el que participó: los
                // sorteos siguientes (multi-impostor) no deben
                // reescribirla a través de la referencia compartida.
                telemetryData.push({ ...pw.telemetry });
            }
        });

        const safeTotalWeight = availableCandidates.reduce((sum, pw) => sum + pw.weight, 0);
        let randomTicket = Math.random() * safeTotalWeight;
        let selectedIndex = -1;

        for (let j = 0; j < availableCandidates.length; j++) {
            randomTicket -= availableCandidates[j].weight;
            if (randomTicket <= 0) {
                selectedIndex = j;
                break;
            }
        }
        if (selectedIndex === -1) selectedIndex = availableCandidates.length - 1;

        const chosen = availableCandidates[selectedIndex];
        selectedImpostors.push(chosen.player);
        selectedIds.push(chosen.player.id);
    }

    // Fase 2: las estadísticas NO se actualizan al generar. Todo el
    // reparto lee el historial previo; confirmRound aplica el estado
    // final tras los protocolos.
    const priorStats = currentStats;

    let magistradoData: MagistradoData | undefined;
    let alcaldePlayer: Player | null = null;

    // Con 1-2 civiles el anuncio confirmaría públicamente a casi
    // todo el bando civil: el Magistrado exige al menos 3 civiles.
    // Y no anuncia siempre (85 %): si fuera seguro, su ausencia
    // delataría una ronda Troll antes de descifrar.
    if (useMagistradoMode && players.length >= magistradoMinPlayers &&
        players.length - impostorCount >= 3 &&
        Math.random() < MAGISTRADO_TRIGGER_PROBABILITY) {
        alcaldePlayer = selectAlcalde(players, selectedImpostors.map(i => i.id), priorStats);
        
        if (alcaldePlayer) {
            magistradoData = {
                alcaldePlayerId: alcaldePlayer.id,
                alcaldePlayerName: alcaldePlayer.name,
                sessionStartTime: Date.now(),
                telemetry: {
                    wasRevealed: false
                }
            };
        }
    }

    // --- PROTOCOLO ARQUITECTO (primer jugador, propuesta de Jose
    // 2026-12-15) ---
    // Solo puede ser Arquitecto quien abre el orden de revelado: así
    // decide la palabra en su turno natural, dentro de la carcasa de
    // su carta, sin fase previa que rompa el orden. Si el primer
    // jugador es impostor (uno de ellos, con varios) no hay
    // Arquitecto esa ronda; tampoco si es el alcalde (ya es civil
    // anunciado y no acumula decisiones). La ausencia es ambigua:
    // el salto es probabilístico con q acotada en balance.ts para
    // que no delate al primero como impostor. El forzado Centinela
    // salta el sorteo, pero no la regla: con el primero impostor o
    // alcalde no hay Arquitecto ni forzado.
    let isArchitectTriggered = false;
    let architectId: string | undefined;

    // La puerta cuenta palabras que las opciones pueden ofrecer de
    // verdad (sin blacklist, sin categorías recientes, sin quemadas
    // y sin la provisional): con menos de 2, las dos opciones serían
    // duplicadas o ya quemadas (categoría propia de 1 par, pool
    // agotado…) y el Arquitecto no debe salir.
    // Rotación: la categoría de la ronda siguiente tampoco se ofrece
    // al Arquitecto, o su elección se repetiría dos rondas seguidas.
    const rotationNext = categorySettings?.rotationMode
        ? nextRotationCategory(selectedCats, history, categorySettings?.favorites || [])
        : null;
    const architectAvailable = architectAvailableWordCount(
        selectedCats, history, wordPair.civ,
        [
            ...(categorySettings?.explorerMode ? (history.explorerDeck || []) : []),
            ...(rotationNext ? [rotationNext] : []),
        ]);
    const firstPlayer = players[0];
    if ((useArchitectMode || debugOverrides?.forceArchitect) &&
        firstPlayer && architectAvailable >= 2 &&
        !selectedIds.includes(firstPlayer.id) &&
        firstPlayer.id !== alcaldePlayer?.id) {
        if (debugOverrides?.forceArchitect ||
            calculateArchitectTrigger(history, players.length, impostorCount)) {
            isArchitectTriggered = true;
            architectId = firstPlayer.id;
        }
    }

    let oracleId: string | undefined;
    let oracleSetup: OracleSetupData | undefined;

    if (useOracleMode && useHintMode && players.length > 2) {
        // Oráculo previo al impostor con margen (propuesta de Jose,
        // 2026-12-15): decide la pista en su turno natural, dentro
        // de la carcasa de su carta, antes de que revele el primer
        // impostor y con al menos un jugador entre medias
        // (ORACLE_MIN_DISTANCE), para que no sea «el siguiente es el
        // impostor». Sin fase previa que rompa el orden ni anuncie
        // quién decide. La probabilidad de salto crece con el nº de
        // elegibles y el peso decrece con la posición (balance.ts):
        // así ni la presencia ni la ausencia acotan demasiado al
        // impostor en el peor caso de que la mesa infiera la
        // decisión por el tiempo del turno. Si el primer impostor
        // va primero o segundo no hay margen: no hay Oráculo, y la
        // ausencia queda ambigua porque el salto nunca es seguro.
        // Con varios impostores manda el primero en revelar: la
        // pista se elige antes de que ninguno vea su carta.
        const firstImpostorIndex = players.findIndex(p => selectedIds.includes(p.id));
        const eligibleOracles = players
            .map((p, index) => ({ player: p, index }))
            .filter(({ player, index }) =>
                firstImpostorIndex - index >= ORACLE_MIN_DISTANCE &&
                !selectedIds.includes(player.id) &&
                player.id !== architectId &&
                player.id !== alcaldePlayer?.id);
        if (eligibleOracles.length > 0 &&
            Math.random() < oracleTriggerProbability(eligibleOracles.length)) {
            const oracleWeights = eligibleOracles.map(({ player, index }) => ({
                player,
                // Racha comprimida (pública, no debe delatar) por
                // peso de posición decreciente (aplana el posterior
                // del impostor dado el Oráculo; ver balance.ts).
                weight: streakWeight(
                    getVault(statsKeyForName(player.name), priorStats).metrics.civilStreak
                ) * oraclePositionWeight(index),
            }));
            const totalWeight = oracleWeights.reduce((sum, w) => sum + w.weight, 0);
            let ticket = Math.random() * totalWeight;
            let chosenOracle = oracleWeights[oracleWeights.length - 1].player;
            for (const item of oracleWeights) {
                ticket -= item.weight;
                if (ticket <= 0) { chosenOracle = item.player; break; }
            }
            oracleId = chosenOracle.id;
            // Datos de la decisión (no una fase): pistas reales de la
            // palabra provisional; si el Arquitecto cambia la palabra
            // en su turno, el hook regenera las candidatas. También
            // con 0 pistas (categoría propia sin pistas): la carta
            // del Oráculo se cierra con «continuar sin pista» y nadie
            // elige opciones inventadas.
            oracleSetup = {
                oraclePlayerId: oracleId,
                availableHints: shuffleArray(realHints(wordPair)).slice(0, 3),
                civilWord: wordPair.civ
            };
        }
    }

    // Sesgo del iniciador impostor: solo sin Vanguardia efectivo
    // (con Vanguardia y Pistas la compensación ya cubre abrir).
    // En Troll no actúa: sesgar ahí podría delatar el escenario.
    const vocalisStarter = runVocalisProtocol(players, history, false, {
        architectId,
        impostorIds: selectedIds,
        starterImpostorBias: (useVanguardiaMode && useHintMode)
            ? 'normal'
            : (starterImpostorBias ?? 'normal'),
    });

    // Una sola pista compartida por ronda entre impostores: sortearla
    // por impostor les daba pistas distintas en el 66 % de rondas con
    // 2 impostores (ventaja gratis frente a la filtración de Sifón,
    // que entrega exactamente las pistas del sifonador). Vanguardia
    // sigue con sus dos pistas propias; el Oráculo, si sale, sustituye
    // esta por la elegida para todos a la vez.
    const sharedImpostorHint = generateSmartHint(wordPair);

    let gamePlayers: GamePlayer[] = players.map(p => {
        const isImp = selectedIds.includes(p.id);
        const weightObj = playerWeights.find(pw => pw.player.id === p.id);
        const rawWeight = weightObj ? weightObj.weight : 0;
        const probability = uniqueCandidates.reduce((sum, c) => sum + c.weight, 0) > 0 
            ? (rawWeight / uniqueCandidates.reduce((sum, c) => sum + c.weight, 0)) * 100 
            : 0;
        const isOracle = p.id === oracleId;
        const isArchitect = p.id === architectId;
        const isAlcalde = p.id === alcaldePlayer?.id;

        let isVanguardia = false;
        if (useVanguardiaMode && useHintMode && isImp) {
            if (p.id === vocalisStarter.id) {
                isVanguardia = true;
            }
        }

        let displayWord = wordPair.civ;
        let vanguardiaExcludedCategory: string | undefined;
        if (isImp) {
            if (isVanguardia && vanguardiaCompensation === 'excluded_category') {
                // Compensación suave: pista compartida de siempre y
                // una categoría a la que la palabra no pertenece.
                displayWord = impostorHintWord(sharedImpostorHint);
                const excludedId = pickExcludedCategory(
                    catName, selectedCats, CATEGORY_IDS);
                vanguardiaExcludedCategory = excludedId
                    ? categoryDisplayName(excludedId)
                    : undefined;
            } else if (isVanguardia) {
                 displayWord = generateVanguardHints(wordPair);
            } else {
                 displayWord = useHintMode ? impostorHintWord(sharedImpostorHint) : "ERES EL IMPOSTOR";
            }
        }

        let memoryWords: string[] | undefined;
        let memoryCorrectIndex: number | undefined;

        if (memoryModeConfig && memoryModeConfig.enabled) {
            const memResult = generateMemoryWords(
                catName,
                wordPair.civ,
                isImp,
                memoryModeConfig.difficulty,
                memoryModeConfig.wordCount
            );
            memoryWords = memResult.displayWords;
            memoryCorrectIndex = memResult.correctIndex;
        }

        return {
            id: p.id,
            name: p.name,
            avatarIdx: p.avatarIdx,
            profileId: p.profileId,
            role: isImp ? 'Impostor' : 'Civil',
            word: displayWord,
            realWord: wordPair.civ,
            isImp: isImp,
            category: catName,
            areScore: rawWeight,
            impostorProbability: probability,
            viewTime: 0,
            isOracle: isOracle,
            isVanguardia: isVanguardia,
            vanguardiaExcludedCategory,
            isArchitect: isArchitect,
            isAlcalde: isAlcalde,
            memoryWords: memoryWords,
            memoryCorrectIndex: memoryCorrectIndex
        };
    });

    if (useNexusMode && impostorCount > 1) {
        gamePlayers.forEach(p => {
            if (p.isImp) {
                p.nexusPartners = gamePlayers
                    .filter(other => other.isImp && other.id !== p.id)
                    .map(other => other.name);
            }
        });
    }

    // Orden de paso = orden de setup, siempre (decisión de Jose,
    // 2026-12-13): gamePlayers conserva el orden de `players` y ningún
    // protocolo lo reordena. Renuncia/Sifón/Prisma calculan su
    // elegibilidad (receptor posterior, último impostor…) sobre ese
    // orden fijo. Arquitecto (primer jugador) y Oráculo (previo al
    // primer impostor con margen) deciden dentro de la carcasa de
    // su carta en su turno de setup, igual que todos: no hay fase
    // previa que rompa el orden.

    let renunciaData: RenunciaData | undefined;
    let renunciaTelemetry: ReturnType<typeof calculateRenunciaProbability>['telemetry'] | undefined;

    const shouldTryRenuncia = (
        (useRenunciaMode || debugOverrides?.forceRenuncia) &&
        impostorCount >= 2 &&
        players.length >= 5 &&
        !isTrollEvent &&
        selectedImpostors.length >= 2
    );

    if (shouldTryRenuncia) {
        const eligibleCandidates = selectedImpostors.filter(impostor => {
            // Debe existir un civil posterior que pueda recibir la
            // transferencia; si no, el protocolo no tiene sentido.
            const revealIndex = gamePlayers.findIndex(p => p.id === impostor.id);
            // Receptor válido obligatorio (transferencia y sustituto
            // forzado del rechazo): civil sin revelar que no sea
            // Arquitecto, Oráculo ni alcalde, y fuera de cuarentena
            // (si no, la plaza recaería en quien fue impostor en la
            // ronda anterior). Sin receptor así, no se ofrece
            // Renuncia a este candidato.
            const hasTransferTarget = gamePlayers.some((p, idx) =>
                idx > revealIndex && !p.isImp && !p.isAlcalde && p.id !== architectId && p.id !== oracleId &&
                getVault(statsKeyForName(p.name), history.playerStats).metrics.quarantineRounds === 0
            );
            if (!hasTransferTarget) return false;

            const impostorIndex = gamePlayers.findIndex(p => p.id === impostor.id);
            if (impostorIndex === -1) return false;

            // Con Nexus, si otro impostor ya reveló vio al candidato
            // como compañero; transferir después le deja información
            // falsa. El candidato debe ser el primer impostor. Esta
            // restricción de coherencia no la salta ni el forzado de
            // Centinela: se salta el sorteo, no las cartas ya vistas
            // (auditoría 3).
            if (useNexusMode && impostorCount > 1) {
                const firstImpostorIndex = gamePlayers.findIndex(p => p.isImp);
                if (impostorIndex !== firstImpostorIndex) return false;
            }
            if (debugOverrides?.forceRenuncia) return true;

            const civiliansBeforeCount = gamePlayers.slice(0, impostorIndex).filter(p =>
                !selectedIds.includes(p.id)
            ).length;
            return civiliansBeforeCount >= 2;
        });
        
        if (eligibleCandidates.length > 0) {
            const candidateIndex = Math.floor(Math.random() * eligibleCandidates.length);
            const candidate = eligibleCandidates[candidateIndex];
            
            // Stats PREVIAS a la ronda (la racha civil del candidato
            // aún no se ha reseteado: eso ocurre al confirmar).
            const { probability, telemetry } = calculateRenunciaProbability(
                candidate,
                currentRound,
                history.playerStats,
                history
            );
            
            renunciaTelemetry = telemetry;
            
            const roll = Math.random();
            if (debugOverrides?.forceRenuncia || roll < probability) {
                renunciaData = {
                    candidatePlayerId: candidate.id,
                    originalImpostorIds: selectedImpostors.map(imp => imp.id),
                    decision: 'pending',
                    timestamp: Date.now(),
                    hasSeenInitialRole: true // Skipped initial role view as per user request
                };
            }
        }
    }

    // --- PROTOCOLO SIFÓN ---
    // Se activa solo si: modo habilitado (o forceSifon), al menos 2 impostores,
    // no hay evento Troll y no hay una Renuncia activa en la misma ronda
    // (los dos protocolos son mutuamente excluyentes para evitar sobrecarga).
    let sifonData: SifonData | undefined;

    const shouldTrySifon = (
        (useSifonMode || debugOverrides?.forceSifon) &&
        useHintMode &&
        impostorCount >= 2 &&
        !isTrollEvent &&
        !renunciaData  // mutuamente excluyente con Renuncia
    );

    // 60 % cuando es elegible (balance.ts); force debug lo salta.
    // Como Renuncia y Sifón son excluyentes y ninguno es ya seguro,
    // entre los dos no suman un 100 % de dilema garantizado.
    if (shouldTrySifon && (debugOverrides?.forceSifon || Math.random() < SIFON_TRIGGER_PROBABILITY)) {
        const firstCandidateId = getNextSifonCandidate(gamePlayers, -1);
        // Sin civiles posteriores al activo, sifonar sería gratis:
        // la filtración no llegaría a nadie.
        const candidateIndex = firstCandidateId
            ? gamePlayers.findIndex(p => p.id === firstCandidateId) : -1;
        const hasCivilAfter = candidateIndex >= 0 &&
            gamePlayers.some((p, idx) => idx > candidateIndex && !p.isImp);
        if (firstCandidateId && hasCivilAfter) {
            sifonData = {
                activePlayerId: firstCandidateId,
                decision: 'pending',
                leakedHints: [],
                siphonedImpostorsIds: []
            };
        }
    }

    // --- PROTOCOLO PRISMA ---
    // Se activa solo si: modo habilitado (o forcePrisma), exactamente 1 impostor,
    // no hay evento Troll y se cumplen las condiciones de la Regla del Último.
    let prismaData: PrismaData | undefined;

    const shouldTryPrisma = (
        (usePrismaMode || usePrismaLiteMode || debugOverrides?.forcePrisma || debugOverrides?.forcePrismaLite) &&
        useHintMode &&
        impostorCount === 1 &&
        !isTrollEvent
    );

    // 60 % cuando es elegible (balance.ts); force debug lo salta.
    if (shouldTryPrisma && (debugOverrides?.forcePrisma || debugOverrides?.forcePrismaLite || (isEligibleForPrisma(gamePlayers) && Math.random() < PRISMA_TRIGGER_PROBABILITY))) {
        const impostorPlayer = gamePlayers.find(p => p.isImp);
        if (impostorPlayer) {
            let liteModeActive = usePrismaLiteMode && !usePrismaMode;
            if (debugOverrides?.forcePrisma) liteModeActive = false;
            if (debugOverrides?.forcePrismaLite) liteModeActive = true;

            prismaData = {
                activePlayerId: impostorPlayer.id,
                decision: 'pending',
                leakedHints: [],
                isLite: liteModeActive
            };

            // La activación se registra en la bóveda al confirmar.
        }
    }

    let bartenderId: string | undefined;
    let partyRoleIds: PartyRoleHistory | undefined;
    if (isPartyMode) {
        gamePlayers = assignPartyRoles(gamePlayers, history);
        bartenderId = gamePlayers.find(p => p.partyRole === 'bartender')?.id;
        partyRoleIds = partyRoleIdsFrom(gamePlayers);
    }

    const finalCoolingRounds = (breakProtocolType === 'leteo' && leteoGrade === 3)
        ? 4
        : (breakProtocolType ? 3 : Math.max(0, coolingRounds - 1));

    const pendingRound: PendingRound = {
        id: createPlayerId(),
        roundNumber: currentRound,
        createdAt: Date.now(),
        categoryId: catName,
        wordPair,
        initialCategoryId: catName,
        initialWordPair: wordPair,
        isTrollEvent: false,
        trollScenario: null,
        breakProtocol: breakProtocolType,
        leteoGrade,
        entropyLevel,
        // Paranoia REAL de la ronda (para log/medallas); el historial
        // la resetea al confirmar si hubo ruptura o Troll.
        paranoiaLevel,
        coolingDownRounds: finalCoolingRounds,
        designatedStarterId: vocalisStarter.id,
        designatedStarterName: vocalisStarter.name,
        architectId,
        oracleId,
        alcaldeId: alcaldePlayer?.id,
        bartenderId,
        partyRoleIds,
        telemetry: telemetryData,
        renunciaTelemetry: renunciaTelemetry ? {
            finalProbability: renunciaTelemetry.finalProb,
            karmaBonus: renunciaTelemetry.vectorKarma,
            sessionBonus: renunciaTelemetry.vectorSession,
            failureBonus: renunciaTelemetry.vectorFailure,
            candidateStreak: renunciaTelemetry.candidateStreak
        } : undefined,
        categorySelectionTelemetry: categoryTelemetry,
        nexusMode: !!useNexusMode,
        hintMode: !!useHintMode,
        memoryModeConfig,
        vanguardiaCompensation,
        selectedCategoryIds: selectedCats ? [...selectedCats] : undefined,
        rotationMode: !!categorySettings?.rotationMode,
        explorerMode: !!categorySettings?.explorerMode,
        rotationIndexAfter,
        explorerDeckAfter,
        roundStartTime: Date.now(),
        architectOptions: null,
        architectRegenCount: 0,
        architectOfferedWords: [],
        protocols: [
            ...(useHintMode ? ['hints'] : []),
            ...(isPartyMode ? ['party'] : []),
            ...(memoryModeConfig?.enabled ? ['memory'] : []),
            ...(oracleId ? ['oracle'] : []),
            ...(architectId ? ['architect'] : []),
            ...(magistradoData ? ['magistrado'] : []),
            ...(renunciaData ? ['renuncia'] : []),
            ...(sifonData ? ['sifon'] : []),
            ...(prismaData ? [prismaData.isLite ? 'prismaLite' : 'prisma'] : []),
            ...(useNexusMode && impostorCount > 1 ? ['nexus'] : []),
            ...(useVanguardiaMode && useHintMode ? ['vanguardia'] : []),
        ],
        wordDifficulty: pendingWordDifficulty,
        confirmed: false,
    };

    return {
        players: gamePlayers,
        isTrollEvent,
        trollScenario,
        isArchitectTriggered,
        designatedStarter: vocalisStarter.name,
        oracleSetup,
        renunciaData,
        sifonData,
        magistradoData,
        prismaData,
        pendingRound,
        wordPair
    };
};
