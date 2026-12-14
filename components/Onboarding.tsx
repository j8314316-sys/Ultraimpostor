import React, { useState } from 'react';
import { useInitialFocus } from '../hooks/useDialog';
import { ThemeConfig } from '../types';
import { PROTOCOL_INFO } from '../utils/onboarding';
import { useDialogA11y } from '../hooks/useDialog';
import { Users, Smartphone, MessagesSquare, BookOpen, Check, ChevronRight } from 'lucide-react';
import { readableOn, readableAccent } from '../utils/color';

/**
 * Onboarding inicial corto (Fase 3): tres pasos, saltable y no
 * repetitivo. La partida se juega en la mesa; la app solo reparte.
 */
export const IntroOverlay: React.FC<{
    theme: ThemeConfig;
    onDone: () => void;
    onOpenManual: () => void;
    /** Solo con Pistas el impostor recibe una pista en su carta. */
    hintMode?: boolean;
}> = ({ theme, onDone, onOpenManual, hintMode = false }) => {
    const [step, setStep] = useState(0);
    const titleRef = useInitialFocus<HTMLHeadingElement>(step);
    const dialogRef = useDialogA11y(true, onDone);
    const steps = [
        {
            icon: <Users size={36} style={{ color: readableAccent(theme) }} />,
            title: 'Añade jugadores',
            text: 'Escribe los nombres de la mesa y elige un modo rápido o tus protocolos. En segundos estáis repartiendo.',
        },
        {
            icon: <Smartphone size={36} style={{ color: readableAccent(theme) }} />,
            title: 'Pasad el móvil',
            text: hintMode
                ? 'Cada uno mira su carta en secreto: la palabra si es civil, una pista si es el impostor. Nadie más debe verla.'
                : 'Cada uno mira su carta en secreto: la palabra si es civil; el impostor solo sabrá que lo es, sin pista. Nadie más debe verla.',
        },
        {
            icon: <MessagesSquare size={36} style={{ color: readableAccent(theme) }} />,
            title: 'Jugad en la mesa',
            text: 'Describid la palabra sin decirla y sospechad en persona, con vuestras reglas. La app no dirige la partida ni sabe quién gana.',
        },
    ];
    const current = steps[step];
    const isLast = step === steps.length - 1;

    return (
        <div
            ref={dialogRef}
            className="fixed inset-0 z-[240] flex justify-center p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] overflow-y-auto"
            style={{ backgroundColor: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(14px)' }}
            role="dialog"
            aria-modal="true"
            aria-label="Cómo se juega a Entrevelo"
        >
            <div
                className="w-full max-w-sm my-auto rounded-3xl border p-6 text-center space-y-4 animate-in zoom-in-95 fade-in duration-300"
                style={{ backgroundColor: theme.cardBg, borderColor: theme.border, color: theme.text }}
            >
                <p className="text-[10px] font-black uppercase tracking-[0.25em] opacity-60">
                    Entrevelo · {step + 1}/{steps.length}
                </p>
                <div className="flex justify-center">{current.icon}</div>
                <h2 ref={titleRef} tabIndex={-1} data-dialog-initial className="text-2xl font-black uppercase leading-tight">{current.title}</h2>
                <p className="text-sm opacity-80 leading-relaxed">{current.text}</p>
                <div className="flex justify-center gap-1.5" aria-hidden="true">
                    {steps.map((_, i) => (
                        <span
                            key={i}
                            className="h-1.5 rounded-full transition-all"
                            style={{
                                width: i === step ? 20 : 8,
                                backgroundColor: i === step ? theme.accent : theme.border,
                            }}
                        />
                    ))}
                </div>
                <button
                    onClick={() => (isLast ? onDone() : setStep(step + 1))}
                    className="w-full py-3 rounded-2xl font-black uppercase tracking-wider text-xs active:scale-95 transition-transform flex items-center justify-center gap-1"
                    style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                >
                    {isLast ? 'A repartir' : 'Siguiente'}
                    <ChevronRight size={15} strokeWidth={3} />
                </button>
                <div className="flex gap-2">
                    <button
                        onClick={() => (step === 0 ? onDone() : setStep(step - 1))}
                        className="flex-1 py-2.5 rounded-2xl border font-black uppercase tracking-wider text-[10px] active:scale-95 transition-transform"
                        style={{ borderColor: theme.border, color: theme.sub }}
                    >
                        {step === 0 ? 'Saltar' : 'Atrás'}
                    </button>
                    <button
                        onClick={onOpenManual}
                        className="flex-1 py-2.5 rounded-2xl border font-black uppercase tracking-wider text-[10px] active:scale-95 transition-transform flex items-center justify-center gap-1.5"
                        style={{ borderColor: theme.border, color: theme.sub }}
                    >
                        <BookOpen size={13} /> Manual
                    </button>
                </div>
            </div>
        </div>
    );
};

/**
 * Explicación breve de un protocolo la primera vez que aparece.
 * Se muestra solo a quien le afecta (su carta) o en setup, con
 * botón «Entendido» y acceso al manual.
 */
export const ProtocolExplanationCard: React.FC<{
    protocolId: string;
    theme: ThemeConfig;
    onUnderstood: (protocolId: string) => void;
    onOpenManual?: () => void;
}> = ({ protocolId, theme, onUnderstood, onOpenManual }) => {
    const info = PROTOCOL_INFO[protocolId];
    if (!info) return null;
    return (
        <div
            className="w-full max-w-xs mx-auto rounded-2xl border p-4 animate-in fade-in slide-in-from-bottom-2 duration-500"
            style={{
                backgroundColor: theme.cardBg,
                borderColor: `${theme.accent}60`,
                boxShadow: `0 8px 32px -8px ${theme.accent}40`,
                color: theme.text,
            }}
            role="note"
            aria-label={`Qué es ${info.name}`}
        >
            <p className="text-[9px] font-black uppercase tracking-[0.2em]" style={{ color: readableAccent(theme) }}>
                Primera vez · {info.name}
            </p>
            <p className="text-xs font-bold mt-1 leading-snug">{info.short}</p>
            <p className="text-[11px] mt-1 leading-relaxed" style={{ color: theme.sub }}>
                {info.detail}
            </p>
            <div className="flex gap-2 mt-3">
                <button
                    onClick={() => onUnderstood(protocolId)}
                    className="flex-1 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider active:scale-95 transition-transform flex items-center justify-center gap-1"
                    style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                >
                    <Check size={13} strokeWidth={3} /> Entendido
                </button>
                {onOpenManual && (
                    <button
                        onClick={onOpenManual}
                        className="px-3 py-2 rounded-xl border text-[10px] font-black uppercase tracking-wider active:scale-95 transition-transform flex items-center gap-1"
                        style={{ borderColor: theme.border, color: theme.sub }}
                    >
                        <BookOpen size={13} /> Manual
                    </button>
                )}
            </div>
        </div>
    );
};
