import React, { useEffect, useState } from 'react';
import { Crown, Gavel, Sparkles } from 'lucide-react';
import { ThemeConfig } from '../types';
import { useDialogA11y, useInitialFocus, prefersReducedMotion } from '../hooks/useDialog';
import { withAlpha } from '../utils/color';

interface Props {
    alcaldeName: string;
    theme: ThemeConfig;
    onContinue: () => void;
}

export const MagistradoAnnouncement: React.FC<Props> = ({
    alcaldeName,
    theme,
    onContinue
}) => {
    // Movimiento reducido o modo ligero: sin fanfarria de 2 s,
    // directo al anuncio con su botón enfocado.
    const skipFanfare = prefersReducedMotion() ||
        document.documentElement.getAttribute('data-perf') === 'low';
    const [phase, setPhase] = useState<'fanfare' | 'main'>(skipFanfare ? 'main' : 'fanfare');
    const dialogRef = useDialogA11y(true, () => {
        // Escape en fanfarria solo avanza a la explicacion, como el toque.
        if (phase === 'fanfare') setPhase('main');
        else onContinue();
    });
    const continueRef = useInitialFocus<HTMLButtonElement>(phase === 'main' ? 'main' : null);

    useEffect(() => {
        if (skipFanfare) return;
        const timer = setTimeout(() => setPhase('main'), 2000);
        return () => clearTimeout(timer);
    }, [skipFanfare]);
    
    return (
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={phase === 'fanfare'
                ? 'Magistrado: anuncio del alcalde'
                : `Magistrado: ${alcaldeName} es el alcalde`}
            className="md-magistrado fixed inset-0 z-[200] flex items-center justify-center p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] overflow-y-auto animate-in fade-in duration-700"
            onClick={phase === 'fanfare' ? () => setPhase('main') : undefined}
            style={{ backgroundColor: 'rgba(0, 0, 0, 0.95)' }}>
            
            {phase === 'fanfare' ? (
                // Fase 1: Fanfare dramática
                <div className="md-magistrado-fanfare text-center animate-in zoom-in duration-500 my-auto">
                    <Crown 
                        size={100} 
                        className="mx-auto mb-4"
                        style={{ 
                            color: '#FFD700',
                            filter: 'drop-shadow(0 0 20px rgba(255, 215, 0, 0.6))'
                        }} 
                    />
                    <div 
                        className="text-5xl sm:text-7xl font-black uppercase tracking-wider"
                        style={{ 
                            color: '#FFD700',
                            textShadow: '0 0 40px rgba(255, 215, 0, 0.8)'
                        }}>
                        Habemus
                    </div>
                    <button type="button" autoFocus onClick={() => setPhase('main')} className="mt-6 text-xs font-semibold px-4" style={{ color: '#e8c574' }}>
                        Toca para continuar
                    </button>
                </div>
            ) : (
                // Fase 2: Revelación y explicación
                <div className="md-magistrado-panel max-w-lg w-full text-center space-y-6 animate-in slide-in-from-bottom duration-500 my-auto">
                    {/* Título */}
                    <div>
                        <div
                            className="font-black uppercase tracking-widest mb-3 break-words"
                            style={{
                                color: '#FFD700',
                                textShadow: '0 0 30px rgba(255, 215, 0, 0.7)',
                                // Con texto grande, text-4xl + tracking desbordaba a 412px.
                                fontSize: 'clamp(1.75rem, 9vw, 3.75rem)',
                                lineHeight: 1.1,
                            }}>
                            Magistratum
                        </div>
                        <div 
                            className="h-1 w-48 mx-auto rounded-full"
                            style={{ backgroundColor: '#FFD700' }} 
                        />
                    </div>
                    
                    {/* Nombre del Alcalde */}
                    <div className="md-magistrado-alcalde py-6 px-8 rounded-xl border-2"
                        style={{
                            backgroundColor: 'rgba(15,23,42,0.88)',
                            borderColor: '#FFD700',
                            boxShadow: '0 0 30px rgba(255, 215, 0, 0.15)'
                        }}>
                        <div className="text-xs sm:text-sm uppercase tracking-wider opacity-70 mb-2"
                            style={{ color: '#FFD700' }}>
                            Alcalde de la ronda
                        </div>
                        <div className="text-3xl sm:text-4xl font-black flex items-center justify-center gap-3"
                            style={{ color: '#f8fafc' }}>
                            <Crown size={28} className="shrink-0" style={{ color: '#FFD700' }} />
                            <span className="min-w-0 break-words">{alcaldeName}</span>
                            <Crown size={28} className="shrink-0" style={{ color: '#FFD700' }} />
                        </div>
                    </div>
                    
                    {/* Explicación */}
                    <div className="space-y-3 text-left">
                        <div className="flex items-start gap-3 p-4 rounded-xl border"
                            style={{ 
                                backgroundColor: `${theme.accent}15`,
                                borderColor: `${theme.border}`
                            }}>
                            <Gavel size={24} className="shrink-0 mt-0.5" style={{ color: '#FFD700' }} />
                            <div>
                                <div className="font-bold text-sm" style={{ color: '#f8fafc' }}>
                                    Voto de calidad
                                </div>
                                <div className="text-xs opacity-80 mt-1" style={{ color: '#cbd5e1' }}>
                                    Costumbre de mesa: si hay empate al votar en persona, su voto cuenta doble.
                                </div>
                            </div>
                        </div>
                        
                        <div className="flex items-start gap-3 p-4 rounded-xl border"
                            style={{ 
                                backgroundColor: `${theme.accent}15`,
                                borderColor: `${theme.border}`
                            }}>
                            <Sparkles size={24} className="shrink-0 mt-0.5" style={{ color: '#10b981' }} />
                            <div>
                                <div className="font-bold text-sm" style={{ color: '#f8fafc' }}>
                                    Civil confirmado
                                </div>
                                <div className="text-xs opacity-80 mt-1" style={{ color: '#cbd5e1' }}>
                                    Es civil seguro: no es impostor.
                                </div>
                            </div>
                        </div>
                    </div>
                    
                    {/* Advertencia */}
                    <div className="text-xs italic opacity-70 p-3 rounded-lg border text-center"
                        style={{ 
                            color: '#cbd5e1',
                            borderColor: withAlpha(theme.border, '80')
                        }}>
                        ⚠️ Los impostores intentarán manipular al Alcalde.<br/>
                        La partida sigue cara a cara, como siempre.
                    </div>
                    
                    {/* Botón */}
                    <button
                        ref={continueRef}
                        onClick={onContinue}
                        className="md-magistrado-cta w-full py-4 rounded-xl font-bold text-lg uppercase tracking-wider transition-all hover:scale-[1.02] active:scale-[0.98]"
                        style={{
                            backgroundColor: '#FFD700',
                            color: '#000',
                            boxShadow: '0 10px 30px rgba(255, 215, 0, 0.4)'
                        }}>
                        A la mesa
                    </button>
                </div>
            )}
        </div>
    );
};