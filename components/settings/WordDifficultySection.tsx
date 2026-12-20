import React from 'react';
import { Gauge } from 'lucide-react';
import { ThemeConfig, GameState } from '../../types';
import {
    SectionContainer, SectionHeader, ContentCard, SegmentedControl
} from './SettingsComponents';
import { matchesSearch, SECTION_KEYWORDS } from './settingsUtils';

/**
 * Dificultad de la palabra (Jose, 2026-12-19). Cada palabra está
 * clasificada como fácil, normal o difícil dentro de su categoría.
 * Normal es el juego de siempre, sin ponderar, y el defecto de
 * fábrica; Fácil/Difícil piden su tercio; Automático va cambiando
 * el objetivo a lo largo de las rondas. Los presets de experiencia
 * no lo gobiernan: es decisión de mesa y se queda como lo deje Jose.
 * El nivel de la ronda no se anuncia en carta ni en resultados.
 */
const DESCRIPTIONS: Record<string, string> = {
    easy: 'Palabras del tercio fácil de su categoría: vocabulario común, fácil de disimular y de adivinar. Para mesas nuevas o rondas de calentamiento.',
    normal: 'Como siempre: cualquier palabra de las categorías elegidas, sin ponderar. Es el ajuste de fábrica.',
    hard: 'Palabras del tercio difícil de su categoría: más específicas y periféricas, cuestan más de disimular y de fijar. Para mesas que ya se conocen el juego.',
    auto: 'La app va cambiando el objetivo ronda a ronda: empieza suave, aprieta poco a poco según avanza la noche y nunca se queda clavada en un extremo. No sabe quién ganó: solo cuenta rondas, mesa y protocolos activos.',
};

export const WordDifficultySection: React.FC<{
    gameState: GameState;
    theme: ThemeConfig;
    onUpdateSettings: (s: Partial<GameState['settings']>) => void;
    searchQuery?: string;
}> = ({ gameState, theme, onUpdateSettings, searchQuery = '' }) => {
    if (!matchesSearch(searchQuery, SECTION_KEYWORDS.dificultad)) return null;

    const value = gameState.settings.wordDifficulty ?? 'normal';

    return (
        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-100 fill-mode-both">
            <SectionHeader
                icon={<Gauge size={16} />}
                title="Dificultad de la palabra"
                subtitle="Para el impostor"
                theme={theme}
            />
            <ContentCard theme={theme}>
                <div
                    className="p-4 rounded-2xl border"
                    style={{ backgroundColor: `${theme.accent}05`, borderColor: `${theme.accent}20` }}
                >
                    <div className="mb-3">
                        <span className="text-sm font-bold block mb-1" style={{ color: theme.text }}>
                            Qué palabra sale
                        </span>
                        <span className="text-[11px] leading-snug block" style={{ color: theme.sub }}>
                            {DESCRIPTIONS[value]}
                        </span>
                    </div>
                    <SegmentedControl
                        options={['easy', 'normal', 'hard', 'auto'] as const}
                        value={value}
                        onChange={v => onUpdateSettings({ wordDifficulty: v })}
                        labels={{
                            easy: 'Fácil',
                            normal: 'Normal',
                            hard: 'Difícil',
                            auto: 'Automático',
                        }}
                        ariaLabel="Dificultad de la palabra para el impostor"
                        wrap
                        theme={theme}
                    />
                    <p className="text-[11px] leading-snug mt-3" style={{ color: theme.sub }}>
                        La dificultad se mide dentro de cada categoría que juguéis:
                        «difícil» en Objetos no es lo mismo que en Filosofía. No es un
                        filtro cerrado: el nivel pedido sale casi siempre, pero la
                        anti-repetición sigue mandando: el nivel no hace repetir
                        palabras mientras queden sin usar en la categoría. El nivel de cada ronda no se anuncia en la carta
                        ni en resultados.
                    </p>
                </div>
            </ContentCard>
        </SectionContainer>
    );
};
