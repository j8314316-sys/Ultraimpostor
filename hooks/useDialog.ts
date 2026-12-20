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
                          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [contenteditable="true"], [tabindex]:not([tabindex="-1"])'
                      )
                  ).filter(el => {
                      // offsetParent es null en elementos fixed y en
                      // algunos navegadores con transform: se usa la
                      // caja real + visibilidad calculada. Fuera los
                      // ocultos (display:none, visibility:hidden) y
                      // los que viven bajo aria-hidden/inert.
                      if (el.closest('[aria-hidden="true"], [inert]')) return false;
                      if (el.getClientRects().length === 0) return false;
                      const style = window.getComputedStyle(el);
                      return style.visibility !== 'hidden' && style.display !== 'none';
                  })
                : [];

        // Foco inicial: el encabezado marcado [data-dialog-initial],
        // para que el lector de pantalla anuncie qué se ha abierto
        // y no solo «Cerrar» (la X solía ser el primer enfocable).
        // Excepciones deliberadas sin marca: formularios que abren
        // en su campo (guardar conjunto), anuncios con botón
        // principal enfocado al aparecer (Magistrado) y pantallas
        // secretas, que no son diálogos y usan foco neutro
        // (useInitialFocus). Si la marca no es visible de verdad
        // (drawer aún cerrado, aria-hidden/inert), primer control.
        const preferred = container?.querySelector<HTMLElement>('[data-dialog-initial]');
        const preferredVisible = preferred &&
            !preferred.closest('[aria-hidden="true"], [inert]') &&
            preferred.getClientRects().length > 0 &&
            window.getComputedStyle(preferred).visibility !== 'hidden' &&
            window.getComputedStyle(preferred).display !== 'none';
        const initial = preferredVisible ? preferred : focusables()[0];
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
            // El foco inicial suele estar en el título
            // ([data-dialog-initial], tabIndex -1): no está en
            // `items` y va antes que el primer control, así que un
            // Shift+Tab sin interceptar salía del diálogo a la
            // pantalla de detrás. Igual al final: un elemento
            // enfocado tras el último control (o el propio
            // contenedor) escapaba hacia adelante. Si el foco está
            // entre controles, el Tab natural ya se queda dentro.
            const inside = !!active && container.contains(active);
            const itemBefore = inside && items.some(item =>
                item !== active &&
                !!(active!.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_PRECEDING));
            const itemAfter = inside && items.some(item =>
                item !== active &&
                !!(active!.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING));
            if (e.shiftKey && !itemBefore) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && !itemAfter) {
                e.preventDefault();
                first.focus();
            }
        };

        document.addEventListener('keydown', onKeyDown, true);
        return () => {
            const index = dialogStack.indexOf(token);
            if (index !== -1) dialogStack.splice(index, 1);
            document.removeEventListener('keydown', onKeyDown, true);
            if (
                previouslyFocused &&
                previouslyFocused !== document.body &&
                document.contains(previouslyFocused) &&
                !(previouslyFocused as HTMLButtonElement).disabled &&
                previouslyFocused.getClientRects().length > 0
            ) {
                previouslyFocused.focus({ preventScroll: true });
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

/** Pila de paneles inline abiertos: Escape cancela solo el último. */
const inlineAlertStack: symbol[] = [];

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

    const restoreFocus = () => {
        requestAnimationFrame(() => {
            const target = restoreRef?.current ?? capturedRef.current;
            if (target && document.contains(target)) target.focus();
        });
    };

    const close = (action: () => void) => {
        // Solo se restaura el foco si estaba dentro del panel (o
        // perdido en body): si el usuario ya se fue a otro control,
        // cerrar el panel no debe arrancarle el foco de ahí.
        const active = document.activeElement;
        const shouldRestore = !active || active === document.body ||
            !!panelRef.current?.contains(active);
        action();
        if (shouldRestore) restoreFocus();
    };
    const closeRef = useRef(close);
    closeRef.current = close;

    useEffect(() => {
        if (!open) return;
        capturedRef.current = document.activeElement as HTMLElement | null;
        const safe = panelRef.current?.querySelector<HTMLElement>('[data-alert-cancel]');
        (safe ?? panelRef.current)?.focus();

        // Escape cancela el panel esté donde esté el foco dentro de
        // su diálogo: antes solo lo capturaba el onKeyDown del panel,
        // así que con el foco en el buscador el Escape cerraba el
        // drawer entero y la confirmación (restablecer, importar…)
        // quedaba abierta para la próxima vez que se abriera Ajustes.
        // Captura en window para ir antes que el listener del diálogo
        // contenedor (document, captura). Solo responde el panel
        // abierto más reciente, y nunca si el foco está en otro
        // diálogo anidado encima (ese Escape es suyo) o si el panel
        // vive en un drawer cerrado (inert).
        const token = Symbol('inline-alert');
        inlineAlertStack.push(token);
        const onKeyDownCapture = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            if (inlineAlertStack[inlineAlertStack.length - 1] !== token) return;
            const panel = panelRef.current;
            if (!panel || panel.closest('[inert]')) return;
            const target = e.target as HTMLElement | null;
            if (!panel.contains(target)) {
                const panelDialog = panel.parentElement
                    ?.closest('[role="dialog"], [role="alertdialog"]');
                const targetDialog = target
                    ?.closest?.('[role="dialog"], [role="alertdialog"]');
                if (targetDialog && targetDialog !== panelDialog) return;
            }
            e.preventDefault();
            e.stopPropagation();
            closeRef.current(() => onCancelRef.current());
        };
        window.addEventListener('keydown', onKeyDownCapture, true);
        return () => {
            const index = inlineAlertStack.indexOf(token);
            if (index !== -1) inlineAlertStack.splice(index, 1);
            window.removeEventListener('keydown', onKeyDownCapture, true);
        };
    }, [open ]);

    const onKeyDown = (e: React.KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        close(() => onCancelRef.current());
    };

    return { panelRef, onKeyDown, close };
}

/**
 * Foco inicial para vistas que sustituyen a la anterior sin ser
 * diálogos (puerta de paso, decisión de protocolo, resultados tras
 * descifrar): sin esto el foco del botón que avanzó se pierde a
 * <body> y el teclado/lector empieza de cero en cada pantalla.
 * Enfoca el elemento referenciado (título con tabIndex={-1} o el
 * botón principal) al montar o cuando cambia `key`. No anuncia
 * nada por sí solo: el lector lee el elemento enfocado, que en el
 * reparto es siempre texto público (nombre de quien recibe el
 * móvil) o ya revelado a su dueño, nunca el secreto antes de tiempo.
 * En pantallas secretas (decisiones, Oráculo) el foco inicial va a
 * un contenedor neutro («Decisión privada de…»), no al título que
 * dice el rol: ese título es la siguiente parada al deslizar.
 */
export function useInitialFocus<T extends HTMLElement = HTMLElement>(
    key: unknown = true
) {
    const ref = useRef<T | null>(null);
    useEffect(() => {
        if (key === false || key === null || key === undefined) return;
        ref.current?.focus({ preventScroll: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);
    return ref;
}

/**
 * Devuelve el foco tras resolver una confirmación inline cuyo
 * botón enfocado se desmonta (borrar/cancelar/caducar): sin esto
 * caía a <body>. Busca por selector en el siguiente fotograma,
 * cuando el disparador (o el destino estable) ya volvió al DOM.
 * Con `onlyIfFocusLost`, no roba el foco si el usuario ya tabuló
 * a otro control (caducidad de la ventana de confirmación).
 */
export function focusAfterRender(
    selector: string,
    options?: { onlyIfFocusLost?: boolean }
): void {
    requestAnimationFrame(() => {
        const active = document.activeElement;
        if (options?.onlyIfFocusLost && active && active !== document.body &&
            document.contains(active)) {
            return;
        }
        document.querySelector<HTMLElement>(selector)
            ?.focus({ preventScroll: true });
    });
}
