import { useCallback, useEffect, useRef, useState } from 'react';
import {
    CLOCK_REST_AFTER_MS,
    CLOCK_REST_SHIFT_MS,
    clockRestOffset,
} from '../utils/clockRest';

/**
 * Modo reposo de la pantalla del reloj (ver utils/clockRest.ts).
 *
 * - `enabled`: el ajuste está activado y estamos en la pantalla del
 *   reloj sin nada abierto encima. Al pasar a false todo se limpia:
 *   temporizadores y desplazamiento.
 *
 * El wake lock NO vive aquí (noche 2026-12-20): apagar «Reposo del
 * reloj» solo debe quitar el atenuado, no dejar que la pantalla se
 * apague a mitad del debate con el reloj en marcha —el manual
 * promete pantalla encendida en marcha—, y revisar una carta
 * tampoco debe soltarlo. Lo pide ResultsView con useWakeLock
 * (caduca a los 10 min sin tocar, igual que antes).
 *
 * El primer toque en reposo solo despierta: quien usa el hook lo
 * captura antes de que llegue a los botones (ver ResultsView).
 */
export function useClockRest(enabled: boolean): {
    resting: boolean;
    offset: { x: number; y: number };
    wake: () => void;
} {
    const [resting, setResting] = useState(false);
    const [shiftStep, setShiftStep] = useState(0);
    // Generación de actividad: cada toque re-arma los temporizadores.
    const [activityEpoch, setActivityEpoch] = useState(0);
    const restingRef = useRef(false);
    restingRef.current = resting;

    const wake = useCallback(() => {
        setResting(false);
        setShiftStep(0);
        setActivityEpoch(epoch => epoch + 1);
    }, []);

    // Temporizador de reposo, re-armado con cada actividad;
    // limpieza total al salir de la pantalla o desactivar el ajuste.
    useEffect(() => {
        if (!enabled) {
            setResting(false);
            setShiftStep(0);
            return;
        }
        const restTimer = window.setTimeout(
            () => setResting(true), CLOCK_REST_AFTER_MS);
        const onVisibility = () => {
            // Al volver a primer plano (desbloquear, cambiar de app)
            // la pantalla se despierta siempre, no solo si ya estaba
            // en reposo: bloquear a los 30 s y desbloquear minutos
            // después disparaba el temporizador al volver y metía
            // el reposo justo al desbloquear, comiéndose un toque.
            // El tiempo ya va por marcas de tiempo.
            if (!document.hidden) wake();
        };
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            window.clearTimeout(restTimer);
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, [enabled, activityEpoch, wake]);

    // Desplazamiento anti-quemado: un paso por minuto, solo en
    // reposo. Transform barato, sin repintados en bucle.
    useEffect(() => {
        if (!enabled || !resting) return;
        const shiftTimer = window.setInterval(
            () => setShiftStep(step => step + 1), CLOCK_REST_SHIFT_MS);
        return () => window.clearInterval(shiftTimer);
    }, [enabled, resting]);

    return {
        resting: enabled && resting,
        offset: clockRestOffset(shiftStep),
        wake,
    };
}
