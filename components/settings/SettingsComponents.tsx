/**
 * Shared primitive components for SettingsDrawer.
 * SectionContainer, SectionHeader, ContentCard, SettingRow, PremiumToggle, AudioWaveform
 */
import React, { useRef, useState, useEffect } from 'react';
import { ThemeConfig } from '../../types';
import { Minus, Plus } from 'lucide-react';
import { vibrate } from '../../utils/haptics';
import { withAlpha, readableAccent, readableAccentOnTint, alertTextColor, cardSurface } from '../../utils/color';
import { CONFIRM_WINDOW_MS } from '../../utils/confirmWindow';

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
    <div
        className="flex items-center justify-between gap-2 px-3 py-2.5 mb-2 rounded-2xl border"
        style={{ backgroundColor: cardSurface(theme), borderColor: withAlpha(theme.border, '40') }}
    >
        <div className="flex items-center gap-3 min-w-0">
            <div
                className="p-2 rounded-xl"
                style={{ backgroundColor: `${theme.accent}15`, color: readableAccent(theme) }}
            >
                {icon}
            </div>
            <div className="flex flex-col min-w-0">
                <h3 className="text-[15px] font-extrabold break-words leading-snug" style={{ color: theme.text }}>
                    {title}
                </h3>
                {subtitle && (
                    <span className="text-xs leading-snug break-words" style={{ color: theme.sub }}>
                        {subtitle}
                    </span>
                )}
            </div>
        </div>
        {badge && (
            <div
                className="ev-chip shrink-0"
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
}> = ({ children, theme }) => (
    <div
        className="md-content-card ev-card p-4 sm:p-5 border relative overflow-hidden"
        style={{
            // Superficie opaca unica: la variante cristal con alfa 40
            // dejaba el texto a 1,74:1 en crystal_garden.
            backgroundColor: cardSurface(theme, 'F5'),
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
        className={`md-setting-row flex items-center justify-between gap-4 py-3 ${!noBorder ? 'border-b' : ''} last:border-0`}
        style={{ borderColor: withAlpha(theme.border, '30') }}
    >
        <div className="flex items-center gap-3 flex-1 min-w-0">
            {icon && (
                <div
                    className="md-row-leading w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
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
                    <span className="text-xs leading-snug break-words" style={{ color: theme.sub }}>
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
    /** Texto visible al pedir confirmación (la consecuencia va en el subtítulo). */
    confirmText?: string;
}> = ({
    active, onClick, theme, requiresConfirmation = false,
    confirmBeforeTurningOff = false, hapticEnabled = true,
    disabled = false, label, confirmText = '¿Confirmar?'
}) => {
    const [confirming, setConfirming] = useState(false);

    useEffect(() => {
        let t: number;
        if (confirming) {
            t = window.setTimeout(() => setConfirming(false), CONFIRM_WINDOW_MS);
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
            {(requiresConfirmation || confirmBeforeTurningOff) && (
                // Ancho reservado siempre: al aparecer «¿Confirmar?»
                // el interruptor no se desplaza y el segundo toque
                // acierta donde estaba el primero.
                <span
                    role={confirming ? 'status' : undefined}
                    aria-live={confirming ? 'polite' : undefined}
                    aria-hidden={!confirming || undefined}
                    className={`min-w-[4.5rem] text-right text-xs font-bold ${confirming ? '' : 'invisible'}`}
                    style={{ color: alertTextColor(theme.text, 'error') }}
                >
                    {confirmText}
                </span>
            )}
            <button
                type="button"
                role="switch"
                aria-checked={active}
                aria-label={label ? `${label}${confirming ? ' (pulsa otra vez para confirmar)' : ''}` : undefined}
                disabled={disabled}
                onClick={handleClick}
                className={`relative w-[52px] h-11 min-h-[44px] rounded-full shrink-0 transition-colors duration-200 shadow-inner group ${confirming ? 'ring-2 ring-red-500/50' : ''} ${disabled ? ' cursor-not-allowed' : ''}`}
                style={{
                    // QA: apagado era blanco sobre blanco en temas claros.
                    // Pista teñida con el color secundario y borde visible
                    // en ambos estados; el mando blanco se distingue.
                    // Deshabilitado no es un apagado más: pista rayada y
                    // borde discontinuo, inconfundible sin depender del color.
                    backgroundColor: active && !disabled ? theme.accent : withAlpha(theme.sub, '8C'),
                    backgroundImage: disabled
                        ? `repeating-linear-gradient(45deg, transparent 0 5px, ${withAlpha(theme.sub, '8C')} 5px 7px)`
                        : undefined,
                    border: `1px ${disabled ? 'dashed' : 'solid'} ${active && !disabled ? theme.accent : theme.sub}`,
                    boxShadow: active && !disabled
                        ? `inset 0 2px 4px rgba(0,0,0,0.3), 0 0 10px ${theme.accent}40`
                        : 'inset 0 2px 4px rgba(0,0,0,0.25)'
                }}
            >
                <div
                    className={`absolute top-1/2 left-1 -translate-y-1/2 w-6 h-6 rounded-full transition-transform duration-200 ease-out shadow-[0_2px_4px_rgba(0,0,0,0.2)] group-active:scale-90 flex items-center justify-center ${
                        active ? 'translate-x-5' : 'translate-x-0'
                    }`}
                    style={{ backgroundColor: confirming ? '#ef4444' : disabled ? withAlpha(theme.sub, '66') : 'white', border: `1.5px ${disabled ? 'dashed' : 'solid'} ${theme.sub}` }}
                >
                    {active && !confirming && (
                        <div className="w-1.5 h-1.5 rounded-full bg-current opacity-20" style={{ color: readableAccent(theme) }} />
                    )}
                </div>
            </button>
        </div>
    );
};

// ---------------------------------------------------------------------------
// AudioWaveform  — fixed: supports touch events for mobile
// ---------------------------------------------------------------------------
// Cuantizado a 1/20 (las barras ya son 20): arrastrar el dedo ya
// no re-renderiza la raíz de la app en cada evento, máximo 20
// commits por arrastre completo.
const quantizeVolume = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 20) / 20;

export const AudioWaveform: React.FC<{
    volume: number;
    onChange: (v: number) => void;
    theme: ThemeConfig;
}> = ({ volume, onChange, theme }) => {
    const ref = useRef<HTMLDivElement>(null);
    const rectRef = useRef<DOMRect | null>(null);
    const lastSentRef = useRef(volume);

    const handlePointer = (clientX: number) => {
        const rect = rectRef.current ?? ref.current?.getBoundingClientRect();
        if (!rect) return;
        const next = quantizeVolume((clientX - rect.left) / rect.width);
        if (next !== lastSentRef.current) {
            lastSentRef.current = next;
            onChange(next);
        }
    };

    const stepButton = (label: string, delta: number, disabled: boolean, icon: React.ReactNode) => (
        <button
            type="button"
            aria-label={label}
            disabled={disabled}
            onClick={() => onChange(Math.max(0, Math.min(1, Math.round((volume + delta) * 20) / 20)))}
            className="w-11 h-11 min-w-[44px] min-h-[44px] shrink-0 rounded-xl border flex items-center justify-center transition-all active:scale-95 disabled:opacity-40"
            style={{ borderColor: withAlpha(theme.border, '60'), color: theme.text }}
        >
            {icon}
        </button>
    );

    return (
        <div className="flex items-center gap-2">
            {stepButton('Bajar volumen', -0.05, volume <= 0, <Minus size={16} aria-hidden="true" />)}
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
            className="md-volume relative h-11 min-h-[44px] flex-1 min-w-0 flex items-center gap-1 cursor-pointer select-none touch-none"
            onPointerDown={e => {
                rectRef.current = ref.current?.getBoundingClientRect() ?? null;
                lastSentRef.current = volume;
                try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* sin captura: sigue el arrastre */ }
                handlePointer(e.clientX);
            }}
            onPointerMove={e => { if (e.buttons === 1) handlePointer(e.clientX); }}
            onPointerUp={() => { rectRef.current = null; }}
            onPointerCancel={() => { rectRef.current = null; }}
        >
            {[...Array(20)].map((_, i) => {
                const isActive = volume * 20 > i;
                const scale = (4 + Math.sin(i * 0.5) * 4 + (isActive ? 8 : 0)) / 16;
                return (
                    <div
                        key={i}
                        className="flex-1 h-4 rounded-full origin-center transition-transform duration-150"
                        style={{
                            transform: `scaleY(${scale})`,
                            backgroundColor: isActive ? theme.accent : withAlpha(theme.sub, '66'),
                            opacity: isActive ? 1 : 0.3,
                        }}
                    />
                );
            })}
        </div>
            {stepButton('Subir volumen', 0.05, volume >= 1, <Plus size={16} aria-hidden="true" />)}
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
        className={wrap ? "md-segmented-control grid grid-cols-3 gap-1.5 p-1.5 rounded-xl border" : "md-segmented-control flex gap-1.5 p-1.5 rounded-xl border"}
        style={{ backgroundColor: withAlpha(theme.border, '2e'), borderColor: withAlpha(theme.border, '40') }}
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
                className="flex-1 min-w-0 min-h-[44px] py-2.5 px-1 rounded-lg text-xs font-extrabold break-words transition-all duration-200"
                style={{
                    backgroundColor: value === opt ? `${theme.accent}25` : 'transparent',
                    color: value === opt ? readableAccentOnTint(theme) : theme.sub,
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
        className="md-segmented-control flex gap-1 p-1 rounded-xl border"
        style={{ backgroundColor: withAlpha(theme.border, '2e'), borderColor: withAlpha(theme.border, '40') }}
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
                    color: value === opt ? readableAccentOnTint(theme) : theme.sub,
                    boxShadow: value === opt ? `0 4px 12px -4px ${theme.accent}40` : 'none'
                }}
                aria-label={labels?.[opt] ?? opt}
            >
                {icons[opt]}
                {labels?.[opt] && (
                    <span className="text-[11px] font-extrabold leading-none">
                        {labels[opt]}
                    </span>
                )}
            </button>
        ))}
    </div>
    );
};
