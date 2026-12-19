/**
 * Vanguardia: compensación al iniciador impostor.
 *
 * Dos formas, elegidas por la mesa en Ajustes (Jose, 2026-12-19):
 * - 'second_hint' (de fábrica, como siempre): dos pistas de la
 *   palabra. Medido sobre el catálogo, dos pistas identifican la
 *   palabra el 91,5 % de las veces: compensación generosa.
 * - 'excluded_category': su pista compartida de siempre y, en su
 *   carta, una categoría a la que la palabra NO pertenece.
 *   Compensación suave: acota el espacio sin triangular la palabra.
 *
 * Elección de la categoría excluida, con criterio:
 * - Si la mesa juega con una selección manual de 3 o más
 *   categorías, la excluida sale al azar de las demás seleccionadas:
 *   es información real (de m candidatas quedan m−1) sin revelar
 *   la verdadera.
 * - Con 1 o 2 seleccionadas, excluir una de la selección revelaría
 *   la real por eliminación (con 2) o sería absurda (con 1): la
 *   excluida sale de fuera de la selección. Dice poco —la mesa ya
 *   sabe qué seleccionó—, pero nunca miente ni delata.
 * - Sin selección manual (todas), sale al azar de todas las demás:
 *   excluye 1 de decenas, ayuda pequeña y honesta.
 * Nunca es la categoría real.
 */
export const pickExcludedCategory = (
    realCategoryId: string,
    selectedCategoryIds: readonly string[],
    allCategoryIds: readonly string[],
    random: () => number = Math.random
): string | undefined => {
    const selected = [...new Set(selectedCategoryIds)]
        .filter(id => allCategoryIds.includes(id));
    let pool: string[];
    if (selected.length >= 3) {
        pool = selected.filter(id => id !== realCategoryId);
    } else if (selected.length >= 1) {
        pool = allCategoryIds.filter(
            id => id !== realCategoryId && !selected.includes(id)
        );
        if (pool.length === 0) {
            pool = allCategoryIds.filter(id => id !== realCategoryId);
        }
    } else {
        pool = allCategoryIds.filter(id => id !== realCategoryId);
    }
    if (pool.length === 0) return undefined;
    const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)));
    return pool[idx];
};

/**
 * Pista extra de Vanguardia cuando el Oráculo eligió la compartida:
 * sorteada entre las demás, no la primera en orden de catálogo
 * (defecto de la revisión 2026-12-19: sesgo posicional).
 */
export const pickOracleExtraHint = (
    hints: readonly string[],
    selectedHint: string,
    random: () => number = Math.random
): string | undefined => {
    const pool = hints.filter(h => h !== selectedHint);
    if (pool.length === 0) return undefined;
    const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)));
    return pool[idx];
};
