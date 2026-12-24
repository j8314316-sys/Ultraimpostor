export interface SelectionTelemetry {
    playerId: string;
    playerName: string;
    baseWeight: number;
    paranoiaAdjustment: number;
    synergyPenalty: number;
    finalWeight: number;
    probabilityPercent: number;
}

export type RenunciaDecision = 'pending' | 'accept' | 'reject' | 'transfer';
export type SifonDecision = 'pending' | 'sifon' | 'silence' | 'integrity';
export type PrismaDecision = 'pending' | 'overload' | 'eclipse';

export interface ThemeConfig {
    name: string;
    bg: string;
    cardBg: string;
    accent: string;
    text: string;
    sub: string;
    radius: string;
    font: string;
    border: string;
    particleType: 'aura' | 'silk' | 'stardust' | 'foliage' | 'aurora' | 'goldleaf' | 'plankton' | 'ember' | 'circle' | 'binary' | 'rain' | 'none';
    blur?: string;
    shadow?: string;
    particleColor?: string | string[];
    particleCount?: number;
    particleSpeed?: number;
    pulseInterval?: number;
}

/** Fuente general de la interfaz, cambiable en Ajustes > Visual. */
export type UiFontId = 'sora' | 'manrope' | 'jakarta' | 'figtree' | 'inter';

/** Animación de reparto elegida (guía v1.0): cuatro temas o ninguna. */
export type ShuffleAnimationId = 'sealed' | 'orbit' | 'illusionist' | 'dossier' | 'none';

/** Animación de «Puede empezar X»: tres temas o ninguna (de fábrica). */
export type StarterAnimationId = 'veil' | 'spotlight' | 'seal' | 'none';

/** Esquema del modo Material Design (M3): automático sigue la luz del tema guardado. */
export type MaterialScheme = 'auto' | 'light' | 'dark';

export type ThemeName = 'aura' | 'luminous' | 'silk_soul' | 'nebula_dream' | 'crystal_garden' | 'aurora_borealis' | 'liquid_gold' | 'luminescent_ocean' | 'zen_sunset' | 'midnight' | 'bond' | 'turing' | 'solar' | 'illojuan' | 'obsidian' | 'cyber' | 'material' | 'zenith' | 'protocol' | 'ethereal' | 'terminal84' | 'soft' | 'noir' | 'paper' | 'space' | 'nightclub' | 'clean_dark' | 'clean_light' | 'oled';

export interface CuratedCollection {
    id: string;
    name: string;
    description: string;
    vibe: string;
    icon: string;
    categories: string[];
}

export interface Player {
    id: string;
    name: string;
    avatarIdx?: number;
    /**
     * ID estable de perfil entre sesiones (Fase 2): vincula al jugador
     * con su banco y sus estadísticas aunque cambie el nombre visible.
     * Ausente en datos antiguos; se migra desde el nombre normalizado.
     */
    profileId?: string;
}

/** Perfil del banco de jugadores: identidad estable entre sesiones. */
export interface PlayerProfile {
    profileId: string;
    name: string;
    avatarIdx?: number;
    createdAt: number;
    lastSeenAt: number;
}

/**
 * Probabilidad de que el iniciador sugerido (Vocalis) sea impostor
 * cuando Vanguardia está apagado (Jose, 2026-12-19). 'normal' es el
 * comportamiento de siempre: sorteo independiente del reparto, k/n.
 * El resto multiplica el peso de los impostores en el sorteo; si la
 * mesa conoce el ajuste, quién empieza dice algo sobre su rol.
 */
export type StarterImpostorBias = 'very_low' | 'low' | 'normal' | 'high' | 'very_high';

/** Compensación de Vanguardia al iniciador impostor (Jose, 2026-12-19). */
export type VanguardiaCompensation = 'second_hint' | 'excluded_category';

/**
 * Nivel de dificultad de una palabra para el impostor, clasificado
 * por terciles dentro de su categoría (utils/lexicon/wordDifficulty).
 */
export type WordDifficultyLevel = 'easy' | 'normal' | 'hard';

/**
 * Ajuste de dificultad de la palabra (Jose, 2026-12-19). 'normal'
 * es el comportamiento de siempre, sin ponderar, y el defecto de
 * fábrica; 'easy'/'hard' piden su tercil; 'auto' va cambiando el
 * objetivo a lo largo de las rondas sin asumir quién ganó.
 */
export type WordDifficultySetting = 'easy' | 'normal' | 'hard' | 'auto';

export type SocialRole = 'civil' | 'bartender' | 'vip' | 'alguacil' | 'bufon' | 'cronista' | 'anfitrion';

export interface GamePlayer extends Player {
    role: 'Impostor' | 'Civil';
    word: string;
    realWord: string;
    isImp: boolean;
    category: string;
    areScore: number;
    impostorProbability: number;
    /** Tiempo mirando la carta en MILISEGUNDOS (origen: Date.now en las cartas). La progresión lo convierte a segundos al consumirlo. */
    viewTime: number;
    isOracle?: boolean;
    isVanguardia?: boolean;
    /** Categoría a la que la palabra NO pertenece (compensación Vanguardia alternativa). */
    vanguardiaExcludedCategory?: string;
    oracleChosen?: boolean;
    oracleTriggered?: boolean;
    /** El Oráculo ya eligió pista (fase previa o en su carta): no re-preguntar. */
    oracleHintChosen?: boolean;
    partyRole?: SocialRole;
    isArchitect?: boolean;
    isAlcalde?: boolean;
    nexusPartners?: string[];
    isWitness?: boolean;
    hasRejectedImpRole?: boolean;
    wasTransferred?: boolean;
    memoryWords?: string[];
    memoryCorrectIndex?: number;
    // SIFÓN
    isSiphoner?: boolean;
    isSiphoned?: boolean;
    leakedSifonHints?: string[];
    // PRISMA
    prismaChoice?: PrismaDecision;
    leakedPrismaHints?: string[];
    // PANDORA v2.0
    isGlitchy?: boolean;
}

export type PartyIntensity = 'aperitivo' | 'hora_punta' | 'after_hours' | 'resaca';
/** Intensidad Fiesta: automática por rondas de sesión o manual. */
export type PartyIntensitySetting = 'auto' | PartyIntensity;
/** Frecuencia de mensajes periódicos Fiesta en setup. */
export type PartyMessageFrequency = 'off' | 'low' | 'normal' | 'high';

export interface InfinityVault {
    uid: string;
    metrics: {
        totalSessions: number;
        impostorRatio: number;
        civilStreak: number;
        totalImpostorWins: number;
        quarantineRounds: number;
        timesAsAlcalde?: number;
        alcaldeWinRate?: number;
        prismaActiveCount?: number;
        prismaOverloadCount?: number;
        prismaEclipseCount?: number;
        prismaEclipseWins?: number;
    };
    categoryDNA: Record<string, { timesAsImpostor: number; lastTimeAsImpostor: number; affinityScore: number }>;
    sequenceAnalytics: {
        lastImpostorPartners: string[];
        roleSequence: boolean[];
        averageWaitTime: number;
    };
}

export interface CategoryData {
    civ: string;
    imp: string;
    hints?: string[];
    hint?: string;
}

/**
 * Categoría creada por el usuario (Fase 3). ID estable con prefijo
 * `custom:` que no colisiona con los slugs canónicos y no cambia
 * aunque se renombre la categoría.
 */
export interface UserCategory {
    id: string;
    name: string;
    pairs: CategoryData[];
    createdAt: number;
    updatedAt: number;
}

/**
 * Registro acotado de una ronda CONFIRMADA para el resumen de la
 * noche (Fase 3). Solo se escribe en confirmRound: una ronda en
 * curso o abandonada nunca aparece aquí.
 */
export interface NightRoundRecord {
    id: string;
    timestamp: number;
    round: number;
    categoryId: string;
    categoryName: string;
    protocols: string[];
    word: string;
    impostors: string[];
    playersCount: number;
    isTroll: boolean;
}

/** Foto de la configuración que toca un preset de experiencia. */
export interface ExperienceConfigSnapshot {
    impostorCount: number;
    hintMode: boolean;
    trollMode: boolean;
    partyMode: boolean;
    architectMode: boolean;
    oracleMode: boolean;
    vanguardiaMode: boolean;
    nexusMode: boolean;
    passPhoneMode: boolean;
    shuffleEnabled: boolean;
    /** Estilo de reparto gobernado junto a shuffleEnabled. */
    shuffleAnimation?: ShuffleAnimationId;
    /** Animación de «Puede empezar X»; 'none' = como siempre. */
    starterAnimation?: StarterAnimationId;
    discreetRevealMode: boolean;
    selectedCategories: string[];
    renunciaMode: boolean;
    protocolMagistrado: boolean;
    magistradoMinPlayers: number;
    memoryModeConfig: MemoryModeConfig;
    categoryRepetitionAvoidance: 'none' | 'soft' | 'medium' | 'hard';
    rareCategoryBoost: boolean;
    rotationMode: boolean;
    explorerMode: boolean;
    allowReReveal: boolean;
    useSifonMode: boolean;
    usePrismaMode: boolean;
    usePrismaLiteMode: boolean;
    /** Mesa para la que se calculó el preset: si cambia, deja de ser exacto. */
    playerCount?: number;
    favoriteCategories?: string[];
    partyIntensity?: PartyIntensitySetting;
    partyMessageFrequency?: PartyMessageFrequency;
    partyAlcoholFree?: boolean;
    partyVoiceEnabled?: boolean;
    partySpeakerMode?: boolean;
    /** Quién empieza: el preset lo gobierna (Normal/segunda pista). */
    starterImpostorBias?: StarterImpostorBias;
    vanguardiaCompensation?: VanguardiaCompensation;
}

export interface OracleSetupData {
    oraclePlayerId: string;
    availableHints: string[];
    civilWord: string;
}

export interface RenunciaData {
    candidatePlayerId: string;
    originalImpostorIds: string[];
    decision: RenunciaDecision;
    timestamp: number;
    witnessPlayerId?: string;
    transferredToId?: string;
    hasSeenInitialRole?: boolean;
}

export interface SifonData {
    activePlayerId: string;
    decision: SifonDecision;
    leakedHints: string[];
    siphonedImpostorsIds: string[];
    timestamp?: number;
    /** Jugadores que eligieron integridad en la cascada (Fase 2). */
    integrityPlayerIds?: string[];
}

export interface PrismaData {
    activePlayerId: string;
    decision: PrismaDecision;
    leakedHints: string[];
    timestamp?: number;
    isLite?: boolean;
    witnessPlayerId?: string;
}

export interface MagistradoData {
    alcaldePlayerId: string;
    alcaldePlayerName: string;
    sessionStartTime: number;
    telemetry?: {
        wasRevealed: boolean;
    };
}

export interface MatchLog {
    id: string;
    timestamp: number;
    round: number;
    category: string;
    /** @deprecated La app no conoce el ganador (se decide en la vida real); no se escribe desde Fase 2 y se sanea al cargar. */
    winner?: 'civilians' | 'impostors';
    word: string;
    impostors: string[];
    civilians: string[];
    isTroll: boolean;
    trollScenario: string | null;
    paranoiaLevel: number;
    breakProtocol: string | null;
    architect: string | null;
    oracle?: string | null;
    leteoGrade?: 0 | 1 | 2 | 3;
    entropyLevel?: number;
    telemetry?: SelectionTelemetry[];
    affectsINFINITUM?: boolean;
    renunciaTriggered?: boolean;
    renunciaDecision?: RenunciaDecision;
    renunciaWitness?: string;
    renunciaTransferredTo?: string;
    /** ID canónico de la categoría finalmente jugada (Fase 2). */
    categoryId?: string;
    /** Palabra provisional descartada por el Arquitecto, si la hubo. */
    architectDiscardedWord?: string;
    oracleHint?: string;
    renunciaTelemetry?: {
        finalProbability: number;
        karmaBonus: number;
        sessionBonus: number;
        failureBonus: number;
        candidateStreak: number;
    };
    magistrado?: string;
    categorySelectionTelemetry?: {
        candidateCategories: string[];
        weights: Record<string, number>;
        finalProbabilities: Record<string, number>;
        selectionReason: string;
    };
    exhaustionWarning?: 'none' | 'medium' | 'high' | 'critical';
    categoryExhaustionRate?: number;
    sifonTriggered?: boolean;
    sifonDecision?: SifonDecision;
    sifonSiphoner?: string;
    sifonVictims?: string[];
    prismaTriggered?: boolean;
    prismaDecision?: PrismaDecision;
    prismaExposureCount?: number;
    prismaWitness?: string;
    /** Protocolos activos en ESTA ronda (XP por ronda actual, Fase 2). */
    protocols?: string[];
    /** Dificultad de la palabra jugada y objetivo que la pidió
     *  (alimenta el freno anti-racha del Automático; no dice nada
     *  del reparto, solo de la palabra). */
    wordDifficultyLevel?: WordDifficultyLevel;
    wordDifficultyTarget?: WordDifficultyLevel | null;
    wordDifficultySetting?: WordDifficultySetting;
    /** Quién jugó esta ronda en cuarentena INFINITUM (antes de decrementarla). */
    quarantinePlayerNames?: string[];
}

export type TrollScenario = 'espejo_total' | 'civil_solitario' | 'falsa_alarma';

export type MemoryDifficulty = 'easy' | 'normal' | 'hard' | 'extreme';

/**
 * Tiempo extra opt-in de Memoria (accesibilidad): multiplica los
 * segundos de la dificultad para quien lee más despacio o usa
 * lector de pantalla. Preferencia de la mesa, no de la dificultad:
 * cambiar de dificultad o aplicar un preset no la resetea.
 */
export type MemoryTimeMultiplier = 1 | 1.5 | 2;

export interface MemoryModeConfig {
    enabled: boolean;
    difficulty: MemoryDifficulty;
    displayTime: number;
    wordCount: number;
    highlightIntensity: number;
    timeMultiplier: MemoryTimeMultiplier;
}

export interface CategoryExhaustionData {
    usedWords: string[];
    totalWords: number;
    lastReset: number;
    cycleCount: number;
}

export interface CategoryUsageStats {
    totalTimesSelected: number;
    lastSelectedRound: number;
    averageWordsPerSelection: number;
    exhaustionRate: number;
}


/**
 * Ronda pendiente de confirmación (Fase 2, ronda transaccional).
 *
 * Generar una ronda NO confirma nada: ni estadísticas, ni historial,
 * ni exhaustión de palabra/categoría, ni log. Todo eso se aplica una
 * sola vez en `confirmRound` cuando el revelado se completa, con el
 * estado final tras las decisiones de protocolo (Renuncia, Sifón,
 * Prisma, Arquitecto, Oráculo). Abandonar antes no quema la palabra
 * ni mueve rachas, cuarentena o sesiones.
 */
export interface PendingRound {
    /** ID único de la ronda; clave de idempotencia de confirmación y XP. */
    id: string;
    /** Número de ronda propuesto (history.roundCounter + 1 al generar). */
    roundNumber: number;
    createdAt: number;
    /** Categoría/palabra vigentes (el Arquitecto puede cambiarlas). */
    categoryId: string;
    wordPair: CategoryData;
    /** Categoría/palabra provisionales al generar (para el log). */
    initialCategoryId: string;
    initialWordPair: CategoryData;
    isTrollEvent: boolean;
    trollScenario: TrollScenario | null;
    breakProtocol: string | null;
    leteoGrade: 0 | 1 | 2 | 3;
    entropyLevel: number;
    paranoiaLevel: number;
    /** Enfriamiento a aplicar al confirmar. */
    coolingDownRounds: number;
    designatedStarterId: string;
    designatedStarterName: string;
    architectId?: string;
    oracleId?: string;
    alcaldeId?: string;
    bartenderId?: string;
    /** IDs por rol social Fiesta, para anti-repetición al confirmar. */
    partyRoleIds?: Partial<Record<Exclude<SocialRole, 'civil'>, string[]>>;
    telemetry?: SelectionTelemetry[];
    renunciaTelemetry?: MatchLog['renunciaTelemetry'];
    categorySelectionTelemetry?: MatchLog['categorySelectionTelemetry'];
    /** Ajustes de la ronda que afectan a la confirmación. */
    nexusMode: boolean;
    hintMode: boolean;
    memoryModeConfig?: MemoryModeConfig;
    /** Compensación y selección vigentes al repartir: reanudar tras
     *  cambiar ajustes en otra pestaña no cambia el contrato. */
    vanguardiaCompensation?: VanguardiaCompensation;
    selectedCategoryIds?: string[];
    rotationMode: boolean;
    explorerMode: boolean;
    /** Avances de rotación/explorador a aplicar solo al confirmar. */
    rotationIndexAfter?: number;
    explorerDeckAfter?: string[];
    usedTrollHintsAfter?: string[];
    setupDurationSeconds?: number;
    roundStartTime: number;
    /** Opciones del Arquitecto ofrecidas (para restaurar tras recarga). */
    architectOptions?: [
        { categoryName: string; wordPair: CategoryData },
        { categoryName: string; wordPair: CategoryData }
    ] | null;
    architectRegenCount: number;
    /** Palabras ya ofrecidas al Arquitecto (no repetir al regenerar). */
    architectOfferedWords: string[];
    oracleHint?: string;
    /** Protocolos activos en esta ronda (para XP/log al confirmar). */
    protocols: string[];
    /** Dificultad pedida y nivel de la palabra vigente (el
     *  Arquitecto puede cambiar la palabra y con ella el nivel). */
    wordDifficulty?: {
        setting: WordDifficultySetting;
        target: WordDifficultyLevel | null;
        level: WordDifficultyLevel;
        score: number;
    };
    /** true tras confirmar: una ronda confirmada nunca se resucita. */
    confirmed: boolean;
}

export interface GameState {
    phase: 'setup' | 'revealing' | 'architect' | 'oracle' | 'discussion' | 'results';
    players: Player[];
    gameData: GamePlayer[];
    impostorCount: number;
    currentPlayerIndex: number;
    /** Siguiente jugador tras la puerta neutra, si el móvil está pasando. */
    pendingNextIndex?: number | null;
    startingPlayer: string;
    isTrollEvent: boolean;
    trollScenario: TrollScenario | null;
    isArchitectRound: boolean;
    history: {
        roundCounter: number;
        lastWords: string[];
        lastCategories: string[];
        globalWordUsage: Record<string, number>;
        categoryExhaustion?: Record<string, CategoryExhaustionData>;
        categoryUsageStats?: Record<string, CategoryUsageStats>;
        playerStats: Record<string, InfinityVault>;
        lastTrollRound: number;
        lastArchitectRound: number;
        /**
         * Palabras ofrecidas al Arquitecto y no elegidas en la última
         * ronda confirmada: excluidas una ronda de la selección, para
         * que si el antiguo Arquitecto es impostor no conozca la palabra.
         */
        architectCooldownWords?: string[];
        lastStartingPlayers: string[];
        lastBartenders: string[];
        /** Historial por rol social Fiesta (recencia, tope 10 por rol). */
        partyRoleHistory?: Partial<Record<Exclude<SocialRole, 'civil'>, string[]>>;
        pastImpostorIds: string[];
        paranoiaLevel: number;
        coolingDownRounds: number;
        lastBreakProtocol: string | null;
        matchLogs: MatchLog[];
        lastLeteoRound?: number;
        rotationIndex?: number;
        temporaryBlacklist?: Record<string, number>;
        explorerDeck?: string[];
        // PANDORA v2.0
        roundStartTime?: number;
        setupStartTime?: number;
        lastRoundDurations?: number[];
        lastSetupDuration?: number;
        consecutiveNormalRounds?: number;
        usedTrollHints?: string[];
        /** IDs de rondas ya confirmadas (idempotencia, tope 200). */
        confirmedRoundIds?: string[];
        /** Rondas confirmadas de la noche actual (resumen, tope 60). */
        nightRounds?: NightRoundRecord[];
        /** Total real de rondas de la noche, aparte del cap de registros. */
        nightRoundsTotal?: number;
        /**
         * Última ronda confirmada aún sin descifrar. Viaja DENTRO del
         * historial para que historial y visibilidad se guarden como
         * una unidad: si la foto previa no se pudo persistir, esta
         * marca permite redactar la presentación al recargar en vez
         * de enseñar los derivados de la ronda secreta.
         */
        sealedRoundId?: string;
    };
    settings: {
        hintMode: boolean;
        trollMode: boolean;
        partyMode: boolean;
        /** Fiesta fase 2: intensidad automática o manual. */
        partyIntensity: PartyIntensitySetting;
        /** Fiesta fase 2: mensajes periódicos en setup. */
        partyMessageFrequency: PartyMessageFrequency;
        /** Fiesta fase 2: retos sociales sin alcohol. */
        partyAlcoholFree: boolean;
        /** Fiesta fase 2: voz de mensajes (opt-in, además exige sonido). */
        partyVoiceEnabled: boolean;
        /** Fiesta fase 3: mensajes a pantalla grande en momentos seguros. */
        partySpeakerMode: boolean;
        architectMode: boolean;
        oracleMode: boolean;
        vanguardiaMode: boolean;
        /** Sesgo del iniciador impostor sin Vanguardia (defecto: normal). */
        starterImpostorBias: StarterImpostorBias;
        /** Compensación Vanguardia: segunda pista o categoría excluida. */
        vanguardiaCompensation: VanguardiaCompensation;
        /** Descanso de impostores: menos probabilidad de repetir si
         *  fue impostor en las últimas 2 rondas (defecto: apagado). */
        impostorRestMode?: boolean;
        /** Dificultad de la palabra para el impostor (defecto:
         *  normal = como siempre, sin ponderar). */
        wordDifficulty?: WordDifficultySetting;
        nexusMode: boolean;
        passPhoneMode: boolean;
        shuffleEnabled: boolean;
        /** Tema de la animación de reparto; 'none' = sin animación.
         *  shuffleEnabled se conserva como espejo para el modo ligero. */
        shuffleAnimation?: ShuffleAnimationId;
        starterAnimation?: StarterAnimationId;
        impostorEffects: boolean;
        revealMethod: 'hold' | 'swipe';
        swipeSensitivity: 'low' | 'medium' | 'high';
        holdRevealSpeed: 'low' | 'medium' | 'high';
        hapticFeedback: boolean;
        soundEnabled: boolean;
        /** Modo discreto: color/vibración/efectos idénticos para todos los roles al revelar (defecto: activado) */
        discreetRevealMode: boolean;
        selectedCategories: string[];
        renunciaMode: boolean;
        protocolMagistrado: boolean;
        magistradoMinPlayers: number;
        memoryModeConfig: MemoryModeConfig;
        categoryRepetitionAvoidance: 'none' | 'soft' | 'medium' | 'hard';
        rareCategoryBoost: boolean;
        rotationMode?: boolean;
        favoriteCategories?: string[];
        explorerMode?: boolean;
        /** Permite revisar la carta en pantalla de resultados */
        allowReReveal: boolean;
        /** Reposo de la pantalla del reloj: atenuado y anti-quemado
         *  tras 60 s sin tocar (defecto: activado). */
        clockRestEnabled?: boolean;
        /** Modo rendimiento optimizado para hardware mid-range (e.g. OnePlus 9). Espejo de performancePreference==='on' por compatibilidad. */
        performanceMode: boolean;
        /** Fase 4: 'auto' mide fps y activa el modo ligero si hace falta; 'on' siempre ligero; 'off' nunca. */
        performancePreference?: 'auto' | 'on' | 'off';
        /** Fase 4: texto más grande (accesibilidad). */
        largeText?: boolean;
        /** Fase 4: contraste reforzado de textos atenuados. */
        highContrast?: boolean;
        /** Fuente general de la interfaz (Sora de fábrica). Los temas
         *  con fuente propia la conservan en títulos y cartas. */
        uiFont?: UiFontId;
        /** Modo Material Design (M3): capa de diseño completa sobre la app. Por defecto desactivado; al apagarlo vuelve el tema y la fuente guardados. */
        materialDesign?: boolean;
        /** Esquema M3: automático, claro u oscuro. */
        materialScheme?: MaterialScheme;
        /** Protocolo SIFÓN: dilema del prisionero asimétrico entre impostores */
        useSifonMode: boolean;
        /** Protocolo PRISMA: dilema del infiltrado solitario */
        usePrismaMode: boolean;
        /** Protocolo PRISMA LITE: igual pero filtra a 1 aleatorio */
        usePrismaLiteMode: boolean;
        /** Modo layout organizado por pestañas inferiores (estilo iOS) */
        useTabbedLayout: boolean;
        /** Silenciar popups de subida de nivel y desbloqueos */
        disableUnlockPopups: boolean;
        /** Preset de experiencia aplicado (Fase 3); null = personalizado. */
        experiencePresetId?: string | null;
        /** Configuración anterior al preset, para deshacer. */
        experiencePresetBackup?: ExperienceConfigSnapshot | null;
        /** Configuración exacta que dejó el preset (detectar «tocado»). */
        experiencePresetApplied?: ExperienceConfigSnapshot | null;
    };
    debugState: {
        isEnabled: boolean;
        forceTroll: TrollScenario | null;
        forceArchitect: boolean;
        forceRenuncia?: boolean;
        forceSifon?: boolean;
        forcePrisma?: boolean;
        forcePrismaLite?: boolean;
        forceBreakProtocol?: 'pandora' | 'mirror' | 'blind' | 'leteo' | null;
        /** Impostores forzados para la siguiente ronda (ids, un solo uso). */
        forceImpostorIds?: string[];
        /**
         * La ronda en curso se generó con forzados armados: la
         * progresión la cuenta como debug aunque la consola se
         * cerrara antes de empezar. Se recalcula en cada generación.
         */
        roundWasForced?: boolean;
        easterEggUnlocked?: boolean;
    };
    partyState: {
        intensity: PartyIntensity;
        consecutiveHardcoreRounds: number;
        isHydrationLocked: boolean;
        /** Rondas Fiesta confirmadas en esta sesión (intensidad e hidratación). */
        sessionPartyRounds?: number;
    };
    theme: ThemeName;
    oracleSetup?: OracleSetupData;
    /** Ronda en curso sin confirmar (null en setup o tras confirmar y salir). */
    pendingRound?: PendingRound | null;
    renunciaData?: RenunciaData;
    sifonData?: SifonData;
    magistradoData?: MagistradoData;
    prismaData?: PrismaData;
}

export interface CategoryPreset {
    id: string;
    name: string;
    emoji: string;
    categories: string[];
    createdAt: number;
}

export interface SettingsPreset {
    id: string;
    name: string;
    settings: GameState['settings'];
    createdAt: number;
}

// ============================================================
// PROGRESSION SYSTEM
// ============================================================

export type ProgressionEra = 'base' | 'prestidigitacion' | 'prestidigitacion_elite' | 'supremo';
export type MedalTier = 'locked' | 'bronze' | 'silver' | 'gold';

export interface XPLogEntry {
    round: number;
    amount: number;
    reason: string;
    timestamp: number;
}

export interface RankDefinition {
    title: string;
    subtitle: string;
    era: string;
    color: string;
    icon: string;
    glow?: boolean;
    special?: string; // 'shimmer' | 'aurora' | 'pulse' | 'rainbow' | 'iridescent' | 'holographic'
}

export interface PlayerProgression {
    uid: string;
    /** Nombre visible con acentos/mayúsculas (uid va normalizado). */
    displayName?: string;
    xp: number;
    totalXpAllTime: number;
    level: number;
    era: ProgressionEra;
    prestigeCount: number;
    rank: RankDefinition;
    medals: Record<string, MedalTier>;
    trophies: string[];
    collectibles: string[];
    supremoTitle?: string;
    legacyPoints?: number;
    /** Rondas cuya XP ya se aplicó a este perfil (idempotencia, tope 200). */
    appliedRoundIds?: string[];
    firstSeenAt: number;
    lastSeenAt: number;
    xpLog: XPLogEntry[];
    counters: ProgressionCounters;
}

export interface ProgressionCounters {
    // A — Presencia
    consecutiveRoundsInSession: number;
    sessionsPlayed: number;
    timesFirstInList: number;
    timesLastReveal: number;
    sameGroupStreakCount: number;
    lastGroupHash: string;
    fastRevealCount: number;
    slowRevealCount: number;
    timesNotStarter: number;
    timesStarter: number;
    protocolsSeenDistinct: string[];
    explorerModeCount: number;
    // B — Impostor
    impStreakCurrent: number;
    impStreakMax: number;
    coImpostorPairs: Record<string, number>;
    renunciaActorCount: number;
    renunciaAcceptCount: number;
    renunciaRejectCount: number;
    renunciaWitnessCount: number;
    renunciaTransferReceivedCount: number;
    sifonInitiatorCount: number;
    sifonVictimCount: number;
    sifonSilenceVictimCount: number;
    impWithParanoiaGt7Count: number;
    impFastRevealCount: number;
    impSlowRevealCount: number;
    // C — Civil
    oracleCount: number;
    oracleConfirmedCount: number;
    vanguardiaCount: number;
    architectCount: number;
    alcaldeCount: number;
    memoryModeCount: number;
    memoryHardCount: number;
    nexusActiveCount: number;
    civilInTrollCount: number;
    civilFastRevealCount: number;
    // D — Categorías
    categoryRoundCounts: Record<string, number>;
    distinctCategoriesPlayed: string[];
    distinctCategoriesInSession: string[];
    exhaustionCriticalCount: number;
    repeatedWordCount: number;
    // E — Eventos
    trollEventCount: number;
    trollEspejoCount: number;
    trollCivilSolitarioCount: number;
    trollFalseAlarmCount: number;
    highEntropyCount: number;
    highParanoiaCount: number;
    quarantineCount: number;
    roundsWithoutQuarantine: number;
    partyModeCount: number;
    partyAfterHoursCount: number;
    partyResacaCount: number;
    hydrationLockedCount: number;
    debugModeCount: number;
    leteoGrade3Count: number;
    konamiActivated: boolean;
    nightRoundCount: number;
    morningRoundCount: number;
    themeRoundCounts: Record<string, number>;
    soloImpostorWithNPlayers: number[];
    tripleImpostorCount: number;
    simultaneousProtocolsMax: number;
    prismaChoiceCount: number;
    totalViewTimeSeconds: number;
    viewTimesLast10: number[];
    normalSuspicionStreakCount: number;
    slowSuspicionCount: number;
    fastSuspicionCount: number;
    sameGroupExact15Count: number;
    rotationCompleteCount: number;
    roundsWithDebugOff: number;
    impAsKonamiCount: number;
    maxPlayersInRound: number;
    roundsInDay: number;
    completedCollectionIds: string[];
    favoriteCategoryMaxCount: number;
    diversityInSessionMax: number;
    // F — Sesión/día e integridad (Fase 2)
    /** ID de la sesión (arranque) en la que se contó por última vez. */
    lastSessionId: string;
    /** Día natural local (YYYY-MM-DD) del último conteo diario. */
    lastDayKey: string;
    maxRoundsInDay: number;
    civilStreakMax: number;
    sifonIntegrityCount: number;
    sifonSilenceCount: number;
    prismaOverloadCount: number;
    prismaEclipseCount: number;
}

export interface ProgressionUnlockEvent {
    type: 'medal_upgrade' | 'trophy' | 'collectible' | 'set_complete' | 'level_up' | 'rank_up' | 'prestige';
    id: string;
    name: string;
    description?: string;
    /** Destinatario; campo propio (un nombre con «: » rompía el prefijo). */
    playerName?: string;
    xpGained: number;
    tier?: MedalTier;
    icon?: string;
    color?: string;
}
