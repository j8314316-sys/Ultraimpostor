/**
 * Qué pasa con la selección de categorías al importar propias
 * (lote A, 2026-12-24): importar no reescribe la selección del
 * usuario.
 *
 * - Sin filtro (`selectedCategories: []` = todas): la lista no se
 *   toca y lo importado entra en juego porque entra todo.
 * - Selección explícita completa (todas las categorías que ya
 *   existían están marcadas): se añaden solo las importadas nuevas
 *   para que «todas» siga siendo todas; no había ninguna
 *   desmarcada que reactivar.
 * - Selección parcial: la lista queda exactamente como estaba.
 *   Lo nuevo queda sin seleccionar y lo fusionado en una categoría
 *   desmarcada sigue desmarcado; solo entra en juego lo que se
 *   fusiona en una categoría ya marcada.
 */
export interface ImportSelectionPlan {
    /** Selección resultante (misma referencia si no cambia). */
    nextSelected: string[];
    /** Nombres importados que quedan en juego. */
    enteredSelection: string[];
    /** Nombres importados que quedan fuera de la selección. */
    notSelectedSelection: string[];
}

export const planImportSelection = (
    selectedCategories: readonly string[],
    existingCategoryIds: readonly string[],
    imported: ReadonlyArray<{ id: string; name: string }>
): ImportSelectionPlan => {
    if (imported.length === 0) {
        return {
            nextSelected: [...selectedCategories],
            enteredSelection: [],
            notSelectedSelection: [],
        };
    }
    // Sin filtro: entra todo, lista intacta.
    if (selectedCategories.length === 0) {
        return {
            nextSelected: [],
            enteredSelection: imported.map(c => c.name),
            notSelectedSelection: [],
        };
    }
    const selected = new Set(selectedCategories);
    const complete = existingCategoryIds.length > 0 &&
        existingCategoryIds.every(id => selected.has(id));
    if (complete) {
        const additions = imported
            .map(c => c.id)
            .filter(id => !selected.has(id));
        return {
            nextSelected: [...selectedCategories, ...additions],
            enteredSelection: imported.map(c => c.name),
            notSelectedSelection: [],
        };
    }
    // Parcial: ni se añade lo nuevo ni se reactiva lo desmarcado.
    return {
        nextSelected: [...selectedCategories],
        enteredSelection: imported
            .filter(c => selected.has(c.id))
            .map(c => c.name),
        notSelectedSelection: imported
            .filter(c => !selected.has(c.id))
            .map(c => c.name),
    };
};
