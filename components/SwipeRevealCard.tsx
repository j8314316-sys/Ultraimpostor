
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { readableOn, readableAccent, readableInkOnCard } from '../utils/color';
import { GamePlayer, ThemeConfig, GameState } from '../types';
import { ChevronUp } from 'lucide-react';
import { RoleContent } from './RoleContent';
import { buildOracleOptions, oracleConfirmDelayMs } from '../utils/oracleHints';
import { revealImpostorEffect } from '../utils/effects';
import { playSoundEffect } from '../utils/audio';
import { prefersReducedMotion } from '../hooks/useDialog';
import { useAutoHideOnBackground } from '../hooks/useAutoHide';
import { vibrate } from '../utils/haptics';
import { withAlpha } from '../utils/color';

interface SwipeRevealCardProps {
    player: GamePlayer;
    theme: ThemeConfig;
    color: string;
    onRevealComplete: (viewTime: number) => void;
    /** Se llama al completar el gesto (el secreto ya es visible). */
    onRevealStart?: () => void;
    /** Se llama al ocultar tras revelar (el secreto se desmonta). */
    onRevealHide?: () => void;
    isLastPlayer?: boolean;
    settings: GameState['settings'];
    isParty?: boolean;
    isRenunciaPending?: boolean;
    /** Propaga la pista elegida por el Oráculo a los impostores. */
    onOracleConfirm?: (hint: string) => void;
    /** Pistas reales candidatas del Oráculo (0 si la categoría no
        tiene); sin esto la carta inventaba candidatas. */
    oracleHints?: string[];
    /** Decisión especial dentro de la misma carcasa: al completar
        el deslizamiento se muestra esto en vez del rol (la decisión
        va antes de ver la palabra, como siempre); al confirmar, el
        contenido pasa a ser el rol sin cambiar el marco exterior. */
    decisionContent?: React.ReactNode;
    /** Decisión abierta tras deslizar: carta estirada y cabecera
        compacta, igual que en hold (Jose, 2026-12-19). */
    decisionStretched?: boolean;
    /** Renuncia fase 1: avanzar a la decisión sin tapar ni salir de
        la carcasa (antes caía a carta hold y se delataba). */
    onRenunciaContinue?: () => void;
}

const SWIPE_THRESHOLDS = {
    low: 400,
    medium: 300,
    high: 200
};

export const SwipeRevealCard: React.FC<SwipeRevealCardProps> = ({
    player,
    theme,
    color,
    onRevealComplete,
    onRevealStart,
    onRevealHide,
    isLastPlayer,
    settings,
    isParty,
    isRenunciaPending,
    onOracleConfirm,
    oracleHints,
    decisionContent,
    onRenunciaContinue,
    decisionStretched = false
}) => {
    const [isRevealed, setIsRevealed] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    const [isExiting, setIsExiting] = useState(false);
    const [isBouncing, setIsBouncing] = useState(false);
    // Arrastre en refs + transform directo: pointermove no re-renderiza.
    const dragYRef = useRef(0);
    const progressRef = useRef(0);
    const coverRef = useRef<HTMLDivElement>(null);
    const innerRef = useRef<HTMLDivElement>(null);
    const barRef = useRef<HTMLDivElement>(null);
    const pctRef = useRef<HTMLSpanElement>(null);
    const hintRef = useRef<HTMLParagraphElement>(null);
    const lineRef = useRef<HTMLDivElement>(null);
    const maskRef = useRef<HTMLDivElement>(null);
    const revealedRef = useRef<HTMLDivElement>(null);
    const hasRevealedRef = useRef(false);
    const decorative = !settings.performanceMode && !prefersReducedMotion();
    const particles = useMemo(
        () => Array.from({ length: 8 }, (_, i) => ({
            left: `${i * 12.5}%`,
            top: `${Math.random() * 100}%`,
            delay: `${i * 0.4}s`,
            duration: `${3 + Math.random() * 2}s`,
        })),
        // Semilla por montaje: nada de Math.random en render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [player.id]
    );

    const [oracleSelectionMade, setOracleSelectionMade] = useState(false);
    const [oracleOptions, setOracleOptions] = useState<string[]>([]);
    const [isTransmitting, setIsTransmitting] = useState(false);

    const startY = useRef(0);
    const activePointerId = useRef<number | null>(null);
    const currentY = useRef(0);
    const rafId = useRef<number | null>(null);
    const lastHapticAt = useRef({ threshold30: false, threshold70: false });
    const viewStartTime = useRef<number>(0);
    const totalViewTime = useRef<number>(0);
    const timersRef = useRef<number[]>([]);
    const later = (fn: () => void, ms: number) => {
        timersRef.current.push(window.setTimeout(fn, ms));
    };
    useEffect(() => () => {
        timersRef.current.forEach(id => window.clearTimeout(id));
        timersRef.current = [];
    }, [player.id]);

    const threshold = SWIPE_THRESHOLDS[settings.swipeSensitivity];

    useEffect(() => {
        setIsRevealed(false);
        setIsDragging(false);
        dragYRef.current = 0;
        progressRef.current = 0;
        setIsExiting(false);
        setOracleSelectionMade(!!player.oracleHintChosen);
        setIsTransmitting(false);
        totalViewTime.current = 0;

        // Reset siempre: sin opciones heredadas del jugador anterior.
        // Pistas reales del reparto; el fallback solo cubre rondas
        // restauradas sin datos de Oráculo.
        setOracleOptions(
            player.isOracle && !player.isImp
                ? (oracleHints ?? buildOracleOptions(player.category, player.realWord))
                : []
        );

        return () => {
            if (rafId.current !== null) {
                cancelAnimationFrame(rafId.current);
                rafId.current = null;
            }
        };
    }, [player.id]);

    // Foco tras revelar/ocultar: la tapa queda aria-hidden y el
    // botón «Mostrar carta» se desmonta; sin esto el foco quedaba
    // en un elemento oculto o en <body> y el lector no llegaba al
    // contenido. Al revelar se enfoca el grupo de la carta (etiqueta
    // neutra, sin rol ni palabra); al ocultar, de vuelta a la tapa.
    useEffect(() => {
        if (isRevealed) {
            hasRevealedRef.current = true;
            revealedRef.current?.focus({ preventScroll: true });
        } else if (hasRevealedRef.current) {
            coverRef.current?.focus({ preventScroll: true });
        }
    }, [isRevealed]);

    useEffect(() => {
        if (isRevealed && player.isImp && settings.impostorEffects && !settings.discreetRevealMode) {
            revealImpostorEffect();
        }
    }, [isRevealed, player.isImp, settings.impostorEffects, settings.discreetRevealMode]);

    // Sin bloqueo de scroll del body: la tapa ya lleva touch-none y
    // overscroll contain; fijar body forzaba reflow al empezar y
    // terminar cada gesto y el listener no pasivo frenaba el scroll.

    const applyDrag = () => {
        const dragY = dragYRef.current;
        const progress = progressRef.current;
        if (coverRef.current) {
            coverRef.current.style.transform =
                `translate3d(0, ${dragY}px, 0) rotate(${(dragY / 100) * 2}deg) scale3d(${1 - progress * 0.0002}, ${1 - progress * 0.0002}, 1)`;
        }
        if (innerRef.current) {
            innerRef.current.style.transform =
                `translate3d(0, ${Math.max(dragY * 0.08, -10)}px, 0) scale3d(${0.96 + progress * 0.0004}, ${0.96 + progress * 0.0004}, 1)`;
        }
        if (barRef.current) barRef.current.style.transform = `scaleX(${progress / 100})`;
        if (pctRef.current) {
            pctRef.current.textContent = `${Math.round(progress)} %`;
            pctRef.current.style.opacity = progress > 0 ? '1' : '0';
        }
        if (hintRef.current) {
            hintRef.current.textContent =
                progress > 70 ? '¡Casi ahí!' : progress > 30 ? 'Sigue deslizando' : 'Desliza hacia arriba';
            // La pista nunca baja de 0,85: debe leerse durante el gesto.
            hintRef.current.style.opacity = String(Math.max(0.85, 1 - progress / 40));
        }
        if (lineRef.current) {
            lineRef.current.style.transform = `translateY(${progress * 4.6}px)`;
            lineRef.current.style.opacity = progress > 0 ? '1' : '0';
        }
        if (maskRef.current) {
            maskRef.current.style.opacity = progress < 95 ? '1' : '0';
        }
        {
            if (progress >= 30 && !lastHapticAt.current.threshold30) {
                vibrate(5);
                lastHapticAt.current.threshold30 = true;
            }
            if (progress >= 70 && !lastHapticAt.current.threshold70) {
                vibrate(15);
                lastHapticAt.current.threshold70 = true;
            }
            if (progress < 30) lastHapticAt.current.threshold30 = false;
            if (progress < 70) lastHapticAt.current.threshold70 = false;
        }
    };

    const handlePointerDown = (e: React.PointerEvent) => {
        if (isRevealed || isExiting || activePointerId.current !== null) return;
        activePointerId.current = e.pointerId;

        startY.current = e.clientY;
        currentY.current = e.clientY;
        setIsDragging(true);
        setIsBouncing(false); // Reset bounce

        lastHapticAt.current = { threshold30: false, threshold70: false };

        try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { }
    };

    const handlePointerMove = (e: React.PointerEvent) => {
        if (!isDragging || isRevealed || e.pointerId !== activePointerId.current) return;
        currentY.current = e.clientY;
        if (rafId.current === null) {
            rafId.current = requestAnimationFrame(() => {
                rafId.current = null;
                const deltaY = currentY.current - startY.current;
                dragYRef.current = Math.min(0, deltaY);
                progressRef.current = Math.min(
                    100, (Math.abs(dragYRef.current) / threshold) * 100
                );
                applyDrag();
            });
        }
    };

    const handlePointerUp = (e: React.PointerEvent) => {
        if (!isDragging || e.pointerId !== activePointerId.current) return;
        activePointerId.current = null;

        if (rafId.current !== null) {
            cancelAnimationFrame(rafId.current);
            rafId.current = null;
        }

        // Progreso final desde el propio pointerup: un deslizamiento
        // rápido soltado antes del siguiente frame no debe rebotar.
        const finalDeltaY = Math.min(0, e.clientY - startY.current);
        progressRef.current = Math.min(100, (Math.abs(finalDeltaY) / threshold) * 100);
        setIsDragging(false);
        try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { }

        if (progressRef.current >= 100) {
            handleComplete();
        } else {
            setIsBouncing(true);
            dragYRef.current = 0;
            progressRef.current = 0;
            applyDrag();
            {
                vibrate([10, 5, 10]);
            }
            later(() => setIsBouncing(false), 320);
        }
    };

    const handleComplete = () => {
        if (isRevealed) return;
        setIsRevealed(true);
        onRevealStart?.();
        // Sonido neutro idéntico para todos los roles.
        playSoundEffect('reveal');
        {
            vibrate([50, 20, 100]);
        }
        // viewTime mide lectura con la carta visible (como en hold),
        // no el gesto de deslizar: el reloj arranca al revelarse.
        viewStartTime.current = Date.now();
    };

    const accumulateViewTime = () => {
        if (viewStartTime.current > 0) {
            totalViewTime.current += Date.now() - viewStartTime.current;
            viewStartTime.current = 0;
        }
    };

    // Ocultar tras revelar: la carta vuelve a taparse (p. ej. si
    // alguien se acerca) sin avanzar de jugador. Se puede re-revelar.
    const handleHide = () => {
        onRevealHide?.();
        accumulateViewTime();
        setIsRevealed(false);
        setIsDragging(false);
        dragYRef.current = 0;
        progressRef.current = 0;
        viewStartTime.current = 0;
        applyDrag();
    };

    // Segundo plano con la carta revelada (o a medio deslizar): se
    // tapa sola, sin avanzar de jugador. Durante la transmisión del
    // Oráculo o la salida ya no se toca: la elección está hecha y
    // el flujo se completa al volver.
    useAutoHideOnBackground(
        isRevealed || isDragging,
        () => {
            // En transmision/salida el flujo ya esta lanzado: se
            // tapa la carta para la miniatura de recientes sin
            // cancelar el avance programado.
            if (isExiting || isTransmitting) { setIsRevealed(false); return; }
            handleHide();
        }
    );

    const handleOracleOptionSelect = (hint: string) => {
        if (oracleSelectionMade || isTransmitting) return;
        accumulateViewTime();
        // Fase 2: la pista elegida se propaga de verdad a los impostores
        // (antes el swipe la descartaba y nunca llegaba).
        onOracleConfirm?.(hint);
        const discreetMode = settings.discreetRevealMode ?? true;
        if (!discreetMode) vibrate([50, 100, 50]);
        const finish = () => {
            setIsTransmitting(false);
            setOracleSelectionMade(true);
            setIsExiting(true);
            later(() => onRevealComplete(totalViewTime.current), 280);
        };
        // En discreto no hay espera de transmisión: era una firma
        // temporal que solo marcaba a este jugador (lote A). La
        // salida de 280 ms es la misma que la de cualquier carta.
        const delayMs = oracleConfirmDelayMs(discreetMode);
        if (delayMs === 0) {
            finish();
            return;
        }
        setIsTransmitting(true);
        later(finish, delayMs);
    };

    const handleProceed = () => {
        if (isExiting) return;
        // Renuncia: la decisión aparece dentro de esta misma
        // carcasa revelada; ni se tapa ni se sale, así que de reojo
        // es el mismo gesto que el de cualquier jugador.
        if (isRenunciaPending && onRenunciaContinue) {
            accumulateViewTime();
            onRenunciaContinue();
            return;
        }
        accumulateViewTime();
        // Tapar ANTES de avanzar: el secreto se desmonta en el mismo
        // toque que pulsa Siguiente, no 480 ms despues (salida de
        // swipe + salida de App) con la carta aun visible mientras
        // el movil ya cambia de manos.
        setIsRevealed(false);
        onRevealHide?.();
        setIsExiting(true);
        later(() => onRevealComplete(totalViewTime.current), 280);
    };

    return (
        <div
            className="w-full h-full flex flex-col items-center justify-center relative swipe-card-container"
            style={{
                // touch-action: none solo en la tapa (clase touch-none):
                // el resto de la pantalla puede hacer scroll.
                WebkitOverflowScrolling: 'auto',
                overscrollBehavior: 'contain',
                WebkitTouchCallout: 'none',
                WebkitUserSelect: 'none',
                userSelect: 'none'
            }}
        >
            <div
                className={`${decisionStretched ? 'mb-2 gap-1' : 'mb-4 gap-2'} shrink-0 flex flex-col items-center animate-in fade-in slide-in-from-top duration-700 max-w-full`}
                style={{
                    opacity: isExiting ? 0 : 1,
                    transform: isExiting ? 'translate3d(0, -20px, 0)' : 'translate3d(0, 0, 0)',
                    transition: 'transform 260ms cubic-bezier(0.16, 1, 0.3, 1), opacity 260ms cubic-bezier(0.16, 1, 0.3, 1), margin-bottom var(--ev-dur-slow) var(--ev-ease-out), gap var(--ev-dur-slow) var(--ev-ease-out)'
                }}
            >
                <div
                    className={`${decisionStretched ? 'w-8 h-8' : 'w-12 h-12'} rounded-full border-4 flex items-center justify-center relative overflow-hidden shrink-0`}
                    style={{
                        borderColor: color,
                        backgroundColor: `${color}15`,
                        boxShadow: `0 0 30px ${color}30`,
                        transition: 'width var(--ev-dur-slow) var(--ev-ease-out), height var(--ev-dur-slow) var(--ev-ease-out)'
                    }}
                >
                    <div
                        className="absolute inset-0 rounded-full opacity-20"
                        style={{ backgroundColor: color, color: readableOn(color) }}
                    />
                    <span className="text-xl font-black relative z-10" style={{ color: readableInkOnCard(theme, color) }}>
                        {player.name.charAt(0).toUpperCase()}
                    </span>
                </div>
                <div className="text-center max-w-full">
                    <h2 className="font-extrabold break-words max-w-full leading-tight" style={{ color: theme.text, fontSize: decisionStretched ? 'clamp(1.1rem, 6vw, 1.25rem)' : 'clamp(1.25rem, 7vw, 1.5rem)', marginBottom: decisionStretched ? 0 : 4, transition: 'font-size var(--ev-dur-slow) var(--ev-ease-out), margin-bottom var(--ev-dur-slow) var(--ev-ease-out)' }}>
                        {player.name}
                    </h2>
                    <p aria-hidden={decisionStretched} className="ev-eyebrow" style={{ color: theme.sub, maxHeight: decisionStretched ? 0 : 24, opacity: decisionStretched ? 0 : 1, overflow: 'hidden', transition: 'max-height var(--ev-dur-slow) var(--ev-ease-out), opacity var(--ev-dur-fast) ease-out' }}>
                        {isRevealed ? 'Carta revelada' : 'Tu turno'}
                    </p>
                </div>
            </div>

            <div
                className="relative flex-1 min-h-0 w-full max-w-[364px] mx-auto"
                style={{
                    isolation: 'isolate',
                    transform: 'translateZ(0)',
                    // Alto por construcción, igual que hold (Jose,
                    // 2026-12-20): ancho completo 364 a 412, tope
                    // 485 (588 estirada en decisión) y único elemento
                    // flexible; en pantallas bajas cede alto la carta
                    // y Siguiente jugador (dentro, bottom-8) nunca
                    // queda fuera ni hay scroll de página.
                    maxHeight: decisionStretched ? 588 : 485,
                    transition: 'max-height var(--ev-dur-slow) var(--ev-ease-out)',
                }}
            >
                {/* Aura con máscara: se extiende 18px por lado y muere
                    a alfa 0 ahí, 6px antes del borde de pantalla
                    (margen de 24px), sin encoger la carta ni blur
                    nuevo. El recorte va al borde de pantalla, no al
                    de la carta (OnePlus 9, 2026-12-15). */}
                <div
                    aria-hidden="true"
                    className="absolute pointer-events-none"
                    style={{
                        top: '-18px',
                        left: '-18px',
                        width: 'calc(100% + 36px)',
                        height: 'calc(100% + 36px)',
                        background: `radial-gradient(ellipse 50% 50% at 50% 50%, ${color}45 0%, ${color}28 55%, ${color}10 82%, transparent 96%)`,
                        WebkitMaskImage: 'linear-gradient(90deg, transparent 0, black 18px, black calc(100% - 18px), transparent 100%)',
                        maskImage: 'linear-gradient(90deg, transparent 0, black 18px, black calc(100% - 18px), transparent 100%)',
                        opacity: 0.6,
                        zIndex: 0,
                    }}
                />
                {/* Marco sin recorte: la sombra de la carta interior se
                    desvanece en el margen de 24px hasta pantalla; el
                    contenido sigue recortado por la propia carta. */}
                <div
                    className="absolute"
                    style={{
                        inset: 0,
                        borderRadius: theme.radius,
                        zIndex: 1,
                        transform: 'translateZ(0)'
                    }}
                >
                    <div
                        ref={innerRef}
                        className="absolute overflow-hidden border-[3px]"
                        style={{
                            borderRadius: theme.radius,
                            inset: 0,
                            backgroundColor: theme.cardBg,
                            borderColor: isRevealed ? color : withAlpha(theme.border, '80'),
                            // Sombra fija con spread negativo y alcance
                            // <=16px: muere dentro del margen de 24px
                            // hasta pantalla sin encoger la carta.
                            boxShadow: isRevealed ? `0 0 28px -12px ${color}40` : `0 0 20px -8px ${color}26`,
                            transform: 'translate3d(0, 0, 0) scale3d(0.96, 0.96, 1)',
                            transition: isDragging ? 'none' : 'transform 280ms cubic-bezier(0.16, 1, 0.3, 1)',
                            zIndex: 5,
                            backdropFilter: theme.blur ? `blur(${theme.blur})` : undefined,
                            contain: 'layout style paint',
                            willChange: isDragging ? 'transform' : 'auto'
                        }}
                    >
                        <div ref={revealedRef} tabIndex={-1} role="group" aria-label="Tu carta" className="h-full w-full pt-8 pb-28 px-6">
                            {isRevealed && decisionContent ? (
                                <div className="absolute inset-0">{decisionContent}</div>
                            ) : isRevealed ? (
                                <RoleContent
                                    player={player}
                                    theme={theme}
                                    color={color}
                                    isParty={isParty}
                                    partyAlcoholFree={settings.partyAlcoholFree}
                                    isOracleSelectionMade={oracleSelectionMade}
                                    oracleOptions={oracleOptions}
                                    isTransmitting={isTransmitting}
                                    onOracleOptionSelect={handleOracleOptionSelect}
                                    discreetMode={settings.discreetRevealMode ?? true}
                                />
                            ) : (
                                // Placeholder neutro idéntico para todos los roles:
                                // el contenido secreto no se monta en el DOM
                                // hasta completar el gesto de swipe.
                                <div className="h-full w-full flex flex-col items-center justify-center gap-4" aria-hidden="true">
                                    <div
                                        className="w-16 h-16 rounded-full border-2 border-dashed opacity-40"
                                        style={{ borderColor: color }}
                                    />
                                    <div className="w-2/3 h-3 rounded-full" style={{ backgroundColor: theme.border }} />
                                    <div className="w-1/2 h-3 rounded-full" style={{ backgroundColor: theme.border }} />
                                </div>
                            )}
                        </div>

                        {!isRevealed && (
                            <div
                                ref={maskRef}
                                aria-hidden="true"
                                className="absolute pointer-events-none"
                                style={{
                                    inset: '3px',
                                    borderRadius: theme.radius === '0rem' ? '0px' : `calc(${theme.radius} - 3px)`,
                                    backgroundColor: theme.cardBg,
                                    opacity: 1,
                                    zIndex: 50,
                                }}
                            >
                                <div
                                    className="absolute inset-0 opacity-5"
                                    style={{
                                        borderRadius: 'inherit',
                                        backgroundImage: `repeating-linear-gradient(
                                            45deg,
                                            ${theme.accent}20,
                                            ${theme.accent}20 10px,
                                            transparent 10px,
                                            transparent 20px
                                        )`
                                    }}
                                />
                            </div>
                        )}

                        {isRevealed && isRenunciaPending && !decisionContent && (
                            <div className="absolute top-4 right-4 z-50 animate-in fade-in zoom-in duration-300">
                                <div className={`px-3 py-1.5 rounded-full border ${(settings.discreetRevealMode ?? true) ? '' : 'border-purple-500/50 shadow-[0_0_15px_rgba(168,85,247,0.3)] bg-purple-500/20'}`}
                            style={(settings.discreetRevealMode ?? true) ? { backgroundColor: theme.cardBg, borderColor: theme.border } : undefined}>
                                    <p className={`text-[11px] font-black uppercase tracking-widest ${(settings.discreetRevealMode ?? true) ? '' : 'text-purple-300'}`} style={(settings.discreetRevealMode ?? true) ? { color: theme.text } : undefined}>
                                        DECISIÓN PENDIENTE
                                    </p>
                                </div>
                            </div>
                        )}

                        {isRevealed && !decisionContent && (
                            <div className="absolute bottom-8 left-0 w-full flex justify-center gap-3 animate-in fade-in slide-in-from-bottom duration-500 px-6">
                                <button
                                    type="button"
                                    onClick={handleHide}
                                    className="ev-btn ev-btn-ghost border text-sm"
                                    style={{ borderColor: theme.border, color: theme.sub, backgroundColor: theme.cardBg }}
                                >
                                    Ocultar
                                </button>
                                {(!player.isOracle || oracleSelectionMade) && (
                                    <button
                                        type="button"
                                        onClick={handleProceed}
                                        style={{ backgroundColor: color, color: readableOn(color) }}
                                        className="ev-btn ev-btn-primary text-sm"
                                    >
                                        {isLastPlayer ? 'A la mesa' : 'Siguiente jugador'}
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {(
                    <div
                        ref={coverRef}
                        role="button"
                        tabIndex={isRevealed || isExiting ? -1 : 0}
                        aria-hidden={isRevealed}
                        aria-label={`Carta de ${player.name} oculta. Desliza hacia arriba o pulsa Enter para revelar tu rol en secreto.`}
                        onKeyDown={e => {
                            if ((e.key === 'Enter' || e.key === ' ') && !isRevealed) {
                                e.preventDefault();
                                handleComplete();
                            }
                        }}
                        onClick={e => { if (e.detail === 0 && !isRevealed) handleComplete(); }}
                        onPointerDown={handlePointerDown}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        onPointerCancel={handlePointerUp}
                        className={`absolute inset-0 border-2 touch-none select-none overflow-hidden ${isRevealed || isExiting ? 'pointer-events-none' : ''} ${isRevealed ? 'opacity-0' : ''} ${isBouncing ? 'bounce-short' : ''}`}
                        style={{
                            borderRadius: theme.radius,
                            backgroundColor: theme.cardBg,
                            borderColor: theme.accent,
                            boxShadow: '0 16px 32px -16px rgba(0,0,0,0.4)',
                            transform: isRevealed
                                ? 'translate3d(0, -150%, 0) rotate(12deg) scale3d(0.9, 0.9, 1)'
                                : 'translate3d(0, 0, 0)',
                            transition: isDragging ? 'none' : 'transform 380ms cubic-bezier(0.16, 1, 0.3, 1), opacity 380ms cubic-bezier(0.16, 1, 0.3, 1)',
                            zIndex: 20,
                            cursor: isDragging ? 'grabbing' : 'grab',
                            background: `
                                linear-gradient(135deg, ${theme.accent}15 0%, ${theme.cardBg} 50%, ${theme.accent}10 100%),
                                repeating-linear-gradient(45deg, transparent, transparent 10px, ${theme.accent}03 10px, ${theme.accent}03 20px)
                            `,
                            willChange: isDragging ? 'transform' : 'auto'
                        }}
                    >
                        {!isDragging && decorative && (
                            <div aria-hidden="true" className="absolute inset-0 overflow-hidden pointer-events-none opacity-30">
                                {particles.map((particle, i) => (
                                    <div
                                        key={i}
                                        className="absolute w-1 h-1 rounded-full animate-float"
                                        style={{
                                            left: particle.left,
                                            top: particle.top,
                                            backgroundColor: theme.accent,
                                            animationDelay: particle.delay,
                                            animationDuration: particle.duration
                                        }}
                                    />
                                ))}
                            </div>
                        )}

                        {decorative && (
                            <div
                                ref={lineRef}
                                aria-hidden="true"
                                className="absolute left-0 right-0 h-[2px] pointer-events-none"
                                style={{
                                    top: '0%',
                                    opacity: 0,
                                    background: `linear-gradient(90deg, transparent, ${color}60 50%, transparent)`,
                                }}
                            />
                        )}

                        <div className="relative h-full w-full flex flex-col items-center justify-between py-10 px-6 z-10">
                            <div className="text-center space-y-3">
                                <div className="flex items-center justify-center gap-2">
                                    <div className="h-[1px] w-8 bg-gradient-to-r from-transparent to-white/30" />
                                    <p style={{ color: theme.sub }} className="ev-eyebrow">
                                        Tu carta
                                    </p>
                                    <div className="h-[1px] w-8 bg-gradient-to-l from-transparent to-white/30" />
                                </div>
                            </div>

                            <div className="relative flex items-center justify-center">
                                {decorative && (
                                    <div
                                        className={`absolute inset-0 rounded-full scale-150 ${!isDragging ? '' : ''}`}
                                        style={{
                                            backgroundColor: `${color}20`,
                                            opacity: isDragging ? 0.3 : 0.6
                                        }}
                                    />
                                )}

                                {!isDragging && decorative && (
                                    <div
                                        aria-hidden="true"
                                        className="absolute w-32 h-32 rounded-full border-2 border-dashed animate-spin-slow opacity-20"
                                        style={{ borderColor: theme.accent }}
                                    />
                                )}

                                <div aria-hidden="true" className="relative text-7xl">
                                    🎭
                                </div>
                            </div>

                            <div className="flex flex-col items-center gap-4">
                                <div className="flex flex-col items-center -space-y-4">
                                    {[0, 1, 2].map(i => (
                                        <ChevronUp
                                            key={i}
                                            size={32}
                                            style={{
                                                color: readableAccent(theme),
                                                filter: `drop-shadow(0 0 4px ${theme.accent})`,
                                                opacity: 1 - i * 0.25
                                            }}
                                        />
                                    ))}
                                </div>
                                <p
                                    ref={hintRef}
                                    aria-hidden="true"
                                    className="text-base font-extrabold text-center"
                                    style={{ color: theme.text, opacity: 0.85 }}
                                >
                                    Desliza hacia arriba
                                </p>
                            </div>

                            <div className="w-full space-y-2">
                                <div className="text-center h-8" aria-hidden="true">
                                    <span
                                        ref={pctRef}
                                        className="text-2xl font-black tabular-nums"
                                        style={{ color: theme.text, opacity: 0 }}
                                    >
                                        0%
                                    </span>
                                </div>
                                <div className="relative w-full h-2 rounded-full overflow-hidden" style={{ backgroundColor: theme.border }}>
                                    <div
                                        ref={barRef}
                                        className="absolute inset-0 origin-left rounded-full"
                                        style={{
                                            transform: 'scaleX(0)',
                                            background: `linear-gradient(90deg, ${theme.accent}, ${color})`,
                                        }}
                                    >
                                        {!isDragging && decorative && (
                                            <div
                                                className="absolute inset-0 animate-shimmer"
                                                style={{
                                                    background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.3), transparent)',
                                                    backgroundSize: '200% 100%'
                                                }}
                                            />
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <style>{`
                            @keyframes bounce-short {
                                0%, 100% { transform: translateY(0); }
                                50% { transform: translateY(-10px); }
                            }
                            .bounce-short {
                                animation: bounce-short 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94);
                            }
                            @keyframes float {
                                0%, 100% { transform: translate3d(0, 0, 0); }
                                50% { transform: translate3d(5px, -20px, 0); }
                            }
                            @keyframes shimmer {
                                0% { background-position: -200% 0; }
                                100% { background-position: 200% 0; }
                            }
                            @keyframes spin-slow {
                                from { transform: rotate(0deg); }
                                to { transform: rotate(360deg); }
                            }
                            .animate-float {
                                animation: float linear infinite;
                            }
                            .animate-shimmer {
                                animation: shimmer 2s linear infinite;
                            }
                            .animate-spin-slow {
                                animation: spin-slow 15s linear infinite;
                            }
                            .swipe-card-container {
                                -webkit-transform: translateZ(0);
                                -webkit-backface-visibility: hidden;
                                -webkit-perspective: 1000;
                                transform: translateZ(0);
                                backface-visibility: hidden;
                                perspective: 1000px;
                            }
                        `}</style>
                    </div>
                )}
            </div>

            <div className="sr-only" role="status" aria-live="polite">
                {isRevealed ? 'Carta revelada.' : ''}
            </div>
            {!isRevealed && !isExiting && (
                <button
                    type="button"
                    onClick={() => handleComplete()}
                    className="ev-btn ev-btn-ghost mt-4 border text-sm"
                    style={{ borderColor: theme.border, color: theme.sub }}
                >
                    Mostrar sin deslizar
                </button>
            )}
        </div>
    );
};
