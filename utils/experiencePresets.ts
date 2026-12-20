/**
 * Presets de experiencia de un toque (Fase 3): llegar al reparto en
 * segundos sin enterrar la configuración manual.
 *
 * Aplicar un preset configura protocolos, categorías e impostores de
 * forma reversible: se guarda la configuración anterior (deshacer) y
 * la exacta que dejó el preset, para detectar cuándo el usuario toca
 * algo y pasar a «Personalizado» sin perder jugadores ni ajustes.
 *
 * Reglas que todo preset respeta:
 * - Modo discreto siempre activado.
 * - Elegibilidades: Oráculo/Vanguardia exigen Pistas; Renuncia y
 *   Sifón exigen ≥2 impostores; Prisma exige exactamente 1;
 *   Magistrado exige alcanzar `magistradoMinPlayers`.
 * - Fiesta NO activa el modo fiesta (bebida/castigos) por defecto:
 *   es caos de protocolos y categorías, y quien quiera castigos los
 *   activa a mano en Protocolos.
 */
import { ExperienceConfigSnapshot, GameState, MemoryTimeMultiplier } from '../types';
import { sanitizeMemoryTimeMultiplier } from './memoryTime';

export type ExperiencePresetId = 'primera-vez' | 'clasico' | 'fiesta' | 'paranoia';

export interface ExperiencePreset {
    id: ExperiencePresetId;
    name: string;
    tagline: string;
    description: string;
}

export const EXPERIENCE_PRESETS: ExperiencePreset[] = [
    {
        id: 'primera-vez',
        name: 'Primera vez',
        tagline: 'Solo Pistas, a aprender',
        description: 'Un impostor con pista y categorías de andar por casa. Ideal para explicar el juego en un minuto.',
    },
    {
        id: 'clasico',
        name: 'Clásico',
        tagline: 'El impostor de siempre',
        description: 'Pistas y todas las categorías. Desde 8 jugadores, dos impostores que se conocen (Nexus).',
    },
    {
        id: 'fiesta',
        name: 'Fiesta',
        tagline: 'Caos suave, sin castigos',
        description: 'Troll, Oráculo y categorías de risas, con Nexus, Magistrado o revisar carta según la mesa. Sin bebida ni castigos por defecto: eso se activa a mano si la mesa quiere.',
    },
    {
        id: 'paranoia',
        name: 'Paranoia',
        tagline: 'Protocolos a tope, según la mesa',
        description: 'Arquitecto, Oráculo, Vanguardia, Memoria y el dilema que toque según impostores. Para mesas veteranas.',
    },
];

export const experiencePresetById = (id: string | null | undefined): ExperiencePreset | null =>
    EXPERIENCE_PRESETS.find(p => p.id === id) ?? null;

type Settings = GameState['settings'];

export const snapshotFromSettings = (
    settings: Settings,
    impostorCount: number,
    playerCount?: number
): ExperienceConfigSnapshot => ({
    impostorCount,
    playerCount,
    hintMode: settings.hintMode,
    trollMode: settings.trollMode,
    partyMode: settings.partyMode,
    architectMode: settings.architectMode,
    oracleMode: settings.oracleMode,
    vanguardiaMode: settings.vanguardiaMode,
    nexusMode: settings.nexusMode,
    passPhoneMode: settings.passPhoneMode,
    shuffleEnabled: settings.shuffleEnabled,
    shuffleAnimation: settings.shuffleAnimation,
    discreetRevealMode: settings.discreetRevealMode,
    selectedCategories: [...settings.selectedCategories],
    renunciaMode: settings.renunciaMode,
    protocolMagistrado: settings.protocolMagistrado,
    magistradoMinPlayers: settings.magistradoMinPlayers,
    memoryModeConfig: { ...settings.memoryModeConfig },
    categoryRepetitionAvoidance: settings.categoryRepetitionAvoidance,
    rareCategoryBoost: settings.rareCategoryBoost,
    rotationMode: !!settings.rotationMode,
    explorerMode: !!settings.explorerMode,
    allowReReveal: settings.allowReReveal,
    useSifonMode: settings.useSifonMode,
    usePrismaMode: settings.usePrismaMode,
    usePrismaLiteMode: settings.usePrismaLiteMode,
    favoriteCategories: [...(settings.favoriteCategories || [])],
    partyIntensity: settings.partyIntensity,
    partyMessageFrequency: settings.partyMessageFrequency,
    partyAlcoholFree: settings.partyAlcoholFree,
    partyVoiceEnabled: settings.partyVoiceEnabled,
    partySpeakerMode: settings.partySpeakerMode,
    starterImpostorBias: settings.starterImpostorBias,
    vanguardiaCompensation: settings.vanguardiaCompensation,
});

const applySnapshot = (settings: Settings, snapshot: ExperienceConfigSnapshot): Settings => ({
    ...settings,
    hintMode: snapshot.hintMode,
    trollMode: snapshot.trollMode,
    partyMode: snapshot.partyMode,
    architectMode: snapshot.architectMode,
    oracleMode: snapshot.oracleMode,
    vanguardiaMode: snapshot.vanguardiaMode,
    nexusMode: snapshot.nexusMode,
    passPhoneMode: snapshot.passPhoneMode,
    shuffleEnabled: snapshot.shuffleEnabled,
    ...(snapshot.shuffleAnimation !== undefined
        ? { shuffleAnimation: snapshot.shuffleAnimation } : {}),
    discreetRevealMode: snapshot.discreetRevealMode,
    selectedCategories: [...snapshot.selectedCategories],
    renunciaMode: snapshot.renunciaMode,
    protocolMagistrado: snapshot.protocolMagistrado,
    magistradoMinPlayers: snapshot.magistradoMinPlayers,
    memoryModeConfig: { ...snapshot.memoryModeConfig },
    categoryRepetitionAvoidance: snapshot.categoryRepetitionAvoidance,
    rareCategoryBoost: snapshot.rareCategoryBoost,
    rotationMode: snapshot.rotationMode,
    explorerMode: snapshot.explorerMode,
    allowReReveal: snapshot.allowReReveal,
    useSifonMode: snapshot.useSifonMode,
    usePrismaMode: snapshot.usePrismaMode,
    usePrismaLiteMode: snapshot.usePrismaLiteMode,
    ...(snapshot.favoriteCategories
        ? { favoriteCategories: [...snapshot.favoriteCategories] } : {}),
    ...(snapshot.partyIntensity !== undefined
        ? { partyIntensity: snapshot.partyIntensity } : {}),
    ...(snapshot.partyMessageFrequency !== undefined
        ? { partyMessageFrequency: snapshot.partyMessageFrequency } : {}),
    ...(snapshot.partyAlcoholFree !== undefined
        ? { partyAlcoholFree: snapshot.partyAlcoholFree } : {}),
    ...(snapshot.partyVoiceEnabled !== undefined
        ? { partyVoiceEnabled: snapshot.partyVoiceEnabled } : {}),
    ...(snapshot.partySpeakerMode !== undefined
        ? { partySpeakerMode: snapshot.partySpeakerMode } : {}),
    ...(snapshot.starterImpostorBias !== undefined
        ? { starterImpostorBias: snapshot.starterImpostorBias } : {}),
    ...(snapshot.vanguardiaCompensation !== undefined
        ? { vanguardiaCompensation: snapshot.vanguardiaCompensation } : {}),
});

const clampImpostors = (count: number, playerCount: number): number =>
    Math.max(1, Math.min(count, Math.max(1, playerCount - 2), 5));

export interface PresetContext {
    playerCount: number;
    /** Mínimo de jugadores del Magistrado que tenga el usuario. */
    magistradoMinPlayers: number;
    /** IDs de categorías propias (Fiesta las incluye). */
    userCategoryIds?: string[];
    /**
     * Tiempo extra de Memoria que tenga la mesa: es preferencia de
     * accesibilidad, no parte del preset; aplicarlo no la resetea
     * (mismo trato que `magistradoMinPlayers`).
     */
    memoryTimeMultiplier?: MemoryTimeMultiplier;
}

/**
 * Configuración exacta de un preset para una mesa. Pura y
 * determinista: la misma mesa da siempre la misma configuración.
 */
export const buildPresetSnapshot = (
    presetId: ExperiencePresetId,
    context: PresetContext
): ExperienceConfigSnapshot => {
    const players = Math.max(3, context.playerCount);
    const magistradoEligible = players >= context.magistradoMinPlayers;
    const base: ExperienceConfigSnapshot = {
        impostorCount: 1,
        playerCount: players,
        hintMode: true,
        trollMode: false,
        partyMode: false,
        architectMode: false,
        oracleMode: false,
        vanguardiaMode: false,
        nexusMode: false,
        passPhoneMode: true,
        shuffleEnabled: false,
        shuffleAnimation: 'none',
        discreetRevealMode: true,
        selectedCategories: [],
        renunciaMode: false,
        protocolMagistrado: false,
        magistradoMinPlayers: context.magistradoMinPlayers,
        memoryModeConfig: {
            enabled: false,
            difficulty: 'normal',
            displayTime: 10,
            wordCount: 5,
            highlightIntensity: 0.5,
            timeMultiplier: sanitizeMemoryTimeMultiplier(context.memoryTimeMultiplier),
        },
        categoryRepetitionAvoidance: 'medium',
        rareCategoryBoost: false,
        rotationMode: false,
        explorerMode: false,
        allowReReveal: false,
        useSifonMode: false,
        usePrismaMode: false,
        usePrismaLiteMode: false,
        // Quién empieza de fábrica en todo preset: sin esto, Clásico
        // conservaba un sesgo Muy alta (44 % en mesa 6/1) y Paranoia
        // podía quedarse con la compensación suave de Vanguardia.
        starterImpostorBias: 'normal',
        vanguardiaCompensation: 'second_hint',
    };

    switch (presetId) {
        case 'primera-vez':
            return {
                ...base,
                allowReReveal: true,
                selectedCategories: [
                    'objetos-cotidianos',
                    'comidas-y-bebidas',
                    'animales',
                    'colores-y-formas',
                    'aficiones-y-actividades',
                    'paises-y-ciudades',
                ],
            };
        case 'clasico': {
            const impostorCount = clampImpostors(players >= 8 ? 2 : 1, players);
            return { ...base, impostorCount, nexusMode: impostorCount > 1 };
        }
        case 'fiesta': {
            const impostorCount = clampImpostors(players >= 7 ? 2 : 1, players);
            return {
                ...base,
                impostorCount,
                trollMode: true,
                oracleMode: true,
                nexusMode: impostorCount > 1,
                protocolMagistrado: magistradoEligible,
                allowReReveal: true,
                selectedCategories: [
                    'personas-famosas',
                    'cultura-de-internet',
                    'peliculas-y-series',
                    'musica-y-bandas',
                    'comidas-y-bebidas',
                    'fiestas-populares',
                    'iconos-del-pop',
                    'videojuegos',
                    ...(context.userCategoryIds || []),
                ],
            };
        }
        case 'paranoia': {
            const impostorCount = clampImpostors(players >= 6 ? 2 : 1, players);
            return {
                ...base,
                impostorCount,
                trollMode: true,
                architectMode: true,
                oracleMode: true,
                vanguardiaMode: true,
                nexusMode: impostorCount > 1,
                renunciaMode: impostorCount >= 2,
                useSifonMode: impostorCount >= 2,
                usePrismaMode: impostorCount === 1,
                protocolMagistrado: magistradoEligible,
                memoryModeConfig: { ...base.memoryModeConfig, enabled: true },
                categoryRepetitionAvoidance: 'hard',
                rareCategoryBoost: true,
                explorerMode: true,
            };
        }
    }
};

/** Invariantes de elegibilidad/exclusión de una configuración. */
export const presetConfigViolations = (
    snapshot: ExperienceConfigSnapshot,
    playerCount: number
): string[] => {
    const violations: string[] = [];
    if (!snapshot.discreetRevealMode) violations.push('modo discreto desactivado');
    if (snapshot.partyMode) violations.push('modo fiesta (bebida/castigos) activado por defecto');
    if ((snapshot.oracleMode || snapshot.vanguardiaMode) && !snapshot.hintMode) {
        violations.push('Oráculo/Vanguardia sin Pistas');
    }
    if ((snapshot.renunciaMode || snapshot.useSifonMode) && snapshot.impostorCount < 2) {
        violations.push('Renuncia/Sifón con menos de 2 impostores');
    }
    if ((snapshot.usePrismaMode || snapshot.usePrismaLiteMode) && snapshot.impostorCount !== 1) {
        violations.push('Prisma sin exactamente 1 impostor');
    }
    if (snapshot.usePrismaMode && snapshot.usePrismaLiteMode) {
        violations.push('Prisma y Prisma Lite a la vez');
    }
    if (snapshot.protocolMagistrado && playerCount < snapshot.magistradoMinPlayers) {
        violations.push('Magistrado sin jugadores suficientes');
    }
    if (snapshot.impostorCount < 1 || snapshot.impostorCount > Math.max(1, playerCount - 2)) {
        violations.push('número de impostores fuera de rango');
    }
    return violations;
};

const FIELD_LABELS: Partial<Record<keyof ExperienceConfigSnapshot, string>> = {
    impostorCount: 'impostores',
    hintMode: 'Pistas',
    trollMode: 'Troll',
    partyMode: 'Fiesta (bebida/castigos)',
    architectMode: 'Arquitecto',
    oracleMode: 'Oráculo',
    vanguardiaMode: 'Vanguardia',
    nexusMode: 'Nexus',
    passPhoneMode: 'pasar el móvil',
    shuffleEnabled: 'animación de barajado',
    discreetRevealMode: 'modo discreto',
    renunciaMode: 'Renuncia',
    protocolMagistrado: 'Magistrado',
    rareCategoryBoost: 'impulso a categorías raras',
    rotationMode: 'rotación de categorías',
    explorerMode: 'modo explorador',
    allowReReveal: 'revisar la carta',
    useSifonMode: 'Sifón',
    usePrismaMode: 'Prisma',
    usePrismaLiteMode: 'Prisma Lite',
};

const describeChanges = (
    before: ExperienceConfigSnapshot,
    after: ExperienceConfigSnapshot
): string[] => {
    const changes: string[] = [];
    if (before.impostorCount !== after.impostorCount) {
        changes.push(`Impostores: ${before.impostorCount} → ${after.impostorCount}`);
    }
    for (const [field, label] of Object.entries(FIELD_LABELS)) {
        if (field === 'impostorCount') continue;
        const key = field as keyof ExperienceConfigSnapshot;
        if (before[key] !== after[key]) {
            changes.push(`${label}: ${after[key] ? 'sí' : 'no'}`);
        }
    }
    if (before.memoryModeConfig.enabled !== after.memoryModeConfig.enabled) {
        changes.push(`Memoria: ${after.memoryModeConfig.enabled ? 'activada' : 'desactivada'}`);
    }
    // La subconfiguración también se resetea al aplicar: sin esta
    // línea, Memoria apagada con subconfiguración distinta daba
    // «faltan 0 cambios» y activada extrema solo prometía apagarla.
    const memorySub = (c: ExperienceConfigSnapshot['memoryModeConfig']) =>
        [c.difficulty, c.displayTime, c.wordCount, c.highlightIntensity].join('|');
    if (memorySub(before.memoryModeConfig) !== memorySub(after.memoryModeConfig)) {
        changes.push('Memoria: dificultad, tiempo y palabras a los valores del preset');
    }
    const beforeCats = before.selectedCategories;
    const afterCats = after.selectedCategories;
    if (beforeCats.join('|') !== afterCats.join('|')) {
        changes.push(afterCats.length === 0
            ? 'Categorías: todas'
            : `Categorías: ${afterCats.length} seleccionadas`);
    }
    if (after.starterImpostorBias !== undefined &&
        before.starterImpostorBias !== after.starterImpostorBias) {
        changes.push(`Quién empieza (probabilidad del impostor): ${{
            very_low: 'Muy baja', low: 'Baja', normal: 'Normal',
            high: 'Alta', very_high: 'Muy alta',
        }[after.starterImpostorBias]}`);
    }
    if (after.vanguardiaCompensation !== undefined &&
        before.vanguardiaCompensation !== after.vanguardiaCompensation) {
        changes.push(`Compensación de Vanguardia: ${
            after.vanguardiaCompensation === 'second_hint'
                ? 'segunda pista' : 'categoría excluida'}`);
    }
    if (before.categoryRepetitionAvoidance !== after.categoryRepetitionAvoidance) {
        changes.push(`Anti-repetición de categorías: ${{ none: 'No', soft: 'Baja', medium: 'Media', hard: 'Alta' }[after.categoryRepetitionAvoidance] ?? after.categoryRepetitionAvoidance}`);
    }
    return changes;
};

const snapshotsEqual = (
    a: ExperienceConfigSnapshot,
    b: ExperienceConfigSnapshot
): boolean => {
    const keys = Object.keys(b) as Array<keyof ExperienceConfigSnapshot>;
    return keys.every(key =>
        // Campo que el snapshot no gobierna (undefined): el saneado
        // de persistencia lo materializa como clave undefined y sin
        // este salto el preset se marcaba «Personalizado» al
        // instante de aplicarlo/recargarlo.
        b[key] === undefined ||
        // playerCount es metadato de la mesa al aplicar, no un
        // ajuste: añadir/quitar un jugador sin tocar nada marcaba
        // «Personalizado» (contra el texto de la UI) y, al aplicar
        // otro preset, destruía el respaldo de deshacer.
        key === 'playerCount' ||
        JSON.stringify(a[key]) === JSON.stringify(b[key]));
};

/**
 * Qué cambiaría aplicar un preset sobre la configuración actual,
 * sin aplicarlo: la pantalla de presets lo enseña antes del toque.
 * Es el mismo `describeChanges` que devuelve aplicar, así que lo
 * prometido y lo aplicado no pueden divergir.
 */
export const presetChanges = (
    settings: Settings,
    impostorCount: number,
    presetId: ExperiencePresetId,
    context: PresetContext
): string[] => describeChanges(
    snapshotFromSettings(settings, impostorCount, context.playerCount),
    buildPresetSnapshot(presetId, context)
);

/** ¿La configuración actual ya es exactamente la de este preset? */
export const presetMatchesCurrent = (
    settings: Settings,
    impostorCount: number,
    presetId: ExperiencePresetId,
    context: PresetContext
): boolean => snapshotsEqual(
    snapshotFromSettings(settings, impostorCount, context.playerCount),
    buildPresetSnapshot(presetId, context)
);

export interface ApplyPresetResult {
    settings: Settings;
    impostorCount: number;
    changes: string[];
}

/**
 * Aplica un preset guardando la configuración anterior para deshacer.
 * Si ya había un preset activo sin tocar, el respaldo sigue siendo la
 * configuración previa al primero: deshacer vuelve a «lo tuyo».
 */
export const applyExperiencePreset = (
    settings: Settings,
    impostorCount: number,
    presetId: ExperiencePresetId,
    context: PresetContext
): ApplyPresetResult => {
    const before = snapshotFromSettings(settings, impostorCount, context.playerCount);
    const applied = buildPresetSnapshot(presetId, context);
    const previousWasUntouchedPreset = !!settings.experiencePresetId &&
        !!settings.experiencePresetApplied &&
        snapshotsEqual(before, settings.experiencePresetApplied);
    const backup = previousWasUntouchedPreset && settings.experiencePresetBackup
        ? settings.experiencePresetBackup
        : before;
    return {
        settings: {
            ...applySnapshot(settings, applied),
            experiencePresetId: presetId,
            experiencePresetBackup: backup,
            experiencePresetApplied: applied,
        },
        impostorCount: applied.impostorCount,
        changes: describeChanges(before, applied),
    };
};

/** Deshace el preset: restaura la configuración anterior exacta. */
export const undoExperiencePreset = (
    settings: Settings,
    impostorCount: number,
    playerCount?: number
): ApplyPresetResult | null => {
    const backup = settings.experiencePresetBackup;
    if (!backup) return null;
    const before = snapshotFromSettings(settings, impostorCount, playerCount);
    // Deshacer solo revierte lo que el preset gobernó: favoritas,
    // campos Fiesta, mínimo del Magistrado y tiempo extra de
    // Memoria no los tocó al aplicar, así que cambiarlos después
    // no debe pisarlos en silencio al deshacer.
    const restore: ExperienceConfigSnapshot = {
        ...backup,
        favoriteCategories: before.favoriteCategories,
        partyIntensity: before.partyIntensity,
        partyMessageFrequency: before.partyMessageFrequency,
        partyAlcoholFree: before.partyAlcoholFree,
        partyVoiceEnabled: before.partyVoiceEnabled,
        partySpeakerMode: before.partySpeakerMode,
        magistradoMinPlayers: before.magistradoMinPlayers,
        memoryModeConfig: {
            ...backup.memoryModeConfig,
            timeMultiplier: before.memoryModeConfig.timeMultiplier,
        },
    };
    return {
        settings: {
            ...applySnapshot(settings, restore),
            experiencePresetId: null,
            experiencePresetBackup: null,
            experiencePresetApplied: null,
        },
        impostorCount: backup.impostorCount,
        changes: describeChanges(before, restore),
    };
};

/**
 * Preset activo, 'personalizado' si se tocó algo tras aplicarlo, o
 * null si nunca se aplicó ninguno.
 */
export const detectActivePreset = (
    settings: Settings,
    impostorCount: number,
    playerCount?: number
): ExperiencePresetId | 'personalizado' | null => {
    if (!settings.experiencePresetId || !settings.experiencePresetApplied) return null;
    const current = snapshotFromSettings(settings, impostorCount, playerCount);
    return snapshotsEqual(current, settings.experiencePresetApplied)
        ? settings.experiencePresetId as ExperiencePresetId
        : 'personalizado';
};
