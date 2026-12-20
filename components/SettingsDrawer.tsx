import React, { memo, useDeferredValue, useEffect, useRef, useState } from 'react';
import { useDialogA11y } from '../hooks/useDialog';
import { useDelayedUnmount } from '../hooks/useDelayedUnmount';
import { ThemeConfig, ThemeName, GameState, PlayerProgression, SettingsPreset } from '../types';
import { X, BookOpen, ChevronRight, Search, Gamepad2, Layers, Palette, Settings2 } from 'lucide-react';
import { VisualEngineSection } from './settings/VisualEngineSection';
import { SensorialSection } from './settings/SensorialSection';
import { RevealMethodSection } from './settings/RevealMethodSection';
import { CategoryLogicSection } from './settings/CategoryLogicSection';
import { MemorySection } from './settings/MemorySection';
import { PerformanceSection } from './settings/PerformanceSection';
import { hasSearchResults, searchNotices } from './settings/settingsUtils';
import { InterfaceSection } from './settings/InterfaceSection';
import { PresetsSection } from './settings/PresetsSection';
import { StatsSection } from './settings/StatsSection';
import { MagistradoSection, SystemSection } from './settings/SystemSection';
import { VocalisSection } from './settings/VocalisSection';
import { PartySection } from './settings/PartySection';
import { WordDifficultySection } from './settings/WordDifficultySection';
import { withAlpha, readableAccent, cardSurface } from '../utils/color';
import { useTabList } from '../hooks/useTabList';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    theme: ThemeConfig;
    themeName: ThemeName;
    setThemeName: React.Dispatch<React.SetStateAction<ThemeName>>;
    gameState: GameState;
    visibleProgressions: Record<string, PlayerProgression>;
    onUpdateSettings: (s: Partial<GameState['settings']>) => void;
    onOpenHowToPlay: () => void;
    volume?: number;
    setVolume?: (v: number) => void;
    isInline?: boolean;
    settingsPresets: SettingsPreset[];
    onSaveSettingsPreset: (name: string) => 'saved' | 'session' | 'rejected' | void;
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

// Secciones memoizadas: teclear en el buscador no debe repintar
// las once secciones; reciben la consulta diferida y solo se
// actualizan cuando React tiene hueco (el input va primero).
const VisualEngineSectionM = memo(VisualEngineSection);
const SensorialSectionM = memo(SensorialSection);
const RevealMethodSectionM = memo(RevealMethodSection);
const CategoryLogicSectionM = memo(CategoryLogicSection);
const MemorySectionM = memo(MemorySection);
const PerformanceSectionM = memo(PerformanceSection);
const InterfaceSectionM = memo(InterfaceSection);
const PresetsSectionM = memo(PresetsSection);
const StatsSectionM = memo(StatsSection);
const MagistradoSectionM = memo(MagistradoSection);
const VocalisSectionM = memo(VocalisSection);
const SystemSectionM = memo(SystemSection);
const PartySectionM = memo(PartySection);
const WordDifficultySectionM = memo(WordDifficultySection);

export const SettingsDrawer: React.FC<Props> = ({
    isOpen, onClose, theme, themeName, setThemeName,
    gameState, visibleProgressions, onUpdateSettings, onOpenHowToPlay,
    volume, setVolume, isInline = false,
    settingsPresets, onSaveSettingsPreset, onLoadSettingsPreset, onDeleteSettingsPreset
}) => {
    const [activeTab, setActiveTab] = useState<TabId>('Juego');
    const dialogRef = useDialogA11y(isOpen && !isInline, onClose);
    const [searchQuery, setSearchQuery] = useState('');
    const deferredSearchQuery = useDeferredValue(searchQuery);
    const searching = searchQuery.trim().length > 0;
    // Primer carácter: la consulta diferida aún es '' y pasarla tal
    // cual montaba los cuatro grupos enteros sin filtrar (las
    // secciones solo se descartan si la consulta no casa) para
    // desmontar casi todo un instante después. Con el primer
    // carácter se filtra ya; el diferido sigue protegiendo el
    // tecleo posterior, cuando las secciones ya están montadas.
    // Y al limpiar, simétrico: sin búsqueda no se filtra aunque el
    // diferido aún lleve la consulta vieja (pestaña en blanco).
    const sectionSearchQuery = !searching
        ? ''
        : !deferredSearchQuery.trim()
            ? searchQuery
            : deferredSearchQuery;
    const tabs = useTabList(TABS.map(t => t.id), activeTab, setActiveTab);
    const searchHasResults = !searching || hasSearchResults(searchQuery);
    const notices = searching ? searchNotices(searchQuery) : [];
    // Alto real de la cabecera fija: las pestañas de temas se pegan
    // justo debajo (variable CSS), sin quedar tapadas por ella ni la X.
    const headerRef = useRef<HTMLDivElement>(null);
    const [headerH, setHeaderH] = useState(0);
    useEffect(() => {
        const el = headerRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const update = () => setHeaderH(el.offsetHeight);
        update();
        const observer = new ResizeObserver(update);
        observer.observe(el);
        return () => observer.disconnect();
    }, [searching, isInline, isOpen]);

    const scrollRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);
    // Limpiar desmonta el propio botón: sin devolver el foco al
    // campo, caía a <body> y el teclado/lector empezaba de cero.
    const clearSearch = () => {
        setSearchQuery('');
        searchInputRef.current?.focus({ preventScroll: true });
    };
    // Cambiar de pestaña (o buscar) entra por arriba: antes Cartas/
    // Sistema abrían a mitad de lista con el encabezado cortado.
    useEffect(() => {
        scrollRef.current?.scrollTo({ top: 0 });
        if (isInline) {
            document.getElementById('main-scroll-container')?.scrollTo({ top: 0 });
        }
    }, [activeTab, searching, isInline]);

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
                : `absolute inset-0 flex flex-col overflow-hidden transition-transform duration-200 ${
                    isOpen ? 'translate-y-0 animate-in slide-in-from-bottom-4 fade-in duration-300' : 'translate-y-4'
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

            <div
                ref={scrollRef}
                tabIndex={isInline ? undefined : 0}
                role={isInline ? undefined : 'region'}
                aria-label={isInline ? undefined : 'Ajustes'}
                data-scroll-region={isInline ? undefined : true}
                className={isInline
                ? "w-full space-y-6 pb-8"
                : "h-full overflow-y-auto overflow-x-hidden px-4 sm:px-6 space-y-6 pb-[calc(2rem+env(safe-area-inset-bottom))] no-scrollbar"
            }
                style={{ '--ev-settings-header-h': `${headerH}px` } as React.CSSProperties}>
                {/* Cabecera fija sólida: título, buscador y pestañas
                    siempre a mano sin volver arriba. Sin blur. */}
                <div
                    ref={headerRef}
                    className={`sticky top-0 z-30 pb-3 border-b ${isInline ? '-mx-4 px-4 pt-3' : '-mx-4 px-4 sm:-mx-6 sm:px-6 pt-[calc(0.75rem+env(safe-area-inset-top))]'}`}
                    style={{ backgroundColor: cardSurface(theme, 1), borderColor: theme.border }}
                >
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <h2
                                tabIndex={-1} data-dialog-initial
                                style={{ color: theme.text }}
                                className="text-2xl font-extrabold tracking-tight break-words"
                            >
                                {searching ? 'Buscar ajustes' : activeTab}
                            </h2>
                            <p style={{ color: theme.sub }} className="ev-eyebrow mt-0.5">
                                Ajustes · Entrevelo
                            </p>
                        </div>
                        {!isInline && (
                            <button
                                type="button"
                                onClick={onClose}
                                className="w-11 h-11 min-w-[44px] min-h-[44px] shrink-0 rounded-full flex items-center justify-center transition-all active:scale-90 border"
                                style={{ backgroundColor: cardSurface(theme, 'D9'), borderColor: theme.border, color: theme.text }}
                                aria-label="Cerrar ajustes"
                            >
                                <X size={20} strokeWidth={2.5} />
                            </button>
                        )}
                    </div>

                    {/* Search Bar */}
                    <div className="relative group mt-3">
                        <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none">
                            <Search size={16} style={{ color: theme.sub }} aria-hidden="true" />
                        </div>
                        <input
                            ref={searchInputRef}
                            type="search"
                            enterKeyHint="search"
                            autoComplete="off"
                            placeholder="Buscar ajustes…"
                            aria-label="Buscar ajustes"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full min-h-[48px] pl-10 pr-12 py-3 rounded-2xl border text-sm font-medium transition-all focus:outline-none focus:ring-2"
                            style={{
                                backgroundColor: `${theme.accent}14`,
                                borderColor: withAlpha(theme.border, '40'),
                                color: theme.text,
                                '--tw-ring-color': `${theme.accent}50`
                            } as React.CSSProperties}
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={clearSearch}
                                aria-label="Limpiar búsqueda"
                                className="absolute inset-y-0 right-1 w-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl transition-all active:scale-90"
                                style={{ color: theme.sub }}
                            >
                                <X size={16} strokeWidth={2.5} />
                            </button>
                        )}
                    </div>
                    {searching && searchHasResults && (
                        <p role="status" className="text-xs mt-2 break-words" style={{ color: theme.sub }}>
                            Resultados para «{searchQuery.trim()}»
                        </p>
                    )}
                    {notices.map(notice => (
                        <p
                            key={notice}
                            role="status"
                            className="text-xs leading-relaxed mt-2 px-3 py-2.5 rounded-xl border"
                            style={{
                                color: theme.text,
                                borderColor: `${theme.accent}35`,
                                backgroundColor: `${theme.accent}0d`,
                            }}
                        >
                            {notice}
                        </p>
                    ))}

                    {/* Tabs - Only show if not searching */}
                    {!searching && (
                        <div {...tabs.tabListProps} aria-label="Secciones de ajustes" className="md-tabs flex gap-2 overflow-x-auto no-scrollbar mt-3">
                            {TABS.map(tab => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    {...tabs.tabProps(tab.id)}
                                    onClick={() => setActiveTab(tab.id)}
                                    className="flex-1 min-w-[76px] min-h-[52px] py-2 px-2 rounded-xl flex flex-col items-center justify-center gap-1 transition-all duration-300"
                                    style={{
                                        backgroundColor: activeTab === tab.id ? `${theme.accent}15` : 'transparent',
                                        color: activeTab === tab.id ? readableAccent(theme) : theme.sub,
                                        border: `1px solid ${activeTab === tab.id ? `${theme.accent}40` : theme.border}`
                                    }}
                                >
                                    {tab.icon}
                                    <span className="text-xs font-extrabold">{tab.id}</span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* Sections Rendering based on activeTab or Search */}
                {(searching || activeTab === 'Juego') && (
                    <div {...(searching ? {} : tabs.panelProps('Juego'))} className="space-y-6">
                        <CategoryLogicSectionM gameState={gameState} theme={theme} onUpdateSettings={onUpdateSettings} searchQuery={sectionSearchQuery} />
                        <WordDifficultySectionM gameState={gameState} theme={theme} onUpdateSettings={onUpdateSettings} searchQuery={sectionSearchQuery} />
                        <PartySectionM gameState={gameState} theme={theme} onUpdateSettings={onUpdateSettings} searchQuery={sectionSearchQuery} />
                        <MagistradoSectionM gameState={gameState} theme={theme} onUpdateSettings={onUpdateSettings} searchQuery={sectionSearchQuery} />
                        <VocalisSectionM gameState={gameState} theme={theme} onUpdateSettings={onUpdateSettings} searchQuery={sectionSearchQuery} />
                    </div>
                )}

                {(searching || activeTab === 'Cartas') && (
                    <div {...(searching ? {} : tabs.panelProps('Cartas'))} className="space-y-6">
                        <RevealMethodSectionM gameState={gameState} theme={theme} onUpdateSettings={onUpdateSettings} searchQuery={sectionSearchQuery} />
                        <MemorySectionM gameState={gameState} theme={theme} onUpdateSettings={onUpdateSettings} searchQuery={sectionSearchQuery} />
                    </div>
                )}

                {(searching || activeTab === 'Visual') && (
                    <div {...(searching ? {} : tabs.panelProps('Visual'))} className="space-y-6">
                        <VisualEngineSectionM themeName={themeName} setThemeName={setThemeName} theme={theme} uiFont={gameState.settings.uiFont ?? 'sora'} onUiFont={(uiFont) => onUpdateSettings({ uiFont })} materialDesign={gameState.settings.materialDesign === true} onMaterialDesign={(materialDesign) => onUpdateSettings({ materialDesign })} materialScheme={gameState.settings.materialScheme ?? 'auto'} onMaterialScheme={(materialScheme) => onUpdateSettings({ materialScheme })} searchQuery={sectionSearchQuery} />
                        <InterfaceSectionM gameState={gameState} theme={theme} onUpdateSettings={onUpdateSettings} searchQuery={sectionSearchQuery} />
                        <SensorialSectionM gameState={gameState} theme={theme} volume={volume} setVolume={setVolume} onUpdateSettings={onUpdateSettings} searchQuery={sectionSearchQuery} />
                    </div>
                )}

                {(searching || activeTab === 'Sistema') && (
                    <div {...(searching ? {} : tabs.panelProps('Sistema'))} className="space-y-6">
                        {/* Manual: ayuda frecuente, dentro de Sistema; ya no es pie de las 4 pestañas. */}
                        {!searching && (
                    <button
                        onClick={onOpenHowToPlay}
                        className="w-full relative overflow-hidden p-6 rounded-3xl border transition-all duration-300 active:scale-[0.98] group"
                        style={{
                            backgroundColor: `${theme.accent}10`,
                            borderColor: `${theme.accent}40`,
                            boxShadow: `0 8px 32px -12px ${theme.accent}30`
                        }}
                        aria-label="Abrir el manual"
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
                                <p className="text-base font-extrabold mb-1" style={{ color: theme.text }}>
                                    Manual
                                </p>
                                <p className="text-xs" style={{ color: theme.sub }}>
                                    Reglas, roles y guías completas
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
                        <PerformanceSectionM gameState={gameState} theme={theme} onUpdateSettings={onUpdateSettings} searchQuery={sectionSearchQuery} />
                        <PresetsSectionM presets={settingsPresets} currentSettings={gameState.settings} onSave={onSaveSettingsPreset} onLoad={onLoadSettingsPreset} onDelete={onDeleteSettingsPreset} theme={theme} searchQuery={sectionSearchQuery} />
                        <StatsSectionM gameState={gameState} theme={theme} searchQuery={sectionSearchQuery} visibleProgressions={visibleProgressions} />
                        {/* Sistema y datos al final: Restablecer es lo ultimo de la pestana. */}
                        <SystemSectionM gameState={gameState} theme={theme} themeName={themeName} setThemeName={setThemeName} volume={volume} setVolume={setVolume} onUpdateSettings={onUpdateSettings} searchQuery={sectionSearchQuery} />
                    </div>
                )}

                {searching && !searchHasResults && (
                    <div
                        role="status"
                        className="md-empty-state p-6 rounded-3xl border text-center space-y-3"
                        style={{ backgroundColor: cardSurface(theme, '80'), borderColor: withAlpha(theme.border, '40') }}
                    >
                        <p className="text-sm font-bold break-words" style={{ color: theme.text }}>
                            Sin resultados para «{searchQuery.trim()}»
                        </p>
                        <p className="text-xs leading-relaxed" style={{ color: theme.sub }}>
                            Prueba con «tema», «vibración», «perfiles» o «movimiento».
                        </p>
                        <button
                            type="button"
                            onClick={clearSearch}
                            className="ev-btn ev-btn-ghost min-h-[48px] px-5 border text-sm"
                            style={{ borderColor: `${theme.accent}40`, color: readableAccent(theme), backgroundColor: `${theme.accent}12` }}
                        >
                            Limpiar búsqueda
                        </button>
                    </div>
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
            className={`fixed inset-0 z-[100] transition-opacity duration-200 ${
                isOpen ? 'opacity-100 pointer-events-auto visible' : 'opacity-0 pointer-events-none invisible'
            }`}
        >
            {content}
        </div>
    );
};
