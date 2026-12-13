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

/** Clave normalizada de un par civ/imp para deduplicar (acentos/mayúsculas). */
export const wordPairKey = (civ: string, imp: string): string =>
    `${normalizeCategoryKey(civ)}|${normalizeCategoryKey(imp)}`;
