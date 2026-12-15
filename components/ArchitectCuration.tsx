import React, { useState } from 'react';
import { CategoryData, GamePlayer, ThemeConfig } from '../types';
import { RefreshCw, EyeOff, MousePointerClick } from 'lucide-react';
import { categoryDisplayName } from '../categories';
import { DecisionShell, DecisionOption } from './DecisionShell';

interface Props {
    architect: GamePlayer;
    currentOptions: [{ categoryName: string, wordPair: CategoryData }, { categoryName: string, wordPair: CategoryData }];
    onRegenerate: () => void;
    onConfirm: (selection: { categoryName: string, wordPair: CategoryData }) => void;
    /** Dentro de la carcasa de la carta (silueta igualada). */
    compact?: boolean;
    onHide?: () => void;
    regenCount: number;
    theme: ThemeConfig;
    discreetMode?: boolean;
    /** Selección conservada al ocultar a la puerta neutra. */
    initialSelected?: number | null;
    onSelectionChange?: (selected: number | null) => void;
}

// Auth step removed — the Hold-to-Bloom gate in RevealingView.tsx already
// acts as the privacy barrier. This component shows only the selection screen.
export const ArchitectCuration: React.FC<Props> = ({ architect, currentOptions, onRegenerate, onConfirm, regenCount, theme, discreetMode = true, initialSelected = null, onSelectionChange, compact = false, onHide }) => {
    const [selectedIndex, setSelectedIndexState] = useState<number | null>(initialSelected);
    const setSelectedIndex = (idx: number | null) => {
        setSelectedIndexState(idx);
        onSelectionChange?.(idx);
    };
    const selectedOption = selectedIndex === null ? null : currentOptions[selectedIndex];

    const handleRegenerate = () => {
        setSelectedIndex(null);
        onRegenerate();
    };

    return (
        <DecisionShell
            theme={theme}
            discreetMode={discreetMode}
            compact={compact}
            onHide={onHide}
            playerName={architect.name}
            heading="eres civil y eliges la palabra de la ronda"
            confirmLabel={selectedOption ? 'Confirmar y pasar el móvil' : 'Elige una palabra'}
            confirmDisabled={!selectedOption}
            onConfirm={() => selectedOption && onConfirm(selectedOption)}
            note={(
                <span className="flex items-start justify-center gap-2 px-2">
                    <EyeOff size={14} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>
                        Si el modo Pistas está activado, el impostor recibirá la pista que corresponda a la palabra que elijas.
                    </span>
                </span>
            )}
            extra={(
                <>
                    <button
                        type="button"
                        onClick={handleRegenerate}
                        disabled={regenCount >= 3}
                        style={{
                            borderColor: theme.border,
                            color: theme.text,
                            backgroundColor: theme.cardBg,
                        }}
                        className="ev-btn ev-btn-ghost w-full min-h-[52px] border text-sm"
                    >
                        <RefreshCw size={16} aria-hidden="true" />
                        Nuevas palabras ({Math.max(0, 3 - regenCount)} restante{Math.max(0, 3 - regenCount) === 1 ? '' : 's'})
                    </button>
                    {regenCount >= 3 && (
                        <p className="text-xs text-center mt-2" style={{ color: theme.text }}>
                            Ya no quedan cambios: elige una de estas dos palabras.
                        </p>
                    )}
                </>
            )}
        >
            {currentOptions.map((option, idx) => (
                <DecisionOption
                    key={idx}
                    theme={theme}
                    discreetMode={discreetMode}
                    selected={selectedIndex === idx}
                    onSelect={() => setSelectedIndex(idx)}
                    protocolColor="#10b981"
                    icon={<MousePointerClick size={18} />}
                    eyebrow={`Opción ${idx + 1} · ${categoryDisplayName(option.categoryName)}`}
                    title={option.wordPair.civ}
                    description="Palabra que conocerán los civiles esta ronda."
                />
            ))}
        </DecisionShell>
    );
};
