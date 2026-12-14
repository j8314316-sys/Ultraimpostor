

import { Player, InfinityVault, GameState } from '../../types';
import {
    calculateInfinitumWeightValue,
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
    groupSize: number = 6,
    impostorsPerRound: number = 1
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
    const ratio = smoothedImpostorRatio(impostorTimes, sessions, groupSize, 2, impostorsPerRound);

    return calculateInfinitumWeightValue({
        civilStreak: vault.metrics.civilStreak,
        impostorRatio: ratio,
        roleSequence: vault.sequenceAnalytics.roleSequence,
        coolingDownFactor,
        categoryFactor,
        synergyFactor,
        entropyLevel,
        // El ruido también se atenúa con la entropía: si no, Leteo
        // grado 3 (entropía 1) seguía repartiendo con ratios ~4x
        // por puro ruido post-entropía.
        noise: Math.random() * (averageWeightEstimate * 0.3) * (1 - entropyLevel),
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
