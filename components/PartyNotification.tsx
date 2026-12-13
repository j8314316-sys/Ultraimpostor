import React, { useEffect } from 'react';
import { Beer, X } from 'lucide-react';
import { ThemeConfig } from '../types';

interface Props {
    prompt: string;
    theme: ThemeConfig;
    /** TTS solo si el sonido está activado (opt-in en ajustes). */
    soundEnabled?: boolean;
    onDismiss?: () => void;
}

/**
 * Aviso Fiesta: hereda el tema (antes neón fijo rosa/cian que
 * ignoraba tema, modo ligero y movimiento reducido, con
 * backdrop-blur y animaciones continuas que calentaban el móvil).
 * Sin blur ni bucles: fondo sólido del tema, texto con contraste y
 * descartable con botón accesible. Las animaciones de entrada las
 * apaga el CSS global en ligero / movimiento reducido.
 */
export const PartyNotification: React.FC<Props> = ({ prompt, theme, soundEnabled = false, onDismiss }) => {

    // Text-to-Speech: solo con sonido activado; si no, silencio total.
    useEffect(() => {
        if (!prompt || !soundEnabled) {
            window.speechSynthesis?.cancel();
            return;
        }
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(prompt);
        utterance.lang = 'es-ES';
        utterance.rate = 1.1;
        const voices = window.speechSynthesis.getVoices();
        const spanishVoice = voices.find(v => v.lang.includes('es-ES') || v.lang.includes('es'));
        if (spanishVoice) utterance.voice = spanishVoice;
        window.speechSynthesis.speak(utterance);
        return () => window.speechSynthesis?.cancel();
    }, [prompt, soundEnabled]);

    if (!prompt) return null;

    return (
        <div
            role="status"
            aria-live="polite"
            className="w-full max-w-sm relative my-4 z-50 pointer-events-auto animate-in fade-in slide-in-from-top-2 duration-300"
        >
            <div
                className="p-4 pr-12 border-l-4 relative overflow-hidden rounded-r-2xl shadow-lg"
                style={{
                    borderLeftColor: theme.accent,
                    backgroundColor: theme.cardBg,
                    borderTop: `1px solid ${theme.border}`,
                    borderRight: `1px solid ${theme.border}`,
                    borderBottom: `1px solid ${theme.border}`,
                }}
            >
                <div className="flex items-center gap-2 mb-1.5">
                    <Beer size={16} style={{ color: theme.accent }} aria-hidden="true" />
                    <span
                        className="text-[10px] font-black uppercase tracking-[0.2em]"
                        style={{ color: theme.accent }}
                    >
                        Fiesta
                    </span>
                    {/* Barra de cuenta atrás: CSS la completa al
                        instante en ligero/movimiento reducido. */}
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
                <p className="text-sm font-bold leading-snug" style={{ color: theme.text }}>
                    {prompt}
                </p>
                {onDismiss && (
                    <button
                        type="button"
                        onClick={onDismiss}
                        aria-label="Descartar mensaje de Fiesta"
                        className="absolute top-2 right-2 w-9 h-9 rounded-full flex items-center justify-center active:scale-95 transition-transform"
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
