import { useCallback, useId, useRef } from 'react';
import type { KeyboardEvent } from 'react';

/**
 * Patrón tablist completo (APG) para las pestañas de la app:
 * tablist/tab/tabpanel enlazados por id, tabindex itinerante (solo
 * la pestaña activa entra en el orden de tabulación) y flechas
 * ←/→ + Inicio/Fin con activación automática (el panel cambia al
 * instante, sin coste, así que no hace falta Enter para confirmar).
 *
 * Antes las pestañas eran botones con aria-pressed en un grupo:
 * comunicaban estado, pero un lector/teclado no sabía que eran
 * pestañas ni podía recorrerlas con flechas. Los grupos que NO son
 * pestañas (filtros, opciones de decisión, interruptores) siguen
 * con aria-pressed a propósito.
 */
export function useTabList<T extends string>(
    ids: readonly T[],
    active: T,
    onSelect: (id: T) => void,
) {
    const base = useId().replace(/[^a-zA-Z0-9]/g, '');
    const tabRefs = useRef(new Map<T, HTMLButtonElement>());

    const onKeyDown = useCallback((event: KeyboardEvent) => {
        const index = ids.indexOf(active);
        if (index === -1) return;
        let next: number | null = null;
        if (event.key === 'ArrowRight') next = (index + 1) % ids.length;
        else if (event.key === 'ArrowLeft') next = (index - 1 + ids.length) % ids.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = ids.length - 1;
        if (next === null) return;
        event.preventDefault();
        const id = ids[next];
        onSelect(id);
        // El foco sigue a la pestaña activada (activación automática);
        // el elemento ya existe, solo cambia su tabindex.
        tabRefs.current.get(id)?.focus();
    }, [ids, active, onSelect]);

    const tabListProps = {
        role: 'tablist' as const,
        'aria-orientation': 'horizontal' as const,
        onKeyDown,
    };

    const tabProps = (id: T) => ({
        role: 'tab' as const,
        id: `${base}-tab-${id}`,
        'aria-selected': active === id,
        'aria-controls': `${base}-panel-${id}`,
        tabIndex: active === id ? 0 : -1,
        ref: (el: HTMLButtonElement | null) => {
            if (el) tabRefs.current.set(id, el);
            else tabRefs.current.delete(id);
        },
    });

    const panelProps = (id: T) => ({
        role: 'tabpanel' as const,
        id: `${base}-panel-${id}`,
        'aria-labelledby': `${base}-tab-${id}`,
        tabIndex: 0,
    });

    return { tabListProps, tabProps, panelProps };
}
