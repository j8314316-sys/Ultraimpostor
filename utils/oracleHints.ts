import { CATEGORIES_DATA } from '../categories';

/**
 * Opciones de pista para el Oráculo en su carta: solo pistas reales
 * del par, sin duplicados y hasta 3. Si la palabra no se encuentra
 * (ronda restaurada sin setup) devuelve [] y la carta ofrece
 * continuar sin pista: inventar «Ruido»/categoría como pista
 * entregaba información falsa al impostor (revisión 2026-12-19).
 */
/**
 * Espera tras elegir pista en la carta del Oráculo. En modo discreto
 * es cero: los 1.200 ms de «transmisión» solo los sufría ese jugador
 * y la mesa podía leer quién tardó (firma temporal, lote A aprobado
 * por Jose el 2026-12-24). Fuera de discreto se conserva la espera
 * de siempre; no cambia ni la información ni la frecuencia.
 */
export const oracleConfirmDelayMs = (discreetMode: boolean): number =>
    discreetMode ? 0 : 1200;

export const buildOracleOptions = (category: string, realWord: string): string[] => {
    const pair = (CATEGORIES_DATA[category] || []).find(c => c.civ === realWord);
    const candidates = [
        ...(pair?.hints || []),
        pair?.hint,
    ].filter((h): h is string => !!h && h.trim().length > 0);
    return [...new Set(candidates)].slice(0, 3);
};
