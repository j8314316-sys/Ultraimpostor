import React from 'react';
import { CheckCheck, Sparkles, Utensils, Zap, Clapperboard, Compass, Gamepad2, Diamond, Book, Leaf, Brain, Trophy, Home, type LucideIcon } from 'lucide-react';
import { ThemeConfig } from '../../types';
import { CURATED_COLLECTIONS } from '../../constants';
import { categoryPairCount } from '../../categories';
import { readableOn, readableAccent } from '../../utils/color';

interface Props {
    selectedCategories: string[];
    theme: ThemeConfig;
    onToggleCollection: (colId: string) => void;
}

const IconMap: Record<string, LucideIcon> = {
    Utensils, Zap, Clapperboard, Compass, Gamepad2, Diamond, Book, Leaf, Brain, Trophy, Home
};

// Conteos del manifiesto/registro: correctos antes de que carguen
// los pares canónicos (antes saldrían a 0 en el arranque ligero).
const getCategoryWordCount = categoryPairCount;

export const CollectionGrid: React.FC<Props> = ({ selectedCategories, theme, onToggleCollection }) => {
    // Sin filtro (selección vacía) todas las colecciones están en juego.
    const noFilter = selectedCategories.length === 0;
    const isCollectionActive = (colId: string) => {
        if (noFilter) return true;
        const col = CURATED_COLLECTIONS.find(c => c.id === colId);
        return col ? col.categories.every(cat => selectedCategories.includes(cat)) : false;
    };

    // Count how many categories in the collection are selected (for partial progress)
    const getCollectionProgress = (colId: string): number => {
        const col = CURATED_COLLECTIONS.find(c => c.id === colId);
        if (!col || col.categories.length === 0) return 0;
        if (noFilter) return 1;
        const activeCount = col.categories.filter(cat => selectedCategories.includes(cat)).length;
        return activeCount / col.categories.length;
    };

    return (
        <div className="grid grid-cols-2 gap-3 animate-in fade-in slide-in-from-right duration-300">
            {CURATED_COLLECTIONS.map(col => {
                const active = isCollectionActive(col.id);
                const progress = getCollectionProgress(col.id);
                const IconComponent = IconMap[col.icon] || Sparkles;
                const wordCount = col.categories.reduce(
                    (sum, cat) => sum + getCategoryWordCount(cat), 0
                );

                return (
                    <button
                        key={col.id}
                        type="button"
                        aria-pressed={active}
                        aria-label={`${col.name}${noFilter
                            ? ', en juego (sin filtro); tocar para filtrar solo por esta colección'
                            : active
                                ? ', marcada; tocar para desmarcar'
                                : ', tocar para marcar'}`}
                        onClick={() => onToggleCollection(col.id)}
                        className="md-tile group relative w-full p-4 rounded-2xl border text-left transition-all duration-300 active:scale-[0.98] overflow-hidden flex flex-col h-full"
                        style={{
                            backgroundColor: active ? `${theme.accent}15` : theme.cardBg,
                            borderColor: active ? theme.accent : theme.border,
                        }}
                    >
                        <div className="relative z-10 flex flex-col h-full">
                            <div className="flex justify-between items-start mb-3">
                                <div
                                    className="p-2 rounded-xl border transition-colors"
                                    style={{
                                        color: active ? readableAccent(theme) : theme.text,
                                        backgroundColor: active ? `${theme.accent}15` : theme.cardBg,
                                        borderColor: active ? `${theme.accent}40` : theme.border
                                    }}
                                >
                                    <IconComponent size={18} />
                                </div>
                                <div
                                    className="w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all"
                                    style={active
                                        ? { backgroundColor: theme.accent, borderColor: theme.accent, color: readableOn(theme.accent) }
                                        : { borderColor: theme.sub }}
                                >
                                    {active && <CheckCheck size={12} strokeWidth={4} />}
                                </div>
                            </div>

                            <div className="flex-1 space-y-1.5">
                                <span className="text-sm font-extrabold tracking-tight leading-tight block break-words" style={{ color: theme.text }}>
                                    {col.name}
                                </span>
                                <p style={{ color: theme.sub }} className="text-xs leading-snug line-clamp-2">
                                    {col.description}
                                </p>
                            </div>

                            {/* Partial progress bar */}
                            {!active && progress > 0 && (
                                <div className="mt-2 h-1 rounded-full overflow-hidden" style={{ backgroundColor: theme.border }}>
                                    <div
                                        className="h-full rounded-full w-full origin-left transition-transform duration-500"
                                        style={{ transform: `scaleX(${progress})`, backgroundColor: theme.accent }}
                                    />
                                </div>
                            )}

                            <div className="mt-4 pt-3 border-t flex flex-col gap-1" style={{ borderColor: theme.border }}>
                                <p style={{ color: readableAccent(theme) }} className="text-xs font-bold italic break-words">
                                    {col.vibe}
                                </p>
                                <span style={{ color: theme.sub }} className="text-[11px]">
                                    {col.categories.length} temas · {wordCount} palabras
                                </span>
                            </div>
                        </div>

                        {active && (
                            <div
                                className="absolute inset-0 z-0 opacity-20 pointer-events-none"
                                style={{ background: `radial-gradient(circle at top right, ${theme.accent}40 0%, transparent 70%)` }}
                            />
                        )}
                    </button>
                );
            })}
        </div>
    );
};
