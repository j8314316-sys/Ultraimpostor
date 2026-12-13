import { CATEGORIES_DATA, categoryDisplayName } from '../categories';

/**
 * Opciones de pista para el Oráculo en su carta: siempre 3, sin
 * duplicados. Antes, si la palabra no se encontraba en la categoría
 * (p. ej. categoría propia o palabra del Arquitecto) o tenía menos de
 * 3 pistas, la carta quedaba con 0-2 opciones o con las del jugador
 * anterior.
 */
export const buildOracleOptions = (category: string, realWord: string): string[] => {
    const pair = (CATEGORIES_DATA[category] || []).find(c => c.civ === realWord);
    const candidates = [
        ...(pair?.hints || []),
        pair?.hint,
        categoryDisplayName(category),
        'Ruido',
        'Sin Pista',
    ].filter((h): h is string => !!h && h.trim().length > 0);
    return [...new Set(candidates)].slice(0, 3);
};
