import React, { useState, useEffect } from 'react';
import { ThemeConfig, ProgressionEra } from '../../types';
import { useDialogA11y, useInitialFocus } from '../../hooks/useDialog';

interface Props {
    playerName: string;
    newEra: ProgressionEra;
    prestigeCount: number;
    theme: ThemeConfig;
    onComplete: () => void;
}

const ERA_MESSAGES: Record<ProgressionEra, { title: string; subtitle: string; icon: string; color: string }> = {
    base: { title: 'ERA BASE', subtitle: 'Inicio del camino', icon: '🛡️', color: '#9ca3af' },
    prestidigitacion: {
        title: 'PRESTIDIGITACIÓN',
        subtitle: 'El ilusionismo comienza. Tu nivel se reinicia. Tu legado permanece.',
        icon: '✦',
        color: '#a855f7'
    },
    prestidigitacion_elite: {
        title: 'PRESTIDIGITACIÓN ÉLITE',
        subtitle: 'Solo quien ha estado en muchas mesas llega aquí. Nada será igual.',
        icon: '✦✦',
        color: '#fbbf24'
    },
    supremo: {
        title: 'ESTADO SUPREMO',
        subtitle: 'Ya no hay más engaños que descubrir. Eres la máscara. Eres el sistema.',
        icon: '👁️🗨️',
        color: '#ffffff'
    },
};

export const PrestigeSequence: React.FC<Props> = ({ playerName, newEra, prestigeCount, onComplete }) => {
    const msg = ERA_MESSAGES[newEra];
    // Diálogo accesible como el resto: Escape completa la secuencia
    // sin esperar a la fase final y el foco queda atrapado dentro.
    const dialogRef = useDialogA11y(true, onComplete);
    // Movimiento reducido y modo ligero: sin destello ni flotación.
    const reducedMotion = typeof window !== 'undefined' && (
        window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        document.documentElement.getAttribute('data-motion') === 'reduced' ||
        document.documentElement.getAttribute('data-perf') === 'low'
    );
    // Con movimiento reducido ni siquiera el primer fotograma es
    // destello a pantalla completa.
    const [phase, setPhase] = useState<'flash' | 'reveal' | 'done'>(
        reducedMotion ? 'reveal' : 'flash'
    );

    // El foco inicial va al título; al completarse la secuencia
    // pasa a «Continuar» (autoFocus no reenfoca al cambiar la fase).
    const continueRef = useInitialFocus<HTMLButtonElement>(
        phase === 'done' ? 'done' : null
    );

    useEffect(() => {
        // Movimiento reducido: sin destello a pantalla completa y
        // se puede continuar enseguida.
        const t1 = setTimeout(() => setPhase('reveal'), reducedMotion ? 0 : 800);
        const t2 = setTimeout(() => setPhase('done'), reducedMotion ? 300 : 5000);
        return () => { clearTimeout(t1); clearTimeout(t2); };
    }, [reducedMotion]);

    return (
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={`${msg.title}: ${playerName}`}
            className="md-prestige fixed inset-0 z-[350] flex flex-col items-center p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] overflow-y-auto"
            style={{ backgroundColor: '#000' }}
        >
            {phase === 'flash' && (
                <div className="absolute inset-0 animate-flash" style={{ backgroundColor: msg.color }} />
            )}

            <div className={`flex flex-col items-center gap-6 max-w-sm mx-4 my-auto transition-all duration-1000 ${
                phase === 'flash' ? 'opacity-0 scale-75' : 'opacity-100 scale-100'
            }`}>
                <div
                    aria-hidden="true"
                    className="text-7xl"
                    style={{
                        filter: `drop-shadow(0 0 40px ${msg.color})`,
                        // La flotación es de la entrada: en la fase
                        // final (esperando «Continuar») se para, sin
                        // capa willChange permanente ni trabajo en
                        // reposo.
                        animation: reducedMotion || phase === 'done'
                            ? 'none' : 'float 3s ease-in-out infinite',
                        willChange: reducedMotion || phase === 'done'
                            ? 'auto' : 'transform'
                    }}
                >
                    {msg.icon}
                </div>

                <div className="text-center space-y-2">
                    {/* Sin opacity-50: el nombre a 10 px caía a
                        2,0–3,6:1 sobre negro según la era; a color
                        pleno es 5,3:1 o más en las cuatro. */}
                    <p className="text-[10px] font-mono uppercase tracking-[0.4em]" style={{ color: msg.color }}>
                        {playerName}
                    </p>
                    <h1
                        tabIndex={-1} data-dialog-initial
                        className="text-3xl font-black uppercase tracking-widest"
                        style={{
                            color: msg.color,
                            textShadow: `0 0 40px ${msg.color}60, 0 0 80px ${msg.color}30`
                        }}
                    >
                        {msg.title}
                    </h1>
                    <div className="h-px w-24 mx-auto" style={{ background: `linear-gradient(90deg, transparent, ${msg.color}, transparent)` }} />
                    <p className="text-sm leading-relaxed opacity-70 max-w-[280px]" style={{ color: '#e5e5e5' }}>
                        {msg.subtitle}
                    </p>
                </div>

                {prestigeCount > 0 && (
                    <div className="flex gap-1" role="img" aria-label={`${prestigeCount} prestigio${prestigeCount === 1 ? '' : 's'}`}>
                        {Array.from({ length: Math.min(prestigeCount, 5) }).map((_, i) => (
                            <span key={i} className="text-lg" style={{ filter: `drop-shadow(0 0 6px ${msg.color})` }}>✦</span>
                        ))}
                    </div>
                )}

                {phase !== 'flash' && (
                    <button
                        ref={continueRef}
                        type="button"
                        onClick={(e) => { e.stopPropagation(); onComplete(); }}
                        className="ev-btn ev-btn-ghost mt-8 min-h-[52px] px-7 border text-base"
                        style={{ color: '#fff', borderColor: `${msg.color}80` }}
                    >
                        Continuar
                    </button>
                )}
            </div>
        </div>
    );
};
