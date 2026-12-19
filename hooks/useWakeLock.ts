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
 * pantalla del reloj/debate tiene su propio wake lock con reposo
 * atenuado y suelta a los 10 min (hooks/useClockRest.ts).
 *
 * El sistema libera el bloqueo al ocultar la pestaña o con el
 * ahorro de batería; al volver a primer plano se vuelve a pedir.
 * Si el navegador no lo soporta o lo rechaza, no pasa nada: la app
 * funciona igual, solo sin la garantía de pantalla encendida.
 */
export function useWakeLock(active: boolean): void {
    useEffect(() => {
        if (!active || !('wakeLock' in navigator)) return;
        let sentinel: WakeLockSentinel | null = null;
        let requesting = false;
        let cancelled = false;

        const request = async () => {
            // Sin guarda de petición en vuelo, un bloqueo/desbloqueo
            // rápido lanzaba una segunda petición antes de resolver
            // la primera: la primera quedaba huérfana (nadie la
            // liberaba) y la pantalla seguía encendida en
            // resultados/reposo hasta ocultar la pestaña.
            if (cancelled || document.hidden || sentinel || requesting) return;
            requesting = true;
            try {
                const next = await navigator.wakeLock.request('screen');
                if (cancelled || sentinel) {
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

        void request();
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            cancelled = true;
            document.removeEventListener('visibilitychange', onVisibility);
            const current = sentinel;
            sentinel = null;
            if (current) void current.release().catch(() => { /* ya liberado */ });
        };
    }, [active]);
}
