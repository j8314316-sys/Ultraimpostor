#!/usr/bin/env node
/**
 * Catálogo diferido (bloque extra mañana 2026-12-14): el arranque
 * ligero (manifiesto + propias registradas antes de sanear) no debe
 * perder referencias guardadas ni exhaustión, y al cargar el chunk
 * los pares canónicos entran sin pisar las propias.
 *
 * Este script importa categories.ts en un proceso fresco y comprueba
 * el estado ANTES de loadCategoryCatalog: si algún import eager
 * arrastrara los pares, la primera guarda lo caza.
 */
import { importTs } from './ts-loader.mjs';

const categories = await importTs('categories.ts');
const persistence = await importTs('utils/persistence.ts');
const manifest = await importTs('categoryManifest.ts');

let failures = 0;
const check = (name, cond) => {
    console.log(`  ${cond ? 'OK  ' : 'FALLO'} ${name}`);
    if (!cond) failures++;
};

console.log('== CATÁLOGO DIFERIDO ==');

const defaults = {
    hintMode: false, trollMode: false, partyMode: false,
    partyIntensity: 'auto', partyMessageFrequency: 'normal',
    partyAlcoholFree: false, partyVoiceEnabled: false, partySpeakerMode: false,
    architectMode: false, oracleMode: false, vanguardiaMode: false,
    nexusMode: false, passPhoneMode: true, shuffleEnabled: false,
    impostorEffects: true, revealMethod: 'hold', swipeSensitivity: 'medium',
    holdRevealSpeed: 'medium', hapticFeedback: true, soundEnabled: true,
    discreetRevealMode: true, selectedCategories: [], renunciaMode: false,
    protocolMagistrado: false, magistradoMinPlayers: 6,
    memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
    categoryRepetitionAvoidance: 'medium', rareCategoryBoost: false,
    rotationMode: false, favoriteCategories: [], explorerMode: false,
    allowReReveal: false, performanceMode: false, performancePreference: 'auto',
    largeText: false, highContrast: false,
    useSifonMode: false, usePrismaMode: false, usePrismaLiteMode: false,
    useTabbedLayout: false, disableUnlockPopups: false,
};

// --- Antes de cargar: manifiesto completo, pares canónicos fuera ---
check('antes de cargar: catálogo no cargado y sin pares canónicos',
    !categories.isCategoryCatalogLoaded() &&
    Object.keys(categories.CATEGORIES_DATA).length === 0 &&
    Object.keys(categories.CANONICAL_CATEGORIES_DATA).length === 0);
check('antes de cargar: IDs y nombres canónicos completos (manifiesto)',
    categories.CATEGORY_IDS.length === manifest.CANONICAL_CATEGORY_MANIFEST.length &&
    categories.CATEGORY_ID_SET.has('animales') &&
    categories.categoryDisplayName('animales') === 'Animales' &&
    categories.categoryPairCount('animales') ===
        manifest.CANONICAL_CATEGORY_MANIFEST.find(e => e.id === 'animales').pairs);

// --- Registro custom previo al saneado (como useGameState) ---
categories.registerUserCategories([{
    id: 'custom:familia',
    name: 'Familia',
    pairs: [
        { civ: 'Abuela', imp: 'Tía', hints: ['Casa'] },
        { civ: 'Primo', imp: 'Sobrino', hints: ['Familia'] },
    ],
}]);
check('propia registrada antes de cargar: ID, nombre y conteo vivos',
    categories.CATEGORY_ID_SET.has('custom:familia') &&
    categories.categoryDisplayName('custom:familia') === 'Familia' &&
    categories.categoryPairCount('custom:familia') === 2 &&
    categories.CATEGORY_IDS[categories.CATEGORY_IDS.length - 1] === 'custom:familia');

const settings = persistence.sanitizeSettings({
    ...defaults,
    selectedCategories: ['animales', 'custom:familia', 'inventada'],
    favoriteCategories: ['custom:familia', 'comidas-y-bebidas'],
}, defaults);
check('saneado pre-carga conserva selección y favoritas (canónica + propia)',
    settings.selectedCategories.join() === 'animales,custom:familia' &&
    settings.favoriteCategories.join() === 'custom:familia,comidas-y-bebidas');

const conjuntos = persistence.sanitizeCategoryPresets([{
    id: 'c1', name: 'Casa', emoji: '🏠',
    categories: ['custom:familia', 'animales', 'inventada'], createdAt: 1,
}]);
check('saneado pre-carga conserva conjuntos con propia y canónica',
    conjuntos.length === 1 &&
    conjuntos[0].categories.join() === 'custom:familia,animales');

const presets = persistence.sanitizeSettingsPresets([{
    id: 'p1', name: 'Noche', createdAt: 1,
    settings: { ...defaults, selectedCategories: ['custom:familia'] },
}], defaults);
check('saneado pre-carga conserva presets de ajustes con propia',
    presets.length === 1 &&
    presets[0].settings.selectedCategories.join() === 'custom:familia');

const history = persistence.sanitizeHistory({
    roundCounter: 7,
    lastCategories: ['animales', 'custom:familia'],
    temporaryBlacklist: { animales: 2, 'custom:familia': 3 },
    explorerDeck: ['animales', 'custom:familia'],
    categoryExhaustion: {
        animales: {
            usedWords: ['Perro', 'Gato', 'PalabraObsoleta'],
            totalWords: 999, lastReset: 10, cycleCount: 1,
        },
        'custom:familia': {
            usedWords: ['Abuela', 'Inventada'],
            totalWords: 999, lastReset: 10, cycleCount: 0,
        },
    },
});
const animalesManifest = manifest.CANONICAL_CATEGORY_MANIFEST
    .find(e => e.id === 'animales');
check('historial pre-carga: bloqueo, últimas y deck conservan propia+canónica',
    history.temporaryBlacklist.animales === 2 &&
    history.temporaryBlacklist['custom:familia'] === 3 &&
    history.lastCategories.join() === 'animales,custom:familia' &&
    history.explorerDeck.join() === 'animales,custom:familia');
check('exhaustión canónica pre-carga no se quema (usedWords intactas, total del manifiesto)',
    history.categoryExhaustion.animales.usedWords.join() ===
        'Perro,Gato,PalabraObsoleta' &&
    history.categoryExhaustion.animales.totalWords === animalesManifest.civs);
check('exhaustión propia pre-carga sí filtra contra sus pares registrados',
    history.categoryExhaustion['custom:familia'].usedWords.join() === 'Abuela' &&
    history.categoryExhaustion['custom:familia'].totalWords === 2);

const restored = persistence.sanitizeInProgressRound({
    pendingRound: {
        id: 'r1', roundNumber: 8, categoryId: 'custom:familia',
        wordPair: { civ: 'Abuela', imp: 'Tía', hints: ['Casa'] },
    },
    gameData: [
        { id: 'a', name: 'Ana', role: 'Civil', word: 'Abuela', realWord: 'Abuela', isImp: false, category: 'custom:familia' },
        { id: 'b', name: 'Luis', role: 'Civil', word: 'Abuela', realWord: 'Abuela', isImp: false, category: 'custom:familia' },
        { id: 'c', name: 'Marta', role: 'Impostor', word: 'PISTA: Casa', realWord: 'Abuela', isImp: true, category: 'custom:familia' },
    ],
    players: [
        { id: 'a', name: 'Ana' }, { id: 'b', name: 'Luis' }, { id: 'c', name: 'Marta' },
    ],
    currentPlayerIndex: 1,
});
check('ronda restaurada pre-carga conserva categoría propia',
    !!restored && restored.pendingRound.categoryId === 'custom:familia');

// --- Carga: pares dentro, propias intactas, orden estable ---
let notified = 0;
const unsubscribe = categories.subscribeCategoryCatalog(() => { notified++; });
const loaded = await categories.loadCategoryCatalog();
unsubscribe();
const totalPairs = Object.values(categories.CANONICAL_CATEGORIES_DATA)
    .reduce((sum, pairs) => sum + pairs.length, 0);
check('carga del catálogo: ok, notifica y trae los 3.031 pares',
    loaded === true && categories.isCategoryCatalogLoaded() &&
    notified === 1 && totalPairs === 3031);
check('tras cargar: propia intacta y al final del orden de IDs',
    categories.CATEGORIES_DATA['custom:familia'].length === 2 &&
    categories.CATEGORY_IDS[categories.CATEGORY_IDS.length - 1] === 'custom:familia' &&
    categories.CATEGORY_IDS[0] === 'objetos-cotidianos' &&
    categories.CATEGORIES_DATA.animales.length ===
        categories.categoryPairCount('animales'));
check('segunda carga es idempotente (misma promesa resuelta, sin renotificar)',
    await categories.loadCategoryCatalog() === true && notified === 1);

const historyAfter = persistence.sanitizeHistory({
    categoryExhaustion: {
        animales: {
            usedWords: ['Perro', 'PalabraObsoleta'],
            totalWords: 999, lastReset: 10, cycleCount: 1,
        },
    },
});
check('exhaustión canónica tras cargar filtra obsoletas como siempre',
    historyAfter.categoryExhaustion.animales.usedWords.join() === 'Perro' &&
    historyAfter.categoryExhaustion.animales.totalWords === animalesManifest.civs);

// Registrar/desregistrar propias con el catálogo cargado no toca canónicas.
categories.registerUserCategories([]);
check('desregistrar propias tras cargar deja el catálogo canónico entero',
    !categories.CATEGORY_ID_SET.has('custom:familia') &&
    categories.CATEGORY_IDS.length === manifest.CANONICAL_CATEGORY_MANIFEST.length &&
    categories.CATEGORIES_DATA.animales.length > 0);

if (failures > 0) {
    console.error(`\nCatálogo diferido: ${failures} invariante(s) roto(s).`);
    process.exit(1);
}
console.log('Catálogo diferido OK.');
