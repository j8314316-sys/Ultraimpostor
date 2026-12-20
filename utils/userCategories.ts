/**
 * Categorías propias del usuario (Fase 3): validación, saneado,
 * importar/exportar JSON y fusión sin duplicar.
 *
 * Módulo puro: el catálogo canónico se recibe como contexto (nombres y
 * claves de pares) para poder probarlo sin estado global. La
 * persistencia usa el sobre versionado de Fase 2 bajo la clave nueva
 * `impostor_user_categories_v1`; el registro en el catálogo vive en
 * categories.ts (`registerUserCategories`).
 */
import { CategoryData, CategoryPreset, UserCategory } from '../types';
import { normalizeCategoryKey, slugifyCategory } from './categoryId';
import { stripTextControls, truncateText } from './identity';

export const USER_CATEGORIES_STORAGE_KEY = 'impostor_user_categories_v1';
export const MAX_USER_CATEGORIES = 30;
export const MAX_PAIRS_PER_USER_CATEGORY = 200;
export const MAX_USER_CATEGORY_NAME = 40;
export const MAX_USER_WORD = 60;
export const MAX_USER_HINT = 30;
/** Topes de importación: tamaño del texto y nº de entradas/pares. */
export const MAX_IMPORT_TEXT_LENGTH = 512_000;
export const MAX_IMPORT_ENTRIES = MAX_USER_CATEGORIES;
export const MAX_IMPORT_TOTAL_PAIRS = MAX_USER_CATEGORIES * MAX_PAIRS_PER_USER_CATEGORY;

export interface UserCategoryInput {
    name: string;
    pairs: CategoryData[];
}

export interface UserCategoryContext {
    /** Nombres visibles canónicos (para unicidad normalizada). */
    canonicalNames: string[];
    /** Claves civ|imp normalizadas de pares canónicos (aviso duplicado). */
    canonicalPairKeys?: ReadonlySet<string>;
    /** Categorías propias existentes. */
    existing: UserCategory[];
    /** ID en edición (se excluye de la unicidad). */
    editingId?: string;
}

export interface ValidationResult {
    errors: string[];
    warnings: string[];
    /** Entrada normalizada (recortada) si no hay errores. */
    value: UserCategoryInput | null;
}

const clean = (value: unknown, max: number): string =>
    // Sin controles/bidi: una categoría importada no debe leerse al
    // revés ni suplantar visualmente a otra en el selector.
    typeof value === 'string'
        ? truncateText(stripTextControls(value).trim().replace(/\s+/g, ' '), max)
        : '';

/**
 * Clave de unicidad de lo propio: la normalizada, o el texto limpio
 * en minúsculas si aquella queda vacía. Sin el respaldo, todo nombre
 * sin letras latinas («🎉», «日本語», «中文») colisionaba en la clave
 * '' y se fusionaba/rechazaba como si fuera el mismo; igual un par
 * civ «🎉» / imp «🎲» se rechazaba como «la misma palabra». No se
 * toca `normalizeCategoryKey` global: los IDs canónicos no cambian.
 */
const ownKey = (value: string): string => {
    const key = normalizeCategoryKey(value);
    return key || `\u0000${clean(value, MAX_USER_WORD).toLowerCase()}`;
};
const ownPairKey = (civ: string, imp: string): string =>
    `${ownKey(civ)}|${ownKey(imp)}`;

/** Pistas de un par: acepta hints[] o hint suelto, recorta y deduplica. */
export const pairHints = (pair: CategoryData): string[] => {
    // Tope de escaneo: un import con 100.000 pistas en un par
    // congelaba la UI limpiándolas todas para quedarse con 3.
    const raw = [
        ...(Array.isArray(pair.hints) ? pair.hints.slice(0, 12) : []),
        ...(pair.hint ? [pair.hint] : []),
    ];
    const seen = new Set<string>();
    const hints: string[] = [];
    for (const hint of raw) {
        if (hints.length >= 3) break;
        const value = clean(hint, MAX_USER_HINT);
        const key = ownKey(value);
        if (value && !seen.has(key)) {
            seen.add(key);
            hints.push(value);
        }
    }
    return hints;
};

export const normalizePair = (pair: CategoryData): CategoryData => ({
    civ: clean(pair.civ, MAX_USER_WORD),
    imp: clean(pair.imp, MAX_USER_WORD),
    hints: pairHints(pair),
});

/**
 * Valida una categoría propia. Errores bloquean guardar; avisos
 * (duplicados con el catálogo, pista de dos palabras…) se muestran
 * pero no bloquean: la mesa decide.
 */
export const validateUserCategory = (
    input: UserCategoryInput,
    context: UserCategoryContext
): ValidationResult => {
    const errors: string[] = [];
    const warnings: string[] = [];

    const name = clean(input.name, MAX_USER_CATEGORY_NAME);
    if (!name) errors.push('La categoría necesita un nombre.');
    const nameKey = ownKey(name);
    if (name && context.canonicalNames.some(n => ownKey(n) === nameKey)) {
        errors.push(`«${name}» ya existe en el catálogo de Entrevelo. Elige otro nombre.`);
    }
    if (name && context.existing.some(c =>
        c.id !== context.editingId && ownKey(c.name) === nameKey
    )) {
        errors.push(`Ya tienes una categoría propia llamada «${name}».`);
    }

    const pairs = (Array.isArray(input.pairs) ? input.pairs : []).map(normalizePair);
    if (pairs.length === 0) {
        errors.push('Añade al menos un par de palabras (civil / impostor).');
    }
    if (pairs.length > MAX_PAIRS_PER_USER_CATEGORY) {
        errors.push(`Máximo ${MAX_PAIRS_PER_USER_CATEGORY} pares por categoría.`);
    }

    const seenPairKeys = new Set<string>();
    const seenCivs = new Map<string, number>();
    const otherOwnPairKeys = new Set<string>();
    for (const category of context.existing) {
        if (category.id === context.editingId) continue;
        for (const pair of category.pairs) {
            otherOwnPairKeys.add(ownPairKey(pair.civ, pair.imp));
        }
    }

    pairs.forEach((pair, index) => {
        const label = `Par ${index + 1}`;
        if (!pair.civ || !pair.imp) {
            errors.push(`${label}: faltan la palabra civil o la del impostor.`);
            return;
        }
        if (ownKey(pair.civ) === ownKey(pair.imp)) {
            errors.push(`${label}: la palabra civil y la del impostor no pueden ser la misma («${pair.civ}»).`);
        }
        const hints = pair.hints || [];
        if (hints.length === 0) {
            errors.push(`${label} («${pair.civ}»): añade al menos una pista de una palabra.`);
        }
        for (const hint of hints) {
            const words = hint.split(' ').filter(Boolean);
            if (words.length > 2) {
                errors.push(`${label}: la pista «${hint}» tiene ${words.length} palabras; la pista debe ser una sola palabra.`);
            } else if (words.length === 2) {
                warnings.push(`${label}: la pista «${hint}» tiene dos palabras. Solo debería pasar con nombres propios.`);
            }
            // La pista llega tal cual a la carta del impostor: si
            // contiene la palabra civil o el señuelo como token
            // («perro grande», «perro-grande», «perro/gato») se la
            // regala, aunque la pista entera no sea la palabra.
            const tokensOf = (value: string): string[] =>
                value.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(ownKey);
            const secretTokens = new Set([
                ...tokensOf(pair.civ), ...tokensOf(pair.imp),
            ]);
            const hintTokens = tokensOf(hint);
            if (hintTokens.some(token => secretTokens.has(token))) {
                errors.push(`${label}: la pista «${hint}» contiene una de las palabras y delataría la ronda.`);
            } else if (hintTokens.some(token =>
                [...secretTokens].some(secret =>
                    token === `${secret}s` || token === `${secret}es`))) {
                warnings.push(`${label}: la pista «${hint}» parece el plural de una de las palabras; puede delatar la ronda.`);
            }
            // El impostor no ve la categoría en su carta: una pista
            // que la nombra se la regala.
            if (name && ownKey(hint) === nameKey) {
                warnings.push(`${label}: la pista «${hint}» es el nombre de la categoría, que el impostor no ve en su carta.`);
            }
            // «Arroz/Fideo» son dos pistas disfrazadas de una: cada
            // lado distingue civil de impostor y regala la palabra.
            if (hint.includes('/')) {
                warnings.push(`${label}: la pista «${hint}» lleva barra; una sola palabra que no distinga civil de impostor funciona mejor.`);
            }
        }
        const key = ownPairKey(pair.civ, pair.imp);
        if (seenPairKeys.has(key)) {
            errors.push(`${label}: el par «${pair.civ} / ${pair.imp}» está repetido en esta categoría.`);
        }
        seenPairKeys.add(key);
        const civKey = ownKey(pair.civ);
        if (seenCivs.has(civKey)) {
            warnings.push(`${label}: la palabra civil «${pair.civ}» ya aparece en el par ${(seenCivs.get(civKey) ?? 0) + 1}.`);
        } else {
            seenCivs.set(civKey, index);
        }
        if (context.canonicalPairKeys?.has(key)) {
            warnings.push(`${label}: «${pair.civ} / ${pair.imp}» ya existe en el catálogo de Entrevelo.`);
        }
        if (otherOwnPairKeys.has(key)) {
            warnings.push(`${label}: «${pair.civ} / ${pair.imp}» ya está en otra de tus categorías.`);
        }
        // El par invertido es la misma ronda por otra puerta.
        const invertedKey = ownPairKey(pair.imp, pair.civ);
        if (invertedKey !== key && seenPairKeys.has(invertedKey)) {
            warnings.push(`${label}: «${pair.civ} / ${pair.imp}» es el par anterior invertido; la ronda se repetiría.`);
        } else if (context.canonicalPairKeys?.has(invertedKey)) {
            warnings.push(`${label}: «${pair.imp} / ${pair.civ}» ya existe invertido en el catálogo de Entrevelo.`);
        } else if (otherOwnPairKeys.has(invertedKey)) {
            warnings.push(`${label}: «${pair.imp} / ${pair.civ}» ya está invertido en otra de tus categorías.`);
        }
    });

    return {
        errors,
        warnings,
        value: errors.length === 0 ? { name, pairs } : null,
    };
};

/** ID estable `custom:<slug>` (con sufijo si el slug ya está usado). */
export const createUserCategoryId = (
    name: string,
    existingIds: ReadonlySet<string>,
    suffix: () => string = () => Math.random().toString(36).slice(2, 6)
): string => {
    const slug = slugifyCategory(name) || 'categoria';
    const base = `custom:${slug}`;
    if (!existingIds.has(base)) return base;
    let candidate = `${base}-${suffix()}`;
    while (existingIds.has(candidate)) candidate = `${base}-${suffix()}`;
    return candidate;
};

/**
 * Saneado al cargar (integridad Fase 2): tipos, topes, IDs con
 * prefijo, nombres únicos normalizados y pares válidos. Lo inválido
 * se descarta sin tocar el resto.
 */
export const sanitizeUserCategories = (
    raw: unknown,
    canonicalNames: string[] = []
): UserCategory[] => {
    if (!Array.isArray(raw)) return [];
    const result: UserCategory[] = [];
    const seenIds = new Set<string>();
    for (const entry of raw) {
        if (result.length >= MAX_USER_CATEGORIES) break;
        if (!entry || typeof entry !== 'object') continue;
        const record = entry as Record<string, unknown>;
        const name = clean(record.name, MAX_USER_CATEGORY_NAME);
        if (!name) continue;
        // Saneado reutilizando la MISMA validación que guardar/importar:
        // si hay errores por pares concretos se retiran esos pares y se
        // revalida, en vez de mantener reglas paralelas que divergen
        // (antes el saneado dejaba pasar pistas que delatan la palabra
        // o pistas de más de dos palabras).
        let pairs = (Array.isArray(record.pairs) ? record.pairs : [])
            .slice(0, MAX_PAIRS_PER_USER_CATEGORY)
            .filter((pair): pair is CategoryData =>
                !!pair && typeof pair === 'object')
            .map(normalizePair);
        let validation = validateUserCategory(
            { name, pairs },
            { canonicalNames, existing: result }
        );
        let guard = 0;
        while (!validation.value && pairs.length > 0 && guard < 10) {
            guard += 1;
            const badIndexes = new Set<number>();
            for (const error of validation.errors) {
                const match = /^Par (\d+):/.exec(error);
                if (match) badIndexes.add(Number(match[1]) - 1);
            }
            if (badIndexes.size === 0) break; // error de nombre/unicidad
            pairs = pairs.filter((_, i) => !badIndexes.has(i));
            validation = validateUserCategory(
                { name, pairs },
                { canonicalNames, existing: result }
            );
        }
        if (!validation.value) continue;
        let id = typeof record.id === 'string' ? record.id.trim() : '';
        if (!id.startsWith('custom:') || id.length > 128 || seenIds.has(id)) {
            id = createUserCategoryId(validation.value.name, seenIds);
        }
        seenIds.add(id);
        const now = Date.now();
        result.push({
            id,
            name: validation.value.name,
            pairs: validation.value.pairs,
            createdAt: typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)
                ? record.createdAt : now,
            updatedAt: typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt)
                ? record.updatedAt : now,
        });
    }
    return result;
};

/**
 * Qué ha descartado el saneado al cargar frente a lo guardado.
 * Descartar sin decir nada convertía una colisión de nombre tras
 * actualizar el catálogo (o una pista que ahora delata) en pérdida
 * silenciosa y permanente al primer guardado de montaje: quien carga
 * usa esto para respaldar el crudo y avisar una vez.
 */
export const countDroppedUserCategoryData = (
    raw: unknown,
    sanitized: UserCategory[]
): { categories: number; pairs: number } => {
    if (!Array.isArray(raw)) return { categories: 0, pairs: 0 };
    const rawPairs = raw.reduce((total, entry) => {
        if (!entry || typeof entry !== 'object') return total;
        const pairs = (entry as Record<string, unknown>).pairs;
        return total + (Array.isArray(pairs) ? pairs.length : 0);
    }, 0);
    const keptPairs = sanitized.reduce((total, c) => total + c.pairs.length, 0);
    return {
        categories: Math.max(0, raw.length - sanitized.length),
        pairs: Math.max(0, rawPairs - keptPairs),
    };
};

/**
 * Limpia las referencias a una categoría propia borrada: selección,
 * favoritos, baraja del explorador y blacklist temporal. Función pura
 * para que el borrado la aplique de una vez (antes explorerDeck
 * conservaba el ID borrado y el explorador podía «elegirlo»).
 */
export interface CategoryReferences {
    selectedCategories: string[];
    favoriteCategories: string[];
    explorerDeck: string[];
    temporaryBlacklist: Record<string, number>;
}

export const pruneCategoryReferences = (
    refs: CategoryReferences,
    deletedId: string
): CategoryReferences => {
    const temporaryBlacklist = { ...refs.temporaryBlacklist };
    delete temporaryBlacklist[deletedId];
    return {
        selectedCategories: refs.selectedCategories.filter(id => id !== deletedId),
        favoriteCategories: refs.favoriteCategories.filter(id => id !== deletedId),
        explorerDeck: refs.explorerDeck.filter(id => id !== deletedId),
        temporaryBlacklist,
    };
};

/**
 * Quita una categoría borrada de los conjuntos guardados. Debe
 * correr en el momento del borrado: el efecto de CategorySelector
 * que podaba por CATEGORY_ID_SET corría antes que el efecto padre
 * que re-registra las propias (efectos hijo antes que padre), así
 * que el ID muerto sobrevivía en los conjuntos hasta el siguiente
 * cambio de propias — y «resucitaba» si se recreaba una propia con
 * el mismo nombre (el ID custom:<slug> es determinista).
 */
export const pruneCategoryPresets = (
    presets: CategoryPreset[],
    deletedId: string
): CategoryPreset[] => {
    let changed = false;
    const next = presets.map(preset => {
        if (!preset.categories.includes(deletedId)) return preset;
        changed = true;
        return {
            ...preset,
            categories: preset.categories.filter(id => id !== deletedId),
        };
    });
    return changed ? next : presets;
};

// ---------------------------------------------------------------------------
// Exportar / importar
// ---------------------------------------------------------------------------

export interface UserCategoriesExport {
    app: 'entrevelo';
    kind: 'user-categories';
    version: 1;
    exportedAt: string;
    categories: Array<{ name: string; pairs: CategoryData[] }>;
}

export const exportUserCategories = (
    categories: UserCategory[],
    now = new Date()
): string => JSON.stringify({
    app: 'entrevelo',
    kind: 'user-categories',
    version: 1,
    exportedAt: now.toISOString(),
    categories: categories.map(c => ({
        name: c.name,
        pairs: c.pairs.map(p => ({ civ: p.civ, imp: p.imp, hints: pairHints(p) })),
    })),
} satisfies UserCategoriesExport, null, 2);

export interface ImportEntryError {
    index: number;
    name: string;
    message: string;
}

export interface ImportParseResult {
    inputs: UserCategoryInput[];
    errors: ImportEntryError[];
    warnings: string[];
}

const pairFromUnknown = (raw: unknown): CategoryData | null => {
    if (!raw || typeof raw !== 'object') return null;
    const record = raw as Record<string, unknown>;
    const civ = record.civ ?? record.civil ?? record.palabra;
    const imp = record.imp ?? record.impostor ?? record.impostora;
    const hintsRaw = record.hints ?? record.pistas ?? record.hint ?? record.pista;
    const hints = Array.isArray(hintsRaw)
        ? hintsRaw.slice(0, 12).filter((h): h is string => typeof h === 'string')
        : typeof hintsRaw === 'string' ? [hintsRaw] : [];
    if (typeof civ !== 'string' || typeof imp !== 'string') return null;
    return { civ, imp, hints };
};

/**
 * Parsea un JSON importado (formato de exportación, {categories:[…]}
 * o array suelto) y valida cada entrada por separado: las buenas
 * entran y las malas se reportan con su índice y motivo.
 */
export const parseUserCategoriesImport = (
    text: string,
    context: Omit<UserCategoryContext, 'editingId'>
): ImportParseResult => {
    if (typeof text !== 'string' || text.length > MAX_IMPORT_TEXT_LENGTH) {
        return {
            inputs: [],
            errors: [{
                index: -1,
                name: '',
                message: `El archivo es demasiado grande (máximo ${Math.round(MAX_IMPORT_TEXT_LENGTH / 1000)} KB de texto). Divide la importación en archivos más pequeños.`,
            }],
            warnings: [],
        };
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        return {
            inputs: [],
            errors: [{ index: -1, name: '', message: 'El texto no es JSON válido.' }],
            warnings: [],
        };
    }
    const entries: unknown[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray((parsed as Record<string, unknown>)?.categories)
            ? (parsed as Record<string, unknown>).categories as unknown[]
            : [];
    if (entries.length === 0) {
        return {
            inputs: [],
            errors: [{
                index: -1,
                name: '',
                message: 'No se encontró ninguna categoría. Se espera el JSON exportado por Entrevelo.',
            }],
            warnings: [],
        };
    }

    const inputs: UserCategoryInput[] = [];
    const errors: ImportEntryError[] = [];
    const warnings: string[] = [];
    if (entries.length > MAX_IMPORT_ENTRIES) {
        errors.push({
            index: -1,
            name: '',
            message: `El archivo trae ${entries.length} categorías y el máximo por importación es ${MAX_IMPORT_ENTRIES}: se procesan las primeras ${MAX_IMPORT_ENTRIES} y el resto se ignora.`,
        });
        entries.length = MAX_IMPORT_ENTRIES;
    }
    let totalPairsSeen = 0;
    // Las entradas ya aceptadas cuentan para la unicidad de las siguientes,
    // salvo que compartan nombre con una existente (eso fusiona, no duplica).
    const acceptedNames = new Set<string>();

    entries.forEach((entry, index) => {
        if (!entry || typeof entry !== 'object') {
            errors.push({ index, name: '', message: 'Entrada no válida (se esperaba un objeto).' });
            return;
        }
        const record = entry as Record<string, unknown>;
        // Nombre ya truncado: el crudo podía tener 400.000
        // caracteres y acababa incrustado entero en cada aviso, y
        // su clave no coincidía con la del nombre guardado (40).
        const name = clean(
            typeof record.name === 'string' ? record.name
                : typeof record.nombre === 'string' ? record.nombre : '',
            MAX_USER_CATEGORY_NAME
        );
        const rawPairsAll = Array.isArray(record.pairs) ? record.pairs
            : Array.isArray(record.pares) ? record.pares : [];
        const alreadyOverCap = totalPairsSeen > MAX_IMPORT_TOTAL_PAIRS;
        totalPairsSeen += rawPairsAll.length;
        if (totalPairsSeen > MAX_IMPORT_TOTAL_PAIRS) {
            if (alreadyOverCap) return;
            errors.push({
                index,
                name,
                message: `Se supera el máximo de ${MAX_IMPORT_TOTAL_PAIRS} pares por importación: esta categoría y las siguientes se ignoran.`,
            });
            return;
        }
        if (rawPairsAll.length > MAX_PAIRS_PER_USER_CATEGORY) {
            errors.push({
                index,
                name,
                message: `«${name}» trae ${rawPairsAll.length} pares y el máximo por categoría es ${MAX_PAIRS_PER_USER_CATEGORY}: se procesan los primeros ${MAX_PAIRS_PER_USER_CATEGORY}.`,
            });
        }
        const rawPairs = rawPairsAll.slice(0, MAX_PAIRS_PER_USER_CATEGORY);
        const pairs: CategoryData[] = [];
        rawPairs.forEach((rawPair, pairIndex) => {
            const pair = pairFromUnknown(rawPair);
            if (pair) pairs.push(pair);
            else errors.push({
                index,
                name,
                message: `Par ${pairIndex + 1} ilegible (faltan civ/imp). Se ha omitido ese par.`,
            });
        });

        const nameKey = ownKey(name);
        const mergesWithExisting = context.existing.some(
            c => ownKey(c.name) === nameKey
        );
        if (acceptedNames.has(nameKey) && !mergesWithExisting) {
            // Segunda entrada con el mismo nombre en el archivo: se fusiona
            // con la primera aceptada en vez de duplicar la categoría,
            // pero validada igual que la primera. Antes entraba sin
            // validar: pistas que delatan la palabra, civ=imp o más de
            // 200 pares quedaban jugables en la sesión.
            const first = inputs.find(i => ownKey(i.name) === nameKey);
            if (first) {
                const validation = validateUserCategory(
                    { name, pairs },
                    {
                        ...context,
                        existing: context.existing.filter(
                            c => ownKey(c.name) !== nameKey),
                    }
                );
                warnings.push(...validation.warnings.map(w => `«${name}»: ${w}`));
                if (!validation.value) {
                    for (const message of validation.errors) {
                        errors.push({ index, name, message });
                    }
                    return;
                }
                const known = new Set(first.pairs.map(p => ownPairKey(p.civ, p.imp)));
                let skippedOverCap = 0;
                for (const pair of validation.value.pairs) {
                    const key = ownPairKey(pair.civ, pair.imp);
                    if (known.has(key)) continue;
                    if (first.pairs.length >= MAX_PAIRS_PER_USER_CATEGORY) {
                        skippedOverCap += 1;
                        continue;
                    }
                    known.add(key);
                    first.pairs.push(pair);
                }
                warnings.push(`«${name}» venía dos veces en el archivo: se han fusionado sus pares.`);
                if (skippedOverCap > 0) {
                    errors.push({
                        index,
                        name,
                        message: `«${name}» supera el máximo de ${MAX_PAIRS_PER_USER_CATEGORY} pares al fusionar: ${skippedOverCap} par${skippedOverCap === 1 ? '' : 'es'} se ha${skippedOverCap === 1 ? '' : 'n'} omitido.`,
                    });
                }
                return;
            }
        }

        const validation = validateUserCategory(
            { name, pairs },
            {
                ...context,
                // Si fusiona con una existente, su nombre no es un conflicto.
                existing: mergesWithExisting
                    ? context.existing.filter(c => ownKey(c.name) !== nameKey)
                    : context.existing,
            }
        );
        warnings.push(...validation.warnings.map(w => `«${name || `entrada ${index + 1}`}»: ${w}`));
        if (mergesWithExisting && validation.value) {
            // El destino se excluyó del contexto para que su nombre no
            // conflicte, pero sus pares sí cuentan: un invertido
            // contra ellos entraría sin aviso y la fusión lo omite.
            const target = context.existing.find(
                c => ownKey(c.name) === nameKey);
            const targetKeys = new Set(
                (target?.pairs || []).map(pair => ownPairKey(pair.civ, pair.imp)));
            for (const pair of validation.value.pairs) {
                if (targetKeys.has(ownPairKey(pair.imp, pair.civ)) &&
                    !targetKeys.has(ownPairKey(pair.civ, pair.imp))) {
                    warnings.push(
                        `«${name}»: «${pair.civ} / ${pair.imp}» es el invertido de un par que ya tienes; se omite al fusionar.`);
                }
            }
        }
        if (!validation.value) {
            for (const message of validation.errors) {
                errors.push({ index, name, message });
            }
            return;
        }
        acceptedNames.add(nameKey);
        inputs.push(validation.value);
    });

    return { inputs, errors, warnings };
};

export interface MergeReport {
    created: string[];
    mergedInto: Array<{ name: string; addedPairs: number; skippedPairs: number }>;
    skipped: Array<{ name: string; reason: string }>;
}

/**
 * Fusiona entradas importadas con las categorías propias: mismo
 * nombre normalizado = misma categoría (se añaden solo pares nuevos);
 * nombre nuevo = categoría nueva con ID estable. Nunca duplica.
 */
export const mergeUserCategories = (
    existing: UserCategory[],
    inputs: UserCategoryInput[],
    now = Date.now()
): { categories: UserCategory[]; report: MergeReport } => {
    const categories = existing.map(c => ({ ...c, pairs: [...c.pairs] }));
    const report: MergeReport = { created: [], mergedInto: [], skipped: [] };
    const ids = new Set(categories.map(c => c.id));

    for (const input of inputs) {
        const nameKey = ownKey(input.name);
        const target = categories.find(c => ownKey(c.name) === nameKey);
        if (target) {
            const known = new Set(target.pairs.map(p => ownPairKey(p.civ, p.imp)));
            let addedPairs = 0;
            let skippedPairs = 0;
            for (const pair of input.pairs) {
                const key = ownPairKey(pair.civ, pair.imp);
                // El invertido de un par del destino es la misma ronda
                // por otra puerta: se omite como el duplicado (la
                // validación al importar avisa de cuáles).
                const invertedKey = ownPairKey(pair.imp, pair.civ);
                if (known.has(key) || known.has(invertedKey) ||
                    target.pairs.length >= MAX_PAIRS_PER_USER_CATEGORY) {
                    skippedPairs += 1;
                    continue;
                }
                known.add(key);
                target.pairs.push(pair);
                addedPairs += 1;
            }
            target.updatedAt = now;
            report.mergedInto.push({ name: target.name, addedPairs, skippedPairs });
            continue;
        }
        if (categories.length >= MAX_USER_CATEGORIES) {
            report.skipped.push({
                name: input.name,
                reason: `Ya tienes ${MAX_USER_CATEGORIES} categorías propias (el máximo).`,
            });
            continue;
        }
        const id = createUserCategoryId(input.name, ids);
        ids.add(id);
        categories.push({
            id,
            name: input.name,
            pairs: input.pairs.slice(0, MAX_PAIRS_PER_USER_CATEGORY),
            createdAt: now,
            updatedAt: now,
        });
        report.created.push(input.name);
    }
    return { categories, report };
};
