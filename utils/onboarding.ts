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
        detail: 'La pista ayuda a disimular sin saber la palabra exacta. Escucha cómo describe cada uno: quien solo repite la pista, sospecha.',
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
        detail: 'Es opcional y editable en Protocolos. Nada de lo que proponga la app es obligatorio para nadie.',
    },
    memory: {
        id: 'memory',
        name: 'Memoria',
        short: 'Tu palabra aparece entre varias y desaparece.',
        detail: 'Memorízala antes de que se apague la carta. El impostor ve la suya igual de fugaz: nadie tiene ventaja de tiempo.',
    },
    oracle: {
        id: 'oracle',
        name: 'Oráculo',
        short: 'Un civil elige qué pista recibe el impostor.',
        detail: 'Si eres el Oráculo, eliges entre tres pistas: una generosa ayuda al impostor a disimular; una críptica lo deja vendido. Tu elección es secreta.',
    },
    architect: {
        id: 'architect',
        name: 'Arquitecto',
        short: 'Un civil elige la palabra de la ronda entre dos opciones.',
        detail: 'Si eres el Arquitecto, ves dos palabras y escoges una para toda la mesa. La descartada no se quema ni se anuncia.',
    },
    magistrado: {
        id: 'magistrado',
        name: 'Magistrado',
        short: 'Hay un alcalde anunciado cuyo voto desempata.',
        detail: 'Al terminar el revelado la app anuncia quién es el alcalde. Es la única regla que la app anuncia: el debate y la votación siguen siendo vuestros, en la mesa.',
    },
    renuncia: {
        id: 'renuncia',
        name: 'Renuncia',
        short: 'Un impostor puede rechazar su rol.',
        detail: 'Si te toca, puedes aceptarlo, rechazarlo (pasas a civil y hay un testigo que lo sabe) o transferirlo a otro jugador que aún no ha revelado. Nadie más se entera por la app.',
    },
    sifon: {
        id: 'sifon',
        name: 'Sifón',
        short: 'Un impostor puede filtrar pistas a los civiles.',
        detail: 'Si te toca decidir: sifonar filtra pistas a algunos civiles, el silencio no filtra nada y la integridad protege a los tuyos. Es un dilema entre impostores, no un examen.',
    },
    prisma: {
        id: 'prisma',
        name: 'Prisma',
        short: 'El impostor solitario puede refractar su pista.',
        detail: 'Sobrecargar filtra dos pistas a civiles al azar; el eclipse las oculta a cambio de dejar un testigo. Tú decides en tu carta, en secreto.',
    },
    prismaLite: {
        id: 'prismaLite',
        name: 'Prisma Lite',
        short: 'Como Prisma, pero la filtración llega a un solo civil.',
        detail: 'Sobrecargar filtra tus pistas a un civil al azar; el eclipse las oculta dejando un testigo. Tú decides en tu carta, en secreto.',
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
        short: 'El impostor que empieza a hablar recibe una pista extra.',
        detail: 'Compensa abrir el debate sin saber la palabra: dos pistas en vez de una. Solo lo sabe quien lo lleva en su carta.',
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
            (id): id is string => typeof id === 'string' && id in PROTOCOL_INFO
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
    protocolId in PROTOCOL_INFO && !state.seenProtocols.includes(protocolId);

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

/** Protocolos activados en setup (aviso previo al reparto). */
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
    useSifonMode: boolean;
    usePrismaMode: boolean;
    usePrismaLiteMode: boolean;
    memoryModeConfig: { enabled: boolean };
}): string[] => [
    ...(settings.hintMode ? ['hints'] : []),
    ...(settings.trollMode ? ['troll'] : []),
    ...(settings.partyMode ? ['party'] : []),
    ...(settings.memoryModeConfig.enabled ? ['memory'] : []),
    ...(settings.architectMode ? ['architect'] : []),
    ...(settings.oracleMode && settings.hintMode ? ['oracle'] : []),
    ...(settings.vanguardiaMode && settings.hintMode ? ['vanguardia'] : []),
    ...(settings.nexusMode ? ['nexus'] : []),
    ...(settings.renunciaMode ? ['renuncia'] : []),
    ...(settings.protocolMagistrado ? ['magistrado'] : []),
    ...(settings.useSifonMode ? ['sifon'] : []),
    ...(settings.usePrismaMode ? ['prisma'] : []),
    ...(settings.usePrismaLiteMode ? ['prismaLite'] : []),
];
