import type { GameState } from '../types';
import { APP_VERSION } from './appVersion';
import { armedDebugForces } from './debugForces';

export interface DebugDiagnosticsEnv {
    now: Date;
    viewportWidth: number;
    viewportHeight: number;
    devicePixelRatio: number;
    userAgent: string;
    /** Tamaño en caracteres por clave de localStorage (nunca valores). */
    storageSizes: Record<string, number>;
    serviceWorkerControlled: boolean;
    reducedMotion: boolean;
    online: boolean;
}

/**
 * Informe de diagnóstico para pegar a quien depura (p. ej. en el
 * chat con Muse) cuando algo falla en el móvil. Por diseño NO
 * contiene el secreto de ninguna ronda: ni palabra, ni impostores,
 * ni nombres de jugador; solo conteos, ajustes y entorno. Así se
 * puede copiar en mesa sin filtrar la partida.
 */
export const buildDebugDiagnostics = (
    gameState: GameState,
    env: DebugDiagnosticsEnv,
): string => {
    const s = gameState.settings;
    const activeModes = [
        s.hintMode && 'pistas',
        s.trollMode && 'troll',
        s.partyMode && 'fiesta',
        s.architectMode && 'arquitecto',
        s.oracleMode && 'oraculo',
        s.vanguardiaMode && 'vanguardia',
        s.nexusMode && 'nexus',
        s.renunciaMode && 'renuncia',
        s.protocolMagistrado && 'magistrado',
        s.useSifonMode && 'sifon',
        s.usePrismaMode && 'prisma',
        s.usePrismaLiteMode && 'prisma-lite',
        s.memoryModeConfig?.enabled && 'memoria',
        s.rotationMode && 'rotacion',
        s.explorerMode && 'explorador',
    ].filter(Boolean).join(', ') || 'ninguno';
    const armed = armedDebugForces(gameState.debugState);
    const storage = Object.entries(env.storageSizes)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, size]) => `  ${key}: ${size}`)
        .join('\n') || '  (vacío)';

    return [
        `Entrevelo v${APP_VERSION} — diagnóstico Centinela`,
        `Fecha: ${env.now.toISOString()}`,
        `Pantalla: ${env.viewportWidth}x${env.viewportHeight} @${env.devicePixelRatio}x`,
        `Agente: ${env.userAgent}`,
        `En línea: ${env.online ? 'sí' : 'no'} · SW controlando: ${env.serviceWorkerControlled ? 'sí' : 'no'} · Movimiento reducido: ${env.reducedMotion ? 'sí' : 'no'}`,
        `Fase: ${gameState.phase} · Tema: ${gameState.theme} · Layout: ${s.useTabbedLayout ? 'pestañas' : 'clásico'}`,
        `Mesa: ${gameState.players.length} jugadores, ${gameState.impostorCount} impostor(es) configurados`,
        `Modos activos: ${activeModes}`,
        `Revelado: ${s.revealMethod} · discreto: ${s.discreetRevealMode ? 'sí' : 'no'} · ligero: ${s.performancePreference ?? (s.performanceMode ? 'on' : 'auto')} · texto grande: ${s.largeText ? 'sí' : 'no'}`,
        `Categorías seleccionadas: ${s.selectedCategories.length}`,
        `Historial: ronda ${gameState.history.roundCounter}, paranoia ${gameState.history.paranoiaLevel}%, enfriamiento ${gameState.history.coolingDownRounds ?? 0}, registros ${gameState.history.matchLogs.length}`,
        `Centinela: consola ${gameState.debugState.isEnabled ? 'abierta' : 'cerrada'}, forzados armados: ${armed.length ? armed.join(', ') : 'ninguno'}`,
        'localStorage (tamaños, sin valores):',
        storage,
    ].join('\n');
};

/** Tamaños por clave sin leer valores a ningún informe. */
export const storageSizes = (storage: Storage): Record<string, number> => {
    const sizes: Record<string, number> = {};
    for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key) sizes[key] = storage.getItem(key)?.length ?? 0;
    }
    return sizes;
};
