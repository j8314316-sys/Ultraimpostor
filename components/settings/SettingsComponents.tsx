/**
 * Shared primitive components for SettingsDrawer.
 * SectionContainer, SectionHeader, ContentCard, SettingRow, PremiumToggle, AudioWaveform
 */
import React, { useRef, useState, useEffect } from 'react';
import { ThemeConfig } from '../../types';
import { vibrate } from '../../utils/haptics';
import { withAlpha, readableAccent, alertTextColor } from '../../utils/color';

// ---------------------------------------------------------------------------
// SectionContainer
// ---------------------------------------------------------------------------
export const SectionContainer: React.FC<{ children: React.ReactNode; className?: string }> = ({
    children, className = ''
}) => <section className={`space-y-4 ${className}`}>{children}</section>;

// ---------------------------------------------------------------------------
// SectionHeader
// ---------------------------------------------------------------------------
export const SectionHeader: React.FC<{
    icon: React.ReactNode;
    title: string;
    subtitle?: string;
    badge?: string;
    theme: ThemeConfig;
}> = ({ icon, title, subtitle, badge, theme }) => (
    <div className="flex items-center justify-between gap-2 px-2 py-2 mb-2">
        <div className="flex items-center gap-3 min-w-0">
            <div
                className="p-2 rounded-xl"
                style={{ backgroundColor: `${theme.accent}15`, color: readableAccent(theme) }}
            >
                {icon}
            </div>
            <div className="flex flex-col min-w-0">
                <h3 className="text-xs font-black uppercase tracking-wider break-words" style={{ color: theme.text }}>
                    {title}
                </h3>
                {subtitle && (
                    <span className="text-[9px] font-mono leading-snug break-words" style={{ color: theme.sub }}>
                        {subtitle}
                    </span>
                )}
            </div>
        </div>
        {badge && (
            <div
                className="px-2 py-1 rounded-lg text-[8px] font-black uppercase shrink-0"
                style={{ backgroundColor: `${theme.accent}20`, color: readableAccent(theme) }}
            >
                {badge}
            </div>
        )}
    </div>
);

// ---------------------------------------------------------------------------
// ContentCard
// ---------------------------------------------------------------------------
export const ContentCard: React.FC<{
    children: React.ReactNode;
    theme: ThemeConfig;
    variant?: 'default' | 'glass' | 'solid';
}> = ({ children, theme, variant = 'default' }) => (
    <div
        className="p-5 rounded-[24px] border backdrop-blur-2xl relative overflow-hidden"
        style={{
            backgroundColor: variant === 'glass' ? withAlpha(theme.cardBg, '40') : withAlpha(theme.cardBg, 'F5'),
            borderColor: theme.border,
            boxShadow: '0 20px 60px -15px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.05)'
        }}
    >
        <div
            className="absolute inset-0 opacity-[0.02] pointer-events-none"
            style={{ background: `radial-gradient(circle at 50% 50%, ${theme.accent}, transparent 70%)` }}
        />
        <div className="relative z-10">{children}</div>
    </div>
);

// ---------------------------------------------------------------------------
// SettingRow
// ---------------------------------------------------------------------------
export const SettingRow: React.FC<{
    icon?: React.ReactNode;
    iconColor?: string;
    title: string;
    subtitle?: string;
    badge?: React.ReactNode;
    action: React.ReactNode;
    theme: ThemeConfig;
    noBorder?: boolean;
}> = ({ icon, iconColor, title, subtitle, badge, action, theme, noBorder = false }) => (
    <div
        className={`flex items-center justify-between gap-4 py-3 ${!noBorder ? 'border-b' : ''} last:border-0`}
        style={{ borderColor: withAlpha(theme.border, '30') }}
    >
        <div className="flex items-center gap-3 flex-1 min-w-0">
            {icon && (
                <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${iconColor || theme.accent}15`, color: iconColor || readableAccent(theme) }}
                >
                    {icon}
                </div>
            )}
            <div className="flex flex-col flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold break-words" style={{ color: theme.text }}>{title}</span>
                    {badge}
                </div>
                {subtitle && (
                    <span className="text-[10px] font-medium leading-snug break-words" style={{ color: theme.sub }}>
                        {subtitle}
                    </span>
                )}
            </div>
        </div>
        <div className="shrink-0">
            {React.isValidElement(action)
                ? React.cloneElement(action as React.ReactElement<{ label?: string }>, { label: title })
                : action}
        </div>
    </div>
);

// ---------------------------------------------------------------------------
// PremiumToggle (with Confirmation)
// ---------------------------------------------------------------------------
export const PremiumToggle: React.FC<{
    active: boolean;
    onClick: () => void;
    theme: ThemeConfig;
    requiresConfirmation?: boolean;
    /** Pide confirmación solo al apagar (p. ej. Modo Discreto). */
    confirmBeforeTurningOff?: boolean;
    /** Si es false, la confirmación no vibra (respeta el ajuste háptico). */
    hapticEnabled?: boolean;
    disabled?: boolean;
    /** Nombre accesible; SettingRow lo inyecta desde su título. */
    label?: string;
}> = ({
    active, onClick, theme, requiresConfirmation = false,
    confirmBeforeTurningOff = false, hapticEnabled = true,
    disabled = false, label
}) => {
    const [confirming, setConfirming] = useState(false);

    useEffect(() => {
        let t: number;
        if (confirming) {
            t = window.setTimeout(() => setConfirming(false), 10000);
        }
        return () => clearTimeout(t);
    }, [confirming]);

    // Si el estado cambia por otra vía, la confirmación pendiente caduca.
    useEffect(() => { setConfirming(false); }, [active, disabled]);

    const needsConfirmation = requiresConfirmation || (confirmBeforeTurningOff && active);

    const handleClick = () => {
        if (disabled) return;
        if (needsConfirmation && !confirming) {
            if (hapticEnabled) vibrate(20);
            setConfirming(true);
        } else {
            setConfirming(false);
            onClick();
        }
    };

    return (
        <div className="flex items-center gap-2">
            {confirming && (
                <span role="status" aria-live="polite" className="text-[9px] font-black uppercase animate-pulse" style={{ color: alertTextColor(theme.text, 'error') }}>
                    ¿Confirmar?
                </span>
            )}
            <button
                type="button"
                role="switch"
                aria-checked={active}
                aria-label={label ? `${label}${confirming ? ' (pulsa otra vez para confirmar)' : ''}` : undefined}
                disabled={disabled}
                onClick={handleClick}
                className={`relative w-12 h-10 min-h-[40px] rounded-full transition-all duration-300 shadow-inner group ${confirming ? 'ring-2 ring-red-500/50' : ''} ${disabled ? ' cursor-not-allowed' : ''}`}
                style={{
                    // QA: apagado era blanco sobre blanco en temas claros.
                    // Pista teñida con el color secundario y borde visible
                    // en ambos estados; el mando blanco se distingue.
                    backgroundColor: active ? theme.accent : withAlpha(theme.sub, '59'),
                    border: `1px solid ${active ? theme.accent : theme.sub}`,
                    boxShadow: active
                        ? `inset 0 2px 4px rgba(0,0,0,0.3), 0 0 10px ${theme.accent}40`
                        : 'inset 0 2px 4px rgba(0,0,0,0.25)'
                }}
            >
                <div
                    className={`absolute top-1/2 -translate-y-1/2 w-6 h-6 rounded-full transition-all duration-300 shadow-[0_2px_4px_rgba(0,0,0,0.2)] group-active:scale-90 flex items-center justify-center ${
                        active ? 'left-[22px]' : 'left-1'
                    }`}
                    style={{ backgroundColor: confirming ? '#ef4444' : 'white', border: `1px solid ${withAlpha(theme.sub, '80')}` }}
                >
                    {active && !confirming && (
                        <div className="w-1.5 h-1.5 rounded-full bg-current opacity-20" style={{ color: readableAccent(theme) }} />
                    )}
                </div>
            </button>
        </div>
    );
};

export const ConfirmToggle: React.FC<{
    active: boolean;
    onClick: () => void;
    theme: ThemeConfig;
    hapticEnabled?: boolean;
    label?: string;
}> = (props) => <PremiumToggle {...props} requiresConfirmation={true} />;

// ---------------------------------------------------------------------------
// AudioWaveform  — fixed: supports touch events for mobile
// ---------------------------------------------------------------------------
const getPctFromEvent = (el: HTMLElement, clientX: number): number => {
    const rect = el.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
};

export const AudioWaveform: React.FC<{
    volume: number;
    onChange: (v: number) => void;
    theme: ThemeConfig;
}> = ({ volume, onChange, theme }) => {
    const ref = useRef<HTMLDivElement>(null);

    const handlePointer = (clientX: number) => {
        if (ref.current) onChange(getPctFromEvent(ref.current, clientX));
    };

    return (
        <div
            ref={ref}
            role="slider"
            tabIndex={0}
            aria-label="Volumen"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(volume * 100)}
            aria-valuetext={`${Math.round(volume * 100)} por ciento`}
            onKeyDown={e => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); onChange(Math.min(1, volume + 0.05)); }
                if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); onChange(Math.max(0, volume - 0.05)); }
                if (e.key === 'Home') { e.preventDefault(); onChange(0); }
                if (e.key === 'End') { e.preventDefault(); onChange(1); }
            }}
            className="relative h-11 min-h-[44px] w-full flex items-center gap-1 cursor-pointer select-none touch-pan-y"
            // Mouse
            onClick={e => handlePointer(e.clientX)}
            onMouseMove={e => { if (e.buttons === 1) handlePointer(e.clientX); }}
            // Touch — fixed for mobile
            onTouchStart={e => handlePointer(e.touches[0].clientX)}
            onTouchMove={e => { e.preventDefault(); handlePointer(e.touches[0].clientX); }}
        >
            {[...Array(20)].map((_, i) => {
                const isActive = volume * 20 > i;
                const height = 4 + Math.sin(i * 0.5) * 4 + (isActive ? 8 : 0);
                return (
                    <div
                        key={i}
                        className="flex-1 rounded-full transition-all duration-200"
                        style={{
                            height: `${height}px`,
                            backgroundColor: isActive ? theme.accent : withAlpha(theme.sub, '66'),
                            opacity: isActive ? 1 : 0.3,
                            boxShadow: isActive ? `0 0 8px ${theme.accent}60` : 'none'
                        }}
                    />
                );
            })}
        </div>
    );
};


// Patrón radio APG compartido: una sola parada de Tab (la opción
// marcada), flechas mueven y seleccionan con wrap, Home/End extremos.
function useRadioGroup<T extends string>(
    options: readonly T[], value: T, onChange: (v: T) => void
) {
    const refs = useRef<(HTMLButtonElement | null)[]>([]);
    const selected = Math.max(0, options.indexOf(value));
    const select = (i: number) => {
        const n = (i + options.length) % options.length;
        onChange(options[n]);
        refs.current[n]?.focus();
    };
    const onKeyDown = (e: React.KeyboardEvent, i: number) => {
        switch (e.key) {
            case 'ArrowRight': case 'ArrowDown': select(i + 1); break;
            case 'ArrowLeft': case 'ArrowUp': select(i - 1); break;
            case 'Home': select(0); break;
            case 'End': select(options.length - 1); break;
            default: return;
        }
        e.preventDefault();
    };
    return { refs, selected, onKeyDown };
}

// ---------------------------------------------------------------------------
// SegmentedControl  — reusable pill selector
// ---------------------------------------------------------------------------
export const SegmentedControl = <T extends string>({
    options, value, onChange, labels, theme, ariaLabel, wrap = false
}: {
    options: readonly T[];
    value: T;
    onChange: (v: T) => void;
    labels: Record<string, string>;
    theme: ThemeConfig;
    ariaLabel?: string;
    /** Rejilla 3+2 para grupos de 5 etiquetas largas a 412px. */
    wrap?: boolean;
}) => {
    const { refs, selected, onKeyDown } = useRadioGroup(options, value, onChange);
    return (
    <div
        role="radiogroup"
        aria-label={ariaLabel}
        className={wrap ? "grid grid-cols-3 gap-1.5 p-1.5 rounded-xl border" : "flex gap-1.5 p-1.5 rounded-xl border"}
        style={{ backgroundColor: withAlpha(theme.bg, '40'), borderColor: withAlpha(theme.border, '40') }}
    >
        {options.map((opt, i) => (
            <button
                key={opt}
                ref={el => { refs.current[i] = el; }}
                type="button"
                role="radio"
                aria-checked={value === opt}
                aria-label={labels[opt] ?? opt}
                tabIndex={i === selected ? 0 : -1}
                onKeyDown={e => onKeyDown(e, i)}
                onClick={() => onChange(opt)}
                className="flex-1 min-w-0 min-h-[44px] py-2.5 px-1 rounded-lg text-[9px] font-black uppercase break-words transition-all duration-200"
                style={{
                    backgroundColor: value === opt ? `${theme.accent}25` : 'transparent',
                    color: value === opt ? readableAccent(theme) : theme.sub,
                    boxShadow: value === opt ? `0 4px 12px -4px ${theme.accent}40` : 'none'
                }}
            >
                {labels[opt] ?? opt}
            </button>
        ))}
    </div>
    );
};

// ---------------------------------------------------------------------------
// IconSegmentedControl — icono + etiqueta visible en español
// ---------------------------------------------------------------------------
export const IconSegmentedControl = <T extends string>({
    options, value, onChange, icons, labels, theme, ariaLabel
}: {
    options: readonly T[];
    value: T;
    onChange: (v: T) => void;
    icons: Record<string, React.ReactNode>;
    /** Etiquetas visibles/accesibles por opción (p. ej. Lenta/Media/Rápida). */
    labels?: Record<string, string>;
    theme: ThemeConfig;
    ariaLabel?: string;
}) => {
    const { refs, selected, onKeyDown } = useRadioGroup(options, value, onChange);
    return (
    <div
        role="radiogroup"
        aria-label={ariaLabel}
        className="flex gap-1 p-1 rounded-xl border"
        style={{ backgroundColor: withAlpha(theme.bg, '40'), borderColor: withAlpha(theme.border, '40') }}
    >
        {options.map((opt, i) => (
            <button
                key={opt}
                ref={el => { refs.current[i] = el; }}
                type="button"
                role="radio"
                aria-checked={value === opt}
                tabIndex={i === selected ? 0 : -1}
                onKeyDown={e => onKeyDown(e, i)}
                onClick={() => onChange(opt)}
                className="flex-1 min-h-[44px] py-2 px-1 flex flex-col items-center justify-center gap-1 rounded-lg transition-all duration-200"
                style={{
                    backgroundColor: value === opt ? `${theme.accent}25` : 'transparent',
                    color: value === opt ? readableAccent(theme) : theme.sub,
                    boxShadow: value === opt ? `0 4px 12px -4px ${theme.accent}40` : 'none'
                }}
                aria-label={labels?.[opt] ?? opt}
            >
                {icons[opt]}
                {labels?.[opt] && (
                    <span className="text-[9px] font-black uppercase leading-none">
                        {labels[opt]}
                    </span>
                )}
            </button>
        ))}
    </div>
    );
};
