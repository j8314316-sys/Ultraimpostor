import { ProgressionUnlockEvent } from '../../types';

/**
 * Cola de desbloqueos pendientes de enseñar. El tope existe para que
 * una mesa enorme (o varias rondas sin pasar por resultados
 * descifrados) no encadene cientos de popups, pero NUNCA se descarta
 * en silencio: lo que excede se agrupa por jugador en un resumen que
 * conserva el número, los nombres y la XP total. Los eventos de
 * prestigio no se agrupan (tienen su propia secuencia).
 */
export const MAX_PENDING_UNLOCKS = 60;

const playerOf = (event: ProgressionUnlockEvent): string => {
    if (event.playerName) return event.playerName;
    const desc = event.description || '';
    const colon = desc.indexOf(': ');
    return colon > 0 ? desc.slice(0, colon) : 'La mesa';
};

const summarize = (events: ProgressionUnlockEvent[]): ProgressionUnlockEvent[] => {
    const byPlayer = new Map<string, ProgressionUnlockEvent[]>();
    for (const event of events) {
        const player = playerOf(event);
        const group = byPlayer.get(player);
        if (group) group.push(event);
        else byPlayer.set(player, [event]);
    }
    return [...byPlayer.entries()].map(([player, group]) => {
        if (group.length === 1) return group[0];
        const names = group.map(e => e.name);
        const shown = names.slice(0, 8).join(', ');
        const rest = names.length > 8 ? ` y ${names.length - 8} más` : '';
        return {
            type: 'trophy' as const,
            id: `resumen-${player}-${group.length}-${group[0].id}`,
            name: `${group.length} desbloqueos`,
            description: `${shown}${rest}`,
            playerName: player,
            xpGained: group.reduce((sum, e) => sum + (e.xpGained || 0), 0),
            icon: '🏅',
        };
    });
};

export const mergePendingUnlocks = (
    previous: ProgressionUnlockEvent[],
    incoming: ProgressionUnlockEvent[],
    cap: number = MAX_PENDING_UNLOCKS
): ProgressionUnlockEvent[] => {
    const all = [...previous, ...incoming];
    if (all.length <= cap) return all;

    // Se agrupan los más antiguos (sin tocar prestigios) hasta caber.
    // Si ni agrupando todo lo agrupable se cabe (p. ej. >cap
    // prestigios), se devuelve la cola entera: mejor larga que muda.
    let chunkSize = all.length - cap + 1;
    for (;;) {
        const chunk: ProgressionUnlockEvent[] = [];
        const rest: ProgressionUnlockEvent[] = [];
        for (const event of all) {
            if (event.type !== 'prestige' && chunk.length < chunkSize) chunk.push(event);
            else rest.push(event);
        }
        const merged = [...summarize(chunk), ...rest];
        if (merged.length <= cap || chunk.length >= all.filter(e => e.type !== 'prestige').length) {
            return merged;
        }
        chunkSize += merged.length - cap;
    }
};
