import { useState, useEffect, useCallback, useRef } from 'react';
import { GameState, PlayerProgression, ProgressionUnlockEvent } from '../types';
import { evaluateProgression, localDayKey } from '../utils/progression/engine';
import { loadAllProgressions, saveAllProgressions, getProgression } from '../utils/progression/storage';
import { getVault } from '../utils/core/vault';
import { createPlayerId, statsKeyForName } from '../utils/identity';

const SESSION_ID_KEY = 'impostor_session_id_v1';

/** Sesión = arranque de la app (sessionStorage sobrevive a recargas). */
const getSessionId = (): string => {
    try {
        const existing = sessionStorage.getItem(SESSION_ID_KEY);
        if (existing) return existing;
        const created = createPlayerId();
        sessionStorage.setItem(SESSION_ID_KEY, created);
        return created;
    } catch {
        return 'sesion-sin-storage';
    }
};

export function useProgression(gameState: GameState) {
    const [progressions, setProgressions] = useState<Record<string, PlayerProgression>>(() => loadAllProgressions());
    const [pendingUnlocks, setPendingUnlocks] = useState<ProgressionUnlockEvent[]>([]);
    const lastEvaluatedLogId = useRef<string>('');

    // La XP se evalúa al llegar a resultados de una ronda CONFIRMADA.
    // La idempotencia real vive en appliedRoundIds por perfil: recargar
    // en resultados (o re-evaluar) no duplica XP ni contadores.
    useEffect(() => {
        if (gameState.phase !== 'results') return;
        const matchLog = gameState.history.matchLogs[0];
        if (!matchLog) return;
        if (matchLog.id === lastEvaluatedLogId.current) return;
        // Solo rondas confirmadas en esta sesión de revelado: el log
        // debe ser el de la pendingRound confirmada o estar registrado.
        const confirmedIds = gameState.history.confirmedRoundIds || [];
        if (gameState.pendingRound && gameState.pendingRound.id !== matchLog.id) return;
        if (!gameState.pendingRound && !confirmedIds.includes(matchLog.id)) return;
        lastEvaluatedLogId.current = matchLog.id;

        const currentProgressions = loadAllProgressions();
        const allUnlocks: ProgressionUnlockEvent[] = [];
        const updatedProgressions = { ...currentProgressions };
        const context = {
            sessionId: getSessionId(),
            dayKey: localDayKey(),
            now: Date.now(),
        };

        for (const player of gameState.gameData) {
            const uid = statsKeyForName(player.name);
            const prog = getProgression(uid, currentProgressions);
            const vault = getVault(uid, gameState.history.playerStats);

            const { updatedProgression, unlocks } = evaluateProgression(
                player.name,
                prog,
                vault,
                matchLog,
                player,
                gameState,
                gameState.gameData,
                context
            );

            updatedProgressions[uid] = updatedProgression;
            allUnlocks.push(...unlocks.map(u => ({ ...u, description: `${player.name}: ${u.description || u.name}` })));
        }

        setProgressions(updatedProgressions);
        saveAllProgressions(updatedProgressions);

        if (allUnlocks.length > 0 && !gameState.settings.disableUnlockPopups) {
            setPendingUnlocks(allUnlocks);
        }
    }, [gameState.phase, gameState.history.matchLogs, gameState.pendingRound, gameState.settings.disableUnlockPopups]);

    const dismissUnlocks = useCallback(() => {
        setPendingUnlocks([]);
    }, []);

    const getPlayerProgression = useCallback((playerName: string): PlayerProgression => {
        const uid = statsKeyForName(playerName);
        return progressions[uid] || getProgression(uid);
    }, [progressions]);

    return { pendingUnlocks, progressions, dismissUnlocks, getPlayerProgression };
}
