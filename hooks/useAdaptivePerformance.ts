import { useEffect, useState } from 'react';
import {
    adaptivePauseMs,
    adaptiveStep,
    initialAdaptiveState,
    type AdaptiveState,
} from '../utils/performanceBudget';

/**
 * Rendimiento adaptativo: mide el frame time con rAF en ventanas
 * cortas y activa el modo ligero si el dispositivo va
 * sostenidamente lento. La decisión (histéresis anti-oscilación,
 * estancia mínima en ligero) vive en utils/performanceBudget.ts y
 * está testeada en scripts/test-performance.mjs.
 *
 * - Solo mide cuando `enabled` (preferencia «auto»): en manual/off
 *   no hay bucle y no se gasta batería.
 * - Ventanas de ~2 s separadas por pausas de ~6 s que se alargan
 *   (backoff hasta 60 s) tras ventanas estables y sanas: en reposo
 *   absoluto no se mide un 25 % del tiempo para siempre. Con la
 *   pestaña oculta no se mide.
 */
export function useAdaptivePerformance(enabled: boolean): boolean {
    const [low, setLow] = useState(false);

    useEffect(() => {
        if (!enabled) {
            setLow(false);
            return;
        }
        let cancelled = false;
        let raf = 0;
        let timer = 0;
        let state: AdaptiveState = initialAdaptiveState();
        let stableWindows = 0;

        const measureWindow = () => {
            if (cancelled) return;
            // En reposo (data-idle) todo está pausado: medir daría
            // un «sano» falso y despertaría el vsync sin necesidad.
            if (document.visibilityState !== 'visible' || !document.hasFocus()
                || document.documentElement.dataset.idle === 'true') {
                timer = window.setTimeout(measureWindow, 4000);
                return;
            }
            const deltas: number[] = [];
            let last = performance.now();
            const started = last;
            const tick = (now: number) => {
                if (cancelled) return;
                // Ventana contaminada (cambio de pestaña/ventana,
                // suspensión): se descarta, no cuenta como lenta.
                if (now - last > 1000 || document.visibilityState !== 'visible') {
                    timer = window.setTimeout(measureWindow, 4000);
                    return;
                }
                deltas.push(now - last);
                last = now;
                if (now - started < 2000) {
                    raf = requestAnimationFrame(tick);
                    return;
                }
                // Mediana robusta frente a tirones puntuales (GC, etc.).
                const sorted = deltas.slice(2).sort((a, b) => a - b);
                const median = sorted.length
                    ? sorted[Math.floor(sorted.length / 2)]
                    : 16;
                // Baseline de refresco (p10): umbrales relativos,
                // ver performanceBudget.ts. Sin esto, a 120 Hz el
                // automático nunca entraba pese al calor.
                const baseline = sorted.length
                    ? sorted[Math.floor(sorted.length * 0.1)]
                    : 1000 / 60;
                const next = adaptiveStep(state, median, now, baseline);
                if (next.low !== state.low) setLow(next.low);
                state = next;
                // Backoff en reposo sano; cualquier ventana lenta o
                // en ligero vuelve al ritmo corto.
                stableWindows = !next.low && median <= baseline * 1.5
                    ? stableWindows + 1 : 0;
                const pause = adaptivePauseMs(next, stableWindows, now);
                timer = window.setTimeout(measureWindow, pause);
            };
            raf = requestAnimationFrame(tick);
        };

        // Primera ventana tras el arranque, sin competir con la carga.
        timer = window.setTimeout(measureWindow, 2500);
        return () => {
            cancelled = true;
            cancelAnimationFrame(raf);
            window.clearTimeout(timer);
        };
    }, [enabled]);

    return low;
}
