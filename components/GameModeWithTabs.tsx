
import React, { useState, useEffect, memo } from 'react';
import { ThemeConfig } from '../types';
import { readableOn, readableAccent, alertTextColor } from '../utils/color';
import { Check } from 'lucide-react';
import { useTabList } from '../hooks/useTabList';

export interface GameModeItem {
    id: string;
    icon: React.ReactNode;
    name: string;
    description: string;
    isActive: boolean;
    isDisabled?: boolean;
    /** Motivo de inelegibilidad, visible en la tarjeta. */
    disabledReason?: string;
    isNew?: boolean;
}

interface Props {
    modes: GameModeItem[];
    theme: ThemeConfig;
    onModeToggle: (modeId: string) => void;
}

// Categorización por naturaleza (revisión Jose, 2026-12-19): qué
// cambia cada modo, no su antigüedad. Información = qué sabe cada
// quién (pistas y filtraciones); Roles = quién es cada quién en el
// reparto; Mesa = cómo se juega la ronda (ritmo, ambiente, caos).
// Dentro de cada grupo, primero lo que más se usa / lo que los
// demás necesitan (Pistas abre Información porque Oráculo, Sifón,
// Prisma y Vanguardia la requieren).
type TabId = 'info' | 'roles' | 'mesa';

const TABS: Record<TabId, { label: string; icon: string; hint: string; modeIds: string[] }> = {
    info: {
        label: 'Información',
        icon: '👁️',
        hint: 'Qué sabe cada quién: pistas y filtraciones.',
        modeIds: ['hint', 'oracle', 'prisma', 'prismaLite', 'sifon', 'vanguardia']
    },
    roles: {
        label: 'Roles',
        icon: '🎭',
        hint: 'Quién es cada quién en el reparto.',
        modeIds: ['architect', 'magistrado', 'nexus', 'renuncia']
    },
    mesa: {
        label: 'Mesa',
        icon: '🪑',
        hint: 'Cómo se juega la ronda: ritmo, ambiente y caos.',
        modeIds: ['memory', 'party', 'troll']
    }
};

// Pestañas guardadas de la categorización anterior: se traducen a
// su grupo nuevo más cercano en vez de perderse.
const LEGACY_TABS: Record<string, TabId> = {
    basic: 'info',
    protocols: 'roles',
    alliances: 'roles'
};

export const GameModeWithTabs: React.FC<Props> = memo(({ modes, theme, onModeToggle }) => {
    const [activeTab, setActiveTab] = useState<TabId>(() => {
        try {
            const saved = localStorage.getItem('impostor_active_mode_tab');
            if (saved && Object.keys(TABS).includes(saved)) return saved as TabId;
            if (saved && LEGACY_TABS[saved]) return LEGACY_TABS[saved];
            return 'info';
        } catch {
            return 'info';
        }
    });

    useEffect(() => {
        try {
            const stored = localStorage.getItem('impostor_active_mode_tab');
            // Pestaña guardada que esta versión no conoce (p. ej. de
            // una versión futura): se muestra la primera en memoria,
            // pero no se pisa el valor guardado al montar; solo lo
            // sustituye elegir otra pestaña de verdad.
            if (stored && !Object.keys(TABS).includes(stored) && !LEGACY_TABS[stored] &&
                activeTab === 'info') return;
            localStorage.setItem('impostor_active_mode_tab', activeTab);
        } catch { /* sin almacenamiento: la pestaña vale para esta sesión */ }
    }, [activeTab]);
    
    const currentModes = TABS[activeTab].modeIds
        .map(id => modes.find(mode => mode.id === id))
        .filter((mode): mode is GameModeItem => Boolean(mode));
    const tabs = useTabList(Object.keys(TABS) as TabId[], activeTab, setActiveTab);

    return (
        <div className="space-y-4 animate-in fade-in duration-300">
            {/* Tab Navigation: etiqueta de texto siempre visible,
                no solo emoji (en táctil no hay hover que la revele). */}
            <div {...tabs.tabListProps} aria-label="Grupos de modos" className="md-mode-tabs flex gap-2">
                {(Object.keys(TABS) as TabId[]).map(tabId => {
                    const tab = TABS[tabId];
                    const isActive = activeTab === tabId;
                    const activeCount = modes.filter(m =>
                        tab.modeIds.includes(m.id) && m.isActive
                    ).length;

                    return (
                        <button
                            key={tabId}
                            type="button"
                            {...tabs.tabProps(tabId)}
                            aria-label={`${tab.label}${activeCount > 0 ? `, ${activeCount} activos` : ''}`}
                            onClick={() => setActiveTab(tabId)}
                            className="ev-pressable relative min-h-[48px] flex-1 min-w-0 px-1.5 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border"
                            style={{
                                backgroundColor: isActive ? theme.accent : theme.cardBg,
                                borderColor: isActive ? theme.accent : theme.border,
                                color: isActive ? readableOn(theme.accent) : theme.sub,
                                boxShadow: isActive ? `0 4px 15px -5px ${theme.accent}50` : 'none'
                            }}
                        >
                            <span aria-hidden="true" className="text-base shrink-0">{tab.icon}</span>
                            <span className="whitespace-nowrap">{tab.label}</span>
                            {activeCount > 0 && (
                                <span
                                    aria-hidden="true"
                                    className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] rounded-full flex items-center justify-center text-[11px] font-black px-1 shrink-0"
                                    style={isActive
                                        ? { backgroundColor: readableOn(theme.accent), color: readableAccent(theme) }
                                        : { backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                                >
                                    {activeCount}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            <p className="text-xs text-center" style={{ color: theme.sub }}>
                {TABS[activeTab].hint}
            </p>

            {/* Mode Grid */}
            <div
                {...tabs.panelProps(activeTab)}
                className="grid grid-cols-2 gap-2.5"
                style={{
                    animationDelay: '100ms'
                }}
            >
                {currentModes.map((mode, index) => (
                    <ModeCard
                        key={mode.id}
                        mode={mode}
                        theme={theme}
                        onClick={() => onModeToggle(mode.id)}
                        index={index}
                    />
                ))}
            </div>
            <style>{`
                .no-scrollbar::-webkit-scrollbar { display: none; }
                .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
            `}</style>
        </div>
    );
});

const ModeCard: React.FC<{
    mode: GameModeItem;
    theme: ThemeConfig;
    onClick: () => void;
    index: number;
}> = ({ mode, theme, onClick, index }) => {
    const disabled = mode.isDisabled && !mode.isActive;
    return (
        <button
            type="button"
            aria-pressed={mode.isActive}
            aria-label={`${mode.name}: ${mode.description}${mode.disabledReason ? ` ${mode.disabledReason}` : ''}`}
            onClick={onClick}
            // Un modo activo siempre se puede apagar, aunque ahora sea
            // inelegible; el disabled solo bloquea encenderlo.
            disabled={disabled}
            className={`
                ev-inner ev-pressable relative p-3.5 border text-left
                flex flex-col h-full justify-start gap-2 min-h-[132px]
                ${mode.isActive ? 'ev-selected' : ''}
                ${disabled ? 'cursor-not-allowed' : ''}
                animate-in slide-in-from-bottom duration-300
            `}
            style={{
                backgroundColor: mode.isActive ? `${theme.accent}15` : theme.cardBg,
                borderColor: mode.isActive ? theme.accent : theme.border,
                // Anillo ev-selected en el acento del tema.
                '--ev-ring': theme.accent,
                animationDelay: `${index * 50}ms`
            } as React.CSSProperties}
        >
            <div className="flex justify-between items-start w-full">
                <div
                    aria-hidden="true"
                    className="text-xl"
                    style={{ color: mode.isActive ? readableAccent(theme) : theme.text }}
                >
                    {mode.icon}
                </div>

                {mode.isActive && (
                    <span
                        aria-hidden="true"
                        className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                        style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                    >
                        <Check size={12} strokeWidth={3.5} />
                    </span>
                )}
            </div>

            <div className="w-full">
                <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                    <span
                        className="text-sm font-extrabold break-words"
                        style={{ color: theme.text }}
                    >
                        {mode.name}
                    </span>
                    {mode.isNew && (
                        <span className="text-[11px] font-bold bg-red-700 text-white px-1.5 py-0.5 rounded-full shrink-0">
                            NUEVO
                        </span>
                    )}
                </div>
                {/* La descripción se lee siempre; el motivo de
                    inelegibilidad va debajo, a opacidad plena, sin
                    sustituirla ni atenuar la tarjeta. */}
                <p className="text-xs leading-snug" style={{ color: theme.sub }}>
                    {mode.description}
                </p>
                {mode.disabledReason && (
                    <p
                        className="text-xs font-bold leading-snug mt-1.5"
                        style={{ color: alertTextColor(theme.text, 'warning') }}
                    >
                        {mode.disabledReason}
                    </p>
                )}
            </div>
        </button>
    );
};
