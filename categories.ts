import { CategoryData } from './types';
import { CANONICAL_CATEGORY_MANIFEST } from './categoryManifest';
import type { CategoryMergeStats } from './categoryCatalog';

export type { CategoryMergeStats };

/**
 * Registro ligero de categorías (arranque) + catálogo diferido.
 *
 * Antes este módulo importaba los 3.031 pares (base + extensiones +
 * stubs) y el chunk `data-categories` (~207 kB / ~65 KiB gzip)
 * viajaba en el modulepreload inicial: parseo y ejecución antes del
 * primer render en el OnePlus 9. Ahora el arranque solo conoce el
 * manifiesto (IDs, nombres, conteos: ~5 kB) y las categorías propias
 * registradas desde disco; los pares canónicos viven en
 * `categoryCatalog.ts` y entran con `loadCategoryCatalog()` (import
 * dinámico, precargado en reposo y en revelado). El precache sigue
 * incluyendo el chunk: el ahorro es de arranque, no de descarga, y
 * sin conexión sigue funcionando igual.
 *
 * Contrato para quien consume pares (CATEGORIES_DATA /
 * CANONICAL_CATEGORIES_DATA): antes de cargar, solo contienen las
 * categorías propias. Todo camino que necesita pares canónicos debe
 * esperar a `loadCategoryCatalog()` (generar ronda, reanudar ronda
 * restaurada, crear/importar propias) o degradar con el manifiesto
 * (nombres y conteos siempre disponibles). Los IDs, en cambio, están
 * completos desde el arranque: sanear referencias guardadas
 * (selección, favoritas, bloqueos, presets, conjuntos, historial,
 * ronda restaurada) no poda nada si las propias se registran ANTES
 * de sanear, como hace hooks/useGameState al cargar el módulo.
 */

const manifestById = new Map(
    CANONICAL_CATEGORY_MANIFEST.map(entry => [entry.id, entry])
);

/** IDs canónicos en orden de aparición (manifiesto = orden del catálogo). */
export const CANONICAL_CATEGORY_IDS: readonly string[] =
    CANONICAL_CATEGORY_MANIFEST.map(entry => entry.id);

/** Nombre visible canónico por ID (sin categorías propias). */
export const CANONICAL_CATEGORY_NAMES: Readonly<Record<string, string>> =
    Object.fromEntries(
        CANONICAL_CATEGORY_MANIFEST.map(entry => [entry.id, entry.name])
    );

/**
 * Pares canónicos por ID. Vacío hasta que el catálogo carga; se
 * rellena en el sitio (mismo objeto) para que quien ya lo importó vea
 * los pares sin reimportar. Las entradas son copias del array
 * canónico, como antes: registrar propias nunca toca una canónica.
 */
export const CANONICAL_CATEGORIES_DATA: Record<string, CategoryData[]> = {};

/**
 * Categorías por ID (canónicas cargadas + propias registradas).
 * Es la única fuente de verdad de pares en runtime.
 */
export const CATEGORIES_DATA: Record<string, CategoryData[]> = {};

/** Nombre visible por ID (canónicas del manifiesto + propias). */
export const CATEGORY_NAMES: Record<string, string> = {
    ...CANONICAL_CATEGORY_NAMES,
};

/** IDs en orden de juego: canónicas (manifiesto) y propias al final. */
export const CATEGORY_IDS: string[] = [...CANONICAL_CATEGORY_IDS];

const categoryIdSet = new Set(CATEGORY_IDS);
export const CATEGORY_ID_SET: ReadonlySet<string> = categoryIdSet;

/** Estadísticas de fusión canónica; a cero hasta cargar el catálogo. */
export const CATEGORY_MERGE_STATS: CategoryMergeStats = {
    sourceCategories: 0,
    canonicalCategories: 0,
    mergedDuplicateCategories: 0,
    pairsBeforeDedup: 0,
    pairsAfterDedup: 0,
    duplicatePairsRemoved: 0,
};

/** Nombre visible de una categoría por ID (o el propio ID si no existe). */
export const categoryDisplayName = (categoryId: string): string =>
    // hasOwn: un ID/nombre «constructor» heredaría una función del
    // prototipo y React explotaría al pintarla como texto.
    Object.prototype.hasOwnProperty.call(CATEGORY_NAMES, categoryId)
        ? CATEGORY_NAMES[categoryId]
        : categoryId;

/**
 * Nº de pares de una categoría sin necesitar el catálogo cargado:
 * manifiesto para las canónicas, pares registrados para las propias.
 */
export const categoryPairCount = (categoryId: string): number =>
    manifestById.get(categoryId)?.pairs ??
    (Object.prototype.hasOwnProperty.call(CATEGORIES_DATA, categoryId)
        ? CATEGORIES_DATA[categoryId].length
        : 0);

/** Civ distintas canónicas según el manifiesto (totalWords). */
export const canonicalCategoryCivCount = (
    categoryId: string
): number | undefined => manifestById.get(categoryId)?.civs;

// ---------------------------------------------------------------------------
// Categorías propias del usuario (Fase 3)
// ---------------------------------------------------------------------------
//
// Las categorías del usuario se registran EN el registro (mutando los
// contenedores exportados, nunca las entradas canónicas) para que todo
// el sistema existente —selector, búsqueda, favoritos, bloqueos,
// presets de categorías, selección de palabra, Arquitecto, memoria,
// exhaustión, historial y progresión— las trate como una categoría
// más sin rutas paralelas. Su ID lleva prefijo `custom:` y nunca
// colisiona con un slug canónico. El registro debe ocurrir ANTES de
// sanear cualquier almacén guardado: si no, las referencias a propias
// (selección, favoritas, conjuntos…) se podarían como desconocidas.

export const CUSTOM_CATEGORY_PREFIX = 'custom:';

export const isCustomCategoryId = (id: string): boolean =>
    typeof id === 'string' && id.startsWith(CUSTOM_CATEGORY_PREFIX);

let registeredCustomIds: string[] = [];

/**
 * Sustituye el conjunto de categorías propias registradas. Idempotente:
 * registrar la misma lista dos veces deja el registro igual. Las
 * entradas canónicas jamás se tocan, cargue el catálogo antes o
 * después (los IDs canónicos ya están en el registro desde el
 * manifiesto y la carga solo añade pares).
 */
export const registerUserCategories = (
    categories: Array<{ id: string; name: string; pairs: CategoryData[] }>
): void => {
    for (const id of registeredCustomIds) {
        delete CATEGORIES_DATA[id];
        delete CATEGORY_NAMES[id];
        categoryIdSet.delete(id);
        const index = CATEGORY_IDS.indexOf(id);
        if (index >= 0) CATEGORY_IDS.splice(index, 1);
    }
    registeredCustomIds = [];
    for (const category of categories) {
        if (!isCustomCategoryId(category.id) || !category.pairs.length) continue;
        if (manifestById.has(category.id)) continue;
        CATEGORIES_DATA[category.id] = category.pairs;
        CATEGORY_NAMES[category.id] = category.name;
        if (!categoryIdSet.has(category.id)) {
            categoryIdSet.add(category.id);
            CATEGORY_IDS.push(category.id);
        }
        registeredCustomIds.push(category.id);
    }
};

// ---------------------------------------------------------------------------
// Carga diferida del catálogo canónico
// ---------------------------------------------------------------------------

let catalogLoaded = false;
let catalogPromise: Promise<boolean> | null = null;
const catalogListeners = new Set<() => void>();

export const isCategoryCatalogLoaded = (): boolean => catalogLoaded;

/** Avisa cuando los pares canónicos entran (para re-renderizar). */
export const subscribeCategoryCatalog = (
    listener: () => void
): (() => void) => {
    catalogListeners.add(listener);
    return () => { catalogListeners.delete(listener); };
};

/**
 * Carga los pares canónicos una sola vez y los fusiona en el
 * registro vivo sin tocar las propias registradas. Devuelve `false`
 * si el chunk no se pudo cargar (sin conexión y sin precache, p.
 * ej.): quien necesita pares debe no seguir como si el catálogo
 * estuviera vacío. Un fallo no se cachea: el siguiente intento
 * reintenta la descarga.
 */
export const loadCategoryCatalog = (): Promise<boolean> => {
    if (catalogLoaded) return Promise.resolve(true);
    if (!catalogPromise) {
        catalogPromise = import('./categoryCatalog')
            .then(catalog => {
                for (const id of CANONICAL_CATEGORY_IDS) {
                    const pairs = catalog.CANONICAL_CATALOG_DATA[id];
                    if (!pairs) continue;
                    CANONICAL_CATEGORIES_DATA[id] = [...pairs];
                    CATEGORIES_DATA[id] = CANONICAL_CATEGORIES_DATA[id];
                    // El nombre del manifiesto y el del catálogo
                    // coinciden (test de sincronía); manda el real.
                    CATEGORY_NAMES[id] =
                        catalog.CANONICAL_CATALOG_NAMES[id] ??
                        CATEGORY_NAMES[id];
                }
                Object.assign(
                    CATEGORY_MERGE_STATS,
                    catalog.CANONICAL_CATALOG_STATS
                );
                catalogLoaded = true;
                for (const listener of [...catalogListeners]) listener();
                return true;
            })
            .catch(() => {
                catalogPromise = null;
                return false;
            });
    }
    return catalogPromise;
};

/** Precarga en reposo/revelado: silenciosa, se reintenta al necesitarla. */
export const preloadCategoryCatalog = (): void => {
    void loadCategoryCatalog();
};
