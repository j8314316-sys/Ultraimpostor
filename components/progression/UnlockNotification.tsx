import React, { useState, useEffect, useRef } from 'react';
import { ThemeConfig, ProgressionUnlockEvent, ProgressionEra } from '../../types';
import { X } from 'lucide-react';
import { PrestigeSequence } from './PrestigeSequence';
import { useDialogA11y } from '../../hooks/useDialog';
import { readableOn, readableOnDark } from '../../utils/color';

interface Props {
    unlocks: ProgressionUnlockEvent[];
    theme: ThemeConfig;
    onDismiss: () => void;
}

const TIER_COLORS: Record<string, string> = {
    bronze: '#cd7f32',
    silver: '#c0c0c0',
    gold: '#ffd700',
};

const TIER_LABELS: Record<string, string> = {
    bronze: 'Bronce',
    silver: 'Plata',
    gold: 'Oro',
};

const TYPE_LABELS: Record<string, string> = {
    medal_upgrade: 'MEDALLA',
    trophy: 'TROFEO',
    collectible: 'COLECCIONABLE',
    set_complete: 'SET COMPLETO',
    level_up: 'NIVEL',
    rank_up: 'RANGO',
    prestige: 'PRESTIDIGITACIÓN',
};

export const UnlockNotification: React.FC<Props> = ({ unlocks, theme, onDismiss }) => {
    const [currentIndex, setCurrentIndex] = useState(0);
    const [isVisible, setIsVisible] = useState(false);
    const [isExiting, setIsExiting] = useState(false);
    const timersRef = useRef<number[]>([]);
    const later = (fn: () => void, ms: number) => {
        timersRef.current.push(window.setTimeout(fn, ms));
    };
    useEffect(() => () => {
        timersRef.current.forEach(id => clearTimeout(id));
    }, []);

    useEffect(() => {
        if (unlocks.length > 0) {
            setCurrentIndex(0);
            setIsVisible(true);
            setIsExiting(false);
        }
    }, [unlocks]);

    const handleNext = () => {
        if (isExiting) return;
        if (currentIndex < unlocks.length - 1) {
            setIsExiting(true);
            later(() => {
                setCurrentIndex(prev => prev + 1);
                setIsExiting(false);
            }, 200);
        } else {
            handleClose();
        }
    };

    const handleClose = () => {
        if (isExiting) return;
        setIsExiting(true);
        later(() => {
            setIsVisible(false);
            onDismiss();
        }, 300);
    };

    const dialogRef = useDialogA11y(isVisible && unlocks.length > 0, handleClose);

    if (!isVisible || unlocks.length === 0) return null;

    const current = unlocks[currentIndex];
    const tierColor = current.tier ? TIER_COLORS[current.tier] : current.color || theme.accent;
    // Panel sólido #0f172a: el color como texto se aclara hasta leerse.
    const tierTextColor = readableOnDark(tierColor);
    const typeLabel = TYPE_LABELS[current.type] || 'DESBLOQUEO';
    // El destinatario viaja en su campo (playerName); el prefijo
    // «{nombre}: » solo se lee de eventos antiguos sin campo.
    const descRaw = current.description || '';
    const colonIdx = current.playerName ? -1 : descRaw.indexOf(': ');
    const playerName = current.playerName
        ?? (colonIdx > 0 ? descRaw.substring(0, colonIdx) : null);
    const description = (colonIdx > 0 ? descRaw.substring(colonIdx + 2) : descRaw)
        .replace(/\bGOLD\b/g, 'Oro').replace(/\bSILVER\b/g, 'Plata').replace(/\bBRONZE\b/g, 'Bronce');
    const isPrestige = current.type === 'prestige';

    if (isPrestige) {
        const descStr = current.description || '';
        const colonIdx = current.playerName ? -1 : descStr.indexOf(': ');
        const playerName = current.playerName
            ?? (colonIdx !== -1 ? descStr.substring(0, colonIdx) : 'Agente');
        
        const prestigeCount = parseInt(current.id.replace('prestige_', '')) || 1;
        const newEra: ProgressionEra = prestigeCount === 1 ? 'prestidigitacion'
                     : prestigeCount === 2 ? 'prestidigitacion_elite'
                     : 'supremo';

        return (
            <PrestigeSequence
                playerName={playerName}
                newEra={newEra}
                prestigeCount={prestigeCount}
                theme={theme}
                onComplete={handleNext}
            />
        );
    }


    return (
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={`Desbloqueo: ${current.name}`}
            className="fixed inset-0 z-[300] flex items-center justify-center p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] overflow-y-auto"
            // QA: sin backdrop-blur (en ligero se apaga y el resumen
            // se leía a través). Velo oscuro + panel sólido debajo.
            style={{ backgroundColor: 'rgba(0,0,0,0.82)' }}
        >
            <button
                onClick={(e) => { e.stopPropagation(); handleClose(); }}
                className="absolute top-[calc(1rem+env(safe-area-inset-top))] right-4 z-10 w-11 h-11 rounded-full flex items-center justify-center bg-white/10 active:scale-90 transition-transform"
                style={{ color: '#cbd5e1' }}
                aria-label={unlocks.length > 1 ? "Omitir todos los desbloqueos" : "Cerrar"}
            >
                <X size={18} />
            </button>

            <div
                className={`md-unlock flex flex-col items-center gap-6 w-full max-w-xs mx-4 my-auto rounded-[2rem] border px-6 py-8 shadow-2xl transition-all duration-300 ${
                    isExiting ? 'opacity-0 scale-95 translate-y-4' : 'opacity-100 scale-100 translate-y-0'
                }`}
                style={{ animation: !isExiting ? 'fadeInScale 0.5s cubic-bezier(0.16, 1, 0.3, 1)' : 'none', backgroundColor: '#0f172a', borderColor: `${tierColor}66` }}
            >
                <div className="sr-only" role="status" aria-live="polite">
                    {`Desbloqueo ${currentIndex + 1} de ${unlocks.length}${playerName ? ` para ${playerName}` : ''}: ${typeLabel.toLowerCase()} ${current.name}. ${description}`}
                </div>
                {playerName && (
                    <p className="text-sm font-extrabold text-center break-words max-w-full" style={{ color: '#e2e8f0' }}>
                        Para {playerName}
                    </p>
                )}
                {/* Type label */}
                <span
                    className="text-[10px] font-black uppercase tracking-[0.3em] px-4 py-1.5 rounded-full border"
                    style={{
                        color: tierTextColor,
                        borderColor: `${tierColor}40`,
                        backgroundColor: `${tierColor}10`
                    }}
                >
                    {typeLabel}{current.tier && TIER_LABELS[current.tier] ? ` · ${TIER_LABELS[current.tier]}` : ''}
                </span>

                {/* Icon */}
                <div
                    aria-hidden="true"
                    className="text-6xl"
                    style={{
                        filter: `drop-shadow(0 0 30px ${tierColor}80)`,
                        animation: 'bounceIn 0.6s cubic-bezier(0.34, 1.56, 0.64, 1)'
                    }}
                >
                    {current.icon || '🏅'}
                </div>

                {/* Name */}
                <h2
                    tabIndex={-1} data-dialog-initial
                    className="text-2xl font-extrabold text-center break-words max-w-full"
                    style={{
                        color: tierTextColor,
                        textShadow: `0 0 30px ${tierColor}60`
                    }}
                >
                    {current.name}
                </h2>

                {/* Description */}
                {description && (
                    <p className="text-sm text-center max-w-[250px] break-words" style={{ color: '#e2e8f0' }}>
                        {description}
                    </p>
                )}

                {/* XP gained */}
                {current.xpGained > 0 && (
                    <div
                        className="flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black"
                        style={{
                            backgroundColor: `${theme.accent}15`,
                            color: readableOnDark(theme.accent)
                        }}
                    >
                        +{current.xpGained} XP
                    </div>
                )}

                {/* Progress indicator */}
                {unlocks.length > 8 ? (
                    <div className="w-full mt-2">
                        <div
                            role="progressbar"
                            aria-label="Progreso de desbloqueos"
                            aria-valuemin={1}
                            aria-valuemax={unlocks.length}
                            aria-valuenow={currentIndex + 1}
                            className="h-1.5 w-full rounded-full overflow-hidden"
                            style={{ backgroundColor: 'rgba(203,213,225,0.25)' }}
                        >
                            <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{ width: `${((currentIndex + 1) / unlocks.length) * 100}%`, backgroundColor: tierColor }}
                            />
                        </div>
                        <span className="ev-nums block text-center text-xs font-semibold mt-2" style={{ color: '#cbd5e1' }}>
                            {`${currentIndex + 1} de ${unlocks.length} desbloqueos`}
                        </span>
                    </div>
                ) : unlocks.length > 1 && (
                    <div className="flex items-center gap-3 mt-2">
                        <div className="flex gap-1">
                            {unlocks.map((_, i) => (
                                <div
                                    key={i}
                                    className="w-1.5 h-1.5 rounded-full transition-all duration-300"
                                    style={{
                                        backgroundColor: i === currentIndex ? tierColor || theme.accent : 'rgba(203,213,225,0.25)',
                                        transform: i === currentIndex ? 'scale(1.3)' : 'scale(1)'
                                    }}
                                />
                            ))}
                        </div>
                        <span className="ev-nums text-xs font-semibold" style={{ color: '#cbd5e1' }}>
                            {`${currentIndex + 1} de ${unlocks.length} desbloqueos`}
                        </span>
                    </div>
                )}

                <button
                    type="button"
                    onClick={handleNext}
                    className="ev-btn ev-btn-ghost mt-4 min-h-[52px] px-7 border text-sm"
                    style={{ borderColor: tierColor, color: readableOn(tierColor), backgroundColor: tierColor }}
                >
                    {currentIndex < unlocks.length - 1 ? 'Siguiente' : 'Cerrar'}
                </button>
            </div>
        </div>
    );
};
