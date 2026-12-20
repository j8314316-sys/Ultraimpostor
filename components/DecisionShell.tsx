import React from 'react';
import { Check, EyeOff, Fingerprint } from 'lucide-react';
import { ThemeConfig } from '../types';
import { readableOn } from '../utils/color';
import { useInitialFocus } from '../hooks/useDialog';

/**
 * Carcasa común de las decisiones secretas (Arquitecto, Renuncia,
 * Sifón, Prisma): cabecera de una línea (nombre + qué decides),
 * opciones con selección inconfundible y confirmar fijo abajo.
 *
 * Modo discreto: icono neutro idéntico, bordes de tema y selección
 * con check + anillo en accent; ningún color por protocolo que la
 * mesa pueda distinguir de lejos. Fuera de discreto se conserva el
 * color propio de cada protocolo (opt-in con confirmación).
 */

interface ShellProps {
    theme: ThemeConfig;
    discreetMode?: boolean;
    /** Nombre de quien decide (público, ya está en la puerta). */
    playerName: string;
    /** Qué decides, en lenguaje de mesa. Una sola línea con el nombre. */
    heading: string;
    confirmLabel: string;
    confirmDisabled: boolean;
    onConfirm: () => void;
    /** Nota breve bajo las opciones (consecuencia/aviso), opcional. */
    note?: React.ReactNode;
    /** Controles extra sobre la barra de confirmar (p. ej. regenerar). */
    extra?: React.ReactNode;
    /** Dentro de la carcasa de la carta (silueta igualada): mismo
        marco exterior que una carta normal, opciones compactas y
        scroll interior si no caben, confirmar fijo al pie del marco. */
    compact?: boolean;
    /** Ocultar a la puerta neutra conservando la selección. */
    onHide?: () => void;
    children: React.ReactNode;
}

const CompactContext = React.createContext(false);

export const DecisionShell: React.FC<ShellProps> = ({
    theme,
    playerName,
    heading,
    confirmLabel,
    confirmDisabled,
    onConfirm,
    note,
    extra,
    compact = false,
    onHide,
    children,
}) => {
    // Foco inicial en un contenedor neutro, nunca en el título: el
    // título dice el rol («eres impostor…») y TalkBack lee en voz
    // alta el elemento enfocado al abrirse la pantalla, sin gesto
    // del dueño. El título queda como siguiente parada al deslizar,
    // que ya es lectura deliberada.
    const shellRef = useInitialFocus<HTMLDivElement>();
    const confirmHintId = React.useId();
    return (
        <div
            ref={shellRef}
            tabIndex={-1}
            role="group"
            aria-label={`Decisión privada de ${playerName}`}
            className={compact
                ? 'flex flex-col h-full w-full items-center px-4 pt-3 overflow-hidden relative z-10 animate-in fade-in duration-200'
                : 'flex flex-col h-full items-center px-6 pt-[calc(1rem+env(safe-area-inset-top))] overflow-y-auto overflow-x-hidden relative z-10 animate-in slide-in-from-bottom-4 duration-500'}
        >
            <div className={`w-full ${compact ? '' : 'max-w-sm'} flex items-start justify-between gap-2`}>
                <h3
                    className={`flex-1 text-center font-extrabold leading-snug break-words ${compact ? 'text-sm' : 'text-lg'}`}
                    style={{ color: theme.text }}
                >
                    {playerName} · {heading}
                </h3>
                {onHide && (
                    <button
                        type="button"
                        onClick={onHide}
                        className="ev-btn ev-btn-ghost min-h-[44px] px-3 border text-xs shrink-0"
                        style={{ borderColor: theme.border, color: theme.text, backgroundColor: theme.cardBg }}
                    >
                        <EyeOff size={14} aria-hidden="true" /> Ocultar
                    </button>
                )}
            </div>

            <CompactContext.Provider value={compact}>
            {/* [&>*]:shrink-0: sin esto, flex encoge cada opción por
                debajo de su contenido cuando las tres no caben en la
                carta (364×485 a 412×915) y el texto se sale de su
                caja pisando la siguiente (capturas de Jose en
                Renuncia/Sifón, 2026-12-19). Con shrink-0 cada opción
                conserva su alto natural y el exceso hace scroll
                interior, con confirmar fijo al pie. */}
            <div
                role="radiogroup"
                aria-label={heading}
                className={compact
                ? 'w-full flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y no-scrollbar flex flex-col gap-2 my-2 [&>*]:shrink-0'
                : 'w-full max-w-sm flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y no-scrollbar flex flex-col gap-3 my-4 [&>*]:shrink-0'}>
                {children}
            </div>
            </CompactContext.Provider>

            {note && (
                <div className={`w-full ${compact ? '' : 'max-w-sm'} mb-2 text-center ${compact ? 'text-[11px]' : 'text-xs'} leading-relaxed`} style={{ color: theme.text }}>
                    {note}
                </div>
            )}
            {extra && <div className={`w-full ${compact ? '' : 'max-w-sm'} mb-2`}>{extra}</div>}

            {/* Confirmar fijo abajo: visible siempre, también
                deshabilitado hasta elegir (sin aria-hidden: el lector
                debe poder encontrarlo y oír qué falta). */}
            <div
                className={`ev-action-bar w-full ${compact ? '' : 'max-w-sm'} mt-auto border-t`}
                style={{ background: theme.bg, borderColor: theme.border, paddingBottom: compact ? '0.75rem' : undefined }}
            >
                {confirmDisabled && (
                    <span id={confirmHintId} className="sr-only">
                        Elige una opción para poder confirmar.
                    </span>
                )}
                <button
                    type="button"
                    onClick={() => { if (!confirmDisabled) onConfirm(); }}
                    aria-disabled={confirmDisabled}
                    aria-describedby={confirmDisabled ? confirmHintId : undefined}
                    style={{
                        backgroundColor: theme.accent,
                        color: readableOn(theme.accent),
                    }}
                    className={`ev-btn ev-btn-primary w-full ${confirmDisabled ? 'opacity-50' : ''} ${compact ? 'min-h-[48px] text-sm' : 'min-h-[56px] text-base'}`}
                >
                    {confirmLabel}
                </button>
            </div>
        </div>
    );
};

interface OptionProps {
    theme: ThemeConfig;
    discreetMode?: boolean;
    selected: boolean;
    disabled?: boolean;
    onSelect: () => void;
    /** Color del protocolo; solo se usa fuera del modo discreto. */
    protocolColor: string;
    /** Icono del protocolo; en discreto se sustituye por uno neutro. */
    icon: React.ReactNode;
    eyebrow?: string;
    title: string;
    description: string;
}

export const DecisionOption: React.FC<OptionProps> = ({
    theme,
    discreetMode = true,
    selected,
    disabled = false,
    onSelect,
    protocolColor,
    icon,
    eyebrow,
    title,
    description,
}) => {
    const compact = React.useContext(CompactContext);
    const ringColor = discreetMode ? theme.accent : protocolColor;
    return (
        <button
            type="button"
            onClick={onSelect}
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            className={`ev-inner ev-pressable relative w-full shrink-0 ${compact ? 'p-3' : 'p-4'} border text-left ${selected ? 'ev-selected' : ''} ${disabled ? 'opacity-55' : ''}`}
            style={{
                '--ev-ring': ringColor,
                // Borde siempre 2px: al seleccionar no se desplaza el contenido.
                borderWidth: '2px',
                borderStyle: disabled ? 'dashed' : 'solid',
                borderColor: selected ? ringColor : theme.border,
                backgroundColor: theme.cardBg,
                cursor: disabled ? 'not-allowed' : undefined,
            } as React.CSSProperties}
        >
            <span className="flex justify-between items-start gap-3 mb-1">
                {eyebrow && (
                    <span className="ev-eyebrow" style={{ color: theme.sub }}>
                        {eyebrow}
                    </span>
                )}
                {selected ? (
                    <span
                        aria-hidden="true"
                        className="w-6 h-6 shrink-0 rounded-full flex items-center justify-center"
                        style={{ backgroundColor: ringColor }}
                    >
                        <Check size={14} strokeWidth={3.5} style={{ color: readableOn(ringColor) }} />
                    </span>
                ) : (
                    <span
                        aria-hidden="true"
                        className="shrink-0"
                        style={{ color: discreetMode ? theme.sub : protocolColor }}
                    >
                        {discreetMode ? <Fingerprint size={18} /> : icon}
                    </span>
                )}
            </span>
            <span className={`block ${compact ? 'text-sm' : 'text-base'} font-extrabold leading-snug break-words`} style={{ color: theme.text }}>
                {title}
            </span>
            <span className={`block ${compact ? 'text-[11px] leading-snug' : 'text-xs leading-relaxed'} mt-1`} style={{ color: theme.sub }}>
                {description}
            </span>
            {disabled && (
                <span className="ev-chip mt-2 inline-block border border-dashed" style={{ color: theme.sub, borderColor: theme.border }}>
                    No disponible
                </span>
            )}
        </button>
    );
};
