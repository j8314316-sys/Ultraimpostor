

import React, { useEffect, useRef } from 'react';
import { GameState } from '../types';
import { getPartyMessage, getBatteryLevel } from '../utils/partyLogic';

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

    // Battery Monitor
    useEffect(() => {
        const fetchBattery = async () => {
            const level = await getBatteryLevel();
            setBatteryLevel(level);
        };
        fetchBattery();
        const interval = setInterval(fetchBattery, 60000);
        return () => clearInterval(interval);
    }, [setBatteryLevel]);

    const triggerPartyMessage = (phase: 'setup' | 'revealing' | 'discussion' | 'results', winState?: 'civil' | 'impostor' | 'troll', currentPlayerIndexOverride?: number) => {
        const freshState = gameStateRef.current;
        if (!freshState.settings.partyMode) return;
        if (promptTimeoutRef.current) clearTimeout(promptTimeoutRef.current);

        const msg = getPartyMessage(phase, freshState, batteryLevel, winState, currentPlayerIndexOverride);
        setGameState(prev => ({ ...prev, currentDrinkingPrompt: msg }));

        promptTimeoutRef.current = window.setTimeout(() => {
            setGameState(prev => ({ ...prev, currentDrinkingPrompt: "" }));
        }, 8000);
    };

    // Periodic Prompts
    useEffect(() => {
        if (!gameState.settings.partyMode) return;
        const interval = setInterval(() => {
            if (gameState.phase === 'setup') {
                 triggerPartyMessage(gameState.phase);
                 if (navigator.vibrate) navigator.vibrate([100, 50, 100]);
            }
        }, 120000);
        return () => clearInterval(interval);
    }, [gameState.settings.partyMode, gameState.phase, batteryLevel, gameState.partyState.intensity]);

    return { triggerPartyMessage };
};