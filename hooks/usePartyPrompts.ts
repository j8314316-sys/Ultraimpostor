import React, { useCallback, useEffect, useRef } from 'react';
import { GameState } from '../types';
import { getPartyMessage, getBatteryLevel, type PartyMessagePhase } from '../utils/partyLogic';

export const usePartyPrompts = (
    gameState: GameState,
    setGameState: React.Dispatch<React.SetStateAction<GameState>>,
    batteryLevel: number,
    setBatteryLevel: (level: number) => void
) => {
    const promptTimeoutRef = useRef<number | null>(null);
    // Estado siempre fresco: los triggers llegan vía setTimeout con
    // closures de renders anteriores (p. ej. al generar la ronda), y
    // {CURRENT_PLAYER} debe nombrar a quien tiene el móvil AHORA
    // según gameData, no a quien lo tenía en el render capturado.
    const gameStateRef = useRef(gameState);
    gameStateRef.current = gameState;
    // Objetivos de reto recientes en la sesión: {TARGET} es sorteo
    // con memoria, sin usar datos de la ronda ni estadísticas.
    const recentTargetIdsRef = useRef<string[]>([]);

    const partyMode = gameState.settings.partyMode;

    // Batería: solo se consulta con Fiesta activo (antes, cada
    // minuto siempre, aunque el modo estuviera apagado).
    useEffect(() => {
        if (!partyMode) return;
        let cancelled = false;
        const fetchBattery = async () => {
            const level = await getBatteryLevel();
            if (!cancelled) setBatteryLevel(level);
        };
        void fetchBattery();
        const interval = setInterval(fetchBattery, 60000);
        return () => { cancelled = true; clearInterval(interval); };
    }, [partyMode, setBatteryLevel]);

    const dismissPartyMessage = useCallback(() => {
        if (promptTimeoutRef.current) clearTimeout(promptTimeoutRef.current);
        setGameState(prev => prev.currentDrinkingPrompt
            ? { ...prev, currentDrinkingPrompt: '' }
            : prev);
    }, [setGameState]);

    const triggerPartyMessage = useCallback((
        phase: PartyMessagePhase,
        currentPlayerIndexOverride?: number
    ) => {
        const freshState = gameStateRef.current;
        if (!freshState.settings.partyMode) return;
        if (promptTimeoutRef.current) clearTimeout(promptTimeoutRef.current);

        const msg = getPartyMessage(phase, freshState, batteryLevel, currentPlayerIndexOverride, {
            recentTargetIds: recentTargetIdsRef.current,
            onTargetPicked: (id) => {
                recentTargetIdsRef.current = [id, ...recentTargetIdsRef.current].slice(0, 3);
            },
        });
        if (!msg) return;
        setGameState(prev => ({ ...prev, currentDrinkingPrompt: msg }));

        promptTimeoutRef.current = window.setTimeout(() => {
            setGameState(prev => ({ ...prev, currentDrinkingPrompt: '' }));
        }, 8000);
    }, [batteryLevel, setGameState]);

    // Mensajes periódicos solo en setup (en revelado, solo al pasar
    // el móvil; en resultados, el cierre neutro). La vibración
    // respeta el ajuste de háptica.
    const phase = gameState.phase;
    const intensity = gameState.partyState.intensity;
    useEffect(() => {
        if (!partyMode) return;
        const interval = setInterval(() => {
            const fresh = gameStateRef.current;
            if (fresh.phase === 'setup') {
                triggerPartyMessage('setup');
                if (fresh.settings.hapticFeedback && navigator.vibrate) {
                    navigator.vibrate([100, 50, 100]);
                }
            }
        }, 120000);
        return () => clearInterval(interval);
    }, [partyMode, phase, intensity, triggerPartyMessage]);

    return { triggerPartyMessage, dismissPartyMessage };
};
