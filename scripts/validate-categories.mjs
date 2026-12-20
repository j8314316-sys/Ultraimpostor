#!/usr/bin/env node
/**
 * Validador de datos de categorías (Fase 2).
 *
 * Comprueba sobre el catálogo canónico real (categories.ts +
 * constants.ts): categorías no vacías, IDs slug únicos, pares
 * deduplicados por civ+imp normalizados, civ ≠ imp, pistas de una
 * palabra (con excepciones justificadas) y referencias de
 * colecciones/grupos de afinidad existentes.
 *
 * Criterio de duplicados (cuarta oleada, 2026-12-13): una civ solo
 * puede aparecer una vez dentro de su categoría (con dos variantes
 * la ronda se repite y la exhaustión miente) y un par exacto
 * civ/imp solo puede vivir en una categoría, su hogar más
 * específico (la misma ronda no debe salir por dos puertas). Ambas
 * cosas rompen el build. La misma civ con distinto imp en otra
 * categoría es legítima (polisemia o lente distinta: «Silla» en
 * Objetos y en Deportes) y solo avisa; los hogares forzados se
 * recortaron a mano en la cuarta oleada.
 *
 * Auditoría editorial (mañana 2026-12-14, bloque extra 2): el par
 * INVERTIDO (Escoba/Fregona tras Fregona/Escoba) es la misma ronda
 * por otra puerta y la clave ordenada no lo veía: había 51. Ahora
 * el par sin orden es único en todo el catálogo. Y la pista de una
 * palabra que promete el manual se disfrazaba de dos: con barra
 * («Arroz/Fideo», 132: cada lado distinguía civ de imp y regalaba
 * la palabra al impostor) o pegada en camelCase («NoEstá», ~20).
 * Ambas formas rompen el build, igual que una pista que repite un
 * trozo de civ/imp («Bici» para Carril Bici). Marcas con camelCase
 * propio (TikTok, PlayStation) están en la lista de excepciones.
 *
 * Pistas multipalabra permitidas: nombres propios o términos
 * compuestos cuyo significado se pierde al recortar (p. ej.
 * «Sistema Solar», «Semana Santa»). El resto se corrigió a una
 * palabra en Fase 2 («Campo Infinito» → «Infinito», etc.).
 *
 * Sale con código 1 si algo falla.
 */
import { importTs } from './ts-loader.mjs';

const categories = await importTs('categories.ts');
// Catálogo diferido: estos tests ejercen pares canónicos.
await categories.loadCategoryCatalog();
const constants = await importTs('constants.ts');
const categoryId = await importTs('utils/categoryId.ts');

const { CATEGORIES_DATA, CATEGORY_NAMES, CATEGORY_IDS, CATEGORY_MERGE_STATS } = categories;
const { CURATED_COLLECTIONS, CATEGORY_AFFINITY_GROUPS } = constants;

const ALLOWED_MULTI_WORD_HINTS = new Set([
    'Operación Triunfo', // nombre propio (programa)
    'Battle Royale', // género, término compuesto
    'Mundo Abierto', // género, término compuesto
    'Sistema Solar', // término compuesto
    'Ciencia Ficción', // género, término compuesto
    'Blanco y Negro', // expresión hecha
    'Semana Santa', // nombre propio (festividad)
    'País Vasco', // nombre propio
    'Reino Unido', // nombre propio
    'San Fermín', // nombre propio
    'Stephen King', // nombre propio
    'Puerto Rico', // nombre propio
]);

let failures = 0;
const check = (name, cond, detail = '') => {
    console.log(`  ${cond ? 'OK  ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!cond) failures++;
};
const warn = (name, detail = '') => {
    console.log(`  AVISO ${name}${detail ? ` — ${detail}` : ''}`);
};

console.log('\n== CATEGORÍAS CANÓNICAS ==');
console.log(
    `fuentes=${CATEGORY_MERGE_STATS.sourceCategories} canónicas=${CATEGORY_MERGE_STATS.canonicalCategories} ` +
    `fusionadas=${CATEGORY_MERGE_STATS.mergedDuplicateCategories} pares=${CATEGORY_MERGE_STATS.pairsBeforeDedup}→` +
    `${CATEGORY_MERGE_STATS.pairsAfterDedup} duplicados fuera=${CATEGORY_MERGE_STATS.duplicatePairsRemoved}`
);

check('hay categorías canónicas', CATEGORY_IDS.length > 0, `${CATEGORY_IDS.length}`);
check('IDs únicos y en formato slug',
    new Set(CATEGORY_IDS).size === CATEGORY_IDS.length &&
    CATEGORY_IDS.every(id => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)));
check('toda categoría tiene nombre visible',
    CATEGORY_IDS.every(id => typeof CATEGORY_NAMES[id] === 'string' && CATEGORY_NAMES[id].length > 0));
check('sin categorías vacías',
    CATEGORY_IDS.every(id => CATEGORIES_DATA[id].length > 0),
    CATEGORY_IDS.filter(id => CATEGORIES_DATA[id].length === 0).join(', '));

// Pares: dedup, civ≠imp, pistas
let totalPairs = 0;
const dupPairs = [];
const sameWord = [];
const multiHints = [];
const missingHints = [];
const hintEqualsWord = [];
const slashHints = [];
const gluedHints = [];
const hintTokenOfWord = [];
// Marcas cuyo nombre propio lleva camelCase: no son dos palabras pegadas.
const ALLOWED_CAMEL_HINTS = new Set(['TikTok', 'PlayStation', 'YouTube']);
const HINT_TOKEN_STOPWORDS = new Set(['los', 'las', 'una', 'uno', 'del', 'con', 'por', 'para']);
const wordTokens = (s) => categoryId.normalizeCategoryKey(s).split(' ')
    .filter(t => t.length >= 3 && !HINT_TOKEN_STOPWORDS.has(t));
const dupHintsInPair = [];
const stubCategories = [];
const dupCivInCategory = [];
const civCategories = new Map(); // civ normalizada -> Set de categorías
const pairCategories = new Map(); // par normalizado -> Set de categorías
const unorderedPairs = new Map(); // par sin orden -> lista de hogares
for (const id of CATEGORY_IDS) {
    if (CATEGORIES_DATA[id].length < 25) {
        stubCategories.push(`${id} (${CATEGORIES_DATA[id].length})`);
    }
    const seen = new Set();
    const seenCivs = new Set();
    for (const pair of CATEGORIES_DATA[id]) {
        totalPairs++;
        const key = categoryId.wordPairKey(pair.civ, pair.imp);
        if (seen.has(key)) dupPairs.push(`${id}: ${pair.civ}/${pair.imp}`);
        seen.add(key);
        const civKey = categoryId.normalizeCategoryKey(pair.civ);
        if (seenCivs.has(civKey)) dupCivInCategory.push(`${id}: ${pair.civ}`);
        seenCivs.add(civKey);
        if (!civCategories.has(civKey)) civCategories.set(civKey, new Set());
        civCategories.get(civKey).add(id);
        if (!pairCategories.has(key)) pairCategories.set(key, new Set());
        pairCategories.get(key).add(id);
        const unorderedKey = [civKey, categoryId.normalizeCategoryKey(pair.imp)].sort().join('|');
        if (!unorderedPairs.has(unorderedKey)) unorderedPairs.set(unorderedKey, []);
        unorderedPairs.get(unorderedKey).push(`${id}: ${pair.civ}/${pair.imp}`);
        if (civKey === categoryId.normalizeCategoryKey(pair.imp)) {
            sameWord.push(`${id}: ${pair.civ}`);
        }
        const hints = [...(pair.hints || []), ...(pair.hint ? [pair.hint] : [])];
        if (hints.length === 0) missingHints.push(`${id}: ${pair.civ}`);
        const hintKeys = hints.map(h => categoryId.normalizeCategoryKey(h));
        if (new Set(hintKeys).size !== hintKeys.length) {
            dupHintsInPair.push(`${id}: ${pair.civ}/${pair.imp} [${hints.join(', ')}]`);
        }
        for (const hint of hints) {
            if (hint.trim().split(/\s+/).length > 1 && !ALLOWED_MULTI_WORD_HINTS.has(hint)) {
                multiHints.push(`${id}: ${pair.civ} → «${hint}»`);
            }
            const hintKey = categoryId.normalizeCategoryKey(hint);
            if (hintKey === civKey ||
                hintKey === categoryId.normalizeCategoryKey(pair.imp)) {
                hintEqualsWord.push(`${id}: ${pair.civ}/${pair.imp} pista «${hint}»`);
            }
            if (hint.includes('/')) {
                slashHints.push(`${id}: ${pair.civ}/${pair.imp} pista «${hint}»`);
            }
            if (/[a-záéíóúñ][A-ZÁÉÍÓÚÑ]/.test(hint) && !ALLOWED_CAMEL_HINTS.has(hint)) {
                gluedHints.push(`${id}: ${pair.civ}/${pair.imp} pista «${hint}»`);
            }
            const pairTokens = [...wordTokens(pair.civ), ...wordTokens(pair.imp)];
            if (wordTokens(hint).some(t => pairTokens.includes(t))) {
                hintTokenOfWord.push(`${id}: ${pair.civ}/${pair.imp} pista «${hint}»`);
            }
        }
    }
}
const civAcrossCategories = [...civCategories.entries()]
    .filter(([, cats]) => cats.size > 1);
const pairAcrossCategories = [...pairCategories.entries()]
    .filter(([, cats]) => cats.size > 1);
check('pares deduplicados dentro de cada categoría', dupPairs.length === 0, dupPairs.slice(0, 5).join('; '));
check('civ ≠ imp en todos los pares', sameWord.length === 0, sameWord.slice(0, 5).join('; '));
check('todos los pares tienen pistas', missingHints.length === 0, missingHints.slice(0, 5).join('; '));
check('pistas de una palabra (salvo excepciones documentadas)',
    multiHints.length === 0, multiHints.slice(0, 10).join('; '));
console.log(`  pares totales: ${totalPairs}; excepciones multipalabra permitidas: ${ALLOWED_MULTI_WORD_HINTS.size}`);
check('ninguna pista repite civ/imp (delataría la ronda)',
    hintEqualsWord.length === 0, hintEqualsWord.slice(0, 10).join('; '));
check('ninguna pista duplicada dentro de un par',
    dupHintsInPair.length === 0, dupHintsInPair.slice(0, 10).join('; '));
check('ninguna pista con barra (dos palabras que distinguen civ de imp)',
    slashHints.length === 0, slashHints.slice(0, 10).join('; '));
check('ninguna pista con dos palabras pegadas en camelCase',
    gluedHints.length === 0, gluedHints.slice(0, 10).join('; '));
check('ninguna pista repite un trozo de civ/imp',
    hintTokenOfWord.length === 0, hintTokenOfWord.slice(0, 10).join('; '));
const unorderedDup = [...unorderedPairs.values()].filter(homes => homes.length > 1);
check('ningún par repetido sin orden (invertido = misma ronda)',
    unorderedDup.length === 0,
    unorderedDup.slice(0, 10).map(homes => homes.join(' ; ')).join(' | '));
// Desde la ampliación editorial (2026-12-13) ninguna categoría
// integrada baja de 25 pares: si una vuelve a ser stub, es fallo.
check('ninguna categoría integrada es stub (≥25 pares)',
    stubCategories.length === 0, stubCategories.join(', '));
check('ninguna civ duplicada dentro de su categoría',
    dupCivInCategory.length === 0,
    dupCivInCategory.slice(0, 10).join('; '));
if (civAcrossCategories.length > 0) {
    warn(`${civAcrossCategories.length} civ presentes en más de una categoría (legítimo si el imp difiere)`,
        civAcrossCategories.slice(0, 5)
            .map(([civ, cats]) => `${civ} (${[...cats].join(', ')})`).join('; '));
}
check('ningún par exacto civ/imp repetido entre categorías',
    pairAcrossCategories.length === 0,
    pairAcrossCategories.slice(0, 10)
        .map(([pair, cats]) => `${pair} (${[...cats].join(', ')})`).join('; '));

// Referencias de colecciones y afinidad
const idSet = new Set(CATEGORY_IDS);
const badCollectionRefs = [];
for (const collection of CURATED_COLLECTIONS) {
    for (const ref of collection.categories) {
        if (!idSet.has(ref)) badCollectionRefs.push(`${collection.id}: ${ref}`);
    }
    if (collection.categories.length === 0) badCollectionRefs.push(`${collection.id}: vacía`);
}
check('colecciones resuelven a categorías existentes',
    badCollectionRefs.length === 0, badCollectionRefs.join('; '));

const badAffinityRefs = [];
for (const [group, refs] of Object.entries(CATEGORY_AFFINITY_GROUPS)) {
    for (const ref of refs) {
        if (!idSet.has(ref)) badAffinityRefs.push(`${group}: ${ref}`);
    }
}
check('grupos de afinidad resuelven a categorías existentes',
    badAffinityRefs.length === 0, badAffinityRefs.join('; '));
// Toda categoría en exactamente un grupo: fuera de grupo nunca
// recibía el bonus de diversidad (quedaba a 1/1,5 sistemático).
const affinityCounts = new Map();
for (const refs of Object.values(CATEGORY_AFFINITY_GROUPS)) {
    for (const ref of refs) affinityCounts.set(ref, (affinityCounts.get(ref) || 0) + 1);
}
const affinityGaps = CATEGORY_IDS.filter(id => affinityCounts.get(id) !== 1);
check('toda categoría en exactamente un grupo de afinidad',
    affinityGaps.length === 0, affinityGaps.join(', '));

// Resolución de nombres antiguos
check('«Objetos cotidianos» y «cotidianos» resuelven a objetos-cotidianos',
    categoryId.resolveCategoryId('Objetos cotidianos', idSet) === 'objetos-cotidianos' &&
    categoryId.resolveCategoryId('cotidianos', idSet) === 'objetos-cotidianos');
check('«Comidas y bebidas» resuelve a comidas-y-bebidas',
    categoryId.resolveCategoryId('Comidas y bebidas', idSet) === 'comidas-y-bebidas');
check('«Ciso» ya no existe como palabra civil',
    !Object.values(CATEGORIES_DATA).flat().some(p => p.civ === 'Ciso'));

console.log(failures === 0 ? '\nCategorías OK.' : `\n${failures} comprobación(es) FALLO.`);
process.exit(failures === 0 ? 0 : 1);
