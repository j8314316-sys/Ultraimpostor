import { prefersReducedMotion } from '../hooks/useDialog';

/**
 * Confetti cargado bajo demanda (Fase 4): canvas-confetti ya no
 * entra en el chunk inicial; solo se descarga cuando un efecto lo
 * necesita de verdad. Con prefers-reduced-motion no se dispara.
 */
export const fireConfetti = async (
    options: Record<string, unknown>
): Promise<void> => {
    if (prefersReducedMotion()) return;
    try {
        const { default: confetti } = await import('canvas-confetti');
        confetti(options as Parameters<typeof confetti>[0]);
    } catch {
        // Sin confetti no pasa nada: es decoración.
    }
};

export const revealImpostorEffect = () => {
    if (prefersReducedMotion()) return;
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
        setTimeout(() => {
            if (document.body) document.body.style.animation = '';
        }, 500);
    }
};
