/**
 * Persistencia versionada y saneada (Fase 2).
 *
 * - Cada almacén se guarda en un sobre { schemaVersion, savedAt, data }
 *   bajo la MISMA clave de siempre (impostor_*): los datos antiguos sin
 *   sobre se leen como formato legado y se migran al guardar.
 * - Al parsear se valida y sanea cada almacén (tipos, rangos, NaN e
 *   undefined → defaults), incluidas las referencias a categorías, que
 *   migran de nombre visible antiguo a ID canónico sin perder
 *   favoritos, bloqueos ni selección.
 * - JSON corrupto NO sobrescribe la progresión: la clave corrupta se
 *   respalda como `<clave>.corrupt-<ts>` (máx. 3 respaldos por clave) y
 *   se arranca con defaults sin tocar los demás almacenes.
 * - Errores de cuota al guardar: poda progresiva y reintento; si aun
 *   así falla, se avisa con un evento no bloqueante
 *   (`entrevelo:storage-warning`) en vez de romper la partida.
 *
 * Topes de crecimiento (poda al cargar y al confirmar):
 * matchLogs 100, confirmedRoundIds 200, xpLog 50/perfil,
 * appliedRoundIds 200/perfil, globalWordUsage 1500 entradas,
 * lastWords 15, lastCategories 5, roleSequence 20, pastImpostorIds 20,
 * perfiles del banco 200, presets 50, respaldos corruptos 3/clave.
 */
import {
    ExperienceConfigSnapshot,
    GamePlayer,
    GameState,
    InfinityVault,
    MatchLog,
    NightRoundRecord,
    PendingRound,
    Player,
    PlayerProfile,
    PlayerProgression,
    SettingsPreset,
} from '../types';
import {
    CATEGORIES_DATA,
    CATEGORY_ID_SET,
    canonicalCategoryCivCount,
    isCategoryCatalogLoaded,
    isCustomCategoryId,
} from '../categories';
import { migrateLegacyCiv, resolveCategoryId, resolveCategoryIds } from './categoryId';
import {
    createPlayerId,
    normalizePlayerName,
    ownValue,
    rekeyByNormalizedName,
    sanitizePlayers,
    setOwnProperty,
    statsKeyForName,
    stripTextControls,
} from './identity';
import { HISTORY_CAPS } from './roundTransaction';
// Solo IDs (manifiesto ligero): las definiciones completas de
// medallas/trofeos/coleccionables no hacen falta para sanear y
// arrastraban el chunk de progresión a la cadena de arranque.
import {
    COLLECTIBLE_IDS,
    MEDAL_IDS,
    SET_IDS,
    TROPHY_IDS,
} from './progressionManifest';
import { calculateLevel, getRank } from './progression/xpCurves';
import { trimCategorySelectionTelemetry } from './lexicon/wordSelection';
import { sortNightRecords } from './nightSummary';

export const SCHEMA_VERSION = 2;
export const MAX_CORRUPT_BACKUPS = 3;
export const MAX_PROFILES = 200;
export const MAX_PRESETS = 50;
export const MAX_XP_LOG = 50;
/** Tope de perfiles de progresión (poda por lastSeenAt). */
export const MAX_PROGRESSION_PROFILES = 200;
export const MAX_APPLIED_ROUND_IDS = 200;

export interface StorageLike {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
    key?(index: number): string | null;
    readonly length?: number;
}

const defaultStorage = (): StorageLike | null => {
    try {
        return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
        return null;
    }
};

// ---------------------------------------------------------------------------
// Primitivas de saneado
// ---------------------------------------------------------------------------

export const asRecord = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown>
        : {};

export const asNumber = (value: unknown, fallback = 0, min = -Infinity, max = Infinity): number => {
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
};

export const asInt = (value: unknown, fallback = 0, min = -Infinity, max = Infinity): number =>
    Math.round(asNumber(value, fallback, min, max));

export const asBool = (value: unknown, fallback = false): boolean =>
    typeof value === 'boolean' ? value : fallback;

export const asString = (value: unknown, fallback = ''): string =>
    typeof value === 'string' ? value : fallback;

export const asStringArray = (value: unknown, cap = 500): string[] =>
    Array.isArray(value)
        ? value.filter((v): v is string => typeof v === 'string').slice(0, cap)
        : [];

/** Lista que crece añadiendo al final: el tope conserva lo RECIENTE. */
const asRecentStringArray = (value: unknown, cap: number): string[] =>
    Array.isArray(value)
        ? value.filter((v): v is string => typeof v === 'string').slice(-cap)
        : [];

const asEnum = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
    typeof value === 'string' && (allowed as readonly string[]).includes(value)
        ? value as T
        : fallback;

// ---------------------------------------------------------------------------
// Sobre versionado + respaldo de corruptos + cuota
// ---------------------------------------------------------------------------

export interface LoadResult<T> {
    data: T | null;
    /** true si había datos corruptos y se respaldaron. */
    recoveredFromCorrupt: boolean;
    /** Versión detectada (1 = legado sin sobre). */
    fromVersion: number;
    /**
     * true si el sobre es de una versión FUTURA (app más nueva que
     * esta): no se interpreta ni se toca; se arranca en memoria y
     * saveVersioned se niega a sobrescribir esa clave.
     */
    futureVersion?: boolean;
}

const pruneCorruptBackups = (storage: StorageLike, key: string): void => {
    if (typeof storage.key !== 'function' || typeof storage.length !== 'number') return;
    const prefix = `${key}.corrupt-`;
    const backups: string[] = [];
    for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && k.startsWith(prefix)) backups.push(k);
    }
    backups.sort();
    while (backups.length > MAX_CORRUPT_BACKUPS) {
        const oldest = backups.shift();
        if (oldest) storage.removeItem(oldest);
    }
};

/** Respalda el contenido corrupto de una clave (acotado) y la retira. */
export const backupCorruptValue = (
    storage: StorageLike,
    key: string,
    raw: string,
    now = Date.now()
): string | null => {
    const backupKey = `${key}.corrupt-${now}`;
    try {
        storage.setItem(backupKey, raw);
        pruneCorruptBackups(storage, key);
        return backupKey;
    } catch {
        return null;
    }
};

export const loadVersioned = <T>(
    key: string,
    storage: StorageLike | null = defaultStorage()
): LoadResult<T> => {
    if (!storage) return { data: null, recoveredFromCorrupt: false, fromVersion: SCHEMA_VERSION };
    let raw: string | null = null;
    try {
        raw = storage.getItem(key);
    } catch {
        return { data: null, recoveredFromCorrupt: false, fromVersion: SCHEMA_VERSION };
    }
    if (raw === null || raw === '') {
        return { data: null, recoveredFromCorrupt: false, fromVersion: SCHEMA_VERSION };
    }
    try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && 'schemaVersion' in parsed) {
            // Versión exacta, sin redondear: un 2.5 futuro no es un 2.
            // Y futura aunque el sobre no traiga `data` (una versión
            // nueva podría cambiar la forma del sobre): no se
            // interpreta con reglas viejas ni se sobrescribe.
            const version = Number(parsed.schemaVersion);
            if (Number.isFinite(version) && version > SCHEMA_VERSION) {
                return { data: null, recoveredFromCorrupt: false, fromVersion: version, futureVersion: true };
            }
            if ('data' in parsed) {
                return {
                    data: parsed.data as T,
                    recoveredFromCorrupt: false,
                    fromVersion: Number.isFinite(version) ? Math.max(1, Math.floor(version)) : 1,
                };
            }
        }
        // Formato legado (sin sobre): se acepta y se migra al guardar.
        return { data: parsed as T, recoveredFromCorrupt: false, fromVersion: 1 };
    } catch {
        // Solo se retira el original si el respaldo salió bien; si el
        // respaldo falla (cuota), el corrupto se queda donde estaba
        // en vez de perderlo para siempre.
        const backupKey = backupCorruptValue(storage, key, raw);
        if (backupKey) {
            try { storage.removeItem(key); } catch { /* sin más */ }
        }
        return { data: null, recoveredFromCorrupt: true, fromVersion: 1 };
    }
};

export interface SaveResult {
    ok: boolean;
    pruned: boolean;
    /** true si se rechazó guardar sobre datos de versión futura. */
    blockedFutureVersion?: boolean;
    /**
     * true si se rechazó guardar porque el almacén de categorías
     * propias no se pudo cargar (corrupto o de versión futura) y
     * este guardado podaría para siempre las referencias `custom:`
     * que el saneado en memoria ya descartó como desconocidas.
     */
    blockedCustomReferences?: boolean;
}

/**
 * ¿La carga del almacén de categorías propias es fiable? Si vino
 * corrupta (respaldada), de una versión futura o con una forma que
 * no es la lista esperada, las propias no se registran y el saneado
 * de los demás almacenes (ajustes, presets, conjuntos, historial)
 * poda sus referencias `custom:` en memoria. Guardar esos almacenes
 * haría la poda permanente aunque el almacén de propias quedara
 * intacto/respaldado: quien carga debe propagar esta bandera y
 * bloquear esos guardados durante la sesión (la progresión no lo
 * necesita: ya conserva las referencias `custom:` sin registrar).
 */
export const userCategoriesLoadIsUnreliable = (
    result: LoadResult<unknown>
): boolean =>
    result.futureVersion === true ||
    result.recoveredFromCorrupt ||
    (result.data !== null && !Array.isArray(result.data));

/**
 * Versión del sobre actualmente guardado en una clave (null si no hay).
 * El sobre se serializa siempre con schemaVersion como primera clave,
 * así que basta leer el prefijo: parsear el historial entero en cada
 * guardado (saveVersioned se llama en cada cambio de estado) era el
 * coste dominante de persistencia en mesas con mucho historial.
 * Sin prefijo de sobre es formato legado (versión 1).
 */
const storedSchemaVersion = (storage: StorageLike, key: string): number | null => {
    try {
        const raw = storage.getItem(key);
        if (!raw) return null;
        const match = /^\s*\{\s*"schemaVersion"\s*:\s*(\d+(?:\.\d+)?)/.exec(raw.slice(0, 64));
        if (match) return Number(match[1]);
        // Sobre con otro orden de claves (no lo escribimos nosotros):
        // si menciona schemaVersion hay que parsear a cualquier
        // tamaño; asumir legado v1 podría pisar datos de una
        // versión futura con el sobre reordenado.
        if (raw.includes('"schemaVersion"')) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object' && 'schemaVersion' in parsed) {
                const version = Number(parsed.schemaVersion);
                return Number.isFinite(version) ? version : 1;
            }
        }
        return 1;
    } catch {
        return null;
    }
};

const isQuotaError = (e: unknown): boolean =>
    e instanceof Error && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED');

const notifyStorageWarning = (key: string): void => {
    try {
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('entrevelo:storage-warning', { detail: { key } }));
        }
    } catch { /* aviso no bloqueante */ }
};

/**
 * Guarda con sobre versionado. Ante cuota, aplica `prune` en niveles
 * crecientes (1, 2, 3) y reintenta; nunca lanza.
 */
export const saveVersioned = <T>(
    key: string,
    data: T,
    options: {
        storage?: StorageLike | null;
        prune?: (data: T, level: number) => T;
        /**
         * true cuando las categorías propias no se pudieron cargar:
         * no guardar, porque el dato en memoria ya viene con las
         * referencias `custom:` podadas y escribirlo las perdería
         * en disco (ver userCategoriesLoadIsUnreliable).
         */
        protectCustomReferences?: boolean;
    } = {}
): SaveResult => {
    if (options.protectCustomReferences) {
        return { ok: false, pruned: false, blockedCustomReferences: true };
    }
    const storage = options.storage === undefined ? defaultStorage() : options.storage;
    if (!storage) return { ok: false, pruned: false };
    // Nunca pisar datos escritos por una versión más nueva de la app.
    const existingVersion = storedSchemaVersion(storage, key);
    if (existingVersion !== null && existingVersion > SCHEMA_VERSION) {
        return { ok: false, pruned: false, blockedFutureVersion: true };
    }
    const serialize = (value: T) => JSON.stringify({
        schemaVersion: SCHEMA_VERSION,
        savedAt: Date.now(),
        data: value,
    });
    // El dato se serializa una sola vez: sirve para comparar con lo
    // guardado y, si cambió, para construir el sobre sin volver a
    // stringificar el historial entero.
    let dataText: string | null = null;
    try { dataText = JSON.stringify(data); } catch { dataText = null; }
    const serializeDataText = () => dataText === null
        ? serialize(data)
        : `{"schemaVersion":${SCHEMA_VERSION},"savedAt":${Date.now()},"data":${dataText}}`;
    // Sin cambios, sin escritura: al montar, los efectos de
    // persistencia re-guardaban todo (historial incluido) aunque el
    // dato en disco ya era idéntico. El sobre lo escribimos siempre
    // con este orden de claves, así que el dato guardado se puede
    // comparar como texto sin parsear el historial entero.
    try {
        const raw = storage.getItem(key);
        const match = raw && /^\{"schemaVersion":\d+,"savedAt":\d+,"data":/.exec(raw);
        if (match && raw.endsWith('}') && dataText !== null &&
            raw.slice(match[0].length, -1) === dataText) {
            return { ok: true, pruned: false };
        }
    } catch { /* si no se puede comparar, se guarda como siempre */ }
    try {
        storage.setItem(key, serializeDataText());
        return { ok: true, pruned: false };
    } catch (e) {
        if (!isQuotaError(e) || !options.prune) {
            if (isQuotaError(e)) notifyStorageWarning(key);
            return { ok: false, pruned: false };
        }
        for (let level = 1; level <= 3; level++) {
            try {
                storage.setItem(key, serialize(options.prune(data, level)));
                return { ok: true, pruned: true };
            } catch (retryError) {
                if (!isQuotaError(retryError)) break;
            }
        }
        notifyStorageWarning(key);
        return { ok: false, pruned: true };
    }
};

/** Poda de historial para cuota: logs y telemetría primero. */
export const pruneHistoryForQuota = (
    history: GameState['history'],
    level: number
): GameState['history'] => {
    const logCap = level === 1 ? 50 : level === 2 ? 20 : 1;
    return {
        ...history,
        matchLogs: (history.matchLogs || []).slice(0, logCap).map(log => (
            level >= 2
                ? { ...log, telemetry: undefined, categorySelectionTelemetry: undefined }
                : log
        )),
        globalWordUsage: level >= 3 ? {} : history.globalWordUsage,
        usedTrollHints: level >= 2 ? [] : history.usedTrollHints,
    };
};

// ---------------------------------------------------------------------------
// Saneado de almacenes
// ---------------------------------------------------------------------------

const sanitizeVault = (raw: unknown, uid: string): InfinityVault => {
    const vault = asRecord(raw);
    const metrics = asRecord(vault.metrics);
    const categoryDNA: InfinityVault['categoryDNA'] = {};
    for (const [catRef, dnaRaw] of Object.entries(asRecord(vault.categoryDNA))) {
        const catId = resolveCategoryId(catRef, CATEGORY_ID_SET);
        if (!catId) continue;
        const dna = asRecord(dnaRaw);
        const entry = {
            timesAsImpostor: asInt(dna.timesAsImpostor, 0, 0, 100000),
            lastTimeAsImpostor: asNumber(dna.lastTimeAsImpostor, 0, 0),
            affinityScore: asNumber(dna.affinityScore, 1, 0, 100),
        };
        const existing = categoryDNA[catId];
        categoryDNA[catId] = existing
            ? {
                timesAsImpostor: existing.timesAsImpostor + entry.timesAsImpostor,
                lastTimeAsImpostor: Math.max(existing.lastTimeAsImpostor, entry.lastTimeAsImpostor),
                affinityScore: entry.affinityScore,
            }
            : entry;
    }
    const sequence = asRecord(vault.sequenceAnalytics);
    return {
        uid,
        metrics: {
            totalSessions: asInt(metrics.totalSessions, 0, 0, 1000000),
            impostorRatio: asNumber(metrics.impostorRatio, 0, 0, 1),
            civilStreak: asInt(metrics.civilStreak, 0, 0, 100000),
            // La app no conoce victorias: se conserva el campo legado
            // saneado pero ya no se incrementa ni se premia.
            totalImpostorWins: asInt(metrics.totalImpostorWins, 0, 0, 100000),
            quarantineRounds: asInt(metrics.quarantineRounds, 0, 0, 100),
            timesAsAlcalde: asInt(metrics.timesAsAlcalde, 0, 0, 100000),
            prismaActiveCount: asInt(metrics.prismaActiveCount, 0, 0, 100000),
            prismaOverloadCount: asInt(metrics.prismaOverloadCount, 0, 0, 100000),
            prismaEclipseCount: asInt(metrics.prismaEclipseCount, 0, 0, 100000),
        },
        categoryDNA,
        sequenceAnalytics: {
            lastImpostorPartners: asStringArray(sequence.lastImpostorPartners, 20),
            roleSequence: Array.isArray(sequence.roleSequence)
                ? sequence.roleSequence.filter((v): v is boolean => typeof v === 'boolean')
                    .slice(0, HISTORY_CAPS.roleSequence)
                : [],
            averageWaitTime: asNumber(sequence.averageWaitTime, 0, 0, 86400),
        },
    };
};

const sanitizeMatchLog = (raw: unknown): MatchLog | null => {
    const log = asRecord(raw);
    if (typeof log.id !== 'string' || !log.id) return null;
    const categoryId = resolveCategoryId(
        log.categoryId ?? log.category,
        CATEGORY_ID_SET
    ) ?? undefined;
    const { winner: _winner, ...rest } = log as Record<string, unknown>;
    const entropyRaw = asNumber(log.entropyLevel, 0, 0, 10);
    return {
        ...(rest as unknown as MatchLog),
        // Telemetría capada también al sanear (logs antiguos con los
        // pesos de las 52 categorías se recortan al cargar).
        telemetry: Array.isArray(log.telemetry)
            ? (log.telemetry as MatchLog['telemetry'])?.slice(0, 20)
            : undefined,
        categorySelectionTelemetry: trimCategorySelectionTelemetry(
            log.categorySelectionTelemetry as MatchLog['categorySelectionTelemetry'],
            categoryId
        ),
        entropyLevel: entropyRaw > 1 ? entropyRaw / 10 : entropyRaw,
        id: log.id,
        timestamp: asNumber(log.timestamp, Date.now(), 0),
        round: asInt(log.round, 0, 0, 1000000),
        category: asString(log.category, categoryId ?? ''),
        categoryId,
        word: asString(log.word),
        impostors: asStringArray(log.impostors, 20),
        civilians: asStringArray(log.civilians, 20),
        isTroll: asBool(log.isTroll),
        trollScenario: typeof log.trollScenario === 'string'
            ? log.trollScenario as MatchLog['trollScenario']
            : null,
        paranoiaLevel: asNumber(log.paranoiaLevel, 0, 0, 100),
        breakProtocol: typeof log.breakProtocol === 'string' ? log.breakProtocol : null,
        architect: typeof log.architect === 'string' ? log.architect : null,
        protocols: asStringArray(log.protocols, 30),
    };
};

/** Sanea el registro de la noche (Fase 3): topes y tipos. */
export const sanitizeNightRounds = (
    raw: unknown,
    now = Date.now()
): NightRoundRecord[] => {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const records: NightRoundRecord[] = [];
    for (const entry of raw) {
        const record = asRecord(entry);
        if (typeof record.id !== 'string' || !record.id || seen.has(record.id)) continue;
        seen.add(record.id);
        records.push({
            id: record.id,
            timestamp: asNumber(record.timestamp, Date.now(), 0),
            round: asInt(record.round, 0, 0, 1000000),
            categoryId: resolveCategoryId(record.categoryId, CATEGORY_ID_SET)
                ?? asString(record.categoryId),
            categoryName: asString(record.categoryName),
            protocols: asStringArray(record.protocols, 30),
            word: asString(record.word),
            impostors: asStringArray(record.impostors, 20),
            playersCount: asInt(record.playersCount, 0, 0, 20),
            isTroll: asBool(record.isTroll),
        });
    }
    // Ordenados, sin duplicados ni timestamps futuros, cap 60.
    return sortNightRecords(records, now).slice(-60);
};

export const emptyHistory = (): GameState['history'] => ({
    roundCounter: 0,
    lastWords: [],
    lastCategories: [],
    globalWordUsage: {},
    categoryExhaustion: {},
    categoryUsageStats: {},
    playerStats: {},
    lastTrollRound: 0,
    lastArchitectRound: 0,
    lastStartingPlayers: [],
    pastImpostorIds: [],
    lastBartenders: [],
    partyRoleHistory: {},
    paranoiaLevel: 0,
    coolingDownRounds: 0,
    lastBreakProtocol: null,
    matchLogs: [],
    rotationIndex: 0,
    temporaryBlacklist: {},
    explorerDeck: [],
    confirmedRoundIds: [],
    nightRounds: [],
    nightRoundsTotal: 0,
});


/** Historial por rol Fiesta saneado (roles conocidos, tope por rol). */
const sanitizePartyRoleHistory = (raw: unknown, fallbackBartenders: string[]) => {
    const record = asRecord(raw);
    const out: NonNullable<GameState['history']['partyRoleHistory']> = {};
    for (const role of ['bartender', 'vip', 'alguacil', 'bufon', 'cronista', 'anfitrion'] as const) {
        const ids = asStringArray(record[role], HISTORY_CAPS.partyRoleHistory);
        if (ids.length > 0) out[role] = ids;
    }
    if (!out.bartender && fallbackBartenders.length > 0) out.bartender = fallbackBartenders;
    return out;
};

/** Sanea/migra el historial (categorías a ID, topes, tipos). */
export const sanitizeHistory = (raw: unknown): GameState['history'] => {
    const h = asRecord(raw);
    const base = emptyHistory();

    const playerStatsRaw = rekeyByNormalizedName(
        asRecord(h.playerStats) as Record<string, unknown>,
        (vault) => asNumber(asRecord(asRecord(vault).metrics).totalSessions, 0, 0)
    );
    const playerStats: Record<string, InfinityVault> = {};
    for (const [key, vault] of Object.entries(playerStatsRaw)) {
        setOwnProperty(playerStats, key, sanitizeVault(vault, key));
    }

    const categoryExhaustion: NonNullable<GameState['history']['categoryExhaustion']> = {};
    for (const [catRef, entryRaw] of Object.entries(asRecord(h.categoryExhaustion))) {
        const catId = resolveCategoryId(catRef, CATEGORY_ID_SET);
        if (!catId) continue;
        const entry = asRecord(entryRaw);
        // Con el catálogo canónico aún sin cargar (arranque ligero),
        // los pares de una categoría canónica no están en memoria:
        // filtrar usedWords contra un conjunto vacío quemaría la
        // exhaustión guardada y las palabras se repetirían. Se
        // conservan tal cual (deduplicadas) y totalWords sale del
        // manifiesto; las palabras obsoletas, si las hubiera, las
        // poda markWordUsed al confirmar con el catálogo ya cargado
        // y mientras tanto no cuentan (la selección filtra contra
        // las civ reales). Las propias sí están registradas desde
        // disco antes de sanear, así que se filtran como siempre.
        const pairsKnown = isCustomCategoryId(catId) || isCategoryCatalogLoaded();
        const validCivs = new Set((CATEGORIES_DATA[catId] || []).map(w => w.civ));
        const usedWords = [...new Set(
            asStringArray(entry.usedWords, 10000).map(migrateLegacyCiv)
        )].filter(w => !pairsKnown || validCivs.has(w));
        const existing = categoryExhaustion[catId];
        categoryExhaustion[catId] = {
            usedWords: existing
                ? [...new Set([...existing.usedWords, ...usedWords])]
                : usedWords,
            totalWords: pairsKnown
                ? validCivs.size
                : canonicalCategoryCivCount(catId) ?? validCivs.size,
            lastReset: Math.max(existing?.lastReset || 0, asNumber(entry.lastReset, 0, 0)),
            cycleCount: Math.max(existing?.cycleCount || 0, asInt(entry.cycleCount, 0, 0, 100000)),
        };
    }

    const categoryUsageStats: NonNullable<GameState['history']['categoryUsageStats']> = {};
    for (const [catRef, entryRaw] of Object.entries(asRecord(h.categoryUsageStats))) {
        const catId = resolveCategoryId(catRef, CATEGORY_ID_SET);
        if (!catId) continue;
        const entry = asRecord(entryRaw);
        const existing = categoryUsageStats[catId];
        categoryUsageStats[catId] = {
            totalTimesSelected: (existing?.totalTimesSelected || 0) +
                asInt(entry.totalTimesSelected, 0, 0, 1000000),
            lastSelectedRound: Math.max(
                existing?.lastSelectedRound || 0,
                asInt(entry.lastSelectedRound, 0, 0, 1000000)
            ),
            averageWordsPerSelection: asNumber(entry.averageWordsPerSelection, 0, 0, 10000),
            exhaustionRate: asNumber(entry.exhaustionRate, 0, 0, 1),
        };
    }

    const temporaryBlacklist: Record<string, number> = {};
    for (const [catRef, rounds] of Object.entries(asRecord(h.temporaryBlacklist))) {
        const catId = resolveCategoryId(catRef, CATEGORY_ID_SET);
        const value = asInt(rounds, 0, 0, 100);
        if (catId && value > 0) {
            temporaryBlacklist[catId] = Math.max(temporaryBlacklist[catId] || 0, value);
        }
    }

    const globalWordUsage: Record<string, number> = {};
    for (const [word, count] of Object.entries(asRecord(h.globalWordUsage))) {
        const value = asInt(count, 0, 0, 1000000);
        if (!word || value <= 0) continue;
        // Clave «categoría|civ» o legada solo-civ: la civ renombrada
        // migra a su grafía actual y los conteos se suman (son
        // rondas distintas de la misma palabra, antes y después).
        const sep = word.indexOf('|');
        const key = sep >= 0
            ? `${word.slice(0, sep + 1)}${migrateLegacyCiv(word.slice(sep + 1))}`
            : migrateLegacyCiv(word);
        setOwnProperty(globalWordUsage, key, (ownValue(globalWordUsage, key) || 0) + value);
    }
    const usageEntries = Object.entries(globalWordUsage)
        .sort((a, b) => b[1] - a[1])
        .slice(0, HISTORY_CAPS.globalWordUsageEntries);

    const matchLogs = (Array.isArray(h.matchLogs) ? h.matchLogs : [])
        .map(sanitizeMatchLog)
        .filter((log): log is MatchLog => log !== null)
        .slice(0, HISTORY_CAPS.matchLogs);

    return {
        ...base,
        roundCounter: asInt(h.roundCounter, 0, 0, 1000000),
        lastWords: [...new Set(
            asStringArray(h.lastWords, HISTORY_CAPS.lastWords).map(migrateLegacyCiv)
        )],
        lastCategories: resolveCategoryIds(h.lastCategories, CATEGORY_ID_SET)
            .slice(0, HISTORY_CAPS.lastCategories),
        globalWordUsage: Object.fromEntries(usageEntries),
        categoryExhaustion,
        categoryUsageStats,
        playerStats,
        lastTrollRound: asInt(h.lastTrollRound, 0, 0, 1000000),
        lastArchitectRound: asInt(h.lastArchitectRound, 0, 0, 1000000),
        lastStartingPlayers: asStringArray(h.lastStartingPlayers, HISTORY_CAPS.lastStartingPlayers),
        pastImpostorIds: asStringArray(h.pastImpostorIds, HISTORY_CAPS.pastImpostorIds),
        lastBartenders: asStringArray(h.lastBartenders, HISTORY_CAPS.lastBartenders),
        partyRoleHistory: sanitizePartyRoleHistory(h.partyRoleHistory, asStringArray(h.lastBartenders, HISTORY_CAPS.lastBartenders)),
        paranoiaLevel: asNumber(h.paranoiaLevel, 0, 0, 100),
        coolingDownRounds: asInt(h.coolingDownRounds, 0, 0, 100),
        lastBreakProtocol: typeof h.lastBreakProtocol === 'string' ? h.lastBreakProtocol : null,
        matchLogs,
        lastLeteoRound: h.lastLeteoRound === undefined
            ? undefined
            : asInt(h.lastLeteoRound, 0, 0, 1000000),
        rotationIndex: asInt(h.rotationIndex, 0, 0, 1000000),
        temporaryBlacklist,
        explorerDeck: resolveCategoryIds(h.explorerDeck, CATEGORY_ID_SET),
        roundStartTime: h.roundStartTime === undefined ? undefined : asNumber(h.roundStartTime, 0, 0),
        setupStartTime: h.setupStartTime === undefined ? undefined : asNumber(h.setupStartTime, 0, 0),
        lastRoundDurations: Array.isArray(h.lastRoundDurations)
            ? h.lastRoundDurations
                .map(v => asNumber(v, NaN, 0, 3600))
                .filter(v => Number.isFinite(v))
                .slice(-3)
            : [],
        lastSetupDuration: h.lastSetupDuration === undefined
            ? undefined
            : asNumber(h.lastSetupDuration, 0, 0, 900),
        consecutiveNormalRounds: asInt(h.consecutiveNormalRounds, 0, 0, 100000),
        usedTrollHints: asRecentStringArray(h.usedTrollHints, HISTORY_CAPS.usedTrollHints),
        confirmedRoundIds: asRecentStringArray(h.confirmedRoundIds, HISTORY_CAPS.confirmedRoundIds),
        nightRounds: sanitizeNightRounds(h.nightRounds),
        nightRoundsTotal: Math.max(
            asInt(h.nightRoundsTotal, 0, 0, 1000000),
            sanitizeNightRounds(h.nightRounds).length
        ),
    };
};

/** Sanea la foto de configuración de un preset de experiencia. */
export const sanitizeExperienceSnapshot = (
    raw: unknown,
    defaults: GameState['settings']
): ExperienceConfigSnapshot | null => {
    if (!raw || typeof raw !== 'object') return null;
    const s = asRecord(raw);
    const memory = asRecord(s.memoryModeConfig);
    const bool = (key: string, fallback: boolean) => asBool(s[key], fallback);
    return {
        impostorCount: asInt(s.impostorCount, 1, 1, 5),
        hintMode: bool('hintMode', defaults.hintMode),
        trollMode: bool('trollMode', defaults.trollMode),
        partyMode: bool('partyMode', defaults.partyMode),
        architectMode: bool('architectMode', defaults.architectMode),
        oracleMode: bool('oracleMode', defaults.oracleMode),
        vanguardiaMode: bool('vanguardiaMode', defaults.vanguardiaMode),
        nexusMode: bool('nexusMode', defaults.nexusMode),
        passPhoneMode: bool('passPhoneMode', defaults.passPhoneMode),
        shuffleEnabled: bool('shuffleEnabled', defaults.shuffleEnabled),
        discreetRevealMode: asBool(s.discreetRevealMode, true),
        selectedCategories: resolveCategoryIds(s.selectedCategories, CATEGORY_ID_SET),
        renunciaMode: bool('renunciaMode', defaults.renunciaMode),
        protocolMagistrado: bool('protocolMagistrado', defaults.protocolMagistrado),
        magistradoMinPlayers: asInt(s.magistradoMinPlayers, defaults.magistradoMinPlayers, 3, 20),
        memoryModeConfig: {
            enabled: asBool(memory.enabled, defaults.memoryModeConfig.enabled),
            difficulty: asEnum(
                memory.difficulty,
                ['easy', 'normal', 'hard', 'extreme'] as const,
                defaults.memoryModeConfig.difficulty
            ),
            displayTime: asNumber(memory.displayTime, defaults.memoryModeConfig.displayTime, 1, 120),
            wordCount: asInt(memory.wordCount, defaults.memoryModeConfig.wordCount, 2, 15),
            highlightIntensity: asNumber(
                memory.highlightIntensity, defaults.memoryModeConfig.highlightIntensity, 0, 1
            ),
        },
        categoryRepetitionAvoidance: asEnum(
            s.categoryRepetitionAvoidance,
            ['none', 'soft', 'medium', 'hard'] as const,
            defaults.categoryRepetitionAvoidance
        ),
        rareCategoryBoost: bool('rareCategoryBoost', defaults.rareCategoryBoost),
        rotationMode: asBool(s.rotationMode, false),
        explorerMode: asBool(s.explorerMode, false),
        allowReReveal: asBool(s.allowReReveal, false),
        useSifonMode: asBool(s.useSifonMode, false),
        usePrismaMode: asBool(s.usePrismaMode, false),
        usePrismaLiteMode: asBool(s.usePrismaLiteMode, false),
        playerCount: s.playerCount === undefined
            ? undefined : asInt(s.playerCount, 0, 0, 64),
        favoriteCategories: s.favoriteCategories === undefined
            ? undefined : resolveCategoryIds(s.favoriteCategories, CATEGORY_ID_SET),
        partyIntensity: s.partyIntensity === undefined ? undefined : asEnum(
            s.partyIntensity,
            ['auto', 'aperitivo', 'hora_punta', 'after_hours', 'resaca'] as const,
            defaults.partyIntensity
        ),
        partyMessageFrequency: s.partyMessageFrequency === undefined ? undefined : asEnum(
            s.partyMessageFrequency,
            ['off', 'low', 'normal', 'high'] as const,
            defaults.partyMessageFrequency
        ),
        partyAlcoholFree: s.partyAlcoholFree === undefined
            ? undefined : asBool(s.partyAlcoholFree, defaults.partyAlcoholFree),
        partyVoiceEnabled: s.partyVoiceEnabled === undefined
            ? undefined : asBool(s.partyVoiceEnabled, defaults.partyVoiceEnabled),
        partySpeakerMode: s.partySpeakerMode === undefined
            ? undefined : asBool(s.partySpeakerMode, defaults.partySpeakerMode),
    };
};

/** Sanea/migra ajustes; `defaults` aporta los valores por defecto. */
export const sanitizeSettings = (
    raw: unknown,
    defaults: GameState['settings']
): GameState['settings'] => {
    const s = asRecord(raw);
    const memory = asRecord(s.memoryModeConfig);
    const bool = (key: keyof GameState['settings']) =>
        asBool(s[key as string], defaults[key] as boolean);
    // Migración Fase 4: quien tenía el modo rendimiento manual
    // activado pasa a 'on'; el resto, a adaptativo 'auto'.
    const performancePreference = asEnum(
        s.performancePreference, ['auto', 'on', 'off'] as const,
        asBool(s.performanceMode, false) ? 'on' : 'auto'
    );
    // Rotación y Explorador son mutuamente excluyentes; si un dato
    // antiguo trae ambos, manda Rotación (es la rama que se aplica
    // primero al seleccionar categoría).
    const rotationMode = asBool(s.rotationMode, false);
    return {
        hintMode: bool('hintMode'),
        trollMode: bool('trollMode'),
        partyMode: bool('partyMode'),
        partyIntensity: asEnum(
            s.partyIntensity,
            ['auto', 'aperitivo', 'hora_punta', 'after_hours', 'resaca'] as const,
            defaults.partyIntensity ?? 'auto'
        ),
        partyMessageFrequency: asEnum(
            s.partyMessageFrequency,
            ['off', 'low', 'normal', 'high'] as const,
            defaults.partyMessageFrequency ?? 'normal'
        ),
        partyAlcoholFree: asBool(s.partyAlcoholFree, defaults.partyAlcoholFree ?? false),
        partyVoiceEnabled: asBool(s.partyVoiceEnabled, defaults.partyVoiceEnabled ?? false),
        partySpeakerMode: asBool(s.partySpeakerMode, defaults.partySpeakerMode ?? false),
        architectMode: bool('architectMode'),
        oracleMode: bool('oracleMode'),
        vanguardiaMode: bool('vanguardiaMode'),
        nexusMode: bool('nexusMode'),
        passPhoneMode: bool('passPhoneMode'),
        shuffleEnabled: bool('shuffleEnabled'),
        impostorEffects: bool('impostorEffects'),
        revealMethod: asEnum(s.revealMethod, ['hold', 'swipe'] as const, defaults.revealMethod),
        swipeSensitivity: asEnum(
            s.swipeSensitivity, ['low', 'medium', 'high'] as const, defaults.swipeSensitivity
        ),
        holdRevealSpeed: asEnum(
            s.holdRevealSpeed, ['low', 'medium', 'high'] as const, defaults.holdRevealSpeed
        ),
        hapticFeedback: bool('hapticFeedback'),
        soundEnabled: bool('soundEnabled'),
        discreetRevealMode: asBool(s.discreetRevealMode, true),
        selectedCategories: resolveCategoryIds(s.selectedCategories, CATEGORY_ID_SET),
        renunciaMode: bool('renunciaMode'),
        protocolMagistrado: bool('protocolMagistrado'),
        magistradoMinPlayers: asInt(
            s.magistradoMinPlayers, defaults.magistradoMinPlayers, 3, 20
        ),
        memoryModeConfig: {
            enabled: asBool(memory.enabled, defaults.memoryModeConfig.enabled),
            difficulty: asEnum(
                memory.difficulty,
                ['easy', 'normal', 'hard', 'extreme'] as const,
                defaults.memoryModeConfig.difficulty
            ),
            displayTime: asNumber(memory.displayTime, defaults.memoryModeConfig.displayTime, 1, 120),
            wordCount: asInt(memory.wordCount, defaults.memoryModeConfig.wordCount, 2, 15),
            highlightIntensity: asNumber(
                memory.highlightIntensity, defaults.memoryModeConfig.highlightIntensity, 0, 1
            ),
        },
        categoryRepetitionAvoidance: asEnum(
            s.categoryRepetitionAvoidance,
            ['none', 'soft', 'medium', 'hard'] as const,
            defaults.categoryRepetitionAvoidance
        ),
        rareCategoryBoost: bool('rareCategoryBoost'),
        rotationMode,
        favoriteCategories: resolveCategoryIds(s.favoriteCategories, CATEGORY_ID_SET),
        explorerMode: rotationMode ? false : asBool(s.explorerMode, false),
        allowReReveal: asBool(s.allowReReveal, false),
        // Espejo derivado de la preferencia: 'on' => true, 'off' =>
        // false. En 'auto' se conserva el espejo guardado (quien lo
        // lea en automático debe tratarlo aparte; el ligero efectivo
        // lo decide la medición de fps, no este espejo).
        performanceMode: performancePreference === 'on'
            ? true
            : performancePreference === 'off'
                ? false
                : asBool(s.performanceMode, false),
        performancePreference,
        largeText: asBool(s.largeText, false),
        highContrast: asBool(s.highContrast, false),
        useSifonMode: asBool(s.useSifonMode, false),
        usePrismaMode: asBool(s.usePrismaMode, false),
        usePrismaLiteMode: asBool(s.usePrismaLiteMode, false),
        useTabbedLayout: asBool(s.useTabbedLayout, false),
        disableUnlockPopups: asBool(s.disableUnlockPopups, false),
        experiencePresetId: typeof s.experiencePresetId === 'string' && s.experiencePresetId
            ? s.experiencePresetId
            : null,
        experiencePresetBackup: sanitizeExperienceSnapshot(s.experiencePresetBackup, defaults),
        experiencePresetApplied: sanitizeExperienceSnapshot(s.experiencePresetApplied, defaults),
    };
};

export const sanitizeSettingsPresets = (
    raw: unknown,
    defaults: GameState['settings']
): SettingsPreset[] => {
    if (!Array.isArray(raw)) return [];
    const presets: SettingsPreset[] = [];
    for (const entry of raw.slice(0, MAX_PRESETS)) {
        const preset = asRecord(entry);
        const name = stripTextControls(asString(preset.name)).trim().slice(0, 60);
        if (!name) continue;
        presets.push({
            id: asString(preset.id) || createPlayerId(),
            name,
            settings: sanitizeSettings(preset.settings, defaults),
            createdAt: asNumber(preset.createdAt, Date.now(), 0),
        });
    }
    return presets;
};

/** Presets de categorías del selector (impostor_category_presets). */
export const sanitizeCategoryPresets = (raw: unknown): Array<{
    id: string; name: string; emoji: string; categories: string[]; createdAt: number;
}> => {
    if (!Array.isArray(raw)) return [];
    const presets = [];
    for (const entry of raw.slice(0, MAX_PRESETS)) {
        const preset = asRecord(entry);
        const name = stripTextControls(asString(preset.name)).trim().slice(0, 60);
        if (!name) continue;
        presets.push({
            id: asString(preset.id) || createPlayerId(),
            name,
            emoji: stripTextControls(asString(preset.emoji, '⭐')).slice(0, 16) || '⭐',
            categories: resolveCategoryIds(preset.categories, CATEGORY_ID_SET),
            createdAt: asNumber(preset.createdAt, Date.now(), 0),
        });
    }
    return presets;
};

// ---------------------------------------------------------------------------
// Perfiles estables (banco de jugadores)
// ---------------------------------------------------------------------------

export interface StoredPlayerProfile extends PlayerProfile {
    /** Clave de estadísticas vinculada (nombre normalizado al crear). */
    statsKey: string;
    /** true si está en el banco visible de jugadores guardados. */
    saved: boolean;
}

/**
 * Poda el banco a `max` perfiles protegiendo los guardados: salen
 * primero los no guardados más antiguos (lastSeenAt). Antes salía el
 * más antiguo aunque estuviera en el banco visible. Se conserva el
 * orden original de los que quedan (orden del banco en pantalla).
 */
export const pruneProfiles = (
    profiles: StoredPlayerProfile[],
    max: number = MAX_PROFILES
): StoredPlayerProfile[] => {
    if (profiles.length <= max) return profiles;
    const ranked = profiles
        .map((profile, index) => ({ profile, index }))
        .sort((a, b) =>
            Number(b.profile.saved) - Number(a.profile.saved) ||
            (b.profile.lastSeenAt || 0) - (a.profile.lastSeenAt || 0) ||
            a.index - b.index
        );
    const keep = new Set(ranked.slice(0, max).map(r => r.index));
    return profiles.filter((_, index) => keep.has(index));
};

export const sanitizeProfiles = (raw: unknown): StoredPlayerProfile[] => {
    if (!Array.isArray(raw)) return [];
    const byStatsKey = new Map<string, StoredPlayerProfile>();
    // Se escanea más allá del tope para que un guardado al final de la
    // lista no se pierda por orden; la poda decide por saved/recencia.
    for (const entry of raw.slice(0, MAX_PROFILES * 10)) {
        const profile = asRecord(entry);
        const name = stripTextControls(asString(profile.name)).trim().slice(0, 40);
        if (!name) continue;
        const statsKey = asString(profile.statsKey) || statsKeyForName(name);
        if (byStatsKey.has(statsKey)) continue;
        byStatsKey.set(statsKey, {
            profileId: asString(profile.profileId) || createPlayerId(),
            name,
            avatarIdx: profile.avatarIdx === undefined
                ? undefined
                : asInt(profile.avatarIdx, 0, 0, 11),
            createdAt: asNumber(profile.createdAt, Date.now(), 0),
            lastSeenAt: asNumber(profile.lastSeenAt, Date.now(), 0),
            statsKey,
            saved: asBool(profile.saved, false),
        });
    }
    return pruneProfiles([...byStatsKey.values()]);
};

/**
 * Migración desde el banco antiguo (lista de nombres) y las claves de
 * estadísticas existentes: crea perfiles con ID persistente vinculado
 * a su statsKey sin perder historiales. Idempotente.
 */
export const migrateProfiles = (
    existing: StoredPlayerProfile[],
    savedNames: string[],
    statsKeys: string[],
    sessionPlayers: Player[] = []
): StoredPlayerProfile[] => {
    const byStatsKey = new Map(existing.map(p => [p.statsKey, { ...p }]));
    const ensure = (name: string, saved: boolean, avatarIdx?: number) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        const statsKey = statsKeyForName(trimmed);
        const current = byStatsKey.get(statsKey);
        if (current) {
            if (saved) current.saved = true;
            return;
        }
        if (byStatsKey.size >= MAX_PROFILES) {
            // Banco lleno: sale el no guardado más antiguo antes que
            // perder un guardado (o a quien está en la sesión).
            let victim: StoredPlayerProfile | undefined;
            for (const candidate of byStatsKey.values()) {
                if (candidate.saved) continue;
                if (!victim || (candidate.lastSeenAt || 0) < (victim.lastSeenAt || 0)) {
                    victim = candidate;
                }
            }
            if (!victim) return;
            byStatsKey.delete(victim.statsKey);
        }
        byStatsKey.set(statsKey, {
            profileId: createPlayerId(),
            name: trimmed,
            avatarIdx,
            createdAt: Date.now(),
            lastSeenAt: Date.now(),
            statsKey,
            saved,
        });
    };
    for (const name of savedNames) ensure(name, true);
    for (const player of sessionPlayers) ensure(player.name, false, player.avatarIdx);
    for (const key of statsKeys) {
        if (!byStatsKey.has(key) && key) ensure(key, false);
    }
    return [...byStatsKey.values()];
};

export const profileForName = (
    profiles: StoredPlayerProfile[],
    name: string
): StoredPlayerProfile | undefined =>
    profiles.find(p => p.statsKey === statsKeyForName(name));

// ---------------------------------------------------------------------------
// Ronda en curso (restauración anti-spoiler)
// ---------------------------------------------------------------------------

export interface InProgressRound {
    schemaVersion: number;
    savedAt: number;
    phase: 'revealing' | 'oracle' | 'architect';
    players: Player[];
    gameData: GamePlayer[];
    impostorCount: number;
    currentPlayerIndex: number;
    pendingNextIndex?: number | null;
    startingPlayer: string;
    isTrollEvent: boolean;
    trollScenario: GameState['trollScenario'];
    isArchitectRound: boolean;
    pendingRound: PendingRound;
    oracleSetup?: GameState['oracleSetup'];
    renunciaData?: GameState['renunciaData'];
    sifonData?: GameState['sifonData'];
    prismaData?: GameState['prismaData'];
    magistradoData?: GameState['magistradoData'];
}

/**
 * Estado neutro de reanudación: lo único que se muestra al volver es
 * «pasa el móvil a X». No contiene rol ni palabra de nadie.
 */
export const resumePromptFor = (round: InProgressRound): { nextPlayerName: string; index: number; total: number } => {
    // En fase Oráculo el móvil va al Oráculo, no a quien toque en el
    // orden de revelado (currentPlayerIndex puede ser 0 u otro). En
    // fase Arquitecto, currentPlayerIndex ya es el Arquitecto.
    const oracleName = round.phase === 'oracle' && round.oracleSetup
        ? round.gameData.find(p => p.id === round.oracleSetup!.oraclePlayerId)?.name
        : undefined;
    // Si la recarga pilló la puerta entre jugadores, el móvil ya va
    // hacia pendingNextIndex: nombrar al anterior daría acceso a su carta.
    const effectiveIndex = round.phase === 'revealing' &&
        typeof round.pendingNextIndex === 'number'
        ? round.pendingNextIndex
        : round.currentPlayerIndex;
    return {
        nextPlayerName: oracleName ?? round.gameData[effectiveIndex]?.name ?? '',
        index: effectiveIndex,
        total: round.gameData.length,
    };
};

const sanitizeWordPair = (raw: unknown): PendingRound['wordPair'] | null => {
    const pair = asRecord(raw);
    if (typeof pair.civ !== 'string' || !pair.civ) return null;
    return {
        civ: pair.civ,
        imp: asString(pair.imp),
        hints: asStringArray(pair.hints, 10),
        hint: typeof pair.hint === 'string' ? pair.hint : undefined,
    };
};


const sanitizeMemoryConfig = (raw: unknown): PendingRound['memoryModeConfig'] => {
    if (!raw || typeof raw !== 'object') return undefined;
    const memory = asRecord(raw);
    return {
        enabled: asBool(memory.enabled),
        difficulty: asEnum(memory.difficulty, ['easy', 'normal', 'hard', 'extreme'] as const, 'normal'),
        displayTime: asNumber(memory.displayTime, 10, 1, 120),
        wordCount: asInt(memory.wordCount, 5, 2, 15),
        highlightIntensity: asNumber(memory.highlightIntensity, 0.5, 0, 1),
    };
};

const sanitizeOracleSetup = (raw: unknown, validIds: Set<string>): GameState['oracleSetup'] => {
    const data = asRecord(raw);
    if (typeof data.oraclePlayerId !== 'string' || !validIds.has(data.oraclePlayerId)) return undefined;
    const availableHints = asStringArray(data.availableHints, 3).filter(h => h.trim());
    if (availableHints.length === 0 || typeof data.civilWord !== 'string' || !data.civilWord) return undefined;
    return { oraclePlayerId: data.oraclePlayerId, availableHints, civilWord: data.civilWord };
};

const sanitizeRenunciaData = (raw: unknown, validIds: Set<string>): GameState['renunciaData'] => {
    const data = asRecord(raw);
    if (typeof data.candidatePlayerId !== 'string' || !validIds.has(data.candidatePlayerId)) return undefined;
    return {
        candidatePlayerId: data.candidatePlayerId,
        originalImpostorIds: asStringArray(data.originalImpostorIds, 64).filter(id => validIds.has(id)),
        decision: asEnum(data.decision, ['pending', 'accept', 'reject', 'transfer'] as const, 'pending'),
        timestamp: asNumber(data.timestamp, Date.now(), 0),
        witnessPlayerId: typeof data.witnessPlayerId === 'string' && validIds.has(data.witnessPlayerId) ? data.witnessPlayerId : undefined,
        transferredToId: typeof data.transferredToId === 'string' && validIds.has(data.transferredToId) ? data.transferredToId : undefined,
        hasSeenInitialRole: asBool(data.hasSeenInitialRole),
    };
};

const sanitizeSifonData = (raw: unknown, validIds: Set<string>): GameState['sifonData'] => {
    const data = asRecord(raw);
    if (typeof data.activePlayerId !== 'string' || !validIds.has(data.activePlayerId)) return undefined;
    return {
        activePlayerId: data.activePlayerId,
        decision: asEnum(data.decision, ['pending', 'sifon', 'silence', 'integrity'] as const, 'pending'),
        leakedHints: asStringArray(data.leakedHints, 4),
        siphonedImpostorsIds: asStringArray(data.siphonedImpostorsIds, 64).filter(id => validIds.has(id)),
        timestamp: data.timestamp === undefined ? undefined : asNumber(data.timestamp, Date.now(), 0),
        integrityPlayerIds: asStringArray(data.integrityPlayerIds, 64).filter(id => validIds.has(id)),
    };
};

const sanitizePrismaData = (raw: unknown, validIds: Set<string>): GameState['prismaData'] => {
    const data = asRecord(raw);
    if (typeof data.activePlayerId !== 'string' || !validIds.has(data.activePlayerId)) return undefined;
    return {
        activePlayerId: data.activePlayerId,
        decision: asEnum(data.decision, ['pending', 'overload', 'eclipse'] as const, 'pending'),
        leakedHints: asStringArray(data.leakedHints, 4),
        timestamp: data.timestamp === undefined ? undefined : asNumber(data.timestamp, Date.now(), 0),
        isLite: asBool(data.isLite),
        witnessPlayerId: typeof data.witnessPlayerId === 'string' && validIds.has(data.witnessPlayerId) ? data.witnessPlayerId : undefined,
    };
};

const sanitizeMagistradoData = (raw: unknown, validIds: Set<string>): GameState['magistradoData'] => {
    const data = asRecord(raw);
    if (typeof data.alcaldePlayerId !== 'string' || !validIds.has(data.alcaldePlayerId)) return undefined;
    return {
        alcaldePlayerId: data.alcaldePlayerId,
        alcaldePlayerName: asString(data.alcaldePlayerName),
        sessionStartTime: asNumber(data.sessionStartTime, Date.now(), 0),
        telemetry: { wasRevealed: asBool(asRecord(data.telemetry).wasRevealed) },
    };
};

const sanitizeArchitectOptions = (raw: unknown): PendingRound['architectOptions'] => {
    if (!Array.isArray(raw) || raw.length !== 2) return null;
    const options = raw.map(entry => {
        const record = asRecord(entry);
        const categoryName = resolveCategoryId(record.categoryName, CATEGORY_ID_SET);
        const wordPair = sanitizeWordPair(record.wordPair);
        return categoryName && wordPair ? { categoryName, wordPair } : null;
    });
    return options[0] && options[1]
        ? [options[0], options[1]] as PendingRound['architectOptions']
        : null;
};

export const sanitizeInProgressRound = (raw: unknown): InProgressRound | null => {
    const data = asRecord(raw);
    const pendingRaw = asRecord(data.pendingRound);
    const wordPair = sanitizeWordPair(pendingRaw.wordPair);
    const initialWordPair = sanitizeWordPair(pendingRaw.initialWordPair) || wordPair;
    const categoryId = resolveCategoryId(pendingRaw.categoryId, CATEGORY_ID_SET);
    if (!wordPair || !initialWordPair || !categoryId) return null;
    if (typeof pendingRaw.id !== 'string' || !pendingRaw.id) return null;
    // Una ronda ya confirmada nunca se resucita.
    if (pendingRaw.confirmed === true) return null;

    const gameDataRaw = Array.isArray(data.gameData) ? data.gameData : [];
    const PARTY_ROLES = ['civil', 'bartender', 'vip', 'alguacil', 'bufon', 'cronista', 'anfitrion'];
    const stringList = (value: unknown, cap: number): string[] | undefined =>
        Array.isArray(value)
            ? value.filter((v): v is string => typeof v === 'string').slice(0, cap)
            : undefined;
    const gameData = sanitizePlayers<GamePlayer>(gameDataRaw).map(p => {
        const record = p as unknown as Record<string, unknown>;
        // Lista blanca de opcionales: heredar el spread crudo dejaba
        // pasar partyRole/nexusPartners/leaked* corruptos que
        // explotaban en la carta restaurada.
        const {
            partyRole: _pr, nexusPartners: _np, memoryWords: _mw,
            leakedSifonHints: _ls, leakedPrismaHints: _lp,
            isOracle: _io, isVanguardia: _iv, oracleChosen: _oc,
            oracleTriggered: _ot, oracleHintChosen: _oh, isArchitect: _ia,
            isAlcalde: _ial, isWitness: _iw, hasRejectedImpRole: _hr,
            wasTransferred: _wt, isSiphoner: _is, isSiphoned: _isd,
            isGlitchy: _ig, prismaChoice: _pc, memoryCorrectIndex: _mci,
            ...base
        } = record;
        void _pr; void _np; void _mw; void _ls; void _lp; void _io;
        void _iv; void _oc; void _ot; void _oh; void _ia; void _ial;
        void _iw; void _hr; void _wt; void _is; void _isd; void _ig;
        void _pc; void _mci;
        return {
            ...(base as unknown as GamePlayer),
            partyRole: PARTY_ROLES.includes(record.partyRole as string)
                ? record.partyRole as GamePlayer['partyRole'] : undefined,
            nexusPartners: stringList(record.nexusPartners, 20),
            memoryWords: stringList(record.memoryWords, 12),
            memoryCorrectIndex: typeof record.memoryCorrectIndex === 'number'
                ? asInt(record.memoryCorrectIndex, -1, -1, 11) : undefined,
            leakedSifonHints: stringList(record.leakedSifonHints, 4),
            leakedPrismaHints: stringList(record.leakedPrismaHints, 4),
            isOracle: asBool(record.isOracle),
            isVanguardia: asBool(record.isVanguardia),
            oracleChosen: asBool(record.oracleChosen),
            oracleTriggered: asBool(record.oracleTriggered),
            oracleHintChosen: asBool(record.oracleHintChosen),
            isArchitect: asBool(record.isArchitect),
            isAlcalde: asBool(record.isAlcalde),
            isWitness: asBool(record.isWitness),
            hasRejectedImpRole: asBool(record.hasRejectedImpRole),
            wasTransferred: asBool(record.wasTransferred),
            isSiphoner: asBool(record.isSiphoner),
            isSiphoned: asBool(record.isSiphoned),
            isGlitchy: asBool(record.isGlitchy),
            prismaChoice: ['overload', 'eclipse', 'lite'].includes(record.prismaChoice as string)
                ? record.prismaChoice as GamePlayer['prismaChoice'] : undefined,
            role: record.role === 'Impostor' ? 'Impostor' as const : 'Civil' as const,
            word: asString(record.word),
            realWord: asString(record.realWord, wordPair.civ),
            isImp: asBool(record.isImp),
            category: resolveCategoryId(record.category, CATEGORY_ID_SET) ?? categoryId,
            areScore: asNumber(record.areScore, 0),
            impostorProbability: asNumber(record.impostorProbability, 0, 0, 100),
            viewTime: asNumber(record.viewTime, 0, 0, 120000),
        };
    });
    if (gameData.length < 3) return null;
    const validIds = new Set(gameData.map(p => p.id));
    const players = sanitizePlayers<Player>(data.players);
    const currentPlayerIndex = asInt(data.currentPlayerIndex, 0, 0, gameData.length - 1);
    const pendingNextIndex = typeof data.pendingNextIndex === 'number' &&
        Number.isInteger(data.pendingNextIndex) &&
        data.pendingNextIndex > currentPlayerIndex &&
        data.pendingNextIndex < gameData.length
        ? data.pendingNextIndex
        : null;

    const pendingRound: PendingRound = {
        id: pendingRaw.id,
        roundNumber: asInt(pendingRaw.roundNumber, 1, 1, 1000000),
        createdAt: asNumber(pendingRaw.createdAt, Date.now(), 0),
        categoryId,
        wordPair,
        initialCategoryId: resolveCategoryId(pendingRaw.initialCategoryId, CATEGORY_ID_SET) ?? categoryId,
        initialWordPair,
        isTrollEvent: asBool(pendingRaw.isTrollEvent),
        trollScenario: typeof pendingRaw.trollScenario === 'string'
            ? pendingRaw.trollScenario as PendingRound['trollScenario']
            : null,
        breakProtocol: typeof pendingRaw.breakProtocol === 'string' ? pendingRaw.breakProtocol : null,
        leteoGrade: asInt(pendingRaw.leteoGrade, 0, 0, 3) as PendingRound['leteoGrade'],
        entropyLevel: Math.min(asNumber(pendingRaw.entropyLevel, 0, 0, 10), 1) === asNumber(pendingRaw.entropyLevel, 0, 0, 10)
            ? asNumber(pendingRaw.entropyLevel, 0, 0, 1)
            : asNumber(pendingRaw.entropyLevel, 0, 0, 10) / 10,
        paranoiaLevel: asNumber(pendingRaw.paranoiaLevel, 0, 0, 100),
        coolingDownRounds: asInt(pendingRaw.coolingDownRounds, 0, 0, 100),
        designatedStarterId: asString(pendingRaw.designatedStarterId),
        designatedStarterName: asString(pendingRaw.designatedStarterName),
        architectId: typeof pendingRaw.architectId === 'string' ? pendingRaw.architectId : undefined,
        oracleId: typeof pendingRaw.oracleId === 'string' ? pendingRaw.oracleId : undefined,
        alcaldeId: typeof pendingRaw.alcaldeId === 'string' ? pendingRaw.alcaldeId : undefined,
        bartenderId: typeof pendingRaw.bartenderId === 'string' ? pendingRaw.bartenderId : undefined,
        partyRoleIds: sanitizePartyRoleHistory(pendingRaw.partyRoleIds, []),
        telemetry: undefined,
        renunciaTelemetry: (() => {
            const t = asRecord(pendingRaw.renunciaTelemetry);
            return Object.keys(t).length === 0 ? undefined : {
                finalProbability: asNumber(t.finalProbability, 0, 0, 1),
                karmaBonus: asNumber(t.karmaBonus, 0),
                sessionBonus: asNumber(t.sessionBonus, 0),
                failureBonus: asNumber(t.failureBonus, 0),
                candidateStreak: asInt(t.candidateStreak, 0, 0, 10000),
            };
        })(),
        categorySelectionTelemetry: trimCategorySelectionTelemetry(
            pendingRaw.categorySelectionTelemetry as PendingRound['categorySelectionTelemetry'],
            categoryId
        ),
        nexusMode: asBool(pendingRaw.nexusMode),
        hintMode: asBool(pendingRaw.hintMode),
        memoryModeConfig: sanitizeMemoryConfig(pendingRaw.memoryModeConfig),
        rotationMode: asBool(pendingRaw.rotationMode),
        explorerMode: asBool(pendingRaw.explorerMode),
        rotationIndexAfter: pendingRaw.rotationIndexAfter === undefined
            ? undefined
            : asInt(pendingRaw.rotationIndexAfter, 0, 0, 1000000),
        explorerDeckAfter: pendingRaw.explorerDeckAfter === undefined
            ? undefined
            : resolveCategoryIds(pendingRaw.explorerDeckAfter, CATEGORY_ID_SET),
        usedTrollHintsAfter: pendingRaw.usedTrollHintsAfter === undefined
            ? undefined
            : asRecentStringArray(pendingRaw.usedTrollHintsAfter, HISTORY_CAPS.usedTrollHints),
        setupDurationSeconds: pendingRaw.setupDurationSeconds === undefined
            ? undefined
            : asNumber(pendingRaw.setupDurationSeconds, 0, 0, 900),
        roundStartTime: asNumber(pendingRaw.roundStartTime, Date.now(), 0),
        architectOptions: sanitizeArchitectOptions(pendingRaw.architectOptions),
        architectRegenCount: asInt(pendingRaw.architectRegenCount, 0, 0, 3),
        architectOfferedWords: asStringArray(pendingRaw.architectOfferedWords, 20).map(migrateLegacyCiv),
        oracleHint: typeof pendingRaw.oracleHint === 'string' ? pendingRaw.oracleHint : undefined,
        protocols: asStringArray(pendingRaw.protocols, 30),
        confirmed: false,
    };

    return {
        schemaVersion: SCHEMA_VERSION,
        savedAt: asNumber(data.savedAt, Date.now(), 0),
        phase: data.phase === 'oracle' ? 'oracle'
            : data.phase === 'architect' ? 'architect' : 'revealing',
        players: players.length >= 3 ? players : gameData.map(p => ({
            id: p.id, name: p.name, avatarIdx: p.avatarIdx, profileId: p.profileId,
        })),
        gameData,
        impostorCount: asInt(data.impostorCount, 1, 1, 5),
        currentPlayerIndex,
        pendingNextIndex,
        startingPlayer: asString(data.startingPlayer, pendingRound.designatedStarterName),
        isTrollEvent: asBool(data.isTrollEvent),
        trollScenario: typeof data.trollScenario === 'string'
            ? data.trollScenario as GameState['trollScenario']
            : null,
        isArchitectRound: asBool(data.isArchitectRound),
        pendingRound,
        oracleSetup: sanitizeOracleSetup(data.oracleSetup, validIds),
        renunciaData: sanitizeRenunciaData(data.renunciaData, validIds),
        sifonData: sanitizeSifonData(data.sifonData, validIds),
        prismaData: sanitizePrismaData(data.prismaData, validIds),
        magistradoData: sanitizeMagistradoData(data.magistradoData, validIds),
    };
};

// ---------------------------------------------------------------------------
// Progresión
// ---------------------------------------------------------------------------

export const sanitizeProgression = (
    raw: unknown,
    uid: string,
    createDefault: (uid: string) => PlayerProgression
): PlayerProgression => {
    const prog = asRecord(raw);
    const fallback = createDefault(uid);
    const countersRaw = asRecord(prog.counters);
    const counters = { ...fallback.counters } as unknown as Record<string, unknown>;
    for (const [key, defaultValue] of Object.entries(fallback.counters)) {
        const value = countersRaw[key];
        if (value === undefined) continue;
        if (typeof defaultValue === 'number') {
            counters[key] = asNumber(value, defaultValue, 0, 100000000);
        } else if (typeof defaultValue === 'boolean') {
            counters[key] = asBool(value, defaultValue);
        } else if (typeof defaultValue === 'string') {
            counters[key] = asString(value, defaultValue);
        } else if (Array.isArray(defaultValue)) {
            counters[key] = Array.isArray(value) ? value.slice(0, 500) : defaultValue;
        } else if (defaultValue && typeof defaultValue === 'object') {
            counters[key] = asRecord(value);
        }
    }
    // Contadores por categoría: claves antiguas → ID canónico (sumando).
    const categoryRoundCounts: Record<string, number> = {};
    for (const [catRef, count] of Object.entries(asRecord(counters.categoryRoundCounts))) {
        const catId = resolveCategoryId(catRef, CATEGORY_ID_SET)
            ?? (catRef.startsWith('custom:') ? catRef : null);
        if (catId) {
            categoryRoundCounts[catId] = (categoryRoundCounts[catId] || 0) +
                asInt(count, 0, 0, 1000000);
        }
    }
    counters.categoryRoundCounts = categoryRoundCounts;
    counters.distinctCategoriesPlayed = resolveCategoryIds(
        counters.distinctCategoriesPlayed, CATEGORY_ID_SET
    );
    counters.distinctCategoriesInSession = resolveCategoryIds(
        counters.distinctCategoriesInSession, CATEGORY_ID_SET
    );
    counters.protocolsSeenDistinct = asStringArray(counters.protocolsSeenDistinct, 50);
    counters.viewTimesLast10 = (Array.isArray(counters.viewTimesLast10)
        ? counters.viewTimesLast10
        : [])
        .map(v => asNumber(v, NaN, 0, 3600))
        .filter(v => Number.isFinite(v))
        .slice(0, 10);
    counters.soloImpostorWithNPlayers = (Array.isArray(counters.soloImpostorWithNPlayers)
        ? counters.soloImpostorWithNPlayers
        : [])
        .map(v => asInt(v, 0, 0, 20))
        .filter(v => v > 0)
        .slice(-200);
    // Contadores-objeto: valores siempre números (antes pasaba el
    // objeto crudo: strings/objetos anidados rompían medallas).
    const numericRecord = (raw: unknown, cap = 500): Record<string, number> => {
        const result: Record<string, number> = {};
        for (const [key, value] of Object.entries(asRecord(raw))) {
            const n = asInt(value, 0, 0, 1000000);
            if (key && n > 0) setOwnProperty(result, key, n);
            if (Object.keys(result).length >= cap) break;
        }
        return result;
    };
    counters.coImpostorPairs = numericRecord(counters.coImpostorPairs);
    counters.themeRoundCounts = numericRecord(counters.themeRoundCounts, 100);
    counters.categoryRoundCounts = numericRecord(counters.categoryRoundCounts);
    // Categorías propias (custom:) se conservan aunque aún no estén
    // registradas al cargar la progresión: son IDs estables.
    const keepCustom = (ids: string[], raw: unknown): string[] => [
        ...ids,
        ...asStringArray(raw, 500).filter(id =>
            id.startsWith('custom:') && !ids.includes(id)),
    ];
    counters.distinctCategoriesPlayed = keepCustom(
        counters.distinctCategoriesPlayed as string[],
        (countersRaw as Record<string, unknown>).distinctCategoriesPlayed
    );
    counters.distinctCategoriesInSession = keepCustom(
        counters.distinctCategoriesInSession as string[],
        (countersRaw as Record<string, unknown>).distinctCategoriesInSession
    );
    // Sets completados: lista blanca de IDs conocidos.
    const knownSetIds = new Set(SET_IDS);
    counters.completedCollectionIds = [...new Set(
        asStringArray(counters.completedCollectionIds, 100)
            .filter(id => knownSetIds.has(id))
    )];
    // Ventana de viewTimes: segundos, sin ceros.
    counters.viewTimesLast10 = (counters.viewTimesLast10 as number[])
        .filter(t => t > 0);

    // Listas blancas: IDs desconocidos (corrupción o versiones con
    // otros catálogos) fuera; los conocidos ya ganados se conservan
    // siempre, incluidos e13/col_50 con su criterio nuevo.
    const knownMedalIds = new Set(MEDAL_IDS);
    const knownTrophyIds = new Set(TROPHY_IDS);
    const knownCollectibleIds = new Set(COLLECTIBLE_IDS);
    const medals: PlayerProgression['medals'] = {};
    for (const [id, tier] of Object.entries(asRecord(prog.medals))) {
        if (knownMedalIds.has(id) &&
            (tier === 'bronze' || tier === 'silver' || tier === 'gold' || tier === 'locked')) {
            medals[id] = tier;
        }
    }
    const xpLog = (Array.isArray(prog.xpLog) ? prog.xpLog : [])
        .map(entry => {
            const e = asRecord(entry);
            return {
                round: asInt(e.round, 0, 0, 1000000),
                amount: asNumber(e.amount, 0, -100000, 100000),
                reason: asString(e.reason),
                timestamp: asNumber(e.timestamp, 0, 0),
            };
        })
        .slice(0, MAX_XP_LOG);

    const xp = asNumber(prog.xp, 0, 0, 100000000);
    const era = asEnum(
        prog.era,
        ['base', 'prestidigitacion', 'prestidigitacion_elite', 'supremo'] as const,
        'base'
    );
    // Nivel y rango DERIVADOS de xp+era al cargar (la curva nueva es
    // más barata: puede subir, nunca se toca era/prestigio ganados).
    const level = era === 'supremo' ? 0 : calculateLevel(xp, era);
    return {
        ...fallback,
        uid,
        xp,
        totalXpAllTime: Math.max(asNumber(prog.totalXpAllTime, 0, 0, 100000000), xp),
        level,
        era,
        prestigeCount: asInt(prog.prestigeCount, 0, 0, 100),
        rank: getRank(level, era),
        // Conservador: nunca se quitan medallas/trofeos ya ganados.
        medals,
        trophies: [...new Set(asStringArray(prog.trophies, 500)
            .filter(id => knownTrophyIds.has(id)))],
        collectibles: [...new Set(asStringArray(prog.collectibles, 500)
            .filter(id => knownCollectibleIds.has(id)))],
        supremoTitle: typeof prog.supremoTitle === 'string' ? prog.supremoTitle : undefined,
        legacyPoints: asNumber(prog.legacyPoints, 0, 0, 1000000),
        firstSeenAt: asNumber(prog.firstSeenAt, fallback.firstSeenAt, 0),
        lastSeenAt: asNumber(prog.lastSeenAt, fallback.lastSeenAt, 0),
        xpLog,
        counters: counters as unknown as PlayerProgression['counters'],
        appliedRoundIds: asStringArray(prog.appliedRoundIds, 10000).slice(-MAX_APPLIED_ROUND_IDS),
    };
};

export const sanitizeProgressions = (
    raw: unknown,
    createDefault: (uid: string) => PlayerProgression
): Record<string, PlayerProgression> => {
    const rekeyed = rekeyByNormalizedName(
        asRecord(raw) as Record<string, unknown>,
        (prog) => asNumber(asRecord(prog).totalXpAllTime, 0, 0)
    );
    const sanitized = Object.entries(rekeyed)
        .map(([uid, prog]) => sanitizeProgression(prog, uid, createDefault))
        // Tope de perfiles: se conservan los vistos más recientemente.
        .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
        .slice(0, MAX_PROGRESSION_PROFILES);
    const result: Record<string, PlayerProgression> = {};
    for (const prog of sanitized) setOwnProperty(result, prog.uid, prog);
    return result;
};

/** Nombre normalizado re-exportado para consumidores de persistencia. */
export { normalizePlayerName };
