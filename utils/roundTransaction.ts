/**
 * Ronda transaccional (Fase 2).
 *
 * Generar una ronda crea una `PendingRound` y NO toca el historial:
 * ni estadísticas, ni exhaustión de palabra/categoría, ni log, ni
 * rachas/cuarentena/sesiones. `confirmRound` es el único punto de
 * confirmación: se llama cuando el revelado se completa y aplica el
 * estado FINAL tras las decisiones de protocolo (Renuncia puede
 * cambiar quién es impostor, el Arquitecto la palabra/categoría,
 * Sifón/Prisma dejan víctimas/testigos). Es idempotente: confirmar
 * dos veces la misma ronda equivale a una (clave: pending.id, guardada
 * en history.confirmedRoundIds).
 *
 * Abandonar, regenerar o volver a setup antes de completar el
 * revelado simplemente descarta la PendingRound: la palabra no se
 * quema y ningún contador se mueve.
 */
import {
    CategoryData,
    GamePlayer,
    GameState,
    InfinityVault,
    MagistradoData,
    MatchLog,
    MemoryModeConfig,
    PendingRound,
    PrismaData,
    RenunciaData,
    SifonData,
    VanguardiaCompensation,
} from '../types';
import { CATEGORIES_DATA, CATEGORY_IDS, categoryDisplayName } from '../categories';
import { pickExcludedCategory, pickOracleExtraHint } from './protocols/vanguardia';
import { getVault } from './core/vault';
import { setOwnProperty, statsKeyForName, stableHistoryKey } from './identity';
import { generateMemoryWords } from './memoryWordGenerator';
import { generateSmartHint, generateVanguardHints, impostorHintWord, trimCategorySelectionTelemetry, realHints } from './lexicon/wordSelection';
import { globalWordUsageCount, globalWordUsageKey } from './categoryId';
import { appendNightRecord, nightRecordFromLog, nightTotalAfterAppend } from './nightSummary';
import { PARTY_NO_HOLDER } from './partyLogic';

/** Topes de crecimiento del historial (poda al confirmar y al cargar). */
export const HISTORY_CAPS = {
    matchLogs: 100,
    lastWords: 15,
    lastCategories: 5,
    lastStartingPlayers: 10,
    lastBartenders: 10,
    partyRoleHistory: 10,
    pastImpostorIds: 20,
    roleSequence: 20,
    confirmedRoundIds: 200,
    globalWordUsageEntries: 3000,
    usedTrollHints: 500,
    // Ofrecidas al Arquitecto: 2 iniciales + 3 regeneraciones × 2 = 8.
    architectCooldownWords: 16,
    // Vaults INFINITUM: sin tope crecían con cada nombre nuevo para
    // siempre; se conservan la mesa actual y los de más sesiones.
    playerStats: 500,
} as const;

export interface FinalRoundState {
    gameData: GamePlayer[];
    renunciaData?: RenunciaData;
    sifonData?: SifonData;
    prismaData?: PrismaData;
    magistradoData?: MagistradoData;
}

/** Regenera palabras de memoria coherentes con rol/categoría/palabra. */
export const regenerateMemoryWords = (
    gameData: GamePlayer[],
    categoryId: string,
    wordPair: CategoryData,
    memoryModeConfig?: MemoryModeConfig,
    onlyPlayerIds?: string[]
): GamePlayer[] => {
    if (!memoryModeConfig?.enabled) return gameData;
    return gameData.map(p => {
        if (onlyPlayerIds && !onlyPlayerIds.includes(p.id)) return p;
        const mem = generateMemoryWords(
            categoryId,
            wordPair.civ,
            p.isImp,
            memoryModeConfig.difficulty,
            memoryModeConfig.wordCount
        );
        return { ...p, memoryWords: mem.displayWords, memoryCorrectIndex: mem.correctIndex };
    });
};

/** Parejas Nexus según los impostores finales (tras Renuncia). */
export const recomputeNexusPartners = (
    gameData: GamePlayer[],
    nexusMode: boolean
): GamePlayer[] => {
    const impostors = gameData.filter(p => p.isImp);
    return gameData.map(p => ({
        ...p,
        nexusPartners: nexusMode && p.isImp && impostors.length > 1
            ? impostors.filter(other => other.id !== p.id).map(other => other.name)
            : undefined,
    }));
};

/**
 * Aplica una palabra/categoría a toda la ronda (Arquitecto): civiles
 * ven la palabra, impostores su pista según modo, memoria regenerada.
 * La palabra descartada no se marca en ningún sitio.
 */
export const applyWordToGameData = (
    gameData: GamePlayer[],
    categoryId: string,
    wordPair: CategoryData,
    options: {
        hintMode: boolean;
        memoryModeConfig?: MemoryModeConfig;
        oracleHint?: string;
        vanguardiaCompensation?: VanguardiaCompensation;
        selectedCategoryIds?: readonly string[];
    }
): GamePlayer[] => {
    // Pista compartida por ronda también al reaplicar la palabra del
    // Arquitecto: todos los impostores no Vanguardia ven la misma.
    const sharedImpostorHint = generateSmartHint(wordPair);
    const excludedCompensation =
        options.vanguardiaCompensation === 'excluded_category';
    const updated = gameData.map(p => {
        let word: string;
        // La categoría excluida se recalcula contra la categoría
        // FINAL: la provisional del Arquitecto no debe quedar como
        // «no pertenece» si la elegida resulta ser esa.
        let vanguardiaExcludedCategory: string | undefined;
        if (p.isImp && p.isVanguardia && excludedCompensation) {
            const excludedId = pickExcludedCategory(
                categoryId, options.selectedCategoryIds ?? [], CATEGORY_IDS);
            vanguardiaExcludedCategory = excludedId
                ? categoryDisplayName(excludedId)
                : undefined;
        }
        if (!p.isImp) {
            word = wordPair.civ;
        } else if (options.oracleHint) {
            const extra = p.isVanguardia && !excludedCompensation
                ? pickOracleExtraHint(realHints(wordPair), options.oracleHint)
                : undefined;
            word = extra
                ? `PISTAS: ${options.oracleHint} | ${extra}`
                : impostorHintWord(options.oracleHint);
        } else if (!options.hintMode) {
            word = 'ERES EL IMPOSTOR';
        } else if (p.isVanguardia && !excludedCompensation) {
            word = generateVanguardHints(wordPair);
        } else {
            word = impostorHintWord(sharedImpostorHint);
        }
        return {
            ...p, realWord: wordPair.civ, word, category: categoryId,
            vanguardiaExcludedCategory,
        };
    });
    return regenerateMemoryWords(updated, categoryId, wordPair, options.memoryModeConfig);
};

const pruneGlobalWordUsage = (
    usage: Record<string, number>,
    keepWord: string
): Record<string, number> => {
    const entries = Object.entries(usage);
    if (entries.length <= HISTORY_CAPS.globalWordUsageEntries) return usage;
    entries.sort((a, b) => b[1] - a[1]);
    // Reserva el hueco de la palabra actual: añadirla tras cortar a
    // 3.000 dejaba 3.001 entradas (auditoría externa).
    const keepPresent = entries
        .slice(0, HISTORY_CAPS.globalWordUsageEntries)
        .some(([key]) => key === keepWord);
    const kept = entries.slice(
        0, HISTORY_CAPS.globalWordUsageEntries - (keepPresent ? 0 : 1));
    const result = Object.fromEntries(kept);
    if (!(keepWord in result)) result[keepWord] = usage[keepWord] || 1;
    return result;
};

/** Marca la palabra finalmente usada en la exhaustión de su categoría. */
const markWordUsed = (
    history: GameState['history'],
    categoryId: string,
    word: string
): GameState['history']['categoryExhaustion'] => {
    const categoryWords = CATEGORIES_DATA[categoryId] || [];
    // totalWords cuenta civ ÚNICAS: hay civ repetidas con otro imp y
    // la exhaustión se marca por civ; con pares como denominador
    // algunas categorías nunca llegaban al 100%.
    const validCivs = new Set(categoryWords.map(w => w.civ));
    const totalWords = validCivs.size;
    const previous = history.categoryExhaustion?.[categoryId];
    let usedWords = [...new Set((previous?.usedWords || []).filter(w => validCivs.has(w)))];
    let cycleCount = previous?.cycleCount || 0;
    let lastReset = previous?.lastReset || Date.now();
    // Nuevo ciclo SOLO cuando ya no queda ninguna palabra sin usar:
    // las no usadas del ciclo anterior conservan su prioridad hasta
    // salir (antes el reset al 95% las mezclaba con las quemadas).
    if (totalWords > 0 && usedWords.length >= totalWords) {
        usedWords = [];
        cycleCount += 1;
        lastReset = Date.now();
    }
    if (!usedWords.includes(word)) usedWords = [...usedWords, word];
    return {
        ...(history.categoryExhaustion || {}),
        [categoryId]: { usedWords, totalWords, lastReset, cycleCount },
    };
};

const updateCategoryUsage = (
    history: GameState['history'],
    categoryId: string,
    roundNumber: number,
    exhaustion: GameState['history']['categoryExhaustion']
): GameState['history']['categoryUsageStats'] => {
    const stats = history.categoryUsageStats || {};
    const current = stats[categoryId] || {
        totalTimesSelected: 0,
        lastSelectedRound: 0,
        averageWordsPerSelection: 0,
        exhaustionRate: 0,
    };
    const entry = exhaustion?.[categoryId];
    return {
        ...stats,
        [categoryId]: {
            totalTimesSelected: current.totalTimesSelected + 1,
            lastSelectedRound: roundNumber,
            averageWordsPerSelection: current.averageWordsPerSelection || 0,
            exhaustionRate: entry && entry.totalWords > 0
                ? entry.usedWords.length / entry.totalWords
                : 0,
        },
    };
};

/** Estadísticas finales por jugador según su rol FINAL (tras protocolos). */
const applyFinalPlayerStats = (
    history: GameState['history'],
    pending: PendingRound,
    final: FinalRoundState
): Record<string, InfinityVault> => {
    // Evento troll/Pandora: como antes, no afecta a INFINITUM
    // (affectsINFINITUM=false); la palabra/categoría/log sí se confirman.
    if (pending.isTrollEvent) return history.playerStats;

    const stats: Record<string, InfinityVault> = { ...history.playerStats };

    for (const player of final.gameData) {
        const key = statsKeyForName(player.name);
        const vault: InfinityVault = JSON.parse(JSON.stringify(getVault(key, stats)));
        vault.metrics.totalSessions += 1;
        if (vault.metrics.quarantineRounds > 0) vault.metrics.quarantineRounds -= 1;

        if (player.isImp) {
            vault.metrics.civilStreak = 0;
            vault.metrics.quarantineRounds = pending.breakProtocol ? 2 : 1;
        } else if (vault.metrics.quarantineRounds === 0) {
            vault.metrics.civilStreak += 1;
        }

        const impostorTimes = Math.round(
            vault.metrics.impostorRatio * (vault.metrics.totalSessions - 1)
        ) + (player.isImp ? 1 : 0);
        vault.metrics.impostorRatio = impostorTimes / vault.metrics.totalSessions;

        if (!vault.categoryDNA[pending.categoryId]) {
            vault.categoryDNA[pending.categoryId] = {
                timesAsImpostor: 0,
                lastTimeAsImpostor: 0,
                affinityScore: 1,
            };
        }
        if (player.isImp) {
            vault.categoryDNA[pending.categoryId].timesAsImpostor += 1;
            vault.categoryDNA[pending.categoryId].lastTimeAsImpostor = Date.now();
        }

        vault.sequenceAnalytics.roleSequence = [
            player.isImp,
            ...vault.sequenceAnalytics.roleSequence,
        ].slice(0, HISTORY_CAPS.roleSequence);
        if (player.isImp) {
            vault.sequenceAnalytics.lastImpostorPartners = final.gameData
                .filter(p => p.isImp && p.id !== player.id)
                .map(p => stableHistoryKey(p));
        }

        if (player.isAlcalde) {
            vault.metrics.timesAsAlcalde = (vault.metrics.timesAsAlcalde || 0) + 1;
        }
        if (final.prismaData && player.id === final.prismaData.activePlayerId) {
            vault.metrics.prismaActiveCount = (vault.metrics.prismaActiveCount || 0) + 1;
            if (final.prismaData.decision === 'overload') {
                vault.metrics.prismaOverloadCount = (vault.metrics.prismaOverloadCount || 0) + 1;
            } else if (final.prismaData.decision === 'eclipse') {
                vault.metrics.prismaEclipseCount = (vault.metrics.prismaEclipseCount || 0) + 1;
            }
        }
        setOwnProperty(stats, key, vault);
    }
    const entries = Object.entries(stats);
    if (entries.length <= HISTORY_CAPS.playerStats) return stats;
    const tableKeys = new Set(final.gameData.map(p => statsKeyForName(p.name)));
    entries.sort((a, b) =>
        Number(tableKeys.has(b[0])) - Number(tableKeys.has(a[0])) ||
        (b[1]?.metrics?.totalSessions || 0) - (a[1]?.metrics?.totalSessions || 0));
    const capped: Record<string, InfinityVault> = {};
    for (const [key, vault] of entries.slice(0, HISTORY_CAPS.playerStats)) {
        setOwnProperty(capped, key, vault);
    }
    return capped;
};

const buildMatchLog = (
    history: GameState['history'],
    pending: PendingRound,
    final: FinalRoundState,
    exhaustionRate: number
): MatchLog => {
    const nameOf = (id?: string) =>
        id ? final.gameData.find(p => p.id === id)?.name : undefined;
    const architect = final.gameData.find(p => p.isArchitect);
    const oracle = final.gameData.find(p => p.isOracle);
    const discarded = pending.initialWordPair.civ !== pending.wordPair.civ
        ? pending.initialWordPair.civ
        : undefined;
    return {
        id: pending.id,
        timestamp: Date.now(),
        round: pending.roundNumber,
        category: categoryDisplayName(pending.categoryId),
        categoryId: pending.categoryId,
        word: pending.wordPair.civ,
        impostors: final.gameData.filter(p => p.isImp).map(p => p.name),
        civilians: final.gameData.filter(p => !p.isImp).map(p => p.name),
        isTroll: pending.isTrollEvent,
        trollScenario: pending.trollScenario,
        paranoiaLevel: pending.isTrollEvent ? 0 : pending.paranoiaLevel,
        breakProtocol: pending.isTrollEvent ? null : pending.breakProtocol,
        architect: architect?.name ?? null,
        architectDiscardedWord: discarded,
        oracle: oracle?.name ?? null,
        oracleHint: pending.oracleHint,
        leteoGrade: pending.leteoGrade,
        entropyLevel: pending.entropyLevel,
        telemetry: pending.telemetry,
        affectsINFINITUM: !pending.isTrollEvent,
        renunciaTriggered: !!final.renunciaData,
        renunciaDecision: final.renunciaData?.decision,
        renunciaWitness: nameOf(final.renunciaData?.witnessPlayerId),
        renunciaTransferredTo: nameOf(final.renunciaData?.transferredToId),
        renunciaTelemetry: pending.renunciaTelemetry,
        magistrado: final.magistradoData?.alcaldePlayerName,
        // Telemetría recortada al guardar: no 52 pesos × 100 logs.
        categorySelectionTelemetry: trimCategorySelectionTelemetry(
            pending.categorySelectionTelemetry, pending.categoryId
        ),
        exhaustionWarning: exhaustionRate > 0.95 ? 'critical'
            : exhaustionRate > 0.8 ? 'high'
            : exhaustionRate > 0.6 ? 'medium' : 'none',
        categoryExhaustionRate: exhaustionRate,
        sifonTriggered: !!final.sifonData,
        sifonDecision: final.sifonData?.decision,
        sifonSiphoner: final.sifonData?.decision === 'sifon'
            ? nameOf(final.gameData.find(p => p.isSiphoner)?.id)
            : undefined,
        sifonVictims: final.sifonData
            ? final.sifonData.siphonedImpostorsIds
                .map(id => nameOf(id))
                .filter((n): n is string => !!n)
            : undefined,
        prismaTriggered: !!final.prismaData,
        prismaDecision: final.prismaData?.decision,
        prismaExposureCount: final.gameData.filter(p => (p.leakedPrismaHints?.length ?? 0) > 0).length,
        prismaWitness: nameOf(final.prismaData?.witnessPlayerId),
        // Vanguardia solo cuenta si alguien la vivió de verdad: el
        // iniciador puede ser civil y entonces no hay Vanguardia.
        protocols: pending.protocols.filter(
            pr => pr !== 'vanguardia' || final.gameData.some(p => p.isVanguardia)
        ),
        wordDifficultyLevel: pending.wordDifficulty?.level,
        wordDifficultyTarget: pending.wordDifficulty?.target,
        wordDifficultySetting: pending.wordDifficulty?.setting,
        quarantinePlayerNames: final.gameData
            .filter(p => !p.isImp && (getVault(statsKeyForName(p.name), history.playerStats).metrics.quarantineRounds > 0))
            .map(p => p.name),
    };
};

export interface ConfirmRoundResult {
    history: GameState['history'];
    log: MatchLog | null;
    alreadyConfirmed: boolean;
}

/**
 * Único punto de confirmación de una ronda. Idempotente por pending.id.
 * No muta `history` ni `pending`.
 */
export const confirmRound = (
    history: GameState['history'],
    pending: PendingRound,
    final: FinalRoundState
): ConfirmRoundResult => {
    const confirmedIds = history.confirmedRoundIds || [];
    if (pending.confirmed || confirmedIds.includes(pending.id) ||
        history.roundCounter >= pending.roundNumber) {
        return { history, log: null, alreadyConfirmed: true };
    }

    const categoryExhaustion = markWordUsed(history, pending.categoryId, pending.wordPair.civ);
    const categoryUsageStats = updateCategoryUsage(
        history, pending.categoryId, pending.roundNumber, categoryExhaustion
    );
    const exhaustionEntry = categoryExhaustion?.[pending.categoryId];
    const exhaustionRate = exhaustionEntry && exhaustionEntry.totalWords > 0
        ? exhaustionEntry.usedWords.length / exhaustionEntry.totalWords
        : 0;
    const log = buildMatchLog(history, pending, final, exhaustionRate);

    // Uso global claveado categoría|civ (migración suave desde la
    // clave antigua solo-civ: se parte del máximo de ambas).
    const usageKey = globalWordUsageKey(pending.categoryId, pending.wordPair.civ);
    const globalWordUsage = pruneGlobalWordUsage(
        {
            ...history.globalWordUsage,
            [usageKey]: globalWordUsageCount(
                history.globalWordUsage, pending.categoryId, pending.wordPair.civ
            ) + 1,
        },
        usageKey
    );

    const temporaryBlacklist: Record<string, number> = {};
    for (const [cat, rounds] of Object.entries(history.temporaryBlacklist || {})) {
        if (typeof rounds === 'number' && rounds > 1) temporaryBlacklist[cat] = rounds - 1;
    }

    const pastImpostorIds = pending.isTrollEvent
        ? [...(history.pastImpostorIds || [])]
        : [
            ...final.gameData.filter(p => p.isImp).map(p => stableHistoryKey(p)),
            ...(history.pastImpostorIds || []),
        ].slice(0, HISTORY_CAPS.pastImpostorIds);

    const newHistory: GameState['history'] = {
        ...history,
        roundCounter: pending.roundNumber,
        lastWords: [pending.wordPair.civ, ...history.lastWords].slice(0, HISTORY_CAPS.lastWords),
        lastCategories: [pending.categoryId, ...history.lastCategories]
            .slice(0, HISTORY_CAPS.lastCategories),
        globalWordUsage,
        categoryExhaustion,
        categoryUsageStats,
        playerStats: applyFinalPlayerStats(history, pending, final),
        lastTrollRound: pending.isTrollEvent ? pending.roundNumber : history.lastTrollRound,
        // Contador de Pandora al confirmar (antes solo al descifrar).
        consecutiveNormalRounds: pending.isTrollEvent
            ? 0
            : (history.consecutiveNormalRounds || 0) + 1,
        lastArchitectRound: pending.architectId ? pending.roundNumber : history.lastArchitectRound,
        // Las palabras que el Arquitecto vio y no eligió quedan fuera
        // de la siguiente ronda (solo esa: este campo se sustituye al
        // confirmar la próxima). Sin Arquitecto, la exclusión caduca.
        architectCooldownWords: pending.architectId
            ? [...new Set((pending.architectOfferedWords || [])
                .filter(w => w !== pending.wordPair.civ))]
                .slice(0, HISTORY_CAPS.architectCooldownWords)
            : [],
        // Vocalis asume que la mesa siguió la sugerencia (Jose,
        // 2026-12-19): el iniciador designado de cada ronda
        // confirmada cuenta como quien empezó a hablar, Troll
        // incluido. Una ronda abandonada sin confirmar no cuenta:
        // la sugerencia ni siquiera se llegó a mostrar.
        lastStartingPlayers: [statsKeyForName(pending.designatedStarterName), ...history.lastStartingPlayers]
            .slice(0, HISTORY_CAPS.lastStartingPlayers),
        lastBartenders: pending.partyRoleIds?.bartender?.length
            ? [...pending.partyRoleIds.bartender, ...history.lastBartenders].slice(0, HISTORY_CAPS.lastBartenders)
            : history.lastBartenders,
        // Anti-repetición de los roles Fiesta: solo al confirmar,
        // como el resto del historial. Migración: sin campo previo,
        // el Camarero parte de lastBartenders.
        partyRoleHistory: (() => {
            const prev = history.partyRoleHistory ?? { bartender: history.lastBartenders };
            if (!pending.partyRoleIds) return prev;
            const next = { ...prev };
            for (const role of ['bartender', 'vip', 'alguacil', 'bufon', 'cronista', 'anfitrion'] as const) {
                const ids = pending.partyRoleIds[role];
                if (ids && ids.length > 0) {
                    next[role] = [...ids, ...(prev[role] ?? [])]
                        .slice(0, HISTORY_CAPS.partyRoleHistory);
                } else if ((prev[role] ?? []).length > 0) {
                    // Ronda Fiesta sin este rol (mesa pequeña): la
                    // recencia caduca igual, o el último titular
                    // quedaba penalizado para siempre.
                    next[role] = [PARTY_NO_HOLDER, ...(prev[role] ?? [])]
                        .slice(0, HISTORY_CAPS.partyRoleHistory);
                }
            }
            return next;
        })(),
        pastImpostorIds,
        paranoiaLevel: pending.isTrollEvent || pending.breakProtocol ? 0 : pending.paranoiaLevel,
        coolingDownRounds: pending.coolingDownRounds,
        lastBreakProtocol: pending.breakProtocol,
        matchLogs: [log, ...(history.matchLogs || [])].slice(0, HISTORY_CAPS.matchLogs),
        // Resumen de la noche: solo rondas confirmadas, acotado; el
        // total de la noche se guarda aparte del cap de registros.
        nightRounds: appendNightRecord(history.nightRounds, nightRecordFromLog(log)),
        nightRoundsTotal: nightTotalAfterAppend(
            history.nightRounds, nightRecordFromLog(log), history.nightRoundsTotal
        ),
        lastLeteoRound: pending.breakProtocol === 'leteo' ? pending.roundNumber : history.lastLeteoRound,
        rotationIndex: pending.rotationMode && pending.rotationIndexAfter !== undefined
            ? pending.rotationIndexAfter
            : history.rotationIndex,
        temporaryBlacklist,
        // Explorador + Arquitecto: el deck marca la categoría
        // JUGADA, no la provisional que seleccionó el explorador.
        // Si la elegida ya estaba en el deck, la provisional sale y
        // podrá salir más adelante en el ciclo.
        explorerDeck: pending.explorerMode && pending.explorerDeckAfter !== undefined
            ? [...new Set(pending.explorerDeckAfter
                .filter(cat => cat !== pending.initialCategoryId ||
                    cat === pending.categoryId)
                .concat(pending.categoryId))]
            : history.explorerDeck,
        usedTrollHints: (pending.usedTrollHintsAfter ?? history.usedTrollHints ?? [])
            .slice(-HISTORY_CAPS.usedTrollHints),
        confirmedRoundIds: [...confirmedIds, pending.id].slice(-HISTORY_CAPS.confirmedRoundIds),
        lastSetupDuration: pending.setupDurationSeconds ?? history.lastSetupDuration,
        roundStartTime: pending.roundStartTime,
    };

    return { history: newHistory, log, alreadyConfirmed: false };
};
