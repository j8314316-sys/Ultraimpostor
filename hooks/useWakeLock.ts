import { useEffect } from 'react';

/**
 * Mantiene la pantalla encendida mientras `active` sea true
 * (Screen Wake Lock API). Pensado para las fases en las que el
 * móvil pasa de mano en mano revelando roles: sin esto, el tiempo
 * de espera de pantalla del sistema (a menudo 30 s) puede apagarla
 * a mitad del paso si alguien se entretiene, y despertar el móvil
 * con una carta a medio revelar es justo lo que no queremos.
 *
 * No se usa en setup ni en resultados/debate: ahí el móvil reposa
 * sobre la mesa y que la pantalla duerma ahorra batería y calor
 * (el temporizador ambiental va por deadline, no necesita pantalla).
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
        let cancelled = false;

        const request = async () => {
            if (cancelled || document.hidden || sentinel) return;
            try {
                const next = await navigator.wakeLock.request('screen');
                if (cancelled) {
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
                sentinel = null;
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
