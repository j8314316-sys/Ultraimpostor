

import React, { useState, useEffect } from 'react';
import { 
    Bug, X, Eye, EyeOff, Zap, Brain, Download, 
    Upload, Play, Pause, Trash2,
    ChevronDown, ChevronUp, Settings, Terminal, BarChart3,
    Infinity, Ghost
} from 'lucide-react';
import { GameState, TrollScenario, ThemeConfig, InfinityVault } from '../types';

import { ownValue, statsKeyForName } from '../utils/identity';
import { buildHistoryCsv, historyWithoutRound } from '../utils/historyExport';
import { readableOn, withAlpha, readableAccent, cardSurface } from '../utils/color';
import { useDialogA11y } from '../hooks/useDialog';
import { useTabList } from '../hooks/useTabList';
import { CONFIRM_WINDOW_MS } from '../utils/confirmWindow';
import { APP_VERSION } from '../utils/appVersion';
import { buildDebugDiagnostics, storageSizes } from '../utils/debugDiagnostics';

interface Props {
    gameState: GameState;
    theme: ThemeConfig;
    /**
     * Última ronda confirmada pero no descifrada: fuera de telemetría
     * y exportaciones, igual que en el resumen de la noche. Sin esto,
     * abrir el debug en setup tras salir sin descifrar enseñaba la
     * palabra y los impostores de la ronda que la mesa aún debate.
     */
    excludeRoundId?: string | null;
    onClose: () => void;
    onForceTroll: (scenario: TrollScenario | null) => void;
    onForceArchitect: (force: boolean) => void;
    onForceRenuncia: (force: boolean) => void;
    onForceSifon: (force: boolean) => void;
    onForcePrisma: (force: boolean) => void;
    onForcePrismaLite: (force: boolean) => void;
    onForceBreakProtocol: (protocol: 'pandora' | 'mirror' | 'blind' | 'leteo' | null) => void;
    onForceImpostorIds: (ids: string[]) => void;
    onImportState: (state: string) => boolean;
    onResetStats: () => void;
}

type TabType = 'override' | 'infinitum' | 'telemetry' | 'state' | 'tools' | 'reparto';

export const DebugConsole: React.FC<Props> = ({
    gameState,
    theme,
    excludeRoundId,
    onClose,
    onForceTroll,
    onForceArchitect,
    onForceRenuncia,
    onForceSifon,
    onForcePrisma,
    onForcePrismaLite,
    onForceBreakProtocol,
    onForceImpostorIds,
    onImportState,
    onResetStats
}) => {
    const [activeTab, setActiveTab] = useState<TabType>('override');
    const [isMinimized, setIsMinimized] = useState(false);
    const [autoRefresh, setAutoRefresh] = useState(false);
    const [, setRefreshTick] = useState(0);
    const [overlayMode, setOverlayMode] = useState(false);
    const [showShortcuts, setShowShortcuts] = useState(false);
    const shortcutsDialogRef = useDialogA11y(showShortcuts, () => setShowShortcuts(false));

    // Keyboard shortcuts
    useEffect(() => {
        const handleKeyboard = (e: KeyboardEvent) => {
            // Ctrl/Cmd + Shift + D = Toggle Debug Console
            if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'D') {
                e.preventDefault();
                onClose();
            }
            // Ctrl/Cmd + Shift + 1-6 = Switch tabs
            if ((e.ctrlKey || e.metaKey) && e.shiftKey) {
                const tabs: TabType[] = ['override', 'infinitum', 'reparto', 'telemetry', 'state', 'tools'];
                const num = parseInt(e.key);
                if (num >= 1 && num <= 6) {
                    e.preventDefault();
                    setActiveTab(tabs[num - 1]);
                }
            }
            if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'T') {
                e.preventDefault();
                const scenarios: TrollScenario[] = ['espejo_total', 'civil_solitario', 'falsa_alarma'];
                const random = scenarios[Math.floor(Math.random() * scenarios.length)];
                onForceTroll(random);
            }
            
            // Ctrl+Shift+A = Toggle Architect
            if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'A') {
                e.preventDefault();
                onForceArchitect(!gameState.debugState.forceArchitect);
            }
            
            // Ctrl+Shift+H = Mostrar ayuda de shortcuts
            if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'H') {
                e.preventDefault();
                setShowShortcuts(true);
            }
            
            // Esc = Cerrar debug console
            if (e.key === 'Escape') {
                onClose();
            }
        };

        window.addEventListener('keydown', handleKeyboard);
        return () => window.removeEventListener('keydown', handleKeyboard);
    }, [onClose, gameState.debugState.forceArchitect, onForceArchitect, onForceTroll]);

    // Auto-refresh
    useEffect(() => {
        if (!autoRefresh) return;
        const interval = setInterval(() => {
            // Tick real: re-renderiza con el gameState vigente.
            // Oculta no se re-renderiza: nadie lo está mirando.
            if (!document.hidden) setRefreshTick(tick => tick + 1);
        }, 1000);
        return () => clearInterval(interval);
    }, [autoRefresh]);

    const tabs = [
        { id: 'override' as TabType, label: 'Overrides', icon: <Zap size={14} /> },
        { id: 'infinitum' as TabType, label: 'INFINITUM', icon: <Infinity size={14} /> },
        { id: 'reparto' as TabType, label: 'Reparto', icon: <Ghost size={14} /> },
        { id: 'telemetry' as TabType, label: 'Telemetría', icon: <BarChart3 size={14} /> },
        { id: 'state' as TabType, label: 'Estado', icon: <Brain size={14} /> },
        { id: 'tools' as TabType, label: 'Herramientas', icon: <Settings size={14} /> }
    ];
    const tabList = useTabList(tabs.map(t => t.id), activeTab, setActiveTab);

    return (
        <div
            role="region"
            aria-label="Consola Centinela de depuración"
            className={`md-centinela fixed z-[9999] animate-in fade-in slide-in-from-top-2 duration-300 ${isMinimized ? 'w-auto' : 'w-[min(90vw,42rem)]'}`}
            style={{
                left: 'max(1.25rem, env(safe-area-inset-left))',
                top: 'calc(1.25rem + env(safe-area-inset-top))',
                maxHeight: isMinimized ? 'auto' : '80dvh'
            }}>
            
            {/* Header - Draggable */}
            <div 
                className="flex items-center justify-between px-4 py-2 rounded-t-xl border-2 transition-colors duration-200"
                style={{
                    backgroundColor: overlayMode ? cardSurface(theme, '40') : theme.cardBg,
                    backdropFilter: overlayMode ? 'blur(4px)' : 'none',
                    borderColor: theme.accent,
                    boxShadow: `0 0 20px ${theme.accent}50`
                }}
                onMouseEnter={() => overlayMode && setOverlayMode(false)}
            >
                
                <div className="flex items-center gap-2">
                    <Bug size={16} style={{ color: readableAccent(theme) }} className="" />
                    <span className="text-xs font-black uppercase tracking-wider"
                        style={{ color: theme.text }}>
                        🛡️ Modo Centinela
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full"
                        style={{ 
                            backgroundColor: `${theme.accent}20`,
                            color: readableAccent(theme) 
                        }}>
                        v{APP_VERSION}
                    </span>
                </div>

                <div className="flex items-center gap-1">
                    {/* Overlay Toggle */}
                    <button
                        onClick={() => setOverlayMode(!overlayMode)}
                        className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg transition-[transform,background-color] duration-200 active:scale-95"
                        style={{ 
                            backgroundColor: overlayMode ? `${theme.accent}30` : 'transparent',
                            color: theme.text 
                        }}
                        aria-label={overlayMode ? 'Modo sólido' : 'Modo overlay'} aria-pressed={overlayMode} title={overlayMode ? 'Modo Sólido' : 'Modo Overlay'}>
                        {overlayMode ? <Eye size={14} /> : <EyeOff size={14} />}
                    </button>

                    {/* Auto-refresh toggle */}
                    <button
                        onClick={() => setAutoRefresh(!autoRefresh)}
                        className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg transition-[transform,background-color] duration-200 active:scale-95"
                        style={{ 
                            backgroundColor: autoRefresh ? `${theme.accent}30` : 'transparent',
                            color: theme.text 
                        }}
                        aria-label="Actualización automática cada segundo" aria-pressed={autoRefresh} title="Auto-refresh cada 1s">
                        {autoRefresh ? <Play size={14} /> : <Pause size={14} />}
                    </button>

                    {/* Minimize */}
                    <button
                        onClick={() => setIsMinimized(!isMinimized)}
                        className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg transition-[transform,background-color] duration-200 active:scale-95"
                        style={{ color: theme.text }}
                        aria-label={isMinimized ? 'Expandir consola' : 'Minimizar consola'} aria-expanded={!isMinimized} title={isMinimized ? 'Expandir' : 'Minimizar'}>
                        {isMinimized ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                    </button>

                    {/* Close */}
                    <button
                        onClick={onClose}
                        className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg transition-[transform,background-color] duration-200 active:scale-95 hover:bg-red-500/20"
                        style={{ color: theme.text }}
                        aria-label="Cerrar consola de depuración" title="Cerrar (Ctrl+Shift+D)">
                        <X size={14} />
                    </button>
                </div>
            </div>

            {/* Content */}
            {!isMinimized && (
                <div 
                    className={`border-2 border-t-0 rounded-b-xl overflow-hidden transition-opacity duration-200 ${overlayMode ? 'pointer-events-none' : ''}`}
                    style={{
                        backgroundColor: overlayMode ? cardSurface(theme, '40') : cardSurface(theme, 'f5'),
                        borderColor: theme.accent,
                        backdropFilter: overlayMode ? 'blur(4px)' : 'blur(20px)',
                        opacity: overlayMode ? 0.85 : 1
                    }}
                    onMouseEnter={() => overlayMode && setOverlayMode(false)}
                >
                    
                    {/* Tabs */}
                    <div {...tabList.tabListProps} aria-label="Secciones de la consola" className="flex border-b overflow-x-auto no-scrollbar" style={{ borderColor: theme.border }}>
                        {tabs.map(tab => (
                            <button
                                key={tab.id}
                                type="button"
                                {...tabList.tabProps(tab.id)}
                                onClick={() => setActiveTab(tab.id)}
                                className="flex-1 min-h-[44px] flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 py-1.5 text-[9px] sm:text-xs font-bold uppercase tracking-wide transition-colors duration-200 whitespace-nowrap min-w-fit"
                                style={{
                                    backgroundColor: activeTab === tab.id ? `${theme.accent}20` : 'transparent',
                                    color: activeTab === tab.id ? readableAccent(theme) : theme.sub,
                                    borderBottom: activeTab === tab.id ? `2px solid ${theme.accent}` : 'none'
                                }}>
                                {tab.icon}
                                <span>{tab.label}</span>
                            </button>
                        ))}
                    </div>

                    {/* Tab Content */}
                    <div {...tabList.panelProps(activeTab)} className="p-4 overflow-y-auto max-h-[60dvh] pb-[calc(1rem+env(safe-area-inset-bottom))]">
                        {activeTab === 'override' && (
                            <OverrideTab
                                gameState={gameState}
                                theme={theme}
                                onForceTroll={onForceTroll}
                                onForceArchitect={onForceArchitect}
                                onForceRenuncia={onForceRenuncia}
                                onForceSifon={onForceSifon}
                                onForcePrisma={onForcePrisma}
                                onForcePrismaLite={onForcePrismaLite}
                                onForceBreakProtocol={onForceBreakProtocol}
                            />
                        )}

                        {activeTab === 'infinitum' && (
                            <InfinitumTab
                                gameState={gameState}
                                theme={theme}
                                excludeRoundId={excludeRoundId}
                            />
                        )}

                        {activeTab === 'reparto' && (
                            <RepartoTab
                                gameState={gameState}
                                theme={theme}
                                onForceImpostorIds={onForceImpostorIds}
                            />
                        )}

                        {activeTab === 'telemetry' && (
                            <TelemetryTab
                                gameState={gameState}
                                theme={theme}
                                excludeRoundId={excludeRoundId}
                            />
                        )}

                        {activeTab === 'state' && (
                            <StateTab
                                gameState={gameState}
                                theme={theme}
                            />
                        )}

                        {activeTab === 'tools' && (
                            <ToolsTab
                                gameState={gameState}
                                theme={theme}
                                excludeRoundId={excludeRoundId}
                                onImportState={onImportState}
                                onResetStats={onResetStats}
                            />
                        )}
                    </div>

                    {/* Footer - Shortcuts */}
                    <div className="px-4 py-2 border-t text-[10px] font-mono flex justify-between items-center"
                        style={{ 
                            borderColor: theme.border,
                            color: theme.sub,
                            backgroundColor: withAlpha(theme.bg, '80')
                        }}>
                        <div className="flex flex-wrap gap-3">
                            <span>⌘⇧D: Toggle</span>
                            <span>Ronda: {gameState.history.roundCounter}</span>
                            <span>Fase: {gameState.phase}</span>
                        </div>
                        <button 
                            onClick={() => setShowShortcuts(true)}
                            className="text-[9px] underline" style={{ color: theme.text }}
                        >
                            Ver Atajos (⌘⇧H)
                        </button>
                    </div>
                </div>
            )}

            {/* Shortcuts Modal */}
            {showShortcuts && (
                <div
                    ref={shortcutsDialogRef}
                    role="dialog"
                    aria-modal="true"
                    aria-label="Atajos de teclado"
                    className="fixed inset-0 z-[10001] bg-black/90 backdrop-blur-sm flex justify-center p-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] overflow-y-auto"
                    onClick={() => setShowShortcuts(false)}>
                    <div
                        className="w-full max-w-md my-auto rounded-2xl border-2 p-6"
                        style={{
                            backgroundColor: theme.cardBg,
                            borderColor: theme.accent
                        }}
                        onClick={(e) => e.stopPropagation()}>
                        
                        <h3 tabIndex={-1} data-dialog-initial className="text-lg font-black uppercase mb-4" style={{ color: theme.text }}>
                            ⌨️ Atajos de Teclado
                        </h3>
                        
                        <div className="space-y-2 text-xs">
                            {[
                                { keys: 'Ctrl+Shift+D', desc: 'Toggle Debug Console' },
                                { keys: 'Ctrl+Shift+1-6', desc: 'Cambiar de Tab' },
                                { keys: 'Ctrl+Shift+T', desc: 'Troll Aleatorio' },
                                { keys: 'Ctrl+Shift+A', desc: 'Toggle Arquitecto' },
                                { keys: 'Ctrl+Shift+H', desc: 'Esta Ayuda' },
                                { keys: 'Esc', desc: 'Cerrar Console' }
                            ].map((shortcut, i) => (
                                <div key={i} className="flex items-center justify-between p-2 rounded-lg"
                                    style={{ backgroundColor: withAlpha(theme.bg, '80') }}>
                                    <kbd 
                                        className="px-2 py-1 rounded font-mono text-[10px]"
                                        style={{ 
                                            backgroundColor: theme.accent,
                                            color: readableOn(theme.accent)
                                        }}>
                                        {shortcut.keys}
                                    </kbd>
                                    <span style={{ color: theme.sub }}>
                                        {shortcut.desc}
                                    </span>
                                </div>
                            ))}
                        </div>
                        
                        <button
                            onClick={() => setShowShortcuts(false)}
                            className="w-full mt-4 py-2 rounded-lg"
                            style={{
                                backgroundColor: theme.accent,
                                color: readableOn(theme.accent)
                            }}>
                            Cerrar
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

// ============================================================
// TAB: OVERRIDES
// ============================================================

const OverrideTab: React.FC<{
    gameState: GameState;
    theme: ThemeConfig;
    onForceTroll: (scenario: TrollScenario | null) => void;
    onForceArchitect: (force: boolean) => void;
    onForceRenuncia: (force: boolean) => void;
    onForceSifon: (force: boolean) => void;
    onForcePrisma: (force: boolean) => void;
    onForcePrismaLite: (force: boolean) => void;
    onForceBreakProtocol: (protocol: 'pandora' | 'mirror' | 'blind' | 'leteo' | null) => void;
}> = ({ gameState, theme, onForceTroll, onForceArchitect, onForceRenuncia, onForceSifon, onForcePrisma, onForcePrismaLite, onForceBreakProtocol }) => {
    
    const trollScenarios: { value: TrollScenario; label: string; desc: string }[] = [
        { value: 'espejo_total', label: '🪞 Espejo Total', desc: 'Todos impostores' },
        { value: 'civil_solitario', label: '👤 Civil Solitario', desc: 'Solo 1 civil' },
        { value: 'falsa_alarma', label: '😴 Falsa Alarma', desc: 'Todos civiles' }
    ];

    return (
        <div className="space-y-4">
            <p className="text-[10px] leading-relaxed" style={{ color: theme.sub }}>
                Todo lo que armes aquí se aplica a la <strong>próxima ronda</strong> y
                se consume al generarla. Mientras haya algo armado, la pantalla
                principal muestra el marco y el distintivo CENTINELA aunque
                cierres esta consola.
            </p>
            {/* Troll Events */}
            <div>
                <h3 className="text-sm font-black uppercase mb-2" style={{ color: theme.text }}>
                    🎭 Eventos Troll
                </h3>
                <div className="space-y-2">
                    {trollScenarios.map(scenario => (
                        <button
                            key={scenario.value}
                            type="button"
                            aria-pressed={gameState.debugState.forceTroll === scenario.value}
                            onClick={() => onForceTroll(
                                gameState.debugState.forceTroll === scenario.value ? null : scenario.value
                            )}
                            className="w-full text-left p-3 rounded-lg border transition-[transform,background-color,border-color] duration-200 active:scale-[0.98]"
                            style={{
                                backgroundColor: gameState.debugState.forceTroll === scenario.value 
                                    ? `${theme.accent}20` 
                                    : theme.cardBg,
                                borderColor: gameState.debugState.forceTroll === scenario.value
                                    ? theme.accent
                                    : theme.border
                            }}>
                            <div className="flex items-center justify-between">
                                <div>
                                    <div className="text-xs font-bold" style={{ color: theme.text }}>
                                        {scenario.label}
                                    </div>
                                    <div className="text-[10px]" style={{ color: theme.sub }}>
                                        {scenario.desc}
                                    </div>
                                </div>
                                {gameState.debugState.forceTroll === scenario.value && (
                                    <Zap size={14} style={{ color: readableAccent(theme) }} className="" />
                                )}
                            </div>
                        </button>
                    ))}
                </div>
            </div>

            {/* Protocolos */}
            <div>
                <h3 className="text-sm font-black uppercase mb-2" style={{ color: theme.text }}>
                    ⚡ Forzar Protocolos
                </h3>
                <div className="space-y-2">
                    <ToggleButton
                        label="🏛️ Arquitecto (solo si el 1.º es civil)"
                        active={gameState.debugState.forceArchitect}
                        onClick={() => onForceArchitect(!gameState.debugState.forceArchitect)}
                        theme={theme}
                    />
                    <ToggleButton
                        label="🛡️ Renuncia"
                        active={gameState.debugState.forceRenuncia || false}
                        onClick={() => onForceRenuncia(!gameState.debugState.forceRenuncia)}
                        theme={theme}
                    />
                    <ToggleButton
                        label="🌊 Sifón"
                        active={gameState.debugState.forceSifon || false}
                        onClick={() => onForceSifon(!gameState.debugState.forceSifon)}
                        theme={theme}
                    />
                    <ToggleButton
                        label="🌈 Prisma"
                        active={gameState.debugState.forcePrisma || false}
                        onClick={() => onForcePrisma(!gameState.debugState.forcePrisma)}
                        theme={theme}
                    />
                    <ToggleButton
                        label="✨ Prisma Lite"
                        active={gameState.debugState.forcePrismaLite || false}
                        onClick={() => onForcePrismaLite(!gameState.debugState.forcePrismaLite)}
                        theme={theme}
                    />
                </div>
            </div>

            {/* Protocolos de Ruptura de Paranoia */}
            <div>
                <h3 className="text-sm font-black uppercase mb-2" style={{ color: theme.text }}>
                    💥 Ruptura de Paranoia
                </h3>
                <div className="grid grid-cols-2 gap-2">
                    {(['leteo', 'pandora', 'mirror', 'blind'] as const).map(p => (
                        <button
                            key={p}
                            type="button"
                            aria-pressed={gameState.debugState.forceBreakProtocol === p}
                            onClick={() => onForceBreakProtocol(
                                gameState.debugState.forceBreakProtocol === p ? null : p
                            )}
                            className="w-full text-center p-3 rounded-lg border transition-[transform,background-color,border-color] duration-200 active:scale-[0.98] text-xs font-bold"
                            style={{
                                backgroundColor: gameState.debugState.forceBreakProtocol === p 
                                    ? `${theme.accent}20` 
                                    : theme.cardBg,
                                borderColor: gameState.debugState.forceBreakProtocol === p
                                    ? theme.accent
                                    : theme.border,
                                color: theme.text
                            }}
                        >
                            <span className="capitalize">{p === 'pandora' ? 'Pandora (Troll)' : p}</span>
                        </button>
                    ))}
                </div>
            </div>

            {/* Quick Stats */}
            <div className="grid grid-cols-2 gap-2">
                <StatCard
                    label="Jugadores"
                    value={gameState.players.length}
                    theme={theme}
                />
                <StatCard
                    label="Impostores"
                    value={gameState.impostorCount}
                    theme={theme}
                />
                <StatCard
                    label="Ronda"
                    value={gameState.history.roundCounter}
                    theme={theme}
                />
                <StatCard
                    label="Paranoia"
                    value={`${gameState.history.paranoiaLevel}%`}
                    theme={theme}
                />
            </div>
        </div>
    );
};

// ============================================================
// TAB: INFINITUM (métricas reales, sin probabilidad inventada)
// ============================================================

const InfinitumTab: React.FC<{
    gameState: GameState;
    theme: ThemeConfig;
    excludeRoundId?: string | null;
}> = ({ gameState, theme, excludeRoundId }) => {
    const stats = gameState.history.playerStats;
    // Telemetría real del último sorteo descifrado: es la foto del
    // primer sorteo que guardó el motor, no una estimación.
    const lastLog = gameState.history.matchLogs.find(log => log.id !== excludeRoundId);
    const lastTelemetry = new Map(
        (lastLog?.telemetry ?? []).map(t => [t.playerName, t.probabilityPercent]));

    const rows = gameState.players.map(player => {
        const vault = ownValue(stats, statsKeyForName(player.name));
        return {
            name: player.name,
            streak: vault?.metrics.civilStreak ?? 0,
            ratio: vault ? Math.round(vault.metrics.impostorRatio * 100) : null,
            quarantine: vault?.metrics.quarantineRounds ?? 0,
            sessions: vault?.metrics.totalSessions ?? 0,
            lastProbability: lastTelemetry.get(player.name),
        };
    }).sort((a, b) => b.streak - a.streak);

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase" style={{ color: theme.text }}>
                    ⚖️ Motor INFINITUM
                </h3>
                <div className="text-[10px] font-mono px-2 py-1 rounded-full"
                    style={{
                        backgroundColor: `${theme.accent}20`,
                        color: readableAccent(theme)
                    }}>
                    Paranoia: {gameState.history.paranoiaLevel}%
                </div>
            </div>

            <p className="text-[10px] leading-relaxed" style={{ color: theme.sub }}>
                Métricas reales que lee el motor. La última columna es la
                probabilidad del primer sorteo de la última ronda descifrada
                (telemetría guardada), no una predicción de la siguiente:
                el peso exacto depende también de categoría, enfriamiento
                y rupturas de paranoia.
            </p>

            <p className="text-[10px] leading-relaxed" style={{ color: theme.sub }}>
                Dificultad de la palabra: ajuste{' '}
                <strong style={{ color: theme.text }}>
                    {{ easy: 'Fácil', normal: 'Normal', hard: 'Difícil', auto: 'Automático' }[
                        gameState.settings.wordDifficulty ?? 'normal']}
                </strong>
                {lastLog?.wordDifficultyLevel
                    ? <> · última ronda descifrada:{' '}
                        <strong style={{ color: theme.text }}>
                            {{ easy: 'fácil', normal: 'normal', hard: 'difícil' }[lastLog.wordDifficultyLevel]}
                        </strong>
                        {lastLog.wordDifficultyTarget
                            ? ` (objetivo ${{ easy: 'fácil', normal: 'normal', hard: 'difícil' }[lastLog.wordDifficultyTarget]})`
                            : ' (sin objetivo)'}
                    </>
                    : ' · sin rondas con nivel registrado todavía'}
                . El nivel no se anuncia en carta ni en resultados.
            </p>

            <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-[9px] font-black uppercase tracking-wider px-2"
                    style={{ color: theme.sub }}>
                    <span className="flex-1 min-w-0">Jugador</span>
                    <span className="w-12 text-right">Racha</span>
                    <span className="w-12 text-right">Ratio</span>
                    <span className="w-14 text-right">Cuarent.</span>
                    <span className="w-14 text-right">Últ. sorteo</span>
                </div>
                {rows.map(row => (
                    <div key={row.name} className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs"
                        style={{ backgroundColor: withAlpha(theme.bg, '80') }}>
                        <span className="flex-1 min-w-0 truncate font-bold" style={{ color: theme.text }}>
                            {row.name}
                        </span>
                        <span className="w-12 text-right font-mono" style={{ color: theme.text }}>{row.streak}</span>
                        <span className="w-12 text-right font-mono" style={{ color: theme.text }}>
                            {row.ratio === null ? '—' : `${row.ratio}%`}
                        </span>
                        <span className="w-14 text-right font-mono"
                            style={{ color: row.quarantine > 0 ? readableAccent(theme) : theme.text }}>
                            {row.quarantine}
                        </span>
                        <span className="w-14 text-right font-mono" style={{ color: readableAccent(theme) }}>
                            {row.lastProbability === undefined ? '—' : `${row.lastProbability.toFixed(1)}%`}
                        </span>
                    </div>
                ))}
            </div>

            <div className="p-3 rounded-lg space-y-2 text-[10px]"
                style={{
                    backgroundColor: `${theme.accent}10`,
                    border: `1px solid ${theme.border}`
                }}>
                <div className="font-bold mb-1" style={{ color: theme.text }}>
                    🧬 Cómo reparte
                </div>
                <div style={{ color: theme.sub }}>
                    • <strong>Racha civil:</strong> sube el peso de impostor de forma logarítmica, sin tope propio; el peso final se acota a 3,5× la mediana de la mesa. (El ~2,5× es solo para elegir Oráculo o receptor de Renuncia.)
                </div>
                <div style={{ color: theme.sub }}>
                    • <strong>Cuarentena:</strong> quien acaba de ser impostor no repite de inmediato.
                </div>
                <div style={{ color: theme.sub }}>
                    • <strong>Paranoia &gt; 64:</strong> puede disparar una ruptura (Leteo, Espejo, Ciego o Pandora).
                </div>
            </div>
        </div>
    );
};

// ============================================================
// TAB: REPARTO (impostores forzados, un solo uso)
// ============================================================

const RepartoTab: React.FC<{
    gameState: GameState;
    theme: ThemeConfig;
    onForceImpostorIds: (ids: string[]) => void;
}> = ({ gameState, theme, onForceImpostorIds }) => {
    const forced = gameState.debugState.forceImpostorIds ?? [];
    const max = Math.max(1, Math.min(gameState.impostorCount, gameState.players.length - 1));
    const toggle = (id: string) => {
        if (forced.includes(id)) {
            onForceImpostorIds(forced.filter(f => f !== id));
        } else if (forced.length < max) {
            onForceImpostorIds([...forced, id]);
        }
    };

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase" style={{ color: theme.text }}>
                    👻 Forzar impostores
                </h3>
                <span className="text-[10px] font-mono px-2 py-1 rounded-full"
                    style={{ backgroundColor: `${theme.accent}20`, color: readableAccent(theme) }}>
                    {forced.length}/{max}
                </span>
            </div>

            <p className="text-[10px] leading-relaxed" style={{ color: theme.sub }}>
                Quien marques será impostor en la <strong>próxima ronda</strong> y el
                forzado se consume al generarla: no queda armado para partidas
                reales. El resto del reparto se sortea con normalidad. En una
                ronda Troll manda el escenario y esto no se aplica.
            </p>

            <div className="space-y-2">
                {gameState.players.map(player => {
                    const active = forced.includes(player.id);
                    const disabled = !active && forced.length >= max;
                    return (
                        <button
                            key={player.id}
                            type="button"
                            aria-pressed={active}
                            disabled={disabled}
                            onClick={() => toggle(player.id)}
                            className="w-full flex items-center justify-between gap-3 p-3 min-h-[44px] rounded-lg border transition-colors disabled:opacity-40"
                            style={{
                                backgroundColor: active ? `${theme.accent}20` : theme.cardBg,
                                borderColor: active ? theme.accent : theme.border,
                            }}>
                            <span className="text-xs font-bold truncate" style={{ color: theme.text }}>
                                {player.name}
                            </span>
                            <span className="text-[10px] font-black uppercase tracking-wider shrink-0"
                                style={{ color: active ? readableAccent(theme) : theme.sub }}>
                                {active ? 'Impostor forzado' : 'Auto'}
                            </span>
                        </button>
                    );
                })}
            </div>

            {forced.length > 0 && (
                <button
                    type="button"
                    onClick={() => onForceImpostorIds([])}
                    className="w-full py-2 min-h-[44px] rounded-lg border text-xs font-bold"
                    style={{
                        backgroundColor: theme.cardBg,
                        borderColor: theme.border,
                        color: theme.text
                    }}>
                    Desarmar reparto forzado
                </button>
            )}
        </div>
    );
};

// ============================================================
// TAB: TELEMETRY
// ============================================================

const TelemetryTab: React.FC<{
    gameState: GameState;
    theme: ThemeConfig;
    excludeRoundId?: string | null;
}> = ({ gameState, theme, excludeRoundId }) => {

    const visibleLogs = gameState.history.matchLogs
        .filter(log => log.id !== excludeRoundId);
    const lastLog = visibleLogs[0];
    const [showTimeline, setShowTimeline] = useState(false);
    
    return (
        <div className="space-y-4">
            <h3 className="text-sm font-black uppercase" style={{ color: theme.text }}>
                📊 Telemetría
            </h3>

            {lastLog ? (
                <div className="space-y-3">
                    {/* Basic Info */}
                    <div className="p-3 rounded-lg" style={{ backgroundColor: `${theme.accent}10` }}>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                            <div>
                                <span className="" style={{ color: theme.sub }}>Categoría:</span>
                                <span className="font-bold ml-2" style={{ color: theme.text }}>
                                    {lastLog.category}
                                </span>
                            </div>
                            <div>
                                <span className="" style={{ color: theme.sub }}>Palabra:</span>
                                <span className="font-bold ml-2" style={{ color: theme.text }}>
                                    {lastLog.word}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Timeline Toggle */}
                    <button
                        type="button"
                        aria-expanded={showTimeline}
                        onClick={() => setShowTimeline(!showTimeline)}
                        className="w-full p-2 rounded-lg border text-xs font-bold"
                        style={{
                            backgroundColor: theme.cardBg,
                            borderColor: theme.border,
                            color: theme.text
                        }}>
                        {showTimeline ? 'Ocultar' : 'Ver'} Timeline Histórico
                    </button>

                    {showTimeline && (
                        <div className="mt-4 p-4 rounded-xl border"
                            style={{
                                backgroundColor: withAlpha(theme.bg, '80'),
                                borderColor: theme.border
                            }}>
                            <h4 className="text-xs font-bold mb-3" style={{ color: theme.text }}>
                                📈 Últimas 20 Rondas
                            </h4>
                            
                            {/* Mini gráfico de quién ha sido impostor */}
                            <div className="space-y-1">
                                {visibleLogs.slice(0, 20).reverse().map((log, i) => (
                                    <div key={i} className="flex items-center gap-2">
                                        <span className="text-[9px] w-8 font-mono" style={{ color: theme.sub }}>
                                            #{log.round || i + 1}
                                        </span>
                                        <div className="flex-1 flex gap-0.5">
                                            {gameState.players.map((player, j) => {
                                                const wasImpostor = log.impostors.includes(player.name);
                                                return (
                                                    <div
                                                        key={j}
                                                        className="flex-1 h-4 rounded-sm transition-colors"
                                                        style={{
                                                            backgroundColor: wasImpostor 
                                                                ? '#ef4444' 
                                                                : `${theme.border}`,
                                                            opacity: wasImpostor ? 1 : 0.3
                                                        }}
                                                        title={`${player.name}: ${wasImpostor ? 'Impostor' : 'Civil'}`}
                                                    />
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                            
                            {/* Leyenda */}
                            <div className="mt-3 flex flex-wrap gap-2 text-[10px]">
                                {gameState.players.map((player, i) => (
                                    <div key={i} className="flex items-center gap-1">
                                        <div className="w-1.5 h-1.5 rounded-full bg-white/50" />
                                        <span style={{ color: theme.sub }}>{player.name}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Telemetry Details */}
                    {lastLog.telemetry && lastLog.telemetry.length > 0 && (
                        <div>
                            <div className="text-xs font-bold mb-2" style={{ color: theme.text }}>
                                🎯 Probabilidades de Selección
                            </div>
                            <div className="space-y-1">
                                {lastLog.telemetry
                                    .sort((a, b) => b.probabilityPercent - a.probabilityPercent)
                                    .slice(0, 5)
                                    .map((t, i) => (
                                    <div key={i} className="flex items-center gap-2 text-[10px]">
                                        <span className="w-20 truncate" style={{ color: theme.text }}>
                                            {t.playerName}
                                        </span>
                                        <div className="flex-1 h-2 rounded-full overflow-hidden"
                                            style={{ backgroundColor: theme.border }}>
                                            <div className="h-full transition-[width] duration-200"
                                                style={{
                                                    width: `${t.probabilityPercent}%`,
                                                    backgroundColor: theme.accent
                                                }} />
                                        </div>
                                        <span className="w-10 text-right font-mono" style={{ color: readableAccent(theme) }}>
                                            {t.probabilityPercent.toFixed(1)}%
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            ) : (
                <div className="text-center py-8" style={{ color: theme.sub }}>
                    <Terminal size={32} className="mx-auto mb-2 opacity-30" />
                    <p className="text-xs">No hay datos de telemetría aún</p>
                </div>
            )}
        </div>
    );
};

// ============================================================
// TAB: STATE
// ============================================================

const StateTab: React.FC<{
    gameState: GameState;
    theme: ThemeConfig;
}> = ({ gameState, theme }) => {
    
    const [expandedPlayer, setExpandedPlayer] = useState<string | null>(null);
    
    return (
        <div className="space-y-4">
            <h3 className="text-sm font-black uppercase" style={{ color: theme.text }}>
                👥 Estado de Jugadores
            </h3>

            <div className="space-y-2">
                {Object.entries(gameState.history.playerStats || {}).map(([key, vault]) => {
                    // Type assertion to ensure TS understands the shape of vault
                    const v = vault as InfinityVault;
                    return (
                        <div key={key}>
                            <button
                                type="button"
                                aria-expanded={expandedPlayer === key}
                                onClick={() => setExpandedPlayer(expandedPlayer === key ? null : key)}
                                className="w-full text-left p-2 rounded-lg transition-colors duration-200"
                                style={{
                                    backgroundColor: theme.cardBg,
                                    borderWidth: '1px',
                                    borderColor: theme.border
                                }}>
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold" style={{ color: theme.text }}>
                                        {key}
                                    </span>
                                    <div className="flex items-center gap-2">
                                        <span className="text-[10px] px-1.5 py-0.5 rounded-full"
                                            style={{ 
                                                backgroundColor: `${theme.accent}20`,
                                                color: readableAccent(theme) 
                                            }}>
                                            Streak: {v.metrics.civilStreak}
                                        </span>
                                        {expandedPlayer === key ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                    </div>
                                </div>
                            </button>

                            {expandedPlayer === key && (
                                <div className="mt-2 p-3 rounded-lg text-[10px] font-mono space-y-1"
                                    style={{ 
                                        backgroundColor: withAlpha(theme.bg, '80'),
                                        borderWidth: '1px',
                                        borderColor: theme.border
                                    }}>
                                    <div className="grid grid-cols-2 gap-2" style={{ color: theme.sub }}>
                                        <div>Sesiones: {v.metrics.totalSessions}</div>
                                        <div>Ratio Imp: {(v.metrics.impostorRatio * 100).toFixed(0)}%</div>
                                        <div>Veces impostor: {Math.round(v.metrics.impostorRatio * v.metrics.totalSessions)}</div>
                                        <div>Cuarentenas: {v.metrics.quarantineRounds}</div>
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

// ============================================================
// TAB: TOOLS
// ============================================================

const ToolsTab: React.FC<{
    gameState: GameState;
    theme: ThemeConfig;
    excludeRoundId?: string | null;
    onImportState: (state: string) => boolean;
    onResetStats: () => void;
}> = ({ gameState, theme, excludeRoundId, onImportState, onResetStats }) => {
    
    const [exportFormat, setExportFormat] = useState<'json' | 'csv' | 'txt'>('json');
    const [importStatus, setImportStatus] = useState<string | null>(null);
    const [confirmReset, setConfirmReset] = useState(false);
    useEffect(() => {
        if (!confirmReset) return;
        const t = window.setTimeout(() => setConfirmReset(false), CONFIRM_WINDOW_MS);
        return () => clearTimeout(t);
    }, [confirmReset]);

    const exportData = () => {
        // La ronda confirmada sin descifrar no sale ni en la exportación.
        const data = historyWithoutRound(gameState.history, excludeRoundId);
        
        if (exportFormat === 'json') {
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `entrevelo-historial-${Date.now()}.json`;
            a.click();
            URL.revokeObjectURL(url);
        } else if (exportFormat === 'csv') {
            const csv = buildHistoryCsv(data.matchLogs);
            const blob = new Blob([csv], { type: 'text/csv' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `entrevelo-historial-${Date.now()}.csv`;
            a.click();
            URL.revokeObjectURL(url);
        } else if (exportFormat === 'txt') {
            let txt = '═══════════════════════════════════\n';
            txt += `  ENTREVELO v${APP_VERSION} - HISTORIAL\n`;
            txt += `  Total Rondas: ${data.roundCounter}\n`;
            txt += `  Fecha: ${new Date().toLocaleString('es-ES')}\n`;
            txt += '═══════════════════════════════════\n\n';
            data.matchLogs.forEach((log, i) => {
                txt += `RONDA #${log.round || i + 1}\n`;
                txt += `├─ Palabra: ${log.word}\n`;
                txt += `├─ Categoría: ${log.category}\n`;
                txt += `└─ Impostores: ${log.impostors.join(', ')}\n\n`;
            });
            const blob = new Blob([txt], { type: 'text/plain' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `entrevelo-historial-${Date.now()}.txt`;
            a.click();
            URL.revokeObjectURL(url);
        }
    };

    return (
        <div className="space-y-4">
            
            {/* Diagnóstico copiable: sin secreto, para pegar a quien depura */}
            <ActionButton
                icon={<Terminal size={14} />}
                label="Copiar diagnóstico"
                desc="Versión, pantalla, ajustes y tamaños. Sin palabra, impostores ni nombres"
                onClick={async () => {
                    const report = buildDebugDiagnostics(gameState, {
                        now: new Date(),
                        viewportWidth: window.innerWidth,
                        viewportHeight: window.innerHeight,
                        devicePixelRatio: window.devicePixelRatio || 1,
                        userAgent: navigator.userAgent,
                        storageSizes: storageSizes(window.localStorage),
                        serviceWorkerControlled: !!navigator.serviceWorker?.controller,
                        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
                        online: navigator.onLine,
                    });
                    try {
                        await navigator.clipboard.writeText(report);
                        setImportStatus('Diagnóstico copiado: pégalo en el chat.');
                    } catch {
                        // Sin permiso de portapapeles: descargar el mismo texto.
                        const blob = new Blob([report], { type: 'text/plain' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `entrevelo-diagnostico-${Date.now()}.txt`;
                        a.click();
                        URL.revokeObjectURL(url);
                        setImportStatus('Sin portapapeles: diagnóstico descargado como .txt.');
                    }
                }}
                theme={theme}
            />

            {/* Export Section */}
            <div className="space-y-2 p-3 rounded-lg border" style={{ borderColor: theme.border }}>
                <div className="text-xs font-bold" style={{ color: theme.text }}>
                    Formato de Exportación
                </div>
                <div className="flex gap-2">
                    {(['json', 'csv', 'txt'] as const).map(format => (
                        <button
                            key={format}
                            type="button"
                            aria-pressed={exportFormat === format}
                            onClick={() => setExportFormat(format)}
                            className="flex-1 py-1.5 min-h-[44px] rounded-lg border text-xs font-bold uppercase transition-colors duration-200"
                            style={{
                                backgroundColor: exportFormat === format ? `${theme.accent}20` : theme.cardBg,
                                borderColor: exportFormat === format ? theme.accent : theme.border,
                                color: exportFormat === format ? readableAccent(theme) : theme.text
                            }}>
                            {format}
                        </button>
                    ))}
                </div>
                
                <button
                    onClick={exportData}
                    className="w-full flex items-center justify-center gap-2 py-3 min-h-[44px] rounded-lg mt-2 active:scale-95 transition-transform duration-200"
                    style={{
                        backgroundColor: theme.accent,
                        color: readableOn(theme.accent)
                    }}>
                    <Download size={14} />
                    <span className="text-xs font-bold">Descargar Historial</span>
                </button>
            </div>

            <ActionButton
                icon={<Upload size={14} />}
                label="Importar Estado"
                desc="Cargar estado desde JSON"
                onClick={() => {
                    const input = document.createElement('input');
                    input.type = 'file';
                    input.accept = '.json';
                    input.onchange = () => {
                        const file = input.files?.[0];
                        if (!file) return;
                        if (file.size > 5_000_000) {
                            setImportStatus('Archivo demasiado grande (máx. 5 MB).');
                            return;
                        }
                        const reader = new FileReader();
                        reader.onload = (event) => {
                            const ok = onImportState(event.target?.result as string);
                            setImportStatus(ok
                                ? 'Estado importado y saneado correctamente.'
                                : 'Error al importar estado: archivo no válido.');
                        };
                        reader.readAsText(file);
                    };
                    input.click();
                }}
                theme={theme}
            />

            <ActionButton
                icon={<Trash2 size={14} />}
                label="Reset Estadísticas"
                desc={confirmReset
                    ? '⚠️ Pulsa otra vez para borrar todas las estadísticas INFINITUM'
                    : '⚠️ Borrar todo el historial'}
                onClick={() => {
                    if (!confirmReset) {
                        setConfirmReset(true);
                        return;
                    }
                    setConfirmReset(false);
                    onResetStats();
                    setImportStatus('Estadísticas INFINITUM borradas.');
                }}
                theme={theme}
                danger
            />

            {importStatus && (
                <p role="status" aria-live="polite" className="text-xs font-bold" style={{ color: theme.text }}>
                    {importStatus}
                </p>
            )}

        </div>
    );
};

// ============================================================
// HELPER COMPONENTS
// ============================================================

const ToggleButton: React.FC<{
    label: string;
    active: boolean;
    onClick: () => void;
    theme: ThemeConfig;
}> = ({ label, active, onClick, theme }) => (
    <button
        onClick={onClick}
        className="w-full flex items-center justify-between p-2 min-h-[44px] rounded-lg border transition-colors duration-200" aria-pressed={active}
        style={{
            backgroundColor: active ? `${theme.accent}20` : theme.cardBg,
            borderColor: active ? theme.accent : theme.border
        }}>
        <span className="text-xs font-bold" style={{ color: theme.text }}>
            {label}
        </span>
        <div aria-hidden="true" className="w-8 h-4 rounded-full transition-colors duration-200 flex items-center px-0.5"
            style={{ backgroundColor: active ? theme.accent : theme.border }}>
            <div className={`w-3 h-3 rounded-full bg-white transition-transform duration-200 ${active ? 'translate-x-4' : 'translate-x-0'}`} />
        </div>
    </button>
);

const StatCard: React.FC<{
    label: string;
    value: string | number;
    theme: ThemeConfig;
}> = ({ label, value, theme }) => (
    <div className="p-2 rounded-lg text-center"
        style={{ backgroundColor: `${theme.accent}10` }}>
        <div className="text-[10px] uppercase" style={{ color: theme.sub }}>
            {label}
        </div>
        <div className="text-lg font-black" style={{ color: readableAccent(theme) }}>
            {value}
        </div>
    </div>
);

const ActionButton: React.FC<{
    icon: React.ReactNode;
    label: string;
    desc: string;
    onClick: () => void;
    theme: ThemeConfig;
    danger?: boolean;
}> = ({ icon, label, desc, onClick, theme, danger }) => (
    <button
        onClick={onClick}
        className="w-full flex items-start gap-3 p-3 rounded-lg border transition-[transform,background-color,border-color] duration-200 active:scale-[0.98]"
        style={{
            backgroundColor: theme.cardBg,
            borderColor: danger ? '#ef4444' : theme.border
        }}>
        <div className="shrink-0 p-1.5 rounded-lg"
            style={{ backgroundColor: danger ? 'rgba(239, 68, 68, 0.2)' : `${theme.accent}20` }}>
            <div style={{ color: danger ? '#ef4444' : readableAccent(theme) }}>
                {icon}
            </div>
        </div>
        <div className="flex-1 text-left">
            <div className="text-xs font-bold" style={{ color: theme.text }}>
                {label}
            </div>
            <div className="text-[10px]" style={{ color: theme.sub }}>
                {desc}
            </div>
        </div>
    </button>
);