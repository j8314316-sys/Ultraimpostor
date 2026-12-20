import React, { useEffect, useRef } from 'react';
import { Beer, Expand, Sparkles, X } from 'lucide-react';
import { ThemeConfig } from '../types';
import { useDialogA11y } from '../hooks/useDialog';
import { readableOn, readableAccent } from '../utils/color';

interface Props {
    prompt: string;
    theme: ThemeConfig;
    /** TTS solo con voz Fiesta activada Y sonido general activado. */
    soundEnabled?: boolean;
    onDismiss?: () => void;
    /** Modo altavoz: tarjeta grande legible desde el otro lado. */
    speaker?: boolean;
    /** Ampliar a altavoz (solo en momentos seguros, no en revelado). */
    onExpand?: () => void;
    alcoholFree?: boolean;
    /** Caducidad pausada por foco/hover (barra sincronizada). */
    paused?: boolean;
    onPause?: () => void;
    onResume?: () => void;
}

/**
 * Aviso Fiesta: hereda el tema, sin blur ni animaciones continuas
 * (calentaban el móvil), descartable y con aria-live. En modo
 * altavoz es un diálogo a pantalla completa con texto grande para
 * leer en voz alta; solo se usa en momentos seguros (setup,
 * resultados tras revelar), nunca tapando una carta secreta.
 * Las animaciones de entrada las apaga el CSS global en ligero /
 * movimiento reducido.
 */
export const PartyNotification: React.FC<Props> = ({
    prompt, theme, soundEnabled = false, onDismiss, speaker = false, onExpand, alcoholFree = false,
    paused = false, onPause, onResume,
}) => {
    const dialogRef = useDialogA11y(speaker && !!prompt, () => onDismiss?.());
    // Aviso no modal: si el foco estaba en sus botones al descartar
    // o al caducar a los 8 s, vuelve a donde estaba antes del aviso
    // en vez de perderse a <body>.
    const containerRef = useRef<HTMLDivElement>(null);
    const returnFocusRef = useRef<HTMLElement | null>(null);
    if (returnFocusRef.current === null && typeof document !== 'undefined') {
        returnFocusRef.current = document.activeElement as HTMLElement | null;
    }
    useEffect(() => {
        const container = containerRef.current;
        return () => {
        const active = document.activeElement;
        if (active && container?.contains(active)) {
            const target = returnFocusRef.current;
            if (target && target !== document.body && document.contains(target)) {
                target.focus({ preventScroll: true });
            }
        }
        };
    }, []);

    // Text-to-Speech: opt-in doble (voz Fiesta + sonido general).
    useEffect(() => {
        if (!prompt || !soundEnabled || !window.speechSynthesis) {
            window.speechSynthesis?.cancel();
            return;
        }
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(prompt);
        utterance.lang = 'es-ES';
        utterance.rate = 1.05;
        const voices = window.speechSynthesis.getVoices();
        const spanishVoice = voices.find(v => v.lang.includes('es-ES') || v.lang.includes('es'));
        if (spanishVoice) utterance.voice = spanishVoice;
        window.speechSynthesis.speak(utterance);
        // Si la app pasa a segundo plano a mitad de frase, la voz
        // se corta: no debe seguir hablando desde el bolsillo.
        const onVisibility = () => {
            if (document.hidden) window.speechSynthesis?.cancel();
        };
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            window.speechSynthesis?.cancel();
        };
    }, [prompt, soundEnabled]);

    if (!prompt) return null;

    const Icon = alcoholFree ? Sparkles : Beer;

    if (speaker) {
        return (
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-label="Mensaje de Fiesta en modo altavoz"
                className="fixed inset-0 z-[110] flex items-center justify-center p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] overflow-y-auto animate-in fade-in duration-300"
                style={{ background: theme.bg }}
            >
                {onDismiss && (
                    <button
                        type="button"
                        onClick={onDismiss}
                        aria-label="Cerrar mensaje de Fiesta"
                        className="absolute top-[calc(1rem+env(safe-area-inset-top))] right-4 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full border flex items-center justify-center active:scale-95 transition-transform"
                        style={{ color: theme.text, borderColor: theme.border, backgroundColor: theme.cardBg }}
                    >
                        <X size={20} aria-hidden="true" />
                    </button>
                )}
                <div className="w-full max-w-2xl text-center space-y-8">
                    <div className="flex items-center justify-center gap-2">
                        <Icon size={22} style={{ color: readableAccent(theme) }} aria-hidden="true" />
                        <span
                            className="ev-eyebrow"
                            style={{ color: readableAccent(theme) }}
                        >
                            Fiesta · Altavoz
                        </span>
                    </div>
                    <p
                        tabIndex={-1} data-dialog-initial
                        className="font-black leading-tight break-words"
                        style={{ color: theme.text, fontSize: 'clamp(1.75rem, 7vw, 3.5rem)' }}
                    >
                        {prompt}
                    </p>
                    <p className="text-sm font-semibold" style={{ color: theme.sub }}>
                        Propuesta opcional · la mesa decide
                    </p>
                    {onDismiss && (
                        <button
                            type="button"
                            onClick={onDismiss}
                            className="ev-btn ev-btn-primary min-h-[56px] px-8 text-base"
                            style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                        >
                            Entendido, a seguir
                        </button>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div
            ref={containerRef}
            onMouseEnter={onPause}
            onMouseLeave={onResume}
            onFocus={onPause}
            onBlur={e => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onResume?.();
            }}
            className="w-full max-w-sm relative my-4 z-50 pointer-events-auto animate-in fade-in slide-in-from-top-2 duration-300"
        >
            <div
                className="md-party-toast p-4 border-l-4 relative overflow-hidden rounded-r-2xl shadow-lg"
                style={{
                    borderLeftColor: theme.accent,
                    backgroundColor: theme.cardBg,
                    borderTop: `1px solid ${theme.border}`,
                    borderRight: `1px solid ${theme.border}`,
                    borderBottom: `1px solid ${theme.border}`,
                }}
            >
                <div className="flex items-center gap-2 mb-1.5">
                    <Icon size={16} style={{ color: readableAccent(theme) }} aria-hidden="true" />
                    <span
                        className="ev-eyebrow"
                        style={{ color: readableAccent(theme) }}
                    >
                        Fiesta
                    </span>
                    <div
                        className="h-1 flex-1 rounded-full overflow-hidden"
                        style={{ backgroundColor: theme.border }}
                        aria-hidden="true"
                    >
                        <div
                            key={prompt}
                            className="h-full party-countdown"
                            style={{
                                backgroundColor: theme.accent,
                                animationPlayState: paused ? 'paused' : 'running',
                            }}
                        />
                    </div>
                </div>
                <p role="status" aria-live="polite" className="text-sm font-bold leading-snug break-words" style={{ color: theme.text }}>
                    {prompt}
                </p>
                <p className="text-xs mt-1.5" style={{ color: theme.sub }}>
                    Propuesta opcional · la mesa decide
                </p>
                {(onExpand || onDismiss) && (
                    <div className="flex gap-2 mt-3">
                        {onExpand && (
                            <button
                                type="button"
                                onClick={onExpand}
                                className="ev-btn ev-btn-ghost flex-1 min-h-[48px] border text-sm"
                                style={{ color: theme.text, borderColor: theme.border, backgroundColor: theme.cardBg }}
                            >
                                <Expand size={15} aria-hidden="true" /> Ampliar
                            </button>
                        )}
                        {onDismiss && (
                            <button
                                type="button"
                                onClick={onDismiss}
                                className="ev-btn ev-btn-ghost flex-1 min-h-[48px] border text-sm"
                                style={{ color: theme.text, borderColor: theme.border, backgroundColor: theme.cardBg }}
                            >
                                <X size={15} aria-hidden="true" /> Descartar
                            </button>
                        )}
                    </div>
                )}
            </div>
            <style>{`
                .party-countdown {
                    width: 100%;
                    transform-origin: left;
                    animation: party-shrink 8s linear forwards;
                }
                @keyframes party-shrink {
                    from { transform: scaleX(1); }
                    to { transform: scaleX(0); }
                }
                @media (prefers-reduced-motion: reduce) {
                    .party-countdown { animation: none; transform: scaleX(1); }
                }
                [data-motion="reduced"] .party-countdown,
                [data-perf="low"] .party-countdown {
                    animation: none;
                    display: none;
                }
            `}</style>
        </div>
    );
};
