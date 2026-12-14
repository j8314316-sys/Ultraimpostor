import React, { useEffect, useRef } from 'react';

/**
 * Accesibilidad de diálogos/drawers (Fase 4): trampa de foco, Escape
 * para cerrar y restauración del foco al elemento que lo abrió.
 * Devuelve la ref que debe llevar el contenedor del diálogo
 * (role="dialog" aria-modal="true" aria-label=...).
 *
 * Si el diálogo se monta solo cuando está abierto, pasa open=true.
 * Si permanece montado cerrado (drawers), pasa su isOpen y marca el
 * contenedor con inert/aria-hidden + visibility cuando esté cerrado.
 */
/**
 * Pila de diálogos abiertos: solo el último (el anidado más
 * interior) responde a Escape y a la trampa de Tab. Sin pila, cada
 * diálogo escucha en captura sobre document y `stopPropagation` no
 * detiene a los demás listeners del mismo nodo: un Escape cerraba
 * el perfil y también el drawer de Ajustes que lo contenía.
 */
const dialogStack: symbol[] = [];

export function useDialogA11y<T extends HTMLElement = HTMLDivElement>(
    open: boolean,
    onClose: () => void
) {
    const ref = useRef<T | null>(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    // Drawer cerrado: fuera del orden de tabulación y de AT.
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        if (open) {
            el.removeAttribute('inert');
            el.removeAttribute('aria-hidden');
        } else {
            el.setAttribute('inert', '');
            el.setAttribute('aria-hidden', 'true');
        }
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const token = Symbol('dialog');
        dialogStack.push(token);
        const isTop = () => dialogStack[dialogStack.length - 1] === token;
        const container = ref.current;
        const previouslyFocused = document.activeElement as HTMLElement | null;

        const focusables = () =>
            container
                ? Array.from(
                      container.querySelectorAll<HTMLElement>(
                          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
                      )
                  ).filter(el => el.offsetParent !== null || el === document.activeElement)
                : [];

        // Foco inicial: primer control, o el propio contenedor.
        const initial = focusables()[0];
        if (initial) initial.focus();
        else if (container) {
            container.setAttribute('tabindex', '-1');
            container.focus();
        }

        const onKeyDown = (e: KeyboardEvent) => {
            // Solo el diálogo superior de la pila responde.
            if (!isTop()) return;
            if (e.key === 'Escape') {
                // Un alertdialog inline abierto dentro captura su
                // propio Escape (cancela solo el panel, no el drawer).
                if ((e.target as HTMLElement | null)?.closest?.('[data-inline-alert]')) return;
                e.stopPropagation();
                onCloseRef.current();
                return;
            }
            if (e.key !== 'Tab' || !container) return;
            const items = focusables();
            if (items.length === 0) {
                e.preventDefault();
                return;
            }
            const first = items[0];
            const last = items[items.length - 1];
            const active = document.activeElement as HTMLElement | null;
            if (e.shiftKey && (active === first || !container.contains(active))) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && (active === last || !container.contains(active))) {
                e.preventDefault();
                first.focus();
            }
        };

        document.addEventListener('keydown', onKeyDown, true);
        return () => {
            const index = dialogStack.indexOf(token);
            if (index !== -1) dialogStack.splice(index, 1);
            document.removeEventListener('keydown', onKeyDown, true);
            if (previouslyFocused && document.contains(previouslyFocused)) {
                previouslyFocused.focus();
            }
        };
    }, [open]);

    return ref;
}

/** true si hay movimiento reducido: ajuste in-app o sistema. */
export function prefersReducedMotion(): boolean {
    try {
        if (document.documentElement.getAttribute('data-motion') === 'reduced') return true;
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
        return false;
    }
}

/**
 * Alertdialog inline (panel de confirmación dentro de una pantalla,
 * no modal): al abrir enfoca la opción segura ([data-alert-cancel]),
 * Escape cancela solo el panel y al cerrar el foco vuelve al
 * disparador (capturado al abrir, o restoreRef si el disparador se
 * desmonta mientras el panel está abierto).
 */
export function useInlineAlertDialog(
    open: boolean,
    onCancel: () => void,
    restoreRef?: React.RefObject<HTMLElement | null>
) {
    const panelRef = useRef<HTMLDivElement | null>(null);
    const capturedRef = useRef<HTMLElement | null>(null);
    const onCancelRef = useRef(onCancel);
    onCancelRef.current = onCancel;

    useEffect(() => {
        if (!open) return;
        capturedRef.current = document.activeElement as HTMLElement | null;
        const safe = panelRef.current?.querySelector<HTMLElement>('[data-alert-cancel]');
        (safe ?? panelRef.current)?.focus();
    }, [open ]);

    const restoreFocus = () => {
        requestAnimationFrame(() => {
            const target = restoreRef?.current ?? capturedRef.current;
            if (target && document.contains(target)) target.focus();
        });
    };

    const close = (action: () => void) => {
        action();
        restoreFocus();
    };

    const onKeyDown = (e: React.KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        close(() => onCancelRef.current());
    };

    return { panelRef, onKeyDown, close };
}
