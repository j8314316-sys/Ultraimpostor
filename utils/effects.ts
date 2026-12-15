import { prefersReducedMotion } from '../hooks/useDialog';

/**
 * Confetti cargado bajo demanda (Fase 4): canvas-confetti ya no
 * entra en el chunk inicial; solo se descarga cuando un efecto lo
 * necesita de verdad. Con prefers-reduced-motion no se dispara.
 *
 * Un efecto ya en curso se cancela al pasar a segundo plano: el
 * rAF del canvas y la animación CSS se congelan ocultos y se
 * reanudaban al desbloquear, así que la sacudida/partículas rojas
 * del impostor (sin modo discreto) podían verse en manos de la
 * siguiente persona aunque la carta ya se hubiera tapado sola.
 * El aviso de apagar el modo discreto cubre distinguirse mientras
 * se revela, no que el efecto sobreviva al bloqueo.
 */
let loadedConfetti: { reset: () => void } | null = null;
let shakeTimeout = 0;
let hideListenerInstalled = false;

const cancelEffects = () => {
    try { loadedConfetti?.reset(); } catch { /* decoración */ }
    if (shakeTimeout) {
        window.clearTimeout(shakeTimeout);
        shakeTimeout = 0;
    }
    if (document.body) document.body.style.animation = '';
};

const installHideListener = () => {
    if (hideListenerInstalled || typeof document === 'undefined') return;
    hideListenerInstalled = true;
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) cancelEffects();
    });
    // pagehide no siempre trae document.hidden ya a true.
    window.addEventListener('pagehide', cancelEffects);
};

export const fireConfetti = async (
    options: Record<string, unknown>
): Promise<void> => {
    if (prefersReducedMotion()) return;
    // Oculta no se dispara: el import puede resolver tras ocultar
    // y el confetti caducaría sin que nadie lo vea.
    if (typeof document !== 'undefined' && document.hidden) return;
    try {
        const { default: confetti } = await import('canvas-confetti');
        loadedConfetti = confetti;
        installHideListener();
        // Recomprobar tras el import: puede haber resuelto ya oculta.
        if (typeof document !== 'undefined' && document.hidden) return;
        confetti(options as Parameters<typeof confetti>[0]);
    } catch {
        // Sin confetti no pasa nada: es decoración.
    }
};

export const revealImpostorEffect = () => {
    if (prefersReducedMotion()) return;
    installHideListener();
    // Partículas rojas estilo "sangre digital" (solo sin modo discreto)
    const defaults = {
        origin: { y: 0.5 },
        colors: ['#ef4444', '#dc2626', '#991b1b', '#7f1d1d'],
        shapes: ['circle', 'square'],
        scalar: 0.8,
        gravity: 2,
        drift: 0,
        ticks: 200,
    };
    void fireConfetti({ ...defaults, particleCount: 25, angle: 60, spread: 55, origin: { x: 0, y: 0.5 } });
    void fireConfetti({ ...defaults, particleCount: 25, angle: 120, spread: 55, origin: { x: 1, y: 0.5 } });

    if (document.body) {
        document.body.style.animation = 'shake 0.5s ease-in-out';
        if (shakeTimeout) window.clearTimeout(shakeTimeout);
        shakeTimeout = window.setTimeout(() => {
            shakeTimeout = 0;
            if (document.body) document.body.style.animation = '';
        }, 500);
    }
};
