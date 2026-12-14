
import React, { useState, useEffect } from 'react';
import { readableAccent } from '../utils/color';
import { Player, ThemeConfig } from '../types';
import { Shield, Cpu } from 'lucide-react';
import { prefersReducedMotion } from '../hooks/useDialog';

interface CardShuffleProps {
    players: Player[];
    theme: ThemeConfig;
    onComplete: () => void;
    duration?: number;
}

type ShufflePhase = 'birth' | 'vortex' | 'synthesis' | 'deal' | 'launch';

export const CardShuffle: React.FC<CardShuffleProps> = ({ 
    players, 
    theme, 
    onComplete,
    duration = 2400 
}) => {
    const [phase, setPhase] = useState<ShufflePhase>('birth');
    // Máximo 8 cartas animadas: con mesa de 20 el vórtice calentaba
    // sin aportar (es solo visual, el orden no cambia).
    const visiblePlayers = players.slice(0, 8);
    const [progress, setProgress] = useState(0);

    useEffect(() => {
        // Movimiento reducido: sin vórtice de 3,8 s; pausa breve y a
        // revelar. La animación es solo visual (el orden no cambia).
        // Sistema O ajuste in-app (data-motion), y modo ligero:
        // antes solo se miraba el sistema y el vórtice duraba 3,8 s
        // aunque el usuario hubiera pedido menos movimiento aquí.
        const reducedMotion = prefersReducedMotion() ||
            document.documentElement.getAttribute('data-perf') === 'low';
        const effectiveDuration = reducedMotion ? 300 : duration;
        const scale = effectiveDuration / 2400;
        const timings = {
            birth: 600 * scale,
            vortex: 1400 * scale,
            synthesis: 800 * scale,
            deal: 1000 * scale
        };

        // Progreso a 10 fps: suficiente para el HUD y el vórtice, sin
        // re-renderizar todas las cartas cada ~38 ms (calor).
        const stepMs = 100;
        const step = Math.max(1, Math.round(100 * stepMs / effectiveDuration));
        const timer = setInterval(() => {
            setProgress(p => Math.min(p + step, 100));
        }, stepMs);

        let launchT: ReturnType<typeof setTimeout> | undefined;
        const birthT = setTimeout(() => setPhase('vortex'), timings.birth);
        const vortexT = setTimeout(() => setPhase('synthesis'), timings.birth + timings.vortex);
        const synthT = setTimeout(() => setPhase('deal'), timings.birth + timings.vortex + timings.synthesis);
        const completeT = setTimeout(() => {
            setPhase('launch');
            launchT = setTimeout(onComplete, reducedMotion ? 0 : 400);
        }, effectiveDuration);

        return () => {
            clearInterval(timer);
            clearTimeout(birthT);
            clearTimeout(vortexT);
            clearTimeout(synthT);
            clearTimeout(completeT);
            if (launchT) clearTimeout(launchT);
        };
    }, [duration, onComplete]);

    const getCardStyle = (index: number, total: number): React.CSSProperties => {
        const angle = (index / total) * Math.PI * 2;
        const stagger = index * 40;
        
        switch (phase) {
            case 'birth':
                return {
                    transform: `translate3d(0, 0, -500px) rotateX(90deg) scale(0)`,
                    opacity: 0
                };

            case 'vortex': {
                const radius = 180;
                const tx = Math.cos(angle + (progress * 0.1)) * radius;
                const ty = Math.sin(angle + (progress * 0.1)) * radius;
                const tz = Math.sin(progress * 0.05 + index) * 100;
                return {
                    transform: `translate3d(${tx}px, ${ty}px, ${tz}px) rotateZ(${angle + progress}rad) rotateY(10deg)`,
                    opacity: 1,
                    transitionDelay: `${stagger}ms`,
                    zIndex: Math.floor(tz + 500)
                };
            }

            case 'synthesis':
                return {
                    transform: `translate3d(0, 0, 0) rotateY(${index * 15}deg) rotateZ(${index * 5}deg) scale(0.85)`,
                    opacity: 1,
                    filter: `drop-shadow(0 0 20px ${theme.accent}40)`,
                    transitionTimingFunction: 'cubic-bezier(0.34, 1.56, 0.64, 1)'
                };

            case 'deal':
                return {
                    transform: `translate3d(${index * 2}px, ${index * -2}px, ${index * 10}px) rotateX(0deg) scale(1)`,
                    opacity: index === 0 ? 1 : 0.4,
                    zIndex: total - index
                };
            
            case 'launch':
                return {
                    transform: `translate3d(0, 0, 1000px) scale(2)`,
                    opacity: 0
                };

            default:
                return {};
        }
    };

    return (
        <div role="status" aria-label="Barajando cartas" aria-busy="true" className="fixed inset-0 z-[300] flex items-center justify-center overflow-hidden bg-[#020202]/90" style={{ perspective: '1200px' }}>
            
            {/* Background Quantum Vortex */}
            <div className="absolute inset-0 flex items-center justify-center">
                <div 
                    className="w-[150vw] h-[150vw] rounded-full opacity-20 animate-spin-slow"
                    style={{ 
                        background: `conic-gradient(from 0deg, transparent, ${theme.accent}, transparent, ${theme.accent}, transparent)`
                    }} 
                />
            </div>

            {/* HUD Overlay */}
            <div className="absolute top-1/4 w-full flex flex-col items-center gap-4 z-50">
                <div className="flex items-center gap-3 bg-white/5 border border-white/10 px-4 py-2 rounded-full">
                    <Cpu size={14} className="text-white/60" />
                    <span className="ev-nums text-xs font-bold text-white/90">
                        Barajando · {progress} %
                    </span>
                </div>
                <div className="h-0.5 w-48 bg-white/10 rounded-full overflow-hidden">
                    <div 
                        className="h-full bg-white transition-all duration-300 ease-out"
                        style={{ width: `${progress}%`, boxShadow: `0 0 15px ${theme.accent}` }}
                    />
                </div>
            </div>

            {/* The Cards */}
            <div aria-hidden="true" className="relative w-full h-full flex items-center justify-center" style={{ transformStyle: 'preserve-3d' }}>
                {visiblePlayers.map((player, idx) => (
                    <div
                        key={player.id}
                        className="absolute transition-all duration-1000 cubic-bezier(0.19, 1, 0.22, 1) will-change-transform"
                        style={{
                            width: '260px',
                            height: '360px',
                            ...getCardStyle(idx, visiblePlayers.length)
                        }}
                    >
                        <div 
                            className="w-full h-full rounded-[2.5rem] border-2 relative overflow-hidden flex flex-col items-center justify-center p-8 shadow-2xl"
                            style={{
                                backgroundColor: theme.cardBg,
                                borderColor: `${theme.accent}40`,
                                boxShadow: `0 20px 60px -15px ${theme.accent}30`
                            }}
                        >
                            {/* Scanning Glint Effect */}
                            <div className="absolute inset-0 z-10 pointer-events-none opacity-30 animate-shimmer-sweep" 
                                 style={{ background: 'linear-gradient(110deg, transparent 40%, #ffffff 50%, transparent 60%)', backgroundSize: '200% 100%' }} 
                            />

                            {/* Hex Pattern Overlay */}
                            <div className="absolute inset-0 opacity-[0.03] pointer-events-none" 
                                 style={{ 
                                     backgroundImage: `url("data:image/svg+xml,%3Csvg width='24' height='24' viewBox='0 0 24 24' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M12 1l10.392 6v12L12 25l-10.392-6V7L12 1z' fill='none' stroke='%23fff' stroke-width='1'/%3E%3C/svg%3E")`,
                                     backgroundSize: '30px'
                                 }} 
                            />

                            {phase === 'vortex' || phase === 'birth' ? (
                                <div className="flex flex-col items-center gap-6">
                                    <div className="relative">
                                        <Shield size={60} style={{ color: readableAccent(theme) }} strokeWidth={1} className="relative z-20" />
                                    </div>
                                    <div className="w-16 h-0.5 rounded-full bg-white/20" />
                                </div>
                            ) : (
                                <div className="flex flex-col items-center gap-8 animate-in zoom-in duration-500">
                                    <div 
                                        className="w-20 h-20 rounded-full border-2 flex items-center justify-center relative group" 
                                        style={{ borderColor: theme.accent }}
                                    >
                                        <div className="absolute inset-0 rounded-full bg-white/5 opacity-20" />
                                        <span className="text-3xl font-black" style={{ color: theme.text }}>{player.name.charAt(0)}</span>
                                    </div>
                                    <div className="text-center">
                                        <h3 className="text-2xl font-extrabold mb-1 break-words" style={{ color: theme.text }}>
                                            {player.name}
                                        </h3>
                                        <p style={{ color: readableAccent(theme) }} className="text-xs font-semibold">Listo</p>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                ))}
            </div>

            <button
                type="button"
                onClick={onComplete}
                className="ev-btn absolute bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 min-h-[52px] px-6 border text-sm text-white"
                style={{ borderColor: 'rgba(255,255,255,0.35)', backgroundColor: 'rgba(0,0,0,0.55)' }}
            >
                Toca para saltar
            </button>

            <style>{`
                @keyframes shimmer-sweep {
                    0% { background-position: -200% 0; }
                    100% { background-position: 200% 0; }
                }
                .animate-shimmer-sweep {
                    animation: shimmer-sweep 3s infinite linear;
                }
                .animate-spin-slow {
                    animation: spin 20s linear infinite;
                }
                @keyframes spin {
                    from { transform: rotate(0deg); }
                    to { transform: rotate(360deg); }
                }
                .will-change-transform {
                    will-change: transform, opacity, filter;
                }
            `}</style>
        </div>
    );
};
