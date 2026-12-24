import { useState, useEffect, useCallback, useRef } from 'react';
import { GameState, PlayerProgression, ProgressionUnlockEvent } from '../types';
import { localDayKey } from '../utils/dayKey';
import { loadAllProgressions, saveAllProgressions, getProgression, createNewProgression } from '../utils/progression/storage';
import { mergePendingUnlocks } from '../utils/progression/unlockQueue';
import { getVault } from '../utils/core/vault';
import { createPlayerId, ownValue, setOwnProperty, statsKeyForName } from '../utils/identity';
import { SealedRoundPreview, effectiveSealedPreview } from '../utils/historyPreview';

/**
 * Precarga el motor de progresión (motor + definiciones de
 * medallas/trofeos/coleccionables, ~40 KB en chunks diferidos) fuera del
 * arranque. App la llama al entrar en revelado, junto a la precarga
 * de resultados, para que evaluar al confirmar no espere al chunk.
 * Sin esto el motor era import estático del hook y viajaba en el
 * modulepreload inicial aunque solo se usa en resultados.
 */
export const preloadProgressionEngine = (): void => {
    void import('../utils/progression/engine').catch(() => { /* silencioso: se reintenta al evaluar */ });
};

const SESSION_ID_KEY = 'impostor_session_id_v1';
/** Sin sessionStorage, cada arranque es sesión nueva (no constante). */
let fallbackSessionId: string | null = null;

/** Sesión = arranque de la app (sessionStorage sobrevive a recargas). */
const getSessionId = (): string => {
    try {
        const existing = sessionStorage.getItem(SESSION_ID_KEY);
        if (existing) return existing;
        const created = createPlayerId();
        sessionStorage.setItem(SESSION_ID_KEY, created);
        return created;
    } catch {
        fallbackSessionId ??= createPlayerId();
        return fallbackSessionId;
    }
};

const THEME_STORAGE_KEY = 'impostor_theme_v1';

/** Tema visual realmente aplicado (persistido por la interfaz). */
const getAppliedTheme = (fallback: string): string => {
    try {
        return localStorage.getItem(THEME_STORAGE_KEY) || fallback;
    } catch {
        return fallback;
    }
};

export function useProgression(
    gameState: GameState,
    sealedPreview: SealedRoundPreview | null = null,
    attachSealedProgressions?: (
        roundId: string,
        progressions: Record<string, PlayerProgression>
    ) => void
) {
    const [progressions, setProgressions] = useState<Record<string, PlayerProgression>>(() => loadAllProgressions());
    const [pendingUnlocks, setPendingUnlocks] = useState<ProgressionUnlockEvent[]>([]);
    const lastEvaluatedLogId = useRef<string>('');
    // Copia en memoria siempre al día: si saveAllProgressions falla
    // (cuota, versión futura), la XP de la sesión no se pierde al
    // evaluar la siguiente ronda recargando desde disco.
    const progressionsRef = useRef(progressions);
    progressionsRef.current = progressions;
    // Época de importación/reseteo: una evaluación en vuelo de la
    // época anterior no debe aterrizar sobre el estado nuevo.
    const epochRef = useRef(0);
    const invalidatePendingEvaluations = useCallback(() => {
        epochRef.current += 1;
        lastEvaluatedLogId.current = '';
        setPendingUnlocks([]);
    }, []);

    // La XP se evalúa al llegar a resultados de una ronda CONFIRMADA.
    // La idempotencia real vive en appliedRoundIds por perfil: recargar
    // en resultados (o re-evaluar) no duplica XP ni contadores.
    useEffect(() => {
        if (gameState.phase !== 'results') return;
        const matchLog = gameState.history.matchLogs[0];
        if (!matchLog) {
            lastEvaluatedLogId.current = '';
            return;
        }
        if (matchLog.id === lastEvaluatedLogId.current) return;
        // Solo rondas confirmadas en esta sesión de revelado: el log
        // debe ser el de la pendingRound confirmada. Sin pendingRound
        // es el debate restaurado tras recargar (lote A): no se
        // reevalúa con datos reconstruidos sin tiempos ni protocolos
        // por jugador, ni se sustituye la foto sellada de progresión
        // por la ya evaluada, que filtraría antes de descifrar.
        if (!gameState.pendingRound || gameState.pendingRound.id !== matchLog.id) return;
        lastEvaluatedLogId.current = matchLog.id;
        const epoch = epochRef.current;

        // Vista previa histórica: la foto de progresión anterior a
        // evaluar esta ronda, desde memoria (disco puede ir por
        // detrás si un guardado falló). Se adjunta antes de que el
        // motor asíncrono toque nada.
        if (sealedPreview?.roundId === matchLog.id) {
            attachSealedProgressions?.(matchLog.id, {
                ...loadAllProgressions(),
                ...progressionsRef.current,
            });
        }

        // Foto de la ronda confirmada: la evaluación es asíncrona
        // (import dinámico del motor) y debe usar estos datos aunque
        // la mesa salga de resultados antes de que llegue el chunk.
        // La idempotencia real sigue en appliedRoundIds por perfil.
        const snapshot = {
            gameData: gameState.gameData,
            history: gameState.history,
            settings: gameState.settings,
            theme: gameState.theme,
            state: gameState,
        };
        void (async () => {
            let evaluateProgression: typeof import('../utils/progression/engine').evaluateProgression;
            // Si el chunk del motor no carga al llegar a resultados
            // (sin precache y sin conexión, p. ej.), reintento con
            // espera creciente (máx. 3) con la foto de la ronda en
            // memoria, aunque la mesa salga de resultados. Si aun
            // así no carga y la app se cierra, la XP de esa ronda se
            // pierde: no hay evaluación de recuperación al reabrir
            // porque el matchLog no guarda viewTime ni los
            // protocolos por jugador para reconstruirla fiel, y
            // persistir la foto guardaría los roles tras confirmar
            // (decisión pendiente de Jose, ver MANANA extra 8).
            for (let attempt = 0; ; attempt++) {
                try {
                    ({ evaluateProgression } = await import('../utils/progression/engine'));
                    break;
                } catch {
                    if (attempt >= 3) {
                        if (lastEvaluatedLogId.current === matchLog.id) {
                            lastEvaluatedLogId.current = '';
                        }
                        return;
                    }
                    await new Promise(resolve =>
                        window.setTimeout(resolve, 4000 * (attempt + 1)));
                    if (epoch !== epochRef.current) return;
                }
            }
            if (epoch !== epochRef.current) return;
            // La memoria manda sobre disco: incluye XP aún no persistida.
            const currentProgressions = { ...loadAllProgressions(), ...progressionsRef.current };
            const allUnlocks: ProgressionUnlockEvent[] = [];
            const updatedProgressions = { ...currentProgressions };
            const context = {
                sessionId: getSessionId(),
                dayKey: localDayKey(),
                now: Date.now(),
                // Con Material activo el tema visible es Material,
                // no el guardado que volverá al apagarlo.
                theme: snapshot.settings.materialDesign
                    ? 'material'
                    : getAppliedTheme(snapshot.theme),
            };

            for (const player of snapshot.gameData) {
                const uid = statsKeyForName(player.name);
                const prog = getProgression(uid, currentProgressions);
                const vault = getVault(uid, snapshot.history.playerStats);

                const { updatedProgression, unlocks } = evaluateProgression(
                    player.name,
                    prog,
                    vault,
                    matchLog,
                    player,
                    snapshot.state,
                    snapshot.gameData,
                    context
                );

                setOwnProperty(updatedProgressions, uid, updatedProgression);
                allUnlocks.push(...unlocks.map(u => ({ ...u, playerName: player.name, description: u.description || u.name })));
            }

            progressionsRef.current = updatedProgressions;
            setProgressions(updatedProgressions);
            // Si el guardado falla, updatedProgressions queda en memoria
            // (progressionsRef) y la próxima ronda parte de ahí.
            saveAllProgressions(updatedProgressions);

            if (allUnlocks.length > 0 && !snapshot.settings.disableUnlockPopups) {
                // Tope con resumen por jugador: nada se descarta en silencio.
                setPendingUnlocks(prev => mergePendingUnlocks(prev, allUnlocks));
            }
        })();
    }, [gameState.phase, gameState.history.matchLogs, gameState.pendingRound, gameState.settings.disableUnlockPopups, sealedPreview?.roundId, attachSealedProgressions]);

    const dismissUnlocks = useCallback(() => {
        setPendingUnlocks([]);
    }, []);

    // Progresión por defecto estable por jugador: crearla en cada
    // llamada rompía el memo de las tarjetas/insignias de setup
    // (objeto nuevo en cada render para quien aún no tiene perfil).
    const defaultProgressionsRef = useRef<Map<string, PlayerProgression>>(new Map());
    // Superficies visibles: con foto sellada vigente manda la foto
    // previa, no la progresión ya evaluada de la ronda sin descifrar.
    // Foto efectiva: en emergencia (sin foto persistida) la
    // progresión visible es la redactada a cero, nunca la real ya
    // evaluada de la ronda sin descifrar.
    const effectivePreview = effectiveSealedPreview(gameState.history, sealedPreview);
    const visibleProgressions = effectivePreview
        ? effectivePreview.progressions
        : progressions;

    const getPlayerProgression = useCallback((playerName: string): PlayerProgression => {
        const uid = statsKeyForName(playerName);
        const existing = ownValue(visibleProgressions, uid);
        if (existing) return existing;
        let fallback = defaultProgressionsRef.current.get(uid);
        if (!fallback) {
            fallback = createNewProgression(uid);
            defaultProgressionsRef.current.set(uid, fallback);
        }
        return fallback;
    }, [visibleProgressions]);

    return {
        pendingUnlocks,
        progressions,
        visibleProgressions,
        dismissUnlocks,
        getPlayerProgression,
        invalidatePendingEvaluations,
    };
}
