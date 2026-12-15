import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import { ThemeConfig } from '../../types';
import { CATEGORIES_DATA, categoryDisplayName, categoryPairCount, isCustomCategoryId } from '../../categories';
import { useDialogA11y } from '../../hooks/useDialog';
import { useCategoryCatalogReady } from '../../hooks/useCategoryCatalog';
import { readableOn } from '../../utils/color';
import { shuffleArray } from '../../utils/utils/helpers';

interface Props {
    category: string;
    selectedCategories: string[];
    theme: ThemeConfig;
    onClose: () => void;
    /** Marca o desmarca la categoría. */
    onToggle: (cat: string) => void;
}

export const PreviewModal: React.FC<Props> = ({ category, selectedCategories, theme, onClose, onToggle }) => {
    // Los pares canónicos pueden venir en camino (arranque ligero):
    // la vista previa espera y se rellena al cargar, sin mostrar una
    // categoría vacía que no lo es. Las propias ya están en memoria.
    const catalogReady = useCategoryCatalogReady();
    const wordsPending = !catalogReady && !isCustomCategoryId(category);
    // Memoize so words don't reshuffle on every re-render
    const previewWords = useMemo(() => {
        const items = CATEGORIES_DATA[category];
        if (!items) return [];
        // Fisher-Yates: el comparador aleatorio sesgaba la muestra
        // (la primera palabra salía ~31% frente al ~17% uniforme
        // al elegir 10 de 60; medido 2026-12-14).
        return shuffleArray(items)
            .slice(0, 10)
            .map(item => item.civ);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [category, catalogReady]);

    const dialogRef = useDialogA11y(true, onClose);
    const totalCount = categoryPairCount(category);
    const noFilter = selectedCategories.length === 0;
    const isAlreadySelected = noFilter || selectedCategories.includes(category);

    return (
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={`Vista previa de ${categoryDisplayName(category)}`}
            className="fixed inset-0 z-[60] flex justify-center p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] overflow-y-auto bg-black/60 animate-in fade-in duration-200"
            onClick={onClose}
        >
            <div
                className="w-full max-w-sm m-auto p-6 rounded-3xl border shadow-2xl animate-in zoom-in-95 duration-300"
                style={{ background: theme.bg, borderColor: theme.border }}
                onClick={e => e.stopPropagation()}
            >
                <div className="flex items-center justify-between gap-3 mb-4">
                    <div className="min-w-0">
                        <p className="ev-eyebrow" style={{ color: theme.sub }}>Vista previa</p>
                        <h3 tabIndex={-1} data-dialog-initial className="text-xl font-extrabold break-words" style={{ color: theme.text }}>{categoryDisplayName(category)}</h3>
                        <p className="text-xs mt-0.5" style={{ color: theme.sub }}>{totalCount} palabra{totalCount === 1 ? '' : 's'} en total</p>
                    </div>
                    <button type="button" aria-label="Cerrar vista previa" onClick={onClose} className="w-11 h-11 shrink-0 flex items-center justify-center rounded-full hover:bg-white/5 active:bg-white/5" style={{ color: theme.text }}>
                        <X size={20} />
                    </button>
                </div>

                <div className="flex flex-wrap gap-2 mb-6">
                    {wordsPending && (
                        <span className="px-2 py-1.5 text-xs" style={{ color: theme.sub }} role="status">
                            Cargando palabras…
                        </span>
                    )}
                    {previewWords.map((word, i) => (
                        <span
                            key={i}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold border break-words max-w-full"
                            style={{ backgroundColor: theme.cardBg, color: theme.text, borderColor: theme.border }}
                        >
                            {word}
                        </span>
                    ))}
                    {!wordsPending && totalCount > 10 && (
                        <span className="px-2 py-1.5 text-xs" style={{ color: theme.sub }}>... y {totalCount - 10} más</span>
                    )}
                </div>

                {noFilter ? (
                    <>
                        <p role="status" className="text-xs leading-snug mb-3" style={{ color: theme.sub }}>
                            En juego: sin filtro entran todas las categorías. Marca alguna en la
                            lista para filtrar solo por las marcadas.
                        </p>
                        <button
                            type="button"
                            onClick={onClose}
                            className="ev-btn ev-btn-ghost w-full min-h-[52px] border text-sm"
                            style={{ borderColor: theme.border, color: theme.text, backgroundColor: theme.cardBg }}
                        >
                            Cerrar
                        </button>
                    </>
                ) : (
                    <button
                        type="button"
                        onClick={() => { onToggle(category); onClose(); }}
                        className="ev-btn w-full min-h-[52px] text-sm"
                        style={isAlreadySelected
                            ? { backgroundColor: theme.cardBg, color: theme.text, border: `1px solid ${theme.border}` }
                            : { backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                    >
                        {isAlreadySelected ? 'Desmarcar categoría' : 'Marcar categoría'}
                    </button>
                )}
            </div>
        </div>
    );
};
