import { useEffect, useState } from 'react';
import {
    isCategoryCatalogLoaded,
    loadCategoryCatalog,
    subscribeCategoryCatalog,
} from '../categories';

/**
 * `true` cuando los pares canónicos están en memoria. Dispara la
 * carga al montar (p. ej. vista previa de categoría abierta antes de
 * que el reposo precargara) y re-renderiza al llegar. Las propias
 * no lo necesitan: están registradas desde disco en el arranque.
 */
export const useCategoryCatalogReady = (): boolean => {
    const [ready, setReady] = useState(isCategoryCatalogLoaded);
    useEffect(() => {
        if (isCategoryCatalogLoaded()) {
            setReady(true);
            return;
        }
        const unsubscribe = subscribeCategoryCatalog(() => setReady(true));
        void loadCategoryCatalog();
        return unsubscribe;
    }, []);
    return ready;
};
