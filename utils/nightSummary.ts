/**
 * Resumen de la noche (Fase 3): rondas repartidas, categorías y
 * protocolos vividos. Sin resultados: la app no sabe quién ganó y no
 * lo pregunta.
 *
 * Anti-spoiler por construcción:
 * - Solo entran rondas CONFIRMADAS (el registro se escribe en
 *   confirmRound; una ronda en curso o abandonada no existe aquí).
 * - La vista por defecto no contiene palabra ni impostores; solo
 *   aparecen si se pide explícitamente `revealSpoilers`, tras la
 *   confirmación de la interfaz.
 * - El texto para compartir no lleva spoilers salvo petición expresa.
 */
import { GameState, MatchLog, NightRoundRecord } from '../types';
import { protocolLabel } from './onboarding';

export const NIGHT_ROUNDS_CAP = 60;
/** Tolerancia de reloj al descartar timestamps futuros. */
export const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

/** Orden cronológico, sin duplicados y sin timestamps futuros. */
export const sortNightRecords = (
    records: NightRoundRecord[],
    now = Date.now()
): NightRoundRecord[] => {
    const seen = new Set<string>();
    return [...records]
        .filter(r => r.timestamp <= now + FUTURE_TOLERANCE_MS)
        .sort((a, b) => a.timestamp - b.timestamp || a.round - b.round)
        .filter(r => {
            if (seen.has(r.id)) return false;
            seen.add(r.id);
            return true;
        });
};
/** Hueco sin jugar que separa una noche de la siguiente. */
export const NIGHT_GAP_MS = 8 * 60 * 60 * 1000;

export const nightRecordFromLog = (log: MatchLog): NightRoundRecord => ({
    id: log.id,
    timestamp: log.timestamp,
    round: log.round,
    categoryId: log.categoryId ?? '',
    categoryName: log.category,
    protocols: [...(log.protocols || [])],
    word: log.word,
    impostors: [...log.impostors],
    playersCount: log.impostors.length + log.civilians.length,
    isTroll: log.isTroll,
});

/**
 * Añade una ronda confirmada a la noche. Si la última fue hace más
 * del hueco de sesión, empieza una noche nueva. Idempotente por id y
 * acotado a NIGHT_ROUNDS_CAP.
 */
export const appendNightRecord = (
    records: NightRoundRecord[] | undefined,
    record: NightRoundRecord,
    cap = NIGHT_ROUNDS_CAP,
    gapMs = NIGHT_GAP_MS
): NightRoundRecord[] => {
    const current = sortNightRecords(records || [], record.timestamp);
    if (current.some(r => r.id === record.id)) return current.slice(-cap);
    const last = current[current.length - 1];
    const base = last && record.timestamp - last.timestamp > gapMs ? [] : current;
    return sortNightRecords([...base, record], record.timestamp).slice(-cap);
};

/**
 * Total de rondas de la noche, aparte del cap de registros: con más
 * de 60 rondas el resumen sigue sabiendo cuántas hubo aunque solo
 * conserve las últimas 60. Reinicia con el mismo hueco de sesión.
 */
export const nightTotalAfterAppend = (
    records: NightRoundRecord[] | undefined,
    record: NightRoundRecord,
    previousTotal: number | undefined,
    gapMs = NIGHT_GAP_MS
): number => {
    const current = sortNightRecords(records || [], record.timestamp);
    if (current.some(r => r.id === record.id)) {
        return Math.max(previousTotal || 0, current.length);
    }
    const last = current[current.length - 1];
    if (!last || record.timestamp - last.timestamp > gapMs) return 1;
    return Math.max(previousTotal || 0, current.length) + 1;
};

/**
 * Registros de la noche desde el historial. Datos antiguos sin
 * registro de sesión: se derivan de los logs confirmados recientes
 * (últimas 12 h); lo más viejo queda «antes de esta noche» y no se
 * mezcla.
 */
/**
 * Última sesión dentro de una lista ordenada: corta por el último
 * hueco mayor que el de sesión. El hueco solo se aplicaba al añadir
 * (`appendNightRecord`); unos registros mezclados por importación o
 * saneado (o logs legacy a 10 h de distancia dentro de la ventana
 * de 12 h) se resumían como una sola «noche» de dos sesiones.
 */
const lastSession = (records: NightRoundRecord[]): NightRoundRecord[] => {
    for (let i = records.length - 1; i > 0; i--) {
        if (records[i].timestamp - records[i - 1].timestamp > NIGHT_GAP_MS) {
            return records.slice(i);
        }
    }
    return records;
};

export const deriveNightRecords = (
    history: GameState['history'],
    now = Date.now()
): { records: NightRoundRecord[]; legacyRounds: number; totalRounds: number } => {
    const stored = sortNightRecords(history.nightRounds || [], now);
    if (stored.length > 0) {
        const last = stored[stored.length - 1];
        if (now - last.timestamp <= NIGHT_GAP_MS) {
            const session = lastSession(stored);
            const cut = stored.length - session.length;
            return {
                records: session,
                legacyRounds: cut,
                // Si hubo corte, el total guardado mezclaba sesiones:
                // manda el sufijo. Sin corte, el total puede superar
                // el cap de registros conservados.
                totalRounds: cut > 0
                    ? session.length
                    : Math.max(history.nightRoundsTotal || 0, stored.length),
            };
        }
        return { records: [], legacyRounds: stored.length, totalRounds: 0 };
    }
    const logs = history.matchLogs || [];
    const recent = lastSession(sortNightRecords(
        logs
            .filter(log => log.timestamp <= now + FUTURE_TOLERANCE_MS &&
                now - log.timestamp <= 12 * 60 * 60 * 1000)
            .map(nightRecordFromLog),
        now
    ));
    return {
        records: recent,
        legacyRounds: logs.length - recent.length,
        totalRounds: recent.length,
    };
};

export interface NightRoundView {
    id: string;
    round: number;
    timestamp: number;
    categoryName: string;
    protocols: string[];
    playersCount: number;
    isTroll: boolean;
    /** Solo con revealSpoilers. */
    word?: string;
    /** Solo con revealSpoilers. */
    impostors?: string[];
}

export interface NightSummary {
    /** Total real de la noche (puede superar los registros conservados). */
    totalRounds: number;
    /** Registros incluidos en el detalle (≤ cap). */
    shownRounds: number;
    startedAt: number | null;
    endedAt: number | null;
    categories: Array<{ name: string; count: number }>;
    protocols: Array<{ id: string; label: string; count: number }>;
    rounds: NightRoundView[];
    spoilersRevealed: boolean;
}

export const summarizeNight = (
    records: NightRoundRecord[],
    options: {
        revealSpoilers?: boolean;
        /** Ronda en curso o confirmada sin descifrar: se excluye siempre. */
        excludeRoundId?: string | null;
        /** Total guardado aparte del cap (history.nightRoundsTotal). */
        totalRounds?: number;
        now?: number;
    } = {}
): NightSummary => {
    const revealSpoilers = options.revealSpoilers === true;
    const sorted = sortNightRecords(records, options.now ?? Date.now());
    const excludedPresent = !!options.excludeRoundId &&
        sorted.some(r => r.id === options.excludeRoundId);
    const included = sorted.filter(r => r.id !== options.excludeRoundId);
    const categoryCounts = new Map<string, number>();
    const protocolCounts = new Map<string, number>();
    for (const record of included) {
        categoryCounts.set(record.categoryName, (categoryCounts.get(record.categoryName) || 0) + 1);
        for (const protocol of record.protocols) {
            protocolCounts.set(protocol, (protocolCounts.get(protocol) || 0) + 1);
        }
    }
    const byCountThenName = <T extends { count: number; name?: string; label?: string }>(
        a: T, b: T
    ) => b.count - a.count ||
        String(a.name ?? a.label ?? '').localeCompare(String(b.name ?? b.label ?? ''), 'es');
    return {
        totalRounds: Math.max(included.length, (options.totalRounds || 0) - (excludedPresent ? 1 : 0)),
        shownRounds: included.length,
        startedAt: included[0]?.timestamp ?? null,
        endedAt: included[included.length - 1]?.timestamp ?? null,
        categories: [...categoryCounts.entries()]
            .map(([name, count]) => ({ name, count }))
            .sort(byCountThenName),
        protocols: [...protocolCounts.entries()]
            .map(([id, count]) => ({ id, label: protocolLabel(id), count }))
            .sort(byCountThenName),
        rounds: included.map(record => ({
            id: record.id,
            round: record.round,
            timestamp: record.timestamp,
            categoryName: record.categoryName,
            protocols: record.protocols.map(protocolLabel),
            playersCount: record.playersCount,
            isTroll: record.isTroll,
            ...(revealSpoilers
                ? { word: record.word, impostors: [...record.impostors] }
                : {}),
        })),
        spoilersRevealed: revealSpoilers,
    };
};

/**
 * Texto para compartir. Sin spoilers por defecto; con spoilers solo
 * si se pide y el resumen ya los reveló, con aviso en la primera línea.
 */
export const nightSummaryShareText = (
    summary: NightSummary,
    options: { includeSpoilers?: boolean } = {}
): string => {
    const includeSpoilers = options.includeSpoilers === true && summary.spoilersRevealed;
    const lines: string[] = [];
    if (includeSpoilers) {
        lines.push('⚠️ Ojo: este resumen enseña palabras e impostores de rondas ya repartidas.');
    }
    lines.push(`🌙 Resumen de la noche en Entrevelo: ${summary.totalRounds} ronda${summary.totalRounds === 1 ? '' : 's'} repartida${summary.totalRounds === 1 ? '' : 's'}.`);
    if (summary.shownRounds < summary.totalRounds) {
        lines.push(summary.shownRounds === 1 ? 'Detalle y conteos de la última ronda.' : `Detalle y conteos de las últimas ${summary.shownRounds} rondas.`);
    }
    if (summary.categories.length > 0) {
        lines.push(`Categorías: ${summary.categories.map(c => `${c.name} ×${c.count}`).join(', ')}.`);
    }
    if (summary.protocols.length > 0) {
        lines.push(`Protocolos vividos: ${summary.protocols.map(p => `${p.label} ×${p.count}`).join(', ')}.`);
    }
    for (const round of summary.rounds) {
        const base = `· Ronda ${round.round}: ${round.categoryName}${round.isTroll ? ' (Pandora)' : ''}`;
        lines.push(includeSpoilers && round.word
            ? `${base} — palabra «${round.word}», ${(round.impostors?.length ?? 0) === 0
                ? 'sin impostor'
                : `impostor${(round.impostors?.length ?? 0) > 1 ? 'es' : ''}: ${(round.impostors || []).join(', ')}`}`
            : base);
    }
    lines.push('Todos saben la palabra. Menos uno.');
    return lines.join('\n');
};
