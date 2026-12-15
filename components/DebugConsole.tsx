

import React, { useState, useEffect } from 'react';
import { 
    Bug, X, Eye, EyeOff, Zap, Brain, Download, 
    Upload, Play, Pause, SkipForward, Trash2,
    ChevronDown, ChevronUp, Settings, Terminal, BarChart3,
    Infinity, Crown
} from 'lucide-react';
import { GameState, TrollScenario, ThemeConfig, InfinityVault } from '../types';
 // Assuming we can use this for simulation

import { ownValue, statsKeyForName } from '../utils/identity';
import { buildHistoryCsv, historyWithoutRound } from '../utils/historyExport';
import { readableOn, withAlpha, readableAccent } from '../utils/color';
import { useDialogA11y } from '../hooks/useDialog';
import { CONFIRM_WINDOW_MS } from '../utils/confirmWindow';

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
    onExportState: () => void;
    onImportState: (state: string) => boolean;
    onResetStats: () => void;
    onSimulateRound: () => void;
}

type TabType = 'override' | 'infinitum' | 'telemetry' | 'state' | 'tools' | 'godmode';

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
    onExportState,
    onImportState,
    onResetStats,
    onSimulateRound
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
                const tabs: TabType[] = ['override', 'infinitum', 'telemetry', 'state', 'tools', 'godmode'];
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
        { id: 'godmode' as TabType, label: 'God Mode', icon: <Crown size={14} /> },
        { id: 'telemetry' as TabType, label: 'Telemetría', icon: <BarChart3 size={14} /> },
        { id: 'state' as TabType, label: 'Estado', icon: <Brain size={14} /> },
        { id: 'tools' as TabType, label: 'Tools', icon: <Settings size={14} /> }
    ];

    return (
        <div 
            className={`fixed z-[9999] ${isMinimized ? 'w-auto' : 'w-[min(90vw,42rem)]'}`}
            style={{
                left: 'max(1.25rem, env(safe-area-inset-left))',
                top: 'calc(1.25rem + env(safe-area-inset-top))',
                maxHeight: isMinimized ? 'auto' : '80dvh'
            }}>
            
            {/* Header - Draggable */}
            <div 
                className="flex items-center justify-between px-4 py-2 rounded-t-xl border-2 transition-all duration-300"
                style={{
                    backgroundColor: overlayMode ? withAlpha(theme.cardBg, '40') : theme.cardBg,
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
                        v9.5
                    </span>
                </div>

                <div className="flex items-center gap-1">
                    {/* Overlay Toggle */}
                    <button
                        onClick={() => setOverlayMode(!overlayMode)}
                        className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg transition-all hover:scale-110 active:scale-95"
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
                        className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg transition-all hover:scale-110 active:scale-95"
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
                        className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg transition-all hover:scale-110 active:scale-95"
                        style={{ color: theme.text }}
                        aria-label={isMinimized ? 'Expandir consola' : 'Minimizar consola'} aria-expanded={!isMinimized} title={isMinimized ? 'Expandir' : 'Minimizar'}>
                        {isMinimized ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                    </button>

                    {/* Close */}
                    <button
                        onClick={onClose}
                        className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg transition-all hover:scale-110 active:scale-95 hover:bg-red-500/20"
                        style={{ color: theme.text }}
                        aria-label="Cerrar consola de depuración" title="Cerrar (Ctrl+Shift+D)">
                        <X size={14} />
                    </button>
                </div>
            </div>

            {/* Content */}
            {!isMinimized && (
                <div 
                    className={`border-2 border-t-0 rounded-b-xl overflow-hidden transition-all duration-300 ${overlayMode ? 'pointer-events-none' : ''}`}
                    style={{
                        backgroundColor: overlayMode ? withAlpha(theme.cardBg, '40') : withAlpha(theme.cardBg, 'f5'),
                        borderColor: theme.accent,
                        backdropFilter: overlayMode ? 'blur(4px)' : 'blur(20px)',
                        opacity: overlayMode ? 0.85 : 1
                    }}
                    onMouseEnter={() => overlayMode && setOverlayMode(false)}
                >
                    
                    {/* Tabs */}
                    <div className="flex border-b overflow-x-auto no-scrollbar" style={{ borderColor: theme.border }}>
                        {tabs.map(tab => (
                            <button
                                key={tab.id}
                                type="button"
                                aria-label={tab.label}
                                aria-pressed={activeTab === tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                className="flex-1 min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 text-[10px] sm:text-xs font-bold uppercase tracking-wider transition-all whitespace-nowrap min-w-fit"
                                style={{
                                    backgroundColor: activeTab === tab.id ? `${theme.accent}20` : 'transparent',
                                    color: activeTab === tab.id ? readableAccent(theme) : theme.sub,
                                    borderBottom: activeTab === tab.id ? `2px solid ${theme.accent}` : 'none'
                                }}>
                                {tab.icon}
                                <span className="hidden sm:inline">{tab.label}</span>
                            </button>
                        ))}
                    </div>

                    {/* Tab Content */}
                    <div className="p-4 overflow-y-auto max-h-[60dvh] pb-[calc(1rem+env(safe-area-inset-bottom))]">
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
                            />
                        )}

                        {activeTab === 'godmode' && (
                            <GodModeTab
                                gameState={gameState}
                                theme={theme}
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
                                onExportState={onExportState}
                                onImportState={onImportState}
                                onResetStats={onResetStats}
                                onSimulateRound={onSimulateRound}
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
                            <span>Round: {gameState.history.roundCounter}</span>
                            <span>Phase: {gameState.phase}</span>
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
            {/* Troll Events */}
            <div>
                <h3 className="text-sm font-black uppercase mb-2" style={{ color: theme.text }}>
                    🎭 Eventos Troll
                </h3>
                <div className="space-y-2">
                    {trollScenarios.map(scenario => (
                        <button
                            key={scenario.value}
                            onClick={() => onForceTroll(
                                gameState.debugState.forceTroll === scenario.value ? null : scenario.value
                            )}
                            className="w-full text-left p-3 rounded-lg border transition-all hover:scale-[1.02] active:scale-[0.98]"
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
                        label="🏛️ Arquitecto"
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
                            onClick={() => onForceBreakProtocol(
                                gameState.debugState.forceBreakProtocol === p ? null : p
                            )}
                            className="w-full text-center p-3 rounded-lg border transition-all hover:scale-[1.02] active:scale-[0.98] text-xs font-bold"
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
// TAB: INFINITUM
// ============================================================

const InfinitumTab: React.FC<{
    gameState: GameState;
    theme: ThemeConfig;
}> = ({ gameState, theme }) => {
    
    // Simulate probability calculation based on current stats
    const calculateCurrentProbabilities = () => {
        const stats = gameState.history.playerStats;
        return gameState.players.map(player => {
            const vault = ownValue(stats, statsKeyForName(player.name));
            if (!vault) return { name: player.name, probability: 0, factors: [] };
            
            // Simplified factors for visualization
            const factors = [
                { 
                    name: 'Racha Civil', 
                    value: vault.metrics.civilStreak,
                    impact: vault.metrics.civilStreak * 15, // Approx +15% per round
                    color: '#10b981'
                },
                {
                    name: 'Ratio Impostor',
                    value: `${(vault.metrics.impostorRatio * 100).toFixed(0)}%`,
                    impact: vault.metrics.impostorRatio < 0.3 ? 20 : -10,
                    color: '#ef4444'
                },
                {
                    name: 'Cuarentena',
                    value: vault.metrics.quarantineRounds,
                    impact: vault.metrics.quarantineRounds > 0 ? -50 : 0,
                    color: '#f59e0b'
                }
            ];
            
            const totalImpact = Math.max(0, 50 + factors.reduce((sum, f) => sum + f.impact, 0)); // Base 50 + impact
            
            return {
                name: player.name,
                probability: Math.min(100, totalImpact),
                factors
            };
        }).sort((a, b) => b.probability - a.probability);
    };
    
    const probabilities = calculateCurrentProbabilities();
    const [selectedPlayer, setSelectedPlayer] = useState<string | null>(null);
    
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
            
            <p className="text-[10px]" style={{ color: theme.sub }}>
                Estimación burda para depurar, no la probabilidad real del motor:
                mezcla racha, ratio y cuarentena con pesos aproximados.
            </p>
            {/* Gráfico de probabilidades */}
            <div className="space-y-2">
                {probabilities.map((p, i) => (
                    <div key={i}>
                        <button
                            onClick={() => setSelectedPlayer(selectedPlayer === p.name ? null : p.name)}
                            className="w-full text-left">
                            <div className="flex items-center gap-2 mb-1">
                                <span className="text-xs font-bold w-24 truncate" style={{ color: theme.text }}>
                                    {p.name}
                                </span>
                                <div className="flex-1 h-3 rounded-full overflow-hidden relative"
                                    style={{ backgroundColor: theme.border }}>
                                    {/* Barra de probabilidad */}
                                    <div 
                                        className="h-full transition-all duration-1000 relative overflow-hidden"
                                        style={{
                                            width: `${p.probability}%`,
                                            backgroundColor: theme.accent
                                        }}>
                                        {/* Efecto shimmer */}
                                        <div 
                                            className="absolute inset-0 opacity-50 animate-shimmer"
                                            style={{
                                                background: `linear-gradient(90deg, transparent, rgba(255,255,255,0.3), transparent)`
                                            }}
                                        />
                                    </div>
                                    
                                </div>
                                <span className="text-xs font-mono w-12 text-right" style={{ color: readableAccent(theme) }}>
                                    {p.probability.toFixed(0)}%
                                </span>
                            </div>
                        </button>
                        
                        {/* Detalles expandibles */}
                        {selectedPlayer === p.name && (
                            <div className="mt-2 p-3 rounded-lg space-y-2 animate-in slide-in-from-top-2 duration-200"
                                style={{ 
                                    backgroundColor: withAlpha(theme.bg, '80'),
                                    border: `1px solid ${theme.border}`
                                }}>
                                {p.factors.map((factor, idx) => (
                                    <div key={idx} className="flex items-center justify-between text-[10px]">
                                        <span style={{ color: theme.sub }}>{factor.name}:</span>
                                        <div className="flex items-center gap-2">
                                            <span className="font-mono" style={{ color: theme.text }}>
                                                {factor.value}
                                            </span>
                                            <span 
                                                className="font-bold"
                                                style={{ color: factor.color }}
                                            >
                                                {factor.impact > 0 ? '+' : ''}{factor.impact}%
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                ))}
            </div>
            
            {/* Leyenda */}
            <div className="p-3 rounded-lg space-y-2 text-[10px]"
                style={{ 
                    backgroundColor: `${theme.accent}10`,
                    border: `1px solid ${theme.border}`
                }}>
                <div className="font-bold mb-1" style={{ color: theme.text }}>
                    🧬 Selección de Impostor (Infinitum)
                </div>
                <div style={{ color: theme.sub }}>
                    • <strong>Racha Civil:</strong> Aumenta la probabilidad base.
                </div>
                <div style={{ color: theme.sub }}>
                    • <strong>Cuarentena:</strong> Impide repetir como impostor a corto plazo.
                </div>
                
                <div className="font-bold mt-3 mb-1" style={{ color: theme.text }}>
                    👁️ Medidor Global de Paranoia
                </div>
                <div style={{ color: theme.sub }}>
                    La paranoia sube si el azar del grupo es demasiado predecible (ruptura con paranoia &gt; 64):
                </div>
                <div style={{ color: theme.sub }}>
                    • <strong>Patrón Espacial:</strong> +20% a +40% si los impostores rotan en asientos adyacentes (ej. Jugador 1 ➔ 2 ➔ 3).
                </div>
                <div style={{ color: theme.sub }}>
                    • <strong>El Repetidor:</strong> +5% a +15% si alguien es elegido impostor repetidas veces superando la frecuencia esperada del grupo.
                </div>
                <div style={{ color: theme.sub }}>
                    • <strong>Late Game:</strong> Sube por tiempo en rondas avanzadas (&gt;8).
                </div>
            </div>
            <style>{`
                @keyframes shimmer {
                    0% { transform: translateX(-100%); }
                    100% { transform: translateX(200%); }
                }
                .animate-shimmer {
                    animation: shimmer 2s infinite;
                }
            `}</style>
        </div>
    );
};

// ============================================================
// TAB: GOD MODE
// ============================================================

const GodModeTab: React.FC<{
    gameState: GameState;
    theme: ThemeConfig;
}> = ({ gameState, theme }) => {
    
    // Prototipo sin cablear: nadie consume estas asignaciones.
    // Se muestra deshabilitado para no prometer un efecto inexistente.
    const [assignments, setAssignments] = useState<Record<string, string>>({});
    
    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase" style={{ color: theme.text }}>
                    👑 Modo Dios
                </h3>
                <span className="text-[8px] px-2 py-1 rounded-full bg-purple-500/20 text-purple-400 font-bold">
                    SIN EFECTO
                </span>
            </div>
            
            <p className="text-[10px]" style={{ color: theme.sub }}>
                Prototipo sin efecto: estos selectores no cambian el reparto.
                Para forzar protocolos usa la pestaña Overrides.
            </p>
            
            {/* Lista de jugadores */}
            <div className="space-y-2">
                {gameState.players.map(player => (
                    <div 
                        key={player.id}
                        className="flex items-center gap-3 p-2 rounded-lg"
                        style={{ backgroundColor: withAlpha(theme.bg, '80') }}>
                        
                        <span className="text-xs font-bold flex-1" style={{ color: theme.text }}>
                            {player.name}
                        </span>
                        
                        {/* Selector de rol */}
                        <select
                            disabled
                            aria-label={`Rol forzado de ${player.name} (prototipo sin efecto)`}
                            value={assignments[player.id] || 'auto'}
                            onChange={(e) => setAssignments(prev => ({
                                ...prev,
                                [player.id]: e.target.value
                            }))}
                            className="text-xs px-2 py-1 min-h-[44px] rounded border disabled:opacity-50"
                            style={{
                                backgroundColor: theme.cardBg,
                                borderColor: theme.border,
                                color: theme.text
                            }}>
                            <option value="auto">🎲 Auto</option>
                            <option value="civil">🛡️ Civil</option>
                            <option value="impostor">💀 Impostor</option>
                            <option value="architect">👑 Arquitecto</option>
                            <option value="oracle">🔮 Oráculo</option>
                            <option value="magistrado">⚖️ Magistrado</option>
                        </select>
                    </div>
                ))}
            </div>
            
            {/* Validación */}
            {(() => {
                const impostorCount = Object.values(assignments).filter(r => r === 'impostor').length;
                const hasConflict = impostorCount > gameState.impostorCount;
                
                return (
                    <div 
                        className="p-3 rounded-lg border"
                        style={{
                            backgroundColor: hasConflict ? 'rgba(239, 68, 68, 0.1)' : `${theme.accent}10`,
                            borderColor: hasConflict ? '#ef4444' : theme.accent
                        }}>
                        <div className="text-xs font-bold mb-1" style={{ color: hasConflict ? '#ef4444' : theme.text }}>
                            {hasConflict ? '⚠️ Conflicto Detectado' : '✅ Configuración Válida'}
                        </div>
                        <div className="text-[10px]" style={{ color: hasConflict ? '#ef4444' : theme.sub }}>
                            {hasConflict 
                                ? `Tienes ${impostorCount} impostores asignados pero el límite es ${gameState.impostorCount}`
                                : `${impostorCount} impostor(es) asignado(s) de ${gameState.impostorCount} máximo`
                            }
                        </div>
                    </div>
                );
            })()}
            
            {/* Botones de acción */}
            <div className="flex gap-2">
                <button
                    disabled
                    onClick={() => setAssignments({})}
                    className="flex-1 py-2 min-h-[44px] rounded-lg border text-xs font-bold disabled:opacity-50"
                    style={{
                        backgroundColor: theme.cardBg,
                        borderColor: theme.border,
                        color: theme.text
                    }}>
                    Resetear
                </button>
                <button
                    disabled
                    className="flex-1 py-2 min-h-[44px] rounded-lg text-xs font-bold disabled:opacity-50"
                    style={{
                        backgroundColor: theme.accent,
                        color: readableOn(theme.accent)
                    }}>
                    Aplicar (sin efecto)
                </button>
            </div>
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
                                            <div className="h-full transition-all"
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
                                onClick={() => setExpandedPlayer(expandedPlayer === key ? null : key)}
                                className="w-full text-left p-2 rounded-lg transition-all"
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
    onExportState: () => void;
    onImportState: (state: string) => boolean;
    onResetStats: () => void;
    onSimulateRound: () => void;
}> = ({ gameState, theme, excludeRoundId, onImportState, onResetStats }) => {
    
    const [exportFormat, setExportFormat] = useState<'json' | 'csv' | 'txt'>('json');
    const [showSimulator, setShowSimulator] = useState(false);
    const simulatorDialogRef = useDialogA11y(showSimulator, () => setShowSimulator(false));
    const [simulationResults, setSimulationResults] = useState<Array<{ round: number; impostors: string[]; word: string; category: string }>>([]);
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
            a.download = `impostor_state_${Date.now()}.json`;
            a.click();
            URL.revokeObjectURL(url);
        } else if (exportFormat === 'csv') {
            const csv = buildHistoryCsv(data.matchLogs);
            const blob = new Blob([csv], { type: 'text/csv' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `impostor_history_${Date.now()}.csv`;
            a.click();
            URL.revokeObjectURL(url);
        } else if (exportFormat === 'txt') {
            let txt = '═══════════════════════════════════\n';
            txt += '  IMPOSTOR 9.0 - HISTORIAL\n';
            txt += `  Total Rondas: ${data.roundCounter}\n`;
            txt += `  Fecha: ${new Date().toLocaleString()}\n`;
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
            a.download = `impostor_history_${Date.now()}.txt`;
            a.click();
            URL.revokeObjectURL(url);
        }
    };

    const runSimulation = (rounds: number) => {
        // Simulación uniforme de juguete (no es INFINITUM).
        const results = [];
        const players = gameState.players.map(p => p.name);
        
        for (let i = 0; i < rounds; i++) {
            const impostor = players[Math.floor(Math.random() * players.length)];
            results.push({
                round: gameState.history.roundCounter + i + 1,
                impostors: [impostor],
                word: "Simulación",
                category: "Test"
            });
        }
        setSimulationResults(results);
    };

    return (
        <div className="space-y-4">
            
            {/* Simulator Button */}
            <button
                onClick={() => setShowSimulator(true)}
                className="w-full p-3 rounded-lg border"
                style={{
                    backgroundColor: theme.cardBg,
                    borderColor: theme.border
                }}>
                <div className="flex items-center gap-3">
                    <SkipForward size={14} style={{ color: readableAccent(theme) }} />
                    <div className="text-left">
                        <div className="text-xs font-bold" style={{ color: theme.text }}>
                            Simulador de Rondas
                        </div>
                        <div className="text-[10px]" style={{ color: theme.sub }}>
                            Ver probabilidades futuras
                        </div>
                    </div>
                </div>
            </button>

            {/* Export Section */}
            <div className="space-y-2 p-3 rounded-lg border" style={{ borderColor: theme.border }}>
                <div className="text-xs font-bold" style={{ color: theme.text }}>
                    Formato de Exportación
                </div>
                <div className="flex gap-2">
                    {(['json', 'csv', 'txt'] as const).map(format => (
                        <button
                            key={format}
                            onClick={() => setExportFormat(format)}
                            className="flex-1 py-1.5 rounded-lg border text-xs font-bold uppercase transition-all"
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
                    className="w-full flex items-center justify-center gap-2 py-3 rounded-lg mt-2 active:scale-95 transition-all"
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

            {/* Simulator Modal */}
            {showSimulator && (
                <div
                    ref={simulatorDialogRef}
                    role="dialog"
                    aria-modal="true"
                    aria-label="Simulador de rondas"
                    className="fixed inset-0 z-[10000] bg-black/80 backdrop-blur-sm flex justify-center p-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] overflow-y-auto"
                    onClick={() => setShowSimulator(false)}>
                    <div
                        className="w-full max-w-lg my-auto rounded-2xl border-2 p-6 max-h-[80dvh] overflow-y-auto"
                        style={{
                            backgroundColor: theme.cardBg,
                            borderColor: theme.accent
                        }}
                        onClick={(e) => e.stopPropagation()}>
                        
                        <div className="flex items-center justify-between mb-4">
                            <h3 tabIndex={-1} data-dialog-initial className="text-lg font-black uppercase" style={{ color: theme.text }}>
                                🔮 Simulador de Rondas
                            </h3>
                            <button type="button" aria-label="Cerrar simulador" onClick={() => setShowSimulator(false)}
                                className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg">
                                <X size={20} style={{ color: theme.text }} />
                            </button>
                        </div>
                        
                        {/* Controles */}
                        <div className="flex gap-2 mb-4">
                            {[5, 10, 20, 50].map(n => (
                                <button
                                    key={n}
                                    onClick={() => runSimulation(n)}
                                    className="flex-1 py-2 rounded-lg border text-xs font-bold"
                                    style={{
                                        backgroundColor: `${theme.accent}20`,
                                        borderColor: theme.accent,
                                        color: theme.text
                                    }}>
                                    {n} R
                                </button>
                            ))}
                        </div>
                        
                        {/* Resultados */}
                        {simulationResults.length > 0 && (
                            <div className="space-y-2">
                                {/* Análisis estadístico */}
                                <div className="mb-4 p-4 rounded-xl border-2"
                                    style={{
                                        backgroundColor: `${theme.accent}10`,
                                        borderColor: theme.accent
                                    }}>
                                    <h4 className="text-sm font-bold mb-2" style={{ color: theme.text }}>
                                        📊 Análisis de Simulación
                                    </h4>
                                    {(() => {
                                        const counts: Record<string, number> = {};
                                        simulationResults.forEach(r => {
                                            r.impostors.forEach((name: string) => {
                                                counts[name] = (counts[name] || 0) + 1;
                                            });
                                        });
                                        
                                        return Object.entries(counts)
                                            .sort(([,a], [,b]) => b - a)
                                            .slice(0, 5)
                                            .map(([name, count]) => (
                                                <div key={name} className="flex items-center gap-2 text-xs mb-1">
                                                    <span className="w-20 truncate" style={{ color: theme.text }}>{name}:</span>
                                                    <div className="flex-1 h-2 rounded-full overflow-hidden"
                                                        style={{ backgroundColor: theme.border }}>
                                                        <div 
                                                            className="h-full"
                                                            style={{
                                                                width: `${(count / simulationResults.length) * 100}%`,
                                                                backgroundColor: theme.accent
                                                            }}
                                                        />
                                                    </div>
                                                    <span className="font-mono" style={{ color: readableAccent(theme) }}>
                                                        {((count / simulationResults.length) * 100).toFixed(0)}%
                                                    </span>
                                                </div>
                                            ));
                                    })()}
                                </div>

                                <div className="text-xs opacity-50 text-center">
                                    Simulación uniforme de juguete: no usa INFINITUM ni el estado real. Resultados no guardados.
                                </div>
                            </div>
                        )}
                    </div>
                </div>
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
        className="w-full flex items-center justify-between p-2 rounded-lg border transition-all"
        style={{
            backgroundColor: active ? `${theme.accent}20` : theme.cardBg,
            borderColor: active ? theme.accent : theme.border
        }}>
        <span className="text-xs font-bold" style={{ color: theme.text }}>
            {label}
        </span>
        <div className={`w-8 h-4 rounded-full transition-all ${active ? 'justify-end' : 'justify-start'} flex items-center px-0.5`}
            style={{ backgroundColor: active ? theme.accent : theme.border }}>
            <div className="w-3 h-3 rounded-full bg-white" />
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
        className="w-full flex items-start gap-3 p-3 rounded-lg border transition-all hover:scale-[1.02] active:scale-[0.98]"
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