import { useCallback, useEffect, useRef, useState } from 'react';
import {
    CLOCK_REST_AFTER_MS,
    CLOCK_REST_SHIFT_MS,
    CLOCK_REST_WAKE_LOCK_RELEASE_MS,
    clockRestOffset,
} from '../utils/clockRest';

/**
 * Modo reposo de la pantalla del reloj (ver utils/clockRest.ts).
 *
 * - `enabled`: el ajuste está activado y estamos en la pantalla del
 *   reloj sin nada abierto encima. Al pasar a false todo se limpia:
 *   temporizadores, desplazamiento y wake lock.
 * - `running`: el reloj está en marcha (ni pausa manual ni pausa de
 *   la app). El reposo visual (atenuado + desplazamiento) entra
 *   igual con el reloj en pausa —la pantalla estática quema lo
 *   mismo—, pero el wake lock solo se pide con el reloj en marcha:
 *   en pausa que la pantalla duerma cuando quiera el sistema.
 *
 * Wake lock: se pide al entrar con el reloj en marcha y se suelta a
 * los 10 min sin tocar, para que el sistema pueda apagar. Al
 * despertar (toque o vuelta a primer plano) se vuelve a pedir si el
 * reloj sigue en marcha. Sin soporte o con rechazo, no pasa nada.
 *
 * El primer toque en reposo solo despierta: quien usa el hook lo
 * captura antes de que llegue a los botones (ver ResultsView).
 */
export function useClockRest(enabled: boolean, running: boolean): {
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

    // Temporizadores de reposo y de suelta del wake lock. Un solo
    // timeout por umbral, re-armados con cada actividad; limpieza
    // total al salir de la pantalla o desactivar el ajuste.
    const [wakeLockReleased, setWakeLockReleased] = useState(false);
    useEffect(() => {
        if (!enabled) {
            setResting(false);
            setShiftStep(0);
            setWakeLockReleased(false);
            return;
        }
        setWakeLockReleased(false);
        const restTimer = window.setTimeout(
            () => setResting(true), CLOCK_REST_AFTER_MS);
        const releaseTimer = window.setTimeout(
            () => setWakeLockReleased(true), CLOCK_REST_WAKE_LOCK_RELEASE_MS);
        const onVisibility = () => {
            // Al volver a primer plano (desbloquear, cambiar de app)
            // la pantalla se despierta: quien vuelve quiere ver el
            // reloj, y el tiempo ya va por marcas de tiempo.
            if (!document.hidden && restingRef.current) wake();
        };
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            window.clearTimeout(restTimer);
            window.clearTimeout(releaseTimer);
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

    // Wake lock con sentido: pantalla encendida pero atenuada
    // mientras el reloj corre; soltado a los 10 min sin tocar.
    const wakeLockWanted = enabled && running && !wakeLockReleased;
    useEffect(() => {
        if (!wakeLockWanted || !('wakeLock' in navigator)) return;
        let sentinel: WakeLockSentinel | null = null;
        let requesting = false;
        let cancelled = false;

        const request = async () => {
            if (cancelled || document.hidden || sentinel || requesting) return;
            requesting = true;
            try {
                const next = await navigator.wakeLock.request('screen');
                if (cancelled || sentinel) {
                    void next.release().catch(() => { /* ya liberado */ });
                    return;
                }
                sentinel = next;
                next.addEventListener('release', () => {
                    if (sentinel === next) sentinel = null;
                });
            } catch {
                // Rechazado (ahorro de batería, pestaña oculta…):
                // se reintentará al volver a primer plano.
                if (!cancelled) sentinel = null;
            } finally {
                requesting = false;
            }
        };

        const onVisibility = () => {
            if (!document.hidden) void request();
        };

        void request();
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            cancelled = true;
            document.removeEventListener('visibilitychange', onVisibility);
            const current = sentinel;
            sentinel = null;
            if (current) void current.release().catch(() => { /* ya liberado */ });
        };
    }, [wakeLockWanted]);

    return {
        resting: enabled && resting,
        offset: clockRestOffset(shiftStep),
        wake,
    };
}
