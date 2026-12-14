
import React, { useState, useEffect, memo } from 'react';
import { ThemeConfig } from '../types';
import { readableOn, readableAccent, alertTextColor } from '../utils/color';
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

type TabId = 'basic' | 'protocols' | 'alliances';

const TABS: Record<TabId, { label: string; icon: string; modeIds: string[] }> = {
    basic: {
        label: 'Básicos',
        icon: '⚡',
        modeIds: ['hint', 'troll', 'party', 'memory']
    },
    protocols: {
        label: 'Protocolos',
        icon: '🛡️',
        modeIds: ['architect', 'magistrado', 'renuncia', 'sifon', 'prisma', 'prismaLite']
    },
    alliances: {
        label: 'Alianzas',
        icon: '🔗',
        modeIds: ['nexus', 'oracle', 'vanguardia']
    }
};

export const GameModeWithTabs: React.FC<Props> = memo(({ modes, theme, onModeToggle }) => {
    const [activeTab, setActiveTab] = useState<TabId>(() => {
        try {
            const saved = localStorage.getItem('impostor_active_mode_tab');
            // Validate that the saved tab actually exists in TABS
            return (saved && Object.keys(TABS).includes(saved)) ? (saved as TabId) : 'basic';
        } catch {
            return 'basic';
        }
    });

    useEffect(() => {
        try {
            const stored = localStorage.getItem('impostor_active_mode_tab');
            // Pestaña guardada que esta versión no conoce (p. ej. de
            // una versión futura): se muestra la primera en memoria,
            // pero no se pisa el valor guardado al montar; solo lo
            // sustituye elegir otra pestaña de verdad.
            if (stored && !Object.keys(TABS).includes(stored) &&
                activeTab === 'basic') return;
            localStorage.setItem('impostor_active_mode_tab', activeTab);
        } catch { /* sin almacenamiento: la pestaña vale para esta sesión */ }
    }, [activeTab]);
    
    const currentModes = modes.filter(mode =>
        TABS[activeTab].modeIds.includes(mode.id)
    );
    const tabs = useTabList(Object.keys(TABS) as TabId[], activeTab, setActiveTab);

    return (
        <div className="space-y-4 animate-in fade-in duration-300">
            {/* Tab Navigation */}
            <div {...tabs.tabListProps} aria-label="Grupos de modos" className="flex gap-2 overflow-x-auto pb-1 no-scrollbar -mx-1 px-1">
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
                            className={`
                                relative py-2.5 rounded-xl font-bold text-[10px] uppercase tracking-wider
                                transition-all duration-500 ease-[cubic-bezier(0.25,1,0.5,1)] active:scale-95
                                flex items-center justify-center shrink-0 overflow-hidden border
                                ${isActive ? 'px-5 flex-grow' : 'px-0 w-12'}
                            `}
                            style={{
                                backgroundColor: isActive ? theme.accent : theme.cardBg,
                                borderColor: isActive ? theme.accent : theme.border,
                                color: isActive ? readableOn(theme.accent) : theme.sub,
                                opacity: isActive ? 1 : 0.6,
                                boxShadow: isActive ? `0 4px 15px -5px ${theme.accent}50` : 'none'
                            }}
                        >
                            <span className="text-base relative z-10 transition-transform duration-300 group-hover:scale-110">{tab.icon}</span>
                            
                            <div className={`
                                overflow-hidden transition-all duration-500 ease-[cubic-bezier(0.25,1,0.5,1)] flex items-center
                                ${isActive ? 'max-w-[150px] opacity-100 ml-2' : 'max-w-0 opacity-0 ml-0'}
                            `}>
                                <span className="whitespace-nowrap">{tab.label}</span>
                            </div>

                            {activeCount > 0 && (
                                isActive ? (
                                    <div className={`
                                        ml-2 min-w-[18px] h-[18px] rounded-full flex items-center justify-center text-[9px] font-black px-1
                                        animate-in zoom-in duration-300
                                    `}
                                    style={{
                                        backgroundColor: readableOn(theme.accent),
                                        color: readableAccent(theme)
                                    }}>
                                        {activeCount}
                                    </div>
                                ) : (
                                    <div
                                        className="absolute top-2 right-2 w-2 h-2 rounded-full border border-white/10 animate-in zoom-in duration-300 shadow-sm"
                                        style={{ backgroundColor: theme.accent }}
                                    />
                                )
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Mode Grid */}
            <div
                {...tabs.panelProps(activeTab)}
                className="grid grid-cols-3 max-[370px]:grid-cols-2 gap-2.5 min-h-[90px]"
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
    return (
        <button
            type="button"
            aria-pressed={mode.isActive}
            aria-label={`${mode.name}: ${mode.disabledReason ?? mode.description}`}
            onClick={onClick}
            // Un modo activo siempre se puede apagar, aunque ahora sea
            // inelegible; el disabled solo bloquea encenderlo.
            disabled={mode.isDisabled && !mode.isActive}
            className={`
                relative p-3 rounded-lg border transition-all duration-300 text-left
                flex flex-col h-full justify-between min-h-[112px]
                ${mode.isActive
                    ? 'scale-[1.02] shadow-lg'
                    : 'hover:scale-[1.01] hover:bg-white/5 opacity-80 hover:opacity-100'
                }
                disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100
                animate-in slide-in-from-bottom duration-300
            `}
            style={{
                backgroundColor: mode.isActive ? `${theme.accent}15` : theme.cardBg,
                borderColor: mode.isActive ? theme.accent : theme.border,
                animationDelay: `${index * 50}ms`
            }}
        >
            <div className="flex justify-between items-start w-full mb-2">
                <div
                    className="text-xl transition-transform duration-300 group-hover:scale-110"
                    style={{ color: mode.isActive ? readableAccent(theme) : theme.text }}
                >
                    {mode.icon}
                </div>
                
                {mode.isActive && (
                    <div
                        className="w-1.5 h-1.5 rounded-full shadow-[0_0_6px_currentColor] animate-pulse"
                        style={{ backgroundColor: theme.accent, color: readableAccent(theme) }}
                    />
                )}
            </div>

            <div className="w-full">
                <div className="flex items-center gap-1.5 mb-1">
                    <span
                        className="text-[10px] font-black uppercase tracking-wide truncate"
                        style={{ color: theme.text }}
                    >
                        {mode.name}
                    </span>
                    {mode.isNew && (
                        <span className="text-[7px] font-bold bg-red-500 text-white px-1 py-0.5 rounded-full shrink-0 animate-pulse">
                            NUEVO
                        </span>
                    )}
                </div>
                <p
                    className="text-[10px] leading-snug font-medium"
                    style={{ color: mode.disabledReason ? alertTextColor(theme.text, 'warning') : theme.sub }}
                >
                    {mode.disabledReason ?? mode.description}
                </p>
            </div>
        </button>
    );
};
