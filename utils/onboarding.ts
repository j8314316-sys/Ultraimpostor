/**
 * Onboarding contextual (Fase 3): explicación breve de cada protocolo
 * la primera vez que aparece, en un momento seguro (la carta del
 * afectado tras revelar, o un aviso en setup antes de repartir).
 * Nunca delata a otro jugador ni interrumpe el revelado secreto ajeno:
 * solo se explica lo que le toca a quien tiene el móvil, o lo que la
 * mesa ya sabe porque el protocolo está activado en setup.
 *
 * Estado por dispositivo, versionado, bajo `impostor_onboarding_v1`
 * con el sobre de Fase 2. Textos coherentes con el manual.
 */
import { GamePlayer } from '../types';

export const ONBOARDING_STORAGE_KEY = 'impostor_onboarding_v1';

export interface ProtocolInfo {
    id: string;
    name: string;
    /** Una frase: qué te ha tocado. */
    short: string;
    /** Qué implica en la mesa. Sin dirigir la partida. */
    detail: string;
}

export const PROTOCOL_INFO: Record<string, ProtocolInfo> = {
    hints: {
        id: 'hints',
        name: 'Pistas',
        short: 'El impostor no ve la palabra, pero recibe una pista de una palabra.',
        detail: 'La pista ayuda a disimular sin saber la palabra exacta. Sin Pistas, el impostor no recibe ninguna.',
    },
    troll: {
        id: 'troll',
        name: 'Troll (Pandora)',
        short: 'De vez en cuando la ronda sale torcida a propósito.',
        detail: 'Puede que todos sean impostores, que solo haya un civil o que no haya impostor. La app no lo anuncia: jugad normal y reíd al descubrirlo.',
    },
    party: {
        id: 'party',
        name: 'Fiesta',
        short: 'Roles sociales y retos suaves entre rondas.',
        detail: 'Roles sociales con poder en la carta (Camarero, VIP, Alguacil, Bufón y, en mesas grandes, Cronista y Anfitrión), sorteados evitando repetir a quien los tuvo hace poco, y pausa de agua cada 5 rondas. Intensidad, retos sin alcohol, voz y altavoz se ajustan en Ajustes → Modo Fiesta. Nada de lo que proponga la app es obligatorio para nadie.',
    },
    memory: {
        id: 'memory',
        name: 'Memoria',
        short: 'Varias palabras aparecen unos segundos y desaparecen.',
        detail: 'Si eres civil, tu palabra está entre distractores (de la misma categoría en difícil; de otras en fácil): memorízala. Si eres impostor, solo ves distractores: ninguna de esas palabras es la secreta.',
    },
    oracle: {
        id: 'oracle',
        name: 'Oráculo',
        short: 'Un civil previo al impostor elige qué pista recibe.',
        detail: 'Si eres el Oráculo, eliges en tu turno entre las pistas candidatas de la palabra: una generosa ayuda a los impostores a disimular; una críptica los deja vendidos. Tu elección es secreta.',
    },
    architect: {
        id: 'architect',
        name: 'Arquitecto',
        short: 'El primer jugador elige la palabra entre dos opciones.',
        detail: 'Si eres el Arquitecto —siempre el primer jugador de la lista—, ves dos palabras en tu turno y escoges una para toda la mesa. La descartada no se quema ni se anuncia.',
    },
    magistrado: {
        id: 'magistrado',
        name: 'Magistrado',
        short: 'Hay un alcalde civil que se anuncia en público y desempata.',
        detail: 'Al terminar el revelado, en torno al 85 % de las rondas elegibles la app anuncia quién es el alcalde: todo el mundo sabe que es civil. Que no salga no demuestra nada, aunque hace algo más probable una ronda Troll si ese modo está activo. Si vuestra votación empata, su voto cuenta doble para desempatar; no es un voto doble permanente. El debate sigue siendo vuestro, en la mesa.',
    },
    renuncia: {
        id: 'renuncia',
        name: 'Renuncia',
        short: 'Un impostor puede aceptar, rechazar o transferir su rol.',
        detail: 'Si te toca decidir: aceptar te deja como impostor; rechazar te pasa a civil y un sustituto forzado ocupa tu plaza; transferir te pasa a civil y testigo —sabes que hubo cambio, pero no a quién fue el rol, que recae en un civil que aún no ha revelado y que no acaba de ser impostor—. Solo se ofrece con 2 o más impostores.',
    },
    sifon: {
        id: 'sifon',
        name: 'Sifón',
        short: 'Un impostor puede quedarse dos pistas a costa de los suyos.',
        detail: 'Si te toca decidir: sifonar te da dos pistas, deja sin ninguna a tus compañeros impostores que aún no han revelado y filtra esas pistas a los civiles que revelen después de ti, salvo al primero de ellos; el silencio te deja sin pistas y no cambia nada más; la integridad conserva tu pista (pasa el dilema al siguiente impostor elegible si queda alguno; si no, cooperáis).',
    },
    prisma: {
        id: 'prisma',
        name: 'Prisma',
        short: 'El impostor solitario elige: dos pistas filtradas o ninguna.',
        detail: 'Sobrecarga: recibes dos pistas, pero se filtran a los civiles que revelen después de ti, salvo al inmediato. Eclipse: juegas sin pistas, sin filtración y sin testigo. Tú decides en tu carta, en secreto.',
    },
    prismaLite: {
        id: 'prismaLite',
        name: 'Prisma Lite',
        short: 'Como Prisma, pero la filtración llega a un solo civil.',
        detail: 'Sobrecarga: recibes dos pistas, filtradas a un solo civil de los que revelen después de ti, nunca al inmediato. Eclipse: juegas sin pistas, sin filtración y sin testigo. Tú decides en tu carta, en secreto.',
    },
    nexus: {
        id: 'nexus',
        name: 'Nexus',
        short: 'Los impostores se conocen entre sí.',
        detail: 'En tu carta verás quiénes son los demás impostores. Podéis cubrirse… o venderos. La app no dice nada a los civiles.',
    },
    vanguardia: {
        id: 'vanguardia',
        name: 'Vanguardia',
        short: 'El impostor sugerido para empezar recibe una compensación.',
        detail: 'Compensa abrir la conversación sin saber la palabra: una segunda pista o saber una categoría a la que la palabra no pertenece, según Ajustes. La sugerencia de quién empieza es opcional para la mesa.',
    },
};

export const protocolLabel = (id: string): string => PROTOCOL_INFO[id]?.name ?? id;

export interface OnboardingState {
    version: 1;
    introSeen: boolean;
    seenProtocols: string[];
}

export const emptyOnboarding = (): OnboardingState => ({
    version: 1,
    introSeen: false,
    seenProtocols: [],
});

export const sanitizeOnboarding = (raw: unknown): OnboardingState => {
    if (!raw || typeof raw !== 'object') return emptyOnboarding();
    const record = raw as Record<string, unknown>;
    const seen = Array.isArray(record.seenProtocols)
        ? record.seenProtocols.filter(
            (id): id is string => typeof id === 'string' && Object.prototype.hasOwnProperty.call(PROTOCOL_INFO, id)
        )
        : [];
    return {
        version: 1,
        introSeen: record.introSeen === true,
        seenProtocols: [...new Set(seen)],
    };
};

/** La intro solo se ofrece la primera vez y si aún no se ha jugado. */
export const shouldShowIntro = (state: OnboardingState, roundCounter: number): boolean =>
    !state.introSeen && roundCounter === 0;

export const shouldExplainProtocol = (state: OnboardingState, protocolId: string): boolean =>
    Object.prototype.hasOwnProperty.call(PROTOCOL_INFO, protocolId) && !state.seenProtocols.includes(protocolId);

export const markProtocolSeen = (
    state: OnboardingState,
    protocolId: string
): OnboardingState => shouldExplainProtocol(state, protocolId) || !state.seenProtocols.includes(protocolId)
    ? { ...state, seenProtocols: [...new Set([...state.seenProtocols, protocolId])] }
    : state;

export const markIntroSeen = (state: OnboardingState): OnboardingState => ({
    ...state,
    introSeen: true,
});

/**
 * Protocolos que afectan a ESTE jugador en su carta (para explicarle
 * solo lo suyo tras revelar). No incluye nada de otros jugadores.
 */
export const protocolsForPlayer = (
    player: GamePlayer,
    context: {
        renunciaCandidateId?: string;
        sifonActiveId?: string;
        prismaActiveId?: string;
        prismaLite?: boolean;
        memoryEnabled?: boolean;
    } = {}
): string[] => {
    const ids: string[] = [];
    if (player.isArchitect) ids.push('architect');
    if (context.renunciaCandidateId === player.id || player.isWitness ||
        player.hasRejectedImpRole || player.wasTransferred) ids.push('renuncia');
    if (context.sifonActiveId === player.id || player.isSiphoner || player.isSiphoned ||
        (player.leakedSifonHints?.length ?? 0) > 0) ids.push('sifon');
    if (context.prismaActiveId === player.id || player.prismaChoice ||
        (player.leakedPrismaHints?.length ?? 0) > 0) {
        ids.push(context.prismaLite ? 'prismaLite' : 'prisma');
    }
    if (player.isOracle) ids.push('oracle');
    if (player.isAlcalde) ids.push('magistrado');
    if (player.isVanguardia) ids.push('vanguardia');
    if ((player.nexusPartners?.length ?? 0) > 0) ids.push('nexus');
    if (context.memoryEnabled && (player.memoryWords?.length ?? 0) > 0) ids.push('memory');
    if (player.partyRole && player.partyRole !== 'civil') ids.push('party');
    if (player.isImp && player.word.startsWith('PISTA')) ids.push('hints');
    return ids;
};

/** Protocolos activados en setup (aviso previo al reparto).
 * Solo los elegibles con esta mesa: explicar un protocolo inerte
 * (Nexus con 1 impostor, Magistrado bajo su mínimo…) quemaba el
 * «Entendido» y cuando por fin podía salir ya no se explicaba. */
export const activeProtocolIds = (settings: {
    hintMode: boolean;
    trollMode: boolean;
    partyMode: boolean;
    architectMode: boolean;
    oracleMode: boolean;
    vanguardiaMode: boolean;
    nexusMode: boolean;
    renunciaMode: boolean;
    protocolMagistrado: boolean;
    magistradoMinPlayers?: number;
    useSifonMode: boolean;
    usePrismaMode: boolean;
    usePrismaLiteMode: boolean;
    memoryModeConfig: { enabled: boolean };
}, table: { playerCount: number; impostorCount: number }): string[] => [
    ...(settings.hintMode ? ['hints'] : []),
    ...(settings.trollMode ? ['troll'] : []),
    ...(settings.partyMode ? ['party'] : []),
    ...(settings.memoryModeConfig.enabled ? ['memory'] : []),
    ...(settings.architectMode ? ['architect'] : []),
    ...(settings.oracleMode && settings.hintMode ? ['oracle'] : []),
    ...(settings.vanguardiaMode && settings.hintMode ? ['vanguardia'] : []),
    ...(settings.nexusMode && table.impostorCount >= 2 ? ['nexus'] : []),
    ...(settings.renunciaMode && table.playerCount >= 5 && table.impostorCount >= 2 ? ['renuncia'] : []),
    ...(settings.protocolMagistrado &&
        table.playerCount >= (settings.magistradoMinPlayers ?? 6) &&
        table.playerCount - table.impostorCount >= 3 ? ['magistrado'] : []),
    ...(settings.useSifonMode && settings.hintMode && table.impostorCount >= 2 ? ['sifon'] : []),
    ...(settings.usePrismaMode && settings.hintMode && table.impostorCount === 1 ? ['prisma'] : []),
    ...(settings.usePrismaLiteMode && settings.hintMode && table.impostorCount === 1 ? ['prismaLite'] : []),
];
