import React, { useState, useEffect, useRef } from 'react';
import { alertTextColor, readableAccent } from '../utils/color';
import { GamePlayer, MemoryModeConfig, ThemeConfig } from '../types';
import { Brain, Clock, Eye, Network, Crown, Beer, Zap } from 'lucide-react';
import { PARTY_ROLE_INFO, partyRolePower } from '../utils/partyLogic';
import { vibrate } from '../utils/haptics';
import { useInitialFocus } from '../hooks/useDialog';
import { useAutoHideOnBackground } from '../hooks/useAutoHide';
import { effectiveMemorySeconds } from '../utils/memoryTime';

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
    /** Decisión especial dentro de la misma carcasa Memoria: tras el
        gesto de mantener se muestra esto en vez de las palabras, sin
        cuenta atrás ni badges (la decisión va antes de ver la
        palabra, como siempre); al confirmar empieza la memorización. */
    decisionContent?: React.ReactNode;
    /** Decisión abierta tras el gesto: marco estirado y cabecera
        compacta, igual que en hold (Jose, 2026-12-19). */
    decisionStretched?: boolean;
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
    discreetMode = true,
    decisionContent,
    decisionStretched = false
}) => {
    // Segundos reales con el tiempo extra opt-in aplicado: la
    // cuenta, los textos y la barra usan este mismo número.
    const displaySeconds = effectiveMemorySeconds(memoryConfig);
    const [step, setStep] = useState<'hold' | 'reveal' | 'done'>('hold');
    const [confirmAbandon, setConfirmAbandon] = useState(false);
    const [timeLeft, setTimeLeft] = useState(displaySeconds);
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
            label: `Vanguardia: empiezas a hablar · ${player.word}` +
                (player.vanguardiaExcludedCategory
                    ? ` · La palabra no es de ${player.vanguardiaExcludedCategory}`
                    : ''),
            icon: <Zap size={12} />,
        });
    } else if (player.isImp && player.oracleChosen) {
        badges.push({
            label: `Pista del Oráculo: ${player.word.replace(/^PISTA:\s*/, '')}`,
            icon: <Eye size={12} />,
        });
    }
    if (player.isImp && (player.isSiphoner || player.prismaChoice === 'overload')) {
        badges.push({
            label: /sin pista/i.test(player.word)
                ? 'Sin pistas esta ronda'
                : `Tus pistas: ${player.word.replace(/^PISTAS?:\s*/, '')}`,
            icon: <Zap size={12} />,
        });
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
    // En segundo plano se pausa y las palabras se ocultan: antes
    // el reloj seguía corriendo (una llamada quemaba la
    // memorización) y las palabras quedaban en la miniatura de
    // recientes. El tiempo visible total no cambia.
    const memorizedRef = useRef(false);
    // Callbacks en refs: su identidad cambia en cada render del
    // padre y re-ejecutar el efecto en los 500 ms finales
    // cancelaba el «done» para siempre (palabras sin salida).
    const onMemorizedRef = useRef(onMemorized);
    onMemorizedRef.current = onMemorized;
    const onRevealStartRef = useRef(onRevealStart);
    onRevealStartRef.current = onRevealStart;
    const hasDecision = !!decisionContent;
    const [paused, setPaused] = useState(false);
    const remainingMsRef = useRef(displaySeconds * 1000);
    const deadlineRef = useRef(0);
    useEffect(() => {
        if (step !== 'reveal' || paused || hasDecision) return;
        const deadline = Date.now() + remainingMsRef.current;
        deadlineRef.current = deadline;
        let doneTimeout: number | undefined;
        let lastShown = -1;
        const tick = () => {
            const remainingMs = deadline - Date.now();
            remainingMsRef.current = Math.max(0, remainingMs);
            // Tick de 250 ms para el deadline, render solo al cambiar
            // el segundo mostrado.
            const next = Math.max(0, Math.ceil(remainingMs / 1000));
            if (next !== lastShown) {
                lastShown = next;
                setTimeLeft(next);
            }
            if (remainingMs <= 0 && !memorizedRef.current) {
                memorizedRef.current = true;
                doneTimeout = window.setTimeout(() => {
                    setStep('done');
                    onMemorizedRef.current(displaySeconds * 1000);
                }, 500);
            }
        };
        tick();
        const interval = window.setInterval(tick, 250);
        return () => {
            clearInterval(interval);
            if (doneTimeout) clearTimeout(doneTimeout);
        };
    }, [step, paused, displaySeconds, hasDecision]);

    const prevDecisionRef = useRef(!!decisionContent);
    useEffect(() => {
        const had = prevDecisionRef.current;
        prevDecisionRef.current = !!decisionContent;
        if (decisionContent && step === 'done') {
            // Renuncia: ya memorizó su carta inicial; la decisión se
            // abre en esta misma carcasa, sin segundo intro.
            setStep('reveal');
        } else if (!decisionContent && had && memorizedRef.current) {
            // Carta final de Renuncia: cuenta atrás nueva, como la
            // de cualquier jugador.
            memorizedRef.current = false;
            remainingMsRef.current = displaySeconds * 1000;
            setTimeLeft(displaySeconds);
            setPaused(false);
        }
    }, [decisionContent, step, displaySeconds]);

    useAutoHideOnBackground(step === 'reveal' || isHolding, () => {
        // Mantener a medias en segundo plano no debe disparar el
        // revelado sin nadie mirando.
        setIsHolding(false);
        if (step === 'reveal' && !paused && !memorizedRef.current) {
            remainingMsRef.current = Math.max(0, deadlineRef.current - Date.now());
            setPaused(true);
        }
    });

    // Al volver no se reanuda sola: las palabras reaparecerían
    // ante quien tenga el móvil en ese momento. Se reanuda tocando
    // «Seguir memorizando», como el re-revelado de las demás cartas.

    const holdPointerIdRef = useRef<number | null>(null);
    const handleHoldStart = (e: React.PointerEvent) => {
        if (holdPointerIdRef.current !== null) return;
        holdPointerIdRef.current = e.pointerId;
        setIsHolding(true);
        vibrate(50);
    };

    const handleHoldEnd = (e: React.PointerEvent) => {
        if (holdPointerIdRef.current !== null && e.pointerId !== holdPointerIdRef.current) return;
        holdPointerIdRef.current = null;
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
            onRevealStartRef.current?.();
            vibrate([50, 50]);
        }, 800);
        return () => {
            clearTimeout(timeout);
            clearInterval(interval);
        };
    }, [isHolding, step]);

    // Estado vacío: sin palabras no hay nada que memorizar; error
    // neutro con salida en vez de una cuenta atrás sobre el vacío.
    if (wordsToShow.length === 0 && !decisionContent) {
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
                        onClick={() => {
                            if (confirmAbandon) onAbandonRound();
                            else {
                                setConfirmAbandon(true);
                                window.setTimeout(() => setConfirmAbandon(false), 30000);
                            }
                        }}
                        className="ev-btn ev-btn-ghost mt-4 min-h-[44px] px-4 border text-xs"
                        style={{ borderColor: theme.border, color: theme.text, backgroundColor: theme.cardBg }}
                    >
                        {confirmAbandon ? 'Pulsa otra vez para abandonar la ronda' : 'Abandonar ronda'}
                    </button>
                )}
            </div>
        );
    }

    return (
        <div className="flex flex-col items-center justify-center w-full h-full min-h-0 relative px-2 py-2">
            
            {step === 'hold' && (
                <div className="w-full max-w-sm flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y no-scrollbar flex flex-col items-center justify-center animate-in fade-in duration-500">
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
                        Verás {wordsToShow.length} palabras durante {displaySeconds} segundos.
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
                        onKeyUp={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); holdPointerIdRef.current = null; setIsHolding(false); } }}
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
                <div ref={wordsRef} tabIndex={-1} role="group" aria-label={`Palabras de ${player.name} durante ${displaySeconds} segundos`} className="w-full max-w-sm h-full min-h-0 flex flex-col py-4 animate-in zoom-in-95 duration-300">
                    <div className="sr-only" role="status" aria-live="polite">
                        {paused
                            ? 'Pausado: las palabras están ocultas.'
                            : `Palabras visibles durante ${displaySeconds} segundos.`}
                    </div>
                    {/* Header */}
                    <div className="order-1 shrink-0 flex flex-col items-center gap-2">
                        <div className="flex items-center gap-2 px-4 py-2 rounded-full border" style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}>
                            <Clock size={16} className={timeLeft <= 3 && !paused ? 'text-red-500 animate-pulse' : ''} style={timeLeft <= 3 && !paused ? undefined : { color: theme.text }} />
                            <span role="timer" aria-label={`Quedan ${timeLeft} segundo${timeLeft === 1 ? '' : 's'}`} className={`text-2xl font-black tabular-nums ${timeLeft <= 3 && !paused ? 'text-red-500' : ''}`} style={timeLeft <= 3 && !paused ? undefined : { color: theme.text }}>
                                <span aria-hidden="true">{timeLeft}s</span>
                            </span>
                        </div>
                        <p aria-hidden={decisionStretched} className="text-[10px] font-black uppercase tracking-widest text-center" style={{ color: theme.sub, maxHeight: decisionStretched ? 0 : 24, opacity: decisionStretched ? 0 : 1, overflow: 'hidden', transition: 'max-height var(--ev-dur-slow) var(--ev-ease-out), opacity var(--ev-dur-fast) ease-out' }}>
                            Carta de {player.name} · memoriza las palabras
                        </p>
                    </div>

                    {/* Decisión especial: mismo marco Memoria, sin
                        palabras ni badges hasta confirmar. */}
                    {decisionContent ? (
                        <div className={`order-3 w-full flex-1 min-h-0 ${decisionStretched ? 'my-2' : 'my-4'} rounded-xl border-2 overflow-hidden`}
                            style={{ borderColor: theme.border, backgroundColor: theme.cardBg, maxHeight: decisionStretched ? 588 : 448, transition: 'max-height var(--ev-dur-slow) var(--ev-ease-out), margin var(--ev-dur-slow) var(--ev-ease-out)' }}>
                            {decisionContent}
                        </div>
                    ) : paused ? (
                        <div className="order-3 flex-1 min-h-0 w-full flex flex-col items-center justify-center gap-3 my-4 p-6 rounded-xl border-2 text-center"
                            style={{ borderColor: theme.border, backgroundColor: theme.cardBg }}>
                            <Eye size={32} style={{ color: theme.text }} aria-hidden="true" />
                            <p className="text-sm font-bold" style={{ color: theme.text }}>
                                Pausado
                            </p>
                            <p className="text-xs leading-relaxed max-w-xs" style={{ color: theme.sub }}>
                                Las palabras están ocultas y el tiempo no corre.
                            </p>
                            <button
                                type="button"
                                onClick={() => setPaused(false)}
                                className="ev-btn ev-btn-ghost min-h-[44px] px-4 border text-xs"
                                style={{ borderColor: theme.border, color: theme.text, backgroundColor: theme.cardBg }}
                            >
                                Seguir memorizando
                            </button>
                        </div>
                    ) : (<>
                    {/* Word Grid */}
                    <ul className="order-3 flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y no-scrollbar w-full flex flex-col justify-center gap-3 my-4" aria-label="Palabras a memorizar">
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
                    <div className={`order-4 shrink-0 min-h-[44px] flex items-center justify-center border p-3 rounded-lg text-center ${discreetMode ? '' : player.isImp ? 'bg-red-500/10 border-red-500/20' : ''}`}
                        style={discreetMode || !player.isImp ? { backgroundColor: theme.cardBg, borderColor: theme.border } : undefined}>
                        <p className="text-[10px] font-bold uppercase leading-tight"
                            style={{ color: discreetMode ? theme.text : player.isImp ? alertTextColor(theme.text, 'error') : theme.text }}>
                            {player.isImp ? 'Ninguna es la correcta' : 'Memoriza la palabra clave'}
                        </p>
                    </div>
                    </>)}
                    {/* Badges tras la lista en el DOM (order-2 los
                        mantiene visualmente arriba): con TalkBack las
                        palabras perecederas se leen antes que Nexus/
                        Fiesta/filtraciones, con la cuenta corriendo. */}
                    <div className={`order-2 shrink-0 flex flex-wrap justify-center content-start gap-2 mt-1 w-full overflow-hidden ${decisionStretched ? 'min-h-0 h-0' : 'min-h-[44px]'}`} style={{ transition: 'height var(--ev-dur-slow) var(--ev-ease-out), min-height var(--ev-dur-slow) var(--ev-ease-out)' }}>
                            {!paused && !decisionContent && badges.map(badge => (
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

                    
                    {/* Progress Bar */}
                    <div role="progressbar" aria-label="Tiempo restante para memorizar" aria-valuemin={0} aria-valuemax={displaySeconds} aria-valuenow={timeLeft} className="order-5 shrink-0 h-1 w-full rounded-full overflow-hidden mt-4" style={{ backgroundColor: theme.border }}>
                        <div 
                            className="h-full w-full origin-left transition-transform duration-1000 ease-linear"
                            style={{ 
                                transform: `scaleX(${timeLeft / displaySeconds})`,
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