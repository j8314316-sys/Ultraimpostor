/**
 * Idempotencia de decisiones de protocolo (Fase 1).
 *
 * Una decisión solo se aplica si sigue 'pending'. Un doble toque, un
 * reintento de render o una segunda invocación del handler con la
 * decisión ya resuelta no reaplica Renuncia/Sifón/Prisma. La cascada
 * de Sifón (integrity) vuelve a 'pending' con otro jugador activo, así
 * que la guarda por jugador activo evita que el segundo toque del
 * mismo gesto salte también al siguiente candidato.
 */
export const shouldApplyDecision = (
    currentDecision: string | undefined,
    currentActivePlayerId: string | undefined,
    expectedActivePlayerId?: string
): boolean => {
    if (currentDecision !== 'pending') return false;
    if (expectedActivePlayerId !== undefined && currentActivePlayerId !== expectedActivePlayerId) {
        return false;
    }
    return true;
};
