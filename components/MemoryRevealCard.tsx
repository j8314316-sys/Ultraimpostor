import React, { useState, useEffect, useRef } from 'react';
import { readableAccent } from '../utils/color';
import { GamePlayer, MemoryModeConfig, ThemeConfig } from '../types';
import { Brain, Clock, Eye, Network, Crown, Beer, Zap } from 'lucide-react';
import { PARTY_ROLE_INFO, partyRolePower } from '../utils/partyLogic';
import { vibrate } from '../utils/haptics';
import { useInitialFocus } from '../hooks/useDialog';

interface Props {
    player: GamePlayer;
    memoryConfig: MemoryModeConfig;
    theme: ThemeConfig;
    onMemorized: (viewTime: number) => void;
    onRevealStart?: () => void;
    onAbandonRound?: () => void;
    /** Semilla de ronda para el señuelo (sin tocar la generación). */
    seed?: string;
    partyAlcoholFree?: boolean;
    discreetMode?: boolean;
}

export const MemoryRevealCard: React.FC<Props> = ({
    player,
    memoryConfig,
    theme,
    onMemorized,
    onRevealStart,
    onAbandonRound,
    seed,
    partyAlcoholFree = false,
    discreetMode = true
}) => {
    const [step, setStep] = useState<'hold' | 'reveal' | 'done'>('hold');
    const [timeLeft, setTimeLeft] = useState(memoryConfig.displayTime);
    const [isHolding, setIsHolding] = useState(false);
    const [holdProgress, setHoldProgress] = useState(0);
    // Al pasar a 'reveal' el botón de mantener se desmonta: el foco
    // va al grupo de palabras para que el lector llegue a tiempo.
    const wordsRef = useInitialFocus<HTMLDivElement>(step === 'reveal' ? 'reveal' : null);
    
    // Words to show: If impostor, use specific distractors; otherwise use player specific set (includes correct word)
    const wordsToShow = player.memoryWords || [];
    const correctIndex = player.memoryCorrectIndex ?? -1;

    // Badges esenciales: la carta de memoria no debe esconder datos
    // que la carta estándar sí muestra (Nexus, alcalde, fiesta,
    // vanguardia, testigo de Renuncia).
    const badges: { label: string; icon: React.ReactNode }[] = [];
    if (player.isImp && player.nexusPartners && player.nexusPartners.length > 0) {
        badges.push({ label: `Nexus: ${player.nexusPartners.join(', ')}`, icon: <Network size={12} /> });
    }
    if (player.isAlcalde) badges.push({ label: 'Alcalde', icon: <Crown size={12} /> });
    if (player.partyRole && player.partyRole !== 'civil') {
        badges.push({ label: `Fiesta: ${PARTY_ROLE_INFO[player.partyRole].name} — ${partyRolePower(player.partyRole, partyAlcoholFree)}`, icon: <Beer size={12} /> });
    }
    if (player.isVanguardia) {
        badges.push({
            label: player.oracleChosen
                ? `Vanguardia: empiezas a hablar · ${player.word}`
                : `Vanguardia: empiezas a hablar · ${player.word}`,
            icon: <Zap size={12} />,
        });
    } else if (player.isImp && player.oracleChosen) {
        badges.push({
            label: `Pista del Oráculo: ${player.word.replace(/^PISTA:\s*/, '')}`,
            icon: <Eye size={12} />,
        });
    }
    if (player.isImp && (player.isSiphoner || player.prismaChoice === 'overload')) {
        badges.push({ label: `Tus pistas: ${player.word.replace(/^PISTAS?:\s*/, '')}`, icon: <Zap size={12} /> });
    }
    if (player.isSiphoned) {
        badges.push({ label: player.word, icon: <Eye size={12} /> });
    } else if (player.isImp && /MODO FANTASMA/.test(player.word)) {
        badges.push({ label: 'Sin pistas esta ronda', icon: <Eye size={12} /> });
    }
    if (!player.isImp && (player.leakedSifonHints?.length ?? 0) > 0) {
        badges.push({ label: `Filtración: un impostor tiene ${player.leakedSifonHints!.join(' • ')}`, icon: <Eye size={12} /> });
    }
    if (!player.isImp && (player.leakedPrismaHints?.length ?? 0) > 0) {
        badges.push({ label: `Filtración: el impostor tiene ${player.leakedPrismaHints!.join(' • ')}`, icon: <Eye size={12} /> });
    }
    if (player.isWitness) badges.push({ label: 'Testigo de Renuncia', icon: <Eye size={12} /> });
    if (player.wasTransferred) badges.push({ label: 'Rol transferido: recibiste la plaza', icon: <Eye size={12} /> });

    // Cuenta atrás por deadline, no por ticks: con la pestaña
    // oculta el intervalo se estrangula y las palabras se verían
    // más tiempo del configurado. onMemorized, una sola vez.
    const memorizedRef = useRef(false);
    useEffect(() => {
        if (step !== 'reveal') return;
        const deadline = Date.now() + memoryConfig.displayTime * 1000;
        let doneTimeout: number | undefined;
        const tick = () => {
            const remaining = Math.ceil((deadline - Date.now()) / 1000);
            setTimeLeft(Math.max(0, remaining));
            if (remaining <= 0 && !memorizedRef.current) {
                memorizedRef.current = true;
                doneTimeout = window.setTimeout(() => {
                    setStep('done');
                    onMemorized(memoryConfig.displayTime * 1000);
                }, 500);
            }
        };
        tick();
        const interval = window.setInterval(tick, 250);
        return () => {
            clearInterval(interval);
            if (doneTimeout) clearTimeout(doneTimeout);
        };
    }, [step, memoryConfig.displayTime, onMemorized]);

    const handleHoldStart = () => {
        setIsHolding(true);
        vibrate(50);
    };

    const handleHoldEnd = () => {
        setIsHolding(false);
    };

    // Auto-trigger reveal after short hold (simulating "Tap to Reveal" but keeping hold UI consistency)
    useEffect(() => {
        if (!isHolding || step !== 'hold') {
            setHoldProgress(0);
            return;
        }
        const startedAt = Date.now();
        const interval = window.setInterval(() => {
            setHoldProgress(Math.min(100, ((Date.now() - startedAt) / 800) * 100));
        }, 50);
        const timeout = window.setTimeout(() => {
            setHoldProgress(0);
            setStep('reveal');
            onRevealStart?.();
            vibrate([50, 50]);
        }, 800);
        return () => {
            clearTimeout(timeout);
            clearInterval(interval);
        };
    }, [isHolding, step, onRevealStart]);

    // Estado vacío: sin palabras no hay nada que memorizar; error
    // neutro con salida en vez de una cuenta atrás sobre el vacío.
    if (wordsToShow.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center w-full h-full relative p-6 text-center">
                <p className="ev-section-title" style={{ color: theme.text }}>
                    No se pudo preparar esta carta
                </p>
                <p className="text-sm mt-2 max-w-xs leading-relaxed" style={{ color: theme.sub }}>
                    Algo falló al repartir. Abandona la ronda y vuelve a empezar desde la sala.
                </p>
                {onAbandonRound && (
                    <button
                        type="button"
                        onClick={onAbandonRound}
                        className="ev-btn ev-btn-ghost mt-4 min-h-[44px] px-4 border text-xs"
                        style={{ borderColor: theme.border, color: theme.text, backgroundColor: theme.cardBg }}
                    >
                        Abandonar ronda
                    </button>
                )}
            </div>
        );
    }

    return (
        <div className="flex flex-col items-center justify-center w-full relative px-2 py-2">
            
            {step === 'hold' && (
                <div className="w-full max-w-sm flex flex-col items-center justify-center animate-in fade-in duration-500">
                    <div className="mb-8 relative">
                        <Brain size={80} style={{ color: readableAccent(theme) }} className="relative z-10" />
                    </div>
                    
                    <p className="ev-eyebrow mb-2 break-words max-w-full text-center" style={{ color: theme.sub }}>
                        Carta de {player.name}
                    </p>
                    <h2 className="text-3xl font-extrabold text-center mb-4 break-words" style={{ color: theme.text }}>
                        Modo Memoria
                    </h2>
                    
                    <p className="text-sm text-center mb-10 leading-relaxed max-w-xs" style={{ color: theme.sub }}>
                        Verás {wordsToShow.length} palabras durante {memoryConfig.displayTime} segundos.
                        <br/>Memoriza la correcta.
                    </p>

                    <button
                        type="button"
                        aria-label="Mantén pulsado para ver las palabras, o pulsa Enter para verlas directamente"
                        aria-pressed={isHolding}
                        onClick={e => { if (e.detail === 0 && step === 'hold') { setStep('reveal'); onRevealStart?.(); } }}
                        onPointerDown={handleHoldStart}
                        onPointerUp={handleHoldEnd}
                        onPointerLeave={handleHoldEnd}
                        onPointerCancel={handleHoldEnd}
                        onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); setStep('reveal'); onRevealStart?.(); } }}
                        onKeyUp={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleHoldEnd(); } }}
                        className={`w-24 h-24 rounded-full border-4 flex items-center justify-center touch-none transition-transform duration-150 ${isHolding ? 'scale-90' : ''}`}
                        style={{ borderColor: isHolding ? theme.accent : theme.border, backgroundColor: theme.cardBg }}
                    >
                        <Eye size={32} className={`transition-all ${isHolding ? 'scale-110 opacity-100' : 'opacity-50'}`} style={{ color: theme.text }} />
                    </button>
                    <div
                        role="progressbar"
                        aria-label="Progreso para ver las palabras"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(holdProgress)}
                        className="w-40 h-1.5 rounded-full overflow-hidden mt-5"
                        style={{ backgroundColor: theme.border }}
                    >
                        <div className="h-full w-full origin-left rounded-full" style={{ transform: `scaleX(${holdProgress / 100})`, backgroundColor: theme.accent }} />
                    </div>
                    <p className="mt-3 text-xs font-bold" style={{ color: theme.text }}>
                        {isHolding ? 'Sigue manteniendo…' : 'Mantén pulsado para verlas'}
                    </p>
                </div>
            )}

            {step === 'reveal' && (
                <div ref={wordsRef} tabIndex={-1} role="group" aria-label={`Palabras de ${player.name} durante ${memoryConfig.displayTime} segundos`} className="w-full max-w-sm flex flex-col justify-between py-4 animate-in zoom-in-95 duration-300">
                    <div className="sr-only" role="status" aria-live="polite">
                        Palabras visibles durante {memoryConfig.displayTime} segundos.
                    </div>
                    {/* Header */}
                    <div className="flex flex-col items-center gap-2">
                        <div className="flex items-center gap-2 px-4 py-2 rounded-full border" style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}>
                            <Clock size={16} className={timeLeft <= 3 ? 'text-red-500 animate-pulse' : ''} style={timeLeft <= 3 ? undefined : { color: theme.text }} />
                            <span role="timer" aria-label={`Quedan ${timeLeft} segundos`} className={`text-2xl font-black tabular-nums ${timeLeft <= 3 ? 'text-red-500' : ''}`} style={timeLeft <= 3 ? undefined : { color: theme.text }}>
                                <span aria-hidden="true">{timeLeft}s</span>
                            </span>
                        </div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-center" style={{ color: theme.sub }}>
                            Carta de {player.name} · memoriza las palabras
                        </p>
                        <div className="flex flex-wrap justify-center content-start gap-2 mt-1 min-h-[44px] w-full">
                                {badges.map(badge => (
                                    <span
                                        key={badge.label}
                                        className="flex items-center gap-1.5 px-3 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider"
                                        style={{ borderColor: theme.border, color: theme.text, backgroundColor: theme.cardBg }}
                                    >
                                        {badge.icon}
                                        {badge.label}
                                    </span>
                                ))}
                        </div>
                    </div>

                    {/* Word Grid */}
                    <ul className="flex flex-col justify-center gap-3 my-4" aria-label="Palabras a memorizar">
                        {wordsToShow.map((word, index) => {
                            const isCorrect = index === correctIndex;
                            // Intensity determines visibility of highlight
                            // 0 = invisible, 1 = obvious
                            // En discreto el impostor lleva una fila señuelo
                            // con la misma silueta: de lejos no se distingue
                            // quién tiene la palabra marcada. El pie, legible
                            // solo de cerca, dice «Ninguna es la correcta».
                            // Señuelo derivado de ronda+jugador: cambia
                            // cada ronda sin tocar la generación de palabras.
                            const decoySeed = `${seed ?? ''}:${player.id}`;
                            const decoyIndex = wordsToShow.length
                                ? [...decoySeed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % wordsToShow.length
                                : -1;
                            const showHighlight = (!player.isImp && isCorrect)
                                || (discreetMode && player.isImp && index === decoyIndex);
                            
                            // Visual logic for highlighting based on intensity
                            let borderStyle = 'transparent';
                            let bgStyle = theme.cardBg;
                            
                            if (showHighlight && memoryConfig.highlightIntensity > 0) {
                                // Subtle to Strong gradient
                                const alpha = Math.floor(memoryConfig.highlightIntensity * 255).toString(16).padStart(2, '0');
                                borderStyle = `${theme.accent}${alpha}`; // Use accent color with opacity
                                if (memoryConfig.highlightIntensity > 0.6) {
                                    bgStyle = `${theme.accent}15`;
                                }
                            }

                            return (
                                <li
                                    key={index}
                                    className="p-4 rounded-xl border-2 transition-all flex items-center justify-between"
                                    style={{
                                        backgroundColor: bgStyle,
                                        borderColor: borderStyle === 'transparent' ? theme.border : borderStyle,
                                        transform: showHighlight && memoryConfig.highlightIntensity > 0.8 ? 'scale(1.02)' : 'scale(1)'
                                    }}
                                >
                                    <span className="text-xl font-bold break-words min-w-0" style={{ color: theme.text }}>
                                        {word}
                                    </span>
                                    {showHighlight && memoryConfig.highlightIntensity > 0.7 && (
                                        <div aria-hidden="true" className="w-2 h-2 rounded-full" style={{ backgroundColor: theme.accent }} />
                                    )}
                                    {!player.isImp && isCorrect && memoryConfig.highlightIntensity > 0 && (
                                        <span className="sr-only">(palabra correcta)</span>
                                    )}
                                </li>
                            );
                        })}
                    </ul>

                    {/* Pie con la misma altura para todos: en discreto,
                        mismo color; el texto solo se lee de cerca. */}
                    <div className={`min-h-[44px] flex items-center justify-center border p-3 rounded-lg text-center ${discreetMode ? '' : player.isImp ? 'bg-red-500/10 border-red-500/20' : ''}`}
                        style={discreetMode || !player.isImp ? { backgroundColor: theme.cardBg, borderColor: theme.border } : undefined}>
                        <p className="text-[10px] font-bold uppercase leading-tight"
                            style={{ color: discreetMode ? theme.text : player.isImp ? '#f87171' : theme.text }}>
                            {player.isImp ? 'Ninguna es la correcta' : 'Memoriza la palabra clave'}
                        </p>
                    </div>
                    
                    {/* Progress Bar */}
                    <div role="progressbar" aria-label="Tiempo restante para memorizar" aria-valuemin={0} aria-valuemax={memoryConfig.displayTime} aria-valuenow={timeLeft} className="h-1 w-full rounded-full overflow-hidden mt-4" style={{ backgroundColor: theme.border }}>
                        <div 
                            className="h-full w-full origin-left transition-transform duration-1000 ease-linear"
                            style={{ 
                                transform: `scaleX(${timeLeft / memoryConfig.displayTime})`,
                                backgroundColor: timeLeft <= 3 ? '#ef4444' : theme.accent 
                            }} 
                        />
                    </div>
                </div>
            )}

            {step === 'done' && (
                <div className="flex items-center justify-center animate-in fade-in duration-300">
                    <Brain size={48} className="" style={{ color: theme.text }} />
                </div>
            )}
        </div>
    );
};