/**
 * Modo reposo de la pantalla del reloj (debate, antes de descifrar).
 *
 * El móvil puede quedarse 5-15 minutos sobre la mesa con esa
 * pantalla estática. En un panel OLED eso es justo lo que marca
 * quemado a la larga, y gasta batería y calor sin aportar nada:
 * la partida está en la mesa, no en la pantalla.
 *
 * Umbrales aprobados por Jose (2026-12-19):
 * - A los 60 s sin tocar, reposo: atenuado a brillo mínimo y
 *   animaciones en bucle paradas.
 * - Cada minuto en reposo, el contenido se desplaza unos píxeles
 *   (anti-quemado), de forma imperceptible.
 * - A los 10 min sin tocar se suelta el wake lock y el sistema
 *   puede apagar la pantalla; el reloj va por marcas de tiempo,
 *   así que al volver muestra el transcurrido real.
 */

/** Inactividad hasta entrar en reposo (atenuado). */
export const CLOCK_REST_AFTER_MS = 60_000;

/** Inactividad hasta soltar el wake lock (la pantalla puede dormir). */
export const CLOCK_REST_WAKE_LOCK_RELEASE_MS = 600_000;

/** Cadencia del desplazamiento anti-quemado en reposo. */
export const CLOCK_REST_SHIFT_MS = 60_000;

/**
 * Desvanecimiento del velo al entrar en reposo (pedido de Jose
 * 2026-12-19: más suave que los 1,5 s lineales de la primera
 * versión). 4 s con la curva in-out del sistema de movimiento
 * (--ev-ease-in-out en index.css): arranca y aterriza sin tirón.
 * Al despertar, fundido corto con ease-out: se siente inmediato
 * al tocar, pero sin golpe. Movimiento reducido y modo ligero
 * los acortan por CSS global (transition-duration !important).
 */
export const CLOCK_REST_FADE_IN_MS = 4_000;
export const CLOCK_REST_FADE_OUT_MS = 600;

/** El aviso «Toca para despertar» aparece cuando el velo ya casi
 *  ha caído, y se va rápido al despertar: nada aparece de golpe. */
export const CLOCK_REST_HINT_DELAY_MS = 1_600;
export const CLOCK_REST_HINT_FADE_IN_MS = 2_000;
export const CLOCK_REST_HINT_FADE_OUT_MS = 300;

/** Desplazamiento anti-quemado: deriva lenta, no un paso. */
export const CLOCK_REST_SHIFT_TRANSITION_MS = 4_000;

/**
 * Posiciones del desplazamiento anti-quemado, en píxeles. Recorrido
 * corto y sin saltos bruscos entre pasos consecutivos: ningún píxel
 * queda encendido fijo y el movimiento no se nota de reojo.
 */
export const CLOCK_REST_OFFSETS: readonly { x: number; y: number }[] = [
    { x: 0, y: 0 },
    { x: 3, y: 2 },
    { x: 4, y: -2 },
    { x: 1, y: -4 },
    { x: -3, y: -3 },
    { x: -4, y: 1 },
    { x: -1, y: 4 },
    { x: 2, y: 3 },
];

export type ClockRestPhase = 'awake' | 'resting' | 'released';

/** Fase del reposo según el tiempo sin tocar la pantalla. */
export function clockRestPhase(idleMs: number): ClockRestPhase {
    if (idleMs >= CLOCK_REST_WAKE_LOCK_RELEASE_MS) return 'released';
    if (idleMs >= CLOCK_REST_AFTER_MS) return 'resting';
    return 'awake';
}

/** Desplazamiento anti-quemado para el paso dado (cíclico). */
export function clockRestOffset(step: number): { x: number; y: number } {
    const count = CLOCK_REST_OFFSETS.length;
    const index = ((Math.floor(step) % count) + count) % count;
    return CLOCK_REST_OFFSETS[index];
}
