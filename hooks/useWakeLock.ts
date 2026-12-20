import { useEffect } from 'react';

/**
 * Mantiene la pantalla encendida mientras `active` sea true
 * (Screen Wake Lock API). Pensado para las fases en las que el
 * móvil pasa de mano en mano revelando roles: sin esto, el tiempo
 * de espera de pantalla del sistema (a menudo 30 s) puede apagarla
 * a mitad del paso si alguien se entretiene, y despertar el móvil
 * con una carta a medio revelar es justo lo que no queremos.
 *
 * No se usa en setup ni tras descifrar: ahí el móvil reposa sobre
 * la mesa y que la pantalla duerma ahorra batería y calor. La
 * pantalla del reloj/debate también lo pide mientras el reloj
 * corre (ResultsView), independiente del reposo atenuado.
 *
 * Caducidad por inactividad (revisión general 2026-12-19): si el
 * móvil se abandona a mitad de reparto, el bloqueo se suelta a los
 * 10 min sin tocar para que el sistema pueda apagar la pantalla
 * (batería y quemado OLED con una carta estática); cualquier toque
 * o tecla lo vuelve a pedir y re-arma el plazo. La carta ya se
 * tapa sola al ocultar la app, así que soltar no expone el secreto.
 *
 * El sistema libera el bloqueo al ocultar la pestaña o con el
 * ahorro de batería; al volver a primer plano se vuelve a pedir.
 * Si el navegador no lo soporta o lo rechaza, no pasa nada: la app
 * funciona igual, solo sin la garantía de pantalla encendida.
 */

/** Sin tocar durante este tiempo, el wake lock caduca. */
export const WAKE_LOCK_IDLE_RELEASE_MS = 10 * 60 * 1000;

export function useWakeLock(active: boolean): void {
    useEffect(() => {
        if (!active || !('wakeLock' in navigator)) return;
        let sentinel: WakeLockSentinel | null = null;
        let requesting = false;
        let cancelled = false;
        let expired = false;
        let idleTimer = 0;

        const releaseCurrent = () => {
            const current = sentinel;
            sentinel = null;
            if (current) void current.release().catch(() => { /* ya liberado */ });
        };

        const armIdleTimer = () => {
            window.clearTimeout(idleTimer);
            idleTimer = window.setTimeout(() => {
                expired = true;
                releaseCurrent();
            }, WAKE_LOCK_IDLE_RELEASE_MS);
        };

        const request = async () => {
            // Sin guarda de petición en vuelo, un bloqueo/desbloqueo
            // rápido lanzaba una segunda petición antes de resolver
            // la primera: la primera quedaba huérfana (nadie la
            // liberaba) y la pantalla seguía encendida en
            // resultados/reposo hasta ocultar la pestaña.
            if (cancelled || expired || document.hidden || sentinel || requesting) return;
            requesting = true;
            try {
                const next = await navigator.wakeLock.request('screen');
                if (cancelled || expired || sentinel) {
                    void next.release().catch(() => { /* ya liberado */ });
                    return;
                }
                sentinel = next;
                next.addEventListener('release', () => {
                    if (sentinel === next) sentinel = null;
                });
            } catch {
                // Rechazado (ahorro de batería, pestaña oculta…):
                // se reintentará al volver a primer plano.
                if (!cancelled) sentinel = null;
            } finally {
                requesting = false;
            }
        };

        const onVisibility = () => {
            if (!document.hidden) void request();
        };
        const onActivity = () => {
            // Tocar vuelve a pedir el bloqueo siempre (request ya
            // se protege de duplicados): tras la caducidad, tras un
            // rechazo inicial (ahorro de batería) o si el sistema
            // soltó el sentinel en visible, antes no se reintentaba
            // hasta ocultar y mostrar la pestaña.
            expired = false;
            void request();
            armIdleTimer();
        };

        armIdleTimer();
        void request();
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('pointerdown', onActivity, { passive: true });
        window.addEventListener('keydown', onActivity);
        return () => {
            cancelled = true;
            window.clearTimeout(idleTimer);
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('pointerdown', onActivity);
            window.removeEventListener('keydown', onActivity);
            const current = sentinel;
            sentinel = null;
            if (current) void current.release().catch(() => { /* ya liberado */ });
        };
    }, [active]);
}
