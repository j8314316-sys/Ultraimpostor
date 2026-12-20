import React, { useMemo, useState, memo } from 'react';
import { GameState, ThemeConfig } from '../types';
import {
    EXPERIENCE_PRESETS,
    ExperiencePresetId,
    experiencePresetById,
    presetChanges,
    presetMatchesCurrent,
} from '../utils/experiencePresets';
import {
    PresetTableContext,
    presetAvailability,
    recommendPreset,
} from '../utils/presetAdvice';
import { ArrowLeft, Check, Sparkles, Undo2, X } from 'lucide-react';
import { vibrate } from '../utils/haptics';
import { readableAccent, readableOn, cardSurface } from '../utils/color';
import { useDialogA11y } from '../hooks/useDialog';

interface Props {
    theme: ThemeConfig;
    settings: GameState['settings'];
    impostorCount: number;
    table: PresetTableContext;
    userCategoryIds: string[];
    activePreset: ExperiencePresetId | 'personalizado' | null;
    canUndo: boolean;
    onApply: (presetId: ExperiencePresetId) => string[];
    onUndo: () => string[] | null;
    onClose: () => void;
}

/**
 * Pantalla aparte de presets (2026-12-15): recomienda según mesa e
 * historial sin aplicar nada al entrar. Cada preset enseña qué
 * cambiaría respecto a la configuración actual antes del toque;
 * aplicar es explícito y reversible (deshacer).
 */
export const PresetsScreen: React.FC<Props> = memo(({
    theme, settings, impostorCount, table, userCategoryIds,
    activePreset, canUndo, onApply, onUndo, onClose,
}) => {
    const dialogRef = useDialogA11y(true, onClose);
    const [lastAction, setLastAction] = useState<string>('');
    const [lastChanges, setLastChanges] = useState<string[] | null>(null);

    const context = useMemo(() => ({
        playerCount: table.playerCount,
        magistradoMinPlayers: settings.magistradoMinPlayers,
        memoryTimeMultiplier: settings.memoryModeConfig.timeMultiplier,
        userCategoryIds,
    }), [table.playerCount, settings.magistradoMinPlayers,
        settings.memoryModeConfig.timeMultiplier, userCategoryIds]);

    const recommendation = useMemo(() => recommendPreset(table), [table]);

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

    const contextLine = table.playerCount < 3
        ? `Sois ${table.playerCount} jugador${table.playerCount === 1 ? '' : 'es'}`
        : `Sois ${table.playerCount} · ${table.roundsPlayed} ronda${table.roundsPlayed === 1 ? '' : 's'} jugada${table.roundsPlayed === 1 ? '' : 's'}`
            + (table.nightRounds > 0
                ? ` · ${table.nightRounds} esta noche`
                : '');

    return (
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Presets de experiencia"
            className="fixed inset-0 z-[200] flex flex-col animate-in slide-in-from-bottom duration-300 overflow-hidden"
            style={{ background: theme.bg, color: theme.text }}
        >
            <div
                className="flex items-center justify-between px-6 py-4 pt-[calc(1rem+env(safe-area-inset-top))] border-b shrink-0"
                style={{ borderColor: theme.border, backgroundColor: cardSurface(theme, 'F5') }}
            >
                <div className="flex items-center gap-3 min-w-0">
                    <div
                        className="w-8 h-8 shrink-0 rounded-lg flex items-center justify-center"
                        style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                    >
                        <Sparkles size={16} />
                    </div>
                    <h1 tabIndex={-1} data-dialog-initial className="text-lg font-black uppercase tracking-wider break-words">
                        ¿Cómo jugamos hoy?
                    </h1>
                </div>
                <button
                    onClick={onClose}
                    aria-label="Cerrar presets y volver a la principal"
                    className="w-11 h-11 shrink-0 ml-3 rounded-full flex items-center justify-center active:scale-95 hover:bg-white/10 border active:bg-white/10"
                    style={{
                        color: theme.text,
                        backgroundColor: 'rgba(255,255,255,0.05)',
                        borderColor: 'rgba(255,255,255,0.1)',
                    }}
                >
                    <X size={20} />
                </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 pb-[calc(2rem+env(safe-area-inset-bottom))] no-scrollbar">
                <div className="max-w-md mx-auto space-y-4">
                    <div>
                        <p className="text-sm font-bold" style={{ color: theme.text }}>
                            {contextLine}
                        </p>
                        <p className="text-xs mt-1 leading-relaxed" style={{ color: theme.sub }}>
                            {recommendation.reason} Nada se aplica solo: mira qué
                            cambiaría cada preset y toca el que quieras.
                        </p>
                    </div>

                    {canUndo && lastChanges === null && (
                        <div
                            className="rounded-2xl border p-3 flex items-center gap-3"
                            style={{ borderColor: `${theme.accent}50`, backgroundColor: `${theme.accent}0D` }}
                        >
                            <p className="text-xs flex-1" style={{ color: theme.sub }}>
                                Hay una configuración anterior guardada de un preset aplicado.
                            </p>
                            <button
                                onClick={handleUndo}
                                className="ev-btn ev-btn-ghost min-h-[44px] px-3 border text-xs shrink-0"
                                style={{ borderColor: theme.accent, color: readableAccent(theme) }}
                            >
                                <Undo2 size={11} /> Deshacer
                            </button>
                        </div>
                    )}

                    {lastChanges !== null && (
                        <div
                            className="rounded-2xl border p-3 animate-in fade-in slide-in-from-top-2 duration-300"
                            style={{ borderColor: `${theme.accent}50`, backgroundColor: `${theme.accent}0D` }}
                            role="status"
                        >
                            <p className="text-sm font-bold break-words" style={{ color: theme.text }}>
                                {lastAction}
                            </p>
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
                            <div className="flex gap-2 mt-3">
                                <button
                                    onClick={onClose}
                                    className="ev-btn ev-btn-primary min-h-[44px] px-4 text-xs font-black flex-1"
                                    style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                                >
                                    <ArrowLeft size={12} /> Volver a la principal
                                </button>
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
                        </div>
                    )}

                    {EXPERIENCE_PRESETS.map(preset => {
                        const isActive = activePreset === preset.id;
                        const isRecommended = recommendation.presetId === preset.id;
                        const availability = presetAvailability(preset.id, context);
                        const matches = availability.available
                            && presetMatchesCurrent(settings, impostorCount, preset.id, context);
                        const changes = availability.available && !matches
                            ? presetChanges(settings, impostorCount, preset.id, context)
                            : [];
                        return (
                            <article
                                key={preset.id}
                                className={`ev-card p-5 border relative overflow-hidden ${isActive ? 'ev-selected' : ''} ${isRecommended ? 'md-preset-recommended' : ''}`}
                                style={{
                                    backgroundColor: cardSurface(theme, 'F5'),
                                    borderColor: isRecommended || isActive ? theme.accent : theme.border,
                                    borderRadius: '24px',
                                    '--ev-ring': theme.accent,
                                } as React.CSSProperties}
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <h2 className="text-base font-black" style={{ color: theme.text }}>
                                            {preset.name}
                                        </h2>
                                        <p className="text-xs font-bold mt-0.5" style={{ color: readableAccent(theme) }}>
                                            {preset.tagline}
                                        </p>
                                    </div>
                                    <div className="flex flex-col items-end gap-1 shrink-0">
                                        {isRecommended && (
                                            <span
                                                className="ev-chip"
                                                style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                                            >
                                                <Sparkles size={10} /> Recomendado
                                            </span>
                                        )}
                                        {isActive ? (
                                            <span
                                                className="ev-chip"
                                                style={{ backgroundColor: `${theme.accent}18`, color: readableAccent(theme) }}
                                            >
                                                <Check size={10} strokeWidth={3} /> Activo
                                            </span>
                                        ) : matches ? (
                                            <span
                                                className="ev-chip"
                                                style={{ backgroundColor: `${theme.accent}18`, color: readableAccent(theme) }}
                                            >
                                                <Check size={10} strokeWidth={3} /> Ya juegas así
                                            </span>
                                        ) : null}
                                    </div>
                                </div>
                                <p className="text-xs leading-relaxed mt-2" style={{ color: theme.sub }}>
                                    {preset.description}
                                </p>

                                {availability.notes.length > 0 && (
                                    <ul className="mt-2 space-y-0.5">
                                        {availability.notes.map(note => (
                                            <li key={note} className="text-xs font-bold" style={{ color: theme.text }}>
                                                {note}
                                            </li>
                                        ))}
                                    </ul>
                                )}

                                {availability.available && (
                                    <div className="mt-3">
                                        <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: theme.sub }}>
                                            {matches
                                                ? 'Sin cambios: tu configuración ya es esta'
                                                : changes.length <= 2
                                                    ? `Casi lo tienes: ${changes.length === 1 ? 'falta 1 cambio' : `faltan ${changes.length} cambios`}`
                                                    : 'Qué cambiaría'}
                                        </p>
                                        {changes.length > 0 && (
                                            <ul className="mt-1 space-y-0.5">
                                                {changes.map(change => (
                                                    <li key={change} className="text-xs" style={{ color: theme.sub }}>
                                                        · {change}
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </div>
                                )}

                                <button
                                    onClick={() => handleApply(preset.id)}
                                    disabled={!availability.available || isActive}
                                    aria-pressed={isActive}
                                    aria-label={isActive
                                        ? `Preset ${preset.name} ya activo`
                                        : `Aplicar preset ${preset.name}`}
                                    className="ev-btn ev-btn-primary w-full min-h-[48px] mt-4 text-sm font-black"
                                    style={{
                                        backgroundColor: isActive ? theme.border : theme.accent,
                                        color: isActive ? theme.sub : readableOn(theme.accent),
                                    }}
                                >
                                    {isActive
                                        ? <><Check size={14} strokeWidth={3} /> Ya activo</>
                                        : `Aplicar ${preset.name}`}
                                </button>
                            </article>
                        );
                    })}

                    <p className="text-xs leading-relaxed text-center" style={{ color: theme.sub }}>
                        Aplicar guarda tu configuración anterior: puedes deshacer
                        y volver a lo tuyo. Si luego tocas protocolos o categorías,
                        pasas a Personalizado sin perder nada.
                    </p>
                </div>
            </div>
        </div>
    );
});
