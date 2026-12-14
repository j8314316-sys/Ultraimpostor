
import { InfinityVault } from '../../types';
import { ownValue } from '../identity';

export const createNewVault = (uid: string): InfinityVault => ({
    uid,
    metrics: {
        totalSessions: 0,
        impostorRatio: 0,
        civilStreak: 0,
        totalImpostorWins: 0,
        quarantineRounds: 0,
        timesAsAlcalde: 0
    },
    categoryDNA: {},
    sequenceAnalytics: {
        lastImpostorPartners: [],
        roleSequence: [],
        averageWaitTime: 0
    }
});

export const getVault = (uid: string, stats: Record<string, InfinityVault>): InfinityVault => {
    // ownValue: «constructor»/«__proto__» sin historial no heredan del prototipo.
    return ownValue(stats, uid) || createNewVault(uid);
};
