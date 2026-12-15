import React from 'react';
import { Brain, Zap } from 'lucide-react';
import { ThemeConfig, GameState, MemoryDifficulty, MemoryTimeMultiplier } from '../../types';
import { getMemoryConfigForDifficulty } from '../../utils/memoryWordGenerator';
import { MEMORY_TIME_MULTIPLIERS, effectiveMemorySeconds } from '../../utils/memoryTime';
import { SectionContainer, SectionHeader, ContentCard } from './SettingsComponents';
import { DIFFICULTY_LABELS, matchesSearch, SECTION_KEYWORDS } from './settingsUtils';
import { withAlpha, alertTextColor, readableAccent } from '../../utils/color';

interface Props {
    gameState: GameState;
    theme: ThemeConfig;
    onUpdateSettings: (s: Partial<GameState['settings']>) => void;
}

const DIFFICULTY_OPTIONS = ['easy', 'normal', 'hard', 'extreme'] as const;

export const MemorySection: React.FC<Props & { searchQuery?: string }> = ({ gameState, theme, onUpdateSettings, searchQuery = '' }) => {
    if (!matchesSearch(searchQuery, SECTION_KEYWORDS.memoria)) return null;

    const { memoryModeConfig } = gameState.settings;

    const handleDifficultyChange = (difficulty: MemoryDifficulty) => {
        const config = getMemoryConfigForDifficulty(difficulty);
        onUpdateSettings({
            memoryModeConfig: { ...memoryModeConfig, difficulty, ...config }
        });
    };

    if (!memoryModeConfig.enabled) {
        // Sin buscar, la sección no estorba; buscando «memoria» se
        // explica dónde se enciende en vez de no mostrar nada.
        if (!searchQuery) return null;
        return (
            <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-100 fill-mode-both">
                <SectionHeader
                    icon={<Brain size={16} />}
                    title="Configuración de memoria"
                    subtitle="Ajustes de dificultad"
                    theme={theme}
                />
                <ContentCard theme={theme} variant="glass">
                    <p className="text-xs leading-relaxed" style={{ color: theme.sub }}>
                        El modo Memoria está apagado. Actívalo en Protocolos y
                        aquí podrás elegir su dificultad.
                    </p>
                </ContentCard>
            </SectionContainer>
        );
    }

    return (
        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-100 fill-mode-both">
            <SectionHeader
                icon={<Brain size={16} />}
                title="Configuración de memoria"
                subtitle="Ajustes de dificultad"
                badge="ACTIVO"
                theme={theme}
            />

            <ContentCard theme={theme} variant="glass">
                <div className="space-y-5">
                    <div>
                        <span className="text-xs font-bold block mb-3" style={{ color: theme.text }}>
                            Nivel de Dificultad
                        </span>
                        {/* Custom segmented for difficulty — extreme gets red color */}
                        <div
                            className="grid grid-cols-4 gap-2 p-1.5 rounded-xl border"
                            style={{ backgroundColor: withAlpha(theme.bg, '40'), borderColor: withAlpha(theme.border, '40') }}
                        >
                            {DIFFICULTY_OPTIONS.map(d => {
                                const isActive = memoryModeConfig.difficulty === d;
                                const isExtreme = d === 'extreme';
                                return (
                                    <button
                                        key={d}
                                        type="button"
                                        aria-pressed={isActive}
                                        aria-label={`Dificultad de memoria: ${DIFFICULTY_LABELS[d]}${isActive ? ' (activa)' : ''}`}
                                        onClick={() => handleDifficultyChange(d)}
                                        className="min-h-[44px] py-2.5 px-1 rounded-lg text-[11px] font-extrabold break-words transition-all duration-200"
                                        style={{
                                            backgroundColor: isActive
                                                ? isExtreme ? '#dc262660' : `${theme.accent}25`
                                                : 'transparent',
                                            color: isActive
                                                ? isExtreme ? alertTextColor(theme.text, 'error') : readableAccent(theme)
                                                : theme.sub
                                        }}
                                    >
                                        {DIFFICULTY_LABELS[d]}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div>
                        <span className="text-xs font-bold block mb-1" style={{ color: theme.text }}>
                            Tiempo extra para leer
                        </span>
                        <p className="text-[11px] leading-relaxed mb-3" style={{ color: theme.sub }}>
                            Multiplica los segundos de la dificultad, para quien
                            lee más despacio o usa lector de pantalla. No se
                            pierde al cambiar de dificultad ni al aplicar un preset.
                        </p>
                        <div
                            className="grid grid-cols-3 gap-2 p-1.5 rounded-xl border"
                            style={{ backgroundColor: withAlpha(theme.bg, '40'), borderColor: withAlpha(theme.border, '40') }}
                        >
                            {MEMORY_TIME_MULTIPLIERS.map((multiplier: MemoryTimeMultiplier) => {
                                const isActive = memoryModeConfig.timeMultiplier === multiplier;
                                const label = multiplier === 1 ? '×1' : multiplier === 1.5 ? '×1,5' : '×2';
                                const seconds = effectiveMemorySeconds({ ...memoryModeConfig, timeMultiplier: multiplier });
                                return (
                                    <button
                                        key={multiplier}
                                        type="button"
                                        aria-pressed={isActive}
                                        aria-label={`Tiempo extra de memoria: ${label}, ${seconds} segundos${isActive ? ' (activo)' : ''}`}
                                        onClick={() => onUpdateSettings({
                                            memoryModeConfig: { ...memoryModeConfig, timeMultiplier: multiplier }
                                        })}
                                        className="min-h-[44px] py-2.5 px-1 rounded-lg text-[11px] font-extrabold break-words transition-all duration-200"
                                        style={{
                                            backgroundColor: isActive ? `${theme.accent}25` : 'transparent',
                                            color: isActive ? readableAccent(theme) : theme.sub
                                        }}
                                    >
                                        {label} · {seconds}s
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Stats grid */}
                    <div className="grid grid-cols-3 gap-3">
                        {[
                            { icon: '⏱️', val: `${effectiveMemorySeconds(memoryModeConfig)}s`, lbl: 'Tiempo' },
                            { icon: '📝', val: memoryModeConfig.wordCount, lbl: 'Palabras' },
                            { icon: '💡', val: `${Math.round(memoryModeConfig.highlightIntensity * 100)} %`, lbl: 'Pista Visual' }
                        ].map((stat, i) => (
                            <div
                                key={i}
                                className="p-4 rounded-2xl border text-center"
                                style={{ backgroundColor: `${theme.accent}08`, borderColor: withAlpha(theme.border, '40') }}
                            >
                                <div className="text-lg mb-1">{stat.icon}</div>
                                <p className="text-xl font-black mb-1" style={{ color: readableAccent(theme) }}>{stat.val}</p>
                                <p className="text-[11px] font-bold" style={{ color: theme.sub }}>{stat.lbl}</p>
                            </div>
                        ))}
                    </div>

                    {memoryModeConfig.difficulty === 'extreme' && (
                        <div
                            className="flex items-start gap-3 p-4 rounded-2xl border animate-in fade-in zoom-in duration-300"
                            style={{ backgroundColor: 'rgba(220,38,38,0.1)', borderColor: 'rgba(220,38,38,0.3)' }}
                        >
                            <Zap size={16} className="shrink-0 mt-0.5" style={{ color: alertTextColor(theme.text, 'error') }} />
                            <p className="text-[10px] font-bold leading-relaxed" style={{ color: alertTextColor(theme.text, 'error') }}>
                                Modo extremo sin ayuda visual. Deberás confiar en tu memoria y contexto para identificar la palabra correcta.
                            </p>
                        </div>
                    )}
                </div>
            </ContentCard>
        </SectionContainer>
    );
};
