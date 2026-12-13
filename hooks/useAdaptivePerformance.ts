import { useEffect, useState } from 'react';

/**
 * Rendimiento adaptativo (Fase 4): mide el frame time con rAF en
 * ventanas cortas y activa el modo ligero si el dispositivo va
 * sostenidamente lento, con histéresis para no oscilar.
 *
 * - Solo mide cuando `enabled` (preferencia «auto»): en manual/off
 *   no hay bucle y no se gasta batería.
 * - Ventanas de ~2 s separadas por pausas de ~6 s; tras decidir
 *   «ligero» sigue comprobando de vez en cuando por si el
 *   dispositivo se recupera (p. ej. deja de estar caliente).
 * - Umbrales: entra en ligero si la mediana supera 26 ms en dos
 *   ventanas seguidas; sale si baja de 17 ms en dos seguidas.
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
        let slowWindows = 0;
        let fastWindows = 0;
        let isLow = false;

        const measureWindow = () => {
            if (cancelled) return;
            if (document.visibilityState !== 'visible') {
                timer = window.setTimeout(measureWindow, 4000);
                return;
            }
            const deltas: number[] = [];
            let last = performance.now();
            const started = last;
            const tick = (now: number) => {
                if (cancelled) return;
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
                if (!isLow) {
                    slowWindows = median > 26 ? slowWindows + 1 : 0;
                    if (slowWindows >= 2) {
                        isLow = true;
                        slowWindows = 0;
                        fastWindows = 0;
                        setLow(true);
                    }
                } else {
                    fastWindows = median < 17 ? fastWindows + 1 : 0;
                    if (fastWindows >= 2) {
                        isLow = false;
                        fastWindows = 0;
                        slowWindows = 0;
                        setLow(false);
                    }
                }
                timer = window.setTimeout(measureWindow, 6000);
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
