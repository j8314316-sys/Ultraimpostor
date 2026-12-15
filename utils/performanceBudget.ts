/**
 * Presupuesto de rendimiento (revisión 2026-12-13, tras prueba en
 * OnePlus 9 / Brave: la app calentaba el teléfono en reposo).
 *
 * Causas raíz medidas por código:
 * - Canvas de partículas a pantalla completa con DPR 1,5: en un
 *   1080×2400 son 1620×3600 = 5,8 Mpx limpiados y repintados a
 *   30 fps para siempre, incluso en setup sin tocar nada.
 * - `filter: blur()` CSS sobre ese canvas: una pasada de desenfoque
 *   de pantalla completa por fotograma.
 * - Paneles `backdrop-blur` sobre un fondo animado: el compositor
 *   re-desenfoca cada panel en cada fotograma del fondo.
 * - El modo ligero ponía `backdrop-filter: blur(4px)` a TODOS los
 *   elementos (index.css), creando miles de capas de composición:
 *   rompía la interfaz y empeoraba el rendimiento que debía salvar.
 * - El canvas leía fps/nº de partículas solo al montar: activar el
 *   modo ligero no lo aligeraba.
 *
 * Este módulo es puro y sin dependencias para poder testearlo desde
 * scripts/test-performance.mjs.
 */

/** DPR máximo del canvas de fondo: partículas blandas, 1 basta. */
export const BACKGROUND_MAX_DPR = 1;
/** FPS del fondo en modo normal (partículas lentas: 24 sobra). */
export const BACKGROUND_FPS = 24;
// En ligero el canvas no anima: un fotograma estático (el manual
// promete «sin animaciones continuas»); no hay FPS ligero que valga.
/** Tope de partículas en modo normal / ligero. */
export const BACKGROUND_MAX_PARTICLES = 60;
export const BACKGROUND_MAX_PARTICLES_LOW = 20;

/**
 * Decisión adaptativa con histéresis anti-oscilación.
 *
 * Antes: entraba en ligero con mediana >26 ms en 2 ventanas y salía
 * con <17 ms en 2 ventanas. En una pantalla de 120 Hz eso oscila:
 * ligero → fotogramas rápidos → sale → fondo pesado → entra… cada
 * ~16 s, con el consiguiente baile de interfaz. Ahora salir exige
 * fotogramas realmente rápidos (<12 ms, ~83 fps sostenidos) en 3
 * ventanas y una estancia mínima en ligero.
 */
export interface AdaptiveState {
    low: boolean;
    slowWindows: number;
    fastWindows: number;
    /** Instante (ms) en que entró en ligero; 0 si no está. */
    lowSince: number;
}

export const ADAPTIVE_ENTER_MEDIAN_MS = 26;
export const ADAPTIVE_EXIT_MEDIAN_MS = 12;
export const ADAPTIVE_ENTER_WINDOWS = 3;
export const ADAPTIVE_EXIT_WINDOWS = 3;
export const ADAPTIVE_MIN_LOW_MS = 60_000;

/**
 * Umbrales relativos a la frecuencia de refresco real (baseline =
 * percentil 10 del delta entre fotogramas: ~8,3 ms a 120 Hz,
 * ~16,7 ms a 60 Hz). Con umbrales absolutos el automático nunca
 * entraba en el OnePlus 9 de Jose: la GPU se calentaba pero el
 * hilo principal seguía entregando fotogramas a 120 Hz y la
 * mediana no pasaba de 26 ms; y en un teléfono de 60 Hz, una vez
 * dentro, salir era imposible (mediana mínima 16,7 > 12).
 * - Entrar: mediana > 1,8× baseline, acotado a [20, 26] ms y en
 *   3 ventanas seguidas. El suelo de 20 ms evita el falso positivo
 *   visto en QA web: un escritorio de 120 Hz limitado a 60 fps
 *   (mediana 16,7 ms) va fluido y no necesita ligero; en el móvil,
 *   caer por debajo de ~50 fps sostenidos sí entra.
 * - Salir: mediana < 1,25× baseline (sostiene el refresco),
 *   acotado a [12, 21] ms.
 */
export const adaptiveEnterThresholdMs = (baselineMs: number): number =>
    Math.min(ADAPTIVE_ENTER_MEDIAN_MS, Math.max(20, baselineMs * 1.8));
export const adaptiveExitThresholdMs = (baselineMs: number): number =>
    Math.min(21, Math.max(ADAPTIVE_EXIT_MEDIAN_MS, baselineMs * 1.25));

export const initialAdaptiveState = (): AdaptiveState => ({
    low: false,
    slowWindows: 0,
    fastWindows: 0,
    lowSince: 0,
});

/** Una ventana de medición (~2 s) -> nuevo estado. Puro. */
export const adaptiveStep = (
    state: AdaptiveState,
    medianFrameMs: number,
    now: number,
    baselineMs: number = 1000 / 120
): AdaptiveState => {
    if (!state.low) {
        const slowWindows = medianFrameMs > adaptiveEnterThresholdMs(baselineMs)
            ? state.slowWindows + 1
            : 0;
        if (slowWindows >= ADAPTIVE_ENTER_WINDOWS) {
            return { low: true, slowWindows: 0, fastWindows: 0, lowSince: now };
        }
        return { ...state, slowWindows, fastWindows: 0 };
    }
    const fastWindows = medianFrameMs < adaptiveExitThresholdMs(baselineMs)
        ? state.fastWindows + 1
        : 0;
    const stayedLongEnough = now - state.lowSince >= ADAPTIVE_MIN_LOW_MS;
    if (fastWindows >= ADAPTIVE_EXIT_WINDOWS && stayedLongEnough) {
        return initialAdaptiveState();
    }
    return { ...state, fastWindows, slowWindows: 0 };
};

/**
 * Pausa entre ventanas de medición adaptativa. En normal, backoff
 * tras ventanas sanas. En ligero medir cada 8 s era despilfarro:
 * salir exige estancia mínima de 60 s y 3 ventanas rápidas, así que
 * durante la estancia se espera (tope 30 s) y después se mide cada
 * 15 s, suficiente para salir sin mantener el vsync despierto.
 */
export const adaptivePauseMs = (
    state: AdaptiveState,
    stableWindows: number,
    now: number
): number => {
    if (!state.low) {
        return Math.min(60000, 6000 * 2 ** Math.min(4, stableWindows));
    }
    const remainingMinStay = ADAPTIVE_MIN_LOW_MS - (now - state.lowSince);
    return Math.max(15000, Math.min(30000, remainingMinStay));
};
