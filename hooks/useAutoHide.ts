import { useEffect, useRef } from 'react';

/**
 * Secreto pass-and-play: si la app pasa a segundo plano con la carta
 * revelada (bloqueo de pantalla, cambio de app, cortina de
 * notificaciones, alt-tab en escritorio), la carta se tapa sola.
 * Sin esto, el secreto quedaba en pantalla al volver —y en la
 * miniatura de «recientes» de Android— para quien tuviera el móvil
 * en la mano, que puede no ser el jugador de ese turno.
 *
 * `active` acota cuándo hay algo que tapar; `onHide` debe limitarse
 * a tapar, sin avanzar la partida: una interrupción no significa
 * que el jugador haya leído su carta.
 */
export const useAutoHideOnBackground = (active: boolean, onHide: () => void) => {
    const onHideRef = useRef(onHide);
    onHideRef.current = onHide;

    useEffect(() => {
        if (!active) return;
        const hide = () => onHideRef.current();
        const onVisibility = () => {
            if (document.hidden) hide();
        };
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('pagehide', hide);
        window.addEventListener('blur', hide);
        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('pagehide', hide);
            window.removeEventListener('blur', hide);
        };
    }, [active]);
};
