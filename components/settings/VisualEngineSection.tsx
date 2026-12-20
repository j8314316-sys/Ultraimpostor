import React, { useState, useMemo, useEffect } from 'react';
import { Monitor } from 'lucide-react';
import { MaterialScheme, ThemeConfig, ThemeName, UiFontId } from '../../types';
import { UI_FONTS } from '../../utils/uiFont';
import { THEMES } from '../../constants';
import { SectionContainer, SectionHeader, ContentCard, SettingRow, PremiumToggle, SegmentedControl } from './SettingsComponents';
import { THEME_CATEGORIES, PREMIUM_THEMES, ThemeCategory, getThemeCategory, matchesSearch, SECTION_KEYWORDS } from './settingsUtils';
import { withAlpha, readableAccent, readableAccentOnTint, cardSurface, inkOnBackground } from '../../utils/color';
import { useTabList } from '../../hooks/useTabList';

export const VisualEngineSection: React.FC<{
    themeName: ThemeName;
    setThemeName: (name: ThemeName) => void;
    theme: ThemeConfig;
    uiFont: UiFontId;
    onUiFont: (font: UiFontId) => void;
    materialDesign: boolean;
    onMaterialDesign: (on: boolean) => void;
    materialScheme: MaterialScheme;
    onMaterialScheme: (scheme: MaterialScheme) => void;
    searchQuery?: string;
}> = ({ themeName, setThemeName, theme, uiFont, onUiFont, materialDesign, onMaterialDesign, materialScheme, onMaterialScheme, searchQuery = '' }) => {
    // Hooks SIEMPRE antes de cualquier retorno: si no, buscar (y dejar
    // de coincidir) cambia el número de hooks y React rompe la pantalla.
    const [activeTab, setActiveTab] = useState<ThemeCategory>(() => getThemeCategory(themeName));
    const totalThemes = useMemo(() => Object.keys(THEMES).length, []);
    const isPremium = PREMIUM_THEMES.includes(themeName);

    // La categoría visible se deriva del tema actual: si el tema cambia
    // fuera de esta sección, la pestaña lo sigue.
    useEffect(() => {
        setActiveTab(getThemeCategory(themeName));
    }, [themeName]);
    const tabs = useTabList(Object.keys(THEME_CATEGORIES) as ThemeCategory[], activeTab, setActiveTab);

    if (!matchesSearch(searchQuery, SECTION_KEYWORDS.visual)) return null;

    return (
        <>
        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 fill-mode-both">
            <SectionHeader
                icon={<Monitor size={16} />}
                title="Material Design"
                subtitle="La interfaz completa en Material 3: componentes, forma, movimiento y sensación"
                theme={theme}
            />
            <ContentCard theme={theme}>
                <SettingRow
                    title="Modo Material Design"
                    subtitle={materialDesign
                        ? 'Activo en toda la app. Tu tema y tu fuente se conservan y vuelven al apagarlo.'
                        : 'Sustituye el tema visual por Material 3 en todas las pantallas, sin tocar tu tema ni tu fuente guardados.'}
                    action={
                        <PremiumToggle
                            active={materialDesign}
                            onClick={() => onMaterialDesign(!materialDesign)}
                            theme={theme}
                        />
                    }
                    theme={theme}
                    noBorder={!materialDesign}
                />
                {materialDesign && (
                    <div className="pt-3">
                        <p className="text-xs leading-snug mb-2" style={{ color: theme.sub }}>
                            Esquema de color. Automático sigue la luz de tu tema guardado.
                        </p>
                        <SegmentedControl
                            options={['auto', 'light', 'dark'] as const}
                            value={materialScheme}
                            onChange={onMaterialScheme}
                            labels={{ auto: 'Automático', light: 'Claro', dark: 'Oscuro' }}
                            theme={theme}
                            ariaLabel="Esquema de color Material Design"
                        />
                    </div>
                )}
            </ContentCard>
        </SectionContainer>

        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-100 fill-mode-both">
            <SectionHeader
                icon={<Monitor size={16} />}
                title="Temas visuales"
                subtitle={materialDesign
                    ? 'Material está activo: apágalo para cambiar de tema. El guardado no se toca.'
                    : `${totalThemes} temas disponibles`}
                badge={isPremium ? 'Destacado' : undefined}
                theme={theme}
            />

            {/* Sticky tabs */}
            <div
                className="sticky z-20 p-1.5 rounded-2xl border shadow-lg mb-4"
                style={{ top: 'var(--ev-settings-header-h, 0px)', backgroundColor: cardSurface(theme, 'F5'), borderColor: withAlpha(theme.border, '50') }}
            >
                <div {...tabs.tabListProps} aria-label="Categorías de temas" className="grid grid-cols-3 gap-1.5">
                    {(Object.keys(THEME_CATEGORIES) as ThemeCategory[]).map(cat => (
                        <button
                            key={cat}
                            type="button"
                            {...tabs.tabProps(cat)}
                            aria-label={`Categoría de temas ${cat}`}
                            onClick={() => setActiveTab(cat)}
                            className="min-w-0 min-h-[48px] py-2.5 px-2 rounded-xl text-xs font-extrabold break-words leading-tight text-center flex items-center justify-center transition-colors duration-200 relative overflow-hidden"
                            style={{
                                backgroundColor: activeTab === cat ? `${theme.accent}20` : 'transparent',
                                color: activeTab === cat ? readableAccentOnTint(theme, 0x20 / 255) : theme.sub
                            }}
                        >
                            {activeTab === cat && (
                                <div className="absolute inset-0 opacity-10" style={{ backgroundColor: theme.accent }} />
                            )}
                            <span className="relative z-10">{cat.charAt(0).toUpperCase() + cat.slice(1)}</span>
                            {activeTab === cat && (
                                <div
                                    className="absolute bottom-0 left-1/2 -translate-x-1/2 w-8 h-1 rounded-t-full"
                                    style={{ backgroundColor: theme.accent }}
                                />
                            )}
                        </button>
                    ))}
                </div>
            </div>

            <ContentCard theme={theme}>
                <div {...tabs.panelProps(activeTab)} className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {THEME_CATEGORIES[activeTab].map(t => {
                        const isActive = themeName === t;
                        const tConfig = THEMES[t];
                        return (
                            <button
                                key={t}
                                type="button"
                                disabled={materialDesign}
                                aria-pressed={isActive}
                                aria-label={`Tema ${tConfig.name}${isActive ? ' (guardado)' : ''}${materialDesign ? ' (Material activo: apágalo para cambiar)' : ''}`}
                                onClick={() => setThemeName(t)}
                                className={`md-no-fill relative group h-24 rounded-2xl border overflow-hidden transition-all duration-500 disabled:opacity-50 disabled:cursor-not-allowed ${
                                    isActive
                                        ? 'ring-2 ring-offset-2 ring-offset-black/50 scale-[1.02]'
                                        : 'hover:scale-[0.98]'
                                }`}
                                style={{
                                    background: tConfig.bg,
                                    borderColor: isActive ? tConfig.accent : 'rgba(255,255,255,0.1)',
                                    '--tw-ring-color': tConfig.accent
                                } as React.CSSProperties}
                            >
                                {/* Miniatura con tarjeta, acento y tinta del
                                    tema: los 8 temas oscuros eran rectángulos
                                    negros indistinguibles (auditoría en vivo). */}
                                <div
                                    className="absolute left-3 right-3 top-3 rounded-lg border p-2"
                                    style={{
                                        backgroundColor: cardSurface(tConfig, 'E6'),
                                        borderColor: tConfig.border,
                                    }}
                                    aria-hidden="true"
                                >
                                    <div className="h-1.5 w-3/5 rounded-full" style={{ backgroundColor: tConfig.accent }} />
                                    <div className="h-1.5 w-4/5 rounded-full mt-1.5 opacity-70" style={{ backgroundColor: tConfig.text }} />
                                    <div className="h-1.5 w-2/5 rounded-full mt-1.5 opacity-50" style={{ backgroundColor: tConfig.sub }} />
                                </div>
                                {isActive && (
                                    <div
                                        className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full border border-black/30"
                                        style={{ backgroundColor: tConfig.accent, boxShadow: `0 0 10px ${tConfig.accent}` }}
                                    />
                                )}
                                <div className="absolute bottom-2.5 left-3 right-3 text-left flex items-center justify-between gap-2">
                                    <p
                                        className="text-xs font-extrabold break-words leading-tight"
                                        style={{ color: inkOnBackground(tConfig, tConfig.text, 4.5, 'last') }}
                                    >
                                        {tConfig.name}
                                    </p>
                                    <div className="flex gap-1 shrink-0" aria-hidden="true">
                                        <div className="w-2.5 h-2.5 rounded-full border border-black/20" style={{ backgroundColor: tConfig.accent }} />
                                        <div className="w-2.5 h-2.5 rounded-full border border-black/20" style={{ backgroundColor: tConfig.sub }} />
                                    </div>
                                </div>
                            </button>
                        );
                    })}
                </div>
            </ContentCard>
        </SectionContainer>

        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-200 fill-mode-both">
            <SectionHeader
                icon={<Monitor size={16} />}
                title="Fuente general"
                subtitle="Para toda la interfaz; cada tema conserva la suya en títulos y cartas"
                theme={theme}
            />
            <ContentCard theme={theme}>
                <div role="radiogroup" aria-label="Fuente general de la interfaz" className="space-y-2">
                    {UI_FONTS.map(f => {
                        const isActive = uiFont === f.id;
                        return (
                            <button
                                key={f.id}
                                type="button"
                                role="radio"
                                aria-checked={isActive}
                                aria-label={`Fuente ${f.name}${isActive ? ' (activa)' : ''}`}
                                onClick={() => onUiFont(f.id)}
                                className="w-full min-h-[56px] text-left rounded-2xl border px-4 py-3 transition-colors duration-200"
                                style={{
                                    borderColor: isActive ? theme.accent : withAlpha(theme.border, '50'),
                                    backgroundColor: isActive ? `${theme.accent}14` : 'transparent',
                                    color: theme.text,
                                }}
                            >
                                <span className="flex items-baseline justify-between gap-3">
                                    <span className="text-base font-extrabold leading-tight" style={{ fontFamily: f.stack }}>
                                        {f.name}
                                    </span>
                                    {isActive && (
                                        <span className="text-[11px] font-extrabold shrink-0" style={{ color: readableAccent(theme) }}>
                                            Activa
                                        </span>
                                    )}
                                </span>
                                <span className="block text-sm leading-snug mt-0.5" style={{ fontFamily: f.stack, color: theme.sub }}>
                                    Todos saben la palabra. Menos uno.
                                </span>
                                <span className="block text-[11px] leading-snug mt-0.5" style={{ color: theme.sub }}>
                                    {f.hint}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </ContentCard>
        </SectionContainer>
        </>
    );
};
