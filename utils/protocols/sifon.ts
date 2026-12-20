import { GamePlayer, CategoryData, SifonData, SifonDecision } from '../../types';
import { shouldApplyDecision } from './decisionGuard';
import { impostorHintWord, pickHints } from '../lexicon/wordSelection';

/**
 * PROTOCOLO SIFÓN
 * Dilema del prisionero asimétrico entre impostores.
 *
 * Tres caminos:
 *  - sifon:     El activo obtiene 2 pistas. Sus aliados quedan a ciegas.
 *               Los civiles que revelan DESPUÉS reciben una notificación
 *               de filtración con las pistas exactas (equilibrio de suma cero),
 *               salvo el primer civil tras el sifonador: si este revela el
 *               primero, ese civil lo identificaría como único anterior.
 *               Si es el único civil posterior, no hay filtración esa ronda.
 *  - silence:   El activo opera sin pistas. El resto no se ve afectado.
 *  - integrity: El activo conserva su pista estándar y el dilema
 *               se propaga al siguiente impostor elegible (cascada).
 */

/**
 * Devuelve el id del próximo impostor candidato a activar el Sifón.
 * El Último impostor del orden de revelación NUNCA es candidato
 * (regla del "Excluido Final": siempre hay al menos un aliado
 *  que puede ser sifonado para que el dilema sea real).
 */
export const getNextSifonCandidate = (
    players: GamePlayer[],
    currentIndex: number
): string | null => {
    const impostorIndices = players
        .map((p, idx) => (p.isImp ? idx : -1))
        .filter(idx => idx !== -1);

    // Necesitamos al menos 2 impostores para que el dilema sea válido
    if (impostorIndices.length < 2) return null;

    const lastImpostorIndex = impostorIndices[impostorIndices.length - 1];

    for (let i = currentIndex + 1; i < players.length; i++) {
        if (players[i].isImp && i !== lastImpostorIndex) {
            // Sin civil posterior, sifonar sería gratis (la
            // filtración no llegaría a nadie): vale para el primer
            // candidato y para cada paso de la cascada.
            const hasCivilAfter = players.some((p, idx) => idx > i && !p.isImp);
            if (hasCivilAfter) return players[i].id;
        }
    }
    return null;
};

export const applySifonDecision = (
    decision: SifonDecision,
    gameData: GamePlayer[],
    sifonData: SifonData,
    wordPair: CategoryData,
    expectedActivePlayerId?: string
): { updatedGameData: GamePlayer[]; updatedSifonData: SifonData } => {

    // Idempotencia: resuelta o dirigida a otro candidato (doble toque
    // tras la cascada de integrity) no se reaplica.
    if (!shouldApplyDecision(sifonData.decision, sifonData.activePlayerId, expectedActivePlayerId)) {
        return { updatedGameData: gameData, updatedSifonData: sifonData };
    }

    // Clonar para no mutar el estado original
    const updatedSifonData: SifonData = {
        ...sifonData,
        leakedHints: [...sifonData.leakedHints],
        siphonedImpostorsIds: [...sifonData.siphonedImpostorsIds],
        integrityPlayerIds: [...(sifonData.integrityPlayerIds || [])],
        decision,
        timestamp: Date.now()
    };
    let updatedGameData = [...gameData];

    const activeImpIndex = updatedGameData.findIndex(
        p => p.id === sifonData.activePlayerId
    );

    // Guardia: si el activo no existe, salida segura sin modificar nada
    if (activeImpIndex === -1) {
        console.error('[SIFON] activePlayerId no encontrado en gameData');
        return { updatedGameData, updatedSifonData };
    }

    if (decision === 'sifon') {
        // --- CONSOLIDACIÓN TOTAL ---
        // El sifonador recibe hasta 2 pistas; sus aliados quedan a ciegas.
        // Los civiles que aún no han revelado reciben la filtración.
        const hints = pickHints(wordPair, 2);
        // Sin pistas reales no hay nada que robar ni filtrar: lista
        // vacía y ningún aliado marcado víctima (auditoría 3). La
        // interfaz ya deshabilita robar sin pistas; esto cierra
        // también la vía directa.
        const leaked = hints;

        updatedSifonData.leakedHints = leaked;

        // Primer civil tras el sifonador: excluido de la filtración
        // siempre que haya otro civil posterior que la reciba; si es
        // el único, la filtración no se entrega (antes que identificar
        // al sifonador como único jugador anterior).
        const civiliansAfter = updatedGameData
            .map((p, idx) => ({ p, idx }))
            .filter(({ p, idx }) => !p.isImp && idx > activeImpIndex);
        const excludedCivilIndex = civiliansAfter.length > 0
            ? civiliansAfter[0].idx : -1;

        const siphonerName = gameData.find(p => p.id === sifonData.activePlayerId)?.name || 'Desconocido';

        updatedGameData = updatedGameData.map((p, index) => {
            if (p.id === sifonData.activePlayerId) {
                // Sin categoría excluida de Vanguardia: ya lleva las
                // pistas robadas (como silencio/víctima, sin doble
                // compensación).
                return { ...p, word: leaked.length > 1 ? `PISTAS: 1) ${leaked[0]} | 2) ${leaked[1]}` : impostorHintWord(leaked[0] ?? 'Sin pista en esta categoría'), isSiphoner: leaked.length > 0, oracleChosen: false, oracleTriggered: false, vanguardiaExcludedCategory: undefined };
            }
            if (leaked.length > 0 && p.isImp && index > activeImpIndex) {
                // Aliado impostor que aún no ha revelado: queda sifonado.
                // Quien ya reveló (p. ej. tras Integridad) conserva la
                // pista que vio: no se le puede des-ver.
                updatedSifonData.siphonedImpostorsIds.push(p.id);
                return { ...p, word: `Tu compañero impostor ${siphonerName} te ha robado la pista`, isSiphoned: true, oracleChosen: false, oracleTriggered: false, vanguardiaExcludedCategory: undefined };
            }
            if (leaked.length > 0 && !p.isImp && index > activeImpIndex && index !== excludedCivilIndex) {
                // Civil posterior no inmediato: recibe la filtración.
                return { ...p, leakedSifonHints: leaked };
            }
            return p;
        });
    } else if (decision === 'silence') {
        // --- SILENCIO ABSOLUTO ---
        // El activo opera sin pistas. El resto no cambia. Si era
        // Vanguardia conserva la bandera: sigue siendo quien debe
        // empezar a hablar, solo pierde la compensación.
        updatedGameData = updatedGameData.map(p => {
            if (p.id === sifonData.activePlayerId) {
                return { ...p, word: 'MODO FANTASMA \u2014 SIN PISTAS', oracleChosen: false, oracleTriggered: false, vanguardiaExcludedCategory: undefined };
            }
            return p;
        });
    } else if (decision === 'integrity') {
        if (!updatedSifonData.integrityPlayerIds!.includes(sifonData.activePlayerId)) {
            updatedSifonData.integrityPlayerIds!.push(sifonData.activePlayerId);
        }
        // --- INTEGRIDAD EN CASCADA ---
        // El activo conserva su pista estándar.
        // El dilema se propaga al siguiente impostor elegible.
        const nextCandidateId = getNextSifonCandidate(updatedGameData, activeImpIndex);
        if (nextCandidateId) {
            updatedSifonData.activePlayerId = nextCandidateId;
            updatedSifonData.decision = 'pending';
        }
        // Si no hay siguiente candidato (todos pasaron la cascada),
        // el Sifón se resuelve sin efecto — el juego continúa normalmente.
        // La decisión queda 'integrity' (no 'pending') para no reabrir
        // el dilema en bucle para el mismo jugador.
    }

    // Eliminar ids duplicados en siphonedImpostorsIds (por si hubo mutación previa)
    updatedSifonData.siphonedImpostorsIds = [
        ...new Set(updatedSifonData.siphonedImpostorsIds)
    ];

    return { updatedGameData, updatedSifonData };
};
