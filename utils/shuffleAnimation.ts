/**
 * Animación de reparto (guía de animación v1.0, Jose 2026-12-20):
 * un núcleo, cuatro temas. Este módulo es el contrato puro: ids,
 * duraciones y etiquetas. Ningún tema recibe datos de juego: la
 * escena solo conoce el nombre público del turno y la presentación,
 * así que duración, piezas y colores no pueden depender del rol,
 * la palabra ni de eventos ocultos.
 */

export type ShuffleAnimationId = 'sealed' | 'orbit' | 'illusionist' | 'dossier' | 'none';

export type ShuffleAnimationThemeId = Exclude<ShuffleAnimationId, 'none'>;

export interface ShuffleAnimationTheme {
    id: ShuffleAnimationThemeId;
    /** Nombre completo en ajustes y manual. */
    label: string;
    /** Etiqueta corta para el selector segmentado. */
    shortLabel: string;
    /** Qué se ve, en lenguaje de mesa. */
    description: string;
    /** Duración total de la coreografía, en ms (guía: 2,2–2,35 s). */
    durationMs: number;
    /** Piezas decorativas secundarias; fijo por tema, nunca por rol. */
    pieceCount: number;
}

export const SHUFFLE_ANIMATION_THEMES: readonly ShuffleAnimationTheme[] = [
    {
        id: 'sealed',
        label: 'El sobre lacrado',
        shortLabel: 'Sobre',
        description: 'Dos paquetes se entrelazan y la carta queda sellada en un sobre de papel y cobre.',
        durationMs: 2350,
        pieceCount: 6,
    },
    {
        id: 'orbit',
        label: 'Órbita de INFINITUM',
        shortLabel: 'Órbita',
        description: 'Las cartas cruzan en dos órbitas y se contraen hasta un marco luminoso.',
        durationMs: 2300,
        pieceCount: 6,
    },
    {
        id: 'illusionist',
        label: 'La mesa del ilusionista',
        shortLabel: 'Ilusionista',
        description: 'Abanico, corte falso y cascada sobre el tapete, sin manos en pantalla.',
        durationMs: 2250,
        pieceCount: 6,
    },
    {
        id: 'dossier',
        label: 'Expediente intervenido',
        shortLabel: 'Expediente',
        description: 'Fichas anónimas se clasifican y la carpeta se cierra con sello de reservado.',
        durationMs: 2200,
        pieceCount: 6,
    },
] as const;

export const SHUFFLE_ANIMATION_IDS: readonly ShuffleAnimationId[] = [
    'sealed', 'orbit', 'illusionist', 'dossier', 'none',
] as const;

/** Tema de fábrica cuando la animación está activada: el sobre
 *  lacrado es el que la guía recomienda para validar la unión. */
export const DEFAULT_SHUFFLE_ANIMATION: ShuffleAnimationThemeId = 'sealed';

export const shuffleAnimationTheme = (
    id: ShuffleAnimationId | undefined | null
): ShuffleAnimationTheme =>
    SHUFFLE_ANIMATION_THEMES.find(t => t.id === id) ?? SHUFFLE_ANIMATION_THEMES[0];

/**
 * Sanea el ajuste guardado/importado. Sin valor válido se conserva
 * el comportamiento anterior: quien tenía el barajado activado pasa
 * al sobre lacrado y quien lo tenía apagado, a «Sin animación»,
 * para que nadie amanezca con una animación que no pidió.
 */
export const sanitizeShuffleAnimation = (
    raw: unknown,
    legacyEnabled: boolean
): ShuffleAnimationId =>
    (SHUFFLE_ANIMATION_IDS as readonly string[]).includes(raw as string)
        ? raw as ShuffleAnimationId
        : legacyEnabled ? DEFAULT_SHUFFLE_ANIMATION : 'none';
