import React, { useState, useEffect, lazy, Suspense, useMemo, useCallback, startTransition } from 'react';
import { PLAYER_COLORS, THEMES, getTheme } from './constants';
import { ThemeName } from './types';
import { useGameState } from './hooks/useGameState';
import { useAudioSystem } from './hooks/useAudioSystem';
import { usePartyPrompts } from './hooks/usePartyPrompts';
import { useProgression } from './hooks/useProgression';
import { fireConfetti } from './utils/effects';
import { playSoundEffect } from './utils/audio';
import { useAdaptivePerformance } from './hooks/useAdaptivePerformance';
import { useDialogA11y } from './hooks/useDialog';
import { LoadingSpinner } from './components/LoadingSpinner';
import { resumePromptFor, sanitizeHistory, sanitizeSettings } from './utils/persistence';
import { IntroOverlay } from './components/Onboarding';
import { shouldShowIntro } from './utils/onboarding';
import { sanitizePlayers } from './utils/identity';
import { vibrate, setHapticsEnabled } from './utils/haptics';

// --- LAZY IMPORTS FOR AGGRESSIVE CODE SPLITTING ---
const Background = lazy(() => import('./components/Background').then(m => ({ default: m.Background })));
const PartyNotification = lazy(() => import('./components/PartyNotification').then(m => ({ default: m.PartyNotification })));
const CardShuffle = lazy(() => import('./components/CardShuffle').then(m => ({ default: m.CardShuffle })));
const DebugConsole = lazy(() => import('./components/DebugConsole').then(m => ({ default: m.DebugConsole })));
const MagistradoAnnouncement = lazy(() => import('./components/MagistradoAnnouncement').then(m => ({ default: m.MagistradoAnnouncement })));
const SettingsDrawer = lazy(() => import('./components/SettingsDrawer').then(m => ({ default: m.SettingsDrawer })));
const CategorySelector = lazy(() => import('./components/CategorySelector').then(m => ({ default: m.CategorySelector })));
const ManualView = lazy(() => import('./components/manual/ManualView').then(m => ({ default: m.ManualView })));
const SetupView = lazy(() => import('./components/views/SetupView').then(m => ({ default: m.SetupView })));
const RevealingView = lazy(() => import('./components/views/RevealingView').then(m => ({ default: m.RevealingView })));
const ResultsView = lazy(() => import('./components/views/ResultsView').then(m => ({ default: m.ResultsView })));
const OracleSelectionView = lazy(() => import('./components/views/OracleSelectionView').then(m => ({ default: m.OracleSelectionView })));
const UnlockNotification = lazy(() => import('./components/progression/UnlockNotification').then(m => ({ default: m.UnlockNotification })));

const preloadRevealingView = () =>
    import('./components/views/RevealingView').catch(() => {/* silencioso */});

const preloadResultsView = () =>
    import('./components/views/ResultsView').catch(() => {/* silencioso */});

const KONAMI_CODE = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','KeyB','KeyA'];

function App() {
    const {
        gameState, setGameState, savedPlayers, settingsPresets, architectOptions, architectRegenCount,
        restoredRound, userCategories, onboarding, activeExperiencePreset, actions
    } = useGameState();
    const [storageWarning, setStorageWarning] = useState(false);

    useEffect(() => {
        const onWarning = () => {
            setStorageWarning(true);
            setTimeout(() => setStorageWarning(false), 6000);
        };
        window.addEventListener('entrevelo:storage-warning', onWarning);
        return () => window.removeEventListener('entrevelo:storage-warning', onWarning);
    }, []);

    const [themeName, setThemeName] = useState<ThemeName>(() => {
        try {
            const stored = localStorage.getItem('impostor_theme_v1');
            return stored && stored in THEMES ? stored as ThemeName : 'luminous';
        } catch { return 'luminous'; }
    });

    const [volume, setVolumeState] = useState<number>(() => {
        try {
            const parsed = parseFloat(localStorage.getItem('impostor_volume_v1') || '0.15');
            return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0.15;
        } catch { return 0.15; }
    });

    const theme = useMemo(() => getTheme(themeName), [themeName]);

    // Volumen siempre finito y entre 0 y 1, venga de donde venga
    // (waveform, importación de configuración, restablecimiento).
    const setVolume = useCallback((next: number) => {
        if (Number.isFinite(next)) {
            setVolumeState(Math.min(1, Math.max(0, next)));
        }
    }, []);

    // El tema llega a progresión: gameState.theme es lo que lee el
    // motor de XP para contar rondas por tema, así que se sincroniza
    // con el tema visible en vez de quedarse en el inicial.
    useEffect(() => {
        setGameState(prev => prev.theme === themeName ? prev : { ...prev, theme: themeName });
    }, [themeName, setGameState]);

    const currentPlayerColor = useMemo(() => {
        const player = gameState.gameData[gameState.currentPlayerIndex] || gameState.players[gameState.currentPlayerIndex];
        if (player && player.avatarIdx !== undefined) {
            return PLAYER_COLORS[player.avatarIdx % PLAYER_COLORS.length];
        }
        return PLAYER_COLORS[gameState.currentPlayerIndex % PLAYER_COLORS.length];
    }, [gameState.currentPlayerIndex, gameState.gameData, gameState.players]);

    const [settingsOpen, setSettingsOpen] = useState(false);
    const [categoriesOpen, setCategoriesOpen] = useState(false);
    const [howToPlayOpen, setHowToPlayOpen] = useState(false);
    const openSettings = useCallback(() => setSettingsOpen(true), []);
    const closeSettings = useCallback(() => setSettingsOpen(false), []);
    const openCategories = useCallback(() => setCategoriesOpen(true), []);
    const closeCategories = useCallback(() => setCategoriesOpen(false), []);
    const openManual = useCallback(() => setHowToPlayOpen(true), []);
    const closeManual = useCallback(() => setHowToPlayOpen(false), []);
    const [isShuffling, setIsShuffling] = useState(false);

    const [isExiting, setIsExiting] = useState(false);
    const [isPixelating, setIsPixelating] = useState(false);
    const [transitionName, setTransitionName] = useState<string | null>(null);

    const [partyExpanded, setPartyExpanded] = useState(false);
    const [hydrationTimer, setHydrationTimer] = useState(0);
    const [showMagistradoAnnouncement, setShowMagistradoAnnouncement] = useState(false);

    useAudioSystem(gameState.settings.soundEnabled, volume);

    // Rendimiento efectivo (Fase 4): manual «siempre», o adaptativo
    // en «auto» si el frame time va sostenidamente lento.
    const perfPreference = gameState.settings.performancePreference
        ?? (gameState.settings.performanceMode ? 'on' : 'auto');
    const adaptiveLow = useAdaptivePerformance(perfPreference === 'auto');
    const performanceLow = perfPreference === 'on' || adaptiveLow;

    useEffect(() => {
        const root = document.documentElement;
        if (performanceLow) root.setAttribute('data-perf', 'low');
        else root.removeAttribute('data-perf');
        if (gameState.settings.highContrast) root.setAttribute('data-contrast', 'high');
        else root.removeAttribute('data-contrast');
        root.style.fontSize = gameState.settings.largeText ? '112.5%' : '';
    }, [performanceLow, gameState.settings.highContrast, gameState.settings.largeText]);
    const { partyPrompt, triggerPartyMessage, dismissPartyMessage } = usePartyPrompts(gameState);
    // Altavoz expandido no sobrevive al mensaje ni al cambio de fase:
    // el siguiente aviso no debe salir a pantalla completa sin pedirlo.
    useEffect(() => {
        if (!partyPrompt) setPartyExpanded(false);
    }, [partyPrompt]);
    useEffect(() => {
        if (gameState.phase !== 'setup' && gameState.phase !== 'results') {
            setPartyExpanded(false);
            dismissPartyMessage();
        }
        // Solo al cambiar de fase.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [gameState.phase]);
    const { pendingUnlocks, dismissUnlocks, getPlayerProgression } = useProgression(gameState);
    // Desbloqueos diferidos: se generan al confirmar la ronda, pero no
    // se muestran durante el debate (delatarían roles/logros de la
    // ronda). Solo tras descifrar resultados o al volver a setup.
    const [resultsDecrypted, setResultsDecrypted] = useState(false);
    useEffect(() => {
        if (gameState.phase !== 'results') setResultsDecrypted(false);
    }, [gameState.phase]);
    const unlocksVisible = gameState.phase === 'setup' ||
        (gameState.phase === 'results' && resultsDecrypted);

    const [, setKonamiSequence] = useState<string[]>([]);
    const [konamiActivated, setKonamiActivated] = useState(false);

    useEffect(() => {
        preloadRevealingView();
    }, []);

    // Avisar al registro PWA de la fase actual para diferir actualizaciones
    // del service worker hasta volver a setup (nunca a mitad de partida).
    useEffect(() => {
        window.dispatchEvent(new CustomEvent('entrevelo:phase', { detail: gameState.phase }));
    }, [gameState.phase]);

    useEffect(() => {
        if (gameState.phase === 'revealing') {
            preloadResultsView();
        }
    }, [gameState.phase]);

    useEffect(() => {
        // Debug solo en setup: el Konami no se escucha en revelado/debate.
        if (konamiActivated || gameState.phase !== 'setup') return;
        const handleKeyDown = (e: KeyboardEvent) => {
            setKonamiSequence(prev => {
                const newSeq = [...prev, e.code].slice(-10);
                if (JSON.stringify(newSeq) === JSON.stringify(KONAMI_CODE)) {
                    setKonamiActivated(true);
                    setGameState(prev => ({
                        ...prev,
                        debugState: { ...prev.debugState, isEnabled: true, easterEggUnlocked: true }
                    }));
                    void fireConfetti({ particleCount: performanceLow ? 50 : 200, spread: 160, origin: { y: 0.5 }, colors: ['#ff0000','#00ff00','#0000ff','#ffff00'] });
                    vibrate([100,50,100,50,200]);
                    setTimeout(() => alert('🎮 Código Konami activado.\n\nLa mesa te ha visto. Eso es todo.'), 100);
                    return [];
                }
                return newSeq;
            });
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [konamiActivated, performanceLow, gameState.phase]);

    useEffect(() => {
        try { localStorage.setItem('impostor_theme_v1', themeName); } catch { /* sin almacenamiento */ }
    }, [themeName]);
    // Interruptor global de vibración sincronizado con el ajuste.
    useEffect(() => {
        setHapticsEnabled(gameState.settings.hapticFeedback);
    }, [gameState.settings.hapticFeedback]);
    useEffect(() => {
        try { localStorage.setItem('impostor_volume_v1', String(volume)); } catch { /* sin almacenamiento */ }
    }, [volume]);

    // Al activarse el bloqueo de hidratación arranca la cuenta atrás.
    useEffect(() => {
        if (gameState.partyState.isHydrationLocked) setHydrationTimer(15);
    }, [gameState.partyState.isHydrationLocked]);

    useEffect(() => {
        let interval: number | undefined;
        if (gameState.partyState.isHydrationLocked && hydrationTimer > 0) {
            interval = window.setInterval(() => setHydrationTimer(prev => prev - 1), 1000);
        }
        return () => { if (interval !== undefined) clearInterval(interval); };
    }, [gameState.partyState.isHydrationLocked, hydrationTimer]);

    const [pendingGameResult, setPendingGameResult] = useState<{ hydrationTimer: number; startsRevealing: boolean } | null>(null);
    // Diálogo anti-spoiler de ronda restaurada: trampa de foco.
    // Escape no descarta la ronda (sería destructivo por accidente).
    const restoredDialogRef = useDialogA11y(
        !!restoredRound && gameState.phase === 'setup',
        () => { /* elegir explícitamente reanudar o abandonar */ }
    );

    const handleStartGame = () => {
        if (gameState.players.length < 3) return;
        playSoundEffect('confirm');
        if (gameState.settings.shuffleEnabled) {
            setIsShuffling(true);
            const result = actions.runGameGeneration();
            setPendingGameResult(result);
        } else {
            const result = actions.runGameGeneration();
            if (result && result.hydrationTimer > 0) setHydrationTimer(result.hydrationTimer);
            setIsExiting(false);
            setIsPixelating(false);
            setTransitionName(null);
            if (gameState.settings.partyMode && result.startsRevealing) setTimeout(() => triggerPartyMessage('revealing', 0), 300);
        }
    };

    const handleShuffleComplete = () => {
        setIsShuffling(false);
        if (pendingGameResult && pendingGameResult.hydrationTimer > 0) {
            setHydrationTimer(pendingGameResult.hydrationTimer);
        }
        setPendingGameResult(null);
        setIsExiting(false);
        setIsPixelating(false);
        setTransitionName(null);
        if (gameState.settings.partyMode && pendingGameResult?.startsRevealing) setTimeout(() => triggerPartyMessage('revealing', 0), 300);
    };

    const handleNextPlayer = useCallback((viewTime: number) => {
        if (isExiting) return;
        playSoundEffect('pass');
        setIsExiting(true);

        setTimeout(() => {
            startTransition(() => {
                setGameState(prev => {
                    const newData = [...prev.gameData];
                    if (newData[prev.currentPlayerIndex]) {
                        newData[prev.currentPlayerIndex].viewTime = viewTime;
                    }

                    const nextIndex = prev.currentPlayerIndex + 1;
                    const isLast = nextIndex >= prev.gameData.length;

                    if (isLast) {
                        // FIX: No saltar a 'results' si hay una decisión Renuncia pendiente.
                        // Esto ocurre cuando el candidato es el último jugador y aún no
                        // ha tomado su decisión (accept / reject / transfer).
                        if (prev.renunciaData && prev.renunciaData.decision === 'pending') {
                            setIsExiting(false);
                            return { ...prev, gameData: newData };
                        }

                        // Revelado completo: único punto de confirmación
                        // de la ronda (estadísticas/log/exhaustión).
                        if (prev.magistradoData) {
                            setTimeout(() => {
                                actions.confirmCurrentRound(newData);
                                setShowMagistradoAnnouncement(true);
                            }, 0);
                            setIsExiting(false);
                            return { ...prev, gameData: newData };
                        }
                        if (prev.settings.partyMode) {
                            setTimeout(() => triggerPartyMessage('results'), 500);
                        }
                        setIsExiting(false);
                        setTimeout(() => actions.confirmCurrentRound(newData), 0);
                        return { ...prev, gameData: newData };
                    }

                    if (prev.settings.partyMode) {
                        // El prompt es para quien recibe el móvil ahora.
                        setTimeout(() => triggerPartyMessage('revealing', nextIndex), 50);
                    }

                    if (prev.settings.passPhoneMode) {
                        setTransitionName(prev.gameData[nextIndex].name);
                        setTimeout(() => {
                            setIsExiting(true);
                            setTimeout(() => {
                                startTransition(() => {
                                    setTransitionName(null);
                                    setGameState(p => ({ ...p, currentPlayerIndex: nextIndex }));
                                    setIsExiting(false);
                                });
                            }, 300);
                        }, 2000);
                        return { ...prev, gameData: newData };
                    }

                    setTransitionName(null);
                    setIsExiting(false);
                    return { ...prev, gameData: newData, currentPlayerIndex: nextIndex };
                });
            });
        }, 300);
    }, [isExiting, triggerPartyMessage, actions]);

    const handleBackToSetup = () => {
        setIsPixelating(true);
        vibrate(10);
        setTimeout(() => {
            startTransition(() => {
                // Si la ronda no se confirmó, abandonarla no quema la
                // palabra ni mueve contadores; si se confirmó, solo limpia.
                actions.abandonRound();
            });
            setIsPixelating(false);
        }, 400);
    };

    const handleReplay = () => {
        if (gameState.partyState.isHydrationLocked) {
            // La pausa de hidratación se cumple en setup, no se salta
            // repitiendo directamente desde resultados.
            handleBackToSetup();
            return;
        }
        setIsPixelating(false);
        vibrate(10);
        handleStartGame();
    };

    const handleHydrationUnlock = () => {
        setGameState(prev => ({ ...prev, partyState: { ...prev.partyState, isHydrationLocked: false } }));
    };

    return (
        <div
            style={{
                background: theme.bg,
                color: theme.text,
                '--aura-border-gradient': themeName === 'aura'
                    ? 'linear-gradient(135deg, rgba(255,255,255,0.15), transparent)'
                    : (themeName === 'luminous' ? 'linear-gradient(135deg, rgba(0,0,0,0.1), transparent)' : 'none')
            } as React.CSSProperties}
            className={`w-full h-full relative overflow-hidden transition-colors duration-700 ${(themeName === 'aura' || themeName === 'luminous') ? 'aura-mode' : ''}`}
        >
            <Suspense fallback={<LoadingSpinner theme={theme} />}>
                <Background
                    theme={theme}
                    phase={gameState.phase}
                    isTroll={gameState.isTrollEvent}
                    activeColor={currentPlayerColor}
                    isParty={gameState.settings.partyMode}
                    performanceMode={performanceLow}
                />
            </Suspense>

            <Suspense fallback={null}>
                {isShuffling && (
                    <CardShuffle
                        players={gameState.players}
                        theme={theme}
                        onComplete={handleShuffleComplete}
                    />
                )}
            </Suspense>

            {gameState.settings.partyMode && partyPrompt && (() => {
                // Altavoz solo en momentos seguros: setup o resultados,
                // nunca tapando una carta secreta en revelado.
                const safeMoment = partyPrompt.phase !== 'revealing' &&
                    (gameState.phase === 'setup' || gameState.phase === 'results');
                const speaker = safeMoment && (gameState.settings.partySpeakerMode || partyExpanded);
                return (
                    <div className={speaker
                        ? 'contents'
                        : `absolute left-0 right-0 z-50 flex justify-center px-4 pointer-events-none ${gameState.phase === 'revealing' ? 'bottom-28' : 'top-20'}`}>
                        <Suspense fallback={null}>
                            <PartyNotification
                                prompt={partyPrompt.text}
                                theme={theme}
                                soundEnabled={gameState.settings.partyVoiceEnabled && gameState.settings.soundEnabled}
                                alcoholFree={gameState.settings.partyAlcoholFree}
                                speaker={speaker}
                                onExpand={safeMoment && !speaker ? () => setPartyExpanded(true) : undefined}
                                onDismiss={() => { setPartyExpanded(false); dismissPartyMessage(); }}
                            />
                        </Suspense>
                    </div>
                );
            })()}

            {showMagistradoAnnouncement && gameState.magistradoData && (
                <Suspense fallback={null}>
                    <MagistradoAnnouncement
                        alcaldeName={gameState.magistradoData.alcaldePlayerName}
                        theme={theme}
                        onContinue={() => {
                            setShowMagistradoAnnouncement(false);
                            setGameState(prev => ({ ...prev, phase: 'results' }));
                            if (gameState.settings.partyMode) setTimeout(() => triggerPartyMessage('results'), 500);
                        }}
                    />
                </Suspense>
            )}

            {/* Debug solo en setup: nunca accesible durante revelado/debate. */}
            {gameState.debugState.isEnabled && gameState.phase === 'setup' && (
                <Suspense fallback={null}>
                    <DebugConsole
                        gameState={gameState}
                        theme={theme}
                        onClose={() => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, isEnabled: false } }))}
                        onForceTroll={(scenario) => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, forceTroll: scenario } }))}
                        onForceArchitect={(force) => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, forceArchitect: force } }))}
                        onForceRenuncia={(force) => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, forceRenuncia: force } }))}
                        onForceSifon={(force) => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, forceSifon: force } }))}
                        onForcePrisma={(force) => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, forcePrisma: force } }))}
                        onForcePrismaLite={(force) => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, forcePrismaLite: force } }))}
                        onForceBreakProtocol={(protocol) => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, forceBreakProtocol: protocol } }))}
                        onExportState={() => {
                            // Nunca exportar una ronda en curso: fuera
                            // gameData, pendingRound y datos de protocolo.
                            const {
                                gameData: _gameData,
                                pendingRound: _pendingRound,
                                oracleSetup: _oracleSetup,
                                renunciaData: _renunciaData,
                                sifonData: _sifonData,
                                prismaData: _prismaData,
                                magistradoData: _magistradoData,
                                ...exportableState
                            } = gameState;
                            const state = JSON.stringify(exportableState, null, 2);
                            const blob = new Blob([state], { type: 'application/json' });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `impostor-state-${Date.now()}.json`;
                            a.click();
                        }}
                        onImportState={(stateStr) => {
                            try {
                                const imported = JSON.parse(stateStr);
                                if (!imported || typeof imported !== 'object') throw new Error('formato');
                                setGameState(prev => ({
                                    ...prev,
                                    ...imported,
                                    phase: 'setup',
                                    pendingRound: null,
                                    players: sanitizePlayers(imported.players).length >= 3
                                        ? sanitizePlayers(imported.players)
                                        : prev.players,
                                    gameData: [],
                                    history: sanitizeHistory(imported.history),
                                    settings: sanitizeSettings(imported.settings, prev.settings),
                                }));
                                alert('Estado importado y saneado correctamente');
                            } catch { alert('Error al importar estado'); }
                        }}
                        onResetStats={() => {
                            setGameState(prev => ({
                                ...prev,
                                history: { ...prev.history, playerStats: {}, matchLogs: [] }
                            }));
                        }}
                        onSimulateRound={() => {
                            setGameState(prev => ({
                                ...prev,
                                history: { ...prev.history, roundCounter: prev.history.roundCounter + 1 }
                            }));
                        }}
                    />
                </Suspense>
            )}

            <Suspense fallback={<LoadingSpinner theme={theme} />}>
                {gameState.phase === 'setup' && (
                    <SetupView
                        gameState={gameState}
                        setGameState={setGameState}
                        savedPlayers={savedPlayers}
                        onAddPlayer={actions.addPlayer}
                        onRemovePlayer={actions.removePlayer}
                        onSaveToBank={actions.saveToBank}
                        onDeleteFromBank={actions.deleteFromBank}
                        onUpdateSettings={actions.updateSettings}
                        onStartGame={handleStartGame}
                        onOpenSettings={openSettings}
                        onOpenCategories={openCategories}
                        theme={theme}
                        isPixelating={isPixelating}
                        hydrationTimer={hydrationTimer}
                        onHydrationUnlock={handleHydrationUnlock}
                        onCyclePlayerColor={actions.cyclePlayerColor}
                        onToggleCategory={actions.toggleCategory}
                        onToggleCollection={actions.toggleCollection}
                        onToggleAllCategories={actions.toggleAllCategories}
                        onSetCategories={actions.setCategories}
                        onToggleFavoriteCategory={actions.toggleFavoriteCategory}
                        onBlockCategory={actions.blockCategoryTemporarily}
                        themeName={themeName}
                        setThemeName={setThemeName}
                        volume={volume}
                        setVolume={setVolume}
                        onOpenHowToPlay={openManual}
                        settingsPresets={settingsPresets}
                        onSaveSettingsPreset={actions.saveSettingsPreset}
                        onLoadSettingsPreset={actions.loadSettingsPreset}
                        onDeleteSettingsPreset={actions.deleteSettingsPreset}
                        activeExperiencePreset={activeExperiencePreset}
                        canUndoPreset={!!gameState.settings.experiencePresetBackup}
                        onApplyPreset={actions.applyPreset}
                        onUndoPreset={actions.undoPreset}
                        userCategories={userCategories}
                        onUpsertUserCategory={actions.upsertUserCategory}
                        onDeleteUserCategory={actions.deleteUserCategory}
                        onImportUserCategories={actions.importUserCategories}
                        onExportUserCategoriesText={actions.exportUserCategoriesText}
                        onboarding={onboarding}
                        onProtocolExplained={actions.markProtocolExplained}
                    />
                )}

                {/* Fase previa del Arquitecto: decide la palabra con la
                    misma vista de carta; el revelado empieza después
                    por el primer jugador de setup (key fuerza remontaje
                    para que la puerta neutra vuelva a salir). */}

                {gameState.phase === 'oracle' && gameState.oracleSetup && !isShuffling && (
                    <OracleSelectionView
                        oraclePlayerId={gameState.oracleSetup.oraclePlayerId}
                        players={gameState.gameData}
                        availableHints={gameState.oracleSetup.availableHints}
                        civilWord={gameState.oracleSetup.civilWord}
                        theme={theme}
                        onHintSelected={actions.handleOracleSelection}
                        onAbandonRound={actions.abandonRound}
                    />
                )}

                {(gameState.phase === 'revealing' || gameState.phase === 'architect') && !isShuffling && (
                    <RevealingView
                        key={gameState.phase === 'architect' ? 'architect-decision' : 'revealing'}
                        gameState={gameState}
                        theme={theme}
                        currentPlayerColor={currentPlayerColor}
                        onNextPlayer={handleNextPlayer}
                        onOracleConfirm={actions.handleOracleConfirm}
                        onRenunciaDecision={actions.handleRenunciaDecision}
                        onRenunciaRoleSeen={actions.handleRenunciaRoleSeen}
                        onArchitectConfirm={actions.handleArchitectConfirm}
                        onArchitectRegenerate={actions.handleArchitectRegenerate}
                        onSifonDecision={actions.handleSifonDecision}
                        onPrismaDecision={actions.handlePrismaDecision}
                        architectOptions={architectOptions}
                        architectRegenCount={architectRegenCount}
                        onAbandonRound={actions.abandonRound}
                        isExiting={isExiting}
                        transitionName={transitionName}
                        onboarding={onboarding}
                        onProtocolExplained={actions.markProtocolExplained}
                        onOpenManual={openManual}
                    />
                )}

                {gameState.phase === 'results' && (
                    <ResultsView
                        gameState={gameState}
                        theme={theme}
                        onBack={handleBackToSetup}
                        onReplay={handleReplay}
                        currentPlayerColor={currentPlayerColor}
                        onNextPlayer={handleNextPlayer}
                        onOracleConfirm={actions.handleOracleConfirm}
                        onRenunciaDecision={actions.handleRenunciaDecision}
                        onRenunciaRoleSeen={actions.handleRenunciaRoleSeen}
                        isExiting={isExiting}
                        transitionName={transitionName}
                        getPlayerProgression={getPlayerProgression}
                        onRoundComplete={actions.recordRoundDuration}
                        onDecrypted={() => setResultsDecrypted(true)}
                        timerPaused={showMagistradoAnnouncement}
                    />
                )}
            </Suspense>

            {storageWarning && (
                <div role="status" className="absolute top-[calc(0.75rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[300] px-4 py-2 rounded-full text-[11px] font-bold shadow-xl"
                    style={{ backgroundColor: 'rgba(120,53,15,0.92)', color: '#fde68a' }}>
                    Almacenamiento casi lleno: se ha podado el historial para seguir guardando.
                </div>
            )}

            {/* Ronda restaurada tras recarga: pantalla neutra anti-spoiler */}
            {restoredRound && gameState.phase === 'setup' && (
                <div className="absolute inset-0 z-[250] flex items-center justify-center p-6"
                    style={{ backgroundColor: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(14px)' }}>
                    <div ref={restoredDialogRef} role="dialog" aria-modal="true"
                        aria-label={`Ronda en curso recuperada. Pasa el móvil a ${resumePromptFor(restoredRound).nextPlayerName}`}
                        className="w-full max-w-sm rounded-3xl border p-6 text-center space-y-4"
                        style={{ backgroundColor: theme.cardBg, borderColor: theme.border, color: theme.text }}>
                        <p className="text-[10px] font-black uppercase tracking-[0.25em] opacity-60">
                            Ronda en curso recuperada · {resumePromptFor(restoredRound).index + 1}/{resumePromptFor(restoredRound).total}
                        </p>
                        <h2 className="text-2xl font-black uppercase leading-tight">
                            Pasa el móvil a {resumePromptFor(restoredRound).nextPlayerName}
                        </h2>
                        <p className="text-xs opacity-70">
                            Nadie ha visto ningún rol en esta pantalla. Reanuda donde iba el revelado o abandona la ronda sin confirmar estadísticas.
                        </p>
                        <button
                            onClick={actions.resumeRestoredRound}
                            className="w-full py-3 rounded-2xl font-black uppercase tracking-wider text-xs active:scale-95 transition-transform"
                            style={{ backgroundColor: theme.accent, color: '#fff' }}
                        >
                            Reanudar revelado
                        </button>
                        <button
                            onClick={actions.discardRestoredRound}
                            className="w-full py-3 rounded-2xl font-black uppercase tracking-wider text-xs border active:scale-95 transition-transform"
                            style={{ borderColor: theme.border, color: theme.sub }}
                        >
                            Abandonar sin confirmar
                        </button>
                    </div>
                </div>
            )}

            {gameState.phase === 'setup' && !restoredRound &&
                shouldShowIntro(onboarding, gameState.history.roundCounter) && (
                <IntroOverlay
                    theme={theme}
                    hintMode={gameState.settings.hintMode}
                    onDone={actions.dismissIntro}
                    onOpenManual={() => { actions.dismissIntro(); setHowToPlayOpen(true); }}
                />
            )}

            {/* Progression Unlock Overlay */}
            {pendingUnlocks.length > 0 && unlocksVisible && (
                <Suspense fallback={null}>
                    <UnlockNotification
                        unlocks={pendingUnlocks}
                        theme={theme}
                        onDismiss={dismissUnlocks}
                    />
                </Suspense>
            )}

            <Suspense fallback={null}>
                <SettingsDrawer
                    isOpen={settingsOpen}
                    onClose={closeSettings}
                    theme={theme}
                    themeName={themeName}
                    setThemeName={setThemeName}
                    gameState={gameState}
                    onUpdateSettings={actions.updateSettings}
                    onOpenHowToPlay={openManual}
                    volume={volume}
                    setVolume={setVolume}
                    settingsPresets={settingsPresets}
                    onSaveSettingsPreset={actions.saveSettingsPreset}
                    onLoadSettingsPreset={actions.loadSettingsPreset}
                    onDeleteSettingsPreset={actions.deleteSettingsPreset}
                />

                <CategorySelector
                    isOpen={categoriesOpen}
                    onClose={closeCategories}
                    selectedCategories={gameState.settings.selectedCategories}
                    onToggleCategory={actions.toggleCategory}
                    onToggleCollection={actions.toggleCollection}
                    onToggleAll={actions.toggleAllCategories}
                    theme={theme}
                    favoriteCategories={gameState.settings.favoriteCategories}
                    onToggleFavoriteCategory={actions.toggleFavoriteCategory}
                    onBlockCategory={actions.blockCategoryTemporarily}
                    temporaryBlacklist={gameState.history.temporaryBlacklist}
                    onSetCategories={actions.setCategories}
                    userCategories={userCategories}
                    onUpsertUserCategory={actions.upsertUserCategory}
                    onDeleteUserCategory={actions.deleteUserCategory}
                    onImportUserCategories={actions.importUserCategories}
                    onExportUserCategoriesText={actions.exportUserCategoriesText}
                />

                <ManualView
                    isOpen={howToPlayOpen}
                    onClose={closeManual}
                    theme={theme}
                />
            </Suspense>
        </div>
    );
}

export default App;
