import { calculatePartyIntensity } from '../partyLogic';
import {
    PlayerProgression, ProgressionUnlockEvent, GameState, GamePlayer, ProgressionEra,
    MatchLog, InfinityVault, MedalTier, ProgressionCounters
} from '../../types';
import { MEDALS, evaluateMedal } from './medals';
import { TROPHIES } from './trophies';
import { COLLECTIBLES, SETS } from './collectibles';
import { calculateRoundXP, UNLOCK_XP } from './xpCalculator';
import { calculateLevel, getRank, getMaxLevel, getXPToCompleteEra } from './xpCurves';
import { getVault } from '../core/vault';
import { statsKeyForName } from '../identity';

// ============================================================
// COUNTER UPDATER — Maps game data → progression counters
// ============================================================

// localDayKey vive en utils/dayKey (fuera del motor) para no
// arrastrar este chunk al arranque; se re-exporta por compatibilidad.
import { localDayKey } from '../dayKey';
export { localDayKey };

export interface ProgressionContext {
    /** ID del arranque/sesión actual (sessionStorage en el hook). */
    sessionId: string;
    dayKey: string;
    now: number;
    /**
     * Tema visual realmente aplicado. gameState.theme no siempre está
     * sincronizado con el tema de la interfaz; el hook pasa el tema
     * persistido y el motor lo prefiere. Sin contexto se usa
     * gameState.theme (si otro lote lo sincroniza, también vale).
     */
    theme?: string;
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

    // Theme tracking (tema real aplicado, ver ProgressionContext.theme)
    const theme = context?.theme || gameState.theme;
    if (theme) {
        c.themeRoundCounts = { ...c.themeRoundCounts };
        c.themeRoundCounts[theme] = (c.themeRoundCounts[theme] || 0) + 1;
    }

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

    // View time: el origen (cartas) mide en MILISEGUNDOS; aquí se
    // convierte a segundos una sola vez y todos los umbrales de
    // progresión están en segundos. Tope de 120 s por carta para que
    // un móvil olvidado abierto no infle el contador. El 0 (carta no
    // mirada / restaurada) no entra en la ventana de últimas 10.
    const vt = Math.min(Math.max(player.viewTime || 0, 0) / 1000, 120);
    // En Memoria el tiempo es el configurado, igual para todos (y
    // con pausas no es ni el real): no alimenta medallas de
    // rápido/lento, la ventana ni los «segundos reales» totales.
    const memoryRound = !!gameState.settings.memoryModeConfig?.enabled;
    if (!memoryRound) c.totalViewTimeSeconds += vt;
    if (!memoryRound && vt > 0) {
        c.viewTimesLast10 = [vt, ...(c.viewTimesLast10 || []).filter(t => t > 0)].slice(0, 10);
    }
    if (!memoryRound && vt > 0 && vt < 1) c.fastRevealCount += 1;
    if (!memoryRound && vt > 5) c.slowRevealCount += 1;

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
    const distinctBeforeRound = c.distinctCategoriesInSession;
    if (!c.distinctCategoriesInSession.includes(cat)) {
        c.distinctCategoriesInSession = [...c.distinctCategoriesInSession, cat];
    }
    c.diversityInSessionMax = Math.max(c.diversityInSessionMax, c.distinctCategoriesInSession.length);

    // Impostor tracking
    if (player.isImp) {
        c.impStreakCurrent += 1;
        c.impStreakMax = Math.max(c.impStreakMax, c.impStreakCurrent);

        if (!memoryRound && vt > 0 && vt < 0.8) c.impFastRevealCount += 1;
        if (!memoryRound && vt > 6) c.impSlowRevealCount += 1;

        if (matchLog.paranoiaLevel > 70) c.impWithParanoiaGt7Count += 1; // paranoia 0-100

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
        if (!memoryRound && vt > 0 && vt < 0.8) c.civilFastRevealCount += 1;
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
    // oracleConfirmed es del ORÁCULO que eligió pista. Ojo:
    // player.oracleChosen marca a los IMPOSTORES que recibieron la
    // pista, no al Oráculo; antes contaba para ellos.
    if (player.isOracle && (
        player.oracleHintChosen ||
        !!gameState.pendingRound?.oracleHint ||
        !!matchLog.oracleHint
    )) c.oracleConfirmedCount += 1;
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
            ...(gameState.settings.nexusMode && allPlayers.filter(p => p.isImp).length > 1 ? ['nexus'] : []),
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
    if (player.isImp && (player.nexusPartners?.length ?? 0) > 0 &&
        protocols.includes('nexus')) c.nexusActiveCount += 1;
    if (gameState.settings.partyMode) c.partyModeCount += 1;
    if (gameState.settings.explorerMode) c.explorerModeCount += 1;

    // Party: solo cuenta con partyMode activo (antes la intensidad
    // residual contaba también en rondas normales). La intensidad se
    // deriva de la SESIÓN (rondas seguidas en este arranque), no del
    // contador global de rondas: after_hours a partir de la 7ª ronda
    // fiesta de la sesión; resaca en franja 04-11 h. Así una sesión
    // nueva vuelve a aperitivo aunque el historial lleve 200 rondas.
    if (gameState.settings.partyMode) {
        // Intensidad real de la ronda: ajuste manual o automática por
        // rondas Fiesta de la sesión (no rondas totales ni hora sola).
        const partySessionRoundsForIntensity = Math.max(
            1, gameState.partyState.sessionPartyRounds ?? 1
        );
        const intensity = calculatePartyIntensity(
            partySessionRoundsForIntensity,
            new Date(),
            gameState.settings.partyIntensity ?? 'auto'
        );
        if (intensity === 'resaca') c.partyResacaCount += 1;
        else if (intensity === 'after_hours') c.partyAfterHoursCount += 1;
        // Pausa de hidratación alcanzable: cada 5 rondas fiesta de la
        // sesión (o si la interfaz activa el bloqueo). Antes dependía
        // de isHydrationLocked, que nada llegaba a poner a true, y
        // e13/col_50 eran imposibles.
        const partySessionRounds = gameState.partyState.sessionPartyRounds ?? 0;
        if (gameState.partyState.isHydrationLocked ||
            (partySessionRounds > 0 && partySessionRounds % 5 === 0)) {
            c.hydrationLockedCount += 1;
        }
    }

    // Debug & entropy. Una ronda generada con forzados Centinela
    // cuenta como debug aunque la consola se cerrara antes de
    // empezar: «sin trampa» no se gana cerrando el panel.
    const debugRound = gameState.debugState.isEnabled || !!gameState.debugState.roundWasForced;
    if (!debugRound) c.roundsWithDebugOff += 1;
    if (debugRound) c.debugModeCount += 1;
    if (matchLog.leteoGrade === 3) c.leteoGrade3Count += 1;
    // Entropía 0-1 y paranoia 0-100: umbrales en su escala real
    // (antes >=8 y >=9, que en paranoia era casi siempre y en
    // entropía nunca). Entropías legadas >1 se reescalan /10.
    const entropyRaw = matchLog.entropyLevel || 0;
    const entropy = entropyRaw > 1 ? entropyRaw / 10 : entropyRaw;
    if (entropy >= 0.8) c.highEntropyCount += 1;
    if (matchLog.paranoiaLevel > 64) c.highParanoiaCount += 1;
    if (matchLog.exhaustionWarning === 'critical') c.exhaustionCriticalCount += 1;

    // Konami
    if (gameState.debugState.easterEggUnlocked) c.konamiActivated = true;

    // Tiempos de revelado relativos al grupo (antes: contadores muertos).
    const viewTimes = allPlayers
        .map(p => Math.min(Math.max(p.viewTime || 0, 0) / 1000, 120))
        .filter(t => t > 0);
    if (!memoryRound && vt > 0 && viewTimes.length > 1) {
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
    // Rotación perfecta: solo en la transición a conjunto completo
    // de la selección actual. Comparar longitudes contaba cada
    // ronda tras completar y daba falsos positivos al cambiar la
    // selección a otro conjunto del mismo tamaño ya visto.
    const selectedCats = gameState.settings.selectedCategories;
    if ((gameState.settings.rotationMode || gameState.settings.explorerMode) &&
        selectedCats.length > 0 &&
        selectedCats.every(catId => c.distinctCategoriesInSession.includes(catId)) &&
        !selectedCats.every(catId => distinctBeforeRound.includes(catId))) {
        c.rotationCompleteCount += 1;
    }

    // Quarantine
    const vault = getVault(statsKeyForName(player.name), gameState.history.playerStats);
    c.civilStreakMax = Math.max(c.civilStreakMax || 0, vault.metrics.civilStreak);
    if ((matchLog.quarantinePlayerNames || []).includes(player.name)) {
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

    // 3. Medal pass. Si se saltan tiers (locked→gold de golpe), la XP
    // de los tiers intermedios se acumula: antes solo se pagaba el
    // tier final y saltar salía más barato que subir paso a paso.
    const newMedals = { ...currentProg.medals };
    const tierOrder: MedalTier[] = ['locked', 'bronze', 'silver', 'gold'];
    const tierXP: Record<string, number> = {
        bronze: UNLOCK_XP.medal_bronze,
        silver: UNLOCK_XP.medal_silver,
        gold: UNLOCK_XP.medal_gold,
    };
    for (const medal of MEDALS) {
        const { tier: newTier } = evaluateMedal(medal, updatedCounters, vault);
        const oldTier = newMedals[medal.id] || 'locked';
        const oldIdx = tierOrder.indexOf(oldTier);
        const newIdx = tierOrder.indexOf(newTier);
        if (newIdx > oldIdx) {
            newMedals[medal.id] = newTier;
            let xp = 0;
            for (let i = oldIdx + 1; i <= newIdx; i++) xp += tierXP[tierOrder[i]] || 0;
            totalXPGained += xp;
            unlocks.push({
                type: 'medal_upgrade', id: medal.id, name: medal.name,
                description: `${medal.name} → ${newTier.toUpperCase()}`,
                xpGained: xp, tier: newTier, icon: '🏅'
            });
        }
    }

    // Resolución XP→nivel/era pura (sin unlocks), reutilizable para
    // evaluar trofeos con los valores NUEvos de esta ronda y para el
    // resultado final. Prestigio conservando el sobrante.
    const resolveEra = (xpIn: number, eraIn: ProgressionEra) => {
        let xp = xpIn;
        let era = eraIn;
        let prestiges = 0;
        let guard = 0;
        while (era !== 'supremo' && guard < 4) {
            guard += 1;
            const level = calculateLevel(xp, era);
            if (level < getMaxLevel(era)) return { xp, level, era, prestiges };
            const surplus = Math.max(0, xp - getXPToCompleteEra(era));
            era = era === 'base' ? 'prestidigitacion'
                : era === 'prestidigitacion' ? 'prestidigitacion_elite'
                : 'supremo';
            xp = surplus;
            prestiges += 1;
        }
        return { xp, level: era === 'supremo' ? 0 : calculateLevel(xp, era), era, prestiges };
    };

    // 4. Collectibles y sets (antes que trofeos: varios trofeos cuentan
    // coleccionables/medallas/sets y deben ver los de esta ronda, sin
    // el retraso de una ronda que había antes).
    const newCollectibles = [...currentProg.collectibles];
    const newTrophies = [...currentProg.trophies];
    const passCollectibles = (finalPass: boolean) => {
        for (const col of COLLECTIBLES) {
            if (newCollectibles.includes(col.id)) continue;
            const isFinal = ['col_71', 'col_72', 'col_73', 'col_74', 'col_75'].includes(col.id);
            if (isFinal !== finalPass) continue;
            let earned = col.evaluate(updatedCounters, vault);
            if (!earned && col.id === 'col_64') {
                const first = new Date(currentProg.firstSeenAt);
                const today = new Date(context?.now ?? Date.now());
                earned = today.getTime() - first.getTime() >= 300 * 24 * 3600 * 1000 &&
                    today.getMonth() === first.getMonth() &&
                    today.getDate() === first.getDate();
            }
            if (!earned && isFinal) {
                const medalTiers = Object.values(newMedals);
                const bronzeOrMore = medalTiers.filter(m => m !== 'locked').length;
                const silverOrMore = medalTiers.filter(m => m === 'silver' || m === 'gold').length;
                const gold = medalTiers.filter(m => m === 'gold').length;
                if (col.id === 'col_71') earned = bronzeOrMore >= 25;
                if (col.id === 'col_72') earned = silverOrMore >= 15;
                if (col.id === 'col_73') earned = gold >= 10;
                if (col.id === 'col_74') earned = newCollectibles.length >= 60;
                // Antes: 74 coleccionables (todos los demás, incluido el
                // de aniversario) + 50 trofeos. Ahora 65 + 50: sigue
                // siendo el archivo maestro, pero alcanzable.
                if (col.id === 'col_75') earned = newCollectibles.length >= 65 && newTrophies.length >= 50;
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
    };
    const passSets = () => {
        const completed = [...updatedCounters.completedCollectionIds];
        for (const set of SETS) {
            if (completed.includes(set.id)) continue;
            if (set.collectibleIds.every(cid => newCollectibles.includes(cid))) {
                completed.push(set.id);
                totalXPGained += set.bonusXP;
                unlocks.push({
                    type: 'set_complete', id: set.id, name: set.name,
                    description: `Conjunto «${set.name}» completado`, xpGained: set.bonusXP, icon: '📦'
                });
            }
        }
        updatedCounters.completedCollectionIds = completed;
    };
    passCollectibles(false);
    passSets();

    // 5. Trofeos con valores nuevos: medallas, coleccionables, sets,
    // XP total y nivel/era provisionales tras la XP ya ganada en esta
    // ronda. Si la ronda cruza un prestigio, los trofeos de rango ven
    // el pico alcanzado (nivel máximo de la era saliente).
    const passTrophies = () => {
        const provisional = resolveEra(currentProg.xp + totalXPGained, currentProg.era);
        const peakEra = provisional.prestiges > 0 ? currentProg.era : provisional.era;
        const peakLevel = provisional.prestiges > 0
            ? getMaxLevel(currentProg.era)
            : Math.max(provisional.level, currentProg.level);
        for (const trophy of TROPHIES) {
            if (newTrophies.includes(trophy.id)) continue;
            const tmpProg: PlayerProgression = {
                ...currentProg,
                medals: newMedals,
                trophies: newTrophies,
                collectibles: newCollectibles,
                level: peakLevel,
                era: peakEra,
                xp: currentProg.xp + totalXPGained,
                totalXpAllTime: currentProg.totalXpAllTime + totalXPGained,
                counters: updatedCounters,
            };
            if (trophy.evaluate(updatedCounters, vault, tmpProg)) {
                newTrophies.push(trophy.id);
                totalXPGained += trophy.xpReward;
                unlocks.push({
                    type: 'trophy', id: trophy.id, name: trophy.name,
                    description: trophy.name, xpGained: trophy.xpReward, icon: '🏆'
                });
            }
        }
    };
    passTrophies();

    // 6. Coleccionables finales (dependen de trofeos/medallas) + sets
    // + segunda pasada de trofeos que cuentan coleccionables.
    passCollectibles(true);
    passSets();
    passTrophies();

    // 7. Aplicar XP, nivel, era y prestigio finales.
    const resolved = resolveEra(currentProg.xp + totalXPGained, currentProg.era);
    const newXP = resolved.xp;
    const newTotalXP = currentProg.totalXpAllTime + totalXPGained;
    const newEra: ProgressionEra = resolved.era;
    const newPrestige = currentProg.prestigeCount + resolved.prestiges;
    // Sin bajar de nivel dentro de la misma era (datos legados).
    const newLevel = resolved.prestiges === 0 && newEra === currentProg.era
        ? Math.max(resolved.level, currentProg.level)
        : resolved.level;
    const newLegacy = newEra === 'supremo'
        ? Math.floor(newTotalXP / 10000)
        : (currentProg.legacyPoints || 0);

    if (resolved.prestiges > 0) {
        unlocks.push({
            type: 'prestige', id: `prestige_${newPrestige}`,
            name: `Prestidigitación ${newPrestige === 1 ? '' : newPrestige === 2 ? 'Élite' : 'Suprema'}`,
            description: newEra === 'supremo'
                ? 'Ya no hay más engaños que descubrir. Eres la máscara. Eres el sistema.'
                : 'Has recorrido la era entera, ronda a ronda. El verdadero engaño comienza ahora.',
            xpGained: 0, icon: '✦'
        });
    } else if (newLevel > currentProg.level) {
        unlocks.push({
            type: 'level_up', id: `level_${newLevel}`, name: `Nivel ${newLevel}`,
            description: `Has alcanzado el nivel ${newLevel}`, xpGained: 0, icon: '⬆️'
        });
    }

    const newRank = getRank(newLevel, newEra);
    if (newRank.title !== currentProg.rank.title) {
        unlocks.push({
            type: 'rank_up', id: `rank_${newLevel}_${newEra}`, name: newRank.title,
            description: newRank.subtitle, xpGained: 0, icon: newRank.icon, color: newRank.color
        });
    }

    // Build XP log entries
    // La actividad reciente también explica la XP de desbloqueos:
    // sin esto el total saltaba sin entrada que lo justificara.
    const newXPLog = [
        ...breakdown.map(b => ({ round: matchLog.round, amount: b.amount, reason: b.reason, timestamp: Date.now() })),
        ...unlocks.filter(u => u.xpGained > 0).map(u => ({
            round: matchLog.round, amount: u.xpGained,
            reason: `Desbloqueo: ${u.name}`, timestamp: Date.now(),
        })),
        ...currentProg.xpLog
    ].slice(0, 50);

    const updatedProgression: PlayerProgression = {
        ...currentProg,
        displayName: player.name,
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
