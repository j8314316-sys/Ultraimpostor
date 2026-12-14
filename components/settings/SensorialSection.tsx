import React from 'react';
import { Cpu, Layers, Sparkles, Smartphone, Volume2, VolumeX } from 'lucide-react';
import { ThemeConfig, GameState } from '../../types';
import {
    SectionContainer, SectionHeader, ContentCard,
    SettingRow, PremiumToggle, AudioWaveform
} from './SettingsComponents';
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
    if (!matchesSearch(searchQuery, SECTION_KEYWORDS.sensorial)) return null;

    return (
        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-100 fill-mode-both">
        <SectionHeader
            icon={<Cpu size={16} />}
            title="Sonido y efectos"
            subtitle="Audio, efectos y respuesta táctil"
            theme={theme}
        />

        <ContentCard theme={theme} variant="solid">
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
                                <span className="text-[10px] font-mono" style={{ color: theme.sub }}>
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
                <SettingRow
                    icon={<Layers size={16} />}
                    title="Animación de barajado"
                    subtitle="Solo visual: el orden de paso es siempre el del menú principal"
                    action={
                        <PremiumToggle
                            active={gameState.settings.shuffleEnabled}
                            onClick={() => onUpdateSettings({ shuffleEnabled: !gameState.settings.shuffleEnabled })}
                            theme={theme}
                        />
                    }
                    theme={theme}
                />
                <SettingRow
                    icon={<Sparkles size={16} />}
                    title="Efectos de impostor"
                    subtitle={gameState.settings.discreetRevealMode
                        ? 'Partículas solo en la carta del impostor. Requiere Modo Discreto apagado: ahora no se aplica y el ajuste queda guardado.'
                        : 'Partículas solo en la carta del impostor. Requiere Modo Discreto apagado (ahora lo está).'}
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
