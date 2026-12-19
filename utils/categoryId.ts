/**
 * Identidad canónica de categorías (Fase 2).
 *
 * Cada categoría tiene un ID estable en forma de slug
 * («objetos-cotidianos») separado de su nombre visible
 * («Objetos Cotidianos»). Todo lo persistido (selección, favoritos,
 * bloqueos, exhaustión, estadísticas, presets, logs) guarda IDs.
 * Los nombres antiguos guardados por versiones anteriores —con otra
 * capitalización, sin acentos o como alias corto— se resuelven al ID
 * con `resolveCategoryId` al cargar, sin perder favoritos ni bloqueos.
 *
 * Este módulo es puro y sin dependencias para poder usarlo desde
 * `categories.ts`, `constants.ts` y los scripts de validación.
 */

/** Normaliza para comparar: minúsculas, sin acentos, espacios colapsados. */
export const normalizeCategoryKey = (name: string): string =>
    name
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .replace(/\s+/g, ' ');

/** Slug estable a partir del nombre visible: «Países y ciudades» → «paises-y-ciudades». */
export const slugifyCategory = (name: string): string =>
    normalizeCategoryKey(name).replace(/ /g, '-');

/**
 * Alias históricos que no coinciden con el slug del nombre visible.
 * Clave: nombre normalizado antiguo. Valor: ID canónico.
 */
export const CATEGORY_ALIASES: Record<string, string> = {
    'cotidianos': 'objetos-cotidianos',
    'objetos': 'objetos-cotidianos',
    'comidas': 'comidas-y-bebidas',
    'bebidas': 'comidas-y-bebidas',
    'famosos': 'personas-famosas',
    'personas famosas y marcas': 'personas-famosas',
};

/**
 * Resuelve cualquier referencia (ID, nombre visible antiguo con otra
 * capitalización/acentos, o alias) al ID canónico. Devuelve null si no
 * corresponde a ninguna categoría conocida de `knownIds`.
 */
export const resolveCategoryId = (
    reference: unknown,
    knownIds: ReadonlySet<string>
): string | null => {
    if (typeof reference !== 'string' || !reference.trim()) return null;
    if (knownIds.has(reference)) return reference;
    const slug = slugifyCategory(reference);
    if (knownIds.has(slug)) return slug;
    const alias = CATEGORY_ALIASES[normalizeCategoryKey(reference)];
    if (alias && knownIds.has(alias)) return alias;
    return null;
};

/** Resuelve una lista de referencias a IDs únicos, descartando desconocidas. */
export const resolveCategoryIds = (
    references: unknown,
    knownIds: ReadonlySet<string>
): string[] => {
    if (!Array.isArray(references)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const ref of references) {
        const id = resolveCategoryId(ref, knownIds);
        if (id && !seen.has(id)) {
            seen.add(id);
            result.push(id);
        }
    }
    return result;
};

/**
 * Como `resolveCategoryIds`, pero contando las referencias que no
 * corresponden a ninguna categoría conocida (p. ej. al importar
 * ajustes de otro dispositivo con categorías propias que aquí no
 * existen): quien importa debe poder avisar, no callarlo.
 */
export const resolveCategoryIdsWithReport = (
    references: unknown,
    knownIds: ReadonlySet<string>
): { ids: string[]; unknown: number } => {
    if (!Array.isArray(references)) return { ids: [], unknown: 0 };
    const seen = new Set<string>();
    const ids: string[] = [];
    let unknown = 0;
    for (const ref of references) {
        const id = resolveCategoryId(ref, knownIds);
        if (!id) {
            unknown += 1;
        } else if (!seen.has(id)) {
            seen.add(id);
            ids.push(id);
        }
    }
    return { ids, unknown };
};

/**
 * Civ renombradas por ortografía en la auditoría del catálogo
 * 3.045 → 2.991 (extra 2, mañana 2026-12-14): el par es el mismo
 * (mismo imp y pistas), solo cambia la grafía de la civil. Sin este
 * alias, una instalación vieja con «Pc»/«Spiderman» en usedWords
 * perdía esa quema al sanear tras cargar el catálogo y la palabra
 * renombrada podía repetirse antes de cerrar el ciclo de exhaustión.
 * Solo se aplica a referencias funcionales (exhaustión, últimas
 * palabras, uso global); los registros históricos (matchLogs,
 * resumen de noche) conservan la grafía con la que se jugó.
 */
export const LEGACY_CIV_ALIASES: Record<string, string> = {
    'Pc': 'PC',
    'Ibaye': 'Ibai',
    'Desepción': 'Desengaño',
    'Spiderman': 'Spider-Man',
    'Ironman': 'Iron Man',
    'Batmovil': 'Batmóvil',
    'Gafas Sol': 'Gafas de sol',
};

/** Grafía actual de una civ guardada por una versión anterior. */
export const migrateLegacyCiv = (word: string): string =>
    Object.prototype.hasOwnProperty.call(LEGACY_CIV_ALIASES, word)
        ? LEGACY_CIV_ALIASES[word]
        : word;

/** Clave normalizada de un par civ/imp para deduplicar (acentos/mayúsculas). */
export const wordPairKey = (civ: string, imp: string): string =>
    `${normalizeCategoryKey(civ)}|${normalizeCategoryKey(imp)}`;

/**
 * Clave de `globalWordUsage`: `categoría|civ`. La misma palabra civil
 * existe en varias categorías («Silla» en 4) y su uso en una no debe
 * penalizarla en otra. Migración suave: las claves antiguas eran solo
 * la civ; `globalWordUsageCount` acepta ambas y al confirmar una ronda
 * se escribe la clave nueva partiendo del máximo de las dos, sin
 * borrar la antigua (otras categorías aún pueden leerla).
 */
export const globalWordUsageKey = (categoryId: string, civ: string): string =>
    `${categoryId}|${civ}`;

export const globalWordUsageCount = (
    usage: Record<string, number> | undefined,
    categoryId: string,
    civ: string
): number => {
    if (!usage) return 0;
    // Solo claves propias: una civ «constructor»/«__proto__» de
    // categoría propia heredaba del prototipo y el conteo salía NaN.
    const own = (key: string) =>
        Object.prototype.hasOwnProperty.call(usage, key) ? usage[key] : 0;
    const current = own(globalWordUsageKey(categoryId, civ)) || 0;
    const legacy = own(civ) || 0;
    return Math.max(
        Number.isFinite(current) ? current : 0,
        Number.isFinite(legacy) ? legacy : 0);
};
