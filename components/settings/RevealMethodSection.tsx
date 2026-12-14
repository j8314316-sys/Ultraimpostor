import React from 'react';
import { readableAccent } from '../../utils/color';
import { MousePointer2, ChevronUp, Hand, Smartphone, Eye, EyeOff, Turtle, PersonStanding, Zap } from 'lucide-react';
import { ThemeConfig, GameState } from '../../types';
import {
    SectionContainer, SectionHeader, ContentCard,
    SettingRow, PremiumToggle, IconSegmentedControl
} from './SettingsComponents';
import { matchesSearch, SECTION_KEYWORDS } from './settingsUtils';

interface Props {
    gameState: GameState;
    theme: ThemeConfig;
    onUpdateSettings: (s: Partial<GameState['settings']>) => void;
    searchQuery?: string;
}

const REVEAL_METHODS = [
    {
        id: 'hold' as const,
        icon: <Hand size={24} />,
        title: 'Mantener',
        subtitle: 'Clásico táctil',
        badge: null
    },
    {
        id: 'swipe' as const,
        icon: <ChevronUp size={24} />,
        title: 'Deslizar',
        subtitle: 'Deslizar hacia arriba',
        badge: 'Nuevo'
    }
];

const SPEED_ICONS = {
    low: <Turtle size={16} />,
    medium: <PersonStanding size={16} />,
    high: <Zap size={16} />
};

export const RevealMethodSection: React.FC<Props> = ({ gameState, theme, onUpdateSettings, searchQuery = '' }) => {
    if (!matchesSearch(searchQuery, SECTION_KEYWORDS.revelacion)) return null;

    return (
        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-100 fill-mode-both">
            <SectionHeader
                icon={<MousePointer2 size={16} />}
                title="Método de revelación"
                subtitle="Cómo descubrir tu rol"
                theme={theme}
            />

            <div className="grid grid-cols-2 gap-3">
                {REVEAL_METHODS.map(method => {
                    const isActive = gameState.settings.revealMethod === method.id;
                    return (
                        <button
                            key={method.id}
                            type="button"
                            aria-pressed={isActive}
                            aria-label={`Método de revelación: ${method.title}${isActive ? ' (activo)' : ''}`}
                            onClick={() => onUpdateSettings({ revealMethod: method.id })}
                            className="relative p-5 rounded-2xl border transition-all duration-300 active:scale-[0.97] overflow-hidden group"
                            style={{
                                backgroundColor: isActive ? `${theme.accent}15` : theme.cardBg,
                                borderColor: isActive ? theme.accent : theme.border,
                                boxShadow: isActive ? `0 8px 24px -8px ${theme.accent}40` : 'none'
                            }}
                        >
                            {/* Active indicator dot */}
                            {isActive && (
                                <div
                                    className="absolute top-3 right-3 w-2.5 h-2.5 rounded-full"
                                    style={{ backgroundColor: theme.accent, boxShadow: `0 0 12px ${theme.accent}` }}
                                />
                            )}

                            {/* Badge */}
                            {method.badge && !isActive && (
                                <div
                                    className="absolute top-3 right-3 px-2 py-0.5 rounded-lg text-[11px] font-black"
                                    style={{ backgroundColor: `${theme.accent}30`, color: readableAccent(theme) }}
                                >
                                    {method.badge}
                                </div>
                            )}

                            <div className="mb-4 opacity-80" style={{ color: theme.text }}>{method.icon}</div>
                            <div className="text-left">
                                <p className="text-base font-bold mb-1" style={{ color: theme.text }}>{method.title}</p>
                                <p className="text-xs font-medium" style={{ color: theme.sub }}>
                                    {method.subtitle}
                                </p>
                            </div>
                        </button>
                    );
                })}
            </div>

            {/* Swipe options */}
            {gameState.settings.revealMethod === 'swipe' && (
                <ContentCard theme={theme} variant="glass">
                    <div className="animate-in fade-in zoom-in duration-300">
                        <div>
                            <span className="text-xs font-bold block mb-3" style={{ color: theme.text }}>
                                Sensibilidad de deslizamiento
                            </span>
                            <IconSegmentedControl
                                options={['low', 'medium', 'high'] as const}
                                value={gameState.settings.swipeSensitivity}
                                onChange={v => onUpdateSettings({ swipeSensitivity: v })}
                                icons={SPEED_ICONS}
                                labels={{ low: 'Baja', medium: 'Media', high: 'Alta' }}
                                ariaLabel="Sensibilidad de deslizamiento"
                                theme={theme}
                            />
                        </div>
                    </div>
                </ContentCard>
            )}

            {/* Hold speed */}
            {gameState.settings.revealMethod === 'hold' && (
                <ContentCard theme={theme} variant="glass">
                    <div className="animate-in fade-in zoom-in duration-300">
                        <span className="text-xs font-bold block mb-3" style={{ color: theme.text }}>
                            Velocidad de revelación
                        </span>
                        <IconSegmentedControl
                            options={['low', 'medium', 'high'] as const}
                            value={gameState.settings.holdRevealSpeed}
                            onChange={v => onUpdateSettings({ holdRevealSpeed: v })}
                            icons={SPEED_ICONS}
                            labels={{ low: 'Lenta', medium: 'Media', high: 'Rápida' }}
                            ariaLabel="Velocidad de revelación"
                            theme={theme}
                        />
                    </div>
                </ContentCard>
            )}

        {/* Feedback háptico — siempre visible, con cualquier método */}
        <ContentCard theme={theme} variant="glass">
            <SettingRow
                icon={<Smartphone size={14} />}
                title="Respuesta háptica"
                subtitle={gameState.settings.revealMethod === 'swipe'
                    ? 'Vibración al deslizar la carta'
                    : 'Vibración al mantener pulsada la carta'}
                action={
                    <PremiumToggle
                        active={gameState.settings.hapticFeedback}
                        onClick={() => onUpdateSettings({ hapticFeedback: !gameState.settings.hapticFeedback })}
                        theme={theme}
                    />
                }
                theme={theme}
                noBorder
            />
        </ContentCard>

        {/* Modo discreto — mismo color/vibración/efectos para todos los roles */}
        <ContentCard theme={theme} variant="glass">
            <SettingRow
                icon={<EyeOff size={14} />}
                title="Modo discreto"
                subtitle="Color, vibración y efectos idénticos para todos los roles al revelar. Apagarlo pide confirmación: la carta del impostor se distinguiría."
                action={
                    <PremiumToggle
                        active={gameState.settings.discreetRevealMode ?? true}
                        confirmBeforeTurningOff
                        confirmText="¿Apagar?"
                        hapticEnabled={gameState.settings.hapticFeedback}
                        onClick={() => onUpdateSettings({ discreetRevealMode: !(gameState.settings.discreetRevealMode ?? true) })}
                        theme={theme}
                    />
                }
                theme={theme}
                noBorder
            />
        </ContentCard>

        {/* Consulta de Rol — siempre visible, independiente del método */}
        <ContentCard theme={theme} variant="glass">
            <SettingRow
                icon={<Eye size={14} />}
                title="Consulta de rol"
                subtitle="Permite revisar la carta en resultados si alguien olvidó su rol"
                action={
                    <PremiumToggle
                        active={gameState.settings.allowReReveal ?? false}
                        onClick={() => onUpdateSettings({ allowReReveal: !(gameState.settings.allowReReveal ?? false) })}
                        theme={theme}
                    />
                }
                theme={theme}
                noBorder
            />
        </ContentCard>
    </SectionContainer>
    );
};
