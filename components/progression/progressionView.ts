import { InfinityVault, MedalTier, PlayerProgression } from '../../types';
import { MEDALS } from '../../utils/progression/medals';

/** Etiquetas de era compartidas por lista y perfil. */
export const ERA_LABELS: Record<string, string> = {
    base: 'Era Base',
    prestidigitacion: 'Prestidigitación',
    prestidigitacion_elite: 'Prestidigitación Élite',
    supremo: 'Estado Supremo',
};

/** Icono/título de rango sin el placeholder antiguo ⬜. */
export const cleanRank = (prog: PlayerProgression): { icon: string; title: string } => ({
    icon: prog.rank.icon === '⬜' ? '🌱' : prog.rank.icon,
    title: prog.rank.title.replace(/^⬜\s*/, ''),
});

export const unlockedMedals = (prog: PlayerProgression): number =>
    Object.values(prog.medals).filter(tier => tier !== 'locked').length;

export interface NearestMedal {
    id: string;
    name: string;
    tier: MedalTier;
    nextTier: Exclude<MedalTier, 'locked'>;
    value: number;
    threshold: number;
    /** 0..1 hacia el siguiente nivel de la medalla. */
    progress: number;
    remaining: number;
}

/**
 * La medalla más cercana al siguiente nivel, con el progreso real
 * del historial. Null si no hay vault o todo está al máximo.
 * Solo lectura: no cambia reglas ni desbloqueos.
 */
export const nearestMedal = (
    prog: PlayerProgression,
    vault?: InfinityVault
): NearestMedal | null => {
    if (!vault) return null;
    let best: NearestMedal | null = null;
    for (const medal of MEDALS) {
        const tier = prog.medals[medal.id] || 'locked' as MedalTier;
        const next = tier === 'locked'
            ? { nextTier: 'bronze' as const, threshold: medal.bronze }
            : tier === 'bronze'
                ? { nextTier: 'silver' as const, threshold: medal.silver }
                : tier === 'silver' && medal.gold !== null
                    ? { nextTier: 'gold' as const, threshold: medal.gold }
                    : null;
        if (!next || next.threshold <= 0) continue;
        let value: number;
        try { value = medal.getValue(prog.counters, vault); } catch { continue; }
        if (!Number.isFinite(value)) continue;
        const progress = Math.min(1, Math.max(0, value / next.threshold));
        // Cercanía real: lo que falta, no el ratio (4/5 está a 1;
        // 90/100 está a 10 aunque el ratio sea mayor). Valor y
        // resto enteros para pintar (los segundos venían en coma).
        const remaining = Math.max(0, Math.ceil(next.threshold - value));
        if (!best || remaining < best.remaining ||
            (remaining === best.remaining && progress > best.progress)) {
            best = {
                id: medal.id,
                name: medal.name,
                tier,
                nextTier: next.nextTier,
                value: Math.floor(value),
                threshold: next.threshold,
                progress,
                remaining,
            };
        }
    }
    return best;
};

export const TIER_LABELS: Record<MedalTier, string> = {
    locked: 'Sin desbloquear',
    bronze: 'Bronce',
    silver: 'Plata',
    gold: 'Oro',
};
