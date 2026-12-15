import React from 'react';
import { readableAccent } from '../../utils/color';
import { Beer, Gauge, Megaphone, MessageSquare, Sparkles, Volume2 } from 'lucide-react';
import { GameState, PartyIntensitySetting, PartyMessageFrequency, ThemeConfig } from '../../types';
import { PARTY_INTENSITY_LABELS, partyRolesForTable, PARTY_ROLE_INFO } from '../../utils/partyLogic';
import { SectionContainer, SectionHeader, ContentCard, SettingRow, PremiumToggle, SegmentedControl } from './SettingsComponents';
import { matchesSearch, SECTION_KEYWORDS } from './settingsUtils';

interface Props {
    gameState: GameState;
    theme: ThemeConfig;
    onUpdateSettings: (s: Partial<GameState['settings']>) => void;
    searchQuery?: string;
}

const INTENSITY_OPTIONS: PartyIntensitySetting[] = ['auto', 'aperitivo', 'hora_punta', 'after_hours', 'resaca'];
const FREQUENCY_OPTIONS: PartyMessageFrequency[] = ['off', 'low', 'normal', 'high'];

/**
 * Ajustes del modo Fiesta (fases 2-3): intensidad, frecuencia de
 * mensajes, sin alcohol, voz y altavoz. La bebida sigue siendo
 * opt-in: estos ajustes no activan Fiesta por sí solos.
 */
export const PartySection: React.FC<Props> = ({ gameState, theme, onUpdateSettings, searchQuery = '' }) => {
    if (!matchesSearch(searchQuery, SECTION_KEYWORDS.fiesta)) return null;

    const settings = gameState.settings;
    // Sin duplicados en la lista: con 16+ hay dos Bufones y se dice
    // «Bufón ×2», no «Bufón, Bufón».
    const roleCounts = new Map<string, number>();
    for (const role of partyRolesForTable(gameState.players.length)) {
        const name = PARTY_ROLE_INFO[role].name;
        roleCounts.set(name, (roleCounts.get(name) ?? 0) + 1);
    }
    const roles = [...roleCounts.entries()]
        .map(([name, count]) => count > 1 ? `${name} ×${count}` : name);

    return (
        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-100 fill-mode-both">
            <SectionHeader
                icon={<Beer size={16} />}
                title="Modo Fiesta"
                subtitle="Roles sociales, retos e intensidad de la noche"
                badge={settings.partyMode ? 'Activo' : undefined}
                theme={theme}
            />
            <ContentCard theme={theme}>
                {!settings.partyMode && (
                    <p className="text-xs leading-relaxed mb-2" style={{ color: theme.sub }}>
                        {`El modo Fiesta está apagado. Actívalo en Protocolos si la mesa quiere; estos ajustes se aplicarán cuando lo enciendas. Con ${gameState.players.length} jugador${gameState.players.length === 1 ? '' : 'es'} entrarían: ${roles.join(', ')}.`}
                    </p>
                )}
                <div className="space-y-5">
                    <div>
                        <span className="text-xs font-bold flex items-center gap-2 mb-1" style={{ color: theme.text }}>
                            <Gauge size={14} style={{ color: readableAccent(theme) }} aria-hidden="true" />
                            Intensidad de la noche
                        </span>
                        <p className="text-[11px] leading-relaxed mb-3" style={{ color: theme.sub }}>
                            Automática sube con las rondas Fiesta de la sesión (Aperitivo → Hora punta →
                            After hours) y solo sugiere Resaca de madrugada si la sesión ya va larga.
                            En manual manda tu elección, sea la hora que sea.
                        </p>
                        <SegmentedControl
                            options={INTENSITY_OPTIONS}
                            value={settings.partyIntensity ?? 'auto'}
                            onChange={(v) => onUpdateSettings({ partyIntensity: v })}
                            labels={{ auto: 'Automática', ...PARTY_INTENSITY_LABELS }}
                            theme={theme}
                            ariaLabel="Intensidad del modo Fiesta"
                            wrap
                        />
                    </div>
                    <div>
                        <span className="text-xs font-bold flex items-center gap-2 mb-1" style={{ color: theme.text }}>
                            <MessageSquare size={14} style={{ color: readableAccent(theme) }} aria-hidden="true" />
                            Frecuencia de mensajes
                        </span>
                        <p className="text-[11px] leading-relaxed mb-3" style={{ color: theme.sub }}>
                            Mensajes periódicos mientras estáis en la pantalla principal.
                            «Sin» apaga solo los periódicos; el brindis de cierre sigue saliendo.
                        </p>
                        <SegmentedControl
                            options={FREQUENCY_OPTIONS}
                            value={settings.partyMessageFrequency ?? 'normal'}
                            onChange={(v) => onUpdateSettings({ partyMessageFrequency: v })}
                            labels={{ off: 'Sin', low: 'Poca', normal: 'Normal', high: 'Mucha' }}
                            theme={theme}
                            ariaLabel="Frecuencia de mensajes de Fiesta"
                        />
                    </div>
                    <SettingRow
                        icon={<Sparkles size={16} />}
                        title="Sin alcohol"
                        subtitle="Retos sociales (mímica, confesiones ligeras, duelos y brindis con agua) en vez de retos de bebida."
                        theme={theme}
                        action={
                            <PremiumToggle
                                active={!!settings.partyAlcoholFree}
                                onClick={() => onUpdateSettings({ partyAlcoholFree: !settings.partyAlcoholFree })}
                                theme={theme}
                                hapticEnabled={settings.hapticFeedback}
                            />
                        }
                    />
                    <SettingRow
                        icon={<Volume2 size={16} />}
                        title="Voz de los mensajes"
                        subtitle="La app lee los mensajes de Fiesta en voz alta. Requiere también el sonido general activado."
                        theme={theme}
                        action={
                            <PremiumToggle
                                active={!!settings.partyVoiceEnabled}
                                onClick={() => onUpdateSettings({ partyVoiceEnabled: !settings.partyVoiceEnabled })}
                                theme={theme}
                                hapticEnabled={settings.hapticFeedback}
                            />
                        }
                    />
                    <SettingRow
                        icon={<Megaphone size={16} />}
                        title="Modo altavoz"
                        subtitle="Mensajes a pantalla grande para leerlos entre todos. Solo en pantalla principal y resultados, nunca tapando una carta."
                        theme={theme}
                        noBorder
                        action={
                            <PremiumToggle
                                active={!!settings.partySpeakerMode}
                                onClick={() => onUpdateSettings({ partySpeakerMode: !settings.partySpeakerMode })}
                                theme={theme}
                                hapticEnabled={settings.hapticFeedback}
                            />
                        }
                    />
                </div>
            </ContentCard>
        </SectionContainer>
    );
};
