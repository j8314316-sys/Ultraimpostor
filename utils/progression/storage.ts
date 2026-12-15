import { PlayerProgression, ProgressionCounters } from '../../types';
import {
    loadVersioned,
    saveVersioned,
    sanitizeProgressions,
    MAX_XP_LOG,
    MAX_PROGRESSION_PROFILES,
} from '../persistence';
import { ownValue, setOwnProperty } from '../identity';

const STORAGE_KEY = 'impostor_progression_v1';

export function createDefaultCounters(): ProgressionCounters {
    return {
        consecutiveRoundsInSession: 0, sessionsPlayed: 0, timesFirstInList: 0, timesLastReveal: 0,
        sameGroupStreakCount: 0, lastGroupHash: '', fastRevealCount: 0, slowRevealCount: 0,
        timesNotStarter: 0, timesStarter: 0, protocolsSeenDistinct: [], explorerModeCount: 0,
        impStreakCurrent: 0, impStreakMax: 0, coImpostorPairs: {},
        renunciaActorCount: 0, renunciaAcceptCount: 0, renunciaRejectCount: 0,
        renunciaWitnessCount: 0, renunciaTransferReceivedCount: 0,
        sifonInitiatorCount: 0, sifonVictimCount: 0, sifonSilenceVictimCount: 0,
        impWithParanoiaGt7Count: 0, impFastRevealCount: 0, impSlowRevealCount: 0,
        oracleCount: 0, oracleConfirmedCount: 0, vanguardiaCount: 0, architectCount: 0,
        alcaldeCount: 0, memoryModeCount: 0, memoryHardCount: 0, nexusActiveCount: 0,
        civilInTrollCount: 0, civilFastRevealCount: 0,
        categoryRoundCounts: {}, distinctCategoriesPlayed: [], distinctCategoriesInSession: [],
        exhaustionCriticalCount: 0, repeatedWordCount: 0,
        trollEventCount: 0, trollEspejoCount: 0, trollCivilSolitarioCount: 0, trollFalseAlarmCount: 0,
        highEntropyCount: 0, highParanoiaCount: 0, quarantineCount: 0, roundsWithoutQuarantine: 0,
        partyModeCount: 0, partyAfterHoursCount: 0, partyResacaCount: 0, hydrationLockedCount: 0,
        debugModeCount: 0, leteoGrade3Count: 0, konamiActivated: false,
        nightRoundCount: 0, morningRoundCount: 0, themeRoundCounts: {},
        soloImpostorWithNPlayers: [], tripleImpostorCount: 0, simultaneousProtocolsMax: 0,
        prismaChoiceCount: 0, totalViewTimeSeconds: 0, viewTimesLast10: [],
        normalSuspicionStreakCount: 0, slowSuspicionCount: 0, fastSuspicionCount: 0,
        sameGroupExact15Count: 0, rotationCompleteCount: 0, roundsWithDebugOff: 0,
        impAsKonamiCount: 0, maxPlayersInRound: 0, roundsInDay: 0,
        completedCollectionIds: [], favoriteCategoryMaxCount: 0, diversityInSessionMax: 0,
        lastSessionId: '', lastDayKey: '', maxRoundsInDay: 0, civilStreakMax: 0,
        sifonIntegrityCount: 0, sifonSilenceCount: 0,
        prismaOverloadCount: 0, prismaEclipseCount: 0,
    };
}

export function createNewProgression(uid: string): PlayerProgression {
    return {
        uid,
        xp: 0,
        totalXpAllTime: 0,
        level: 1,
        era: 'base',
        prestigeCount: 0,
        rank: { title: '⬜ RECLUTA SIN NOMBRE', subtitle: 'Era Base · Nivel 1', era: 'Era Base', color: '#9ca3af', icon: '⬜' },
        medals: {},
        trophies: [],
        collectibles: [],
        firstSeenAt: Date.now(),
        lastSeenAt: Date.now(),
        xpLog: [],
        counters: createDefaultCounters(),
    };
}

export function loadAllProgressions(): Record<string, PlayerProgression> {
    // Persistencia versionada (Fase 2): JSON corrupto se respalda y no
    // sobrescribe la progresión; el formato legado se migra al guardar.
    const { data } = loadVersioned<unknown>(STORAGE_KEY, undefined, 'object');
    if (data === null) return {};
    return sanitizeProgressions(data, createNewProgression);
}

export function saveAllProgressions(data: Record<string, PlayerProgression>): boolean {
    const trimmed: Record<string, PlayerProgression> = {};
    // Tope de perfiles con poda por lastSeenAt (los más recientes).
    const entries = Object.entries(data)
        .sort((a, b) => (b[1].lastSeenAt || 0) - (a[1].lastSeenAt || 0))
        .slice(0, MAX_PROGRESSION_PROFILES);
    for (const [uid, prog] of entries) {
        setOwnProperty(trimmed, uid, {
            ...prog,
            xpLog: (prog.xpLog || []).slice(0, MAX_XP_LOG),
            appliedRoundIds: (prog.appliedRoundIds || []).slice(-200),
        });
    }
    const result = saveVersioned(STORAGE_KEY, trimmed, {
        prune: (value, level) => {
            const pruned: Record<string, PlayerProgression> = {};
            for (const [uid, prog] of Object.entries(value)) {
                setOwnProperty(pruned, uid, {
                    ...prog,
                    xpLog: prog.xpLog.slice(0, level === 1 ? 10 : 0),
                    counters: level >= 3
                        ? { ...prog.counters, viewTimesLast10: [], soloImpostorWithNPlayers: [] }
                        : prog.counters,
                });
            }
            return pruned;
        },
    });
    return result.ok;
}

export function getProgression(uid: string, all?: Record<string, PlayerProgression>): PlayerProgression {
    const data = all || loadAllProgressions();
    return ownValue(data, uid) || createNewProgression(uid);
}
