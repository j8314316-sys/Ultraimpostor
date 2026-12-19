import { CATEGORIES_DATA } from '../categories';

/**
 * Opciones de pista para el Oráculo en su carta: solo pistas reales
 * del par, sin duplicados y hasta 3. Si la palabra no se encuentra
 * (ronda restaurada sin setup) devuelve [] y la carta ofrece
 * continuar sin pista: inventar «Ruido»/categoría como pista
 * entregaba información falsa al impostor (revisión 2026-12-19).
 */
export const buildOracleOptions = (category: string, realWord: string): string[] => {
    const pair = (CATEGORIES_DATA[category] || []).find(c => c.civ === realWord);
    const candidates = [
        ...(pair?.hints || []),
        pair?.hint,
    ].filter((h): h is string => !!h && h.trim().length > 0);
    return [...new Set(candidates)].slice(0, 3);
};
