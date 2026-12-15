import { MemoryModeConfig, MemoryTimeMultiplier } from '../types';

/** Multiplicadores de tiempo de Memoria que la UI ofrece. */
export const MEMORY_TIME_MULTIPLIERS: readonly MemoryTimeMultiplier[] = [1, 1.5, 2];

/**
 * Sanea un multiplicador venido de disco/importación: solo valen
 * los tres ofrecidos; cualquier otra cosa cae al respaldo (que a
 * su vez se sanea, por si el respaldo también venía sucio).
 */
export const sanitizeMemoryTimeMultiplier = (
    raw: unknown,
    fallback: unknown = 1
): MemoryTimeMultiplier => {
    if (raw === 1 || raw === 1.5 || raw === 2) return raw;
    if (fallback === 1 || fallback === 1.5 || fallback === 2) return fallback;
    return 1;
};

/**
 * Segundos reales que las palabras quedan visibles: base de la
 * dificultad × multiplicador, redondeado AL ALZA para que el
 * tiempo extra nunca se quede corto (7 s × 1,5 = 11 s, no 10).
 * Único sitio donde se calcula: carta, ajustes y sala pintan y
 * cuentan este mismo número.
 */
export const effectiveMemorySeconds = (
    config: Pick<MemoryModeConfig, 'displayTime' | 'timeMultiplier'>
): number => {
    const base = Number.isFinite(config.displayTime) ? config.displayTime : 10;
    const multiplier = sanitizeMemoryTimeMultiplier(config.timeMultiplier);
    return Math.max(1, Math.ceil(base * multiplier));
};
