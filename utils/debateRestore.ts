/**
 * Recargar en debate (lote A, Jose 2026-12-24).
 *
 * Al confirmar el revelado la ronda pasa a la pantalla de debate
 * (quién empieza, reloj, «Descifrar») y la copia en curso se retira:
 * recargar ahí perdía la ronda de mesa y dejaba solo la foto sellada
 * en setup. Esto persiste SOLO datos neutros de mesa para restaurar
 * esa pantalla neutra: iniciador sugerido, mesa en orden de menú,
 * marcas del reloj y ajustes de presentación ya congelados de la
 * ronda. Nunca palabra, impostores ni roles: el saneado es lista
 * blanca campo a campo, así que ni un almacén manipulado puede
 * colar un rol en esta copia.
 *
 * «Descifrar» tras recargar sigue funcionando porque el resultado
 * se reconstruye EN MEMORIA desde el log que el historial ya guarda
 * al confirmar (la misma fuente de estadísticas de siempre), solo
 * cuando la mesa descifra o para pintar la pantalla neutra sin
 * enseñarlos. La foto sellada (historyPreview) sigue mandando en
 * toda superficie visible hasta descifrar: salir sin descifrar no
 * mueve estadísticas visibles, y salir retira esta copia para no
 * resucitar el debate en la siguiente apertura.
 */
import { GamePlayer, GameState, MatchLog, Player } from '../types';
import { loadVersioned, saveVersioned } from './persistence';
import { cleanPlayerName, truncateText, stripTextControls } from './identity';

export const STORAGE_KEY_NEUTRAL_DEBATE = 'impostor_neutral_debate_v1';

/** Marcador honesto: la pista que vio el impostor no se persiste. */
export const RESTORED_HINT_UNKNOWN = 'PISTA NO RECUPERADA TRAS RECARGAR';

/** Ajustes de presentación de la ronda ya congelados (sin secretos). */
export interface DebateDisplaySettings {
    hintMode: boolean;
    trollMode: boolean;
    partyMode: boolean;
    partyAlcoholFree: boolean;
    architectMode: boolean;
    oracleMode: boolean;
    vanguardiaMode: boolean;
    nexusMode: boolean;
    protocolMagistrado: boolean;
    useSifonMode: boolean;
    usePrismaMode: boolean;
    usePrismaLiteMode: boolean;
    memoryEnabled: boolean;
}

export interface DebateClockState {
    /** Segundos acumulados antes del tramo en marcha. */
    accumulatedSeconds: number;
    /** Inicio del tramo en marcha (epoch ms); null si está en pausa. */
    startedAt: number | null;
    manuallyPaused: boolean;
}

export interface NeutralDebateState {
    roundId: string;
    /** Iniciador sugerido (público: se anuncia en la pantalla). */
    startingPlayer: string;
    /** Mesa en orden de menú principal, sin roles. */
    players: Player[];
    impostorCount: number;
    clock: DebateClockState;
    displaySettings: DebateDisplaySettings;
    partySessionRounds: number;
    hydrationLocked: boolean;
    createdAt: number;
}

const DISPLAY_SETTING_KEYS = [
    'hintMode', 'trollMode', 'partyMode', 'partyAlcoholFree',
    'architectMode', 'oracleMode', 'vanguardiaMode', 'nexusMode',
    'protocolMagistrado', 'useSifonMode', 'usePrismaMode',
    'usePrismaLiteMode', 'memoryEnabled',
] as const;

export const debateDisplaySettingsOf = (
    settings: GameState['settings']
): DebateDisplaySettings => ({
    hintMode: settings.hintMode,
    trollMode: settings.trollMode,
    partyMode: settings.partyMode,
    partyAlcoholFree: settings.partyAlcoholFree,
    architectMode: settings.architectMode,
    oracleMode: settings.oracleMode,
    vanguardiaMode: settings.vanguardiaMode,
    nexusMode: settings.nexusMode,
    protocolMagistrado: settings.protocolMagistrado,
    useSifonMode: settings.useSifonMode,
    usePrismaMode: settings.usePrismaMode,
    usePrismaLiteMode: settings.usePrismaLiteMode,
    memoryEnabled: !!settings.memoryModeConfig?.enabled,
});

const cleanText = (value: unknown, max: number): string =>
    typeof value === 'string'
        ? truncateText(stripTextControls(value).trim(), max)
        : '';

const finiteIn = (value: unknown, min: number, max: number): number | null =>
    typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
        ? value
        : null;

/**
 * Sanea una copia guardada por lista blanca: solo sobreviven los
 * campos neutros de arriba. Cualquier campo extra (palabra, roles,
 * gameData…) se descarta aquí, no se propaga.
 */
export const sanitizeNeutralDebate = (
    raw: unknown,
    now = Date.now()
): NeutralDebateState | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const record = raw as Record<string, unknown>;
    const roundId = cleanText(record.roundId, 128);
    if (!roundId) return null;
    const startingPlayer = cleanPlayerName(
        typeof record.startingPlayer === 'string' ? record.startingPlayer : ''
    );
    if (!Array.isArray(record.players)) return null;
    const players: Player[] = [];
    const seenNames = new Set<string>();
    for (const entry of record.players.slice(0, 20)) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
        const player = entry as Record<string, unknown>;
        const id = cleanText(player.id, 128);
        const name = cleanPlayerName(
            typeof player.name === 'string' ? player.name : ''
        );
        if (!id || !name || seenNames.has(name)) return null;
        seenNames.add(name);
        const avatarIdx = finiteIn(player.avatarIdx, 0, 64);
        const profileId = cleanText(player.profileId, 128);
        players.push({
            id,
            name,
            ...(avatarIdx !== null ? { avatarIdx: Math.floor(avatarIdx) } : {}),
            ...(profileId ? { profileId } : {}),
        });
    }
    if (players.length < 3) return null;
    if (startingPlayer && !seenNames.has(startingPlayer)) return null;
    const impostorCount = finiteIn(record.impostorCount, 1, players.length);
    if (impostorCount === null) return null;

    const clockRaw = record.clock && typeof record.clock === 'object' &&
        !Array.isArray(record.clock)
        ? record.clock as Record<string, unknown>
        : {};
    const accumulatedSeconds = finiteIn(clockRaw.accumulatedSeconds, 0, 7 * 24 * 3600) ?? 0;
    // Un startedAt futuro (reloj del dispositivo movido) no debe
    // dar tiempo negativo ni inflar el debate: se acota a ahora.
    const startedAtRaw = finiteIn(clockRaw.startedAt, 0, now + 60_000);
    const manuallyPaused = clockRaw.manuallyPaused === true;
    const clock: DebateClockState = {
        accumulatedSeconds,
        startedAt: manuallyPaused || startedAtRaw === null
            ? null
            : Math.min(startedAtRaw, now),
        manuallyPaused,
    };

    const settingsRaw = record.displaySettings &&
        typeof record.displaySettings === 'object' &&
        !Array.isArray(record.displaySettings)
        ? record.displaySettings as Record<string, unknown>
        : {};
    const displaySettings = Object.fromEntries(
        DISPLAY_SETTING_KEYS.map(key => [key, settingsRaw[key] === true])
    ) as unknown as DebateDisplaySettings;

    return {
        roundId,
        startingPlayer,
        players,
        impostorCount: Math.floor(impostorCount),
        clock,
        displaySettings,
        partySessionRounds: Math.floor(
            finiteIn(record.partySessionRounds, 0, 100_000) ?? 0
        ),
        hydrationLocked: record.hydrationLocked === true,
        createdAt: finiteIn(record.createdAt, 0, now + 60_000) ?? now,
    };
};

/** Segundos del reloj de debate en un instante dado. */
export const debateClockSeconds = (
    clock: DebateClockState,
    now = Date.now()
): number => Math.max(0, Math.floor(
    clock.accumulatedSeconds +
    (clock.startedAt !== null ? Math.max(0, now - clock.startedAt) / 1000 : 0)
));

export interface LoadedNeutralDebate {
    debate: NeutralDebateState | null;
    /** Copia de una versión futura: no interpretar ni borrar. */
    futureVersion: boolean;
}

export const loadNeutralDebate = (): LoadedNeutralDebate => {
    const { data, futureVersion } = loadVersioned<unknown>(
        STORAGE_KEY_NEUTRAL_DEBATE, undefined, 'object'
    );
    return {
        debate: futureVersion ? null : sanitizeNeutralDebate(data),
        futureVersion: !!futureVersion,
    };
};

export const saveNeutralDebate = (debate: NeutralDebateState): boolean =>
    saveVersioned(STORAGE_KEY_NEUTRAL_DEBATE, debate).ok;

/** Retira la copia neutra. Una de versión futura no se toca. */
export const clearNeutralDebate = (): void => {
    try {
        if (loadNeutralDebate().futureVersion) return;
        localStorage.removeItem(STORAGE_KEY_NEUTRAL_DEBATE);
    } catch { /* almacenamiento no disponible */ }
};

/**
 * ¿La copia neutra sigue siendo el debate vigente? Solo si es la
 * última ronda confirmada y sigue sellada sin descifrar. Descifrar,
 * empezar otra, importar o resetear la dejan obsoleta y no debe
 * resucitar ninguna pantalla.
 */
export const isNeutralDebateCurrent = (
    debate: NeutralDebateState | null | undefined,
    history: GameState['history']
): debate is NeutralDebateState => !!debate &&
    history.matchLogs[0]?.id === debate.roundId &&
    history.sealedRoundId === debate.roundId &&
    (history.confirmedRoundIds || []).includes(debate.roundId);

/**
 * Reconstruye en memoria el reparto para «Descifrar» desde el log
 * ya guardado al confirmar. Solo se llama al restaurar el debate;
 * la pantalla neutra no enseña nada de esto hasta descifrar. Lo que
 * el log no guarda (pista vista, tiempos de carta, roles Fiesta) no
 * se inventa: pista desconocida explícita y tiempos a «—».
 * Devuelve null si la mesa neutra y el log no cuadran.
 */
export const buildRestoredDebateGameData = (
    debate: NeutralDebateState,
    log: MatchLog | undefined
): GamePlayer[] | null => {
    if (!log || log.id !== debate.roundId || !log.word) return null;
    const impostors = new Set(log.impostors || []);
    const civilians = new Set(log.civilians || []);
    if (debate.players.some(p => impostors.has(p.name) === civilians.has(p.name))) {
        return null;
    }
    const category = log.categoryId || log.category || '';
    const nexus = debate.displaySettings.nexusMode && impostors.size > 1;
    return debate.players.map(player => {
        const isImp = impostors.has(player.name);
        const isVanguardia = isImp &&
            player.name === debate.startingPlayer &&
            (log.protocols || []).includes('vanguardia');
        return {
            ...player,
            role: isImp ? 'Impostor' as const : 'Civil' as const,
            word: !isImp
                ? log.word
                : log.oracleHint
                    ? `PISTA: ${log.oracleHint}`
                    : debate.displaySettings.hintMode
                        ? RESTORED_HINT_UNKNOWN
                        : 'ERES EL IMPOSTOR',
            realWord: log.word,
            isImp,
            category,
            areScore: 0,
            impostorProbability: 0,
            viewTime: 0,
            isOracle: log.oracle === player.name || undefined,
            oracleHintChosen: log.oracle === player.name || undefined,
            oracleChosen: isImp && !!log.oracleHint || undefined,
            oracleTriggered: isImp && !!log.oracleHint || undefined,
            isVanguardia: isVanguardia || undefined,
            isArchitect: log.architect === player.name || undefined,
            isAlcalde: log.magistrado === player.name || undefined,
            nexusPartners: nexus && isImp
                ? [...impostors].filter(name => name !== player.name)
                : undefined,
            isWitness: log.renunciaWitness === player.name || undefined,
            wasTransferred: log.renunciaTransferredTo === player.name || undefined,
            isSiphoner: log.sifonSiphoner === player.name || undefined,
            isSiphoned: (log.sifonVictims || []).includes(player.name) || undefined,
        };
    });
};
