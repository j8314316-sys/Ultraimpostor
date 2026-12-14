import { useCallback, useEffect, useRef, useState } from 'react';
import { GameState } from '../types';
import { categoryDisplayName } from '../categories';
import {
    getPartyMessage, getBatteryLevel, partyMessageIntervalMs,
    type PartyMessagePhase,
} from '../utils/partyLogic';
import { vibrate } from '../utils/haptics';


export interface PartyPrompt {
    text: string;
    phase: PartyMessagePhase;
}

/**
 * Mensajes Fiesta: estado efímero de UI en el hook (antes vivía en
 * el estado global del juego). Bolsa anti-repetición por pool y
 * objetivos recientes viven en refs de sesión. El temporizador
 * periódico es único y estable: un tick corto comprueba si toca
 * mensaje según frecuencia, sin reiniciarse por cambios de fase,
 * intensidad o batería.
 */
export const usePartyPrompts = (gameState: GameState) => {
    const [partyPrompt, setPartyPrompt] = useState<PartyPrompt | null>(null);
    const [batteryLevel, setBatteryLevel] = useState(100);
    const promptTimeoutRef = useRef<number | null>(null);
    const batteryRef = useRef(100);
    const recentTargetIdsRef = useRef<string[]>([]);
    const bagsRef = useRef<Map<string, string[]>>(new Map());
    const lastPeriodicRef = useRef(Date.now());
    // Estado siempre fresco: los triggers llegan vía setTimeout con
    // closures de renders anteriores (p. ej. al generar la ronda), y
    // {CURRENT_PLAYER} debe nombrar a quien tiene el móvil AHORA.
    const gameStateRef = useRef(gameState);
    gameStateRef.current = gameState;

    const partyMode = gameState.settings.partyMode;

    // Batería: solo se consulta con Fiesta activo.
    useEffect(() => {
        if (!partyMode) return;
        let cancelled = false;
        const fetchBattery = async () => {
            const level = await getBatteryLevel();
            if (!cancelled) {
                batteryRef.current = level;
                setBatteryLevel(level);
            }
        };
        void fetchBattery();
        const interval = setInterval(fetchBattery, 60000);
        return () => { cancelled = true; clearInterval(interval); };
    }, [partyMode]);

    // Ampliar a altavoz a mano: el mensaje se queda hasta descartarlo.
    const holdPartyMessage = useCallback(() => {
        if (promptTimeoutRef.current) clearTimeout(promptTimeoutRef.current);
    }, []);

    const dismissPartyMessage = useCallback(() => {
        if (promptTimeoutRef.current) clearTimeout(promptTimeoutRef.current);
        setPartyPrompt(null);
    }, []);

    const triggerPartyMessage = useCallback((
        phase: PartyMessagePhase,
        currentPlayerIndexOverride?: number
    ) => {
        const freshState = gameStateRef.current;
        if (!freshState.settings.partyMode) return;
        if (promptTimeoutRef.current) clearTimeout(promptTimeoutRef.current);

        // Categoría pública sin delatar: la de la ronda en curso o,
        // en setup, la única seleccionada si hay filtro de una.
        // Solo en setup: en revelado/resultados la categoría es
        // secreta para el impostor hasta descifrar.
        const categoryId = phase === 'setup' && freshState.settings.selectedCategories.length === 1
            ? freshState.settings.selectedCategories[0]
            : undefined;
        const msg = getPartyMessage(phase, freshState, batteryRef.current, currentPlayerIndexOverride, {
            recentTargetIds: recentTargetIdsRef.current,
            onTargetPicked: (id) => {
                recentTargetIdsRef.current = [id, ...recentTargetIdsRef.current].slice(0, 3);
            },
            bags: bagsRef.current,
            categoryName: categoryId ? categoryDisplayName(categoryId) : undefined,
        });
        if (!msg) return;
        setPartyPrompt({ text: msg, phase });

        // En modo altavoz y momento seguro (setup/resultados) el
        // mensaje se queda hasta que la mesa lo descarta; en
        // revelado siempre es aviso breve que no tapa la carta.
        const speakerHold = freshState.settings.partySpeakerMode && phase !== 'revealing';
        if (!speakerHold) {
            promptTimeoutRef.current = window.setTimeout(() => setPartyPrompt(null), 8000);
        }
    }, []);

    // Mensajes periódicos solo en setup, según frecuencia. Tick
    // estable de 5 s: no se reinicia con cada render ni cambio de
    // dependencias; la vibración respeta el ajuste de háptica.
    useEffect(() => {
        if (!partyMode) return;
        const tick = setInterval(() => {
            const fresh = gameStateRef.current;
            if (!fresh.settings.partyMode || fresh.phase !== 'setup') return;
            const intervalMs = partyMessageIntervalMs(fresh.settings.partyMessageFrequency ?? 'normal');
            if (intervalMs === null) return;
            if (Date.now() - lastPeriodicRef.current < intervalMs) return;
            lastPeriodicRef.current = Date.now();
            triggerPartyMessage('setup');
            vibrate([100, 50, 100]);
        }, 5000);
        return () => clearInterval(tick);
    }, [triggerPartyMessage, partyMode]);

    // Limpieza al desmontar: ningún timeout huérfano.
    useEffect(() => () => {
        if (promptTimeoutRef.current) clearTimeout(promptTimeoutRef.current);
    }, []);

    // Apagar Fiesta limpia cualquier mensaje en pantalla.
    useEffect(() => {
        if (!partyMode) dismissPartyMessage();
    }, [partyMode, dismissPartyMessage]);

    return { partyPrompt, triggerPartyMessage, dismissPartyMessage, holdPartyMessage, batteryLevel };
};
