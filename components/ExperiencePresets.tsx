import React, { useState, memo } from 'react';
import { ThemeConfig } from '../types';
import {
    EXPERIENCE_PRESETS,
    ExperiencePresetId,
    experiencePresetById,
} from '../utils/experiencePresets';
import { Sparkles, Undo2, Check, SlidersHorizontal } from 'lucide-react';
import { vibrate } from '../utils/haptics';
import { readableAccent, cardSurface } from '../utils/color';

interface Props {
    theme: ThemeConfig;
    playerCount: number;
    activePreset: ExperiencePresetId | 'personalizado' | null;
    canUndo: boolean;
    onApply: (presetId: ExperiencePresetId) => string[];
    onUndo: () => string[] | null;
}

/**
 * Presets de experiencia de un toque (Fase 3). Indica el activo, pasa
 * a «Personalizado» si se toca algo después, muestra qué cambió y
 * permite deshacer volviendo a la configuración anterior.
 */
export const ExperiencePresets: React.FC<Props> = memo(({
    theme, playerCount, activePreset, canUndo, onApply, onUndo,
}) => {
    const [lastChanges, setLastChanges] = useState<string[] | null>(null);
    const [lastAction, setLastAction] = useState<string>('');

    const handleApply = (presetId: ExperiencePresetId) => {
        const changes = onApply(presetId);
        setLastAction(`Preset «${experiencePresetById(presetId)?.name}» aplicado`);
        setLastChanges(changes);
        vibrate(15);
    };

    const handleUndo = () => {
        const changes = onUndo();
        if (changes) {
            setLastAction('Configuración anterior restaurada');
            setLastChanges(changes);
        }
    };

    return (
        <div
            className="ev-card p-5 border relative overflow-hidden"
            style={{
                backgroundColor: cardSurface(theme, 'F5'),
                borderColor: theme.border,
                borderRadius: '24px',
                boxShadow: '0 20px 60px -15px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.05)',
            }}
        >
            <div className="flex items-center justify-between gap-2 mb-1 relative z-10">
                <div className="flex items-center gap-2 min-w-0">
                    <Sparkles size={16} style={{ color: readableAccent(theme) }} />
                    <h3 className="text-[15px] font-extrabold" style={{ color: theme.text }}>
                        ¿Cómo jugamos hoy?
                    </h3>
                </div>
                <span
                    className="ev-chip shrink-0"
                    style={{ backgroundColor: `${theme.accent}18`, color: readableAccent(theme) }}
                >
                    {activePreset === null
                        ? <><SlidersHorizontal size={10} /> Sin preset</>
                        : activePreset === 'personalizado'
                        ? <><SlidersHorizontal size={10} /> Personalizado</>
                        : <><Check size={10} strokeWidth={3} /> {experiencePresetById(activePreset)?.name}</>}
                </span>
            </div>
            <p className="ev-lead mb-4 relative z-10" style={{ color: theme.sub }}>
                {`Un toque y a repartir (${playerCount} jugador${playerCount === 1 ? '' : 'es'}). Si luego tocas protocolos o categorías, pasas a Personalizado sin perder nada.`}
            </p>

            <div className="grid grid-cols-2 gap-2 relative z-10">
                {EXPERIENCE_PRESETS.map(preset => {
                    const isActive = activePreset === preset.id;
                    return (
                        <button
                            key={preset.id}
                            onClick={() => handleApply(preset.id)}
                            aria-pressed={isActive}
                            className={`ev-pressable text-left p-3.5 rounded-2xl border ${isActive ? "ev-selected" : ""}`}
                            style={{
                                backgroundColor: isActive ? `${theme.accent}18` : 'rgba(0,0,0,0.15)',
                                borderColor: isActive ? theme.accent : theme.border,
                                // Anillo ev-selected en el acento del tema.
                                '--ev-ring': theme.accent,
                            } as React.CSSProperties}
                        >
                            <span className="flex items-center justify-between gap-1">
                                <span className="text-sm font-black" style={{ color: theme.text }}>
                                    {preset.name}
                                </span>
                                {isActive && <Check size={14} strokeWidth={3} style={{ color: readableAccent(theme) }} />}
                            </span>
                            <span className="block text-xs font-bold mt-0.5" style={{ color: readableAccent(theme) }}>
                                {preset.tagline}
                            </span>
                            <span className="block text-xs leading-snug mt-1.5" style={{ color: theme.sub }}>
                                {preset.description}
                            </span>
                        </button>
                    );
                })}
            </div>

            {lastChanges !== null && (
                <div
                    className="mt-3 rounded-2xl border p-3 relative z-10 animate-in fade-in slide-in-from-top-2 duration-300"
                    style={{ borderColor: `${theme.accent}50`, backgroundColor: `${theme.accent}0D` }}
                    role="status"
                >
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold break-words min-w-0" style={{ color: theme.text }}>
                            {lastAction}
                        </p>
                        {canUndo && (
                            <button
                                onClick={handleUndo}
                                className="ev-btn ev-btn-ghost min-h-[44px] px-3 border text-xs shrink-0"
                                style={{ borderColor: theme.accent, color: readableAccent(theme) }}
                            >
                                <Undo2 size={11} /> Deshacer
                            </button>
                        )}
                    </div>
                    {lastChanges.length > 0 ? (
                        <ul className="mt-1.5 space-y-0.5">
                            {lastChanges.map(change => (
                                <li key={change} className="text-xs" style={{ color: theme.sub }}>
                                    · {change}
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="text-xs mt-1" style={{ color: theme.sub }}>
                            Ya estaba así: no ha cambiado nada.
                        </p>
                    )}
                </div>
            )}
        </div>
    );
});
