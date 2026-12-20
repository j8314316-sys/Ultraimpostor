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
const PROMPT_MS = 8000;
// Pausa por foco/hover acotada: en revelado el aviso no debe
// quedarse tapando la carta indefinidamente porque el foco
// quedó dentro; a los 16 s se reanuda solo.
const MAX_PAUSE_MS = 16000;

export const usePartyPrompts = (
    gameState: GameState,
    realSessionRounds?: number,
    /** Escena/diálogo modal sobre setup: el periódico no irrumpe. */
    periodicSuppressed = false
) => {
    const [partyPrompt, setPartyPrompt] = useState<PartyPrompt | null>(null);
    const [partyPaused, setPartyPaused] = useState(false);
    const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
    const promptTimeoutRef = useRef<number | null>(null);
    const pauseCapRef = useRef<number | null>(null);
    const deadlineRef = useRef(0);
    // null = sin caducidad (altavoz retenido); número = ms que
    // quedan cuando está pausado.
    const remainingRef = useRef<number | null>(null);
    const pausedRef = useRef(false);
    const batteryRef = useRef<number | null>(null);
    const recentTargetIdsRef = useRef<string[]>([]);
    const bagsRef = useRef<Map<string, string[]>>(new Map());
    const lastPeriodicRef = useRef(Date.now());
    // Estado siempre fresco: los triggers llegan vía setTimeout con
    // closures de renders anteriores (p. ej. al generar la ronda), y
    // {CURRENT_PLAYER} debe nombrar a quien tiene el móvil AHORA.
    const gameStateRef = useRef(gameState);
    gameStateRef.current = gameState;
    // Contador real (no el de la foto sellada) para los mensajes:
    // no deriva de roles y el cierre contaba una ronda menos.
    const realRoundsRef = useRef(realSessionRounds);
    realRoundsRef.current = realSessionRounds;
    const suppressedRef = useRef(periodicSuppressed);
    suppressedRef.current = periodicSuppressed;
    const promptRef = useRef<PartyPrompt | null>(null);
    promptRef.current = partyPrompt;

    const partyMode = gameState.settings.partyMode;

    // Batería: solo se consulta con Fiesta activo.
    useEffect(() => {
        if (!partyMode) return;
        let cancelled = false;
        const fetchBattery = async () => {
            // En segundo plano no hace falta el dato: se refresca
            // al volver (siguiente tick de 60 s en primer plano).
            if (document.hidden) return;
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

    const clearTimers = useCallback(() => {
        if (promptTimeoutRef.current) clearTimeout(promptTimeoutRef.current);
        if (pauseCapRef.current) clearTimeout(pauseCapRef.current);
        promptTimeoutRef.current = null;
        pauseCapRef.current = null;
    }, []);

    const scheduleExpiry = useCallback((ms: number) => {
        deadlineRef.current = Date.now() + ms;
        remainingRef.current = ms;
        promptTimeoutRef.current = window.setTimeout(() => {
            promptTimeoutRef.current = null;
            remainingRef.current = null;
            pausedRef.current = false;
            setPartyPaused(false);
            setPartyPrompt(null);
        }, ms);
    }, []);

    // Pausa al enfocar/hover sobre el aviso (teclado/ratón): quien
    // está leyendo o a punto de pulsar Ampliar/Descartar no pierde
    // el mensaje a los 8 s. TalkBack al deslizar no siempre dispara
    // focusin DOM; Ampliar sigue siendo la vía de lectura completa.
    const resumePartyMessage = useCallback(() => {
        if (!pausedRef.current) return;
        pausedRef.current = false;
        setPartyPaused(false);
        if (pauseCapRef.current) clearTimeout(pauseCapRef.current);
        pauseCapRef.current = null;
        if (remainingRef.current !== null) scheduleExpiry(remainingRef.current);
    }, [scheduleExpiry]);

    const pausePartyMessage = useCallback(() => {
        if (pausedRef.current || remainingRef.current === null ||
            promptTimeoutRef.current === null) return;
        remainingRef.current = Math.max(0, deadlineRef.current - Date.now());
        clearTimeout(promptTimeoutRef.current);
        promptTimeoutRef.current = null;
        pausedRef.current = true;
        setPartyPaused(true);
        pauseCapRef.current = window.setTimeout(resumePartyMessage, MAX_PAUSE_MS);
    }, [resumePartyMessage]);

    // Ampliar a altavoz a mano: el mensaje se queda hasta descartarlo.
    const holdPartyMessage = useCallback(() => {
        clearTimers();
        remainingRef.current = null;
        pausedRef.current = false;
        setPartyPaused(false);
    }, [clearTimers]);

    const dismissPartyMessage = useCallback(() => {
        clearTimers();
        remainingRef.current = null;
        pausedRef.current = false;
        setPartyPaused(false);
        setPartyPrompt(null);
    }, [clearTimers]);

    const triggerPartyMessage = useCallback((
        phase: PartyMessagePhase,
        currentPlayerIndexOverride?: number
    ) => {
        const freshState = gameStateRef.current;
        if (!freshState.settings.partyMode) return;
        // Nadie lo ve en segundo plano y el aviso caducaría oculto;
        // mejor perderlo que encontrarlo a medias al volver.
        if (document.hidden) return;
        if (promptTimeoutRef.current) clearTimeout(promptTimeoutRef.current);
        promptTimeoutRef.current = null;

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
            nightRounds: realRoundsRef.current,
        });
        if (!msg) return;
        setPartyPrompt({ text: msg, phase });

        // En modo altavoz y momento seguro (setup/resultados) el
        // mensaje se queda hasta que la mesa lo descarta; en
        // revelado siempre es aviso breve que no tapa la carta.
        const speakerHold = freshState.settings.partySpeakerMode && phase !== 'revealing';
        if (speakerHold) {
            remainingRef.current = null;
            pausedRef.current = false;
            setPartyPaused(false);
            if (pauseCapRef.current) clearTimeout(pauseCapRef.current);
            pauseCapRef.current = null;
        } else if (pausedRef.current) {
            // Mensaje nuevo con el foco dentro: sigue pausado con
            // el tiempo completo; el tope de pausa original manda.
            remainingRef.current = PROMPT_MS;
        } else {
            scheduleExpiry(PROMPT_MS);
        }
    }, [scheduleExpiry]);

    // Mensajes periódicos solo en setup, según frecuencia. Tick
    // estable de 5 s: no se reinicia con cada render ni cambio de
    // dependencias; la vibración respeta el ajuste de háptica.
    useEffect(() => {
        if (!partyMode) return;
        const tick = setInterval(() => {
            const fresh = gameStateRef.current;
            if (!fresh.settings.partyMode || fresh.phase !== 'setup') return;
            // En segundo plano (bloqueo, otra app) no se dispara
            // mensaje ni vibración: el móvil en el bolsillo no debe
            // vibrar por un aviso de mesa. La cadencia se reinicia
            // para que al volver no salte uno al instante.
            if (document.hidden || suppressedRef.current) {
                lastPeriodicRef.current = Date.now();
                return;
            }
            // Altavoz retenido: el periódico no sustituye el
            // mensaje que la mesa aún no ha descartado.
            if (fresh.settings.partySpeakerMode && promptRef.current) {
                lastPeriodicRef.current = Date.now();
                return;
            }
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
        if (pauseCapRef.current) clearTimeout(pauseCapRef.current);
    }, []);

    // Apagar Fiesta limpia cualquier mensaje en pantalla.
    useEffect(() => {
        if (!partyMode) dismissPartyMessage();
    }, [partyMode, dismissPartyMessage]);

    return {
        partyPrompt, partyPaused, triggerPartyMessage, dismissPartyMessage,
        holdPartyMessage, pausePartyMessage, resumePartyMessage, batteryLevel,
    };
};
