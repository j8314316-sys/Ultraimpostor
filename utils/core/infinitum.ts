

import { Player, InfinityVault, GameState } from '../../types';
import { getVault } from './vault';
import { statsKeyForName } from '../identity';
import {
    calculateInfinitumWeightValue,
    capWeightsRelative,
    smoothedImpostorRatio,
} from './balance';

/**
 * 🆕 Calcula boost basado en la rareza de la categoría seleccionada (Sinergia Categoría-Impostor)
 */
export const calculateCategoryAffinityFactor = (
    vault: InfinityVault,
    categoryName: string,
    categoryStats: GameState['history']['categoryUsageStats']
): number => {
    const catStats = categoryStats?.[categoryName];
    
    // ¿Es una categoría "rara" (poco usada)?
    // Consideramos rara si se ha jugado menos de 3 veces
    const timesUsed = catStats?.totalTimesSelected || 0;
    const isRare = timesUsed < 3;
    
    // ¿El jugador tiene experiencia como impostor en esta categoría?
    const playerCatDNA = vault.categoryDNA[categoryName];
    const playerHasExperience = playerCatDNA && playerCatDNA.timesAsImpostor > 0;
    
    // CASO 1: Categoría rara + Jugador con experiencia
    // Lógica: Ya conoce bien esta categoría rara, démosle chance a otros
    if (isRare && playerHasExperience) {
        return 0.7; // -30% de peso
    }
    
    // CASO 2: Categoría rara + Jugador SIN experiencia
    // Lógica: Priorizar que experimente esta categoría como impostor por primera vez
    if (isRare && !playerHasExperience) {
        return 1.3; // +30% de peso
    }
    
    // CASO 3: Categoría común -> No ajustar significativamente
    return 1.0;
};

export const calculateInfinitumWeight = (
    _player: Player, 
    vault: InfinityVault, 
    category: string,
    _currentRound: number,
    coolingDownFactor: number = 1.0, 
    averageWeightEstimate: number = 100,
    entropyLevel: number = 0,
    categoryUsageStats?: GameState['history']['categoryUsageStats'],
    groupSize: number = 6
): number => {
    if (vault.metrics.quarantineRounds > 0) {
        return 0.01;
    }

    // Afinidad de categoría clásica + sinergia avanzada.
    let categoryFactor = 1.0;
    const catDNA = vault.categoryDNA[category];
    if (catDNA && catDNA.timesAsImpostor > 0) {
        categoryFactor *= 0.8;
    }
    let synergyFactor = 1.0;
    if (categoryUsageStats) {
        synergyFactor = calculateCategoryAffinityFactor(vault, category, categoryUsageStats);
    }

    // Ratio suavizado con prior bayesiano (Fase 1): un jugador nuevo
    // tras una ronda civil ya no pesa ~11.000 ni es casi determinista.
    const sessions = vault.metrics.totalSessions;
    const impostorTimes = Math.round(vault.metrics.impostorRatio * sessions);
    const ratio = smoothedImpostorRatio(impostorTimes, sessions, groupSize);

    return calculateInfinitumWeightValue({
        civilStreak: vault.metrics.civilStreak,
        impostorRatio: ratio,
        roleSequence: vault.sequenceAnalytics.roleSequence,
        coolingDownFactor,
        categoryFactor,
        synergyFactor,
        entropyLevel,
        noise: Math.random() * (averageWeightEstimate * 0.3),
        quarantineRounds: vault.metrics.quarantineRounds,
    });
};

export const applySynergyFactor = (
    candidateWeight: number, 
    candidateVault: InfinityVault, 
    alreadySelectedIds: string[],
    groupSize: number
): number => {
    let synergyFactor = 1.0;
    const lastPartners = candidateVault.sequenceAnalytics.lastImpostorPartners;
    const hasConflict = alreadySelectedIds.some(id => lastPartners.includes(id));
    
    if (hasConflict) {
        const penalty = Math.max(0.1, 1 - (groupSize / 10));
        synergyFactor = penalty;
    }
    return candidateWeight * synergyFactor;
};

export const getDebugPlayerStats = (
    players: Player[], 
    stats: Record<string, InfinityVault>, 
    round: number
): { name: string, weight: number, prob: number, streak: number }[] => {
    const weights: number[] = [];
    const dummyCat = "General"; 
    
    const playerWeights = players.map(p => {
        const key = statsKeyForName(p.name);
        const vault = getVault(key, stats);
        const w = calculateInfinitumWeight(p, vault, dummyCat, round, 1.0, 100, 0, undefined, players.length);
        weights.push(w);
        return { p, w, v: vault };
    });

    const capped = capWeightsRelative(weights);
    playerWeights.forEach((item, i) => { item.w = capped[i]; });
    const totalW = capped.reduce((a, b) => a + b, 0);

    return playerWeights.map(item => ({
        name: item.p.name,
        weight: Math.round(item.w),
        prob: totalW > 0 ? (item.w / totalW) * 100 : 0,
        streak: item.v.metrics.civilStreak
    })).sort((a, b) => b.weight - a.weight);
};