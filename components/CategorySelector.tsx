import React, { useState, useEffect, useRef, useMemo, useCallback, useDeferredValue } from 'react';
import { ThemeConfig, CategoryPreset, UserCategory } from '../types';
import { CATEGORY_IDS, CATEGORY_ID_SET, categoryDisplayName, isCustomCategoryId, preloadCategoryCatalog } from '../categories';
import { normalizeSearchText } from '../utils/searchText';
import {
    X, CheckCheck, Library, List, Shuffle, Save,
    Search, LayoutGrid, Grid3x3
} from 'lucide-react';
import { CategoryGrid } from './categorySelector/CategoryGrid';
import { CollectionGrid } from './categorySelector/CollectionGrid';
import { PreviewModal } from './categorySelector/PreviewModal';
import { SavePresetModal } from './categorySelector/SavePresetModal';
import { UserCategoriesPanel } from './UserCategoriesPanel';
import { UserCategoryInput, MergeReport, ImportEntryError } from '../utils/userCategories';
import { focusAfterRender, useDialogA11y } from '../hooks/useDialog';
import { useDelayedUnmount } from '../hooks/useDelayedUnmount';
import { readableOn, withAlpha, readableAccent } from '../utils/color';
import { MAX_PRESETS } from '../utils/persistence';
import { CONFIRM_WINDOW_MS } from '../utils/confirmWindow';
import { Heart } from 'lucide-react';
import { useTabList } from '../hooks/useTabList';
import { shuffleArray } from '../utils/utils/helpers';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    selectedCategories: string[];
    onToggleCategory: (cat: string) => void;
    onToggleCollection: (colId: string) => void;
    onToggleAll: () => void;
    theme: ThemeConfig;
    categoryUsageStats?: Record<string, number>;
    favoriteCategories?: string[];
    onToggleFavoriteCategory?: (cat: string) => void;
    onBlockCategory?: (cat: string) => void;
    temporaryBlacklist?: Record<string, number>;
    // Exposes a direct setter to avoid buggy multi-toggle logic
    onSetCategories?: (cats: string[]) => void;
    isInline?: boolean;
    // Categorías propias del usuario (Fase 3)
    userCategories?: UserCategory[];
    onUpsertUserCategory?: (
        input: UserCategoryInput,
        editingId?: string
    ) => Promise<{ ok: boolean; errors: string[]; warnings: string[]; id?: string; persisted?: boolean }>;
    onDeleteUserCategory?: (id: string) => boolean;
    onImportUserCategories?: (text: string) => Promise<{
        report: MergeReport;
        errors: ImportEntryError[];
        warnings: string[];
        persisted?: boolean;
    }>;
    onExportUserCategoriesText?: () => string;
    categoryPresets?: CategoryPreset[];
    onCategoryPresetsChange?: React.Dispatch<React.SetStateAction<CategoryPreset[]>>;
}

const fuzzyMatch = (text: string, query: string): boolean => {
    // Sin acentos: «peliculas» encuentra «Películas».
    const t = normalizeSearchText(text);
    const q = normalizeSearchText(query.trim());
    if (!q || t.includes(q)) return true;
    let idx = 0;
    for (const ch of q) {
        idx = t.indexOf(ch, idx);
        if (idx === -1) return false;
        idx++;
    }
    return true;
};

export const CategorySelector: React.FC<Props> = ({
    isOpen, onClose, selectedCategories, onToggleCategory, onToggleCollection,
    onToggleAll, theme, categoryUsageStats,
    favoriteCategories = [], onToggleFavoriteCategory, onBlockCategory,
    temporaryBlacklist = {},
    onSetCategories,
    isInline = false,
    userCategories = [],
    onUpsertUserCategory,
    onDeleteUserCategory,
    onImportUserCategories,
    onExportUserCategoriesText,
    categoryPresets = [],
    onCategoryPresetsChange
}) => {
    const presets = categoryPresets;
    const setPresets: React.Dispatch<React.SetStateAction<CategoryPreset[]>> =
        onCategoryPresetsChange ?? (() => {});
    const [viewMode, setViewMode] = useState<'collections' | 'list'>('list');
    const [searchQuery, setSearchQuery] = useState('');
    const deferredSearchQuery = useDeferredValue(searchQuery);
    const [isCompactMode, setIsCompactMode] = useState(false);
    const [showSavePresetModal, setShowSavePresetModal] = useState(false);
    const [previewCategory, setPreviewCategory] = useState<string | null>(null);
    const [isScrolled, setIsScrolled] = useState(false);
    const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
    const deleteConfirmTimeoutRef = useRef<number | null>(null);
    useEffect(() => () => {
        if (deleteConfirmTimeoutRef.current !== null) {
            window.clearTimeout(deleteConfirmTimeoutRef.current);
        }
    }, []);
    const [presetNotice, setPresetNotice] = useState<string | null>(null);
    // Deshacer de la última acción en bloque (Sorpréndeme, conjunto,
    // Marcar todas, Solo favoritas): guarda la selección anterior.
    // Tocar una categoría a mano lo caduca.
    const [selectionUndo, setSelectionUndo] = useState<{ prev: string[]; label: string } | null>(null);
    const handleViewMode = useCallback((mode: 'collections' | 'list') => {
        setViewMode(mode);
        scrollContainerRef.current?.scrollTo({ top: 0 });
        // La búsqueda vive en Lista: en Colecciones no debe quedar
        // huérfana filtrando sin verse.
        if (mode === 'collections') setSearchQuery('');
    }, []);
    const viewTabs = useTabList(['list', 'collections'] as const, viewMode, handleViewMode);

    const dialogRef = useDialogA11y(isOpen && !isInline, onClose);
    // Como en ajustes: cerrado, fuera el contenido tras la animación;
    // el estado (vista, búsqueda) se conserva en el componente.
    const contentMounted = useDelayedUnmount(isOpen || isInline);
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);

    const isGradientBg = theme.bg.toLowerCase().includes('gradient');
    // Rejilla general: sin las categorías propias, que ya tienen su panel
    // (no duplicarlas). Al buscar sí entran en los resultados, porque el
    // panel se oculta durante la búsqueda.
    // IDs del registro ligero (manifiesto + propias): la lista sale
    // completa aunque los pares canónicos aún no hayan cargado.
    const allCats = useMemo(
        () => CATEGORY_IDS.filter(cat => !isCustomCategoryId(cat)),
        [userCategories]
    );
    // Abrir categorías es señal de uso: precargar los pares para la
    // vista previa y para EMPEZAR sin esperar.
    useEffect(() => {
        if (isOpen || isInline) preloadCategoryCatalog();
    }, [isOpen, isInline]);
    const totalCats = allCats.length + userCategories.length;
    const noFilter = selectedCategories.length === 0;
    const allMarked = totalCats > 0 && selectedCategories.length >= totalCats;
    const totalSelectedCount = selectedCategories.length;

    // Podar conjuntos cuando desaparece una categoría propia: sin
    // esto el chip contaba temas muertos, al aplicar entraban menos
    // sin aviso y un conjunto podía «resucitar» si se recreaba una
    // propia con el mismo nombre (el ID custom:<slug> es determinista).
    useEffect(() => {
        setPresets(prev => {
            let changed = false;
            const next = prev.map(preset => {
                const alive = preset.categories.filter(id => CATEGORY_ID_SET.has(id));
                if (alive.length !== preset.categories.length) changed = true;
                return alive.length === preset.categories.length ? preset : { ...preset, categories: alive };
            });
            return changed ? next : prev;
        });
    }, [userCategories, setPresets]);

    const handleScroll = useCallback(() => {
        if (scrollContainerRef.current) {
            setIsScrolled(scrollContainerRef.current.scrollTop > 80);
        }
    }, []);

    const scrollToTopAndSearch = useCallback(() => {
        scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        setTimeout(() => searchInputRef.current?.focus(), 300);
    }, []);

    const filteredCategories = useMemo(
        () => deferredSearchQuery.trim()
            ? CATEGORY_IDS.filter(cat => fuzzyMatch(categoryDisplayName(cat), deferredSearchQuery))
            : allCats,
        [allCats, deferredSearchQuery, userCategories]
    );

    const applySelection = useCallback((cats: string[]) => {
        if (onSetCategories) {
            onSetCategories(cats);
        } else {
            selectedCategories.filter(c => !cats.includes(c)).forEach(c => onToggleCategory(c));
            cats.filter(c => !selectedCategories.includes(c)).forEach(c => onToggleCategory(c));
        }
    }, [onSetCategories, onToggleCategory, selectedCategories]);

    const handleToggleCategory = useCallback((cat: string) => {
        setSelectionUndo(null);
        onToggleCategory(cat);
    }, [onToggleCategory]);

    const handleToggleCollection = useCallback((colId: string) => {
        setSelectionUndo(null);
        onToggleCollection(colId);
    }, [onToggleCollection]);

    const handleRandomSelection = useCallback((count = 15) => {
        // Aleatorio sobre todo el catálogo, incluidas las propias.
        // Fisher-Yates: ordenar con comparador aleatorio sesga la
        // selección (la primera categoría entraba ~43% frente al
        // ~29% uniforme al elegir 15 de 52; medido 2026-12-14).
        const shuffled = shuffleArray(CATEGORY_IDS);
        setSelectionUndo({ prev: selectedCategories, label: `Sorpréndeme: ${count} categorías al azar.` });
        applySelection(shuffled.slice(0, count));
    }, [selectedCategories, applySelection, userCategories]);

    const handleApplyPreset = useCallback((preset: CategoryPreset) => {
        // Un conjunto cuyos temas ya no existen no debe aplicarse:
        // la selección vacía significa «entran todas» y quitar el
        // filtro en silencio es justo lo contrario de lo pedido.
        const alive = preset.categories.filter(id => CATEGORY_ID_SET.has(id));
        if (alive.length === 0) {
            setPresetNotice(`«${preset.name}» ya no tiene temas: no se ha aplicado.`);
            return;
        }
        setPresetNotice(alive.length < preset.categories.length
            ? `«${preset.name}» aplicado sin ${preset.categories.length - alive.length} tema${preset.categories.length - alive.length === 1 ? '' : 's'} borrado${preset.categories.length - alive.length === 1 ? '' : 's'}.`
            : null);
        setSelectionUndo({ prev: selectedCategories, label: `Conjunto «${preset.name}» aplicado.` });
        applySelection(alive);
    }, [selectedCategories, applySelection]);

    // Acceso rápido de mesa: jugar solo con las favoritas en un
    // toque (antes la favorita solo pesaba más en el sorteo y había
    // que marcarlas a mano una a una). Reversible: se guarda la
    // selección anterior y se ofrece deshacer; si la mesa toca la
    // selección a mano después, el deshacer caduca solo.
    const aliveFavorites = useMemo(
        () => favoriteCategories.filter(id => CATEGORY_ID_SET.has(id)),
        [favoriteCategories, userCategories]
    );
    const onlyFavorites = aliveFavorites.length > 0 &&
        selectedCategories.length === aliveFavorites.length &&
        aliveFavorites.every(id => selectedCategories.includes(id));
    const handleOnlyFavorites = useCallback(() => {
        if (aliveFavorites.length === 0 || onlyFavorites) return;
        setSelectionUndo({ prev: selectedCategories, label: 'Solo entran tus favoritas.' });
        applySelection(aliveFavorites);
    }, [aliveFavorites, onlyFavorites, selectedCategories, applySelection]);

    const handleToggleAll = useCallback(() => {
        setSelectionUndo({
            prev: selectedCategories,
            label: allMarked ? 'Filtro quitado: entran todas.' : 'Todas las categorías marcadas.',
        });
        onToggleAll();
    }, [selectedCategories, allMarked, onToggleAll]);

    const handleDeletePreset = useCallback((id: string) => {
        setPresets(prev => prev.filter(p => p.id !== id));
        setDeleteConfirmId(null);
        // El botón enfocado se desmonta con el conjunto: foco al
        // buscador, destino estable de la pantalla.
        focusAfterRender('#category-search');
    }, []);

    // La vista previa marca y desmarca (en sin filtro no se ofrece:
    // desmarcar ahí sería filtrar por todas menos una).

    if (!contentMounted) return null;

    const content = (
        <div style={isInline ? undefined : { background: theme.bg }} className={isInline ? "w-full flex flex-col overflow-visible animate-in fade-in duration-300" : "absolute inset-0 flex flex-col overflow-hidden"}>

            {/* Floating close button */}
            {!isInline && (
                <div className="absolute top-0 right-0 z-50 p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pointer-events-none">
                    <button
                        type="button" aria-label="Cerrar categorías"
                        style={{ color: theme.text, backgroundColor: theme.cardBg, borderColor: theme.border }}
                        onClick={onClose}
                        className="w-11 h-11 flex items-center justify-center rounded-full transition-transform active:scale-90 pointer-events-auto border shadow-lg"
                    >
                        <X />
                    </button>
                </div>
            )}

            {/* Scrollable area */}
            <div
                ref={scrollContainerRef}
                onScroll={handleScroll}
                tabIndex={isInline ? undefined : 0}
                role={isInline ? undefined : 'region'}
                aria-label={isInline ? undefined : 'Categorías'}
                data-scroll-region={isInline ? undefined : true}
                className={isInline 
                    ? "w-full overflow-y-visible" 
                    : "flex-1 overflow-y-auto overflow-x-hidden no-scrollbar pb-32"
                }
            >
                {/* Header */}
                <div className={isInline ? "px-4 sm:px-6 pt-2" : "px-4 sm:px-6 pt-[calc(4.75rem+env(safe-area-inset-top))]"}>
                        <div className="flex flex-col mb-4">
                            <h2 tabIndex={-1} data-dialog-initial style={{ color: theme.text }} className="text-2xl font-black italic tracking-tighter">
                                Categorías
                            </h2>
                            <div className="flex items-center gap-3 mt-2">
                                <p
                                    role="status"
                                    className="px-3 py-1.5 rounded-full font-extrabold text-xs transition-colors"
                                    style={{ backgroundColor: `${theme.accent}20`, color: readableAccent(theme) }}
                                >
                                    {noFilter
                                        ? 'Todas · sin filtro'
                                        : allMarked
                                            ? `Todas marcadas (${totalCats})`
                                            : `${totalSelectedCount} de ${totalCats} marcadas · solo entran estas`}
                                </p>
                            </div>
                        </div>

                        {/* Progress bar */}
                        <div className="mb-6 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: theme.border }}>
                            <div
                                className="h-full w-full origin-left transition-transform duration-500 rounded-full"
                                style={{
                                    transform: `scaleX(${noFilter ? 1 : Math.min(1, totalSelectedCount / Math.max(1, totalCats))})`,
                                    backgroundColor: theme.accent
                                }}
                            />
                        </div>

                        {noFilter && (
                            <p className="text-[11px] leading-snug -mt-3 mb-5 px-1" style={{ color: theme.sub }}>
                                Sin marcar ninguna entran todas las categorías{userCategories.length > 0 ? ', también las tuyas' : ''}.
                                Marca alguna para filtrar solo por las marcadas.
                            </p>
                        )}

                        {/* Conjuntos guardados */}
                        {presets.length > 0 && (
                            <div className="mb-4">
                                <p className="ev-eyebrow mb-2 px-1" style={{ color: theme.sub }}>
                                    Tus conjuntos
                                </p>
                                {presetNotice && (
                                    <p role="status" className="text-[11px] leading-snug mb-2 px-1" style={{ color: theme.text }}>
                                        {presetNotice}
                                    </p>
                                )}
                                <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
                                    {presets.map(preset => (
                                        <div
                                            key={preset.id}
                                            className="shrink-0 rounded-xl border flex items-center relative group"
                                            style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
                                        >
                                            <button
                                                type="button"
                                                onClick={() => handleApplyPreset(preset)}
                                                disabled={preset.categories.length === 0}
                                                aria-label={preset.categories.length === 0
                                                    ? `Conjunto ${preset.name}, sin temas`
                                                    : `Aplicar conjunto ${preset.name}, ${preset.categories.length} tema${preset.categories.length === 1 ? '' : 's'}`}
                                                className="px-4 py-2 min-h-[44px] flex items-center gap-3 active:scale-95 transition-transform disabled:opacity-50"
                                            >
                                                <span aria-hidden="true" className="text-lg">{preset.emoji}</span>
                                                <span className="flex flex-col items-start">
                                                    <span className="text-xs font-bold" style={{ color: theme.text }}>{preset.name}</span>
                                                    <span className="text-[11px]" style={{ color: theme.sub }}>{preset.categories.length === 0 ? 'sin temas' : `${preset.categories.length} tema${preset.categories.length === 1 ? '' : 's'}`}</span>
                                                </span>
                                            </button>
                                            {deleteConfirmId === preset.id ? (
                                                <>
                                                <button
                                                    type="button"
                                                    autoFocus
                                                    aria-label={`Cancelar borrado del conjunto ${preset.name}`}
                                                    onClick={() => { setDeleteConfirmId(null); focusAfterRender(`[data-delete-preset="${CSS.escape(preset.id)}"]`); }}
                                                    className="min-h-[44px] shrink-0 px-3 rounded-xl flex items-center justify-center text-xs font-extrabold"
                                                    style={{ color: theme.sub }}
                                                >
                                                    No
                                                </button>
                                                <button
                                                    type="button"
                                                    aria-label={`Confirmar borrado del conjunto ${preset.name}`}
                                                    onClick={() => handleDeletePreset(preset.id)}
                                                    className="min-h-[44px] shrink-0 px-3 rounded-xl flex items-center justify-center bg-red-600 text-white text-xs font-extrabold shadow-sm"
                                                >
                                                    ¿Borrar?
                                                </button>
                                                </>
                                            ) : (
                                                <button
                                                    type="button"
                                                    data-delete-preset={preset.id}
                                                    aria-label={`Borrar conjunto ${preset.name}`}
                                                    onClick={() => {
                                                        setDeleteConfirmId(preset.id);
                                                        if (deleteConfirmTimeoutRef.current !== null) {
                                                            window.clearTimeout(deleteConfirmTimeoutRef.current);
                                                        }
                                                        deleteConfirmTimeoutRef.current = window.setTimeout(() => {
                                                            setDeleteConfirmId(null);
                                                            focusAfterRender(
                                                                `[data-delete-preset="${CSS.escape(preset.id)}"]`,
                                                                { onlyIfFocusLost: true });
                                                        }, CONFIRM_WINDOW_MS);
                                                    }}
                                                    className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center opacity-70 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity bg-red-500/80 text-white shadow-sm"
                                                >
                                                    <X size={12} strokeWidth={3} />
                                                </button>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* View mode tabs */}
                        <div className="mb-3">
                            <div {...viewTabs.tabListProps} aria-label="Vista de categorías" className="flex p-1 rounded-2xl border gap-1" style={{ backgroundColor: theme.border, borderColor: theme.border }}>
                                <button
                                    type="button" {...viewTabs.tabProps('list')}
                                    onClick={() => handleViewMode('list')}
                                    className="flex-1 flex items-center justify-center gap-2 ev-inner min-h-[52px] text-sm font-extrabold transition-colors"
                                    style={{ color: viewMode === 'list' ? theme.text : theme.sub, backgroundColor: viewMode === 'list' ? theme.cardBg : 'transparent' }}
                                >
                                    <List size={14} /> Lista
                                </button>
                                <button
                                    type="button" {...viewTabs.tabProps('collections')}
                                    onClick={() => handleViewMode('collections')}
                                    className="flex-1 flex items-center justify-center gap-2 ev-inner min-h-[52px] text-sm font-extrabold transition-colors"
                                    style={{ color: viewMode === 'collections' ? theme.text : theme.sub, backgroundColor: viewMode === 'collections' ? theme.cardBg : 'transparent' }}
                                >
                                    <Library size={14} /> Colecciones
                                </button>
                            </div>
                        </div>

                        <div className="flex gap-2 mb-6">
                            <button
                                type="button"
                                onClick={() => setShowSavePresetModal(true)}
                                disabled={totalSelectedCount === 0}
                                aria-label={totalSelectedCount === 0
                                    ? 'Guardar conjunto: marca alguna categoría primero'
                                    : 'Guardar la selección como conjunto'}
                                className="flex-1 ev-btn ev-btn-ghost min-h-[48px] border text-sm disabled:opacity-40"
                                style={{ borderColor: theme.border, color: theme.text, backgroundColor: theme.cardBg }}
                            >
                                <Save size={16} aria-hidden="true" />
                                Guardar conjunto
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsCompactMode(!isCompactMode)}
                                disabled={viewMode === 'collections'}
                                aria-pressed={isCompactMode}
                                aria-label={viewMode === 'collections'
                                    ? 'Vista compacta: solo en la vista Lista'
                                    : isCompactMode ? 'Vista compacta activada; tocar para expandir' : 'Activar vista compacta'}
                                className="flex-1 ev-btn ev-btn-ghost min-h-[48px] border text-sm disabled:opacity-40"
                                style={{
                                    borderColor: isCompactMode ? theme.accent : theme.border,
                                    color: isCompactMode ? readableAccent(theme) : theme.text,
                                    backgroundColor: isCompactMode ? `${theme.accent}15` : theme.cardBg,
                                }}
                            >
                                {isCompactMode ? <Grid3x3 size={16} aria-hidden="true" /> : <LayoutGrid size={16} aria-hidden="true" />}
                                Compacta
                            </button>
                        </div>

                        {/* Search bar — list mode only */}
                        {viewMode === 'list' && (
                            <div className="relative group mb-6">
                                <Search
                                    size={16}
                                    className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                                    style={{ color: theme.sub }}
                                />
                                <label htmlFor="category-search" className="sr-only">Buscar categorías</label>
                                <input
                                    id="category-search"
                                    ref={searchInputRef}
                                    type="search"
                                    enterKeyHint="search"
                                    autoComplete="off"
                                    value={searchQuery}
                                    onChange={e => setSearchQuery(e.target.value)}
                                    placeholder={`Buscar entre ${totalCats} categorías…`}
                                    className="w-full pl-11 pr-10 py-3.5 rounded-2xl outline-none text-sm font-bold transition-all border"
                                    style={{
                                        backgroundColor: theme.cardBg,
                                        color: theme.text,
                                        borderColor: searchQuery ? theme.accent : theme.border,
                                        boxShadow: searchQuery ? `0 0 20px -5px ${theme.accent}30` : 'none'
                                    }}
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        aria-label="Limpiar búsqueda de categorías"
                                        onClick={() => { setSearchQuery(''); scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' }); searchInputRef.current?.focus({ preventScroll: true }); }}
                                        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full flex items-center justify-center transition-all hover:scale-110"
                                        style={{ backgroundColor: theme.accent }}
                                    >
                                        <X size={12} color={readableOn(theme.accent)} strokeWidth={3} />
                                    </button>
                                )}
                            </div>
                        )}

                        {/* Action buttons — list mode only */}
                        {viewMode === 'list' && (
                            <div className="flex gap-2 mb-2">
                                <button
                                    type="button"
                                    onClick={handleToggleAll}
                                    style={{ borderColor: theme.accent, color: readableAccent(theme), backgroundColor: theme.cardBg }}
                                    className="flex-1 ev-btn ev-btn-ghost border text-sm"
                                >
                                    <CheckCheck size={16} aria-hidden="true" />
                                    {allMarked ? 'Quitar filtro (todas)' : 'Marcar todas'}
                                </button>

                                <button
                                    type="button"
                                    onClick={() => handleRandomSelection(15)}
                                    style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                                    className="flex-1 ev-btn ev-btn-primary text-sm"
                                >
                                    <Shuffle size={16} aria-hidden="true" />
                                    Sorpréndeme ×15
                                </button>
                            </div>
                        )}

                        {viewMode === 'list' && aliveFavorites.length > 0 && (
                            onlyFavorites ? (
                                <div role="status" className="flex items-center gap-2 mt-2 px-1">
                                    <Heart size={13} className="shrink-0" style={{ color: readableAccent(theme) }} />
                                    <p className="text-[11px] font-bold flex-1 min-w-0" style={{ color: theme.text }}>
                                        Solo entran tus {aliveFavorites.length} favorita{aliveFavorites.length === 1 ? '' : 's'}.
                                    </p>
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    onClick={handleOnlyFavorites}
                                    aria-label={`Jugar solo con tus ${aliveFavorites.length} categoría${aliveFavorites.length === 1 ? '' : 's'} favorita${aliveFavorites.length === 1 ? '' : 's'}`}
                                    style={{ borderColor: `${theme.accent}40`, color: readableAccent(theme), backgroundColor: `${theme.accent}12` }}
                                    className="ev-btn ev-btn-ghost w-full mt-2 border text-sm"
                                >
                                    <Heart size={15} />
                                    Solo favoritas ({aliveFavorites.length})
                                </button>
                            )
                        )}

                        {selectionUndo && (
                            <div role="status" className="flex items-center gap-2 mt-3 px-3 py-2 rounded-2xl border" style={{ borderColor: `${theme.accent}40`, backgroundColor: `${theme.accent}12` }}>
                                <p className="text-xs font-bold flex-1 min-w-0 break-words" style={{ color: theme.text }}>
                                    {selectionUndo.label}
                                </p>
                                <button
                                    type="button"
                                    onClick={() => { applySelection(selectionUndo.prev); setSelectionUndo(null); }}
                                    className="ev-btn ev-btn-ghost min-h-[44px] px-3 border text-xs shrink-0"
                                    style={{ borderColor: `${theme.accent}40`, color: readableAccent(theme), backgroundColor: theme.cardBg }}
                                >
                                    Deshacer
                                </button>
                            </div>
                        )}

                        {viewMode === 'list' && isCompactMode && (
                            <p className="text-xs leading-snug px-1 mt-3" style={{ color: theme.sub }}>
                                Vista compacta: se ocultan los ejemplos, la favorita y el bloqueo de cada
                                categoría. Desactiva «Compacta» para verlos.
                            </p>
                        )}

                        {viewMode === 'list' && searchQuery && (
                            <p role="status" className="text-xs px-1 mt-3" style={{ color: theme.sub }}>
                                {filteredCategories.length} {filteredCategories.length === 1 ? 'resultado' : 'resultados'}
                            </p>
                        )}
                    </div>

                    {/* Main content */}
                    <div {...viewTabs.panelProps(viewMode)} className={`px-4 sm:px-6 ${isInline ? 'pb-8' : 'pb-[calc(6.5rem+env(safe-area-inset-bottom))]'}`}>
                        {viewMode === 'list' && !searchQuery && onUpsertUserCategory && onDeleteUserCategory &&
                            onImportUserCategories && onExportUserCategoriesText && (
                            <UserCategoriesPanel
                                theme={theme}
                                userCategories={userCategories}
                                selectedCategories={selectedCategories}
                                onToggleCategory={handleToggleCategory}
                                onUpsert={onUpsertUserCategory}
                                onDelete={onDeleteUserCategory}
                                onImport={onImportUserCategories}
                                onExportText={onExportUserCategoriesText}
                            />
                        )}
                        {viewMode === 'collections' && noFilter && (
                            <p className="text-[11px] leading-snug mb-3 px-1" style={{ color: theme.sub }}>
                                Sin filtro entran todas las categorías. Tocar una colección pasa a filtrar solo por sus temas.
                            </p>
                        )}
                        {viewMode === 'collections' ? (
                            <CollectionGrid
                                selectedCategories={selectedCategories}
                                theme={theme}
                                onToggleCollection={handleToggleCollection}
                            />
                        ) : (
                            <CategoryGrid
                                categories={filteredCategories}
                                selectedCategories={selectedCategories}
                                favoriteCategories={favoriteCategories}
                                temporaryBlacklist={temporaryBlacklist}
                                categoryUsageStats={categoryUsageStats}
                                isCompactMode={isCompactMode}
                                theme={theme}
                                onToggleCategory={handleToggleCategory}
                                onPreviewCategory={setPreviewCategory}
                                onToggleFavoriteCategory={onToggleFavoriteCategory}
                                onBlockCategory={onBlockCategory}
                            />
                        )}

                        {searchQuery && filteredCategories.length === 0 && (
                            <div className="md-empty-state text-center py-12 px-4">
                                <p className="text-xs font-bold break-words" style={{ color: theme.text }}>Sin resultados para «{searchQuery}»</p>
                                <p className="text-[11px] mt-1" style={{ color: theme.sub }}>Prueba con otra palabra o limpia la búsqueda para ver todos los temas.</p>
                            </div>
                        )}
                    </div>
                </div>

            {/* Footer */}
            {!isInline && (
                <div
                    className="md-category-footer absolute bottom-0 left-0 right-0 z-20 px-4 sm:px-6 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pointer-events-none transition-all duration-300"
                    style={!isGradientBg ? {
                        background: `linear-gradient(to top, ${theme.bg} 40%, ${withAlpha(theme.bg, 'CC')} 80%, transparent 100%)`
                    } : undefined}
                >
                    {isGradientBg && (
                        <div
                            className="absolute inset-0 w-full h-full"
                            style={{
                                backgroundColor: theme.cardBg,
                                maskImage: 'linear-gradient(to bottom, transparent, black 30%)',
                                WebkitMaskImage: 'linear-gradient(to bottom, transparent, black 30%)',
                                zIndex: -1
                            }}
                        />
                    )}

                    <div className="flex gap-2 items-end pointer-events-auto">
                        <button
                            onClick={onClose}
                            style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                            className={`
                                md-category-done py-4 rounded-full font-extrabold text-base shadow-2xl min-h-[56px]
                                active:scale-95 transition-all hover:brightness-110 flex items-center justify-center gap-2
                                ${isScrolled ? 'flex-1' : 'w-full'}
                            `}
                        >
                            Listo
                        </button>

                        <div aria-hidden={!isScrolled} className={`flex gap-2 transition-all duration-500 ease-out overflow-hidden ${
                            isScrolled ? 'max-w-[120px] opacity-100 ml-1' : 'max-w-0 opacity-0 pointer-events-none'
                        }`}>
                            <button
                                type="button"
                                tabIndex={isScrolled ? 0 : -1}
                                onClick={handleToggleAll}
                                className="w-12 h-12 rounded-full flex items-center justify-center border active:scale-90 transition-transform"
                                style={{ color: theme.text, backgroundColor: theme.cardBg, borderColor: theme.border }}
                                title={allMarked ? 'Quitar filtro: entran todas' : 'Marcar todas las categorías'} aria-label={allMarked ? 'Quitar filtro: entran todas las categorías' : 'Marcar todas las categorías'}
                            >
                                <CheckCheck size={18} />
                            </button>
                            <button
                                tabIndex={isScrolled ? 0 : -1}
                                onClick={scrollToTopAndSearch}
                                className="w-12 h-12 rounded-full flex items-center justify-center border active:scale-90 transition-transform"
                                style={{ color: theme.text, backgroundColor: theme.cardBg, borderColor: theme.border }}
                                title="Buscar" aria-label="Buscar categorías"
                            >
                                <Search size={18} />
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modals */}
            {previewCategory && (
                <PreviewModal
                    category={previewCategory}
                    selectedCategories={selectedCategories}
                    theme={theme}
                    onClose={() => setPreviewCategory(null)}
                    onToggle={handleToggleCategory}
                />
            )}

            {showSavePresetModal && (
                <SavePresetModal
                    selectedCategories={selectedCategories}
                    theme={theme}
                    existingNames={presets.map(preset => preset.name)}
                    maxPresets={MAX_PRESETS}
                    onSave={preset => setPresets(prev => [...prev, preset])}
                    onClose={() => setShowSavePresetModal(false)}
                />
            )}

            <style>{`
                .no-scrollbar::-webkit-scrollbar { display: none; }
                .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
            `}</style>
        </div>
    );

    if (isInline) {
        return (
            <div className="w-full">
                {content}
            </div>
        );
    }

    return (
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Categorías"
            className={`fixed inset-0 z-50 transform transition-transform duration-300 ${
                isOpen ? 'translate-y-0 visible ease-out' : 'translate-y-full invisible ease-in'
            }`}
        >
            {content}
        </div>
    );
};
