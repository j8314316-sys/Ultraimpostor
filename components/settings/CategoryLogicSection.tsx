import React from 'react';
import { Filter, Star, Repeat, Compass, AlertTriangle } from 'lucide-react';
import { ThemeConfig, GameState } from '../../types';
import {
    SectionContainer, SectionHeader, ContentCard,
    SettingRow, PremiumToggle, SegmentedControl, ConfirmToggle
} from './SettingsComponents';
import { REPETITION_LABELS, matchesSearch, SECTION_KEYWORDS } from './settingsUtils';
import { CATEGORY_ID_SET } from '../../categories';

interface Props {
    gameState: GameState;
    theme: ThemeConfig;
    onUpdateSettings: (s: Partial<GameState['settings']>) => void;
}

export const CategoryLogicSection: React.FC<Props & { searchQuery?: string }> = ({ gameState, theme, onUpdateSettings, searchQuery = '' }) => {
    if (!matchesSearch(searchQuery, SECTION_KEYWORDS.categorias)) return null;

    const { settings } = gameState;
    const selectedCount = settings.selectedCategories.length;
    const totalCategories = CATEGORY_ID_SET.size;
    // Selección manual efectiva: ni vacía (= todas) ni todas marcadas,
    // y al menos 2 para que evitar/rotar tenga sentido.
    const hasManualSelection = selectedCount >= 2 && selectedCount < totalCategories;
    const hasAnySelection = selectedCount > 0 && selectedCount < totalCategories;
    const antiRepetitionInactive =
        settings.categoryRepetitionAvoidance !== 'none' && !hasManualSelection;
    const rotationInactive = !!settings.rotationMode && !hasAnySelection;

    const warningBox = (text: string) => (
        <div
            role="status"
            className="flex items-start gap-2 px-3 py-2.5 rounded-xl border text-[10px] leading-snug font-medium"
            style={{
                borderColor: 'rgba(245,158,11,0.35)',
                backgroundColor: 'rgba(245,158,11,0.08)',
                color: theme.text,
            }}
        >
            <AlertTriangle size={13} className="shrink-0 mt-0.5" style={{ color: '#f59e0b' }} />
            <span>{text}</span>
        </div>
    );

    return (
        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-100 fill-mode-both">
        <SectionHeader
            icon={<Filter size={16} />}
            title="Lógica de Categorías"
            subtitle="Distribución y repetición"
            theme={theme}
        />

        <ContentCard theme={theme} variant="solid">
            <div
                className="p-4 rounded-2xl mb-5 border"
                style={{ backgroundColor: `${theme.accent}05`, borderColor: `${theme.accent}20` }}
            >
                <div className="mb-3">
                    <span className="text-sm font-bold block mb-1" style={{ color: theme.text }}>
                        Control Anti-Repetición
                    </span>
                    <span className="text-[10px] opacity-60 leading-snug block" style={{ color: theme.sub }}>
                        Solo actúa dentro de una selección manual de categorías
                        (de 2 a {totalCategories - 1}). Sin selección manual —o con
                        todas marcadas— manda el enfriamiento automático y este
                        ajuste no se aplica.
                        {hasManualSelection
                            ? ` Ahora: selección manual de ${selectedCount} categorías.`
                            : ` Ahora: ${selectedCount === 0 ? 'sin selección (todas)' : `${selectedCount} seleccionada${selectedCount === 1 ? '' : 's'}`}.`}
                    </span>
                </div>
                <SegmentedControl
                    options={['none', 'soft', 'medium', 'hard'] as const}
                    value={settings.categoryRepetitionAvoidance}
                    onChange={v => onUpdateSettings({ categoryRepetitionAvoidance: v })}
                    labels={REPETITION_LABELS}
                    ariaLabel="Control anti-repetición"
                    theme={theme}
                />
                {antiRepetitionInactive && (
                    <div className="mt-3">
                        {warningBox('Este nivel no está actuando: elige una selección manual de categorías para que se aplique.')}
                    </div>
                )}
            </div>

            <div className="space-y-0">
                <SettingRow
                    icon={<Star size={14} />}
                    iconColor="#eab308"
                    title="Boost de Rareza"
                    subtitle="Prioriza las categorías menos usadas al sortear la categoría de la ronda"
                    action={
                        <PremiumToggle
                            active={settings.rareCategoryBoost}
                            onClick={() => onUpdateSettings({ rareCategoryBoost: !settings.rareCategoryBoost })}
                            theme={theme}
                        />
                    }
                    theme={theme}
                />
                <SettingRow
                    icon={<Repeat size={14} />}
                    title="Modo Rotación"
                    subtitle="Recorre tu selección manual en orden estricto, una categoría por ronda. Sin selección manual no actúa. Excluye al Modo Explorador."
                    action={
                        <ConfirmToggle
                            active={!!settings.rotationMode}
                            hapticEnabled={settings.hapticFeedback}
                            onClick={() => onUpdateSettings(
                                settings.rotationMode
                                    ? { rotationMode: false }
                                    : { rotationMode: true, explorerMode: false }
                            )}
                            theme={theme}
                        />
                    }
                    theme={theme}
                />
                <SettingRow
                    icon={<Compass size={14} />}
                    iconColor="#10b981"
                    title="Modo Explorador"
                    subtitle="No repite categoría hasta agotar el mazo: tu selección manual, o todas si no seleccionas ninguna. Excluye al Modo Rotación."
                    action={
                        <ConfirmToggle
                            active={!!settings.explorerMode}
                            hapticEnabled={settings.hapticFeedback}
                            onClick={() => onUpdateSettings(
                                settings.explorerMode
                                    ? { explorerMode: false }
                                    : { explorerMode: true, rotationMode: false }
                            )}
                            theme={theme}
                        />
                    }
                    theme={theme}
                    noBorder
                />
            </div>

            {rotationInactive && (
                <div className="mt-4">
                    {warningBox('Rotación está activada pero no actúa: no hay selección manual de categorías. Elige categorías en la pestaña Categorías o apaga Rotación.')}
                </div>
            )}
        </ContentCard>
    </SectionContainer>
    );
};
