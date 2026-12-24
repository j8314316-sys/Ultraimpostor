/**
 * Animación de «Puede empezar X» (Jose, 2026-12-24): tres temas
 * seleccionables y «Ninguna» de fábrica, que es el comportamiento
 * de siempre exacto. Contrato puro, como el de reparto: la escena
 * solo recibe el nombre público del iniciador y los nombres
 * públicos de la mesa en orden de menú; duración, secuencia y
 * coreografía son fijas salga quien salga, así que nada en la
 * animación puede depender del rol ni sugerir probabilidades.
 */

export type StarterAnimationId = 'veil' | 'spotlight' | 'seal' | 'none';

export type StarterAnimationThemeId = Exclude<StarterAnimationId, 'none'>;

export interface StarterAnimationTheme {
    id: StarterAnimationThemeId;
    label: string;
    shortLabel: string;
    description: string;
    /** Duración total fija, en ms: idéntica salga quien salga. */
    durationMs: number;
}

export const STARTER_ANIMATION_THEMES: readonly StarterAnimationTheme[] = [
    {
        id: 'veil',
        label: 'El velo se abre',
        shortLabel: 'Velo',
        description: 'Un telón se parte en dos, como el icono, y el nombre aparece tras él.',
        durationMs: 1600,
    },
    {
        id: 'spotlight',
        label: 'Foco de mesa',
        shortLabel: 'Foco',
        description: 'Los nombres de la mesa pasan como una ruleta que frena y se detiene en quien empieza.',
        durationMs: 1900,
    },
    {
        id: 'seal',
        label: 'Sello que cae',
        shortLabel: 'Sello',
        description: 'El nombre entra y un sello de lacre cae sobre él dejando su marca.',
        durationMs: 1500,
    },
] as const;

export const STARTER_ANIMATION_IDS: readonly StarterAnimationId[] = [
    'veil', 'spotlight', 'seal', 'none',
] as const;

export const starterAnimationTheme = (
    id: StarterAnimationId | undefined | null
): StarterAnimationTheme | null =>
    STARTER_ANIMATION_THEMES.find(t => t.id === id) ?? null;

/** Sin valor válido, «Ninguna»: nadie amanece con una animación
 *  que no pidió. */
export const sanitizeStarterAnimation = (raw: unknown): StarterAnimationId =>
    (STARTER_ANIMATION_IDS as readonly string[]).includes(raw as string)
        ? raw as StarterAnimationId
        : 'none';

/**
 * Secuencia fija del «Foco de mesa»: siempre el mismo número de
 * pasos y los mismos tiempos de frenado, termine en quien termine.
 * Los nombres previos recorren el orden de mesa hacia atrás desde
 * el elegido (orden público), así la coreografía no codifica
 * probabilidad alguna: con cualquier elegido se ven los mismos
 * pasos durante el mismo tiempo total.
 */
export const SPOTLIGHT_STEP_MS: readonly number[] = [
    70, 70, 80, 80, 90, 100, 110, 130, 150, 180, 220, 280, 340,
] as const;

export const spotlightSequence = (names: readonly string[], chosen: string): string[] => {
    const clean = names.filter(Boolean);
    if (clean.length === 0) return [chosen];
    const idx = Math.max(0, clean.indexOf(chosen));
    const steps = SPOTLIGHT_STEP_MS.length;
    const seq: string[] = [];
    for (let i = steps; i >= 1; i--) {
        seq.push(clean[(idx - i % clean.length + clean.length) % clean.length]);
    }
    seq.push(chosen);
    return seq;
};
