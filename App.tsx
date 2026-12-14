import React, { useState, useEffect, lazy, Suspense, useMemo, useCallback, useRef, startTransition } from 'react';
import { PLAYER_COLORS, THEMES, getTheme } from './constants';
import { ThemeName } from './types';
import { useGameState } from './hooks/useGameState';
import { useAudioSystem } from './hooks/useAudioSystem';
import { usePartyPrompts } from './hooks/usePartyPrompts';
import { useProgression } from './hooks/useProgression';
import { fireConfetti } from './utils/effects';
import { playSoundEffect } from './utils/audio';
import { useAdaptivePerformance } from './hooks/useAdaptivePerformance';
import { useWakeLock } from './hooks/useWakeLock';
import { useDialogA11y } from './hooks/useDialog';
import { LoadingSpinner } from './components/LoadingSpinner';
import { resumePromptFor, sanitizeHistory, sanitizeSettings } from './utils/persistence';
import { IntroOverlay } from './components/Onboarding';
import { shouldShowIntro } from './utils/onboarding';
import { sanitizePlayers } from './utils/identity';
import { vibrate, setHapticsEnabled } from './utils/haptics';
import { readableOn } from './utils/color';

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
        gameState, setGameState, savedPlayers, settingsPresets, categoryPresets, setCategoryPresets,
        architectOptions, architectRegenCount,
        restoredRound, userCategories, onboarding, activeExperiencePreset, actions
    } = useGameState();
    const gameStateRef = useRef(gameState);
    gameStateRef.current = gameState;
    const [storageWarning, setStorageWarning] = useState(false);
    const [konamiToast, setKonamiToast] = useState(false);
    const timeoutsRef = useRef<number[]>([]);
    const later = useCallback((fn: () => void, ms: number) => {
        timeoutsRef.current.push(window.setTimeout(fn, ms));
    }, []);
    useEffect(() => () => {
        timeoutsRef.current.forEach(id => window.clearTimeout(id));
        timeoutsRef.current = [];
    }, []);

    useEffect(() => {
        const onWarning = () => {
            setStorageWarning(true);
            later(() => setStorageWarning(false), 6000);
        };
        window.addEventListener('entrevelo:storage-warning', onWarning);
        return () => window.removeEventListener('entrevelo:storage-warning', onWarning);
    }, []);

    const [themeName, setThemeName] = useState<ThemeName>(() => {
        try {
            const stored = localStorage.getItem('impostor_theme_v1');
            return stored && Object.prototype.hasOwnProperty.call(THEMES, stored) ? stored as ThemeName : 'luminous';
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
    // Lazy de verdad: los chunks de ajustes/categorías/manual no se
    // descargan ni se montan hasta la primera apertura; después
    // quedan montados para conservar animación de cierre y estado.
    const [settingsEverOpen, setSettingsEverOpen] = useState(false);
    const [categoriesEverOpen, setCategoriesEverOpen] = useState(false);
    const [manualEverOpen, setManualEverOpen] = useState(false);
    const openSettings = useCallback(() => { setSettingsEverOpen(true); setSettingsOpen(true); }, []);
    const closeSettings = useCallback(() => setSettingsOpen(false), []);
    const openCategories = useCallback(() => { setCategoriesEverOpen(true); setCategoriesOpen(true); }, []);
    const closeCategories = useCallback(() => setCategoriesOpen(false), []);
    const openManual = useCallback(() => { setManualEverOpen(true); setHowToPlayOpen(true); }, []);
    const closeManual = useCallback(() => setHowToPlayOpen(false), []);
    const [isShuffling, setIsShuffling] = useState(false);

    const [isExiting, setIsExiting] = useState(false);
    const [isPixelating, setIsPixelating] = useState(false);
    // Puerta neutra entre jugadores: espera a que quien recibe el
    // móvil confirme con un toque. Vive en gameState para persistir
    // si hay recarga con el móvil ya de mano en mano.
    const pendingNextIndex = gameState.pendingNextIndex ?? null;
    const transitionName = pendingNextIndex !== null
        ? gameState.gameData[pendingNextIndex]?.name ?? null
        : null;
    const setPendingNextIndex = useCallback((next: number | null) => {
        setGameState(prev => prev.pendingNextIndex === next
            ? prev
            : { ...prev, pendingNextIndex: next });
    }, [setGameState]);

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
    // se muestran durante el debate ni al salir sin revelar (delatarían
    // roles/logros de la ronda que la mesa aún debate). Solo tras
    // descifrar esa ronda; si se sale sin descifrar, quedan en cola
    // para la siguiente ronda descifrada.
    const [resultsDecrypted, setResultsDecrypted] = useState(false);
    const [lastDecryptedRoundId, setLastDecryptedRoundId] = useState<string | null>(null);
    useEffect(() => {
        if (gameState.phase !== 'results') setResultsDecrypted(false);
    }, [gameState.phase]);
    const latestConfirmedRoundId = gameState.history.matchLogs[0]?.id ?? null;
    const unlocksVisible = (gameState.phase === 'results' && resultsDecrypted) ||
        (gameState.phase === 'setup' && lastDecryptedRoundId !== null &&
            lastDecryptedRoundId === latestConfirmedRoundId);
    const nightSummaryExcludeRoundId = latestConfirmedRoundId &&
        lastDecryptedRoundId !== latestConfirmedRoundId
        ? latestConfirmedRoundId
        : null;

    const konamiSequenceRef = useRef<string[]>([]);
    const [konamiActivated, setKonamiActivated] = useState(false);

    useEffect(() => {
        const idle = window.requestIdleCallback
            ? window.requestIdleCallback(() => preloadRevealingView(), { timeout: 4000 })
            : window.setTimeout(preloadRevealingView, 1500);
        return () => {
            if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
            else window.clearTimeout(idle);
        };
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

    // Pantalla encendida solo mientras el móvil pasa de mano en mano
    // (decisiones previas y revelado). En setup y debate/reposo se
    // suelta: que duerma ahorra batería y calor sobre la mesa.
    useWakeLock(
        gameState.phase === 'revealing' ||
        gameState.phase === 'architect' ||
        gameState.phase === 'oracle'
    );

    useEffect(() => {
        // Debug solo en setup: el Konami no se escucha en revelado/debate.
        if (konamiActivated || gameState.phase !== 'setup') return;
        const handleKeyDown = (e: KeyboardEvent) => {
            const newSeq = [...konamiSequenceRef.current, e.code].slice(-10);
            konamiSequenceRef.current = newSeq;
            if (JSON.stringify(newSeq) !== JSON.stringify(KONAMI_CODE)) return;
            konamiSequenceRef.current = [];
            setKonamiActivated(true);
            setGameState(prev => ({
                ...prev,
                debugState: { ...prev.debugState, isEnabled: true, easterEggUnlocked: true }
            }));
            void fireConfetti({ particleCount: performanceLow ? 50 : 200, spread: 160, origin: { y: 0.5 }, colors: ['#ff0000','#00ff00','#0000ff','#ffff00'] });
            vibrate([100,50,100,50,200]);
            setKonamiToast(true);
            later(() => setKonamiToast(false), 4000);
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [konamiActivated, performanceLow, gameState.phase, later, setGameState]);

    useEffect(() => {
        try {
            if (localStorage.getItem('impostor_theme_v1') !== themeName) {
                localStorage.setItem('impostor_theme_v1', themeName);
            }
        } catch { /* sin almacenamiento */ }
    }, [themeName]);
    // Reposo: tras 30 s sin tocar nada, las animaciones decorativas
    // en bucle se pausan (CSS [data-idle]) para no calentar el móvil
    // dejado sobre la mesa en setup/resultados. Cualquier toque o
    // tecla las reanuda al instante; al ocultar la pestaña también.
    useEffect(() => {
        const root = document.documentElement;
        let timer = 0;
        const arm = () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(() => root.setAttribute('data-idle', 'true'), 30000);
        };
        const wake = () => { root.removeAttribute('data-idle'); arm(); };
        const onVisibility = () => {
            if (document.hidden) root.setAttribute('data-idle', 'true');
            else wake();
        };
        // Mover el ratón también despierta (escritorio), pero solo
        // si ya hay reposo: sin re-armar el temporizador en cada
        // movimiento cuando la app está activa.
        const wakeOnMove = () => { if (root.hasAttribute('data-idle')) wake(); };
        arm();
        window.addEventListener('pointerdown', wake, { passive: true });
        window.addEventListener('pointermove', wakeOnMove, { passive: true });
        window.addEventListener('keydown', wake);
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            window.clearTimeout(timer);
            root.removeAttribute('data-idle');
            window.removeEventListener('pointerdown', wake);
            window.removeEventListener('pointermove', wakeOnMove);
            window.removeEventListener('keydown', wake);
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, []);
    // Interruptor global de vibración sincronizado con el ajuste.
    useEffect(() => {
        setHapticsEnabled(gameState.settings.hapticFeedback);
    }, [gameState.settings.hapticFeedback]);
    useEffect(() => {
        // Arrastrar el deslizador no debe escribir en disco en cada
        // paso: se guarda al soltar (debounce) y solo si cambió.
        const timer = setTimeout(() => {
            try {
                if (localStorage.getItem('impostor_volume_v1') !== String(volume)) {
                    localStorage.setItem('impostor_volume_v1', String(volume));
                }
            } catch { /* sin almacenamiento */ }
        }, 400);
        return () => clearTimeout(timer);
    }, [volume]);

    // Hidratación por deadline: con pestaña oculta el intervalo se
    // estrangula y contar ticks alargaría la pausa.
    useEffect(() => {
        if (!gameState.partyState.isHydrationLocked) return;
        const deadline = Date.now() + 15000;
        setHydrationTimer(15);
        const tick = () => {
            setHydrationTimer(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
        };
        const interval = window.setInterval(tick, 250);
        return () => window.clearInterval(interval);
    }, [gameState.partyState.isHydrationLocked]);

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
            setPendingNextIndex(null);
            if (gameState.settings.partyMode && result.startsRevealing) later(() => triggerPartyMessage('revealing', 0), 300);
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
        setPendingNextIndex(null);
        if (gameState.settings.partyMode && pendingGameResult?.startsRevealing) later(() => triggerPartyMessage('revealing', 0), 300);
    };

    const handleNextPlayer = useCallback((viewTime: number) => {
        if (isExiting) return;
        playSoundEffect('pass');
        setIsExiting(true);

        later(() => {
            // Calcular desde el estado vigente sin efectos dentro del
            // updater (StrictMode puede invocarlo dos veces) y sin
            // mutar el jugador de prev: copia del jugador actual.
            const prev = gameStateRef.current;
            const newData = prev.gameData.map((player, index) =>
                index === prev.currentPlayerIndex ? { ...player, viewTime } : player
            );
            const nextIndex = prev.currentPlayerIndex + 1;
            const isLast = nextIndex >= prev.gameData.length;

            if (isLast) {
                // No saltar a 'results' si hay una decisión Renuncia
                // pendiente (candidato último sin decidir).
                if (prev.renunciaData && prev.renunciaData.decision === 'pending') {
                    startTransition(() => setGameState({ ...prev, gameData: newData }));
                    setIsExiting(false);
                    return;
                }
                // Revelado completo: único punto de confirmación.
                startTransition(() => setGameState({ ...prev, gameData: newData }));
                setIsExiting(false);
                if (prev.magistradoData) {
                    later(() => {
                        actions.confirmCurrentRound(newData);
                        setShowMagistradoAnnouncement(true);
                    }, 0);
                } else {
                    if (prev.settings.partyMode) {
                        later(() => triggerPartyMessage('results'), 500);
                    }
                    later(() => actions.confirmCurrentRound(newData), 0);
                }
                return;
            }

            if (prev.settings.passPhoneMode) {
                startTransition(() => setGameState({
                    ...prev, gameData: newData, pendingNextIndex: nextIndex,
                }));
                setIsExiting(false);
                return;
            }

            if (prev.settings.partyMode) {
                later(() => triggerPartyMessage('revealing', nextIndex), 50);
            }
            startTransition(() => setGameState({
                ...prev, gameData: newData,
                currentPlayerIndex: nextIndex, pendingNextIndex: null,
            }));
            setIsExiting(false);
        }, 300);
    }, [isExiting, triggerPartyMessage, actions, later]);

    const handleTransitionConfirm = useCallback(() => {
        if (pendingNextIndex === null) return;
        const nextIndex = pendingNextIndex;
        startTransition(() => {
            setGameState(p => ({ ...p, currentPlayerIndex: nextIndex, pendingNextIndex: null }));
        });
        if (gameState.settings.partyMode) {
            later(() => triggerPartyMessage('revealing', nextIndex), 50);
        }
    }, [pendingNextIndex, gameState.settings.partyMode, triggerPartyMessage, later]);

    const handleBackToSetup = () => {
        setPendingNextIndex(null);
        setIsPixelating(true);
        vibrate(10);
        later(() => {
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
                    isTroll={gameState.isTrollEvent && gameState.phase === 'results' && resultsDecrypted}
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
                            if (gameState.settings.partyMode) later(() => triggerPartyMessage('results'), 500);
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
                            URL.revokeObjectURL(url);
                        }}
                        onImportState={(stateStr) => {
                            try {
                                const imported = JSON.parse(stateStr);
                                if (!imported || typeof imported !== 'object') throw new Error('formato');
                                const importedPlayers = sanitizePlayers(imported.players);
                                setGameState(prev => ({
                                    ...prev,
                                    phase: 'setup',
                                    pendingRound: null,
                                    pendingNextIndex: null,
                                    currentPlayerIndex: 0,
                                    players: importedPlayers.length >= 3
                                        ? importedPlayers
                                        : prev.players,
                                    impostorCount: typeof imported.impostorCount === 'number' &&
                                        Number.isFinite(imported.impostorCount)
                                        ? Math.min(5, Math.max(1, Math.round(imported.impostorCount)))
                                        : prev.impostorCount,
                                    gameData: [],
                                    oracleSetup: undefined,
                                    renunciaData: undefined,
                                    sifonData: undefined,
                                    prismaData: undefined,
                                    magistradoData: undefined,
                                    isTrollEvent: false,
                                    trollScenario: null,
                                    isArchitectRound: false,
                                    // Nunca importar flags debug forzados.
                                    debugState: { ...prev.debugState, forceTroll: null, forceArchitect: false, forceRenuncia: false, forceSifon: false, forcePrisma: false, forcePrismaLite: false, forceBreakProtocol: null },
                                    partyState: { ...prev.partyState, isHydrationLocked: false },
                                    history: sanitizeHistory(imported.history),
                                    settings: sanitizeSettings(imported.settings, prev.settings),
                                }));
                                return true;
                            } catch { return false; }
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
                        categoryPresets={categoryPresets}
                        onCategoryPresetsChange={setCategoryPresets}
                        onboarding={onboarding}
                        onProtocolExplained={actions.markProtocolExplained}
                        nightSummaryExcludeRoundId={nightSummaryExcludeRoundId}
                        getPlayerProgression={getPlayerProgression}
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
                        key={`${gameState.phase}-${gameState.pendingRound?.id ?? 'sin-ronda'}`}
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
                        onTransitionConfirm={handleTransitionConfirm}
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
                        onDecrypted={() => {
                            setResultsDecrypted(true);
                            setLastDecryptedRoundId(
                                gameState.pendingRound?.id ?? latestConfirmedRoundId);
                        }}
                        timerPaused={showMagistradoAnnouncement}
                    />
                )}
            </Suspense>

            {konamiToast && (
                <div role="status" className="absolute top-[calc(0.75rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[300] px-4 py-2 rounded-full text-[11px] font-bold shadow-xl text-center max-w-[calc(100vw-2rem)]"
                    style={{ backgroundColor: theme.cardBg, color: theme.text, border: `1px solid ${theme.accent}` }}>
                    🎮 Código Konami activado. La mesa te ha visto. Eso es todo.
                </div>
            )}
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
                            Ronda en curso recuperada{restoredRound.phase === 'revealing' ? ` · ${resumePromptFor(restoredRound).index + 1}/${resumePromptFor(restoredRound).total}` : ''}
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
                            style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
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
                    onOpenManual={() => { actions.dismissIntro(); openManual(); }}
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
                {settingsEverOpen && (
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
                )}

                {/* En layout con pestañas el selector vive inline en setup;
                    montar también el modal duplicaba estado y su foto vieja
                    de conjuntos podía pisar los guardados en el inline. */}
                {!gameState.settings.useTabbedLayout && categoriesEverOpen && (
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
                    categoryPresets={categoryPresets}
                    onCategoryPresetsChange={setCategoryPresets}
                />
                )}

                {manualEverOpen && (
                <ManualView
                    isOpen={howToPlayOpen}
                    onClose={closeManual}
                    theme={theme}
                />
                )}
            </Suspense>
        </div>
    );
}

export default App;
