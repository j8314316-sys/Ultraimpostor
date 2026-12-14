import { useEffect, useState } from 'react';

/**
 * Mantiene el contenido montado durante la animación de cierre y lo
 * desmonta después. El componente que lo usa sigue montado (conserva
 * su estado: pestaña activa, búsqueda…), pero sus hijos —DOM,
 * efectos, lecturas de disco, animaciones— dejan de existir mientras
 * el drawer está cerrado. Antes, ajustes y categorías cerrados
 * seguían renderizando todo invisibles en cada cambio de estado.
 */
export function useDelayedUnmount(open: boolean, delayMs = 320): boolean {
    const [mounted, setMounted] = useState(open);
    useEffect(() => {
        if (open) {
            setMounted(true);
            return;
        }
        const timer = setTimeout(() => setMounted(false), delayMs);
        return () => clearTimeout(timer);
    }, [open, delayMs]);
    return open || mounted;
}
