#!/usr/bin/env node
/**
 * Invariantes de Fase 3 (reparto memorable): presets de experiencia
 * válidos/reversibles, categorías propias (validación, importar/
 * exportar sin duplicar, selección y exhaustión), resumen de la
 * noche anti-spoiler, onboarding que no se repite y progresión sin
 * criterios de victoria.
 *
 * Importa la lógica real transpilada (scripts/ts-loader.mjs).
 * Sale con código 1 si algún invariante falla.
 */
import { importTs } from './ts-loader.mjs';

const presets = await importTs('utils/experiencePresets.ts');
const presetAdvice = await importTs('utils/presetAdvice.ts');
const userCats = await importTs('utils/userCategories.ts');
const categories = await importTs('categories.ts');
// Catálogo diferido: estos tests ejercen pares canónicos.
await categories.loadCategoryCatalog();
const categoryId = await importTs('utils/categoryId.ts');
const night = await importTs('utils/nightSummary.ts');
const onboarding = await importTs('utils/onboarding.ts');
const persistence = await importTs('utils/persistence.ts');
const transaction = await importTs('utils/roundTransaction.ts');
const gameLogic = await importTs('utils/gameLogic.ts');
const wordSelection = await importTs('utils/lexicon/wordSelection.ts');
const medals = await importTs('utils/progression/medals.ts');
const trophies = await importTs('utils/progression/trophies.ts');
const collectibles = await importTs('utils/progression/collectibles.ts');
const xpCurves = await importTs('utils/progression/xpCurves.ts');
const engine = await importTs('utils/progression/engine.ts');
const progStorage = await importTs('utils/progression/storage.ts');

let failures = 0;
const check = (name, cond, detail = '') => {
    console.log(`  ${cond ? 'OK  ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!cond) failures++;
};
const clone = (v) => JSON.parse(JSON.stringify(v));

const defaultSettings = () => ({
    hintMode: false, trollMode: false, partyMode: true, architectMode: false,
    oracleMode: false, vanguardiaMode: false, nexusMode: false,
    passPhoneMode: false, shuffleEnabled: true, impostorEffects: true,
    revealMethod: 'hold', swipeSensitivity: 'medium', holdRevealSpeed: 'medium',
    hapticFeedback: true, soundEnabled: true, discreetRevealMode: false,
    selectedCategories: ['animales'], renunciaMode: false,
    protocolMagistrado: false, magistradoMinPlayers: 6,
    memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
    categoryRepetitionAvoidance: 'medium', rareCategoryBoost: false,
    rotationMode: false, favoriteCategories: [], explorerMode: false,
    allowReReveal: false, performanceMode: false, useSifonMode: false,
    usePrismaMode: false, usePrismaLiteMode: false, useTabbedLayout: false,
    disableUnlockPopups: false,
});

console.log('\n== PRESETS DE EXPERIENCIA ==');
{
    let allValid = true;
    for (const preset of presets.EXPERIENCE_PRESETS) {
        for (let playerCount = 3; playerCount <= 12; playerCount++) {
            const snapshot = presets.buildPresetSnapshot(preset.id, {
                playerCount, magistradoMinPlayers: 6, userCategoryIds: ['custom:familia'],
            });
            const violations = presets.presetConfigViolations(snapshot, playerCount);
            if (violations.length > 0) {
                allValid = false;
                console.log(`    ${preset.id} con ${playerCount}: ${violations.join(', ')}`);
            }
            if (!snapshot.discreetRevealMode || snapshot.partyMode) allValid = false;
        }
    }
    check('todo preset es válido para mesas de 3 a 12 (elegibilidad, discreto, sin fiesta por defecto)', allValid);

    const paranoia5 = presets.buildPresetSnapshot('paranoia', { playerCount: 5, magistradoMinPlayers: 6 });
    const paranoia6 = presets.buildPresetSnapshot('paranoia', { playerCount: 6, magistradoMinPlayers: 6 });
    check('Paranoia respeta magistradoMinPlayers y el dilema según impostores',
        paranoia5.protocolMagistrado === false && paranoia5.usePrismaMode === true &&
        paranoia5.renunciaMode === false &&
        paranoia6.protocolMagistrado === true && paranoia6.renunciaMode === true &&
        paranoia6.useSifonMode === true && paranoia6.usePrismaMode === false);

    const fiesta = presets.buildPresetSnapshot('fiesta', {
        playerCount: 8, magistradoMinPlayers: 6, userCategoryIds: ['custom:familia'],
    });
    check('Fiesta incluye categorías propias sin activar bebida/castigos',
        fiesta.selectedCategories.includes('custom:familia') && fiesta.partyMode === false);

    const original = defaultSettings();
    const applied = presets.applyExperiencePreset(original, 3, 'clasico', {
        playerCount: 6, magistradoMinPlayers: 6,
    });
    check('aplicar preset deja configuración válida y se detecta activo',
        presets.detectActivePreset(applied.settings, applied.impostorCount) === 'clasico' &&
        applied.settings.discreetRevealMode === true &&
        applied.changes.length > 0);
    // Ida y vuelta por el saneado real (aplicar/recargar en la app
    // sanea): el preset sigue activo, no «Personalizado» espurio.
    const roundTripped = persistence.sanitizeSettings(
        JSON.parse(JSON.stringify(applied.settings)), defaultSettings());
    check('preset sigue activo tras sanear/recargar',
        presets.detectActivePreset(roundTripped, applied.impostorCount) === 'clasico');
    // Tiempo extra de Memoria ×2: el preset no lo resetea.
    const withExtra = defaultSettings();
    withExtra.memoryModeConfig = { ...withExtra.memoryModeConfig, timeMultiplier: 2 };
    const paranoiaExtra = presets.applyExperiencePreset(withExtra, 1, 'paranoia', {
        playerCount: 8, magistradoMinPlayers: 6, memoryTimeMultiplier: 2,
    });
    check('preset conserva el tiempo extra de Memoria y se detecta activo',
        paranoiaExtra.settings.memoryModeConfig.timeMultiplier === 2 &&
        paranoiaExtra.settings.memoryModeConfig.enabled === true &&
        presets.detectActivePreset(
            persistence.sanitizeSettings(
                JSON.parse(JSON.stringify(paranoiaExtra.settings)), defaultSettings()),
            paranoiaExtra.impostorCount, 8) === 'paranoia');
    // Revisión 2026-12-19: el preset gobierna sesgo de iniciador y
    // compensación Vanguardia; tocarlos personaliza y deshacer los
    // restaura (antes Clásico conservaba Muy alta = 44 % en 6/1).
    const biased = {
        ...defaultSettings(),
        starterImpostorBias: 'very_high',
        vanguardiaCompensation: 'excluded_category',
    };
    const biasedApplied = presets.applyExperiencePreset(biased, 1, 'clasico', {
        playerCount: 6, magistradoMinPlayers: 6,
    });
    const biasedTouched = {
        ...biasedApplied.settings, starterImpostorBias: 'very_low',
    };
    const biasedUndone = presets.undoExperiencePreset(
        biasedApplied.settings, biasedApplied.impostorCount);
    check('preset devuelve quién empieza a Normal/segunda pista y deshacer restaura',
        biasedApplied.settings.starterImpostorBias === 'normal' &&
        biasedApplied.settings.vanguardiaCompensation === 'second_hint' &&
        presets.detectActivePreset(biasedTouched, biasedApplied.impostorCount) === 'personalizado' &&
        biasedUndone.settings.starterImpostorBias === 'very_high' &&
        biasedUndone.settings.vanguardiaCompensation === 'excluded_category' &&
        presets.detectActivePreset(
            persistence.sanitizeSettings(
                JSON.parse(JSON.stringify(biasedApplied.settings)),
                { ...defaultSettings(), starterImpostorBias: 'normal', vanguardiaCompensation: 'second_hint' }),
            biasedApplied.impostorCount) === 'clasico');
    const touched = { ...applied.settings, hintMode: !applied.settings.hintMode };
    check('tocar algo tras el preset pasa a Personalizado',
        presets.detectActivePreset(touched, applied.impostorCount) === 'personalizado');
    const undone = presets.undoExperiencePreset(applied.settings, applied.impostorCount);
    check('deshacer restaura la configuración anterior exacta',
        undone !== null &&
        undone.impostorCount === 3 &&
        undone.settings.partyMode === original.partyMode &&
        undone.settings.discreetRevealMode === original.discreetRevealMode &&
        JSON.stringify(undone.settings.selectedCategories) === JSON.stringify(original.selectedCategories) &&
        undone.settings.experiencePresetId === null);

    // Noche 2026-12-20: deshacer no pisa lo que el preset no
    // gobernó (favoritas, Fiesta, mínimo Magistrado, tiempo extra).
    const touchedAfter = {
        ...applied.settings,
        favoriteCategories: ['animales'],
        partyAlcoholFree: !applied.settings.partyAlcoholFree,
        magistradoMinPlayers: 9,
        memoryModeConfig: { ...applied.settings.memoryModeConfig, timeMultiplier: 2 },
    };
    const undoneTouched = presets.undoExperiencePreset(touchedAfter, applied.impostorCount);
    check('deshacer respeta favoritas/Fiesta/mínimo/tiempo tocados tras aplicar',
        undoneTouched !== null &&
        JSON.stringify(undoneTouched.settings.favoriteCategories) === JSON.stringify(['animales']) &&
        undoneTouched.settings.partyAlcoholFree === touchedAfter.partyAlcoholFree &&
        undoneTouched.settings.magistradoMinPlayers === 9 &&
        undoneTouched.settings.memoryModeConfig.timeMultiplier === 2);
    // «Qué cambiaría» incluye la subconfiguración de Memoria:
    // sin coincidir, nunca puede prometer 0 cambios.
    const memoryExtreme = defaultSettings();
    memoryExtreme.memoryModeConfig = {
        enabled: false, difficulty: 'extreme', displayTime: 30,
        wordCount: 12, highlightIntensity: 1, timeMultiplier: 1,
    };
    const memoryChanges = presets.presetChanges(memoryExtreme, 1, 'clasico', {
        playerCount: 6, magistradoMinPlayers: 6,
    });
    check('qué cambiaría describe el reseteo de Memoria (nunca 0 sin coincidir)',
        memoryChanges.some(c => c.includes('Memoria: dificultad')) &&
        presets.EXPERIENCE_PRESETS.every(preset =>
            presets.presetMatchesCurrent(memoryExtreme, 1, preset.id, {
                playerCount: 6, magistradoMinPlayers: 6,
            }) || presets.presetChanges(memoryExtreme, 1, preset.id, {
                playerCount: 6, magistradoMinPlayers: 6,
            }).length > 0),
        memoryChanges.join(' | '));

    const second = presets.applyExperiencePreset(applied.settings, applied.impostorCount, 'paranoia', {
        playerCount: 6, magistradoMinPlayers: 6,
    });
    const undoneSecond = presets.undoExperiencePreset(second.settings, second.impostorCount);
    check('encadenar presets conserva el respaldo original al deshacer',
        undoneSecond !== null && undoneSecond.impostorCount === 3 &&
        undoneSecond.settings.partyMode === original.partyMode);
    // Añadir/quitar un jugador sin tocar ajustes no marca
    // «Personalizado» ni destruye el respaldo al encadenar.
    check('cambiar la mesa no marca Personalizado ni pierde el respaldo',
        presets.detectActivePreset(applied.settings, applied.impostorCount, 9) === 'clasico' &&
        presets.detectActivePreset(applied.settings, applied.impostorCount, 3) === 'clasico');
    const chainedAfterResize = presets.applyExperiencePreset(
        applied.settings, applied.impostorCount, 'fiesta', {
            playerCount: 9, magistradoMinPlayers: 6,
        });
    const undoneResize = presets.undoExperiencePreset(
        chainedAfterResize.settings, chainedAfterResize.impostorCount, 9);
    check('encadenar tras cambiar la mesa deshace a lo tuyo, no al preset anterior',
        undoneResize !== null && undoneResize.impostorCount === 3);
}

console.log('\n== PRESETS: RECOMENDACIÓN SEGÚN MESA E HISTORIAL ==');
{
    const table = (over) => ({
        playerCount: 6, roundsPlayed: 0, nightRounds: 0, newPlayerCount: 0,
        minSessions: 0, partyModeOn: false, partySessionRounds: 0, ...over,
    });
    const rec = (over) => presetAdvice.recommendPreset(table(over)).presetId;
    check('recomendación: mesa incompleta no recomienda',
        rec({ playerCount: 2 }) === null);
    check('recomendación: mesa nueva o mayoría sin estrenar → Primera vez',
        rec({}) === 'primera-vez' &&
        rec({ roundsPlayed: 40, newPlayerCount: 3, minSessions: 0 }) === 'primera-vez');
    check('recomendación: un jugador nuevo en mesa rodada → Clásico',
        rec({ roundsPlayed: 40, newPlayerCount: 1, minSessions: 0 }) === 'clasico');
    check('recomendación: Fiesta encendida o rondas Fiesta → Fiesta',
        rec({ roundsPlayed: 10, minSessions: 3, partyModeOn: true }) === 'fiesta' &&
        rec({ roundsPlayed: 10, minSessions: 3, partySessionRounds: 2 }) === 'fiesta');
    check('recomendación: mesa veterana de 5+ → Paranoia; pequeña → Clásico',
        rec({ roundsPlayed: 20, minSessions: 8 }) === 'paranoia' &&
        rec({ playerCount: 4, roundsPlayed: 20, minSessions: 8 }) === 'clasico');
    check('recomendación: noche larga sin veteranos → Fiesta; resto → Clásico',
        rec({ roundsPlayed: 9, nightRounds: 5, minSessions: 2 }) === 'fiesta' &&
        rec({ roundsPlayed: 6, nightRounds: 2, minSessions: 2 }) === 'clasico');
    check('recomendación determinista con porqué en una línea',
        JSON.stringify(presetAdvice.recommendPreset(table({ roundsPlayed: 12, minSessions: 4 }))) ===
        JSON.stringify(presetAdvice.recommendPreset(table({ roundsPlayed: 12, minSessions: 4 }))) &&
        presetAdvice.recommendPreset(table({ roundsPlayed: 12, minSessions: 4 })).reason.includes('12 rondas'));

    // Disponibilidad/adaptación honesta según tamaño.
    const ctxFor = (playerCount) => ({ playerCount, magistradoMinPlayers: 6 });
    check('disponibilidad: con 2 jugadores ningún preset está disponible',
        presets.EXPERIENCE_PRESETS.every(p =>
            !presetAdvice.presetAvailability(p.id, ctxFor(2)).available));
    check('adaptación: Clásico/Fiesta/Paranoia explican lo que no entra en mesa pequeña',
        presetAdvice.presetAvailability('clasico', ctxFor(5)).notes.some(n => n.includes('desde 8')) &&
        presetAdvice.presetAvailability('fiesta', ctxFor(5)).notes.some(n => n.includes('Magistrado no entra')) &&
        presetAdvice.presetAvailability('paranoia', ctxFor(4)).notes.some(n => n.includes('Prisma')));
    check('adaptación: mesa grande sin notas de recorte',
        presetAdvice.presetAvailability('paranoia', ctxFor(8)).notes.length === 0 &&
        presetAdvice.presetAvailability('clasico', ctxFor(8)).notes.length === 0);

    // Lo prometido antes de aplicar es exactamente lo aplicado, y
    // mirar la recomendación/diff no cambia la configuración.
    let promisedEqualsApplied = true;
    for (const preset of presets.EXPERIENCE_PRESETS) {
        for (const playerCount of [3, 5, 8, 12]) {
            const settings = defaultSettings();
            const before = JSON.stringify(settings);
            const promised = presets.presetChanges(settings, 2, preset.id, ctxFor(playerCount));
            if (JSON.stringify(settings) !== before) promisedEqualsApplied = false;
            const applied = presets.applyExperiencePreset(settings, 2, preset.id, ctxFor(playerCount));
            if (JSON.stringify(promised) !== JSON.stringify(applied.changes)) {
                promisedEqualsApplied = false;
                console.log(`    ${preset.id} con ${playerCount}: prometido ${promised} ≠ aplicado ${applied.changes}`);
            }
            if (!presets.presetMatchesCurrent(applied.settings, applied.impostorCount, preset.id, ctxFor(playerCount))) {
                promisedEqualsApplied = false;
            }
            if (presets.presetChanges(applied.settings, applied.impostorCount, preset.id, ctxFor(playerCount)).length !== 0) {
                promisedEqualsApplied = false;
            }
        }
    }
    check('diff previo = cambios al aplicar; entrar a mirar no cambia nada; aplicado coincide',
        promisedEqualsApplied);
}

console.log('\n== CATEGORÍAS PROPIAS ==');
const canonicalNames = Object.values(categories.CANONICAL_CATEGORY_NAMES);
const canonicalPairKeys = new Set(
    Object.values(categories.CANONICAL_CATEGORIES_DATA).flatMap(pairs =>
        pairs.map(pair => categoryId.wordPairKey(pair.civ, pair.imp)))
);
const ctx = (existing = [], editingId) => ({
    canonicalNames, canonicalPairKeys, existing, editingId,
});
{
    const bad = userCats.validateUserCategory({
        name: 'Ánimales',
        pairs: [
            { civ: 'Perro', imp: 'perro', hints: ['Mascota'] },
            { civ: 'Gato', imp: 'Tigre', hints: ['tres palabras aquí'] },
            { civ: 'Casa', imp: 'Piso', hints: ['Casa'] },
            { civ: 'Mesa', imp: 'Silla', hints: ['Mueble'] },
            { civ: 'Mesa', imp: 'Silla', hints: ['Mueble'] },
        ],
    }, ctx());
    check('validación: nombre canónico, civ=imp, pista larga, pista=palabra y par duplicado son errores',
        bad.value === null && bad.errors.length >= 5, bad.errors.join(' | '));

    const firstCanonicalPair = Object.values(categories.CANONICAL_CATEGORIES_DATA)[0][0];
    const warned = userCats.validateUserCategory({
        name: 'Cosas de la abuela',
        pairs: [
            { civ: firstCanonicalPair.civ, imp: firstCanonicalPair.imp, hints: ['Hogar'] },
            { civ: 'Sofá', imp: 'Butaca', hints: ['Don Pepito'] },
            { civ: 'Sofá', imp: 'Puf', hints: ['Descanso'] },
        ],
    }, ctx());
    check('avisos sin bloquear: duplicado con catálogo, pista de dos palabras, civil repetida',
        warned.value !== null && warned.warnings.length >= 3, warned.warnings.join(' | '));

    const editorial = userCats.validateUserCategory({
        name: 'Cocina de casa',
        pairs: [
            { civ: 'Paella', imp: 'Fideuá', hints: ['Arroz/Fideo'] },
            { civ: 'Fideuá', imp: 'Paella', hints: ['Domingo'] },
        ],
    }, ctx());
    check('avisos editoriales: pista con barra y par invertido en la misma categoría',
        editorial.value !== null &&
        editorial.warnings.some(w => w.includes('barra')) &&
        editorial.warnings.some(w => w.includes('invertido')),
        editorial.warnings.join(' | '));

    // Noche 2026-12-20: la pista llega tal cual al impostor; si
    // contiene la palabra como token la regala aunque no sea la
    // pista entera. Plural y nombre de categoría: aviso.
    const leaked = userCats.validateUserCategory({
        name: 'Animales de casa',
        pairs: [
            { civ: 'Perro', imp: 'Gato', hints: ['perro grande'] },
            { civ: 'Perro', imp: 'Lobo', hints: ['perro-grande'] },
            { civ: 'Gato', imp: 'Tigre', hints: ['gato negro'] },
            { civ: 'Casa', imp: 'Piso', hints: ['animal'] },
        ],
    }, ctx());
    check('pista que contiene la palabra como token es error, no aviso',
        leaked.value === null &&
        leaked.errors.filter(e => e.includes('contiene una de las palabras')).length === 3,
        leaked.errors.join(' | '));
    const hintWarned = userCats.validateUserCategory({
        name: 'Mascotas',
        pairs: [
            { civ: 'Perro', imp: 'Gato', hints: ['perros'] },
            { civ: 'Casa', imp: 'Piso', hints: ['Mascotas'] },
        ],
    }, ctx());
    check('pista en plural o nombre de categoría avisa sin bloquear',
        hintWarned.value !== null &&
        hintWarned.warnings.some(w => w.includes('plural')) &&
        hintWarned.warnings.some(w => w.includes('nombre de la categoría')),
        hintWarned.warnings.join(' | '));

    const idA = userCats.createUserCategoryId('Cosas de la abuela', new Set());
    const idB = userCats.createUserCategoryId('Cosas de la abuela', new Set([idA]), () => 'xyz1');
    check('ID estable custom:<slug> y sufijo ante colisión',
        idA === 'custom:cosas-de-la-abuela' && idB === 'custom:cosas-de-la-abuela-xyz1');

    const sanitized = userCats.sanitizeUserCategories([
        { id: 'custom:familia', name: 'Familia', pairs: [{ civ: 'Tía', imp: 'Prima', hints: ['Parentesco'] }] },
        { id: 'custom:familia', name: 'FAMILIA', pairs: [{ civ: 'A', imp: 'B', hints: ['C'] }] },
        { name: 'Animales', pairs: [{ civ: 'A', imp: 'B', hints: ['C'] }] },
        { name: 'Rota', pairs: [{ civ: 'A', imp: 'A', hints: ['C'] }, { civ: '', imp: 'B', hints: [] }] },
        'basura',
    ], canonicalNames);
    check('saneado: descarta duplicadas, canónicas y pares inválidos sin tocar el resto',
        sanitized.length === 1 && sanitized[0].id === 'custom:familia');

    // Round-trip exportar → importar → fusionar sin duplicar
    const mine = [{
        id: 'custom:familia', name: 'Familia', createdAt: 1, updatedAt: 1,
        pairs: [
            { civ: 'Tía Carmen', imp: 'Prima Lucía', hints: ['Parentesco'] },
            { civ: 'Pueblo', imp: 'Ciudad', hints: ['Verano'] },
        ],
    }];
    const exported = userCats.exportUserCategories(mine);
    const parsed = userCats.parseUserCategoriesImport(exported, ctx(mine));
    const mergedOnce = userCats.mergeUserCategories(mine, parsed.inputs);
    const parsedAgain = userCats.parseUserCategoriesImport(exported, ctx(mergedOnce.categories));
    const mergedTwice = userCats.mergeUserCategories(mergedOnce.categories, parsedAgain.inputs);
    check('exportar/importar round-trip fusiona sin duplicar pares ni categorías',
        parsed.errors.length === 0 &&
        mergedOnce.categories.length === 1 &&
        mergedOnce.categories[0].pairs.length === 2 &&
        mergedOnce.report.mergedInto[0].addedPairs === 0 &&
        mergedTwice.categories[0].pairs.length === 2);

    const mixed = userCats.parseUserCategoriesImport(JSON.stringify({
        categories: [
            { name: 'Buena', pairs: [{ civ: 'Uno', imp: 'Dos', hint: 'Número' }] },
            { name: 'Animales', pairs: [{ civ: 'Uno', imp: 'Dos', hint: 'Número' }] },
            { name: 'Mala', pairs: [{ civ: 'Igual', imp: 'igual', hint: 'X' }] },
            42,
        ],
    }), ctx([]));
    check('importación reporta errores por entrada y acepta las buenas',
        mixed.inputs.length === 1 && mixed.inputs[0].name === 'Buena' &&
        mixed.errors.length >= 3, JSON.stringify(mixed.errors));

    const duplicateBad = userCats.parseUserCategoriesImport(JSON.stringify({
        categories: [
            { name: 'Duplicada', pairs: [{ civ: 'Casa', imp: 'Piso', hint: 'Techo' }] },
            { name: 'Duplicada', pairs: [
                { civ: 'Perro', imp: 'Gato', hint: 'Perro' },
                { civ: 'Igual', imp: 'igual', hint: 'X' },
            ] },
            { name: 'Duplicada', pairs: [{ civ: 'Mesa', imp: 'Silla', hint: 'Madera' }] },
        ],
    }), ctx([]));
    check('segunda entrada duplicada se valida antes de fusionar',
        duplicateBad.inputs.length === 1 &&
        duplicateBad.inputs[0].pairs.length === 2 &&
        duplicateBad.inputs[0].pairs.every(pair => pair.civ !== 'Perro' && pair.civ !== 'Igual') &&
        duplicateBad.errors.length >= 2,
        JSON.stringify(duplicateBad.errors));

    const mergedNew = userCats.mergeUserCategories(mine, [
        { name: 'Familia', pairs: [{ civ: 'Pueblo', imp: 'Ciudad', hints: ['Verano'] }, { civ: 'Huerto', imp: 'Jardín', hints: ['Tomates'] }] },
        { name: 'El curro', pairs: [{ civ: 'Jefe', imp: 'Compañero', hints: ['Oficina'] }] },
    ]);
    const inverted = userCats.parseUserCategoriesImport(JSON.stringify({
        categories: [{ name: 'Familia', pairs: [
            { civ: 'Ciudad', imp: 'Pueblo', hint: 'Verano' },
            { civ: 'Playa', imp: 'Montaña', hint: 'Vacaciones' },
        ] }],
    }), ctx(mine));
    const mergedInverted = userCats.mergeUserCategories(mine, inverted.inputs);
    check('fusión: invertido contra el destino avisa y se omite',
        inverted.warnings.some(w => w.includes('invertido')) &&
        mergedInverted.categories[0].pairs.length === 3 &&
        mergedInverted.report.mergedInto[0].skippedPairs === 1 &&
        mergedInverted.report.mergedInto[0].addedPairs === 1,
        JSON.stringify(inverted.warnings));
    check('fusión: mismo nombre añade solo pares nuevos; nombre nuevo crea categoría',
        mergedNew.categories.length === 2 &&
        mergedNew.categories[0].pairs.length === 3 &&
        mergedNew.report.created.includes('El curro') &&
        mergedNew.categories[1].id === 'custom:el-curro');

    // Nombres sin letras latinas no colisionan en la clave vacía:
    // «🎉» y «🎲» son categorías distintas, igual «中文»/«日本語», y
    // un par civ «🎉» / imp «🎲» no es «la misma palabra».
    const emoji = userCats.parseUserCategoriesImport(JSON.stringify({
        categories: [
            { name: '🎉', pairs: [{ civ: '🎉', imp: '🎲', hint: 'Fiesta' }] },
            { name: '🎲', pairs: [{ civ: 'Uno', imp: 'Dos', hint: 'Número' }] },
            { name: '中文', pairs: [{ civ: '猫', imp: '狗', hint: '动物' }] },
            { name: '日本語', pairs: [{ civ: '猫', imp: '犬', hint: '動物' }] },
        ],
    }), ctx([]));
    const emojiMerged = userCats.mergeUserCategories([], emoji.inputs);
    check('categorías emoji/no latinas no se fusionan ni se rechazan entre sí',
        emoji.errors.length === 0 && emoji.inputs.length === 4 &&
        emojiMerged.categories.length === 4,
        JSON.stringify(emoji.errors));
    const emojiAgain = userCats.validateUserCategory(
        { name: '🎉', pairs: [{ civ: 'Uno', imp: 'Dos', hints: ['Número'] }] },
        ctx(emojiMerged.categories));
    check('repetir el mismo nombre emoji sí es duplicado',
        emojiAgain.value === null);

    // Import adversario dentro del tope de bytes: 50.000 pistas en
    // un par y nombre de 100.000 caracteres no congelan ni se
    // incrustan enteros en los avisos.
    const startedAt = Date.now();
    const hostile = userCats.parseUserCategoriesImport(JSON.stringify({
        categories: [{
            name: 'x'.repeat(100_000),
            pairs: [{ civ: 'Uno', imp: 'Dos', hints: Array(50_000).fill('a') }],
        }],
    }), ctx([]));
    const hostileMs = Date.now() - startedAt;
    check('import con pistas masivas y nombre gigante: acotado en trabajo y avisos',
        hostile.inputs.length === 1 &&
        hostile.inputs[0].name.length <= userCats.MAX_USER_CATEGORY_NAME &&
        hostile.inputs[0].pairs[0].hints.length <= 3 &&
        hostile.warnings.every(w => w.length < 500) &&
        hostile.errors.every(e => e.name.length <= userCats.MAX_USER_CATEGORY_NAME) &&
        hostileMs < 1000,
        `${hostileMs} ms`);
}

console.log('\n== CATEGORÍA PROPIA EN EL REPARTO ==');
{
    const mine = [{
        id: 'custom:familia', name: 'Familia', createdAt: 1, updatedAt: 1,
        pairs: [
            { civ: 'Tía Carmen', imp: 'Prima Lucía', hints: ['Parentesco'] },
            { civ: 'Pueblo', imp: 'Ciudad', hints: ['Verano'] },
            { civ: 'Huerto', imp: 'Jardín', hints: ['Tomates'] },
        ],
    }];
    categories.registerUserCategories(mine);
    check('registro en catálogo: datos, nombre e ID resoluble',
        categories.CATEGORIES_DATA['custom:familia'].length === 3 &&
        categories.categoryDisplayName('custom:familia') === 'Familia' &&
        categoryId.resolveCategoryId('custom:familia', categories.CATEGORY_ID_SET) === 'custom:familia' &&
        categories.CANONICAL_CATEGORY_IDS.length === 52);

    const history = persistence.emptyHistory();
    const selection = wordSelection.selectLexiconWord(['custom:familia'], history, {});
    check('selección de palabra elige la categoría propia si es la única',
        selection.categoryName === 'custom:familia' &&
        mine[0].pairs.some(p => p.civ === selection.wordPair.civ));

    const players = ['Ana', 'Berto', 'Carmen', 'David']
        .map((name, i) => ({ id: `p${i}`, name, avatarIdx: i }));
    const result = gameLogic.generateGameData({
        players, impostorCount: 1, useHintMode: true, useTrollMode: false,
        useArchitectMode: false, useOracleMode: false, useVanguardiaMode: false,
        useNexusMode: false, useRenunciaMode: false, useMagistradoMode: false,
        useSifonMode: false, usePrismaMode: false, usePrismaLiteMode: false,
        selectedCats: ['custom:familia'], history,
        memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
        categorySettings: { repetitionAvoidance: 'medium', rareBoost: false, favorites: ['custom:familia'] },
    });
    check('generar ronda con categoría propia reparte su palabra',
        result.pendingRound.categoryId === 'custom:familia' &&
        result.players.every(p => p.category === 'custom:familia'));

    const confirmed = transaction.confirmRound(history, result.pendingRound, { gameData: result.players });
    check('confirmar quema la palabra en la exhaustión de la categoría propia',
        confirmed.history.categoryExhaustion['custom:familia'].usedWords
            .includes(result.pendingRound.wordPair.civ) &&
        confirmed.history.nightRounds.length === 1 &&
        confirmed.history.nightRounds[0].categoryName === 'Familia');

    const settings = persistence.sanitizeSettings({
        ...defaultSettings(),
        selectedCategories: ['custom:familia', 'inventada'],
        favoriteCategories: ['custom:familia'],
    }, defaultSettings());
    const sanitizedHistory = persistence.sanitizeHistory({
        ...clone(confirmed.history),
        temporaryBlacklist: { 'custom:familia': 3 },
        lastCategories: ['custom:familia'],
    });
    check('persistencia conserva selección/favoritos/bloqueo/exhaustión de la propia',
        settings.selectedCategories.join() === 'custom:familia' &&
        settings.favoriteCategories.join() === 'custom:familia' &&
        sanitizedHistory.temporaryBlacklist['custom:familia'] === 3 &&
        sanitizedHistory.categoryExhaustion['custom:familia'].usedWords.length === 1 &&
        sanitizedHistory.nightRounds.length === 1);

    categories.registerUserCategories([]);
    const afterDelete = persistence.sanitizeSettings(settings, defaultSettings());
    check('al borrarla, el saneado retira su ID sin romper el resto',
        afterDelete.selectedCategories.length === 0 &&
        !categories.CATEGORY_ID_SET.has('custom:familia') &&
        categories.CATEGORY_IDS.length === 52);
}

console.log('\n== RESUMEN DE LA NOCHE ==');
{
    const base = {
        categoryId: 'animales', categoryName: 'Animales', protocols: ['hints', 'nexus'],
        word: 'Perro', impostors: ['Ana'], playersCount: 6, isTroll: false,
    };
    let records = night.appendNightRecord([], { ...base, id: 'r1', timestamp: 1000, round: 1 });
    records = night.appendNightRecord(records, { ...base, id: 'r1', timestamp: 1000, round: 1 });
    records = night.appendNightRecord(records, { ...base, id: 'r2', timestamp: 2000, round: 2, categoryName: 'Familia', categoryId: 'custom:familia' });
    check('registro idempotente por ronda confirmada', records.length === 2);

    const nextNight = night.appendNightRecord(records, {
        ...base, id: 'r3', timestamp: 2000 + night.NIGHT_GAP_MS + 1, round: 3,
    });
    check('un hueco largo empieza una noche nueva', nextNight.length === 1 && nextNight[0].id === 'r3');

    const summary = night.summarizeNight(records);
    check('resumen sin spoilers por defecto: ni palabra ni impostores',
        summary.totalRounds === 2 &&
        summary.rounds.every(r => r.word === undefined && r.impostors === undefined) &&
        summary.categories.length === 2 &&
        summary.protocols.some(p => p.label === 'Nexus' && p.count === 2));
    const excluded = night.summarizeNight(records, { revealSpoilers: true, excludeRoundId: 'r2' });
    check('la ronda en curso sin confirmar se excluye siempre',
        excluded.totalRounds === 1 && excluded.rounds[0].id === 'r1');
    const excludedWithTotal = night.summarizeNight(records, {
        revealSpoilers: true, excludeRoundId: 'r2', totalRounds: 2,
    });
    check('ronda confirmada sin descifrar fuera del resumen y del total',
        excludedWithTotal.totalRounds === 1 && excludedWithTotal.shownRounds === 1 &&
        excludedWithTotal.rounds.every(r => r.id !== 'r2'));
    const revealed = night.summarizeNight(records, { revealSpoilers: true });
    check('con confirmación explícita sí enseña palabra e impostores',
        revealed.rounds[0].word === 'Perro' && revealed.rounds[0].impostors[0] === 'Ana');

    const shareSafe = night.nightSummaryShareText(summary);
    const shareSpoiler = night.nightSummaryShareText(revealed, { includeSpoilers: true });
    check('texto compartido sin spoilers por defecto y con aviso si los lleva',
        !shareSafe.includes('Perro') && !shareSafe.includes('Ana') &&
        shareSpoiler.includes('Perro') && shareSpoiler.startsWith('⚠️'));

    const now = Date.now();
    const legacy = night.deriveNightRecords({
        ...persistence.emptyHistory(),
        matchLogs: [
            { id: 'vieja', timestamp: now - 48 * 3600 * 1000, round: 1, category: 'Animales', categoryId: 'animales', word: 'Gato', impostors: ['Ana'], civilians: ['Berto'], isTroll: false, protocols: [] },
            { id: 'reciente', timestamp: now - 3600 * 1000, round: 2, category: 'Animales', categoryId: 'animales', word: 'Perro', impostors: ['Ana'], civilians: ['Berto'], isTroll: false, protocols: ['hints'] },
        ],
    }, now);
    check('datos antiguos: lo reciente se deriva y lo viejo queda fuera de la noche',
        legacy.records.length === 1 && legacy.records[0].id === 'reciente' && legacy.legacyRounds === 1);

    // Sesiones mezcladas (importación/saneado, o logs legacy a 10 h
    // dentro de la ventana de 12 h) no se resumen como una noche.
    const mixedStored = night.deriveNightRecords({
        ...persistence.emptyHistory(),
        nightRounds: [
            { ...base, id: 'ayer', timestamp: now - 30 * 3600 * 1000, round: 1 },
            { ...base, id: 'hoy1', timestamp: now - 3600 * 1000, round: 2 },
            { ...base, id: 'hoy2', timestamp: now - 1800 * 1000, round: 3 },
        ],
        nightRoundsTotal: 99,
    }, now);
    check('registros de dos sesiones: solo la última, total sin mezclar',
        mixedStored.records.map(r => r.id).join() === 'hoy1,hoy2' &&
        mixedStored.legacyRounds === 1 && mixedStored.totalRounds === 2);
    const mixedLegacy = night.deriveNightRecords({
        ...persistence.emptyHistory(),
        matchLogs: [
            { id: 'tarde', timestamp: now - 11 * 3600 * 1000, round: 1, category: 'Animales', categoryId: 'animales', word: 'Gato', impostors: ['Ana'], civilians: ['Berto'], isTroll: false, protocols: [] },
            { id: 'noche', timestamp: now - 3600 * 1000, round: 2, category: 'Animales', categoryId: 'animales', word: 'Perro', impostors: ['Ana'], civilians: ['Berto'], isTroll: false, protocols: [] },
        ],
    }, now);
    check('logs legacy con hueco de sesión no se mezclan en una noche',
        mixedLegacy.records.length === 1 && mixedLegacy.records[0].id === 'noche' &&
        mixedLegacy.legacyRounds === 1 && mixedLegacy.totalRounds === 1);
}

console.log('\n== ONBOARDING CONTEXTUAL ==');
{
    let state = onboarding.sanitizeOnboarding({ introSeen: false, seenProtocols: ['nexus', 'inventado', 'nexus'] });
    check('saneado: solo protocolos conocidos y sin duplicados',
        state.seenProtocols.join() === 'nexus' && state.introSeen === false);
    check('explica la primera vez y no repite tras «entendido»',
        onboarding.shouldExplainProtocol(state, 'oracle') === true &&
        onboarding.shouldExplainProtocol(state, 'nexus') === false);
    state = onboarding.markProtocolSeen(state, 'oracle');
    check('marcar visto persiste en el estado',
        onboarding.shouldExplainProtocol(state, 'oracle') === false);
    check('intro solo la primera vez y sin rondas jugadas',
        onboarding.shouldShowIntro(onboarding.emptyOnboarding(), 0) === true &&
        onboarding.shouldShowIntro(onboarding.emptyOnboarding(), 3) === false &&
        onboarding.shouldShowIntro(onboarding.markIntroSeen(onboarding.emptyOnboarding()), 0) === false);

    const oraclePlayer = { id: 'p1', name: 'Ana', isImp: false, isOracle: true, word: 'Perro', realWord: 'Perro' };
    const plainCivil = { id: 'p2', name: 'Berto', isImp: false, word: 'Perro', realWord: 'Perro' };
    const nexusImp = { id: 'p3', name: 'Carmen', isImp: true, word: 'PISTA: Mascota', realWord: 'Perro', nexusPartners: ['David'] };
    check('a cada jugador se le explica solo lo suyo',
        onboarding.protocolsForPlayer(oraclePlayer).join() === 'oracle' &&
        onboarding.protocolsForPlayer(plainCivil).length === 0 &&
        onboarding.protocolsForPlayer(nexusImp).includes('nexus') &&
        onboarding.protocolsForPlayer(nexusImp).includes('hints'));
    check('avisos de setup respetan dependencias (Oráculo exige Pistas)',
        !onboarding.activeProtocolIds({
            hintMode: false, trollMode: false, partyMode: false, architectMode: false,
            oracleMode: true, vanguardiaMode: true, nexusMode: false, renunciaMode: false,
            protocolMagistrado: false, useSifonMode: false, usePrismaMode: false,
            usePrismaLiteMode: false, memoryModeConfig: { enabled: false },
        }, { playerCount: 6, impostorCount: 1 }).includes('oracle'));
    const allOn = {
        hintMode: true, trollMode: false, partyMode: false, architectMode: false,
        oracleMode: false, vanguardiaMode: false, nexusMode: true, renunciaMode: true,
        protocolMagistrado: true, useSifonMode: true, usePrismaMode: true,
        usePrismaLiteMode: true, memoryModeConfig: { enabled: false },
    };
    const inert = onboarding.activeProtocolIds(allOn, { playerCount: 4, impostorCount: 1 });
    const eligible = onboarding.activeProtocolIds(allOn, { playerCount: 8, impostorCount: 2 });
    check('avisos de setup no queman protocolos inertes en esta mesa',
        inert.includes('prisma') && !inert.includes('nexus') && !inert.includes('renuncia') &&
        !inert.includes('magistrado') && !inert.includes('sifon') &&
        eligible.includes('nexus') && eligible.includes('renuncia') &&
        eligible.includes('magistrado') && eligible.includes('sifon') &&
        !eligible.includes('prisma'));
}

console.log('\n== PROGRESIÓN SIN VICTORIAS ==');
{
    const victoryWords = /invicto|ganador|victoria|campe[oó]n|leyenda|dominad|contra todos|contra mí|triunf/i;
    const names = [
        ...medals.MEDALS.map(m => m.name),
        ...trophies.TROPHIES.map(t => t.name),
        ...collectibles.COLLECTIBLES.map(c => c.name),
        ...[1, 20, 40, 60, 68, 80, 100].map(level => xpCurves.getRank(level, 'base').title),
    ];
    check('ningún nombre de medalla/trofeo/colectible/rango huele a victoria',
        names.every(name => !victoryWords.test(name)),
        names.filter(name => victoryWords.test(name)).join(', '));

    const counters = progStorage.createNewProgression('ana').counters;
    const vaultWinsOnly = {
        uid: 'ana',
        metrics: {
            totalSessions: 0, impostorRatio: 0, civilStreak: 0,
            totalImpostorWins: 999, quarantineRounds: 0,
        },
        categoryDNA: {},
        sequenceAnalytics: { lastImpostorPartners: [], roleSequence: [], averageWaitTime: 0 },
    };
    const prog = progStorage.createNewProgression('ana');
    check('999 «victorias» legadas no desbloquean nada por sí solas',
        medals.MEDALS.every(m => medals.evaluateMedal(m, counters, vaultWinsOnly).tier === 'locked') &&
        trophies.TROPHIES.every(t => !t.evaluate(counters, vaultWinsOnly, prog)) &&
        collectibles.COLLECTIBLES.every(c => !c.evaluate(counters, vaultWinsOnly)));

    // Conservador: lo ganado no se quita aunque los contadores bajen.
    const history = persistence.emptyHistory();
    const players = ['Ana', 'Berto', 'Carmen', 'David']
        .map((name, i) => ({ id: `p${i}`, name, avatarIdx: i }));
    const r = gameLogic.generateGameData({
        players, impostorCount: 1, useHintMode: true, useTrollMode: false,
        useArchitectMode: false, useOracleMode: false, useVanguardiaMode: false,
        useNexusMode: false, useRenunciaMode: false, useMagistradoMode: false,
        useSifonMode: false, usePrismaMode: false, usePrismaLiteMode: false,
        selectedCats: [], history,
        memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
        categorySettings: { repetitionAvoidance: 'medium', rareBoost: false, favorites: [] },
    });
    const confirmed = transaction.confirmRound(history, r.pendingRound, { gameData: r.players });
    const log = confirmed.history.matchLogs[0];
    const gameState = {
        phase: 'results', players, gameData: r.players, impostorCount: 1,
        currentPlayerIndex: 0, startingPlayer: r.designatedStarter,
        isTrollEvent: false, trollScenario: null, isArchitectRound: false,
        history: confirmed.history,
        settings: {
            hintMode: true, partyMode: false, memoryModeConfig: { enabled: false },
            oracleMode: false, architectMode: false, protocolMagistrado: false,
            renunciaMode: false, useSifonMode: false, usePrismaMode: false,
            usePrismaLiteMode: false, nexusMode: false, vanguardiaMode: false,
            explorerMode: false, rotationMode: false, selectedCategories: [],
        },
        debugState: { isEnabled: false },
        partyState: { intensity: 'aperitivo', isHydrationLocked: false },
        theme: 'luminous', pendingRound: { ...r.pendingRound, confirmed: true },
    };
    const veteran = progStorage.createNewProgression('ana');
    veteran.medals = { a01: 'gold' };
    veteran.trophies = ['t61'];
    veteran.collectibles = ['col_01'];
    const player = r.players[0];
    const vault = confirmed.history.playerStats[player.name.toLowerCase()];
    const result = engine.evaluateProgression(
        player.name, veteran, vault, log, player, gameState, r.players,
        { sessionId: 's1', dayKey: '2026-12-13', now: Date.now() }
    );
    check('migración conservadora: medallas/trofeos/colectibles ganados se quedan',
        result.updatedProgression.medals.a01 === 'gold' &&
        result.updatedProgression.trophies.includes('t61') &&
        result.updatedProgression.collectibles.includes('col_01'));
    check('contadores de categoría por ID (no por nombre visible)',
        Object.keys(result.updatedProgression.counters.categoryRoundCounts)
            .every(key => categories.CATEGORY_ID_SET.has(key)) &&
        result.updatedProgression.counters.distinctCategoriesPlayed
            .every(id => categories.CATEGORY_ID_SET.has(id)));
    // Memoria: el tiempo configurado no alimenta lento/rápido/total.
    {
        const memState = { ...gameState, settings: { ...gameState.settings,
            memoryModeConfig: { enabled: true } } };
        const memPlayer = { ...player, isImp: true, viewTime: 10000 };
        const c = engine.updateCounters(
            progStorage.createNewProgression('ana').counters,
            memPlayer, log, memState, r.players,
            { sessionId: 's1', dayKey: '2026-12-13', now: Date.now() });
        check('Memoria no alimenta contadores de tiempo por rol',
            c.impSlowRevealCount === 0 && c.impFastRevealCount === 0 &&
            c.totalViewTimeSeconds === 0 && c.slowRevealCount === 0);
    }
    // Rotación perfecta: solo la transición, conjuntos no tamaños.
    {
        const rotState = { ...gameState, settings: { ...gameState.settings,
            rotationMode: true, selectedCategories: ['cat-a', 'cat-b'] } };
        const base = progStorage.createNewProgression('ana').counters;
        base.lastSessionId = 's1';
        base.distinctCategoriesInSession = ['cat-a'];
        const logB = { ...log, categoryId: 'cat-b', category: 'B' };
        const done = engine.updateCounters(base, player, logB, rotState, r.players,
            { sessionId: 's1', dayKey: '2026-12-13', now: Date.now() });
        const again = engine.updateCounters(done, player, logB, rotState, r.players,
            { sessionId: 's1', dayKey: '2026-12-13', now: Date.now() });
        const swapped = { ...rotState, settings: { ...rotState.settings,
            selectedCategories: ['cat-a', 'cat-c'] } };
        const falsePositive = engine.updateCounters(done, player, logB, swapped, r.players,
            { sessionId: 's1', dayKey: '2026-12-13', now: Date.now() });
        check('rotación perfecta solo al completar el conjunto',
            done.rotationCompleteCount === 1 && again.rotationCompleteCount === 1 &&
            falsePositive.rotationCompleteCount === 1);
    }
    // XP de desbloqueos explicada en la actividad reciente.
    check('xpLog incluye la XP de desbloqueos',
        result.unlocks.filter(u => u.xpGained > 0).every(u =>
            result.updatedProgression.xpLog.some(e =>
                e.amount === u.xpGained && e.reason === `Desbloqueo: ${u.name}`)));
}

console.log(failures === 0 ? '\nFase 3 OK.' : `\nFase 3: ${failures} fallo(s).`);
process.exit(failures === 0 ? 0 : 1);
