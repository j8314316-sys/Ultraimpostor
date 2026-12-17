import React, { memo, useMemo } from 'react';
import { Eye, Heart, Ban } from 'lucide-react';
import { ThemeConfig } from '../../types';
import { categoryDisplayName, categoryPairCount } from '../../categories';

interface Props {
    categories: string[];
    selectedCategories: string[];
    favoriteCategories: string[];
    temporaryBlacklist: Record<string, number>;
    categoryUsageStats?: Record<string, number>;
    isCompactMode: boolean;
    theme: ThemeConfig;
    onToggleCategory: (cat: string) => void;
    onPreviewCategory: (cat: string) => void;
    onToggleFavoriteCategory?: (cat: string) => void;
    onBlockCategory?: (cat: string) => void;
}

// Conteos del manifiesto/registro: correctos antes de que carguen
// los pares canónicos (antes saldrían a 0 en el arranque ligero).
const getCategoryWordCount = categoryPairCount;

interface TileProps {
    cat: string;
    displayName: string;
    count: number;
    noFilter: boolean;
    isActive: boolean;
    isFavorite: boolean;
    isMostUsed: boolean;
    blacklistRounds: number;
    isCompactMode: boolean;
    theme: ThemeConfig;
    onToggleCategory: (cat: string) => void;
    onPreviewCategory: (cat: string) => void;
    onToggleFavoriteCategory?: (cat: string) => void;
    onBlockCategory?: (cat: string) => void;
}

// Tarjeta memoizada con props primitivas: marcar una categoría
// solo repinta esa tarjeta, no las 52.
const CategoryTile = memo(({
    cat, displayName, count, noFilter, isActive, isFavorite,
    isMostUsed, blacklistRounds, isCompactMode, theme,
    onToggleCategory, onPreviewCategory, onToggleFavoriteCategory, onBlockCategory
}: TileProps) => {
    const isBlacklisted = blacklistRounds > 0;
    return (
        <li
            style={{
                backgroundColor: isBlacklisted
                    ? 'rgba(0,0,0,0.5)'
                    : isActive ? `${theme.accent}15` : 'transparent',
                borderColor: isBlacklisted
                    ? 'rgba(255,0,0,0.3)'
                    : isActive ? theme.accent : theme.border,
                // Tile bloqueada: fondo oscuro fijo, texto claro
                // fijo (con #666 en tema claro el ratio era ~1,3:1).
                color: isBlacklisted ? '#e5e7eb' : isActive ? theme.text : theme.sub,
                // Fuera de pantalla no se pinta ni se maqueta hasta
                // acercarse al scroll (52 tarjetas, se ven ~6).
                contentVisibility: 'auto',
                containIntrinsicSize: isCompactMode ? 'auto 64px' : 'auto 112px',
            }}
            className={`
                ev-cat-tile ${isBlacklisted ? 'ev-cat-tile-blocked' : ''} ${isActive && !noFilter && !isBlacklisted ? 'ev-cat-tile-selected' : ''}
                group relative w-full rounded-xl border font-black text-center select-none
                transition-colors duration-150 flex flex-col overflow-hidden
                ${isCompactMode ? 'h-16 text-[11px]' : 'text-[11px]'}
            `}
        >
            <button
                type="button"
                aria-pressed={isActive}
                aria-disabled={isBlacklisted || undefined}
                aria-label={`${displayName}${isBlacklisted
                    ? `, bloqueada temporalmente ${blacklistRounds} ronda${blacklistRounds === 1 ? '' : 's'}`
                    : noFilter
                        ? ', en juego (sin filtro); tocar para filtrar solo por esta'
                        : isActive
                            ? ', marcada; tocar para desmarcar'
                            : ', sin marcar; tocar para marcar'}`}
                onClick={() => { if (!isBlacklisted) onToggleCategory(cat); }}
                className={`md-tile ${isActive && !noFilter ? 'md-tile-selected' : ''} relative w-full flex flex-col items-center justify-center transition-transform ${isBlacklisted ? 'cursor-not-allowed' : 'active:scale-95 cursor-pointer'} ${isCompactMode ? 'flex-1 px-1 pb-1 pt-5' : 'min-h-[68px] px-2 pb-2 pt-6'}`}
            >
                {/* Word Count Badge */}
                <span
                    aria-hidden="true"
                    className="absolute top-1 left-1 px-1.5 py-0.5 rounded-full text-[7px] font-bold pointer-events-none"
                    style={{ backgroundColor: theme.border, color: theme.sub }}
                >
                    {count}
                </span>

                {/* Status Badges */}
                <span aria-hidden="true" className="absolute top-1 right-1 flex flex-col gap-1 items-end pointer-events-none">
                    {isFavorite && (
                        <Heart size={8} className="text-red-500 fill-red-500" />
                    )}
                    {isBlacklisted && (
                        <span className="flex items-center gap-0.5 bg-red-500/20 px-1 rounded" style={{ color: '#fca5a5' }}>
                            <Ban size={8} />
                            <span className="text-[7px]">Bloqueada · {blacklistRounds}</span>
                        </span>
                    )}
                    {!isBlacklisted && isMostUsed && (
                        <span className="w-1.5 h-1.5 rounded-full bg-green-500" title="De las más jugadas" />
                    )}
                </span>

                {/* Active border indicator */}
                {isActive && !isBlacklisted && (
                    <span
                        aria-hidden="true"
                        className="ev-cat-tile-ring absolute inset-0 border-2 rounded-xl pointer-events-none"
                        style={{ borderColor: theme.accent }}
                    />
                )}

                <span aria-hidden="true" className="font-bold leading-tight line-clamp-2 px-1 z-10 pointer-events-none break-words">
                    {displayName}
                </span>
            </button>

            {/* Acciones hermanas, 44x44, solo no compacto */}
            {!isCompactMode && (
                <div className="h-11 flex items-center justify-center gap-1">
                    <button
                        type="button"
                        aria-label={`Ver ejemplos de ${displayName}`}
                        onClick={() => onPreviewCategory(cat)}
                        className="w-11 h-11 shrink-0 rounded-full border flex items-center justify-center hover:scale-110 focus-visible:scale-110 transition-transform active:scale-110"
                        style={{ color: theme.text, backgroundColor: theme.cardBg, borderColor: theme.border }}
                    >
                        <Eye size={20} aria-hidden="true" />
                    </button>
                    {onToggleFavoriteCategory && (
                        <button
                            type="button"
                            aria-pressed={isFavorite}
                            data-md-favorite="" aria-label={isFavorite ? `Quitar ${displayName} de favoritas` : `Marcar ${displayName} como favorita`}
                            onClick={() => onToggleFavoriteCategory(cat)}
                            className="w-11 h-11 shrink-0 rounded-full border flex items-center justify-center hover:scale-110 focus-visible:scale-110 transition-transform active:scale-110"
                            style={{ color: theme.text, backgroundColor: theme.cardBg, borderColor: theme.border }}
                        >
                            <Heart size={20} aria-hidden="true" className={isFavorite ? 'text-red-500 fill-red-500' : ''} />
                        </button>
                    )}
                    {onBlockCategory && (
                        <button
                            type="button"
                            aria-label={isBlacklisted ? `Desbloquear ${displayName}` : `Bloquear ${displayName} temporalmente`}
                            onClick={() => onBlockCategory(cat)}
                            className="w-11 h-11 shrink-0 rounded-full border flex items-center justify-center hover:scale-110 focus-visible:scale-110 transition-transform active:scale-110"
                            style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
                        >
                            <Ban size={20} aria-hidden="true" className="text-red-500" />
                        </button>
                    )}
                </div>
            )}
        </li>
    );
});

export const CategoryGrid: React.FC<Props> = ({
    categories, selectedCategories, favoriteCategories, temporaryBlacklist,
    categoryUsageStats, isCompactMode, theme,
    onToggleCategory, onPreviewCategory, onToggleFavoriteCategory, onBlockCategory
}) => {
    const mostUsed = useMemo(() => {
        if (!categoryUsageStats) return new Set<string>();
        return new Set(Object.entries(categoryUsageStats)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([cat]) => cat));
    }, [categoryUsageStats]);
    const selectedSet = useMemo(() => new Set(selectedCategories), [selectedCategories]);
    const favoriteSet = useMemo(() => new Set(favoriteCategories), [favoriteCategories]);
    const wordCounts = useMemo(() =>
        Object.fromEntries(categories.map(cat => [cat, getCategoryWordCount(cat)])),
        [categories]
    );
    const noFilter = selectedCategories.length === 0;

    return (
        <ul className={`${
            isCompactMode ? 'grid-cols-4 sm:grid-cols-5' : 'grid-cols-2 min-[560px]:grid-cols-3 lg:grid-cols-4'
        } grid gap-2 md:gap-3 animate-in fade-in slide-in-from-left duration-300 list-none m-0 p-0`}>
            {categories.map(cat => (
                <CategoryTile
                    key={cat}
                    cat={cat}
                    displayName={categoryDisplayName(cat)}
                    count={wordCounts[cat]}
                    noFilter={noFilter}
                    isActive={noFilter || selectedSet.has(cat)}
                    isFavorite={favoriteSet.has(cat)}
                    isMostUsed={mostUsed.has(cat)}
                    blacklistRounds={temporaryBlacklist[cat] ?? 0}
                    isCompactMode={isCompactMode}
                    theme={theme}
                    onToggleCategory={onToggleCategory}
                    onPreviewCategory={onPreviewCategory}
                    onToggleFavoriteCategory={onToggleFavoriteCategory}
                    onBlockCategory={onBlockCategory}
                />
            ))}
        </ul>
    );
};
