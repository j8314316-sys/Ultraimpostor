import React, { useEffect, useState } from 'react';
import { Gauge, Sparkles, Layers, Smartphone, Wind, Zap } from 'lucide-react';
import { ThemeConfig, GameState } from '../../types';
import {
    SectionContainer, SectionHeader, ContentCard, SegmentedControl
} from './SettingsComponents';
import { matchesSearch, SECTION_KEYWORDS } from './settingsUtils';
import { withAlpha, readableAccent } from '../../utils/color';

interface Props {
    gameState: GameState;
    theme: ThemeConfig;
    onUpdateSettings: (s: Partial<GameState['settings']>) => void;
}

/** Valores que el Modo ligero «Siempre» fuerza (ver useGameState). */
const PERF_PRESET = {
    impostorEffects: false,
    shuffleEnabled: false,
    hapticFeedback: false,
    holdRevealSpeed: 'high' as const,
};

const CHIPS: Array<{
    icon: React.ReactNode;
    label: string;
    detail: string;
    activeKey: keyof typeof PERF_PRESET;
    /** true means the chip is ON when the setting is false (inverted) */
    inverted?: boolean;
}> = [
    {
        icon: <Sparkles size={12} />,
        label: 'Partículas FX',
        detail: 'GPU compositor',
        activeKey: 'impostorEffects',
        inverted: true,
    },
    {
        icon: <Layers size={12} />,
        label: 'Anim. Barajado',
        detail: '3D transform',
        activeKey: 'shuffleEnabled',
        inverted: true,
    },
    {
        icon: <Smartphone size={12} />,
        label: 'Vibración',
        detail: 'Haptic engine',
        activeKey: 'hapticFeedback',
        inverted: true,
    },
    {
        icon: <Wind size={12} />,
        label: 'Reveal rápido',
        detail: 'Animación hold',
        activeKey: 'holdRevealSpeed',
        inverted: false,
    },
];

export const PerformanceSection: React.FC<Props & { searchQuery?: string }> = ({ gameState, theme, onUpdateSettings, searchQuery = '' }) => {
    // Hooks antes de cualquier retorno. El ligero efectivo en «auto» lo
    // marca App con data-perf="low" en <html>; se observa para poder
    // decir si ahora mismo está en ligero sin acoplar props nuevas.
    const [effectiveLow, setEffectiveLow] = useState<boolean>(
        () => typeof document !== 'undefined' &&
            document.documentElement.getAttribute('data-perf') === 'low'
    );
    useEffect(() => {
        const root = document.documentElement;
        const update = () => setEffectiveLow(root.getAttribute('data-perf') === 'low');
        update();
        const observer = new MutationObserver(update);
        observer.observe(root, { attributes: true, attributeFilter: ['data-perf'] });
        return () => observer.disconnect();
    }, []);

    if (!matchesSearch(searchQuery, SECTION_KEYWORDS.rendimiento)) return null;

    const preference = gameState.settings.performancePreference
        ?? (gameState.settings.performanceMode ? 'on' : 'auto');
    const isPerfMode = preference === 'on';
    const autoInLow = preference === 'auto' && effectiveLow;

    // Fase 4: auto (adaptativo por fps) / siempre / nunca. Al entrar en
    // «siempre», useGameState guarda un snapshot de los campos del
    // preset y al salir restaura lo del usuario (salvo lo que cambie a
    // mano mientras tanto). En auto el ligero es visual (data-perf) y
    // no toca preferencias como la vibración.
    const handlePreference = (next: 'auto' | 'on' | 'off') => {
        if (next !== preference) {
            onUpdateSettings({ performancePreference: next });
        }
    };

    /** Chip activo = eso está ahora mismo aligerado de verdad. En
     * automático activo, lo visual (partículas/barajado) se aligera
     * por CSS aunque el ajuste siga en su valor normal; vibración y
     * reveal no se tocan en automático y el chip lo dice. */
    const chipActive = (key: keyof typeof PERF_PRESET, inverted: boolean) => {
        if (autoInLow && (key === 'impostorEffects' || key === 'shuffleEnabled')) return true;
        const val = gameState.settings[key];
        return inverted ? val === false : val === 'high';
    };

    return (
        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-100 fill-mode-both">
            <SectionHeader
                icon={<Gauge size={16} />}
                title="Rendimiento"
                subtitle="Optimización para dispositivos justos de potencia"
                theme={theme}
            />

            {/* Main toggle card */}
            <ContentCard theme={theme} variant="solid">
                {/* Hero row */}
                <div
                    className="flex items-start gap-4 p-1 pb-4 border-b"
                    style={{ borderColor: withAlpha(theme.border, '40') }}
                >
                    {/* Icon badge */}
                    <div
                        className="w-12 h-12 shrink-0 rounded-2xl flex items-center justify-center transition-all duration-500"
                        style={{
                            backgroundColor: isPerfMode ? `${theme.accent}20` : withAlpha(theme.border, '30'),
                            color: isPerfMode ? readableAccent(theme) : theme.sub,
                            boxShadow: isPerfMode ? `0 0 20px ${theme.accent}30` : 'none',
                        }}
                    >
                        <Gauge size={22} />
                    </div>

                    <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-3">
                            <div>
                                <p className="text-sm font-black" style={{ color: theme.text }}>
                                    Modo ligero
                                </p>
                                <p className="text-[10px] leading-snug mt-0.5" style={{ color: theme.sub }}>
                                    Reduce la carga GPU/CPU. En automático se activa solo si el dispositivo va lento de forma sostenida.
                                </p>
                            </div>
                        </div>
                        <div className="mt-3">
                            <SegmentedControl
                                options={['auto', 'on', 'off'] as const}
                                value={preference}
                                onChange={handlePreference}
                                labels={{ auto: 'Automático', on: 'Siempre', off: 'Nunca' }}
                                ariaLabel="Modo ligero"
                                theme={theme}
                            />
                        </div>
                        <p
                            role="status"
                            className="text-[10px] leading-snug mt-3 px-3 py-2 rounded-xl border font-medium"
                            style={{
                                color: theme.text,
                                borderColor: `${theme.accent}35`,
                                backgroundColor: `${theme.accent}0d`,
                            }}
                        >
                            {preference === 'on'
                                ? 'Ahora mismo: ligero siempre activo. Es un ajuste permanente hasta que lo cambies; al salir de «Siempre» se restauran los sub-ajustes (partículas, barajado, vibración y reveal) a como los tenías.'
                                : autoInLow
                                    ? 'Ahora mismo: ligero activo en automático (el dispositivo va lento). Solo se aligera lo visual; tus ajustes no se tocan.'
                                    : preference === 'auto'
                                        ? 'Ahora mismo: no está en ligero. En automático se activará solo si el dispositivo va lento de forma sostenida.'
                                        : 'Ahora mismo: ligero desactivado siempre.'}
                        </p>
                    </div>
                </div>

                {/* Status chips */}
                <div className="pt-4 space-y-1.5">
                    <p
                        className="text-[9px] font-black uppercase tracking-[0.2em] mb-3 px-0.5"
                        style={{ color: theme.sub, opacity: 0.6 }}
                    >
                        {isPerfMode ? 'Optimizaciones aplicadas' : 'Estado actual de esos ajustes'}
                    </p>

                    <div className="grid grid-cols-2 gap-2">
                        {CHIPS.map(chip => {
                            const active = chipActive(chip.activeKey, chip.inverted ?? false);
                            return (
                                <div
                                    key={chip.label}
                                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl border transition-all duration-400"
                                    style={{
                                        backgroundColor: active
                                            ? `${theme.accent}12`
                                            : withAlpha(theme.border, '18'),
                                        borderColor: active
                                            ? `${theme.accent}40`
                                            : withAlpha(theme.border, '30'),
                                    }}
                                >
                                    {/* dot indicator */}
                                    <div
                                        className="w-1.5 h-1.5 rounded-full shrink-0 transition-colors duration-300"
                                        style={{
                                            backgroundColor: active ? theme.accent : theme.sub,
                                            opacity: active ? 1 : 0.3,
                                        }}
                                    />
                                    <div className="min-w-0">
                                        <div
                                            className="flex items-center gap-1"
                                            style={{ color: active ? readableAccent(theme) : theme.sub }}
                                        >
                                            <span className="opacity-80">{chip.icon}</span>
                                            <span
                                                className="text-[10px] font-bold break-words"
                                                style={{
                                                    color: active ? theme.text : theme.sub,
                                                    opacity: active ? 1 : 0.45,
                                                }}
                                            >
                                                {chip.label}
                                            </span>
                                        </div>
                                        <p
                                            className="text-[8px] font-mono break-words"
                                            style={{ color: theme.sub, opacity: active ? 0.6 : 0.3 }}
                                        >
                                            {chip.detail}
                                        </p>
                                    </div>
                                    <span
                                        className="ml-auto shrink-0 flex items-center gap-1 text-[8px] font-black uppercase"
                                        style={{ color: active ? readableAccent(theme) : theme.sub, opacity: active ? 1 : 0.55 }}
                                    >
                                        {active && <Zap size={10} />}
                                        {active ? 'Ligero' : 'Normal'}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Blur CSS note */}
                <div
                    className="mt-4 px-3 py-2.5 rounded-xl border text-[9px] leading-snug font-mono"
                    style={{
                        borderColor: withAlpha(theme.border, '25'),
                        backgroundColor: withAlpha(theme.border, '10'),
                        color: theme.sub,
                        opacity: 0.7,
                    }}
                >
                    Además reduce <span style={{ color: theme.text }}>backdrop-blur</span>,
                    &nbsp;<span style={{ color: theme.text }}>box-shadow</span> y duración de
                    &nbsp;<span style={{ color: theme.text }}>transiciones CSS</span> en toda la app via{' '}
                    <span style={{ color: readableAccent(theme) }}>data-perf="low"</span>.
                </div>
            </ContentCard>
        </SectionContainer>
    );
};
