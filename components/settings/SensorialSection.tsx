import React, { Suspense, lazy, useState } from 'react';
import { Cpu, Layers, Sparkles, Smartphone, Volume2, VolumeX } from 'lucide-react';
import { ThemeConfig, GameState } from '../../types';
import {
    SectionContainer, SectionHeader, ContentCard,
    SettingRow, PremiumToggle, AudioWaveform, SegmentedControl
} from './SettingsComponents';
import {
    SHUFFLE_ANIMATION_IDS, SHUFFLE_ANIMATION_THEMES,
    sanitizeShuffleAnimation, ShuffleAnimationId,
} from '../../utils/shuffleAnimation';
import {
    STARTER_ANIMATION_IDS, STARTER_ANIMATION_THEMES,
    sanitizeStarterAnimation, StarterAnimationId,
} from '../../utils/starterAnimation';
import { StarterName } from '../StarterName';

const ShufflePassScene = lazy(() =>
    import('../ShufflePassScene').then(m => ({ default: m.ShufflePassScene }))
);
import { matchesSearch, SECTION_KEYWORDS } from './settingsUtils';
import { withAlpha, readableAccent } from '../../utils/color';

interface Props {
    gameState: GameState;
    theme: ThemeConfig;
    volume?: number;
    setVolume?: (v: number) => void;
    onUpdateSettings: (s: Partial<GameState['settings']>) => void;
}

export const SensorialSection: React.FC<Props & { searchQuery?: string }> = ({
    gameState, theme, volume, setVolume, onUpdateSettings, searchQuery = ''
}) => {
    const [previewOpen, setPreviewOpen] = useState(false);
    const [starterPreviewKey, setStarterPreviewKey] = useState(0);
    if (!matchesSearch(searchQuery, SECTION_KEYWORDS.sensorial)) return null;
    // shuffleEnabled es el espejo que apagan el modo ligero y los
    // presets: si está apagado, el selector enseña «Sin animación»
    // aunque el tema elegido siga guardado para cuando vuelva.
    const shuffleAnimation = gameState.settings.shuffleEnabled
        ? sanitizeShuffleAnimation(
            gameState.settings.shuffleAnimation, gameState.settings.shuffleEnabled
        )
        : 'none';
    const shuffleTheme = SHUFFLE_ANIMATION_THEMES.find(t => t.id === shuffleAnimation);
    const starterAnimation = sanitizeStarterAnimation(gameState.settings.starterAnimation);
    const starterTheme = STARTER_ANIMATION_THEMES.find(t => t.id === starterAnimation);
    const chooseShuffleAnimation = (id: ShuffleAnimationId) => {
        // Se aplica a la ronda siguiente: la escena en curso (si la
        // hubiera) conserva el tema con el que empezó.
        onUpdateSettings({ shuffleAnimation: id, shuffleEnabled: id !== 'none' });
    };

    return (
        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-100 fill-mode-both">
        <SectionHeader
            icon={<Cpu size={16} />}
            title="Sonido y efectos"
            subtitle="Audio, efectos y respuesta táctil"
            theme={theme}
        />

        <ContentCard theme={theme}>
            {/* Audio master */}
            {setVolume && volume !== undefined && (
                <div
                    className="p-4 rounded-2xl mb-5 border"
                    style={{ backgroundColor: `${theme.accent}08`, borderColor: `${theme.accent}30` }}
                >
                    <div className="flex justify-between items-center mb-4">
                        <div className="flex items-center gap-3">
                            <div
                                className="w-11 h-11 rounded-xl flex items-center justify-center"
                                style={{
                                    backgroundColor: gameState.settings.soundEnabled
                                        ? `${theme.accent}20`
                                        : withAlpha(theme.border, '50'),
                                    color: gameState.settings.soundEnabled ? readableAccent(theme) : theme.sub
                                }}
                            >
                                {gameState.settings.soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
                            </div>
                            <div>
                                <span className="text-sm font-bold block" style={{ color: theme.text }}>Sonido y ambiente</span>
                                <span className="text-[11px] font-mono" style={{ color: theme.sub }}>
                                    Ambiente generado y efectos neutros · {Math.round(volume * 100)} %
                                </span>
                            </div>
                        </div>
                        <PremiumToggle
                            label="Sonido y ambiente"
                            active={gameState.settings.soundEnabled}
                            onClick={() => onUpdateSettings({ soundEnabled: !gameState.settings.soundEnabled })}
                            theme={theme}
                        />
                    </div>

                    {gameState.settings.soundEnabled && (
                        <div className="animate-in slide-in-from-top-2 fade-in duration-300">
                            <AudioWaveform volume={volume} onChange={setVolume} theme={theme} />
                        </div>
                    )}
                </div>
            )}

            <div className="space-y-0">
                <div className="py-3 border-b" style={{ borderColor: withAlpha(theme.border, '40') }}>
                    <div className="flex items-center gap-3 mb-2">
                        <span style={{ color: readableAccent(theme) }}><Layers size={16} /></span>
                        <div className="min-w-0">
                            <span className="text-sm font-bold block" style={{ color: theme.text }}>
                                Animación de reparto
                            </span>
                            <span className="text-[11px] block" style={{ color: theme.sub }}>
                                {shuffleTheme
                                    ? `${shuffleTheme.label}: ${shuffleTheme.description}`
                                    : 'Sin animación: se va directo a la puerta de pase.'}
                                {' '}Solo visual, se aplica a la ronda siguiente y el orden de paso es siempre el del menú principal.
                            </span>
                        </div>
                    </div>
                    <SegmentedControl
                        options={SHUFFLE_ANIMATION_IDS}
                        value={shuffleAnimation}
                        onChange={chooseShuffleAnimation}
                        labels={{
                            sealed: 'Sobre', orbit: 'Órbita', illusionist: 'Ilusionista',
                            dossier: 'Expediente', none: 'Sin animación',
                        }}
                        theme={theme}
                        ariaLabel="Animación de reparto"
                        wrap
                    />
                    {shuffleTheme && (
                        <button
                            type="button"
                            onClick={() => setPreviewOpen(true)}
                            className="ev-btn ev-btn-ghost min-h-[44px] px-4 mt-2 border text-xs"
                            style={{ borderColor: theme.border, color: theme.text }}
                        >
                            Previsualizar con un nombre de prueba
                        </button>
                    )}
                </div>
                {previewOpen && shuffleTheme && (
                    <Suspense fallback={null}>
                        <ShufflePassScene
                            playerName="Agente de prueba"
                            theme={theme}
                            variant={shuffleTheme.id}
                            confirmEnabled
                            onConfirm={() => setPreviewOpen(false)}
                        />
                    </Suspense>
                )}
                <div className="py-3 border-b" style={{ borderColor: withAlpha(theme.border, '40') }}>
                    <div className="flex items-center gap-3 mb-2">
                        <span style={{ color: readableAccent(theme) }}><Sparkles size={16} /></span>
                        <div className="min-w-0">
                            <span className="text-sm font-bold block" style={{ color: theme.text }}>
                                Animación de «Puede empezar»
                            </span>
                            <span className="text-[11px] block" style={{ color: theme.sub }}>
                                {starterTheme
                                    ? `${starterTheme.label}: ${starterTheme.description}`
                                    : 'Sin animación: el nombre aparece como siempre.'}
                                {' '}Dura lo mismo salga quien salga y se salta tocando el nombre.
                            </span>
                        </div>
                    </div>
                    <SegmentedControl
                        options={STARTER_ANIMATION_IDS}
                        value={starterAnimation}
                        onChange={(id: StarterAnimationId) => onUpdateSettings({ starterAnimation: id })}
                        labels={{
                            veil: 'Velo', spotlight: 'Foco', seal: 'Sello', none: 'Sin animación',
                        }}
                        theme={theme}
                        ariaLabel="Animación de Puede empezar"
                        wrap
                    />
                    {starterTheme && (
                        <>
                            <button
                                type="button"
                                onClick={() => setStarterPreviewKey(k => k + 1)}
                                className="ev-btn ev-btn-ghost min-h-[44px] px-4 mt-2 border text-xs"
                                style={{ borderColor: theme.border, color: theme.text }}
                            >
                                Previsualizar con un nombre de prueba
                            </button>
                            <div className="mt-3 px-2 py-4 rounded-2xl border" style={{ borderColor: withAlpha(theme.border, '40') }}>
                                <p className="ev-eyebrow mb-2 text-center" style={{ color: readableAccent(theme) }}>Puede empezar</p>
                                <StarterName
                                    key={`${starterTheme.id}-${starterPreviewKey}`}
                                    name="Agente de prueba"
                                    tableNames={['Ana', 'Luis', 'Marta', 'Agente de prueba', 'Pablo']}
                                    theme={theme}
                                    variant={starterTheme.id}
                                />
                            </div>
                        </>
                    )}
                </div>
                <SettingRow
                    icon={<Sparkles size={16} />}
                    title="Efectos de impostor"
                    subtitle={gameState.settings.discreetRevealMode
                        ? 'Partículas solo en la carta del impostor. Requiere modo discreto apagado: ahora no se aplica y el ajuste queda guardado.'
                        : 'Partículas solo en la carta del impostor. Requiere modo discreto apagado (ahora lo está).'}
                    action={
                        <PremiumToggle
                            active={gameState.settings.impostorEffects}
                            disabled={!!gameState.settings.discreetRevealMode}
                            onClick={() => onUpdateSettings({ impostorEffects: !gameState.settings.impostorEffects })}
                            theme={theme}
                        />
                    }
                    theme={theme}
                />
                <SettingRow
                    icon={<Smartphone size={16} />}
                    title="Puerta de paso (pasar el móvil)"
                    subtitle="Pantalla neutra entre jugadores. La primera carta siempre pide confirmar quién tiene el móvil, aunque esté apagada"
                    action={
                        <PremiumToggle
                            active={gameState.settings.passPhoneMode}
                            onClick={() => onUpdateSettings({ passPhoneMode: !gameState.settings.passPhoneMode })}
                            theme={theme}
                        />
                    }
                    theme={theme}
                    noBorder
                />
            </div>
        </ContentCard>
    </SectionContainer>
    );
};
