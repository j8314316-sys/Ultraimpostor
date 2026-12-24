import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
    GameState,
    Player,
    CategoryData,
    RenunciaDecision,
    SifonDecision,
    PrismaDecision,
    SettingsPreset,
    CategoryPreset,
    PendingRound,
    PlayerProgression,
    UserCategory
} from '../types';
import { DEFAULT_PLAYERS, CURATED_COLLECTIONS, GAME_LIMITS } from '../constants';
import { generateGameData } from '../utils/gameLogic';
import { generateArchitectOptions, impostorHintWord, nextRotationCategory, realHints } from '../utils/lexicon/wordSelection';
import { globalHintFrequency, wordDifficultyOf } from '../utils/lexicon/wordDifficulty';
import { applyRenunciaDecision } from '../utils/protocols/renuncia';
import { applySifonDecision } from '../utils/protocols/sifon';
import { applyPrismaDecision } from '../utils/protocols/prisma';
import { pickOracleExtraHint } from '../utils/protocols/vanguardia';
import { clearedDebugForces, hasArmedDebugForces } from '../utils/debugForces';
import {
    CANONICAL_CATEGORIES_DATA,
    CANONICAL_CATEGORY_NAMES,
    CATEGORIES_DATA,
    CATEGORY_ID_SET,
    isCategoryCatalogLoaded,
    loadCategoryCatalog,
    registerUserCategories,
} from '../categories';
import { normalizeCategoryKey, wordPairKey } from '../utils/categoryId';
import {
    MAX_USER_CATEGORIES,
    USER_CATEGORIES_STORAGE_KEY,
    countDroppedUserCategoryData,
    createUserCategoryId,
    exportUserCategories,
    mergeUserCategories,
    parseUserCategoriesImport,
    pruneCategoryPresets,
    pruneCategoryReferences,
    sanitizeUserCategories,
    validateUserCategory,
    UserCategoryInput,
} from '../utils/userCategories';
import {
    ONBOARDING_STORAGE_KEY,
    OnboardingState,
    emptyOnboarding,
    markIntroSeen,
    markProtocolSeen,
    sanitizeOnboarding,
} from '../utils/onboarding';
import {
    ExperiencePresetId,
    applyExperiencePreset,
    detectActivePreset,
    undoExperiencePreset,
} from '../utils/experiencePresets';
import { resolveCategoryId, resolveCategoryIds } from '../utils/categoryId';
import { planImportSelection } from '../utils/importSelection';
import { calculatePartyIntensity } from '../utils/partyLogic';
import { shuffleArray } from '../utils/utils/helpers';
import {
    clampImpostorCount,
    cleanPlayerName,
    createPlayerId,
    findDuplicatePlayer,
    normalizePlayerName,
    sanitizePlayerList,
    truncateText,
} from '../utils/identity';
import { shouldApplyDecision } from '../utils/protocols/decisionGuard';
import {
    applyWordToGameData,
    confirmRound,
    recomputeNexusPartners,
    regenerateMemoryWords,
} from '../utils/roundTransaction';
import {
    InProgressRound,
    StoredPlayerProfile,
    backupCorruptValue,
    emptyHistory,
    loadVersioned,
    migrateProfiles,
    profileForName,
    pruneHistoryForQuota,
    pruneProfiles,
    sanitizeHistory,
    sanitizeInProgressRound,
    sanitizeProfiles,
    sanitizeSettings,
    sanitizeCategoryPresets,
    sanitizeSettingsPresets,
    saveVersioned,
    userCategoriesLoadIsUnreliable,
} from '../utils/persistence';
import {
    SealedRoundPreview,
    STORAGE_KEY_SEALED_PREVIEW,
    clearSealedRoundPreview,
    createSealedRoundPreview,
    isSealedPreviewCurrent,
    loadSealedRoundPreview,
    emergencySealedPreview,
    saveSealedRoundPreview,
    sealedRoundIdOf,
    withSealedProgressions,
} from '../utils/historyPreview';
import {
    DebateClockState,
    NeutralDebateState,
    buildRestoredDebateGameData,
    clearNeutralDebate,
    debateDisplaySettingsOf,
    isNeutralDebateCurrent,
    loadNeutralDebate,
    saveNeutralDebate,
} from '../utils/debateRestore';

/**
 * Ajustes de fábrica. Se exporta para que la sección Sistema
 * (restablecer / importar) use la misma fuente que el arranque.
 */
export const DEFAULT_SETTINGS: GameState['settings'] = {
    hintMode: false,
    trollMode: false,
    partyMode: false,
    partyIntensity: 'auto',
    partyMessageFrequency: 'normal',
    partyAlcoholFree: false,
    partyVoiceEnabled: false,
    partySpeakerMode: false,
    architectMode: false,
    oracleMode: false,
    vanguardiaMode: false,
    starterImpostorBias: 'normal',
    vanguardiaCompensation: 'second_hint',
    impostorRestMode: false,
    wordDifficulty: 'normal',
    nexusMode: false,
    // Puerta neutra activada de fábrica: entre jugador y jugador
    // (y antes del primero) solo se ve «Pasa el móvil a X».
    passPhoneMode: true,
    shuffleEnabled: false,
    shuffleAnimation: 'none',
    starterAnimation: 'none',
    impostorEffects: true,
    revealMethod: 'hold',
    swipeSensitivity: 'medium',
    holdRevealSpeed: 'medium',
    hapticFeedback: true,
    soundEnabled: true,
    discreetRevealMode: true,
    selectedCategories: [],
    renunciaMode: false,
    protocolMagistrado: false,
    magistradoMinPlayers: 6,
    memoryModeConfig: {
        enabled: false,
        difficulty: 'normal',
        displayTime: 10,
        wordCount: 5,
        highlightIntensity: 0.5,
        timeMultiplier: 1
    },
    categoryRepetitionAvoidance: 'medium',
    rareCategoryBoost: false,
    rotationMode: false,
    favoriteCategories: [],
    explorerMode: false,
    allowReReveal: false,
    clockRestEnabled: true,
    performanceMode: false,
    performancePreference: 'auto',
    largeText: false,
    uiFont: 'sora',
    materialDesign: false,
    materialScheme: 'auto',
    highContrast: false,
    useSifonMode: false,
    usePrismaMode: false,
    usePrismaLiteMode: false,
    useTabbedLayout: false,
    disableUnlockPopups: false,
};

// Claves de siempre (impostor_*): el sobre versionado va dentro.
const STORAGE_KEY_HISTORY = 'impostor_game_history_v2';
const STORAGE_KEY_SETTINGS = 'impostor_settings_persist_v1';
const STORAGE_KEY_SESSION = 'impostor_session_state_v1';
const STORAGE_KEY_SAVED_PLAYERS = 'impostor_saved_players';
const STORAGE_KEY_PROFILES = 'impostor_player_profiles_v1';
const STORAGE_KEY_PRESETS = 'impostor_settings_presets';
const STORAGE_KEY_CATEGORY_PRESETS = 'impostor_category_presets';
export const STORAGE_KEY_IN_PROGRESS = 'impostor_in_progress_round_v1';
const STORAGE_KEY_PERF_SNAPSHOT = 'impostor_perf_snapshot_v1';
export const STORAGE_KEY_REDUCED_MOTION = 'impostor_reduced_motion_v1';

/** Campos que el Modo ligero «Siempre» fuerza mientras está activo. */
export type PerfSnapshot = Pick<
    GameState['settings'],
    'impostorEffects' | 'shuffleEnabled' | 'shuffleAnimation' | 'hapticFeedback' | 'holdRevealSpeed'
>;
const PERF_PRESET: PerfSnapshot = {
    impostorEffects: false,
    shuffleEnabled: false,
    shuffleAnimation: 'none',
    hapticFeedback: false,
    holdRevealSpeed: 'high',
};
const perfSnapshotOf = (settings: GameState['settings']): PerfSnapshot => ({
    impostorEffects: settings.impostorEffects,
    shuffleEnabled: settings.shuffleEnabled,
    shuffleAnimation: settings.shuffleAnimation,
    hapticFeedback: settings.hapticFeedback,
    holdRevealSpeed: settings.holdRevealSpeed,
});
/** Valida un snapshot crudo (almacén local o sobre de exportación). */
export const sanitizePerfSnapshot = (raw: unknown): PerfSnapshot | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const parsed = raw as Partial<PerfSnapshot>;
    if (typeof parsed.impostorEffects !== 'boolean' ||
        typeof parsed.shuffleEnabled !== 'boolean' ||
        typeof parsed.hapticFeedback !== 'boolean' ||
        !['low', 'medium', 'high'].includes(parsed.holdRevealSpeed as string)) {
        return null;
    }
    return {
        impostorEffects: parsed.impostorEffects,
        shuffleEnabled: parsed.shuffleEnabled,
        // Fotos antiguas sin animación: se respeta la vigente al salir.
        shuffleAnimation: ['none', 'sealed', 'orbit', 'illusionist', 'dossier'].includes(parsed.shuffleAnimation as string)
            ? parsed.shuffleAnimation : undefined,
        hapticFeedback: parsed.hapticFeedback,
        holdRevealSpeed: parsed.holdRevealSpeed as PerfSnapshot['holdRevealSpeed'],
    };
};
export const loadPerfSnapshot = (): PerfSnapshot | null => {
    try {
        const raw = localStorage.getItem(STORAGE_KEY_PERF_SNAPSHOT);
        if (!raw) return null;
        return sanitizePerfSnapshot(JSON.parse(raw));
    } catch { return null; }
};
export const savePerfSnapshot = (snapshot: PerfSnapshot | null): void => {
    try {
        if (snapshot) localStorage.setItem(STORAGE_KEY_PERF_SNAPSHOT, JSON.stringify(snapshot));
        else localStorage.removeItem(STORAGE_KEY_PERF_SNAPSHOT);
    } catch { /* almacenamiento no disponible: se sigue sin snapshot */ }
};

const CANONICAL_NAMES = Object.values(CANONICAL_CATEGORY_NAMES);
// Perezoso: normalizar los 3.031 pares al cargar el módulo costaba
// en cada arranque y solo hace falta al validar/importar categorías
// propias. Se construye una vez, la primera vez que se pide CON el
// catálogo cargado (crear/importar esperan a loadCategoryCatalog);
// sin cargar devuelve vacío sin cachear, para no perder el aviso de
// par duplicado el resto de la sesión.
let canonicalPairKeysCache: ReadonlySet<string> | null = null;
const getCanonicalPairKeys = (): ReadonlySet<string> => {
    if (!canonicalPairKeysCache) {
        if (!isCategoryCatalogLoaded()) return new Set();
        canonicalPairKeysCache = new Set(
            Object.values(CANONICAL_CATEGORIES_DATA).flatMap(pairs =>
                pairs.map(pair => wordPairKey(pair.civ, pair.imp))
            )
        );
    }
    return canonicalPairKeysCache;
};

const loadInitialUserCategories = (): {
    categories: UserCategory[];
    unreliable: boolean;
    droppedOnLoad: boolean;
    droppedBackupFailed: boolean;
    droppedRaw: string | null;
} => {
    const result = loadVersioned<unknown>(USER_CATEGORIES_STORAGE_KEY, undefined, 'array');
    const categories = sanitizeUserCategories(result.data, CANONICAL_NAMES);
    const unreliable = userCategoriesLoadIsUnreliable(result);
    // Saneado que descarta (nombre que ahora colisiona con el
    // catálogo, pares que ya no validan, topes): el guardado de
    // montaje escribiría la lista podada y lo descartado se perdería
    // en silencio. Se respalda el crudo como los corruptos y se
    // avisa una vez; el resto cargó bien, así que no se bloquean
    // los demás guardados como en la carga no fiable.
    const dropped = countDroppedUserCategoryData(result.data, categories);
    const droppedOnLoad = !unreliable && (dropped.categories > 0 || dropped.pairs > 0);
    let droppedBackupFailed = false;
    let droppedRaw: string | null = null;
    if (droppedOnLoad) {
        try {
            droppedRaw = localStorage.getItem(USER_CATEGORIES_STORAGE_KEY);
            // Sin respaldo confirmado NO se reescribe la lista
            // saneada: al ser más pequeña podría caber aunque el
            // respaldo no cupiera, y lo descartado se perdería.
            droppedBackupFailed = !droppedRaw ||
                !backupCorruptValue(localStorage, USER_CATEGORIES_STORAGE_KEY, droppedRaw);
        } catch { droppedBackupFailed = true; }
    }
    return {
        categories,
        droppedOnLoad,
        droppedBackupFailed,
        droppedRaw: droppedBackupFailed ? droppedRaw : null,
        // Corrupto/futuro/forma inesperada: las propias no se
        // registran y el saneado de los demás almacenes podaría sus
        // referencias custom: en memoria. La bandera bloquea los
        // guardados que harían esa poda permanente en disco.
        unreliable,
    };
};

const initialUserCategoriesLoad = loadInitialUserCategories();
const initialUserCategories = initialUserCategoriesLoad.categories;
const userCategoriesUnreliable = initialUserCategoriesLoad.unreliable;
const userCategoriesDroppedOnLoad = initialUserCategoriesLoad.droppedOnLoad;
const userCategoriesDroppedBackupFailed =
    initialUserCategoriesLoad.droppedBackupFailed;
// Original sin respaldar: se reintenta el respaldo antes de cada
// guardado de propias; hasta que salga, ningún guardado lo pisa.
let pendingDroppedCategoriesRaw = initialUserCategoriesLoad.droppedRaw;

/**
 * Único camino de guardado de categorías propias. Devuelve si la
 * lista quedó en el dispositivo; quien anuncia éxito debe mirar
 * este resultado, no darlo por hecho tras tocar memoria.
 */
const persistUserCategories = (next: UserCategory[]): boolean => {
    if (pendingDroppedCategoriesRaw) {
        try {
            if (!backupCorruptValue(
                localStorage, USER_CATEGORIES_STORAGE_KEY, pendingDroppedCategoriesRaw
            )) return false;
            pendingDroppedCategoriesRaw = null;
        } catch { return false; }
    } else if (userCategoriesDroppedBackupFailed) {
        // Ni siquiera se pudo leer el original al arrancar: no se
        // pisa a ciegas en esta sesión.
        return false;
    }
    return saveVersioned(USER_CATEGORIES_STORAGE_KEY, next).ok;
};
// Registro custom: ANTES de sanear historial/ajustes/presets/conjuntos
// y la ronda restaurada (abajo y en los useState iniciales). El
// registro ligero ya trae los IDs canónicos del manifiesto; sin este
// orden, las referencias a categorías propias se podarían como
// desconocidas al arrancar.
registerUserCategories(initialUserCategories);

const loadInitialHistory = (): GameState['history'] => {
    const { data } = loadVersioned<unknown>(STORAGE_KEY_HISTORY, undefined, 'object');
    return data === null ? emptyHistory() : sanitizeHistory(data);
};

const loadInitialSettings = (): GameState['settings'] => {
    const { data } = loadVersioned<unknown>(STORAGE_KEY_SETTINGS, undefined, 'object');
    return data === null ? DEFAULT_SETTINGS : sanitizeSettings(data, DEFAULT_SETTINGS);
};

// Una sola lectura/saneado de ajustes en el arranque: antes se
// cargaban dos veces (preferencias de boot + estado inicial), con
// su parseo y saneado completos por duplicado.
const initialSettings = loadInitialSettings();

// Modo rendimiento y movimiento reducido antes del primer render.
// En «auto» el espejo performanceMode NO activa el ligero: lo decide
// la medición adaptativa de fps en App.
(function applyBootPreferences() {
    try {
        const boot = initialSettings;
        if (boot.performancePreference === 'on') {
            document.documentElement.setAttribute('data-perf', 'low');
        }
        if (localStorage.getItem(STORAGE_KEY_REDUCED_MOTION) === '1') {
            document.documentElement.setAttribute('data-motion', 'reduced');
        }
    } catch {
        // silencioso
    }
})();

const loadInitialSession = (): { players: Player[]; impostorCount: number } => {
    const { data } = loadVersioned<unknown>(STORAGE_KEY_SESSION, undefined, 'object');
    if (data && typeof data === 'object') {
        const record = data as Record<string, unknown>;
        const players = sanitizePlayerList(record.players);
        if (players.length > 0) {
            return {
                players,
                impostorCount: clampImpostorCount(
                    typeof record.impostorCount === 'number' ? record.impostorCount : 1,
                    players.length
                ),
            };
        }
    }
    return {
        players: DEFAULT_PLAYERS.map((name, index) => ({
            id: createPlayerId(),
            name,
            avatarIdx: index,
        })),
        impostorCount: 1,
    };
};

const initialHistory = loadInitialHistory();
const initialSession = loadInitialSession();

// Foto previa de la última ronda confirmada sin descifrar: al
// reabrir en pleno debate (o ya en setup sin descifrar) las
// superficies visibles siguen enseñando el estado anterior. Solo
// manda si el historial real la reconoce como su última ronda.
const initialSealedPreview = ((): SealedRoundPreview | null => {
    const { preview } = loadSealedRoundPreview();
    if (isSealedPreviewCurrent(preview, initialHistory)) return preview;
    // La foto no se pudo guardar pero el historial sí, con su marca
    // de ronda sin descifrar: presentación redactada, nunca la real.
    return emergencySealedPreview(initialHistory);
})();

const loadInitialOnboarding = (): OnboardingState => {
    const { data } = loadVersioned<unknown>(ONBOARDING_STORAGE_KEY, undefined, 'object');
    const state = data === null ? emptyOnboarding() : sanitizeOnboarding(data);
    // Quien ya ha jugado no necesita la intro de primera vez. Con
    // foto sellada manda su contador: recargar tras la primera
    // ronda sin descifrar no debe hacer desaparecer la intro.
    const visibleRoundCounter = initialSealedPreview
        ? initialSealedPreview.history.roundCounter
        : initialHistory.roundCounter;
    return visibleRoundCounter > 0 && !state.introSeen
        ? { ...state, introSeen: true }
        : state;
};

const initialOnboarding = loadInitialOnboarding();

const loadInitialProfiles = (): StoredPlayerProfile[] => {
    const { data: profilesData } = loadVersioned<unknown>(STORAGE_KEY_PROFILES, undefined, 'array');
    const existing = sanitizeProfiles(profilesData);
    const { data: savedData } = loadVersioned<unknown>(STORAGE_KEY_SAVED_PLAYERS, undefined, 'array');
    const savedNames = Array.isArray(savedData)
        ? savedData.filter((n): n is string => typeof n === 'string')
        : [];
    // Migración desde nombre normalizado: perfiles con ID persistente
    // vinculados a su clave de estadísticas, sin perder historiales.
    return migrateProfiles(
        existing,
        savedNames,
        Object.keys(initialHistory.playerStats),
        initialSession.players
    );
};

const initialProfiles = loadInitialProfiles();
const withProfileIds = (players: Player[]): Player[] =>
    players.map(p => ({
        ...p,
        profileId: p.profileId || profileForName(initialProfiles, p.name)?.profileId,
    }));

// Ronda en curso guardada por una versión FUTURA o ilegible sin
// respaldo: no se interpreta ni se borra; abrir una versión
// antigua (o una limpieza automática) no debe destruirla. La
// protección de escritura de saveVersioned no cubría los
// removeItem directos: todo borrado pasa por aquí.
let inProgressFutureVersion = false;
let inProgressCorruptBackupFailed = false;
const inProgressCopyIsProtected = (): boolean =>
    inProgressFutureVersion || inProgressCorruptBackupFailed;
/** Borrado centralizado de la copia de ronda en curso. */
const removeStoredInProgressRound = (): boolean => {
    if (inProgressCopyIsProtected()) return false;
    try { localStorage.removeItem(STORAGE_KEY_IN_PROGRESS); return true; }
    catch { return false; }
};
const loadRestoredRound = (): InProgressRound | null => {
    const { data, futureVersion, corruptBackupFailed } =
        loadVersioned<unknown>(STORAGE_KEY_IN_PROGRESS, undefined, 'object');
    if (futureVersion) { inProgressFutureVersion = true; return null; }
    if (corruptBackupFailed) {
        inProgressCorruptBackupFailed = true;
        return null;
    }
    if (data === null) return null;
    const round = sanitizeInProgressRound(data);
    if (!round) return null;
    // Si la ronda ya se confirmó, no se resucita.
    if ((initialHistory.confirmedRoundIds || []).includes(round.pendingRound.id) ||
        initialHistory.roundCounter >= round.pendingRound.roundNumber) {
        removeStoredInProgressRound();
        return null;
    }
    return round;
};
const initialRestoredRound = loadRestoredRound();

// Debate neutro restaurado (lote A): solo si no hay revelado en
// curso, la copia sigue siendo la última ronda confirmada y continúa
// sellada sin descifrar. La pantalla que se restaura es la neutra
// (quién empieza, reloj, «Descifrar»); el reparto se reconstruye en
// memoria desde el log ya guardado y no se enseña hasta descifrar,
// con la foto sellada mandando en toda superficie visible. Una
// copia obsoleta se retira para que no resucite más tarde.
const initialNeutralDebate = ((): {
    debate: NeutralDebateState;
    gameData: NonNullable<ReturnType<typeof buildRestoredDebateGameData>>;
} | null => {
    const { debate, futureVersion } = loadNeutralDebate();
    if (!debate) return null;
    const gameData = !initialRestoredRound &&
        isNeutralDebateCurrent(debate, initialHistory)
        ? buildRestoredDebateGameData(debate, initialHistory.matchLogs[0])
        : null;
    if (!gameData) {
        if (!futureVersion) clearNeutralDebate();
        return null;
    }
    return { debate, gameData };
})();

const INITIAL_STATE: GameState = {
    phase: initialNeutralDebate ? 'results' : 'setup',
    players: initialNeutralDebate
        ? initialNeutralDebate.debate.players
        : withProfileIds(initialSession.players),
    gameData: initialNeutralDebate?.gameData ?? [],
    impostorCount: initialNeutralDebate
        ? initialNeutralDebate.debate.impostorCount
        : initialSession.impostorCount,
    currentPlayerIndex: 0,
    startingPlayer: initialNeutralDebate?.debate.startingPlayer ?? '',
    isTrollEvent: initialNeutralDebate
        ? !!initialHistory.matchLogs[0]?.isTroll
        : false,
    trollScenario: initialNeutralDebate
        ? (initialHistory.matchLogs[0]?.trollScenario as GameState['trollScenario']) ?? null
        : null,
    isArchitectRound: initialNeutralDebate
        ? !!initialHistory.matchLogs[0]?.architect
        : false,
    history: {
        ...initialHistory,
        setupStartTime: Date.now(),
    },
    settings: initialSettings,
    debugState: {
        isEnabled: false,
        forceTroll: null,
        forceArchitect: false,
        forceRenuncia: false,
        forceSifon: false,
        forcePrisma: false,
        forceBreakProtocol: null,
        forceImpostorIds: [],
        roundWasForced: false,
    },
    partyState: {
        intensity: 'aperitivo',
        consecutiveHardcoreRounds: 0,
        isHydrationLocked: initialNeutralDebate?.debate.hydrationLocked ?? false,
        sessionPartyRounds: initialNeutralDebate?.debate.partySessionRounds ?? 0,
    },
    theme: 'luminous',
    pendingRound: null,
};


export const useGameState = () => {
    const [playerProfiles, setPlayerProfiles] = useState<StoredPlayerProfile[]>(initialProfiles);
    const [settingsPresets, setSettingsPresets] = useState<SettingsPreset[]>(() => {
        const { data } = loadVersioned<unknown>(STORAGE_KEY_PRESETS, undefined, 'array');
        // Perfiles guardados antes del tiempo extra de Memoria no
        // traen el campo: heredan el multiplicador actual, no el de
        // fábrica, para que cargarlos no resetee la preferencia.
        return sanitizeSettingsPresets(data, {
            ...DEFAULT_SETTINGS,
            memoryModeConfig: {
                ...DEFAULT_SETTINGS.memoryModeConfig,
                timeMultiplier: initialSettings.memoryModeConfig.timeMultiplier,
            },
        });
    });
    const [userCategories, setUserCategoriesState] = useState<UserCategory[]>(initialUserCategories);
    // Espejo síncrono: tras esperar el catálogo diferido, una
    // mutación solapada (borrar durante una importación en la
    // primera carga) no debe resucitar desde la clausura vieja.
    const userCategoriesRef = useRef(userCategories);
    const setUserCategories = useCallback((next: UserCategory[]) => {
        userCategoriesRef.current = next;
        setUserCategoriesState(next);
    }, []);
    // Conjuntos de categorías en fuente única: modal e inline ya no
    // tienen fotos separadas que puedan pisarse al cambiar de layout.
    const [categoryPresets, setCategoryPresets] = useState<CategoryPreset[]>(() => {
        const { data } = loadVersioned<unknown>(STORAGE_KEY_CATEGORY_PRESETS, undefined, 'array');
        return sanitizeCategoryPresets(data) as CategoryPreset[];
    });
    const [onboarding, setOnboarding] = useState<OnboardingState>(initialOnboarding);
    const [gameState, setGameStateRaw] = useState<GameState>(INITIAL_STATE);
    const [sealedPreview, setSealedPreviewRaw] =
        useState<SealedRoundPreview | null>(initialSealedPreview);
    const [restoredRound, setRestoredRoundRaw] = useState<InProgressRound | null>(initialRestoredRound);
    // Debate neutro vigente (confirmado sin descifrar): datos de mesa
    // sin roles, para restaurar la pantalla al recargar y para que
    // resultados pinte con los ajustes congelados de la ronda.
    const [neutralDebate, setNeutralDebateRaw] =
        useState<NeutralDebateState | null>(initialNeutralDebate?.debate ?? null);
    const neutralDebateRef = useRef(neutralDebate);
    const setNeutralDebate = useCallback((debate: NeutralDebateState | null) => {
        neutralDebateRef.current = debate;
        setNeutralDebateRaw(debate);
    }, []);
    // Espejo síncrono: reanudar espera al catálogo y al volver debe
    // poder comprobar si la mesa descartó la ronda mientras tanto.
    const restoredRoundRef = useRef(restoredRound);
    const setRestoredRound = useCallback((round: InProgressRound | null) => {
        restoredRoundRef.current = round;
        setRestoredRoundRaw(round);
    }, []);

    // Ref siempre al día: la generación y las decisiones leen de aquí,
    // nunca dentro de un updater de setState (StrictMode puede invocar
    // el updater dos veces y desincronizar la ronda, Fase 2).
    const stateRef = useRef(gameState);
    // La referencia se actualiza SÍNCRONAMENTE, fuera del actualizador
    // de React: dentro, React puede encolar el actualizador y dos
    // acciones en el mismo lote leían la misma foto atrasada, con lo
    // que la segunda pisaba el cambio de la primera. Todas las
    // escrituras pasan por aquí, así que la referencia es la fuente
    // secuencial y el estado de React la sigue.
    const setGameState = useCallback((
        updater: GameState | ((prev: GameState) => GameState)
    ) => {
        const next = typeof updater === 'function'
            ? (updater as (p: GameState) => GameState)(stateRef.current)
            : updater;
        stateRef.current = next;
        setGameStateRaw(next);
    }, []);

    // Vista previa histórica sellada (utils/historyPreview): la foto
    // previa a la ronda confirmada sin descifrar. Solo presentación;
    // stateRef y la generación siguen con el historial real.
    const sealedPreviewRef = useRef(sealedPreview);
    const setSealedPreview = useCallback((preview: SealedRoundPreview | null) => {
        sealedPreviewRef.current = preview;
        setSealedPreviewRaw(preview);
    }, []);
    /** Desella (descifrar, empezar otra, importar/resetear). Con
     *  roundId solo desella si es esa ronda: un aviso tardío de una
     *  ronda anterior no debe destapar la vigente. La copia neutra
     *  del debate cae con el sellado; al descifrar se conserva solo
     *  en memoria (keepDebateInMemory) para que el resumen siga
     *  pintando con los ajustes congelados, sin resucitar al recargar. */
    const clearSealedPreview = useCallback((
        roundId?: string,
        keepDebateInMemory = false
    ) => {
        if (roundId && sealedPreviewRef.current?.roundId !== roundId &&
            sealedRoundIdOf(stateRef.current.history) !== roundId) return;
        clearSealedRoundPreview();
        clearNeutralDebate();
        if (!keepDebateInMemory) setNeutralDebate(null);
        setSealedPreview(null);
        // La marca atómica cae con la foto: descifrar o empezar otra
        // cierra la ronda también en el historial persistido.
        if (stateRef.current.history.sealedRoundId) {
            setGameState(prev => ({
                ...prev,
                history: { ...prev.history, sealedRoundId: undefined },
            }));
        }
    }, [setSealedPreview, setGameState, setNeutralDebate]);
    /** La progresión en memoria anterior a evaluar sustituye a la de
     *  disco capturada al confirmar (puede ir por detrás). */
    const attachSealedProgressions = useCallback((
        roundId: string,
        progressions: Record<string, PlayerProgression>
    ) => {
        const current = sealedPreviewRef.current;
        if (!current || current.roundId !== roundId) return;
        const next = withSealedProgressions(current, progressions);
        saveSealedRoundPreview(next);
        setSealedPreview(next);
    }, [setSealedPreview]);
    /** Mutación visible en setup sobre la foto (bloquear/borrar una
     *  categoría): se espeja solo el campo tocado para que la UI
     *  responda sin copiar derivados de la ronda sellada. */
    const mirrorSealedHistory = useCallback((
        update: (history: GameState['history']) => GameState['history']
    ) => {
        const current = sealedPreviewRef.current;
        if (!current) return;
        const next = { ...current, history: update(current.history) };
        saveSealedRoundPreview(next);
        setSealedPreview(next);
    }, [setSealedPreview]);

    // Otra pestaña sella/desella: seguir su foto si el historial
    // local la reconoce; si la borró (descifró o empezó otra), la
    // ronda anterior quedó cerrada también aquí.
    useEffect(() => {
        const onStorage = (event: StorageEvent) => {
            if (event.key !== STORAGE_KEY_SEALED_PREVIEW) return;
            const { preview } = loadSealedRoundPreview();
            setSealedPreview(
                isSealedPreviewCurrent(preview, stateRef.current.history)
                    ? preview
                    : null
            );
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, [setSealedPreview]);

    const profilesRef = useRef(playerProfiles);
    profilesRef.current = playerProfiles;

    // Idempotencia de decisiones: claves ronda:protocolo:jugador.
    const appliedDecisionKeysRef = useRef<Set<string>>(new Set());
    const claimDecision = useCallback((key: string): boolean => {
        if (appliedDecisionKeysRef.current.has(key)) return false;
        appliedDecisionKeysRef.current.add(key);
        if (appliedDecisionKeysRef.current.size > 200) {
            appliedDecisionKeysRef.current = new Set([key]);
        }
        return true;
    }, []);
    const recordedDurationForRef = useRef<string>('');
    // Generación en curso mientras el catálogo diferido carga: un
    // doble toque en EMPEZAR no debe generar dos rondas.
    const generationInFlightRef = useRef(false);

    const savedPlayers = useMemo(() => playerProfiles.filter(p => p.saved).map(p => p.name), [playerProfiles]);
    // Derivados de la pendingRound: sin fuente paralela que diverja.
    const architectOptions = gameState.pendingRound?.architectOptions ?? null;
    const architectRegenCount = gameState.pendingRound?.architectRegenCount ?? 0;
    const currentWordPair: CategoryData | null = gameState.pendingRound?.wordPair ?? null;

    // --- Persistencia versionada ---
    useEffect(() => {
        registerUserCategories(userCategories);
        // Con la carga no fiable, el guardado de montaje escribiría
        // la lista vacía sobre el almacén corrupto (si el respaldo
        // falló, lo perdería) o intentaría pisar el futuro. Solo se
        // guarda cuando la mesa crea/edita/importa de verdad: el
        // estado inicial es la misma referencia hasta entonces.
        if (userCategoriesUnreliable && userCategories === initialUserCategories) return;
        persistUserCategories(userCategories);
    }, [userCategories]);

    useEffect(() => {
        saveVersioned(ONBOARDING_STORAGE_KEY, onboarding);
    }, [onboarding]);

    useEffect(() => {
        saveVersioned(STORAGE_KEY_PROFILES, playerProfiles);
        saveVersioned(
            STORAGE_KEY_SAVED_PLAYERS,
            playerProfiles.filter(p => p.saved).map(p => p.name)
        );
    }, [playerProfiles]);

    // Ajustes, presets, conjuntos e historial guardan referencias
    // custom: si las propias no cargaron, su versión en memoria ya
    // viene podada y guardarlas perdería las referencias en disco.
    // Se bloquean toda la sesión (App avisa); sesión, perfiles,
    // onboarding y progresión no podan referencias y sí guardan.
    useEffect(() => {
        saveVersioned(STORAGE_KEY_PRESETS, settingsPresets, {
            protectCustomReferences: userCategoriesUnreliable,
        });
    }, [settingsPresets]);

    useEffect(() => {
        saveVersioned(STORAGE_KEY_CATEGORY_PRESETS, categoryPresets, {
            protectCustomReferences: userCategoriesUnreliable,
        });
    }, [categoryPresets]);

    useEffect(() => {
        saveVersioned(STORAGE_KEY_HISTORY, gameState.history, {
            prune: pruneHistoryForQuota,
            protectCustomReferences: userCategoriesUnreliable,
        });
    }, [gameState.history]);

    useEffect(() => {
        saveVersioned(STORAGE_KEY_SETTINGS, gameState.settings, {
            protectCustomReferences: userCategoriesUnreliable,
        });
    }, [gameState.settings]);

    useEffect(() => {
        saveVersioned(STORAGE_KEY_SESSION, {
            players: gameState.players,
            impostorCount: gameState.impostorCount,
        });
    }, [gameState.players, gameState.impostorCount]);

    // Ronda en curso: se persiste para restaurar tras recarga/descarte/
    // actualización del SW. Al confirmar o volver a setup se retira.
    useEffect(() => {
        const pending = gameState.pendingRound;
        const inProgress = pending && !pending.confirmed &&
            (gameState.phase === 'revealing' || gameState.phase === 'oracle' ||
                gameState.phase === 'architect');
        if (!inProgress) {
            // Sin propias cargadas, una ronda restaurada de una
            // categoría propia no se pudo ni sanear: no retirar su
            // snapshot al montar en setup. Si la ronda es de esta
            // sesión y ya se confirmó, retirarla sí es seguro (y
            // necesario: el historial no se está guardando y al
            // reabrir resucitaría como no confirmada).
            // Con una ronda restaurada pendiente de decidir tampoco se
            // retira: el diálogo sigue en pantalla y el snapshot es la
            // única copia si la app se cierra o el SW recarga en setup.
            // El borrado explícito vive en discard/abandon.
            if ((gameState.phase === 'setup' || gameState.phase === 'results') &&
                !restoredRound &&
                !(userCategoriesUnreliable && !gameState.pendingRound?.confirmed)) {
                // Solo se retira una copia propia y prescindible: la
                // de versión futura o ilegible sin respaldo queda.
                removeStoredInProgressRound();
            }
            return;
        }
        const snapshot: InProgressRound = {
            schemaVersion: 2,
            savedAt: Date.now(),
            phase: gameState.phase === 'oracle' ? 'oracle'
                : gameState.phase === 'architect' ? 'architect' : 'revealing',
            players: gameState.players,
            gameData: gameState.gameData,
            impostorCount: gameState.impostorCount,
            currentPlayerIndex: gameState.currentPlayerIndex,
            pendingNextIndex: gameState.pendingNextIndex ?? null,
            startingPlayer: gameState.startingPlayer,
            isTrollEvent: gameState.isTrollEvent,
            trollScenario: gameState.trollScenario,
            isArchitectRound: gameState.isArchitectRound,
            pendingRound: pending,
            oracleSetup: gameState.oracleSetup,
            renunciaData: gameState.renunciaData,
            sifonData: gameState.sifonData,
            prismaData: gameState.prismaData,
            magistradoData: gameState.magistradoData,
        };
        saveVersioned(STORAGE_KEY_IN_PROGRESS, snapshot, {
            prune: (value, level) => level >= 2
                ? {
                    ...value,
                    pendingRound: {
                        ...value.pendingRound,
                        telemetry: undefined,
                        categorySelectionTelemetry: undefined,
                    },
                }
                : value,
        });
    }, [
        gameState.phase,
        gameState.pendingRound,
        gameState.gameData,
        gameState.currentPlayerIndex,
        gameState.pendingNextIndex,
        gameState.players,
        gameState.impostorCount,
        gameState.startingPlayer,
        gameState.isTrollEvent,
        gameState.trollScenario,
        gameState.isArchitectRound,
        gameState.oracleSetup,
        gameState.renunciaData,
        gameState.sifonData,
        gameState.prismaData,
        gameState.magistradoData,
        restoredRound,
    ]);

    // data-perf (modo ligero efectivo, manual o adaptativo) lo
    // gobierna App.tsx en un único efecto (Fase 4).

    const ensureProfile = useCallback((rawName: string, saved: boolean, avatarIdx?: number): StoredPlayerProfile => {
        const name = cleanPlayerName(rawName);
        const existing = profileForName(profilesRef.current, name);
        if (existing) {
            // lastSeenAt se refresca al volver a la mesa: si no, la
            // poda por antigüedad expulsaba a quien juega a menudo
            // pero se creó hace mucho.
            const refreshed: StoredPlayerProfile = {
                ...existing,
                saved: existing.saved || saved,
                // Perfil nacido en el banco sin color: adopta el
                // asignado al añadir, o cambiaba según la posición.
                avatarIdx: existing.avatarIdx ?? avatarIdx,
                lastSeenAt: Date.now(),
            };
            setPlayerProfiles(prev => prev.map(p =>
                p.profileId === existing.profileId ? refreshed : p
            ));
            return refreshed;
        }
        const profile: StoredPlayerProfile = {
            profileId: createPlayerId(),
            name,
            avatarIdx,
            createdAt: Date.now(),
            lastSeenAt: Date.now(),
            statsKey: normalizePlayerName(name),
            saved,
        };
        // Poda protegiendo el banco guardado, no «fuera el más antiguo».
        setPlayerProfiles(prev => pruneProfiles([...prev, profile]));
        return profile;
    }, []);

    /** Devuelve false si el nombre ya está en la partida o se alcanzó el máximo. */
    const addPlayer = useCallback((name: string): boolean => {
        const trimmed = cleanPlayerName(name);
        if (!trimmed) return false;
        const prev = stateRef.current;
        if (prev.players.length >= GAME_LIMITS.MAX_PLAYERS) return false;
        if (findDuplicatePlayer(prev.players, trimmed)) return false;
        const profile = ensureProfile(trimmed, false, prev.players.length % 12);
        setGameState({
            ...prev,
            players: [...prev.players, {
                id: createPlayerId(),
                name: trimmed,
                avatarIdx: profile.avatarIdx ?? prev.players.length % 12,
                profileId: profile.profileId,
            }],
        });
        return true;
    }, [ensureProfile, setGameState]);

    const removePlayer = useCallback((id: string) => {
        const prev = stateRef.current;
        const players = prev.players.filter(p => p.id !== id);
        setGameState({
            ...prev,
            players,
            impostorCount: clampImpostorCount(prev.impostorCount, players.length),
            // Un forzado de Centinela de quien ya no está en la mesa
            // seguía contando en el distintivo y ocupando el cupo.
            debugState: {
                ...prev.debugState,
                forceImpostorIds: (prev.debugState.forceImpostorIds ?? [])
                    .filter(forcedId => forcedId !== id),
            },
        });
    }, [setGameState]);

    const cyclePlayerColor = useCallback((id: string) => {
        const prev = stateRef.current;
        const target = prev.players.find(p => p.id === id);
        if (!target) return;
        const avatarIdx = ((target.avatarIdx ?? 0) + 1) % 12;
        setGameState({
            ...prev,
            players: prev.players.map(p => p.id === id ? { ...p, avatarIdx } : p),
        });
        // El color elegido persiste en el perfil: al quitar y
        // reañadir no debe volver el color anterior.
        if (target.profileId) {
            setPlayerProfiles(profiles => profiles.map(p =>
                p.profileId === target.profileId ? { ...p, avatarIdx } : p
            ));
        }
    }, [setGameState]);

    const saveToBank = useCallback((name: string) => {
        if (!name.trim()) return;
        ensureProfile(name, true);
    }, [ensureProfile]);

    const deleteFromBank = useCallback((name: string) => {
        // Se retira del banco visible; el perfil y su historial se conservan.
        setPlayerProfiles(prev => prev.map(p =>
            normalizePlayerName(p.name) === normalizePlayerName(name)
                ? { ...p, saved: false }
                : p
        ));
    }, []);

    const updateSettings = useCallback((newSettings: Partial<GameState['settings']>) => {
        const prev = stateRef.current;
        const prevPreference = prev.settings.performancePreference
            ?? (prev.settings.performanceMode ? 'on' : 'auto');
        const nextPreference = newSettings.performancePreference ?? prevPreference;
        let merged: GameState['settings'] = { ...prev.settings, ...newSettings };

        // Reemplazo completo (restablecer a fábrica / importar
        // configuración): trae todos los campos de rendimiento y la
        // selección; manda tal cual y el snapshot se rehace desde él.
        const isFullReplace = [
            'performancePreference', 'impostorEffects', 'shuffleEnabled',
            'hapticFeedback', 'holdRevealSpeed', 'selectedCategories',
            'memoryModeConfig',
        ].every(key => key in newSettings);

        if (isFullReplace) {
            // Si ya estabas en «Siempre» y sigues en «Siempre», los
            // campos que trae el reemplazo ya vienen aligerados:
            // rehacer el snapshot desde ellos perdía los originales
            // (importar una copia antigua sin snapshot, cargar un
            // perfil guardado en ligero). Se conserva el existente;
            // si la copia trae snapshot propio, quien importa lo
            // restaura después (SystemSection).
            const keepExisting = nextPreference === 'on' &&
                prevPreference === 'on' && loadPerfSnapshot() !== null;
            if (!keepExisting) {
                savePerfSnapshot(nextPreference === 'on' ? perfSnapshotOf(merged) : null);
            }
        } else if (nextPreference === 'on' && prevPreference !== 'on') {
            // Entrar en «Siempre»: guardar lo del usuario y aplicar el
            // preset ligero encima.
            savePerfSnapshot(perfSnapshotOf(prev.settings));
            merged = { ...merged, ...PERF_PRESET };
        } else if (prevPreference === 'on' && nextPreference !== 'on') {
            // Salir de «Siempre»: restaurar el snapshot solo en los
            // campos que siguen como los dejó el preset; lo que el
            // usuario cambió a mano mientras tanto se respeta. Sin
            // snapshot (datos anteriores a esta función) no se pisa nada.
            const snapshot = loadPerfSnapshot();
            if (snapshot) {
                (Object.keys(PERF_PRESET) as Array<keyof PerfSnapshot>).forEach(key => {
                    if (snapshot[key] !== undefined && prev.settings[key] === PERF_PRESET[key]) {
                        merged = { ...merged, [key]: snapshot[key] };
                    }
                });
            }
            savePerfSnapshot(null);
        }

        setGameState({
            ...prev,
            settings: sanitizeSettings(merged, DEFAULT_SETTINGS),
        });
    }, [setGameState]);

    /**
     * Guarda un perfil manual. Devuelve false sin guardar si el
     * nombre está vacío, duplicado (sin acentos/mayúsculas) o ya hay
     * 50 perfiles: nunca se borra el más antiguo en silencio.
     */
    const saveSettingsPreset = useCallback((
        name: string
    ): 'saved' | 'session' | 'rejected' => {
        const trimmed = truncateText(name.trim(), 40);
        if (!trimmed) return 'rejected';
        if (settingsPresets.length >= 50) return 'rejected';
        const key = normalizePlayerName(trimmed);
        if (settingsPresets.some(preset => normalizePlayerName(preset.name) === key)) {
            return 'rejected';
        }
        const next = [...settingsPresets, {
            id: createPlayerId(),
            name: trimmed,
            settings: stateRef.current.settings,
            createdAt: Date.now(),
        }];
        // Persistencia comprobada antes de anunciar «guardado»,
        // como en categorías propias: con cuota o referencias
        // protegidas el perfil queda solo en esta sesión.
        const result = saveVersioned(STORAGE_KEY_PRESETS, next, {
            protectCustomReferences: userCategoriesUnreliable,
        });
        setSettingsPresets(next);
        return result.ok ? 'saved' : 'session';
    }, [settingsPresets]);

    const loadSettingsPreset = useCallback((presetId: string):
        { droppedCategories: number; fellBackToAll: boolean } | null => {
        const preset = settingsPresets.find(p => p.id === presetId);
        if (!preset) return null;
        const prev = stateRef.current;
        const loaded = sanitizeSettings(preset.settings, DEFAULT_SETTINGS);
        // Categorías propias borradas desde que se guardó el perfil:
        // sanitizeSettings las poda; si era la única marcada, la
        // selección cae a «todas» y hay que decirlo, no callarlo.
        const droppedCategories = Math.max(0,
            (preset.settings.selectedCategories?.length ?? 0) -
            loaded.selectedCategories.length);
        const fellBackToAll = droppedCategories > 0 &&
            loaded.selectedCategories.length === 0;
        // Un perfil manual no resucita un preset de experiencia: su
        // foto de impostores/categorías puede no encajar con la mesa
        // actual. La configuración cargada queda como personalizada.
        const settings: GameState['settings'] = {
            ...loaded,
            experiencePresetId: null,
            experiencePresetBackup: null,
            experiencePresetApplied: null,
        };
        // Igual que en el reemplazo completo: un perfil guardado en
        // «Siempre» trae los campos ya aligerados y no debe pisar
        // el snapshot con los originales de este dispositivo.
        const keepExisting = settings.performancePreference === 'on' &&
            prev.settings.performancePreference === 'on' &&
            loadPerfSnapshot() !== null;
        if (!keepExisting) {
            savePerfSnapshot(
                settings.performancePreference === 'on' ? perfSnapshotOf(settings) : null
            );
        }
        setGameState({ ...prev, settings });
        return { droppedCategories, fellBackToAll };
    }, [settingsPresets, setGameState]);

    const deleteSettingsPreset = useCallback((presetId: string) => {
        setSettingsPresets(prev => prev.filter(p => p.id !== presetId));
    }, []);

    const toggleCategory = useCallback((catRef: string) => {
        const cat = resolveCategoryId(catRef, CATEGORY_ID_SET);
        if (!cat) return;
        const prev = stateRef.current;
        const current = prev.settings.selectedCategories;
        setGameState({
            ...prev,
            settings: {
                ...prev.settings,
                selectedCategories: current.includes(cat)
                    ? current.filter(c => c !== cat)
                    : [...current, cat],
            },
        });
    }, [setGameState]);

    const setCategories = useCallback((cats: string[]) => {
        const prev = stateRef.current;
        setGameState({
            ...prev,
            settings: {
                ...prev.settings,
                selectedCategories: resolveCategoryIds(cats, CATEGORY_ID_SET),
            },
        });
    }, [setGameState]);

    const toggleFavoriteCategory = useCallback((catRef: string) => {
        const cat = resolveCategoryId(catRef, CATEGORY_ID_SET);
        if (!cat) return;
        const prev = stateRef.current;
        const current = prev.settings.favoriteCategories || [];
        setGameState({
            ...prev,
            settings: {
                ...prev.settings,
                favoriteCategories: current.includes(cat)
                    ? current.filter(c => c !== cat)
                    : [...current, cat],
            },
        });
    }, [setGameState]);

    const blockCategoryTemporarily = useCallback((catRef: string, rounds: number = 5) => {
        const cat = resolveCategoryId(catRef, CATEGORY_ID_SET);
        if (!cat) return;
        const prev = stateRef.current;
        // Bloquear es reversible: volver a tocar desbloquea al
        // instante (un toque accidental no condena 5 rondas). Con
        // foto sellada la mesa ve la blacklist anterior: la decisión
        // se toma sobre lo visible y se aplica igual al real y a la
        // foto (si no, desbloquear lo que ya expiró al confirmar
        // bloquearía 5 rondas en el historial real).
        const sealed = sealedPreviewRef.current;
        const visibleBlacklist = sealed &&
            isSealedPreviewCurrent(sealed, prev.history)
            ? sealed.history.temporaryBlacklist || {}
            : prev.history.temporaryBlacklist || {};
        const shouldBlock = !((visibleBlacklist[cat] ?? 0) > 0);
        const applyBlock = (source: Record<string, number>) => {
            const next = { ...source };
            if (shouldBlock) next[cat] = Math.min(100, Math.max(1, Math.round(rounds)));
            else delete next[cat];
            return next;
        };
        setGameState({
            ...prev,
            history: {
                ...prev.history,
                temporaryBlacklist: applyBlock(prev.history.temporaryBlacklist || {}),
            },
        });
        mirrorSealedHistory(history => ({
            ...history,
            temporaryBlacklist: applyBlock(history.temporaryBlacklist || {}),
        }));
    }, [setGameState, mirrorSealedHistory]);

    const toggleCollection = useCallback((colId: string) => {
        const collection = CURATED_COLLECTIONS.find(c => c.id === colId);
        if (!collection) return;
        const prev = stateRef.current;
        const validCollectionCats = resolveCategoryIds(collection.categories, CATEGORY_ID_SET);
        const current = prev.settings.selectedCategories;
        const allIn = validCollectionCats.length > 0 &&
            validCollectionCats.every(c => current.includes(c));
        setGameState({
            ...prev,
            settings: {
                ...prev.settings,
                selectedCategories: allIn
                    ? current.filter(c => !validCollectionCats.includes(c))
                    : [...new Set([...current, ...validCollectionCats])],
            },
        });
    }, [setGameState]);

    const toggleAllCategories = useCallback(() => {
        const prev = stateRef.current;
        const allCats = [...CATEGORY_ID_SET];
        setGameState({
            ...prev,
            settings: {
                ...prev.settings,
                selectedCategories:
                    prev.settings.selectedCategories.length === allCats.length ? [] : allCats,
            },
        });
    }, [setGameState]);

    /**
     * Genera la ronda FUERA de cualquier updater (Fase 2) y sin tocar
     * el historial: queda una PendingRound hasta completar el revelado.
     * Espera al catálogo diferido (precargado en reposo: en la práctica
     * ya está) y si el chunk no carga NO genera con el catálogo vacío:
     * devuelve catalogError para que la UI avise y se pueda reintentar.
     */
    const runGameGeneration = useCallback(async (): Promise<{
        hydrationTimer: number;
        startsRevealing: boolean;
        catalogError?: boolean;
    }> => {
        if (generationInFlightRef.current) {
            return { hydrationTimer: 0, startsRevealing: false };
        }
        generationInFlightRef.current = true;
        // La actualización PWA no debe recargar en esta ventana:
        // la fase sigue en setup mientras el catálogo carga.
        try {
            window.dispatchEvent(new CustomEvent('entrevelo:generation', { detail: true }));
        } catch { /* sin window: nada */ }
        try {
            if (!await loadCategoryCatalog()) {
                return { hydrationTimer: 0, startsRevealing: false, catalogError: true };
            }
            // Estado fresco tras la espera: la mesa pudo tocar algo
            // mientras el chunk cargaba.
            const prev = stateRef.current;
            if (prev.players.length < 3) return { hydrationTimer: 0, startsRevealing: false };
            // Doble toque / doble invocación: si ya hay ronda en curso, no regenerar.
            if (prev.pendingRound && !prev.pendingRound.confirmed &&
                (prev.phase === 'revealing' || prev.phase === 'oracle' || prev.phase === 'architect')) {
                return { hydrationTimer: 0, startsRevealing: false };
            }

            const result = generateGameData({
                players: prev.players,
                impostorCount: prev.impostorCount,
                useHintMode: prev.settings.hintMode,
                useTrollMode: prev.settings.trollMode,
                useArchitectMode: prev.settings.architectMode,
                useOracleMode: prev.settings.oracleMode,
                useVanguardiaMode: prev.settings.vanguardiaMode,
                starterImpostorBias: prev.settings.starterImpostorBias,
                vanguardiaCompensation: prev.settings.vanguardiaCompensation,
                impostorRestMode: prev.settings.impostorRestMode,
                wordDifficulty: prev.settings.wordDifficulty,
                useNexusMode: prev.settings.nexusMode,
                useRenunciaMode: prev.settings.renunciaMode,
                useMagistradoMode: prev.settings.protocolMagistrado,
                magistradoMinPlayers: prev.settings.magistradoMinPlayers,
                useSifonMode: prev.settings.useSifonMode,
                usePrismaMode: prev.settings.usePrismaMode,
                usePrismaLiteMode: prev.settings.usePrismaLiteMode,
                selectedCats: prev.settings.selectedCategories,
                history: prev.history,
                debugOverrides: {
                    forceTroll: prev.debugState.forceTroll,
                    forceArchitect: prev.debugState.forceArchitect,
                    forceRenuncia: prev.debugState.forceRenuncia,
                    forceSifon: prev.debugState.forceSifon,
                    forcePrisma: prev.debugState.forcePrisma,
                    forcePrismaLite: prev.debugState.forcePrismaLite,
                    forceBreakProtocol: prev.debugState.forceBreakProtocol,
                    forceImpostorIds: prev.debugState.forceImpostorIds,
                },
                isPartyMode: prev.settings.partyMode,
                // Ronda Fiesta de la sesión (la que se está generando),
                // no el contador histórico: el bonus de Pandora de
                // fiesta tardía no debe estar activo al abrir la noche.
                partySessionRound: (prev.partyState.sessionPartyRounds ?? 0) + 1,
                memoryModeConfig: prev.settings.memoryModeConfig,
                categorySettings: {
                    repetitionAvoidance: prev.settings.categoryRepetitionAvoidance,
                    rareBoost: prev.settings.rareCategoryBoost,
                    rotationMode: prev.settings.rotationMode,
                    favorites: prev.settings.favoriteCategories || [],
                    explorerMode: prev.settings.explorerMode || false,
                },
            });

            const setupStart = prev.history.setupStartTime || Date.now();
            const setupDurationSeconds = Math.min((Date.now() - setupStart) / 1000, 900);

            let pendingRound: PendingRound = {
                ...result.pendingRound,
                setupDurationSeconds,
                roundStartTime: Date.now(),
            };
            if (result.isArchitectTriggered) {
                const options = generateArchitectOptions(
                    prev.settings.selectedCategories,
                    prev.history,
                    [result.wordPair.civ],
                    // Explorador: no ofrecer categorías ya jugadas en el
                    // ciclo. Rotación: tampoco la de la ronda siguiente.
                    [
                        ...(prev.settings.explorerMode ? (prev.history.explorerDeck || []) : []),
                        ...(prev.settings.rotationMode
                            ? [nextRotationCategory(
                                prev.settings.selectedCategories, prev.history,
                                prev.settings.favoriteCategories || [])].filter(
                                (c): c is string => !!c)
                            : []),
                    ],
                    result.pendingRound.wordDifficulty?.target ?? null
                );
                pendingRound = {
                    ...pendingRound,
                    architectOptions: options,
                    architectRegenCount: 0,
                    architectOfferedWords: options.map(o => o.wordPair.civ),
                };
            }

            // Empezar otra ronda cierra la anterior a efectos de
            // vista: su foto sellada cae antes de repartir. Si la
            // generación hubiera fallado (catálogo, mesa corta,
            // doble toque) no se llega aquí y la foto sigue.
            clearSealedPreview();

            setGameState({
                ...prev,
                // Sin fases previas (propuesta de Jose, 2026-12-15):
                // el Arquitecto es el primer jugador y el Oráculo va
                // previo al primer impostor con margen, así que ambos
                // deciden dentro de la carcasa de su carta en su turno
                // natural. El revelado empieza por el primer jugador
                // de setup y sigue ese orden sin excepciones. Las
                // fases 'architect'/'oracle' solo quedan para rondas
                // restauradas de versiones anteriores.
                phase: 'revealing',
                gameData: result.players,
                isTrollEvent: result.isTrollEvent,
                trollScenario: result.trollScenario,
                isArchitectRound: result.isArchitectTriggered,
                startingPlayer: result.designatedStarter,
                currentPlayerIndex: 0,
                pendingNextIndex: null,
                // Forzados Centinela de un solo uso: se consumen al
                // generar esta ronda y no quedan armados para la
                // siguiente partida real. roundWasForced deja constancia
                // para la progresión aunque la consola esté cerrada.
                debugState: {
                    ...clearedDebugForces(prev.debugState),
                    roundWasForced: hasArmedDebugForces(prev.debugState),
                },
                // El historial NO cambia al generar, salvo la marca
                // de sellado: empezar otra cierra la anterior.
                history: { ...prev.history, sealedRoundId: undefined },
                partyState: {
                    ...prev.partyState,
                    intensity: calculatePartyIntensity(
                        (prev.partyState.sessionPartyRounds ?? 0) + 1,
                        new Date(),
                        prev.settings.partyIntensity ?? 'auto'
                    ),
                },
                oracleSetup: result.oracleSetup,
                renunciaData: result.renunciaData,
                magistradoData: result.magistradoData,
                sifonData: result.sifonData,
                prismaData: result.prismaData,
                pendingRound,
            });

            return {
                hydrationTimer: 0,
                startsRevealing: true,
            };
        } finally {
            generationInFlightRef.current = false;
            try {
                window.dispatchEvent(new CustomEvent('entrevelo:generation', { detail: false }));
            } catch { /* sin window: nada */ }
        }
    }, [setGameState, clearSealedPreview]);

    const handleArchitectRegenerate = useCallback(() => {
        const prev = stateRef.current;
        const pending = prev.pendingRound;
        if (!pending || pending.architectRegenCount >= 3) return;
        const options = generateArchitectOptions(
            pending.selectedCategoryIds ?? prev.settings.selectedCategories,
            prev.history,
            [...pending.architectOfferedWords, pending.initialWordPair.civ],
            [
                ...(pending.explorerMode ? (prev.history.explorerDeck || []) : []),
                ...(pending.rotationMode
                    ? [nextRotationCategory(
                        pending.selectedCategoryIds ?? prev.settings.selectedCategories, prev.history,
                        prev.settings.favoriteCategories || [])].filter(
                        (c): c is string => !!c)
                    : []),
            ],
            pending.wordDifficulty?.target ?? null
        );
        setGameState({
            ...prev,
            pendingRound: {
                ...pending,
                architectOptions: options,
                architectRegenCount: pending.architectRegenCount + 1,
                architectOfferedWords: [
                    ...pending.architectOfferedWords,
                    ...options.map(o => o.wordPair.civ),
                ],
            },
        });
    }, [setGameState]);

    const handleArchitectConfirm = useCallback((
        selection: { categoryName: string; wordPair: CategoryData }
    ) => {
        const prev = stateRef.current;
        const pending = prev.pendingRound;
        if (!pending) return;
        const categoryId = resolveCategoryId(selection.categoryName, CATEGORY_ID_SET);
        if (!categoryId) return;
        // Solo vale una de las dos opciones ofrecidas en esta ronda:
        // una selección obsoleta (regeneradas las opciones) o
        // inventada no debe quemar una palabra no ofrecida ni
        // saltarse enfriamiento/dificultad. Se valida antes de
        // reclamar la clave para no bloquear la elección buena.
        const offered = pending.architectOptions ?? [];
        const isOffered = offered.some(option =>
            resolveCategoryId(option.categoryName, CATEGORY_ID_SET) === categoryId &&
            option.wordPair.civ === selection.wordPair.civ &&
            option.wordPair.imp === selection.wordPair.imp);
        if (!isOffered) return;
        if (!claimDecision(`arquitecto:${pending.id}`)) return;

        // Palabra finalmente elegida; la provisional no se quema.
        const gameData = applyWordToGameData(prev.gameData, categoryId, selection.wordPair, {
            hintMode: pending.hintMode,
            memoryModeConfig: pending.memoryModeConfig,
            oracleHint: pending.oracleHint,
            vanguardiaCompensation: pending.vanguardiaCompensation ?? prev.settings.vanguardiaCompensation,
            selectedCategoryIds: pending.selectedCategoryIds ?? prev.settings.selectedCategories,
        });

        let oracleSetup = prev.oracleSetup;
        if (oracleSetup) {
            // Las candidatas del Oráculo se regeneran con la palabra
            // elegida (también con 0 pistas: su carta se cerrará con
            // «continuar sin pista», sin opciones inventadas).
            const hints = shuffleArray(realHints(selection.wordPair)).slice(0, 3);
            oracleSetup = { ...oracleSetup, availableHints: hints, civilWord: selection.wordPair.civ };
        }

        setGameState({
            ...prev,
            gameData,
            oracleSetup,
            pendingRound: {
                ...pending,
                categoryId,
                wordPair: selection.wordPair,
                architectOptions: null,
                // El nivel registrado es el de la palabra elegida,
                // no el de la provisional descartada.
                wordDifficulty: pending.wordDifficulty
                    ? {
                        ...pending.wordDifficulty,
                        ...wordDifficultyOf(
                            CATEGORIES_DATA[categoryId] || [],
                            selection.wordPair,
                            globalHintFrequency(CATEGORIES_DATA)
                        ),
                    }
                    : pending.wordDifficulty,
            },
            // En el flujo actual el Arquitecto es el primer jugador
            // y confirma dentro de su carcasa: al desaparecer la
            // decisión ve su carta en el mismo marco y avanza como
            // cualquiera. En una ronda restaurada de la fase previa
            // antigua, el revelado empieza por el primer jugador (y
            // el Oráculo antiguo decide en su fase, como entonces).
            phase: prev.phase === 'architect'
                ? (oracleSetup ? 'oracle' : 'revealing')
                : prev.phase,
            currentPlayerIndex: prev.phase === 'architect'
                ? 0 : prev.currentPlayerIndex,
            pendingNextIndex: null,
        });
    }, [claimDecision, setGameState]);

    /** Aplica la pista del Oráculo a los impostores (una sola vez). */
    const applyOracleHint = useCallback((selectedHint: string): GameState | null => {
        const prev = stateRef.current;
        const pending = prev.pendingRound;
        if (!pending || pending.oracleHint) return null;
        // Solo pistas reales del par (o el centinela sin pista): una
        // opción inventada/corrupta no debe llegar al impostor ni
        // consumir la decisión.
        const validHints = realHints(pending.wordPair);
        if (validHints.length > 0
            ? !validHints.includes(selectedHint)
            : selectedHint !== 'Sin pista en esta categoría') return null;
        if (!claimDecision(`oraculo:${pending.id}`)) return null;
        // Extra de Vanguardia sorteada (no la primera del catálogo)
        // y solo con la compensación de segunda pista; con categoría
        // excluida el iniciador conserva su pista compartida.
        const extraHint = (pending.vanguardiaCompensation ?? prev.settings.vanguardiaCompensation) === 'excluded_category'
            ? undefined
            : pickOracleExtraHint(realHints(pending.wordPair), selectedHint);
        // Categoría sin pistas: el Oráculo solo continuó, no eligió
        // nada; marcar oracleChosen diría al impostor que su pista
        // fue elegida a mano cuando no había ninguna que elegir.
        const noRealHint = realHints(pending.wordPair).length === 0;
        const gameData = prev.gameData.map(p => {
            if (p.isImp) {
                const word = p.isVanguardia && extraHint
                    ? `PISTAS: ${selectedHint} | ${extraHint}`
                    : impostorHintWord(selectedHint);
                return {
                    ...p, word,
                    oracleChosen: !noRealHint,
                    oracleTriggered: !noRealHint,
                };
            }
            if (p.isOracle) return { ...p, oracleHintChosen: true };
            return p;
        });
        return {
            ...prev,
            gameData,
            pendingRound: { ...pending, oracleHint: selectedHint },
        };
    }, [claimDecision]);

    const handleOracleSelection = useCallback((selectedHint: string) => {
        const prev = stateRef.current;
        const next = applyOracleHint(selectedHint);
        if (!next) {
            // Ya elegida (p. ej. en su carta): solo avanzar de fase.
            if (prev.phase === 'oracle') {
                setGameState({ ...prev, phase: 'revealing', currentPlayerIndex: 0, pendingNextIndex: null, oracleSetup: undefined });
            }
            return;
        }
        // El revelado empieza siempre por el primer jugador de setup.
        setGameState({
            ...next,
            phase: 'revealing',
            currentPlayerIndex: 0,
            oracleSetup: undefined,
        });
    }, [applyOracleHint, setGameState]);

    /** Oráculo en su carta (hold/swipe): propaga sin reiniciar el índice. */
    const handleOracleConfirm = useCallback((hint: string) => {
        const next = applyOracleHint(hint);
        if (next) setGameState(next);
    }, [applyOracleHint, setGameState]);

    const handleRenunciaDecision = useCallback((decision: RenunciaDecision) => {
        const prev = stateRef.current;
        const pending = prev.pendingRound;
        if (!prev.renunciaData || !pending) return;
        if (!shouldApplyDecision(prev.renunciaData.decision, prev.renunciaData.candidatePlayerId, prev.renunciaData.candidatePlayerId)) return;
        if (!claimDecision(`renuncia:${pending.id}:${prev.renunciaData.candidatePlayerId}`)) return;

        const candidateRevealIndex = prev.gameData.findIndex(
            p => p.id === prev.renunciaData!.candidatePlayerId
        );
        const result = applyRenunciaDecision(
            decision,
            prev.gameData,
            prev.renunciaData,
            pending.wordPair,
            prev.history.playerStats,
            pending.hintMode,
            candidateRevealIndex,
            prev.gameData.find(p => p.isArchitect)?.id,
            prev.oracleSetup?.oraclePlayerId
        );
        // Reconciliar Nexus y memoria con los roles finales. El log y
        // las estadísticas se construyen al confirmar, no aquí.
        const withMemory = regenerateMemoryWords(
            result.updatedGameData,
            pending.categoryId,
            pending.wordPair,
            pending.memoryModeConfig,
            [prev.renunciaData.candidatePlayerId, result.updatedRenunciaData.transferredToId]
                .filter((id): id is string => !!id)
        );
        const gameData = recomputeNexusPartners(withMemory, pending.nexusMode);
        setGameState({
            ...prev,
            phase: 'revealing',
            gameData,
            renunciaData: result.updatedRenunciaData,
        });
    }, [claimDecision, setGameState]);

    const handleRenunciaRoleSeen = useCallback(() => {
        const prev = stateRef.current;
        if (!prev.renunciaData) return;
        setGameState({
            ...prev,
            renunciaData: { ...prev.renunciaData, hasSeenInitialRole: true },
        });
    }, [setGameState]);

    const handleSifonDecision = useCallback((decision: SifonDecision, expectedActivePlayerId: string) => {
        const prev = stateRef.current;
        const pending = prev.pendingRound;
        const activeId = expectedActivePlayerId;
        if (!prev.sifonData || !pending || !activeId) return;
        if (!shouldApplyDecision(prev.sifonData.decision, prev.sifonData.activePlayerId, activeId)) return;
        if (!claimDecision(`sifon:${pending.id}:${activeId}`)) return;
        const { updatedGameData, updatedSifonData } = applySifonDecision(
            decision,
            prev.gameData,
            prev.sifonData,
            pending.wordPair,
            activeId
        );
        setGameState({ ...prev, gameData: updatedGameData, sifonData: updatedSifonData });
    }, [claimDecision, setGameState]);

    const handlePrismaDecision = useCallback((decision: PrismaDecision, expectedActivePlayerId: string) => {
        const prev = stateRef.current;
        const pending = prev.pendingRound;
        const activeId = expectedActivePlayerId;
        if (!prev.prismaData || !pending || !activeId) return;
        if (!shouldApplyDecision(prev.prismaData.decision, prev.prismaData.activePlayerId, activeId)) return;
        if (!claimDecision(`prisma:${pending.id}:${activeId}`)) return;
        const { updatedGameData, updatedPrismaData } = applyPrismaDecision(
            decision,
            prev.gameData,
            prev.prismaData,
            pending.wordPair,
            prev.history.playerStats,
            prev.startingPlayer,
            prev.history.paranoiaLevel,
            prev.history.matchLogs.slice(0, 3),
            activeId
        );
        // Sin tocar estadísticas ni log: eso ocurre al confirmar.
        setGameState({ ...prev, gameData: updatedGameData, prismaData: updatedPrismaData });
    }, [claimDecision, setGameState]);

    /**
     * Único punto de confirmación: al completar el revelado. Idempotente.
     * Devuelve true si la ronda quedó confirmada (ahora o antes).
     */
    const confirmCurrentRound = useCallback((finalGameData?: GameState['gameData']): boolean => {
        const prev = stateRef.current;
        const pending = prev.pendingRound;
        if (!pending) return false;
        if (pending.confirmed) return true;
        const result = confirmRound(prev.history, pending, {
            gameData: finalGameData ?? prev.gameData,
            renunciaData: prev.renunciaData,
            sifonData: prev.sifonData,
            prismaData: prev.prismaData,
            magistradoData: prev.magistradoData,
        });
        // Vista previa histórica: sellar la foto ANTERIOR a esta
        // ronda antes de enseñar resultados, persistida en el acto
        // para sobrevivir a una recarga en el debate. Solo en
        // confirmación real: en un duplicado la foto capturaría el
        // estado ya actualizado y sellaría la fuga. La progresión
        // de disco es el respaldo; useProgression la sustituye por
        // la de memoria antes de evaluar.
        if (!result.alreadyConfirmed && result.log?.id === pending.id) {
            const preview = createSealedRoundPreview(
                pending.id,
                prev.history,
                prev.partyState.sessionPartyRounds ?? 0
            );
            // Si la foto no cabe, la marca sealedRoundId que viaja
            // dentro del historial (abajo) protege la recarga con
            // la presentación redactada: historial y visibilidad
            // se guardan como una unidad.
            saveSealedRoundPreview(preview);
            setSealedPreview(preview);
        }
        // Fiesta: rondas de sesión e hidratación real cada 5 rondas
        // Fiesta confirmadas. El bloqueo se ve al volver a setup
        // (SetupView) y no se puede saltar repitiendo desde
        // resultados (App.handleReplay).
        const sessionPartyRounds = prev.settings.partyMode
            ? (prev.partyState.sessionPartyRounds ?? 0) + 1
            : (prev.partyState.sessionPartyRounds ?? 0);
        const hydrationLocked = prev.settings.partyMode &&
            sessionPartyRounds % 5 === 0;
        // Debate neutro (lote A): copia de mesa sin palabra ni roles
        // para restaurar quién empieza/reloj/«Descifrar» si la app
        // se recarga en el debate. Solo en confirmación real: un
        // duplicado no reinicia el reloj. Si no cabe en disco, el
        // debate de esta sesión sigue igual y la foto sellada
        // protege la recarga como hasta ahora.
        if (!result.alreadyConfirmed && result.log?.id === pending.id) {
            const debate: NeutralDebateState = {
                roundId: pending.id,
                startingPlayer: prev.startingPlayer,
                players: prev.players.map(player => ({
                    id: player.id,
                    name: player.name,
                    ...(player.avatarIdx !== undefined
                        ? { avatarIdx: player.avatarIdx }
                        : {}),
                    ...(player.profileId ? { profileId: player.profileId } : {}),
                })),
                impostorCount: prev.impostorCount,
                clock: {
                    accumulatedSeconds: 0,
                    startedAt: Date.now(),
                    manuallyPaused: false,
                },
                displaySettings: debateDisplaySettingsOf(prev.settings),
                partySessionRounds: sessionPartyRounds,
                hydrationLocked,
                createdAt: Date.now(),
            };
            saveNeutralDebate(debate);
            setNeutralDebate(debate);
        }
        setGameState({
            ...prev,
            gameData: finalGameData ?? prev.gameData,
            history: result.alreadyConfirmed
                ? result.history
                : { ...result.history, sealedRoundId: pending.id },
            pendingRound: { ...pending, confirmed: true },
            pendingNextIndex: null,
            phase: 'results',
            partyState: {
                ...prev.partyState,
                sessionPartyRounds,
                isHydrationLocked: hydrationLocked,
            },
        });
        return true;
    }, [setGameState, setSealedPreview, setNeutralDebate]);

    /** Reloj del debate: pausar/reanudar actualiza la copia neutra
     *  para que recargar no pierda ni gane tiempo. Tras descifrar la
     *  copia ya se retiró de disco y no se resucita. */
    const updateDebateClock = useCallback((clock: DebateClockState) => {
        const current = neutralDebateRef.current;
        if (!current) return;
        if (current.clock.accumulatedSeconds === clock.accumulatedSeconds &&
            current.clock.startedAt === clock.startedAt &&
            current.clock.manuallyPaused === clock.manuallyPaused) return;
        const next = { ...current, clock };
        setNeutralDebate(next);
        if (isNeutralDebateCurrent(next, stateRef.current.history)) {
            saveNeutralDebate(next);
        }
    }, [setNeutralDebate]);

    /** Abandonar sin confirmar: no quema palabra ni mueve contadores.
     *  Salir tras confirmar tampoco desella la foto previa: solo
     *  descifrar o empezar otra ronda cierran la anterior. */
    const abandonRound = useCallback(() => {
        const prev = stateRef.current;
        // Si la copia en disco es de una versión futura o ilegible
        // sin respaldo, no es de esta ronda: queda intacta.
        removeStoredInProgressRound();
        setRestoredRound(null);
        // Salir del debate sin descifrar retira la copia neutra (no
        // resucita al reabrir) pero NO desella la foto previa: las
        // estadísticas visibles siguen siendo las anteriores.
        clearNeutralDebate();
        setNeutralDebate(null);
        setGameState({
            ...prev,
            phase: 'setup',
            gameData: [],
            currentPlayerIndex: 0,
            pendingNextIndex: null,
            pendingRound: null,
            oracleSetup: undefined,
            renunciaData: undefined,
            sifonData: undefined,
            prismaData: undefined,
            magistradoData: undefined,
            isArchitectRound: false,
            isTrollEvent: false,
            trollScenario: null,
            history: { ...prev.history, setupStartTime: Date.now() },
        });
    }, [setGameState, setRestoredRound, setNeutralDebate]);

    /**
     * Reanuda la ronda restaurada (tras la pantalla neutra anti-spoiler).
     * Espera al catálogo diferido: dentro de la ronda hay caminos que
     * leen pares (regenerar opciones del Arquitecto, memoria tras
     * Renuncia, opciones del Oráculo en su carta, exhaustión al
     * confirmar) y con el catálogo vacío degradarían o quemarían la
     * exhaustión de la categoría. Si el chunk no carga, no reanuda y
     * devuelve false: la pantalla neutra sigue y se puede reintentar.
     */
    const resumeRestoredRound = useCallback(async (): Promise<boolean> => {
        const round = restoredRoundRef.current;
        if (!round) return false;
        if (!await loadCategoryCatalog()) return false;
        // Descartada mientras el catálogo cargaba: no resucita.
        if (restoredRoundRef.current !== round) return false;
        const prev = stateRef.current;
        setRestoredRound(null);
        setGameState({
            ...prev,
            phase: round.phase,
            players: round.players,
            gameData: round.gameData,
            impostorCount: round.impostorCount,
            currentPlayerIndex: round.currentPlayerIndex,
            pendingNextIndex: round.pendingNextIndex ?? null,
            startingPlayer: round.startingPlayer,
            isTrollEvent: round.isTrollEvent,
            trollScenario: round.trollScenario,
            isArchitectRound: round.isArchitectRound,
            pendingRound: round.pendingRound,
            oracleSetup: round.oracleSetup,
            renunciaData: round.renunciaData,
            sifonData: round.sifonData,
            prismaData: round.prismaData,
            magistradoData: round.magistradoData,
        });
        return true;
    }, [setGameState, setRestoredRound]);

    const discardRestoredRound = useCallback(() => {
        // Solo se descarta la copia restaurada y legible que la mesa
        // está viendo; una protegida ni siquiera llega a diálogo.
        if (restoredRoundRef.current) removeStoredInProgressRound();
        setRestoredRound(null);
    }, [setRestoredRound]);

    const recordRoundDuration = useCallback((
        durationSeconds: number,
        roundId?: string
    ) => {
        const prev = stateRef.current;
        const pending = prev.pendingRound;
        // Solo rondas confirmadas, una vez por ronda. Tras recargar
        // en debate no hay pendingRound: vale el log confirmado si
        // es la ronda que se acaba de descifrar.
        const confirmedId = pending?.confirmed
            ? pending.id
            : roundId &&
                prev.history.matchLogs[0]?.id === roundId &&
                (prev.history.confirmedRoundIds || []).includes(roundId)
                ? roundId
                : null;
        if (!confirmedId) return;
        if (recordedDurationForRef.current === confirmedId) return;
        recordedDurationForRef.current = confirmedId;
        const cappedDuration = Math.min(Math.max(0, durationSeconds), 3600);
        const newDurations = [...(prev.history.lastRoundDurations || []), cappedDuration].slice(-3);
        // consecutiveNormalRounds ya se actualizó al confirmar la ronda
        // (confirmRound), no al descifrar: si el grupo vuelve a setup
        // sin descifrar, el contador de Pandora no queda desfasado.
        setGameState({
            ...prev,
            history: {
                ...prev.history,
                lastRoundDurations: newDurations,
                setupStartTime: Date.now(),
            },
        });
    }, [setGameState]);

    const setArchitectRegenCount = useCallback((_count: number) => {
        // Compatibilidad: el contador vive en pendingRound.
    }, []);

    // --- Presets de experiencia (Fase 3) ---
    const activeExperiencePreset = detectActivePreset(
        gameState.settings,
        gameState.impostorCount,
        gameState.players.length
    );

    const applyPreset = useCallback((presetId: ExperiencePresetId): string[] => {
        const prev = stateRef.current;
        const result = applyExperiencePreset(prev.settings, prev.impostorCount, presetId, {
            playerCount: prev.players.length,
            magistradoMinPlayers: prev.settings.magistradoMinPlayers,
            // Preferencia de accesibilidad: el preset no la resetea.
            memoryTimeMultiplier: prev.settings.memoryModeConfig.timeMultiplier,
            userCategoryIds: userCategories.map(c => c.id),
        });
        setGameState({
            ...prev,
            settings: sanitizeSettings(result.settings, DEFAULT_SETTINGS),
            impostorCount: clampImpostorCount(result.impostorCount, prev.players.length),
        });
        return result.changes;
    }, [setGameState, userCategories]);

    const undoPreset = useCallback((): string[] | null => {
        const prev = stateRef.current;
        const result = undoExperiencePreset(prev.settings, prev.impostorCount, prev.players.length);
        if (!result) return null;
        setGameState({
            ...prev,
            settings: sanitizeSettings(result.settings, DEFAULT_SETTINGS),
            impostorCount: clampImpostorCount(result.impostorCount, prev.players.length),
        });
        return result.changes;
    }, [setGameState]);

    // --- Categorías propias (Fase 3) ---
    const userCategoryContext = useCallback((editingId?: string) => ({
        canonicalNames: CANONICAL_NAMES,
        canonicalPairKeys: getCanonicalPairKeys(),
        existing: userCategoriesRef.current,
        editingId,
    }), []);

    /**
     * Crea o edita una categoría propia. Devuelve errores/avisos.
     * Espera al catálogo diferido para el aviso de par ya existente;
     * si el chunk no carga se sigue sin ese aviso (la unicidad de
     * nombre ya la garantiza el manifiesto): crear propias no debe
     * depender de descargar el catálogo canónico.
     */
    const upsertUserCategory = useCallback(async (
        input: UserCategoryInput,
        editingId?: string
    ): Promise<{
        ok: boolean; errors: string[]; warnings: string[]; id?: string;
        /** false: quedó en esta sesión, no en el dispositivo. */
        persisted?: boolean;
    }> => {
        await loadCategoryCatalog();
        const currentCategories = userCategoriesRef.current;
        const validation = validateUserCategory(input, userCategoryContext(editingId));
        if (!validation.value) {
            return { ok: false, errors: validation.errors, warnings: validation.warnings };
        }
        if (!editingId && currentCategories.length >= MAX_USER_CATEGORIES) {
            return {
                ok: false,
                errors: [`Ya tienes ${MAX_USER_CATEGORIES} categorías propias (el máximo).`],
                warnings: validation.warnings,
            };
        }
        const now = Date.now();
        let id = editingId;
        let nextCategories: UserCategory[];
        if (editingId) {
            nextCategories = currentCategories.map(c => c.id === editingId
                ? { ...c, name: validation.value!.name, pairs: validation.value!.pairs, updatedAt: now }
                : c);
        } else {
            id = createUserCategoryId(
                validation.value.name,
                new Set(currentCategories.map(c => c.id))
            );
            const created: UserCategory = {
                id: id as string,
                name: validation.value.name,
                pairs: validation.value.pairs,
                createdAt: now,
                updatedAt: now,
            };
            nextCategories = [...currentCategories, created];
        }
        // Guardado comprobado ANTES de anunciar éxito: si no cabe,
        // la categoría queda en esta sesión y el panel conserva el
        // borrador para reintentar o exportar, sin decir «creada»
        // como si estuviera en el dispositivo.
        const persisted = persistUserCategories(nextCategories);
        setUserCategories(nextCategories);
        if (!editingId) {
            // Si hay una selección parcial, la nueva categoría entra en
            // juego; con selección vacía ya entra (vacío = todas).
            const prev = stateRef.current;
            if (prev.settings.selectedCategories.length > 0 &&
                !prev.settings.selectedCategories.includes(id as string)) {
                setGameState({
                    ...prev,
                    settings: {
                        ...prev.settings,
                        selectedCategories: [...prev.settings.selectedCategories, id as string],
                    },
                });
            }
        }
        return { ok: true, errors: [], warnings: validation.warnings, id, persisted };
    }, [setGameState, setUserCategories, userCategoryContext]);

    const deleteUserCategory = useCallback((id: string): boolean => {
        const nextCategories = userCategoriesRef.current.filter(c => c.id !== id);
        const persisted = persistUserCategories(nextCategories);
        setUserCategories(nextCategories);
        // Los conjuntos se podan aquí, no en el efecto del selector:
        // ese efecto corre antes de re-registrar las propias y el ID
        // borrado aún figuraba como vivo (ver pruneCategoryPresets).
        setCategoryPresets(prev => pruneCategoryPresets(prev, id));
        const prev = stateRef.current;
        const refs = pruneCategoryReferences({
            selectedCategories: prev.settings.selectedCategories,
            favoriteCategories: prev.settings.favoriteCategories || [],
            explorerDeck: prev.history.explorerDeck || [],
            temporaryBlacklist: prev.history.temporaryBlacklist || {},
        }, id);
        setGameState({
            ...prev,
            settings: {
                ...prev.settings,
                selectedCategories: refs.selectedCategories,
                favoriteCategories: refs.favoriteCategories,
            },
            history: {
                ...prev.history,
                temporaryBlacklist: refs.temporaryBlacklist,
                explorerDeck: refs.explorerDeck,
            },
        });
        mirrorSealedHistory(history => {
            const previewRefs = pruneCategoryReferences({
                selectedCategories: [],
                favoriteCategories: [],
                explorerDeck: history.explorerDeck || [],
                temporaryBlacklist: history.temporaryBlacklist || {},
            }, id);
            return {
                ...history,
                temporaryBlacklist: previewRefs.temporaryBlacklist,
                explorerDeck: previewRefs.explorerDeck,
            };
        });
        return persisted;
    }, [setGameState, mirrorSealedHistory, setUserCategories]);

    const importUserCategories = useCallback(async (text: string) => {
        // Como al crear: aviso de pares duplicados con catálogo
        // cargado; sin chunk, la importación sigue igual.
        await loadCategoryCatalog();
        const parsed = parseUserCategoriesImport(text, userCategoryContext());
        // IDs que ya existían antes de importar (canónicas + propias
        // previas): distinguen selección completa de parcial.
        const existingCategoryIds = [...CATEGORY_ID_SET];
        const { categories, report } = mergeUserCategories(userCategoriesRef.current, parsed.inputs);
        let enteredSelection: string[] = [];
        let notSelectedSelection: string[] = [];
        let persisted = true;
        if (parsed.inputs.length > 0) {
            persisted = persistUserCategories(categories);
            setUserCategories(categories);
            // Importar no reescribe la selección (lote A): con una
            // parcial, lo nuevo queda sin seleccionar y lo fusionado
            // en una desmarcada sigue desmarcado; sin filtro entra
            // todo y con la completa explícita se mantiene «todas».
            const importedNames = new Set([
                ...report.created,
                ...report.mergedInto.map(m => m.name),
            ].map(name => normalizeCategoryKey(name)));
            const imported = categories.filter(c =>
                importedNames.has(normalizeCategoryKey(c.name)));
            const prev = stateRef.current;
            const plan = planImportSelection(
                prev.settings.selectedCategories,
                existingCategoryIds,
                imported
            );
            enteredSelection = plan.enteredSelection;
            notSelectedSelection = plan.notSelectedSelection;
            if (plan.nextSelected.length !== prev.settings.selectedCategories.length ||
                plan.nextSelected.some((id, i) =>
                    id !== prev.settings.selectedCategories[i])) {
                setGameState({
                    ...prev,
                    settings: {
                        ...prev.settings,
                        selectedCategories: plan.nextSelected,
                    },
                });
            }
        }
        return {
            report, errors: parsed.errors, warnings: parsed.warnings,
            persisted, enteredSelection, notSelectedSelection,
        };
    }, [setGameState, setUserCategories, userCategoryContext]);

    const exportUserCategoriesText = useCallback(
        (): string => exportUserCategories(userCategoriesRef.current),
        []
    );

    // --- Onboarding contextual (Fase 3) ---
    const markProtocolExplained = useCallback((protocolId: string) => {
        setOnboarding(prev => markProtocolSeen(prev, protocolId));
    }, []);

    const dismissIntro = useCallback(() => {
        setOnboarding(prev => markIntroSeen(prev));
    }, []);

    // Identidad estable: sin esto, `actions` era un objeto nuevo en
    // cada render y cualquier efecto/memo que dependiera de él (p. ej.
    // el avance de jugador en App) se re-ejecutaba sin motivo.
    const actions = useMemo(() => ({
        updateSettings,
        saveSettingsPreset,
        loadSettingsPreset,
        deleteSettingsPreset,
        addPlayer,
        removePlayer,
        cyclePlayerColor,
        saveToBank,
        deleteFromBank,
        toggleCategory,
        setCategories,
        toggleFavoriteCategory,
        blockCategoryTemporarily,
        toggleCollection,
        toggleAllCategories,
        runGameGeneration,
        handleArchitectConfirm,
        handleArchitectRegenerate,
        setArchitectRegenCount,
        handleOracleConfirm,
        handleOracleSelection,
        handleRenunciaDecision,
        handleRenunciaRoleSeen,
        handleSifonDecision,
        handlePrismaDecision,
        recordRoundDuration,
        confirmCurrentRound,
        updateDebateClock,
        abandonRound,
        resumeRestoredRound,
        discardRestoredRound,
        applyPreset,
        undoPreset,
        upsertUserCategory,
        deleteUserCategory,
        importUserCategories,
        exportUserCategoriesText,
        markProtocolExplained,
        dismissIntro,
        clearSealedPreview,
        attachSealedProgressions,
    }), [
        updateSettings, saveSettingsPreset, loadSettingsPreset,
        deleteSettingsPreset, addPlayer, removePlayer, cyclePlayerColor,
        saveToBank, deleteFromBank, toggleCategory, setCategories,
        toggleFavoriteCategory, blockCategoryTemporarily, toggleCollection,
        toggleAllCategories, runGameGeneration, handleArchitectConfirm,
        handleArchitectRegenerate, handleOracleConfirm, handleOracleSelection,
        handleRenunciaDecision, handleRenunciaRoleSeen, handleSifonDecision,
        handlePrismaDecision, recordRoundDuration, confirmCurrentRound,
        updateDebateClock, abandonRound, resumeRestoredRound, discardRestoredRound, applyPreset,
        undoPreset, upsertUserCategory, deleteUserCategory,
        importUserCategories, exportUserCategoriesText, markProtocolExplained,
        dismissIntro, clearSealedPreview, attachSealedProgressions,
    ]);

    return {
        gameState,
        sealedPreview,
        setGameState,
        savedPlayers,
        playerProfiles,
        settingsPresets,
        categoryPresets,
        setCategoryPresets,
        userCategories,
        onboarding,
        activeExperiencePreset,
        architectOptions,
        architectRegenCount,
        currentWordPair,
        restoredRound,
        neutralDebate,
        userCategoriesUnreliable,
        userCategoriesDroppedOnLoad,
        userCategoriesDroppedBackupFailed,
        actions,
    };
};
