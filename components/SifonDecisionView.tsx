import React, { useState } from 'react';
import { readableOn, alertTextColor, readableAccent } from '../utils/color';
import { useInitialFocus } from '../hooks/useDialog';
import { GamePlayer, ThemeConfig, SifonDecision } from '../types';
import { Network, Ghost, ShieldCheck, Check } from 'lucide-react';
import { vibrate } from '../utils/haptics';

interface Props {
    player: GamePlayer;
    theme: ThemeConfig;
    impostorCount: number;
    hintCount?: number;
    /** ¿Queda otro impostor elegible tras este para la cascada? */
    hasNextCandidate?: boolean;
    onDecision: (decision: SifonDecision) => void;
}

export const SifonDecisionView: React.FC<Props> = ({ player, theme, impostorCount, hintCount = 2, hasNextCandidate = false, onDecision }) => {
    const [selected, setSelected] = useState<SifonDecision | null>(null);
    const headingRef = useInitialFocus<HTMLHeadingElement>();

    const handleConfirm = () => {
        if (!selected) return;
        vibrate([30, 50]);
        onDecision(selected);
    };

    const isOnlyOneOtherImpostor = impostorCount <= 2;
    const sifonTitle = isOnlyOneOtherImpostor ? "Robar pista al otro impostor" : "Robar pista a los otros impostores";
    const hintPhrase = hintCount >= 2
        ? '2 pistas'
        : hintCount === 1
            ? 'la única pista de esta categoría'
            : 'ninguna pista (esta categoría no tiene)';
    const sifonDesc = isOnlyOneOtherImpostor
        ? `Recibes ${hintPhrase} pero tu compañero impostor se quedará sin ninguna si aún no ha revelado y lo recibido se filtrará a los civiles que revelen después de ti.`
        : `Recibes ${hintPhrase} pero tus compañeros impostores que aún no hayan revelado se quedarán sin ninguna y lo recibido se filtrará a los civiles que revelen después de ti.`;

    // Tras confirmar siempre vuelves a tu carta (también con
    // integridad, que pasa el dilema al siguiente impostor elegible).
    const confirmText = selected === 'sifon' ? 'Confirmar y ver pistas' :
                        'Confirmar y ver tu carta';

    return (
        <div className="flex flex-col h-full items-center justify-between p-6 pb-[calc(3rem+env(safe-area-inset-bottom))] overflow-y-auto relative z-10 animate-in slide-in-from-bottom-4 duration-500 pt-[calc(2rem+env(safe-area-inset-top))]">
            {/* Header */}
            <div className="text-center w-full mt-4 flex flex-col items-center gap-1.5 animate-in slide-in-from-top duration-700">
                <span className="text-[10px] font-black uppercase tracking-[0.3em]" style={{ color: theme.sub }}>
                    Carta de {player.name}
                </span>
                <span className="text-xs font-black uppercase tracking-widest animate-pulse" style={{ color: alertTextColor(theme.text, 'error') }}>
                    Eres un Impostor
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider max-w-[260px] leading-snug" style={{ color: theme.sub }}>
                    Te ha tocado el Protocolo Sifón
                </span>
                <h3 ref={headingRef} tabIndex={-1} className="text-2xl font-bold mt-4 mb-2 flex items-center gap-2 justify-center" style={{ color: theme.text }}>
                    <Network size={22} className="text-cyan-400" />
                    Protocolo Sifón
                </h3>
                <p style={{ color: theme.sub }} className="text-sm font-medium max-w-xs mx-auto leading-relaxed">
                    Elige una opción. Después verás tu carta antes de pasar el móvil.
                </p>
            </div>

            {/* Options */}
            <div className="w-full max-w-sm flex-1 flex flex-col justify-center gap-3 my-4">
                {/* SIFON */}
                <button
                    onClick={() => setSelected('sifon')} aria-pressed={selected === 'sifon'}
                    className="group relative w-full p-5 rounded-2xl border active:scale-[0.98] transition-all duration-200 text-left overflow-hidden backdrop-blur-md"
                    style={{
                        borderWidth: selected === 'sifon' ? '2px' : '1px',
                        borderColor: selected === 'sifon' ? '#06b6d4' : theme.border,
                        backgroundColor: theme.cardBg,
                        boxShadow: selected === 'sifon' 
                            ? '0 0 20px rgba(6,182,212,0.3), inset 0 0 12px rgba(6,182,212,0.15)' 
                            : '0 4px 12px rgba(0,0,0,0.05)'
                    }}
                >
                    <div className="flex justify-between items-start mb-1.5">
                        <span style={{ color: selected === 'sifon' ? theme.text : theme.sub }} className="text-[10px] font-black uppercase tracking-[0.2em]">
                            Consolidación Total
                        </span>
                        {selected === 'sifon' ? (
                            <Check size={16} className="text-cyan-400 animate-in zoom-in duration-200" />
                        ) : (
                            <Network size={16} className="text-cyan-400 opacity-40 group-hover:opacity-100 transition-opacity" />
                        )}
                    </div>
                    <div className="space-y-1">
                        <span className="block text-lg font-black uppercase tracking-tight" style={{ color: theme.text }}>
                            {sifonTitle}
                        </span>
                        <span className="block text-[10px] leading-relaxed" style={{ color: theme.sub }}>
                            {sifonDesc}
                        </span>
                    </div>
                </button>

                {/* SILENCE */}
                <button
                    onClick={() => setSelected('silence')} aria-pressed={selected === 'silence'}
                    className="group relative w-full p-5 rounded-2xl border active:scale-[0.98] transition-all duration-200 text-left overflow-hidden backdrop-blur-md"
                    style={{
                        borderWidth: selected === 'silence' ? '2px' : '1px',
                        borderColor: selected === 'silence' ? 'rgba(156,163,175,0.8)' : theme.border,
                        backgroundColor: theme.cardBg,
                        boxShadow: selected === 'silence' 
                            ? '0 0 20px rgba(156,163,175,0.25), inset 0 0 12px rgba(156,163,175,0.1)' 
                            : '0 4px 12px rgba(0,0,0,0.05)'
                    }}
                >
                    <div className="flex justify-between items-start mb-1.5">
                        <span style={{ color: selected === 'silence' ? 'rgba(156,163,175,0.9)' : theme.sub }} className="text-[10px] font-black uppercase tracking-[0.2em]">
                            Silencio Absoluto
                        </span>
                        {selected === 'silence' ? (
                            <Check size={16} className="text-gray-400 animate-in zoom-in duration-200" />
                        ) : (
                            <Ghost size={16} className="text-gray-400 opacity-40 group-hover:opacity-100 transition-opacity" />
                        )}
                    </div>
                    <div className="space-y-1">
                        <span className="block text-lg font-black uppercase tracking-tight" style={{ color: theme.text }}>
                            Silencio
                        </span>
                        <span className="block text-[10px] leading-relaxed" style={{ color: theme.sub }}>
                            Juegas sin ninguna pista (modo fantasma). Tus aliados impostores conservan sus pistas y no se ven afectados.
                        </span>
                    </div>
                </button>

                {/* INTEGRITY: siempre disponible; con 2 impostores es cooperar */}
                {(
                    <button
                        onClick={() => setSelected('integrity')} aria-pressed={selected === 'integrity'}
                        className="group relative w-full p-5 rounded-2xl border active:scale-[0.98] transition-all duration-200 text-left overflow-hidden backdrop-blur-md"
                        style={{
                            borderWidth: selected === 'integrity' ? '2px' : '1px',
                            borderColor: selected === 'integrity' ? theme.accent : theme.border,
                            backgroundColor: theme.cardBg,
                            boxShadow: selected === 'integrity' 
                                ? `0 0 20px ${theme.accent}30, inset 0 0 12px ${theme.accent}15` 
                                : '0 4px 12px rgba(0,0,0,0.05)'
                        }}
                    >
                        <div className="flex justify-between items-start mb-1.5">
                            <span style={{ color: selected === 'integrity' ? readableAccent(theme) : theme.sub }} className="text-[10px] font-black uppercase tracking-[0.2em]">
                                Integridad (Estándar)
                            </span>
                            {selected === 'integrity' ? (
                                <Check size={16} style={{ color: readableAccent(theme) }} className="animate-in zoom-in duration-200" />
                            ) : (
                                <ShieldCheck size={16} style={{ color: readableAccent(theme) }} className="opacity-40 group-hover:opacity-100 transition-opacity" />
                            )}
                        </div>
                        <div className="space-y-1">
                            <span className="block text-lg font-black uppercase tracking-tight" style={{ color: theme.text }}>
                                Integridad
                            </span>
                            <span className="block text-[10px] leading-relaxed" style={{ color: theme.sub }}>
                                {hasNextCandidate ? 'Conservas tu pista normal y el dilema se pasa al siguiente impostor elegible.' : 'Conservas tu pista normal, tus compañeros la suya y el dilema se cierra cooperando.'}
                            </span>
                        </div>
                    </button>
                )}
            </div>

            {/* Controls */}
            <div className="w-full max-w-sm space-y-3">
                {/* Fixed height container to prevent layout shifting */}
                <div className="h-14 w-full relative">
                    <button
                        onClick={handleConfirm}
                        disabled={!selected}
                        aria-hidden={!selected}
                        tabIndex={selected ? 0 : -1}
                        style={{
                            backgroundColor: theme.accent,
                            color: readableOn(theme.accent),
                            boxShadow: selected ? `0 0 20px ${theme.accent}40` : 'none',
                            opacity: selected ? 1 : 0,
                            transform: selected ? 'scale(1)' : 'scale(0.95)',
                            pointerEvents: selected ? 'auto' : 'none'
                        }}
                        className="absolute inset-0 w-full h-full rounded-xl font-bold uppercase tracking-widest text-xs flex items-center justify-center gap-2 transition-all duration-300 transform-gpu active:scale-95"
                    >
                        {confirmText}
                    </button>
                </div>

                <div className="flex items-start justify-center gap-1.5 opacity-60 px-2 text-center">
                    <span className="text-[9px] uppercase tracking-wider w-full" style={{ color: theme.text }}>
                        Solo tú puedes ver esta pantalla.
                    </span>
                </div>
            </div>
        </div>
    );
};
