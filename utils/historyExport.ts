/**
 * Exportación del historial (consola debug): CSV seguro para hojas de
 * cálculo. Los campos vienen de texto del usuario (palabras y
 * categorías propias, nombres de jugador): sin entrecomillar, una
 * coma rompía las columnas y un valor que empieza por `=`, `+`, `-`
 * o `@` se ejecutaba como fórmula al abrirlo en Excel/Sheets
 * (inyección CSV). Se entrecomilla todo, se duplican las comillas
 * internas y los inicios de fórmula se neutralizan con un apóstrofo.
 */
import { GameState, MatchLog } from '../types';
import { globalWordUsageKey } from './categoryId';
import { ownValue, setOwnProperty, statsKeyForName } from './identity';

const csvField = (value: string): string => {
    const neutralized = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return `"${neutralized.replace(/"/g, '""')}"`;
};

export const buildHistoryCsv = (logs: MatchLog[]): string => {
    const lines = ['Ronda,Palabra,Categoría,Impostores,Fecha'];
    for (const log of logs) {
        lines.push([
            csvField(String(log.round || '?')),
            csvField(log.word),
            csvField(log.category),
            csvField(log.impostors.join(', ')),
            // Timestamp importado fuera de rango Date: sin guarda,
            // toISOString lanzaba y la exportación moría en silencio.
            csvField(Number.isFinite(log.timestamp) && Math.abs(log.timestamp) <= 8.64e15
                ? new Date(log.timestamp).toISOString() : ''),
        ].join(','));
    }
    return lines.join('\n') + '\n';
};

/**
 * Historial exportable sin la ronda confirmada aún sin descifrar.
 * Filtrar solo matchLogs/nightRounds dejaba la palabra y los
 * impostores en los campos derivados que confirmar ya escribió:
 * lastWords[0], pastImpostorIds (impostores al principio),
 * globalWordUsage («categoría|palabra»), categoryExhaustion y la
 * cabeza de roleSequence de cada jugador. Aquí se poda todo eso
 * (solo en la copia exportada; el historial real no se toca).
 */
export const historyWithoutRound = (
    history: GameState['history'],
    excludeRoundId: string | null | undefined
): GameState['history'] => {
    const excluded = excludeRoundId
        ? history.matchLogs.find(log => log.id === excludeRoundId)
        : undefined;
    const base: GameState['history'] = {
        ...history,
        matchLogs: history.matchLogs.filter(log => log.id !== excludeRoundId),
        nightRounds: (history.nightRounds || [])
            .filter(record => record.id !== excludeRoundId),
    };
    if (!excluded) return base;
    // Defensa en profundidad (auditoría 2026-12-20): aunque el
    // llamador actual ya exporta desde la vista sellada, esta
    // función debe ser segura también sobre el historial real.
    // Contadores y marcas de la ronda excluida no salen.
    base.roundCounter = Math.max(0, history.roundCounter - 1);
    base.nightRoundsTotal = Math.max(0, (history.nightRoundsTotal || 0) - 1);
    base.confirmedRoundIds = (history.confirmedRoundIds || [])
        .filter(id => id !== excludeRoundId);
    if (base.sealedRoundId === excludeRoundId) base.sealedRoundId = undefined;
    base.lastStartingPlayers = (history.lastStartingPlayers || []).slice(1);
    base.lastBartenders = (history.lastBartenders || []).slice(1);

    const categoryId = excluded.categoryId || excluded.category;
    const impostorKeys = new Set(excluded.impostors.map(statsKeyForName));
    const playerKeys = new Set(
        [...excluded.impostors, ...excluded.civilians].map(statsKeyForName));

    // Cabezas de lista que confirmar antepuso para esta ronda.
    if (base.lastWords[0] === excluded.word) base.lastWords = base.lastWords.slice(1);
    if (base.lastCategories[0] === categoryId) {
        base.lastCategories = base.lastCategories.slice(1);
    }
    if (!excluded.isTroll && impostorKeys.size > 0) {
        // pastImpostorIds lleva los impostores de la ronda al
        // principio, en orden de mesa; se retiran solo esos.
        let toDrop = impostorKeys.size;
        base.pastImpostorIds = base.pastImpostorIds.filter(key => {
            if (toDrop > 0 && impostorKeys.has(key)) {
                toDrop -= 1;
                return false;
            }
            return true;
        });
    }

    const usage = { ...base.globalWordUsage };
    const usageKey = globalWordUsageKey(categoryId, excluded.word);
    if (usage[usageKey] !== undefined) {
        if (usage[usageKey] <= 1) delete usage[usageKey];
        else usage[usageKey] -= 1;
    }
    base.globalWordUsage = usage;

    if (base.categoryExhaustion?.[categoryId]) {
        const exhaustion = { ...base.categoryExhaustion };
        const entry = exhaustion[categoryId];
        exhaustion[categoryId] = {
            ...entry,
            usedWords: entry.usedWords.filter(word => word !== excluded.word),
        };
        base.categoryExhaustion = exhaustion;
    }

    const playerStats: GameState['history']['playerStats'] = {};
    for (const [key, vault] of Object.entries(base.playerStats)) {
        if (!playerKeys.has(key)) {
            setOwnProperty(playerStats, key, vault);
            continue;
        }
        const isImpostor = impostorKeys.has(key) && !excluded.isTroll;
        const categoryDNA = { ...vault.categoryDNA };
        const dna = ownValue(categoryDNA, categoryId);
        if (isImpostor && dna) {
            setOwnProperty(categoryDNA, categoryId, {
                ...dna,
                timesAsImpostor: Math.max(0, dna.timesAsImpostor - 1),
                lastTimeAsImpostor: 0,
            });
        }
        // Métricas revertidas a antes de la ronda: sesiones, ratio
        // y racha se reconstruyen (la racha previa es el tramo
        // civil inicial de roleSequence ya podado); la cuarentena
        // del impostor no sale. Sin esto, racha 0 + cuarentena
        // identificaban a los impostores en la copia exportada.
        const priorSequence = vault.sequenceAnalytics.roleSequence.slice(1);
        let priorStreak = 0;
        while (priorStreak < priorSequence.length && !priorSequence[priorStreak]) {
            priorStreak += 1;
        }
        const sessions = Math.max(0, (vault.metrics.totalSessions || 0) - (excluded.isTroll ? 0 : 1));
        const impostorTimes = Math.max(0,
            Math.round((vault.metrics.impostorRatio || 0) * (vault.metrics.totalSessions || 0)) -
            (isImpostor ? 1 : 0));
        const metrics = {
            ...vault.metrics,
            totalSessions: sessions,
            impostorRatio: sessions > 0 ? impostorTimes / sessions : 0,
            civilStreak: excluded.isTroll ? vault.metrics.civilStreak : priorStreak,
            quarantineRounds: isImpostor
                ? 0
                : Math.max(0, (vault.metrics.quarantineRounds || 0) - 1),
            prismaActiveCount: undefined,
            prismaOverloadCount: undefined,
            prismaEclipseCount: undefined,
            prismaEclipseWins: undefined,
        };
        setOwnProperty(playerStats, key, {
            ...vault,
            metrics,
            categoryDNA,
            sequenceAnalytics: {
                ...vault.sequenceAnalytics,
                roleSequence: vault.sequenceAnalytics.roleSequence.slice(1),
                lastImpostorPartners: isImpostor
                    ? []
                    : vault.sequenceAnalytics.lastImpostorPartners,
            },
        });
    }
    base.playerStats = playerStats;
    return base;
};
