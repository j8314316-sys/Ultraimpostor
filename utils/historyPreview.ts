/**
 * Vista previa histórica de la ronda confirmada sin descifrar.
 *
 * `confirmRound` aplica el historial al completar el revelado, antes
 * del debate. Sin esta foto, salir al menú enseñaba sesiones, racha,
 * cuarentena y ratio ya actualizados y la mesa podía deducir los
 * impostores (o que la ronda era Troll por la ausencia de cambios).
 *
 * La transacción interna no cambia: el historial real y la
 * progresión real se guardan como siempre. Lo que se sella es solo
 * la PRESENTACIÓN: una foto exacta del historial y de la progresión
 * anteriores a confirmar, persistida aparte para sobrevivir a una
 * recarga en pleno debate. Mientras la foto está sellada, toda
 * superficie visible lee la foto; la lógica interna (generar la
 * siguiente ronda, INFINITUM, Vocalis) sigue leyendo el historial
 * real.
 *
 * Reglas de cierre (quién desella):
 * - Descifrar la ronda: se desella y aparece el estado actualizado.
 * - Empezar otra ronda (generación con éxito): la anterior queda
 *   cerrada a efectos de vista y se desella antes de repartir.
 * - Salir al menú sin descifrar: NO desella; la foto sigue mandando
 *   en setup, Centinela, estadísticas y exportaciones.
 * - Abandonar antes de confirmar: no se crea foto nueva; si la
 *   ronda abandonada era la siguiente, la anterior ya se cerró al
 *   generarla.
 * - Recargar: la foto persistida se restaura si sigue siendo la
 *   última ronda confirmada; si el historial ya no la reconoce
 *   (importación, reseteo de estadísticas, otra ronda), se ignora.
 * - Troll y rondas forzadas por Centinela: se sellan igual que una
 *   ronda normal; la foto previa no distingue el evento.
 * - Cambio de mesa: la foto va por claves de nombre, como el
 *   historial; quien entra nuevo no tiene pasado y quien sale no
 *   resucita.
 *
 * Excepción deliberada: la pausa de agua de Fiesta sigue siendo la
 * real aunque haya foto sellada (es seguridad, no un derivado de
 * roles); solo el contador de sesión visible va en la foto.
 */
import { GameState, PlayerProgression } from '../types';
import {
    loadVersioned,
    pruneHistoryForQuota,
    sanitizeHistory,
    sanitizeProgressions,
    saveVersioned,
} from './persistence';
import { createNewProgression, loadAllProgressions } from './progression/storage';

export const STORAGE_KEY_SEALED_PREVIEW = 'impostor_sealed_round_preview_v1';

export interface SealedRoundPreview {
    /** Ronda confirmada cuya presentación está sellada. */
    roundId: string;
    /** Historial exacto anterior a confirmar esa ronda. */
    history: GameState['history'];
    /** Progresión exacta anterior a evaluar esa ronda. */
    progressions: Record<string, PlayerProgression>;
    /** Rondas Fiesta de sesión anteriores a confirmar. */
    partySessionRounds: number;
}

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Foto previa a confirmar; la progresión se lee de disco si no se pasa. */
export const createSealedRoundPreview = (
    roundId: string,
    history: GameState['history'],
    partySessionRounds: number,
    progressions: Record<string, PlayerProgression> = loadAllProgressions()
): SealedRoundPreview => ({
    roundId,
    history: { ...clone(history), sealedRoundId: undefined },
    progressions: clone(progressions),
    partySessionRounds: Math.max(0, Math.floor(partySessionRounds) || 0),
});

/** Sustituye la foto de progresión (la de memoria manda sobre disco). */
export const withSealedProgressions = (
    preview: SealedRoundPreview,
    progressions: Record<string, PlayerProgression>
): SealedRoundPreview => ({ ...preview, progressions: clone(progressions) });

/** Sanea una foto guardada/importada; null si no tiene la forma mínima. */
export const sanitizeSealedRoundPreview = (raw: unknown): SealedRoundPreview | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const record = raw as Record<string, unknown>;
    if (typeof record.roundId !== 'string' || !record.roundId || record.roundId.length > 128) {
        return null;
    }
    if (!record.history || typeof record.history !== 'object' || Array.isArray(record.history)) {
        return null;
    }
    const progressionsRaw = record.progressions &&
        typeof record.progressions === 'object' && !Array.isArray(record.progressions)
        ? record.progressions
        : {};
    const partySessionRounds = typeof record.partySessionRounds === 'number' &&
        Number.isFinite(record.partySessionRounds)
        ? Math.min(100000, Math.max(0, Math.floor(record.partySessionRounds)))
        : 0;
    return {
        roundId: record.roundId,
        history: sanitizeHistory(record.history),
        progressions: sanitizeProgressions(progressionsRaw, createNewProgression),
        partySessionRounds,
    };
};

/**
 * La foto solo manda si sigue siendo la última ronda confirmada del
 * historial real. Importar otro historial, resetear estadísticas o
 * confirmar otra ronda la dejan obsoleta y se ignora en silencio:
 * enseñar una foto vieja sobre un historial nuevo sería mentir.
 */
export const isSealedPreviewCurrent = (
    preview: SealedRoundPreview | null | undefined,
    history: GameState['history']
): preview is SealedRoundPreview => !!preview &&
    history.matchLogs[0]?.id === preview.roundId &&
    (history.confirmedRoundIds || []).includes(preview.roundId);

/** Ronda sellada según la marca atómica del historial, si sigue vigente. */
export const sealedRoundIdOf = (
    history: GameState['history']
): string | null =>
    history.sealedRoundId &&
    history.matchLogs[0]?.id === history.sealedRoundId &&
    (history.confirmedRoundIds || []).includes(history.sealedRoundId)
        ? history.sealedRoundId
        : null;

/**
 * Foto de emergencia cuando la foto previa no se pudo persistir
 * (cuota) pero el historial sí, con su marca de ronda sin descifrar.
 * No puede reconstruir el estado anterior exacto —eso era la foto—,
 * así que redacta todo derivado de la última ronda: sin log, sin
 * estadísticas por jugador y sin contadores que la delaten. Todos
 * quedan a cero por igual: no identifica a nadie. Solo se usa en
 * ese fallo; el camino normal sigue enseñando la foto exacta.
 */
export const emergencySealedPreview = (
    history: GameState['history']
): SealedRoundPreview | null => {
    const roundId = sealedRoundIdOf(history);
    if (!roundId) return null;
    return {
        roundId,
        history: {
            ...history,
            sealedRoundId: undefined,
            roundCounter: Math.max(0, history.roundCounter - 1),
            lastWords: history.lastWords.slice(1),
            lastCategories: history.lastCategories.slice(1),
            globalWordUsage: {},
            categoryExhaustion: {},
            categoryUsageStats: {},
            playerStats: {},
            architectCooldownWords: [],
            lastStartingPlayers: history.lastStartingPlayers.slice(1),
            pastImpostorIds: [],
            lastBartenders: history.lastBartenders.slice(1),
            partyRoleHistory: {},
            paranoiaLevel: 0,
            coolingDownRounds: 0,
            lastBreakProtocol: null,
            matchLogs: history.matchLogs.slice(1),
            temporaryBlacklist: {},
            explorerDeck: [],
            confirmedRoundIds: (history.confirmedRoundIds || [])
                .filter(id => id !== roundId),
            nightRounds: (history.nightRounds || []).slice(1),
            nightRoundsTotal: Math.max(0, (history.nightRoundsTotal || 0) - 1),
            // Derivados que también delatan el tipo de ronda o su
            // contenido si sobreviven a la redacción (auditoría
            // 2026-12-20): pistas Troll vistas, contadores de
            // ruptura/Arquitecto, rotación y tiempos de la ronda.
            usedTrollHints: [],
            consecutiveNormalRounds: 0,
            lastTrollRound: 0,
            lastArchitectRound: 0,
            lastLeteoRound: undefined,
            rotationIndex: 0,
            lastRoundDurations: [],
            lastSetupDuration: undefined,
            roundStartTime: undefined,
            setupStartTime: undefined,
        },
        progressions: {},
        partySessionRounds: 0,
    };
};

/**
 * Foto que manda en presentación: la previa exacta si es vigente;
 * si no hay foto válida pero el historial trae marca de ronda sin
 * descifrar, la de emergencia. TODA superficie visible (historial,
 * progresión, exclusión de exportaciones) debe pasar por aquí:
 * usar solo la foto válida dejaba la progresión real al descubierto
 * en el fallo de cuota (auditoría 2026-12-20).
 */
export const effectiveSealedPreview = (
    history: GameState['history'],
    preview: SealedRoundPreview | null | undefined
): SealedRoundPreview | null =>
    isSealedPreviewCurrent(preview, history)
        ? preview
        : emergencySealedPreview(history);

/** Historial que deben enseñar las superficies visibles. */
export const visibleHistory = (
    history: GameState['history'],
    preview: SealedRoundPreview | null | undefined
): GameState['history'] => {
    if (isSealedPreviewCurrent(preview, history)) return preview.history;
    // Sin foto válida pero con marca de ronda sin descifrar: nunca
    // el historial real, que adelantaría la revelación al recargar.
    return emergencySealedPreview(history)?.history ?? history;
};

/**
 * Estado para presentación: historial y contador Fiesta de la foto,
 * con la pausa de agua real intacta. Todo lo demás (jugadores,
 * ajustes, fase, gameData) es el estado vigente.
 */
export const applySealedPreview = (
    gameState: GameState,
    preview: SealedRoundPreview | null | undefined
): GameState => {
    const effective = effectiveSealedPreview(gameState.history, preview);
    if (!effective) return gameState;
    return {
        ...gameState,
        history: effective.history,
        partyState: {
            ...gameState.partyState,
            sessionPartyRounds: effective.partySessionRounds,
        },
    };
};

export interface LoadedSealedPreview {
    preview: SealedRoundPreview | null;
    /** Foto de una versión futura: no interpretar ni borrar. */
    futureVersion: boolean;
}

export const loadSealedRoundPreview = (): LoadedSealedPreview => {
    const { data, futureVersion } = loadVersioned<unknown>(
        STORAGE_KEY_SEALED_PREVIEW, undefined, 'object'
    );
    return {
        preview: futureVersion ? null : sanitizeSealedRoundPreview(data),
        futureVersion: !!futureVersion,
    };
};

/**
 * Persiste la foto antes de enseñar resultados: si la app muere en
 * el debate, al reabrir la foto sigue sellada. Con cuota llena se
 * poda como el historial; la foto en memoria manda esta sesión
 * aunque el guardado falle.
 */
export const saveSealedRoundPreview = (preview: SealedRoundPreview): boolean => {
    const result = saveVersioned(STORAGE_KEY_SEALED_PREVIEW, preview, {
        prune: (value, level) => ({
            ...value,
            history: pruneHistoryForQuota(value.history, level),
            progressions: Object.fromEntries(
                Object.entries(value.progressions).map(([uid, prog]) => [uid, {
                    ...prog,
                    xpLog: prog.xpLog.slice(0, level === 1 ? 10 : 0),
                }])
            ),
        }),
    });
    return result.ok;
};

/** Desella en disco. Una foto de versión futura no se toca. */
export const clearSealedRoundPreview = (): void => {
    try {
        if (loadSealedRoundPreview().futureVersion) return;
        localStorage.removeItem(STORAGE_KEY_SEALED_PREVIEW);
    } catch { /* almacenamiento no disponible: la foto en memoria ya cayó */ }
};
