import {
    PlayerProgression, ProgressionUnlockEvent, GameState, GamePlayer, ProgressionEra,
    MatchLog, InfinityVault, MedalTier, ProgressionCounters
} from '../../types';
import { MEDALS, evaluateMedal } from './medals';
import { TROPHIES } from './trophies';
import { COLLECTIBLES, SETS } from './collectibles';
import { calculateRoundXP, UNLOCK_XP } from './xpCalculator';
import { calculateLevel, getRank, getMaxLevel, getXPForLevel } from './xpCurves';
import { getVault } from '../core/vault';
import { statsKeyForName } from '../identity';

// ============================================================
// COUNTER UPDATER — Maps game data → progression counters
// ============================================================

/** Día natural local del dispositivo (YYYY-MM-DD). */
export function localDayKey(now = Date.now()): string {
    const d = new Date(now);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export interface ProgressionContext {
    /** ID del arranque/sesión actual (sessionStorage en el hook). */
    sessionId: string;
    dayKey: string;
    now: number;
}

export function updateCounters(
    counters: ProgressionCounters,
    player: GamePlayer,
    matchLog: MatchLog,
    gameState: GameState,
    allPlayers: GamePlayer[],
    context?: ProgressionContext
): ProgressionCounters {
    const c = { ...counters };
    const now = context?.now ?? Date.now();
    const hour = new Date(now).getHours();
    const sessionId = context?.sessionId ?? '';
    const dayKey = context?.dayKey ?? localDayKey(now);

    // Sesión = arranque de la app: al cambiar, sessionsPlayed sube de
    // verdad y los contadores de sesión se resetean (Fase 2).
    if (sessionId && c.lastSessionId !== sessionId) {
        c.sessionsPlayed += 1;
        c.lastSessionId = sessionId;
        c.consecutiveRoundsInSession = 1;
        c.distinctCategoriesInSession = [];
        c.diversityInSessionMax = Math.max(c.diversityInSessionMax, 0);
    } else {
        c.consecutiveRoundsInSession += 1;
        if (!c.sessionsPlayed) c.sessionsPlayed = 1;
    }
    // Día natural local: reseteo real al cambiar de día.
    if (c.lastDayKey !== dayKey) {
        c.lastDayKey = dayKey;
        c.roundsInDay = 1;
    } else {
        c.roundsInDay += 1;
    }
    c.maxRoundsInDay = Math.max(c.maxRoundsInDay || 0, c.roundsInDay);

    // Time of day
    if (hour >= 0 && hour < 6) c.nightRoundCount += 1;
    if (hour >= 5 && hour < 8) c.morningRoundCount += 1;

    // Theme tracking
    const theme = gameState.theme;
    c.themeRoundCounts = { ...c.themeRoundCounts };
    c.themeRoundCounts[theme] = (c.themeRoundCounts[theme] || 0) + 1;

    // Player list position
    const playerIndex = gameState.players.findIndex(p => p.id === player.id);
    if (playerIndex === 0) c.timesFirstInList += 1;
    const revealIndex = allPlayers.findIndex(p => p.id === player.id);
    if (revealIndex === allPlayers.length - 1) c.timesLastReveal += 1;
    c.maxPlayersInRound = Math.max(c.maxPlayersInRound, allPlayers.length);

    // Starter
    if (gameState.startingPlayer === player.name) {
        c.timesStarter += 1;
    } else {
        c.timesNotStarter += 1;
    }

    // View time
    const vt = player.viewTime || 0;
    c.totalViewTimeSeconds += vt;
    c.viewTimesLast10 = [vt, ...(c.viewTimesLast10 || [])].slice(0, 10);
    if (vt > 0 && vt < 1) c.fastRevealCount += 1;
    if (vt > 5) c.slowRevealCount += 1;

    // Group hash
    const groupHash = gameState.players.map(p => p.profileId || statsKeyForName(p.name)).sort().join('|');
    if (groupHash === c.lastGroupHash) {
        c.sameGroupStreakCount += 1;
    } else {
        c.sameGroupStreakCount = 1;
        c.lastGroupHash = groupHash;
    }
    c.sameGroupExact15Count = Math.max(c.sameGroupExact15Count, c.sameGroupStreakCount);

    // Category
    // Fase 3: contadores por ID de categoría (canónica o propia),
    // no por nombre visible: las medallas por categoría cuentan en sesión.
    const cat = matchLog.categoryId || matchLog.category;
    c.categoryRoundCounts = { ...c.categoryRoundCounts };
    c.categoryRoundCounts[cat] = (c.categoryRoundCounts[cat] || 0) + 1;
    c.favoriteCategoryMaxCount = Math.max(c.favoriteCategoryMaxCount, c.categoryRoundCounts[cat]);
    if (!c.distinctCategoriesPlayed.includes(cat)) {
        c.distinctCategoriesPlayed = [...c.distinctCategoriesPlayed, cat];
    }
    if (!c.distinctCategoriesInSession.includes(cat)) {
        c.distinctCategoriesInSession = [...c.distinctCategoriesInSession, cat];
    }
    c.diversityInSessionMax = Math.max(c.diversityInSessionMax, c.distinctCategoriesInSession.length);

    // Impostor tracking
    if (player.isImp) {
        c.impStreakCurrent += 1;
        c.impStreakMax = Math.max(c.impStreakMax, c.impStreakCurrent);

        if (vt > 0 && vt < 0.8) c.impFastRevealCount += 1;
        if (vt > 6) c.impSlowRevealCount += 1;

        if (matchLog.paranoiaLevel > 7) c.impWithParanoiaGt7Count += 1;

        // Co-impostor pairs
        const coImps = allPlayers.filter(p => p.isImp && p.id !== player.id);
        c.coImpostorPairs = { ...c.coImpostorPairs };
        for (const co of coImps) {
            const coKey = co.profileId || statsKeyForName(co.name);
            c.coImpostorPairs[coKey] = (c.coImpostorPairs[coKey] || 0) + 1;
        }

        // Solo impostor
        const totalImps = allPlayers.filter(p => p.isImp).length;
        if (totalImps === 1) {
            c.soloImpostorWithNPlayers = [...(c.soloImpostorWithNPlayers || []), allPlayers.length];
        }
        if (totalImps >= 3) c.tripleImpostorCount += 1;

        // Konami + Impostor
        if (gameState.debugState.easterEggUnlocked) c.impAsKonamiCount += 1;
    } else {
        c.impStreakCurrent = 0;
        if (vt > 0 && vt < 0.8) c.civilFastRevealCount += 1;
    }

    // Troll events
    if (matchLog.isTroll) {
        c.trollEventCount += 1;
        if (matchLog.trollScenario === 'espejo_total') c.trollEspejoCount += 1;
        if (matchLog.trollScenario === 'civil_solitario') c.trollCivilSolitarioCount += 1;
        if (matchLog.trollScenario === 'falsa_alarma') c.trollFalseAlarmCount += 1;
        if (!player.isImp) c.civilInTrollCount += 1;
    }

    // Special roles
    if (player.isOracle) c.oracleCount += 1;
    if (player.oracleChosen) c.oracleConfirmedCount += 1;
    if (player.isVanguardia) c.vanguardiaCount += 1;
    if (player.isArchitect) c.architectCount += 1;
    if (player.isAlcalde) c.alcaldeCount += 1;
    if (player.isWitness) c.renunciaWitnessCount += 1;
    if (player.wasTransferred) c.renunciaTransferReceivedCount += 1;
    if (player.isSiphoner) c.sifonInitiatorCount += 1;
    if (player.isSiphoned) c.sifonVictimCount += 1;
    // Decisiones de protocolo de ESTA ronda (estado final confirmado).
    const renuncia = gameState.renunciaData;
    if (renuncia && renuncia.candidatePlayerId === player.id && renuncia.decision !== 'pending') {
        c.renunciaActorCount += 1;
        if (renuncia.decision === 'accept') c.renunciaAcceptCount += 1;
        if (renuncia.decision === 'reject') c.renunciaRejectCount += 1;
    }
    const sifon = gameState.sifonData;
    if (sifon) {
        if ((sifon.integrityPlayerIds || []).includes(player.id)) c.sifonIntegrityCount += 1;
        if (sifon.decision === 'silence' && sifon.activePlayerId === player.id) {
            c.sifonSilenceCount += 1;
            c.sifonSilenceVictimCount += 1;
        }
    }
    const prisma = gameState.prismaData;
    if (prisma && prisma.activePlayerId === player.id) {
        c.prismaChoiceCount += 1;
        if (prisma.decision === 'overload') c.prismaOverloadCount += 1;
        if (prisma.decision === 'eclipse') c.prismaEclipseCount += 1;
    }

    // Protocolos de la ronda ACTUAL (snapshot al generar/confirmar),
    // no el máximo histórico ni los ajustes que haya ahora en setup.
    const protocols = matchLog.protocols && matchLog.protocols.length > 0
        ? [...matchLog.protocols]
        : [
            ...(gameState.settings.hintMode ? ['hints'] : []),
            ...(matchLog.isTroll ? ['troll'] : []),
            ...(gameState.settings.partyMode ? ['party'] : []),
            ...(gameState.settings.memoryModeConfig?.enabled ? ['memory'] : []),
            ...(player.isOracle ? ['oracle'] : []),
            ...(player.isArchitect ? ['architect'] : []),
            ...(player.isAlcalde ? ['magistrado'] : []),
            ...(gameState.renunciaData ? ['renuncia'] : []),
            ...(gameState.sifonData ? ['sifon'] : []),
            ...(gameState.prismaData ? ['prisma'] : []),
            ...(gameState.settings.nexusMode ? ['nexus'] : []),
            ...(player.isVanguardia ? ['vanguardia'] : []),
        ];
    const protocolCount = protocols.length;
    c.simultaneousProtocolsMax = Math.max(c.simultaneousProtocolsMax, protocolCount);
    for (const p of protocols) {
        if (!c.protocolsSeenDistinct.includes(p)) {
            c.protocolsSeenDistinct = [...c.protocolsSeenDistinct, p];
        }
    }

    // Special modes
    if (gameState.settings.memoryModeConfig?.enabled) c.memoryModeCount += 1;
    if (gameState.settings.memoryModeConfig?.enabled && ['hard', 'extreme'].includes(gameState.settings.memoryModeConfig.difficulty)) c.memoryHardCount += 1;
    if (gameState.settings.nexusMode) c.nexusActiveCount += 1;
    if (gameState.settings.partyMode) c.partyModeCount += 1;
    if (gameState.settings.explorerMode) c.explorerModeCount += 1;

    // Party intensity
    if (gameState.partyState.intensity === 'after_hours') c.partyAfterHoursCount += 1;
    if (gameState.partyState.intensity === 'resaca') c.partyResacaCount += 1;
    if (gameState.partyState.isHydrationLocked) c.hydrationLockedCount += 1;

    // Debug & entropy
    if (!gameState.debugState.isEnabled) c.roundsWithDebugOff += 1;
    if (gameState.debugState.isEnabled) c.debugModeCount += 1;
    if (matchLog.leteoGrade === 3) c.leteoGrade3Count += 1;
    if ((matchLog.entropyLevel || 0) >= 8) c.highEntropyCount += 1;
    if (matchLog.paranoiaLevel >= 9) c.highParanoiaCount += 1;
    if (matchLog.exhaustionWarning === 'critical') c.exhaustionCriticalCount += 1;

    // Konami
    if (gameState.debugState.easterEggUnlocked) c.konamiActivated = true;

    // Tiempos de revelado relativos al grupo (antes: contadores muertos).
    const viewTimes = allPlayers.map(p => p.viewTime || 0).filter(t => t > 0);
    if (vt > 0 && viewTimes.length > 1) {
        const avg = viewTimes.reduce((a, b) => a + b, 0) / viewTimes.length;
        if (vt < avg * 0.5) {
            c.fastSuspicionCount += 1;
            c.normalSuspicionStreakCount = 0;
        } else if (vt > avg * 1.5) {
            c.slowSuspicionCount += 1;
            c.normalSuspicionStreakCount = 0;
        } else {
            c.normalSuspicionStreakCount += 1;
        }
    }
    if ((gameState.history.lastWords || []).slice(1).includes(matchLog.word)) {
        c.repeatedWordCount += 1;
    }
    const selectedCount = gameState.settings.selectedCategories.length;
    if ((gameState.settings.rotationMode || gameState.settings.explorerMode) &&
        selectedCount > 0 &&
        c.distinctCategoriesInSession.length === selectedCount) {
        c.rotationCompleteCount += 1;
    }

    // Quarantine
    const vault = getVault(statsKeyForName(player.name), gameState.history.playerStats);
    c.civilStreakMax = Math.max(c.civilStreakMax || 0, vault.metrics.civilStreak);
    if (vault.metrics.quarantineRounds > 0 && !player.isImp) {
        c.quarantineCount += 1;
        c.roundsWithoutQuarantine = 0;
    } else {
        c.roundsWithoutQuarantine += 1;
    }

    return c;
}

// ============================================================
// MAIN EVALUATION ENGINE
// ============================================================
export function evaluateProgression(
    _playerName: string,
    currentProg: PlayerProgression,
    vault: InfinityVault,
    matchLog: MatchLog,
    player: GamePlayer,
    gameState: GameState,
    allPlayers: GamePlayer[],
    context?: ProgressionContext
): { updatedProgression: PlayerProgression; unlocks: ProgressionUnlockEvent[] } {
    const unlocks: ProgressionUnlockEvent[] = [];

    // Idempotencia XP (Fase 2): recargar en resultados no duplica.
    if ((currentProg.appliedRoundIds || []).includes(matchLog.id)) {
        return { updatedProgression: currentProg, unlocks };
    }

    // 1. Update counters
    const updatedCounters = updateCounters(
        currentProg.counters, player, matchLog, gameState, allPlayers, context
    );

    // 2. Calculate round XP
    const isNewCategory = !currentProg.counters.distinctCategoriesPlayed.includes(matchLog.categoryId || matchLog.category);
    const { total: roundXP, breakdown } = calculateRoundXP({
        participated: true,
        wasImpostor: player.isImp,
        isNewCategory,
        activeProtocolCount: (matchLog.protocols || []).length,
        civilStreak: vault.metrics.civilStreak,
        impStreak: updatedCounters.impStreakCurrent,
        wasAlcalde: !!player.isAlcalde,
        renunciaActivated: !!matchLog.renunciaTriggered,
        wasTrollEvent: matchLog.isTroll,
    }, currentProg.era);

    let totalXPGained = roundXP;

    // 3. Medal pass
    const newMedals = { ...currentProg.medals };
    for (const medal of MEDALS) {
        const { tier: newTier } = evaluateMedal(medal, updatedCounters, vault);
        const oldTier = newMedals[medal.id] || 'locked';
        const tierOrder: MedalTier[] = ['locked', 'bronze', 'silver', 'gold'];
        if (tierOrder.indexOf(newTier) > tierOrder.indexOf(oldTier)) {
            newMedals[medal.id] = newTier;
            const xp = newTier === 'gold' ? UNLOCK_XP.medal_gold : newTier === 'silver' ? UNLOCK_XP.medal_silver : UNLOCK_XP.medal_bronze;
            totalXPGained += xp;
            unlocks.push({
                type: 'medal_upgrade', id: medal.id, name: medal.name,
                description: `${medal.name} → ${newTier.toUpperCase()}`,
                xpGained: xp, tier: newTier, icon: '🏅'
            });
        }
    }

    // 4. Trophy pass
    const newTrophies = [...currentProg.trophies];
    for (const trophy of TROPHIES) {
        if (newTrophies.includes(trophy.id)) continue;
        const tmpProg = { ...currentProg, medals: newMedals, trophies: newTrophies, collectibles: currentProg.collectibles };
        if (trophy.evaluate(updatedCounters, vault, tmpProg)) {
            newTrophies.push(trophy.id);
            totalXPGained += trophy.xpReward;
            unlocks.push({
                type: 'trophy', id: trophy.id, name: trophy.name,
                description: trophy.name, xpGained: trophy.xpReward, icon: '🏆'
            });
        }
    }

    // 5. Collectible pass
    const newCollectibles = [...currentProg.collectibles];
    for (const col of COLLECTIBLES) {
        if (newCollectibles.includes(col.id)) continue;
        // Coleccionables antes muertos: se evalúan con datos del perfil.
        let earned = col.evaluate(updatedCounters, vault);
        if (!earned && col.id === 'col_64') {
            const first = new Date(currentProg.firstSeenAt);
            const today = new Date(context?.now ?? Date.now());
            earned = today.getTime() - first.getTime() >= 300 * 24 * 3600 * 1000 &&
                today.getMonth() === first.getMonth() &&
                today.getDate() === first.getDate();
        }
        if (!earned && col.id.startsWith('col_7')) {
            const medalTiers = Object.values(newMedals);
            const bronzeOrMore = medalTiers.filter(m => m !== 'locked').length;
            const silverOrMore = medalTiers.filter(m => m === 'silver' || m === 'gold').length;
            const gold = medalTiers.filter(m => m === 'gold').length;
            if (col.id === 'col_71') earned = bronzeOrMore >= 25;
            if (col.id === 'col_72') earned = silverOrMore >= 15;
            if (col.id === 'col_73') earned = gold >= 10;
            if (col.id === 'col_74') earned = newCollectibles.length >= 60;
            if (col.id === 'col_75') earned = newCollectibles.length >= 74 && newTrophies.length >= 50;
        }
        if (earned) {
            newCollectibles.push(col.id);
            totalXPGained += UNLOCK_XP.collectible;
            unlocks.push({
                type: 'collectible', id: col.id, name: col.name,
                description: col.name, xpGained: UNLOCK_XP.collectible, icon: col.icon
            });
        }
    }

    // Check set completions
    const newCompletedSets = [...updatedCounters.completedCollectionIds];
    for (const set of SETS) {
        if (newCompletedSets.includes(set.id)) continue;
        if (set.collectibleIds.every(cid => newCollectibles.includes(cid))) {
            newCompletedSets.push(set.id);
            totalXPGained += set.bonusXP;
            unlocks.push({
                type: 'set_complete', id: set.id, name: set.name,
                description: `Set "${set.name}" completado`, xpGained: set.bonusXP, icon: '📦'
            });
        }
    }
    updatedCounters.completedCollectionIds = newCompletedSets;

    // 6. Apply XP and level up
    let newXP = currentProg.xp + totalXPGained;
    let newTotalXP = currentProg.totalXpAllTime + totalXPGained;
    let newLevel = currentProg.level;
    let newEra: ProgressionEra = currentProg.era;
    let newPrestige = currentProg.prestigeCount;
    let newLegacy = currentProg.legacyPoints || 0;

    if (newEra !== 'supremo') {
        // Prestigio conservando el XP sobrante (Fase 2): antes se
        // reseteaba a 0 perdiendo todo lo ganado por encima del umbral.
        let guard = 0;
        while (newEra !== 'supremo' && guard < 4) {
            guard += 1;
            const maxLvl = getMaxLevel(newEra);
            const calculatedLevel = calculateLevel(newXP, newEra);
            if (calculatedLevel > newLevel) {
                newLevel = calculatedLevel;
                unlocks.push({
                    type: 'level_up', id: `level_${newLevel}`, name: `Nivel ${newLevel}`,
                    description: `Has alcanzado el nivel ${newLevel}`, xpGained: 0, icon: '⬆️'
                });
            }
            if (newLevel < maxLvl || maxLvl === Infinity) break;
            // XP necesario para alcanzar el nivel máximo de la era.
            let threshold = 0;
            for (let lvl = 1; lvl < maxLvl; lvl++) threshold += getXPForLevel(lvl, newEra);
            const surplus = Math.max(0, newXP - threshold);
            const nextEra: ProgressionEra = newEra === 'base' ? 'prestidigitacion'
                : newEra === 'prestidigitacion' ? 'prestidigitacion_elite'
                : 'supremo';
            newXP = surplus;
            newLevel = nextEra === 'supremo' ? 0 : 1;
            newEra = nextEra;
            newPrestige += 1;
            unlocks.push({
                type: 'prestige', id: `prestige_${newPrestige}`, name: `Prestidigitación ${newPrestige === 1 ? '' : newPrestige === 2 ? 'Élite' : 'Suprema'}`,
                description: newEra === 'supremo'
                    ? 'Ya no hay más engaños que descubrir. Eres la máscara. Eres el sistema.'
                    : 'Has recorrido la era entera, ronda a ronda. El verdadero engaño comienza ahora.',
                xpGained: 0, icon: '✦'
            });
            if (newEra !== 'supremo') {
                newLevel = calculateLevel(newXP, newEra);
            }
        }
    } else {
        newLegacy = Math.floor(newTotalXP / 10000);
    }

    const newRank = getRank(newLevel, newEra);
    if (newRank.title !== currentProg.rank.title) {
        unlocks.push({
            type: 'rank_up', id: `rank_${newLevel}_${newEra}`, name: newRank.title,
            description: newRank.subtitle, xpGained: 0, icon: newRank.icon, color: newRank.color
        });
    }

    // Build XP log entries
    const newXPLog = [
        ...breakdown.map(b => ({ round: matchLog.round, amount: b.amount, reason: b.reason, timestamp: Date.now() })),
        ...currentProg.xpLog
    ].slice(0, 50);

    const updatedProgression: PlayerProgression = {
        ...currentProg,
        xp: newXP,
        totalXpAllTime: newTotalXP,
        level: newLevel,
        era: newEra,
        prestigeCount: newPrestige,
        rank: newRank,
        medals: newMedals,
        trophies: newTrophies,
        collectibles: newCollectibles,
        legacyPoints: newLegacy,
        lastSeenAt: Date.now(),
        xpLog: newXPLog,
        counters: updatedCounters,
        appliedRoundIds: [...(currentProg.appliedRoundIds || []), matchLog.id].slice(-200),
    };

    return { updatedProgression, unlocks };
}
