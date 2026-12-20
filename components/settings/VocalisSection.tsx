import React from 'react';
import { Megaphone } from 'lucide-react';
import { ThemeConfig, GameState } from '../../types';
import {
    SectionContainer, SectionHeader, ContentCard, SegmentedControl, PremiumToggle
} from './SettingsComponents';
import { matchesSearch, SECTION_KEYWORDS } from './settingsUtils';

/**
 * Vocalis y Vanguardia (Jose, 2026-12-19): dos ajustes de mesa.
 * - Sin Vanguardia: probabilidad de que el iniciador sugerido sea
 *   impostor. Normal = sorteo independiente del reparto.
 * - Con Vanguardia: compensación al iniciador impostor, segunda
 *   pista o categoría excluida.
 * Los presets de experiencia los devuelven a Normal/segunda pista.
 * El descanso de impostores no lo gobiernan los presets: es
 * decisión de mesa y se queda como lo deje Jose.
 */
export const VocalisSection: React.FC<{
    gameState: GameState;
    theme: ThemeConfig;
    onUpdateSettings: (s: Partial<GameState['settings']>) => void;
    searchQuery?: string;
}> = ({ gameState, theme, onUpdateSettings, searchQuery = '' }) => {
    if (!matchesSearch(searchQuery, SECTION_KEYWORDS.vocalis)) return null;

    const { settings } = gameState;
    const bias = settings.starterImpostorBias ?? 'normal';
    const compensation = settings.vanguardiaCompensation ?? 'second_hint';
    const vanguardiaEffective = settings.vanguardiaMode && settings.hintMode;

    const block = (
        title: string,
        description: string,
        control: React.ReactNode,
        note?: string
    ) => (
        <div
            className="p-4 rounded-2xl border"
            style={{ backgroundColor: `${theme.accent}05`, borderColor: `${theme.accent}20` }}
        >
            <div className="mb-3">
                <span className="text-sm font-bold block mb-1" style={{ color: theme.text }}>
                    {title}
                </span>
                <span className="text-[11px] leading-snug block" style={{ color: theme.sub }}>
                    {description}
                </span>
            </div>
            {control}
            {note && (
                <p className="text-[11px] leading-snug mt-3" style={{ color: theme.sub }}>
                    {note}
                </p>
            )}
        </div>
    );

    return (
        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-100 fill-mode-both">
            <SectionHeader
                icon={<Megaphone size={16} />}
                title="Quién empieza"
                subtitle="Vocalis y Vanguardia"
                theme={theme}
            />
            <ContentCard theme={theme}>
                <div className="space-y-4">
                    {block(
                        'Que empiece el impostor (sin Vanguardia)',
                        'Probabilidad de que el iniciador sugerido sea impostor cuando Vanguardia no compensa. Normal: sorteo independiente del reparto, como siempre. Bajarla protege al impostor de abrir a ciegas; subirla lo expone más. Ojo: si la mesa conoce este ajuste, quién empieza empieza a decir algo sobre su rol.',
                        <SegmentedControl
                            options={['very_low', 'low', 'normal', 'high', 'very_high'] as const}
                            value={bias}
                            onChange={v => onUpdateSettings({ starterImpostorBias: v })}
                            labels={{
                                very_low: 'Muy baja',
                                low: 'Baja',
                                normal: 'Normal',
                                high: 'Alta',
                                very_high: 'Muy alta',
                            }}
                            ariaLabel="Probabilidad de que empiece el impostor sin Vanguardia"
                            wrap
                            theme={theme}
                        />,
                        vanguardiaEffective
                            ? 'Ahora mismo no actúa: Vanguardia está activo con Pistas y su compensación ya cubre al iniciador impostor.'
                            : undefined
                    )}
                    <div
                        className="p-4 rounded-2xl border flex items-start justify-between gap-4"
                        style={{ backgroundColor: `${theme.accent}05`, borderColor: `${theme.accent}20` }}
                    >
                        <div className="min-w-0">
                            <span className="text-sm font-bold block mb-1" style={{ color: theme.text }}>
                                Descanso de impostores
                            </span>
                            <span className="text-[11px] leading-snug block" style={{ color: theme.sub }}>
                                Quien fue impostor en la última ronda (sin contar
                                rondas Troll) tiene mucha menos probabilidad de
                                repetir, y quien lo fue en la anterior, algo menos. No es imposible que repita. Ojo: si la mesa
                                sabe que está activado, quien acaba de ser impostor parte
                                con ventaja para parecer civil.
                            </span>
                        </div>
                        <PremiumToggle
                            active={settings.impostorRestMode ?? false}
                            onClick={() => onUpdateSettings({
                                impostorRestMode: !(settings.impostorRestMode ?? false),
                            })}
                            theme={theme}
                        />
                    </div>
                    {block(
                        'Compensación de Vanguardia',
                        'Si el iniciador sugerido es impostor y Vanguardia está activo: una segunda pista de la palabra, o saber una categoría a la que la palabra no pertenece. La segunda pista ayuda mucho más; la categoría excluida es la opción suave.',
                        <SegmentedControl
                            options={['second_hint', 'excluded_category'] as const}
                            value={compensation}
                            onChange={v => onUpdateSettings({ vanguardiaCompensation: v })}
                            labels={{
                                second_hint: 'Segunda pista',
                                excluded_category: 'Categoría excluida',
                            }}
                            ariaLabel="Compensación de Vanguardia"
                            theme={theme}
                        />,
                        !settings.vanguardiaMode
                            ? 'Vanguardia se enciende en Protocolos (requiere Pistas); esto elige cómo compensa cuando esté activo.'
                            : !settings.hintMode
                                ? 'Vanguardia requiere el modo Pistas para compensar.'
                                : undefined
                    )}
                </div>
            </ContentCard>
        </SectionContainer>
    );
};
