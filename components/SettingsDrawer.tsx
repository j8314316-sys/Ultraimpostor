import React, { useEffect, useState } from 'react';
import { useDialogA11y } from '../hooks/useDialog';
import { useDelayedUnmount } from '../hooks/useDelayedUnmount';
import { ThemeConfig, ThemeName, GameState, SettingsPreset } from '../types';
import { X, BookOpen, ChevronRight, Search, Gamepad2, Layers, Palette, Settings2 } from 'lucide-react';
import { VisualEngineSection } from './settings/VisualEngineSection';
import { SensorialSection } from './settings/SensorialSection';
import { RevealMethodSection } from './settings/RevealMethodSection';
import { CategoryLogicSection } from './settings/CategoryLogicSection';
import { MemorySection } from './settings/MemorySection';
import { PerformanceSection } from './settings/PerformanceSection';
import { hasSearchResults } from './settings/settingsUtils';
import { InterfaceSection } from './settings/InterfaceSection';
import { PresetsSection } from './settings/PresetsSection';
import { StatsSection } from './settings/StatsSection';
import { MagistradoSection, SystemSection } from './settings/SystemSection';
import { PartySection } from './settings/PartySection';
import { withAlpha, readableAccent } from '../utils/color';
import { useTabList } from '../hooks/useTabList';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    theme: ThemeConfig;
    themeName: ThemeName;
    setThemeName: React.Dispatch<React.SetStateAction<ThemeName>>;
    gameState: GameState;
    onUpdateSettings: (s: Partial<GameState['settings']>) => void;
    onOpenHowToPlay: () => void;
    volume?: number;
    setVolume?: (v: number) => void;
    isInline?: boolean;
    settingsPresets: SettingsPreset[];
    onSaveSettingsPreset: (name: string) => boolean | void;
    onLoadSettingsPreset: (id: string) => { droppedCategories: number; fellBackToAll: boolean } | null | void;
    onDeleteSettingsPreset: (id: string) => void;
}

const TABS = [
    { id: 'Juego', icon: <Gamepad2 size={16} /> },
    { id: 'Cartas', icon: <Layers size={16} /> },
    { id: 'Visual', icon: <Palette size={16} /> },
    { id: 'Sistema', icon: <Settings2 size={16} /> }
] as const;

type TabId = typeof TABS[number]['id'];

export const SettingsDrawer: React.FC<Props> = ({
    isOpen, onClose, theme, themeName, setThemeName,
    gameState, onUpdateSettings, onOpenHowToPlay,
    volume, setVolume, isInline = false,
    settingsPresets, onSaveSettingsPreset, onLoadSettingsPreset, onDeleteSettingsPreset
}) => {
    const [activeTab, setActiveTab] = useState<TabId>('Juego');
    const dialogRef = useDialogA11y(isOpen && !isInline, onClose);
    const [searchQuery, setSearchQuery] = useState('');
    const searching = searchQuery.trim().length > 0;
    const tabs = useTabList(TABS.map(t => t.id), activeTab, setActiveTab);
    const searchHasResults = !searching || hasSearchResults(searchQuery);

    // Al cerrar, la búsqueda se limpia: reabrir no debe seguir filtrando.
    useEffect(() => {
        if (!isOpen) setSearchQuery('');
    }, [isOpen]);
    // Cerrado y terminada la animación: sin hijos (ni DOM invisible,
    // ni StatsSection leyendo disco, ni animaciones). El estado del
    // drawer (pestaña) se conserva porque el componente sigue montado.
    const contentMounted = useDelayedUnmount(isOpen || isInline);
    if (!contentMounted) return null;

    const content = (
        <div
            className={isInline
                ? "relative w-full flex flex-col animate-in fade-in duration-300"
                : `absolute inset-0 flex flex-col overflow-hidden transition-transform duration-300 ${
                    isOpen ? 'translate-y-0' : 'translate-y-4'
                }`
            }
            // Fondo sólido siempre: el translúcido premium dejaba textos
            // fantasma de la pantalla principal tras el diálogo (QA),
            // sobre todo en ligero, donde el blur se apaga.
            style={{ background: isInline ? 'transparent' : theme.bg }}
        >
            {!isInline && (
                <div
                    className="absolute inset-0 opacity-[0.03] pointer-events-none mix-blend-overlay"
                    style={{
                        backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`
                    }}
                />
            )}

            {!isInline && (
                <div className="absolute top-0 right-0 z-50 p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pointer-events-none">
                    <button
                        onClick={onClose}
                        className="w-11 h-11 rounded-full flex items-center justify-center transition-all active:scale-90 pointer-events-auto border shadow-lg"
                        style={{ backgroundColor: theme.cardBg, borderColor: theme.border, color: theme.text }}
                        aria-label="Cerrar ajustes"
                    >
                        <X size={20} strokeWidth={2.5} />
                    </button>
                </div>
            )}

            {!isInline && (
                <>
                    <div className="absolute top-0 left-0 right-0 h-8 bg-gradient-to-b from-black/10 to-transparent z-10 pointer-events-none" />
                    <div className="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-black/20 to-transparent z-10 pointer-events-none" />
                </>
            )}

            <div
                tabIndex={isInline ? undefined : 0}
                role={isInline ? undefined : 'region'}
                aria-label={isInline ? undefined : 'Ajustes'}
                data-scroll-region={isInline ? undefined : true}
                className={isInline
                ? "w-full space-y-6 pb-32"
                : "h-full overflow-y-auto overflow-x-hidden p-6 space-y-6 pb-32 no-scrollbar"
            }>
                {/* Header */}
                <div className={isInline ? "pt-2" : "pt-[calc(4.75rem+env(safe-area-inset-top))]"}>
                    <h2
                        style={{ color: theme.text }}
                        className="text-3xl font-black italic tracking-tighter drop-shadow-sm mb-2"
                    >
                        {searching ? 'BUSCAR' : activeTab.toUpperCase()}
                    </h2>
                    <div className="flex items-center gap-2 mb-4">
                        <span
                            style={{ color: theme.sub }}
                            className="text-[10px] font-mono uppercase tracking-widest"
                        >
                            Configuración · Entrevelo
                        </span>
                        <div className="h-px flex-1 bg-gradient-to-r from-white/10 to-transparent" />
                    </div>

                    {/* Search Bar */}
                    <div className="relative group">
                        <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none">
                            <Search size={16} style={{ color: theme.sub }} className="group-focus-within:text-white transition-colors" />
                        </div>
                        <input
                            type="search"
                            enterKeyHint="search"
                            autoComplete="off"
                            placeholder="Buscar ajustes..."
                            aria-label="Buscar ajustes"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full min-h-[44px] pl-10 pr-12 py-3 rounded-2xl border text-sm font-medium transition-all focus:outline-none focus:ring-2"
                            style={{
                                backgroundColor: withAlpha(theme.cardBg, '80'),
                                borderColor: withAlpha(theme.border, '40'),
                                color: theme.text,
                                '--tw-ring-color': `${theme.accent}50`
                            } as React.CSSProperties}
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                aria-label="Limpiar búsqueda"
                                className="absolute inset-y-0 right-1 w-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl transition-all active:scale-90"
                                style={{ color: theme.sub }}
                            >
                                <X size={16} strokeWidth={2.5} />
                            </button>
                        )}
                    </div>
                    {searching && searchHasResults && (
                        <p role="status" className="text-[10px] font-mono uppercase tracking-widest mt-3 break-words" style={{ color: theme.sub }}>
                            Resultados para «{searchQuery.trim()}»
                        </p>
                    )}
                </div>

                {/* Tabs - Only show if not searching */}
                {!searching && (
                    <div {...tabs.tabListProps} aria-label="Secciones de ajustes" className="flex gap-2 overflow-x-auto no-scrollbar pb-2">
                        {TABS.map(tab => (
                            <button
                                key={tab.id}
                                type="button"
                                {...tabs.tabProps(tab.id)}
                                onClick={() => setActiveTab(tab.id)}
                                className="flex-1 min-w-[85px] py-2.5 px-3 rounded-xl flex flex-col items-center gap-1.5 transition-all duration-300"
                                style={{
                                    backgroundColor: activeTab === tab.id ? `${theme.accent}15` : 'rgba(255,255,255,0.03)',
                                    color: activeTab === tab.id ? readableAccent(theme) : theme.sub,
                                    boxShadow: activeTab === tab.id ? `0 4px 12px -4px ${theme.accent}40` : 'none',
                                    border: `1px solid ${activeTab === tab.id ? `${theme.accent}40` : 'transparent'}`
                                }}
                            >
                                {tab.icon}
                                <span className="text-[9px] font-black uppercase tracking-wider">{tab.id}</span>
                            </button>
                        ))}
                    </div>
                )}

                {/* Sections Rendering based on activeTab or Search */}
                {(searching || activeTab === 'Juego') && (
                    <div {...(searching ? {} : tabs.panelProps('Juego'))} className="space-y-6">
                        <CategoryLogicSection gameState={gameState} theme={theme} onUpdateSettings={onUpdateSettings} searchQuery={searchQuery} />
                        <PartySection gameState={gameState} theme={theme} onUpdateSettings={onUpdateSettings} searchQuery={searchQuery} />
                        <MagistradoSection gameState={gameState} theme={theme} onUpdateSettings={onUpdateSettings} searchQuery={searchQuery} />
                    </div>
                )}

                {(searching || activeTab === 'Cartas') && (
                    <div {...(searching ? {} : tabs.panelProps('Cartas'))} className="space-y-6">
                        <RevealMethodSection gameState={gameState} theme={theme} onUpdateSettings={onUpdateSettings} searchQuery={searchQuery} />
                        <MemorySection gameState={gameState} theme={theme} onUpdateSettings={onUpdateSettings} searchQuery={searchQuery} />
                    </div>
                )}

                {(searching || activeTab === 'Visual') && (
                    <div {...(searching ? {} : tabs.panelProps('Visual'))} className="space-y-6">
                        <VisualEngineSection themeName={themeName} setThemeName={setThemeName} theme={theme} searchQuery={searchQuery} />
                        <InterfaceSection gameState={gameState} theme={theme} onUpdateSettings={onUpdateSettings} searchQuery={searchQuery} />
                        <SensorialSection gameState={gameState} theme={theme} volume={volume} setVolume={setVolume} onUpdateSettings={onUpdateSettings} searchQuery={searchQuery} />
                    </div>
                )}

                {(searching || activeTab === 'Sistema') && (
                    <div {...(searching ? {} : tabs.panelProps('Sistema'))} className="space-y-6">
                        <PerformanceSection gameState={gameState} theme={theme} onUpdateSettings={onUpdateSettings} searchQuery={searchQuery} />
                        <PresetsSection presets={settingsPresets} currentSettings={gameState.settings} onSave={onSaveSettingsPreset} onLoad={onLoadSettingsPreset} onDelete={onDeleteSettingsPreset} theme={theme} searchQuery={searchQuery} />
                        <SystemSection gameState={gameState} theme={theme} themeName={themeName} setThemeName={setThemeName} volume={volume} setVolume={setVolume} onUpdateSettings={onUpdateSettings} searchQuery={searchQuery} />
                        <StatsSection gameState={gameState} theme={theme} searchQuery={searchQuery} />
                    </div>
                )}

                {searching && !searchHasResults && (
                    <div
                        role="status"
                        className="p-6 rounded-3xl border text-center space-y-3"
                        style={{ backgroundColor: withAlpha(theme.cardBg, '80'), borderColor: withAlpha(theme.border, '40') }}
                    >
                        <p className="text-sm font-bold break-words" style={{ color: theme.text }}>
                            Sin resultados para «{searchQuery.trim()}»
                        </p>
                        <p className="text-xs leading-relaxed" style={{ color: theme.sub }}>
                            Prueba con «tema», «vibración», «perfiles» o «movimiento».
                        </p>
                        <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            className="min-h-[44px] px-5 rounded-xl border text-xs font-black uppercase transition-all active:scale-95"
                            style={{ borderColor: `${theme.accent}40`, color: readableAccent(theme), backgroundColor: `${theme.accent}12` }}
                        >
                            Limpiar búsqueda
                        </button>
                    </div>
                )}

                {/* Manual button - Always show at the bottom if not searching */}
                {!searching && (
                    <button
                        onClick={onOpenHowToPlay}
                        className="w-full relative overflow-hidden p-6 rounded-3xl border transition-all duration-300 active:scale-[0.98] group"
                        style={{
                            backgroundColor: `${theme.accent}10`,
                            borderColor: `${theme.accent}40`,
                            boxShadow: `0 8px 32px -12px ${theme.accent}30`
                        }}
                        aria-label="Abrir manual operativo"
                    >
                        <div
                            className="absolute inset-0 opacity-0 group-hover:opacity-10 transition-opacity duration-500"
                            style={{ background: `linear-gradient(135deg, ${theme.accent}15 0%, transparent 100%)` }}
                        />
                        <div className="flex items-center gap-4 relative z-10">
                            <div
                                className="w-14 h-14 rounded-2xl flex items-center justify-center transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3"
                                style={{ backgroundColor: `${theme.accent}20`, color: readableAccent(theme) }}
                            >
                                <BookOpen size={24} strokeWidth={2.5} />
                            </div>
                            <div className="flex-1 text-left">
                                <p className="text-base font-black uppercase tracking-wide mb-1" style={{ color: theme.text }}>
                                    Manual Operativo
                                </p>
                                <p className="text-[10px] font-mono uppercase" style={{ color: theme.sub }}>
                                    Reglas · Roles · Guías completas
                                </p>
                            </div>
                            <ChevronRight
                                size={20}
                                style={{ color: readableAccent(theme) }}
                                className="opacity-60 group-hover:opacity-100 group-hover:translate-x-1 transition-all"
                            />
                        </div>
                    </button>
                )}
            </div>
            <style>{`
                .no-scrollbar::-webkit-scrollbar { display: none; }
                .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
            `}</style>
        </div>
    );

    if (isInline) {
        return <div className="w-full">{content}</div>;
    }

    return (
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Ajustes"
            className={`fixed inset-0 z-[100] transition-all duration-300 ${
                isOpen ? 'opacity-100 pointer-events-auto visible' : 'opacity-0 pointer-events-none invisible'
            }`}
        >
            {content}
        </div>
    );
};
