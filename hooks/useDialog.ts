import { useEffect, useRef } from 'react';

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
            if (e.key === 'Escape') {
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
            document.removeEventListener('keydown', onKeyDown, true);
            if (previouslyFocused && document.contains(previouslyFocused)) {
                previouslyFocused.focus();
            }
        };
    }, [open]);

    return ref;
}

/** true si el usuario pide movimiento reducido en su sistema. */
export function prefersReducedMotion(): boolean {
    try {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
        return false;
    }
}
