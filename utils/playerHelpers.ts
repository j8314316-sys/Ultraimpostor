import { readableOn, tintedPlayerColor } from './color';

// El texto del avatar se deriva del fondo (negro o blanco, el que
// más contraste dé): con blanco fijo, ámbar/lima/cian no llegaban
// a AA sobre el círculo del jugador.
export const PLAYER_AVATAR_COLORS = [
    { bg: '#3b82f6', text: readableOn('#3b82f6') }, // Blue
    { bg: '#ef4444', text: readableOn('#ef4444') }, // Red
    { bg: '#10b981', text: readableOn('#10b981') }, // Green
    { bg: '#f59e0b', text: readableOn('#f59e0b') }, // Amber
    { bg: '#8b5cf6', text: readableOn('#8b5cf6') }, // Violet
    { bg: '#ec4899', text: readableOn('#ec4899') }, // Pink
    { bg: '#06b6d4', text: readableOn('#06b6d4') }, // Cyan
    { bg: '#f97316', text: readableOn('#f97316') }, // Orange
    { bg: '#84cc16', text: readableOn('#84cc16') }, // Lime
    { bg: '#6366f1', text: readableOn('#6366f1') }, // Indigo
    { bg: '#d946ef', text: readableOn('#d946ef') }, // Fuchsia
    { bg: '#14b8a6', text: readableOn('#14b8a6') }, // Teal
];

/**
 * Color de jugador: con tema, teñido según su paleta (identidad de
 * tono intacta, saturación/luminosidad armonizadas; ver
 * tintedPlayerColor). Sin tema, el color base tal cual.
 */
export const getPlayerColor = (
    index: number,
    theme?: { accent: string; text: string }
) => {
    const slot = ((index % PLAYER_AVATAR_COLORS.length) + PLAYER_AVATAR_COLORS.length)
        % PLAYER_AVATAR_COLORS.length;
    const base = PLAYER_AVATAR_COLORS[slot];
    return theme ? tintedPlayerColor(theme, base.bg, slot) : base;
};

/**
 * Color estable por nombre (banco de jugadores): filtrar la lista
 * no recolorea a nadie, a diferencia de usar el índice filtrado.
 */
export const getPlayerColorForName = (
    name: string,
    theme?: { accent: string; text: string }
) => {
    let hash = 0;
    for (const ch of name.trim().toLowerCase()) {
        hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
    }
    return getPlayerColor(hash, theme);
};

export const getPlayerInitials = (name: string): string => {
    // Espacios repetidos/tabs no deben dar «AUNDEFINED» (words[1]
    // vacío) ni partir un emoji por la mitad (par sustituto):
    // se trabaja por puntos de código, no por índices UTF-16.
    const words = name.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return '?';
    const firstChar = (word: string) => Array.from(word)[0] ?? '';
    if (words.length >= 2) {
        return (firstChar(words[0]) + firstChar(words[1])).toUpperCase();
    }
    return Array.from(words[0]).slice(0, 2).join('').toUpperCase();
};
