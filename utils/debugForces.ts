import type { GameState } from '../types';

export type DebugState = GameState['debugState'];

/**
 * Forzados del modo Centinela: se arman en la consola, se aplican a
 * la SIGUIENTE ronda generada y se consumen al generarla. Antes
 * quedaban armados para siempre y, al cerrar la consola, seguían
 * afectando a partidas reales sin ningún indicador visible: la mesa
 * jugaba rondas forzadas sin saberlo y la progresión las contaba
 * como «sin trampa». La regla ahora es de un solo uso y, mientras
 * haya algo armado, setup lo anuncia (marco + distintivo) aunque la
 * consola esté cerrada.
 */
export const armedDebugForces = (debug: DebugState): string[] => {
    const armed: string[] = [];
    if (debug.forceTroll) armed.push(`troll:${debug.forceTroll}`);
    if (debug.forceArchitect) armed.push('arquitecto');
    if (debug.forceRenuncia) armed.push('renuncia');
    if (debug.forceSifon) armed.push('sifon');
    if (debug.forcePrisma) armed.push('prisma');
    if (debug.forcePrismaLite) armed.push('prisma-lite');
    if (debug.forceBreakProtocol) armed.push(`ruptura:${debug.forceBreakProtocol}`);
    const impostors = debug.forceImpostorIds?.length ?? 0;
    if (impostors > 0) armed.push(`impostores:${impostors}`);
    return armed;
};

export const hasArmedDebugForces = (debug: DebugState): boolean =>
    armedDebugForces(debug).length > 0;

/** Estado debug sin ningún forzado armado (consola y easter egg intactos). */
export const clearedDebugForces = (debug: DebugState): DebugState => ({
    ...debug,
    forceTroll: null,
    forceArchitect: false,
    forceRenuncia: false,
    forceSifon: false,
    forcePrisma: false,
    forcePrismaLite: false,
    forceBreakProtocol: null,
    forceImpostorIds: [],
});
