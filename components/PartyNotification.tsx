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
        if (!prompt || !soundEnabled) {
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
        return () => window.speechSynthesis?.cancel();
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
                className="fixed inset-0 z-[90] flex items-center justify-center p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] overflow-y-auto animate-in fade-in duration-300"
                style={{ background: theme.bg }}
            >
                <div className="w-full max-w-2xl text-center space-y-8">
                    <div className="flex items-center justify-center gap-2">
                        <Icon size={22} style={{ color: readableAccent(theme) }} aria-hidden="true" />
                        <span
                            className="text-xs font-black uppercase tracking-[0.3em]"
                            style={{ color: readableAccent(theme) }}
                        >
                            Fiesta · Altavoz
                        </span>
                    </div>
                    <p
                        role="status"
                        aria-live="polite"
                        className="font-black leading-tight break-words"
                        style={{ color: theme.text, fontSize: 'clamp(1.75rem, 7vw, 3.5rem)' }}
                    >
                        {prompt}
                    </p>
                    {onDismiss && (
                        <button
                            type="button"
                            onClick={onDismiss}
                            className="min-h-[52px] px-8 rounded-2xl text-sm font-black uppercase tracking-widest active:scale-95 transition-transform"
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
            className="w-full max-w-sm relative my-4 z-50 pointer-events-auto animate-in fade-in slide-in-from-top-2 duration-300"
        >
            <div
                className="p-4 border-l-4 relative overflow-hidden rounded-r-2xl shadow-lg"
                style={{
                    borderLeftColor: theme.accent,
                    backgroundColor: theme.cardBg,
                    borderTop: `1px solid ${theme.border}`,
                    borderRight: `1px solid ${theme.border}`,
                    borderBottom: `1px solid ${theme.border}`,
                }}
            >
                <div className="flex items-center gap-2 mb-1.5 pr-24">
                    <Icon size={16} style={{ color: readableAccent(theme) }} aria-hidden="true" />
                    <span
                        className="text-[10px] font-black uppercase tracking-[0.2em]"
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
                            className="h-full party-countdown"
                            style={{ backgroundColor: theme.accent }}
                        />
                    </div>
                </div>
                <p role="status" aria-live="polite" className="text-sm font-bold leading-snug pr-24" style={{ color: theme.text }}>
                    {prompt}
                </p>
                {onExpand && (
                    <button
                        type="button"
                        onClick={onExpand}
                        aria-label="Ampliar mensaje de Fiesta a modo altavoz"
                        className="absolute top-2 right-14 w-11 h-11 rounded-full flex items-center justify-center active:scale-95 transition-transform"
                        style={{ color: theme.sub, backgroundColor: theme.border }}
                    >
                        <Expand size={15} aria-hidden="true" />
                    </button>
                )}
                {onDismiss && (
                    <button
                        type="button"
                        onClick={onDismiss}
                        aria-label="Descartar mensaje de Fiesta"
                        className="absolute top-2 right-2 w-11 h-11 rounded-full flex items-center justify-center active:scale-95 transition-transform"
                        style={{ color: theme.sub, backgroundColor: theme.border }}
                    >
                        <X size={16} aria-hidden="true" />
                    </button>
                )}
            </div>
            <style>{`
                .party-countdown {
                    animation: party-shrink 8s linear forwards;
                }
                @keyframes party-shrink {
                    from { width: 100%; }
                    to { width: 0%; }
                }
                @media (prefers-reduced-motion: reduce) {
                    .party-countdown { animation: none; width: 100%; }
                }
                [data-motion="reduced"] .party-countdown,
                [data-perf="low"] .party-countdown {
                    animation: none;
                    width: 100%;
                }
            `}</style>
        </div>
    );
};
