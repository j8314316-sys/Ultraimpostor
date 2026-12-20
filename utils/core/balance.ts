/**
 * Núcleo numérico de balance (Fase 1): paranoia, Renuncia e INFINITUM.
 *
 * Funciones puras sin imports para que `scripts/simulate-balance.mjs`
 * las transpile y simule la lógica real (no una réplica). Las cifras
 * antes/después están en la salida de ese script y en el PR de Fase 1.
 *
 * Resumen de la recalibración:
 * - Paranoia: antes el máximo alcanzable era 75 y los umbrales de
 *   ruptura (>90) y bonus Pandora (>80) eran inalcanzables. Ahora la
 *   escala llega a 90, el bonus de ronda crece de forma monótona
 *   (antes `(round % 5) * 5` oscilaba y valía 0 cada 5 rondas) y hay
 *   una rampa por ronda para que la ruptura no salga en rondas 1-5.
 *   Umbral de ruptura >64 (con >65, concentración+secuencia simple+
 *   longevidad sumaban 65 y nunca rompían), bonus Pandora >55: en
 *   simulación, ruptura en ~3-9 % de las rondas tardías según mesa.
 * - Renuncia: la probabilidad se calcula con la racha civil PREVIA a
 *   la ronda (antes se leía tras resetearla, karma siempre máximo).
 *   Además el vector de sesión se acota: `roundCounter` es histórico
 *   entre sesiones y sin tope acababa saturando al 85 % para siempre.
 * - INFINITUM: ratio de impostor suavizado con prior bayesiano hacia
 *   la frecuencia esperada (1/jugadores) en vez de suelo 0,01, y tope
 *   de peso relativo (3,5× la mediana) para que ningún jugador sea
 *   casi determinista. Un jugador nuevo tras una ronda civil pasa de
 *   ~90 % a una probabilidad algo mayor que la de un veterano.
 */

/** Paranoia por encima de esto puede disparar Leteo/Mirror/Blind. */
export const PARANOIA_BREAK_THRESHOLD = 64;
/** Paranoia por encima de esto multiplica la probabilidad de Pandora. */
export const PARANOIA_PANDORA_THRESHOLD = 55;

/**
 * Probabilidad de que Sifón se ofrezca cuando es elegible (≥2
 * impostores, Pistas, sin Renuncia activa). Antes era 100 %: activar
 * el modo garantizaba el dilema y lo volvía predecible. El force de
 * debug sigue saltándose el sorteo.
 */
export const SIFON_TRIGGER_PROBABILITY = 0.6;

/**
 * Probabilidad de que Prisma/Prisma Lite se ofrezca cuando es
 * elegible (1 impostor que no revela el último). Antes era 100 %.
 * El force de debug sigue saltándose el sorteo.
 */
export const PRISMA_TRIGGER_PROBABILITY = 0.6;

/**
 * Probabilidad de que el Magistrado anuncie alcalde cuando es
 * elegible (mesa suficiente y ≥3 civiles). No es 100 % a propósito:
 * si el anuncio fuera seguro, su ausencia delataría una ronda Troll
 * antes de descifrar (en Troll el Magistrado no sale). Con un 85 %
 * la ausencia es ambigua, igual que la del Oráculo o el Arquitecto.
 */
export const MAGISTRADO_TRIGGER_PROBABILITY = 0.85;

/**
 * Tope de la probabilidad de Pandora/Troll, en porcentaje, fiesta
 * tardía incluida. Sin tope, los bonus acumulados (rondas normales
 * seguidas + fiesta desde la ronda 6) podían acercarla al 50 %.
 */
export const PANDORA_MAX_PROBABILITY_PERCENT = 35;

/**
 * Puntuación de paranoia 0-100 a partir de los índices (en la lista
 * actual de jugadores) de los últimos impostores, del más reciente al
 * más antiguo. `pastCount` es el total de impostores pasados conocidos
 * (puede ser mayor que indices.length si alguno ya no juega).
 */
export const calculateParanoiaScoreFromIndices = (
    indices: number[],
    groupSize: number,
    currentRound: number,
    pastCount: number
): number => {
    if (pastCount < 4 || indices.length < 3 || groupSize < 2) return 0;

    const last = indices.slice(0, 5);
    let score = 0;

    // Patrón secuencial: impostores en posiciones vecinas de la mesa.
    // Con 3 jugadores todo el mundo es vecino de todo el mundo: la
    // adyacencia era vacua y la puntuación quedaba clavada en 70
    // (50 de secuencia + 20 de longevidad) desde la ronda 18, con
    // ruptura cada vez que acababa el enfriamiento hubiera patrón o
    // no (medido 2026-12-14). En mesa de 3 el patrón real es la
    // rotación consistente: saltos iguales en el ciclo de 3.
    if (groupSize === 3) {
        const jumps: number[] = [];
        for (let i = 0; i < last.length - 1; i++) {
            jumps.push(((last[i] - last[i + 1]) % 3 + 3) % 3);
        }
        let equalJumpPairs = 0;
        for (let i = 0; i < jumps.length - 1; i++) {
            if (jumps[i] === jumps[i + 1]) equalJumpPairs++;
        }
        if (jumps.length >= 3 && equalJumpPairs === jumps.length - 1) score += 50;
        else if (equalJumpPairs >= 2) score += 25;
    } else {
        let sequentialHits = 0;
        for (let i = 0; i < last.length - 1; i++) {
            const diff = Math.abs(last[i] - last[i + 1]);
            if (diff === 1 || diff === groupSize - 1) sequentialHits++;
        }
        const sequenceThreshold = groupSize <= 4 ? 3 : 2;
        if (sequentialHits >= sequenceThreshold) score += 25;
        if (sequentialHits > sequenceThreshold) score += 25;
    }

    // Concentración: el mismo jugador repite más de lo esperado.
    // Sin repetición en la ventana (maxFreq = 1) no hay concentración:
    // antes, en mesas de 14+ el bonus de +20 era automático aunque
    // nadie hubiera repetido (1 / (5/n) ≥ 2,5), y en mesas de 9-13
    // caían +8 igual de gratis (medido 2026-12-14).
    const frequency = new Map<number, number>();
    for (const idx of last) frequency.set(idx, (frequency.get(idx) || 0) + 1);
    const maxFreq = Math.max(...frequency.values());
    if (maxFreq >= 2) {
        // Esperado según la ventana REAL: si faltan jugadores de la
        // mesa quedan <5 índices y normalizar por 5 deformaba.
        const normalizedFreq = maxFreq / (last.length / groupSize);
        if (normalizedFreq >= 2.5) score += 20;
        else if (normalizedFreq >= 1.8) score += 8;
    }

    // Longevidad de la sesión: crece y se estabiliza (antes oscilaba).
    if (currentRound > 8) score += Math.min(20, (currentRound - 8) * 2);

    // Rampa: la paranoia necesita historia; nada de rupturas al principio.
    const ramp = Math.min(1, Math.max(0, (currentRound - 3) / 7));
    return Math.min(100, Math.round(score * ramp));
};

export interface RenunciaProbabilityInput {
    /** Racha civil del candidato ANTES de esta ronda. */
    priorCivilStreak: number;
    currentRound: number;
    /** Veces que el candidato ha sido impostor en su historial. */
    totalImpostorTimes: number;
}

export interface RenunciaProbabilityResult {
    probability: number;
    baseProb: number;
    vectorKarma: number;
    vectorSession: number;
    vectorFailure: number;
}

export const calculateRenunciaProbabilityValue = (
    input: RenunciaProbabilityInput
): RenunciaProbabilityResult => {
    const BASE_PROB = 0.10;

    // Karma: repetir como impostor con racha civil corta empuja la
    // Renuncia; una racha larga ("justicia del civil") la frena.
    let vectorKarma: number;
    if (input.priorCivilStreak <= 1) vectorKarma = 0.30;
    else if (input.priorCivilStreak >= 8) vectorKarma = -0.15;
    else vectorKarma = 0.05;

    // Sesión: +1,5 %/ronda con tope (el contador es histórico).
    const vectorSession = Math.min(Math.max(input.currentRound, 0), 10) * 0.015;

    // Fatiga de rol: válvula de escape para impostores muy repetidos.
    const vectorFailure = input.totalImpostorTimes >= 5 ? 0.10 : 0;

    const probability = Math.max(
        0.05,
        Math.min(0.75, BASE_PROB + vectorKarma + vectorSession + vectorFailure)
    );

    return { probability, baseProb: BASE_PROB, vectorKarma, vectorSession, vectorFailure };
};

/**
 * Ratio de impostor suavizado con prior bayesiano: se añaden
 * `priorWeight` sesiones ficticias a la frecuencia esperada
 * (1/jugadores). Con pocas sesiones el ratio se acerca a lo esperado
 * en vez de valer 0 (peso ~11.000 antes) o 1.
 */
export const smoothedImpostorRatio = (
    impostorCount: number,
    totalSessions: number,
    groupSize: number,
    priorWeight = 2,
    impostorsPerRound = 1
): number => {
    const expected = Math.min(0.9, Math.max(1, impostorsPerRound) / Math.max(2, groupSize));
    const sessions = Math.max(0, totalSessions);
    const impostors = Math.min(Math.max(0, impostorCount), sessions);
    return (impostors + priorWeight * expected) / (sessions + priorWeight);
};

export interface InfinitumWeightInput {
    civilStreak: number;
    /** Ratio ya suavizado con `smoothedImpostorRatio`. */
    impostorRatio: number;
    /** Historial reciente, del más reciente al más antiguo (true = impostor). */
    roleSequence: boolean[];
    coolingDownFactor?: number;
    categoryFactor?: number;
    synergyFactor?: number;
    entropyLevel?: number;
    /** Ruido ya sorteado por el llamante (0..0,3×peso medio estimado). */
    noise?: number;
    quarantineRounds?: number;
}

export const calculateInfinitumWeightValue = (input: InfinitumWeightInput): number => {
    if ((input.quarantineRounds ?? 0) > 0) return 0.01;

    const cooling = input.coolingDownFactor ?? 1.0;
    const ratio = Math.max(input.impostorRatio, 0.001);
    const effectiveStreak = Math.max(0, input.civilStreak) * cooling;
    const vFk = 100 * Math.log(effectiveStreak + 2) * (1 / ratio);

    let vRs = 1.0;
    const history = input.roleSequence;
    if (history[0]) vRs = 0.05;
    else if (history[1]) vRs = 0.30;
    else if (history[2]) vRs = 0.60;

    const calculated = vFk * vRs * (input.categoryFactor ?? 1.0) * (input.synergyFactor ?? 1.0);
    const entropy = input.entropyLevel ?? 0;
    const finalWeight = calculated * (1 - entropy) + 100 * entropy;
    return finalWeight + (input.noise ?? 0);
};

/**
 * Tope de peso relativo: ningún peso supera `maxRatio`× la mediana de
 * los pesos positivos. Mantiene el orden y las diferencias moderadas,
 * pero impide selecciones casi deterministas (nuevo tras 1 ronda,
 * veterano que nunca ha sido impostor, etc.). Los pesos de cuarentena
 * (≈0) no se tocan.
 */
/**
 * Peso por racha civil para elegir Oráculo, Arquitecto y receptor de
 * Renuncia. La racha es pública (se ve en estadísticas), así que el
 * peso debe informar sin delatar: con el peso lineal anterior
 * (1 + racha, o racha a secas en el Oráculo) una racha de 15 pesaba
 * 15-16× una racha 0 y la ausencia de Oráculo señalaba al jugador.
 * Curva comprimida con asíntota 2,5×: 1 + 1,5·s/(s+4).
 *   s=0 → 1,00 · s=1 → 1,30 · s=4 → 1,75 · s=8 → 2,00 · s=15 → 2,18
 * Medido por simulación sembrada en test-balance (mesa de 6, 1
 * impostor, racha 15 frente a rachas 0): si ese jugador no es el
 * Oráculo, su probabilidad de ser impostor queda en el 22,3 %
 * (prior 16,7 %), frente al 37,3 % con el peso lineal anterior.
 */
export const streakWeight = (civilStreak: number): number => {
    const s = Math.max(0, civilStreak);
    return 1 + 1.5 * s / (s + 4);
};

/**
 * Arquitecto = primer jugador (propuesta de Jose, 2026-12-15): solo
 * puede serlo quien abre el orden de revelado, y si ese jugador es
 * impostor el Arquitecto no salta esa ronda. La fuga a resolver es
 * la ausencia: si el Arquitecto saliera siempre que el primero es
 * civil, que no salga delataría que es impostor. Por eso el salto
 * es probabilístico con q acotada para que, en el peor caso (la
 * mesa infiere perfectamente si hubo decisión), la probabilidad de
 * que el primero sea impostor dado que no saltó suba como máximo
 * 4 puntos sobre el prior k/n:
 *   P(imp | ausencia) = π / (π + (1-π)(1-q)) ≤ π + 0,04
 * Mesa de 6 con 1 impostor: q ≤ 0,232 y la ausencia deja al primero
 * en 20,7 % frente al prior 16,7 % (con q=1 sería 100 %).
 * Cuando salta, la mesa puede inferir que el primero es civil: es
 * la información que la propuesta acepta, la misma que hoy da saber
 * quién decide en fase previa.
 */
export const architectAbsencePosterior = (
    playerCount: number,
    impostorCount: number,
    triggerProbability: number
): number => {
    const prior = Math.min(0.95, Math.max(0.01,
        impostorCount / Math.max(2, playerCount)));
    const q = Math.min(1, Math.max(0, triggerProbability));
    return prior / (prior + (1 - prior) * (1 - q));
};

/** q máxima del Arquitecto para que la ausencia suba ≤4 puntos el prior. */
export const architectTriggerCap = (
    playerCount: number,
    impostorCount: number
): number => {
    const prior = Math.min(0.95, Math.max(0.01,
        impostorCount / Math.max(2, playerCount)));
    const posteriorCap = Math.min(0.99, prior + 0.04);
    return Math.max(0, 1 - (prior * (1 - posteriorCap)) /
        (posteriorCap * (1 - prior)));
};

/**
 * Oráculo previo al impostor con margen (propuesta de Jose,
 * 2026-12-15): decide en su turno natural, antes de que revele el
 * primer impostor, con al menos un jugador entre medias (distancia
 * ≥2) para que no sea «el siguiente es el impostor». Dos fugas a
 * acotar en el peor caso (identidad/ausencia inferidas por tiempo):
 * - Presencia: saber quién es el Oráculo acota al impostor a las
 *   posiciones posteriores al margen. Se aplana eligiendo al
 *   Oráculo con peso decreciente por posición (0,65^índice, además
 *   del peso por racha) y haciendo la probabilidad de salto
 *   proporcional al nº de elegibles: así P(Oráculo=o | impostor=i)
 *   crece con i en vez de concentrarse en i=o+2.
 * - Ausencia: si el impostor va primero o segundo no hay margen y
 *   el Oráculo no puede salir; el salto probabilístico (≤85 %, y
 *   menor cuanto menos margen hay) hace la ausencia ambigua.
 * Cifras exactas por enumeración (1 impostor, sin exclusiones):
 * mesa de 6, frecuencia 39 %, si se supiera el Oráculo la posición
 * más probable del impostor promedia 36 % (prior 16,7 %; hoy, con
 * fase previa nombrada y Oráculo en cualquier civil, 20 % seguro);
 * si se supiera la ausencia, P(impostor en las 2 primeras) = 55 %
 * (prior 33 %). En el flujo real la decisión va dentro de la
 * carcasa sin anunciar, así que el canal es solo el tiempo que
 * tarda cada turno, como en el resto de decisiones.
 */
export const ORACLE_MIN_DISTANCE = 2;
export const oracleTriggerProbability = (eligibleCount: number): number =>
    Math.min(0.85, 0.25 * Math.max(0, eligibleCount));
export const oraclePositionWeight = (index: number): number =>
    Math.pow(0.65, Math.max(0, index));

export const capWeightsRelative = (weights: number[], maxRatio = 3.5): number[] => {
    const positives = weights.filter(w => w > 0.1).sort((a, b) => a - b);
    if (positives.length === 0) return [...weights];
    const mid = Math.floor(positives.length / 2);
    const median = positives.length % 2 === 1
        ? positives[mid]
        : (positives[mid - 1] + positives[mid]) / 2;
    const cap = median * maxRatio;
    return weights.map(w => (w > cap ? cap : w));
};
