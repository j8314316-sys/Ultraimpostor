import React, { useState } from 'react';
import { readableOn, alertTextColor } from '../utils/color';
import { useInitialFocus } from '../hooks/useDialog';
import { Player, ThemeConfig, PrismaDecision } from '../types';
import { Sparkles, Moon, Zap, Check } from 'lucide-react';
import { vibrate } from '../utils/haptics';

interface Props {
    player: Player;
    theme: ThemeConfig;
    isLite?: boolean;
    /** Pistas reales del par (categorías propias pueden tener 1). */
    hintCount?: number;
    onDecision: (decision: PrismaDecision) => void;
}

export const PrismaDecisionView: React.FC<Props> = ({ player, theme, isLite, hintCount = 2, onDecision }) => {
    const [selected, setSelected] = useState<PrismaDecision | null>(null);
    const headingRef = useInitialFocus<HTMLHeadingElement>();

    const handleConfirm = () => {
        if (!selected) return;
        // Vibración neutra idéntica sea cual sea la elección: un
        // patrón distinto delataría la decisión a quien note el móvil.
        vibrate([30, 50]);
        onDecision(selected);
    };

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
                    Te ha tocado el Protocolo Prisma
                </span>
                <h3 ref={headingRef} tabIndex={-1} className="text-2xl font-bold mt-4 mb-2 flex items-center gap-2 justify-center" style={{ color: theme.text }}>
                    <Sparkles size={22} className="text-fuchsia-400" />
                    Protocolo Prisma
                </h3>
                <p style={{ color: theme.sub }} className="text-sm font-medium max-w-xs mx-auto leading-relaxed">
                    Elige una opción. Después verás tu carta antes de pasar el móvil.
                </p>
            </div>

            {/* Options */}
            <div className="w-full max-w-sm flex-1 flex flex-col justify-center gap-3 my-4">
                {/* Option A: SOBRECARGA */}
                <button
                    onClick={() => setSelected('overload')} aria-pressed={selected === 'overload'}
                    className="group relative w-full p-5 rounded-2xl border active:scale-[0.98] transition-all duration-200 text-left overflow-hidden backdrop-blur-md"
                    style={{
                        borderWidth: selected === 'overload' ? '2px' : '1px',
                        borderColor: selected === 'overload' ? '#06b6d4' : theme.border,
                        backgroundColor: theme.cardBg,
                        boxShadow: selected === 'overload' 
                            ? '0 0 20px rgba(6,182,212,0.3), inset 0 0 12px rgba(6,182,212,0.15)' 
                            : '0 4px 12px rgba(0,0,0,0.05)'
                    }}
                >
                    <div className="flex justify-between items-start mb-1.5">
                        <span style={{ color: selected === 'overload' ? theme.text : theme.sub }} className="text-[10px] font-black uppercase tracking-[0.2em]">
                            Senda A • Sobrecarga
                        </span>
                        {selected === 'overload' ? (
                            <Check size={16} className="text-cyan-400 animate-in zoom-in duration-200" />
                        ) : (
                            <Zap size={16} className="text-cyan-400 opacity-40 group-hover:opacity-100 transition-opacity" />
                        )}
                    </div>
                    <div className="space-y-1">
                        <span className="block text-lg font-black uppercase tracking-tight" style={{ color: theme.text }}>
                            {hintCount >= 2 ? 'Doble Pista' : hintCount === 1 ? 'Pista Única' : 'Sin Pista Que Ganar'}
                        </span>
                        <span className="block text-[10px] leading-relaxed" style={{ color: theme.sub }}>
                            {hintCount >= 2 ? 'Obtienes dos pistas, pero se filtran a' : hintCount === 1 ? 'Esta categoría solo tiene una pista: la obtienes, pero se filtra a' : 'Esta categoría no tiene pistas: no ganas ninguna y el aviso se filtra a'} {isLite ? 'un civil de los que revelen después de ti' : 'los civiles que revelen después de ti'}.
                        </span>
                    </div>
                </button>

                {/* Option B: ECLIPSE */}
                <button
                    onClick={() => setSelected('eclipse')} aria-pressed={selected === 'eclipse'}
                    className="group relative w-full p-5 rounded-2xl border active:scale-[0.98] transition-all duration-200 text-left overflow-hidden backdrop-blur-md"
                    style={{
                        borderWidth: selected === 'eclipse' ? '2px' : '1px',
                        borderColor: selected === 'eclipse' ? '#a855f7' : theme.border,
                        backgroundColor: theme.cardBg,
                        boxShadow: selected === 'eclipse' 
                            ? '0 0 20px rgba(168,85,247,0.25), inset 0 0 12px rgba(168,85,247,0.1)' 
                            : '0 4px 12px rgba(0,0,0,0.05)'
                    }}
                >
                    <div className="flex justify-between items-start mb-1.5">
                        <span style={{ color: selected === 'eclipse' ? theme.text : theme.sub }} className="text-[10px] font-black uppercase tracking-[0.2em]">
                            Senda B • Eclipse
                        </span>
                        {selected === 'eclipse' ? (
                            <Check size={16} className="text-purple-400 animate-in zoom-in duration-200" />
                        ) : (
                            <Moon size={16} className="text-purple-400 opacity-40 group-hover:opacity-100 transition-opacity" />
                        )}
                    </div>
                    <div className="space-y-1">
                        <span className="block text-lg font-black uppercase tracking-tight" style={{ color: theme.text }}>
                            Sin pistas
                        </span>
                        <span className="block text-[10px] leading-relaxed" style={{ color: theme.sub }}>
                            Juegas sin pistas, sin filtración y sin testigo.
                        </span>
                    </div>
                </button>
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
                        {selected === 'overload' ? 'Confirmar y ver pistas' :
                         'Confirmar y ver tu carta'}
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
