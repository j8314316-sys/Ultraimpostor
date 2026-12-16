import type { ThemeConfig, UiFontId } from '../types';

/**
 * Fuente general de la interfaz (decisión de Jose, 2026-12-16):
 * cuatro opciones cambiables en Ajustes > Visual, Sora
 * predeterminada, e Inter conservada como clásica. Cada tema
 * visual mantiene su fuente propia en títulos y cartas; solo los
 * temas cuya fuente era Inter heredan la general elegida, porque
 * Inter era la general anterior y sin herencia el ajuste no se
 * notaría en la mayoría de temas.
 */
export const DEFAULT_UI_FONT: UiFontId = 'sora';

export interface UiFontOption {
    id: UiFontId;
    name: string;
    /** Pila CSS completa, con reserva del sistema. */
    stack: string;
    hint: string;
}

const FALLBACK = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export const UI_FONTS: UiFontOption[] = [
    { id: 'sora', name: 'Sora', stack: `'Sora', ${FALLBACK}`, hint: 'Predeterminada · geométrica, con carácter' },
    { id: 'manrope', name: 'Manrope', stack: `'Manrope', ${FALLBACK}`, hint: 'Redondeada y muy legible en pequeño' },
    { id: 'jakarta', name: 'Plus Jakarta Sans', stack: `'Plus Jakarta Sans', ${FALLBACK}`, hint: 'Moderna, con un punto editorial' },
    { id: 'figtree', name: 'Figtree', stack: `'Figtree', ${FALLBACK}`, hint: 'Cálida, de juego de mesa familiar' },
    { id: 'inter', name: 'Inter (clásica)', stack: `'Inter', ${FALLBACK}`, hint: 'La fuente general anterior' },
];

export const sanitizeUiFont = (raw: unknown): UiFontId =>
    UI_FONTS.some(f => f.id === raw) ? (raw as UiFontId) : DEFAULT_UI_FONT;

export const uiFontStack = (id: UiFontId): string =>
    (UI_FONTS.find(f => f.id === id) ?? UI_FONTS[0]).stack;

/** Aplica la fuente general a toda la interfaz vía variable CSS. */
export const applyUiFont = (id: UiFontId): void => {
    if (typeof document === 'undefined') return;
    document.documentElement.style.setProperty('--ev-ui-font', uiFontStack(id));
};

/**
 * Fuente efectiva de un tema: la propia si la tiene; si su fuente
 * era Inter (la general anterior), hereda la general elegida.
 */
export const resolveThemeFont = (theme: ThemeConfig, uiFont: UiFontId): string =>
    theme.font.includes("'Inter'") ? uiFontStack(uiFont) : theme.font;
