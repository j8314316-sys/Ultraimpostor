import React, { useState, useEffect, lazy, Suspense, useMemo, useCallback, useRef, startTransition } from 'react';
import { playerColor, THEMES, getTheme } from './constants';
import { ThemeName } from './types';
import { useGameState } from './hooks/useGameState';
import { useAudioSystem } from './hooks/useAudioSystem';
import { usePartyPrompts } from './hooks/usePartyPrompts';
import { useProgression, preloadProgressionEngine } from './hooks/useProgression';
import { fireConfetti } from './utils/effects';
import { playSoundEffect } from './utils/audio';
import { useAdaptivePerformance } from './hooks/useAdaptivePerformance';
import { useWakeLock } from './hooks/useWakeLock';
import { useDialogA11y } from './hooks/useDialog';
import { LoadingSpinner } from './components/LoadingSpinner';
import { OptionalBoundary, ChunkFallback } from './components/ErrorBoundary';
import { corruptLoadWarningMessage, emptyHistory, parseImportedGameState, resumePromptFor, sanitizeSettings, storageWarningMessage } from './utils/persistence';
import { applyUiFont, resolveThemeFont, sanitizeUiFont } from './utils/uiFont';
import { applyMaterialMode, materialTheme, resolveMaterialScheme, sanitizeMaterialScheme } from './utils/material';
import { IntroOverlay } from './components/Onboarding';
import { shouldShowIntro } from './utils/onboarding';
import { clampImpostorCount, sanitizePlayerList } from './utils/identity';
import { clearedDebugForces } from './utils/debugForces';
import { vibrate, setHapticsEnabled } from './utils/haptics';
import { readableOn } from './utils/color';
import { preloadCategoryCatalog } from './categories';
import { isSharedStorageKey, themeColorFromBg } from './utils/pwaSupport';
import { applySealedPreview, effectiveSealedPreview } from './utils/historyPreview';
import { sanitizeShuffleAnimation } from './utils/shuffleAnimation';

// --- LAZY IMPORTS FOR AGGRESSIVE CODE SPLITTING ---
const Background = lazy(() => import('./components/Background').then(m => ({ default: m.Background })));
const PartyNotification = lazy(() => import('./components/PartyNotification').then(m => ({ default: m.PartyNotification })));
const ShufflePassScene = lazy(() => import('./components/ShufflePassScene').then(m => ({ default: m.ShufflePassScene })));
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

// Drawers de setup: precargar en reposo escalonado para que el
// primer toque abra al instante (sin feedback el toque parecía
// muerto mientras parseaba el chunk desde precache).
const preloadSettingsDrawer = () =>
    import('./components/SettingsDrawer').catch(() => {/* silencioso */});
const preloadCategorySelector = () =>
    import('./components/CategorySelector').catch(() => {/* silencioso */});
const preloadManualView = () =>
    import('./components/manual/ManualView').catch(() => {/* silencioso */});

const KONAMI_CODE = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','KeyB','KeyA'];

// Avisos efímeros de App: los importantes (cuota, categorías
// propias, catálogo, multi-pestaña) informan de pérdida de
// guardado o de conexión y no pueden caducar a los 6-12 s sin
// dejar rastro: 30 s, pausa al enfocar/hover, cierre manual y
// anuncio en una región viva persistente (montar el nodo
// role=status ya con el texto se anuncia de forma irregular).
// Un solo temporizador por aviso: re-disparar reinicia la cuenta
// en vez de que el temporizador anterior oculte el aviso nuevo.
type ToastKey = 'konami' | 'storage' | 'corrupt' | 'userCategories' | 'catalog' | 'multiTab';
const TOAST_MS: Record<ToastKey, number> = {
    konami: 4000, storage: 30000, corrupt: 30000, userCategories: 30000,
    catalog: 30000, multiTab: 30000,
};
const USER_CATEGORIES_WARNING =
    'No se pudieron cargar tus categorías propias. Para no perderlas, ajustes e historial no se guardarán en esta sesión.';
const USER_CATEGORIES_DROPPED_WARNING =
    'Parte de tus categorías propias ya no era válida y se ha retirado; el original quedó respaldado en este dispositivo.';
const USER_CATEGORIES_DROPPED_UNBACKED_WARNING =
    'Parte de tus categorías propias ya no era válida y no se pudo respaldar el original: para no perderlo, tus categorías no se guardarán en el dispositivo hasta que quepa el respaldo.';
const CATALOG_WARNING =
    'No se pudieron cargar las categorías. Revisa la conexión y vuelve a intentarlo.';
const MULTI_TAB_WARNING =
    'Otra pestaña de Entrevelo está guardando datos. Para no pisaros, jugad en una sola pestaña.';
const KONAMI_MESSAGE = '🎮 Código Konami activado. La mesa te ha visto. Eso es todo.';

function App() {
    const {
        gameState, sealedPreview, setGameState, savedPlayers, settingsPresets, categoryPresets, setCategoryPresets,
        architectOptions, architectRegenCount,
        restoredRound, neutralDebate, userCategories, userCategoriesUnreliable, userCategoriesDroppedOnLoad, userCategoriesDroppedBackupFailed, onboarding, activeExperiencePreset, actions
    } = useGameState();
    const gameStateRef = useRef(gameState);
    gameStateRef.current = gameState;
    // Vista previa histórica: mientras la última ronda confirmada
    // no se descifre ni empiece otra, toda superficie visible lee
    // la foto anterior a esa ronda. La lógica interna (generar,
    // decidir, confirmar, progresión) sigue con gameState real.
    const visibleGameState = useMemo(
        () => applySealedPreview(gameState, sealedPreview),
        [gameState, sealedPreview]
    );
    // Incluye la foto de emergencia: sin foto válida pero con
    // marca, la ronda sigue sellada a efectos de exportación y
    // resumen de noche.
    const sealedRoundId = effectiveSealedPreview(gameState.history, sealedPreview)
        ?.roundId ?? null;
    const [storageWarning, setStorageWarning] = useState<string | null>(null);
    // Propias corruptas o de una versión futura: ajustes, presets,
    // conjuntos e historial no se guardan en esta sesión para no
    // podar en disco las referencias a esas categorías. Hay que
    // decirlo: si no, la mesa cree que todo se está guardando.
    const [userCategoriesWarning, setUserCategoriesWarning] =
        useState<string | null>(userCategoriesUnreliable
            ? USER_CATEGORIES_WARNING
            : userCategoriesDroppedBackupFailed
                ? USER_CATEGORIES_DROPPED_UNBACKED_WARNING
                : userCategoriesDroppedOnLoad ? USER_CATEGORIES_DROPPED_WARNING : null);
    const [catalogWarning, setCatalogWarning] = useState(false);
    const [multiTabWarning, setMultiTabWarning] = useState(false);
    const startingRef = useRef(false);
    const [konamiToast, setKonamiToast] = useState(false);
    const timeoutsRef = useRef<number[]>([]);
    const later = useCallback((fn: () => void, ms: number) => {
        timeoutsRef.current.push(window.setTimeout(fn, ms));
    }, []);
    useEffect(() => () => {
        timeoutsRef.current.forEach(id => window.clearTimeout(id));
        timeoutsRef.current = [];
    }, []);

    const [toastAnnouncement, setToastAnnouncement] = useState('');
    const toastTimersRef = useRef<Partial<Record<ToastKey, {
        id: number | null; deadline: number; remaining: number; expire: () => void;
    }>>>({});
    const announceToast = useCallback((message: string) => {
        // Limpiar y reponer en el siguiente frame: si el mismo
        // mensaje se repite, el lector lo vuelve a anunciar.
        setToastAnnouncement('');
        requestAnimationFrame(() => setToastAnnouncement(message));
    }, []);
    const scheduleToast = useCallback((key: ToastKey, expire: () => void) => {
        const prev = toastTimersRef.current[key];
        if (prev?.id !== null && prev?.id !== undefined) window.clearTimeout(prev.id);
        const ms = TOAST_MS[key];
        toastTimersRef.current[key] = {
            id: window.setTimeout(expire, ms),
            deadline: Date.now() + ms, remaining: ms, expire,
        };
    }, []);
    const pauseToast = useCallback((key: ToastKey) => {
        const entry = toastTimersRef.current[key];
        if (!entry || entry.id === null) return;
        entry.remaining = Math.max(0, entry.deadline - Date.now());
        window.clearTimeout(entry.id);
        entry.id = null;
    }, []);
    const resumeToast = useCallback((key: ToastKey) => {
        const entry = toastTimersRef.current[key];
        if (!entry || entry.id !== null) return;
        entry.deadline = Date.now() + entry.remaining;
        entry.id = window.setTimeout(entry.expire, entry.remaining);
    }, []);
    const closeToast = useCallback((key: ToastKey, hide: () => void) => {
        const entry = toastTimersRef.current[key];
        if (entry?.id !== null && entry?.id !== undefined) window.clearTimeout(entry.id);
        delete toastTimersRef.current[key];
        // Cerrar con teclado no debe perder el foco a <body>; con
        // toque y el foco en otra parte, no se mueve nada.
        const wasFocused = document.activeElement
            ?.closest(`[data-toast="${key}"]`) !== null &&
            document.activeElement !== document.body;
        hide();
        if (wasFocused) {
            document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true });
        }
    }, []);
    useEffect(() => () => {
        Object.values(toastTimersRef.current).forEach(entry => {
            if (entry?.id !== null && entry?.id !== undefined) window.clearTimeout(entry.id);
        });
    }, []);

    useEffect(() => {
        if (!userCategoriesWarning) return;
        announceToast(userCategoriesWarning);
        scheduleToast('userCategories', () => setUserCategoriesWarning(null));
    }, [userCategoriesWarning, announceToast, scheduleToast]);

    // Almacenes ilegibles al cargar (corruptos o de una versión
    // futura): se arrancó con defaults y alguno no se guardará en
    // esta sesión. Se lee al montar, cuando useGameState y
    // progresión ya cargaron los suyos; antes se perdía en silencio.
    const [corruptWarning, setCorruptWarning] = useState<string | null>(null);
    useEffect(() => {
        const message = corruptLoadWarningMessage();
        if (message) setCorruptWarning(message);
    }, []);
    useEffect(() => {
        if (!corruptWarning) return;
        announceToast(corruptWarning);
        scheduleToast('corrupt', () => setCorruptWarning(null));
    }, [corruptWarning, announceToast, scheduleToast]);

    const showCatalogWarning = useCallback(() => {
        setCatalogWarning(true);
        announceToast(CATALOG_WARNING);
        scheduleToast('catalog', () => setCatalogWarning(false));
    }, [announceToast, scheduleToast]);

    useEffect(() => {
        const onWarning = (event: Event) => {
            const detail = (event as CustomEvent<{
                key?: string; pruned?: boolean; saved?: boolean;
            }>).detail;
            const message = storageWarningMessage(detail?.key ?? '', {
                pruned: !!detail?.pruned,
                saved: !!detail?.saved,
            });
            setStorageWarning(message);
            announceToast(message);
            scheduleToast('storage', () => setStorageWarning(null));
        };
        window.addEventListener('entrevelo:storage-warning', onWarning);
        return () => window.removeEventListener('entrevelo:storage-warning', onWarning);
    }, [announceToast, scheduleToast]);

    // Multi-pestaña, política segura: si otra pestaña de Entrevelo
    // guarda datos de juego, se avisa y NO se toca nada (ni recargar
    // ni pisar el estado en memoria, haya ronda en curso o no). La
    // sincronización automática entre pestañas sería decisión de
    // Jose; el aviso evita que dos pestañas se pisen en silencio.
    // El evento `storage` no salta en la pestaña que escribe, y los
    // guardados idénticos no escriben (saveVersioned), así que una
    // pestaña en reposo no genera avisos.
    useEffect(() => {
        const onStorage = (event: StorageEvent) => {
            if (!isSharedStorageKey(event.key)) return;
            setMultiTabWarning(true);
            announceToast(MULTI_TAB_WARNING);
            scheduleToast('multiTab', () => setMultiTabWarning(false));
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, [announceToast, scheduleToast]);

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

    // Fuente general elegida en Ajustes > Visual (Sora de fábrica).
    // Se aplica al instante vía variable CSS; los temas con fuente
    // propia la conservan y los que usaban Inter heredan esta.
    const uiFont = sanitizeUiFont(gameState.settings.uiFont);
    useEffect(() => { applyUiFont(uiFont); }, [uiFont]);
    // Modo Material Design (M3): sustituye el tema visual por los
    // roles M3 en todas las pantallas y enciende la capa de
    // componentes de material.css. Tema y fuente guardados no se
    // tocan: al apagarlo, la app vuelve exactamente a como estaba.
    const materialDesign = gameState.settings.materialDesign === true;
    const materialScheme = resolveMaterialScheme(
        sanitizeMaterialScheme(gameState.settings.materialScheme),
        getTheme(themeName),
    );
    useEffect(() => {
        applyMaterialMode(materialDesign, materialScheme);
    }, [materialDesign, materialScheme]);
    const theme = useMemo(() => {
        if (materialDesign) return materialTheme(materialScheme, uiFont);
        const base = getTheme(themeName);
        const font = resolveThemeFont(base, uiFont);
        return font === base.font ? base : { ...base, font };
    }, [themeName, uiFont, materialDesign, materialScheme]);

    // Barra de estado del navegador/PWA a juego con el tema visible:
    // la meta estática es negra (splash) y con temas claros quedaba
    // una franja negra sobre la app. El manifest conserva su
    // theme_color para el splash de instalación.
    useEffect(() => {
        // Barra integrada: theme-color = color del borde superior
        // del tema (Android no permite transparencia real en PWA).
        // html/body con el mismo color: sin franja negra en
        // overscroll ni bajo la barra translúcida de iOS, y se
        // guarda para aplicarlo antes del primer pintado.
        const color = themeColorFromBg(theme.bg);
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', color);
        document.documentElement.style.backgroundColor = color;
        document.body.style.backgroundColor = color;
        try { localStorage.setItem('impostor_theme_color_v1', color); } catch { /* sin persistencia */ }
    }, [theme.bg]);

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
        return playerColor(player, gameState.currentPlayerIndex, theme);
    }, [gameState.currentPlayerIndex, gameState.gameData, gameState.players, theme]);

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
    // Escena barajado → pase: nombre público capturado al empezar
    // (primer jugador del menú) y tema elegido; la escena no recibe
    // ningún dato de la ronda generada.
    const [shuffleScene, setShuffleScene] = useState<{ playerName: string; variant: 'sealed' | 'orbit' | 'illusionist' | 'dossier' } | null>(null);
    const [skipFirstGate, setSkipFirstGate] = useState(false);
    // La puerta saltada vale solo para la ronda que la hizo en la
    // escena: al volver a la sala se rearma para la siguiente.
    useEffect(() => {
        if (gameState.phase === 'setup') setSkipFirstGate(false);
    }, [gameState.phase]);

    const [isExiting, setIsExiting] = useState(false);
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
        // Para que el CSS también escale los textos en px arbitrarios.
        if (gameState.settings.largeText) root.setAttribute('data-text', 'large');
        else root.removeAttribute('data-text');
    }, [performanceLow, gameState.settings.highContrast, gameState.settings.largeText]);
    const {
        partyPrompt, partyPaused, triggerPartyMessage, dismissPartyMessage,
        holdPartyMessage, pausePartyMessage, resumePartyMessage,
    } = usePartyPrompts(
        visibleGameState,
        gameState.partyState.sessionPartyRounds,
        isShuffling || settingsOpen || categoriesOpen || howToPlayOpen ||
            !!restoredRound || gameState.partyState.isHydrationLocked
    );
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
    const {
        pendingUnlocks, visibleProgressions, dismissUnlocks,
        getPlayerProgression, invalidatePendingEvaluations,
    } = useProgression(gameState, sealedPreview, actions.attachSealedProgressions);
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
        (gameState.phase === 'setup' && !sealedRoundId &&
            lastDecryptedRoundId !== null &&
            lastDecryptedRoundId === latestConfirmedRoundId);
    // Defensa en profundidad: las superficies ya reciben la foto
    // previa; la exclusión por id cubre cualquier lector directo.
    const nightSummaryExcludeRoundId = sealedRoundId;

    const konamiSequenceRef = useRef<string[]>([]);
    const [konamiActivated, setKonamiActivated] = useState(false);

    useEffect(() => {
        // En reposo: vista de revelado y catálogo de categorías
        // diferido (fuera del modulepreload de arranque). Cuando la
        // mesa toque EMPEZAR, los pares ya estarán parseados.
        const preloadIdle = () => {
            preloadRevealingView();
            preloadCategoryCatalog();
            // Segunda oleada escalonada: no competir con el primer
            // pintado ni con el catálogo; cada chunk en su hueco.
            window.setTimeout(preloadSettingsDrawer, 600);
            window.setTimeout(preloadCategorySelector, 1200);
            window.setTimeout(preloadManualView, 1800);
        };
        const idle = window.requestIdleCallback
            ? window.requestIdleCallback(preloadIdle, { timeout: 4000 })
            : window.setTimeout(preloadIdle, 1500);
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
        if (gameState.phase === 'revealing' ||
            gameState.phase === 'architect' ||
            gameState.phase === 'oracle') {
            preloadResultsView();
            // El motor de progresión también, desde las fases previas
            // si las hay: se evalúa al confirmar la ronda y no debe
            // esperar al chunk en resultados (cerrar la app con la
            // evaluación aún esperando el chunk perdería la XP de
            // esa ronda; cuanto antes precargue, menor la ventana).
            preloadProgressionEngine();
            // Y el catálogo: confirmar/repetir lo necesitan; si el
            // reposo no llegó a precargarlo, aquí aún hay margen.
            preloadCategoryCatalog();
        }
    }, [gameState.phase]);

    // Pantalla encendida solo mientras el móvil pasa de mano en mano
    // (decisiones previas y revelado). En setup y debate/reposo se
    // suelta: que duerma ahorra batería y calor sobre la mesa.
    useWakeLock(
        gameState.phase === 'revealing' ||
        gameState.phase === 'architect' ||
        gameState.phase === 'oracle' ||
        // La escena de reparto corre aún en setup: sin esto la
        // pantalla se dormía en la puerta «Soy X, ver mi carta».
        isShuffling
    );

    // Cerrar Centinela rearma el Konami: antes solo funcionaba una
    // vez por sesión aunque se cerrara la consola.
    useEffect(() => {
        if (konamiActivated && !gameState.debugState.isEnabled) {
            setKonamiActivated(false);
        }
    }, [konamiActivated, gameState.debugState.isEnabled]);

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
            announceToast(KONAMI_MESSAGE);
            scheduleToast('konami', () => setKonamiToast(false));
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [konamiActivated, performanceLow, gameState.phase, announceToast, scheduleToast, setGameState]);

    useEffect(() => {
        try {
            const stored = localStorage.getItem('impostor_theme_v1');
            // Tema guardado que esta versión no conoce (p. ej. de
            // una versión futura): se juega con el de fábrica en
            // memoria, pero no se pisa el valor guardado al montar;
            // solo lo sustituye una elección explícita de otro tema.
            if (stored && !Object.prototype.hasOwnProperty.call(THEMES, stored) &&
                themeName === 'luminous') return;
            if (stored !== themeName) {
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
    const volumeMountSaveRef = useRef(true);
    useEffect(() => {
        // Arrastrar el deslizador no debe escribir en disco en cada
        // paso: se guarda al soltar (debounce) y solo si cambió.
        const isMountSave = volumeMountSaveRef.current;
        volumeMountSaveRef.current = false;
        const timer = setTimeout(() => {
            try {
                const stored = localStorage.getItem('impostor_volume_v1');
                // Valor guardado fuera de rango o no numérico (otra
                // versión podría guardar otra escala): el guardado
                // de montaje no lo pisa con el valor recortado; solo
                // lo sustituye mover el deslizador de verdad.
                if (isMountSave && stored) {
                    const parsed = parseFloat(stored);
                    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) return;
                }
                if (stored !== String(volume)) {
                    localStorage.setItem('impostor_volume_v1', String(volume));
                }
            } catch { /* sin almacenamiento */ }
        }, 400);
        return () => clearTimeout(timer);
    }, [volume]);

    // Hidratación por deadline: con pestaña oculta el intervalo se
    // estrangula y contar ticks alargaría la pausa. El deadline
    // arranca al entrar en la sala (setup), donde se pinta el
    // diálogo: antes arrancaba al confirmar la 5ª ronda y los
    // 15 s se consumían durante el debate, sin verse la pausa.
    // Al bloquearse, el contador nace en 15 aunque aún estemos en
    // resultados: entrar en la sala no debe pintar ni un fotograma
    // de «Pausa cumplida» con el botón habilitado.
    useEffect(() => {
        if (gameState.partyState.isHydrationLocked) setHydrationTimer(15);
    }, [gameState.partyState.isHydrationLocked]);
    useEffect(() => {
        if (!gameState.partyState.isHydrationLocked || gameState.phase !== 'setup') return;
        const deadline = Date.now() + 15000;
        setHydrationTimer(15);
        let lastShown = 15;
        const tick = () => {
            // Oculta no se re-renderiza App 4 veces/s: al volver, el
            // deadline da el valor correcto en el siguiente tick. Y
            // visible tampoco: el valor cambia 1 vez/s, no 4.
            if (document.hidden) return;
            const next = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
            if (next !== lastShown) {
                lastShown = next;
                setHydrationTimer(next);
            }
        };
        const interval = window.setInterval(tick, 250);
        return () => window.clearInterval(interval);
    }, [gameState.partyState.isHydrationLocked, gameState.phase]);

    const [pendingGameResult, setPendingGameResult] = useState<{ hydrationTimer: number; startsRevealing: boolean } | null>(null);
    const shuffleFailedRef = useRef(false);
    const backToSetupTimerRef = useRef<number | null>(null);
    // Diálogo anti-spoiler de ronda restaurada: trampa de foco.
    // Escape no descarta la ronda (sería destructivo por accidente).
    const restoredDialogRef = useDialogA11y(
        !!restoredRound && gameState.phase === 'setup',
        () => { /* elegir explícitamente reanudar o abandonar */ }
    );

    const handleStartGame = async () => {
        if (gameState.players.length < 3 || startingRef.current) return;
        // Empezar cancela una salida a la sala aún en su espera de
        // 400 ms: la ronda nueva no se abandona sola.
        if (backToSetupTimerRef.current !== null) {
            window.clearTimeout(backToSetupTimerRef.current);
            backToSetupTimerRef.current = null;
        }
        startingRef.current = true;
        playSoundEffect('confirm');
        try {
            const shuffleVariant = sanitizeShuffleAnimation(
                gameState.settings.shuffleAnimation, gameState.settings.shuffleEnabled
            );
            if (gameState.settings.shuffleEnabled && shuffleVariant !== 'none') {
                shuffleFailedRef.current = false;
                setSkipFirstGate(false);
                setShuffleScene({
                    playerName: gameState.players[0]?.name ?? '',
                    variant: shuffleVariant,
                });
                setIsShuffling(true);
                const result = await actions.runGameGeneration();
                if (result.catalogError) {
                    setIsShuffling(false);
                    setShuffleScene(null);
                    showCatalogWarning();
                    return;
                }
                if (shuffleFailedRef.current) completeShuffle(result);
                else setPendingGameResult(result);
            } else {
                const result = await actions.runGameGeneration();
                if (result.catalogError) {
                    showCatalogWarning();
                    return;
                }
                if (result.hydrationTimer > 0) setHydrationTimer(result.hydrationTimer);
                setIsExiting(false);
                setPendingNextIndex(null);
                if (gameState.settings.partyMode && result.startsRevealing) later(() => triggerPartyMessage('revealing', 0), 300);
            }
        } catch {
            // Generación que lanza: la escena de reparto no queda
            // colgada esperando una ronda que nunca nació.
            setIsShuffling(false);
            setShuffleScene(null);
            setPendingGameResult(null);
            showCatalogWarning();
        } finally {
            startingRef.current = false;
        }
    };

    // Si el chunk de la animación de barajado cae, la ronda no se
    // queda esperando a una animación que nunca terminará: se salta
    // y se completa igual, llegue el fallo antes de generar la
    // ronda (handleStartGame lo recoge) o después.
    const completeShuffle = (result: { hydrationTimer: number; startsRevealing: boolean } | null) => {
        setIsShuffling(false);
        setShuffleScene(null);
        if (result && result.hydrationTimer > 0) {
            setHydrationTimer(result.hydrationTimer);
        }
        setPendingGameResult(null);
        setIsExiting(false);
        setPendingNextIndex(null);
        if (gameState.settings.partyMode && result?.startsRevealing) later(() => triggerPartyMessage('revealing', 0), 300);
    };
    // Confirmar el pase en la escena: la puerta ya se ha hecho
    // aquí, así que el revelado no repite «Pasa el móvil a…».
    const handleShuffleComplete = () => {
        // Solo se salta la primera puerta si de verdad nació una
        // ronda: si la generación no produjo ninguna (mesa corta,
        // ronda ya en curso), armar el salto dejaría la siguiente
        // ronda sin puerta de identidad.
        if (pendingGameResult?.startsRevealing) setSkipFirstGate(true);
        completeShuffle(pendingGameResult);
    };
    const handleShuffleError = () => {
        shuffleFailedRef.current = true;
        if (pendingGameResult) completeShuffle(pendingGameResult);
        else { setIsShuffling(false); setShuffleScene(null); }
    };

    const handleNextPlayer = useCallback((viewTime: number) => {
        if (isExiting) return;
        playSoundEffect('pass');
        setIsExiting(true);
        // Token de ronda e índice: abandonar y empezar otra ronda
        // dentro de los 200 ms no debe avanzar la ronda nueva
        // saltándose a su primer jugador.
        const roundIdAtSchedule = gameStateRef.current.pendingRound?.id ?? null;
        const indexAtSchedule = gameStateRef.current.currentPlayerIndex;

        later(() => {
            if ((gameStateRef.current.pendingRound?.id ?? null) !== roundIdAtSchedule ||
                gameStateRef.current.currentPlayerIndex !== indexAtSchedule) {
                setIsExiting(false);
                return;
            }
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
            // 200ms = duracion de .card-exit en RevealingView:
            // cambiar de jugador en cuanto la carta ha salido.
        }, 200);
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
        vibrate(10);
        // 400 ms de salida antes de montar setup: absorbe el doble
        // toque que caería sobre un control de la sala. (La antigua
        // «disolución» marcaba SetupView, desmontada en ese momento:
        // nunca se vio; se retiró sin cambiar el tiempo.)
        // Cancelable y con guarda de fase: si la mesa confirma salir
        // y acto seguido pulsa «Otra ronda», este temporizador no
        // debe abandonar la ronda recién creada.
        const phaseAtSchedule = gameState.phase;
        if (backToSetupTimerRef.current !== null) {
            window.clearTimeout(backToSetupTimerRef.current);
        }
        backToSetupTimerRef.current = window.setTimeout(() => {
            backToSetupTimerRef.current = null;
            if (gameStateRef.current.phase !== phaseAtSchedule) return;
            startTransition(() => {
                // Si la ronda no se confirmó, abandonarla no quema la
                // palabra ni mueve contadores; si se confirmó, solo limpia.
                actions.abandonRound();
            });
        }, 400);
    };

    const handleReplay = () => {
        if (gameState.partyState.isHydrationLocked) {
            // La pausa de hidratación se cumple en setup, no se salta
            // repitiendo directamente desde resultados.
            handleBackToSetup();
            return;
        }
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
            className={`w-full h-full relative overflow-hidden transition-colors duration-700 ${(!materialDesign && (themeName === 'aura' || themeName === 'luminous')) ? 'aura-mode' : ''}`}
        >
            <OptionalBoundary label="fondo">
            <Suspense fallback={null}>
                <Background
                    theme={theme}
                    phase={gameState.phase}
                    isTroll={gameState.isTrollEvent && gameState.phase === 'results' && resultsDecrypted}
                    activeColor={currentPlayerColor}
                    isParty={gameState.settings.partyMode}
                    performanceMode={performanceLow}
                />
            </Suspense>
            </OptionalBoundary>

            <OptionalBoundary label="barajado" onError={handleShuffleError}>
            <Suspense fallback={null}>
                {isShuffling && shuffleScene && (
                    <ShufflePassScene
                        playerName={shuffleScene.playerName}
                        theme={theme}
                        variant={shuffleScene.variant}
                        confirmEnabled={pendingGameResult !== null}
                        onConfirm={handleShuffleComplete}
                    />
                )}
            </Suspense>
            </OptionalBoundary>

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
                        <OptionalBoundary
                            label="aviso Fiesta"
                            onError={() => { setPartyExpanded(false); dismissPartyMessage(); }}
                        >
                        <Suspense fallback={null}>
                            <PartyNotification
                                prompt={partyPrompt.text}
                                theme={theme}
                                soundEnabled={gameState.settings.partyVoiceEnabled && gameState.settings.soundEnabled}
                                alcoholFree={gameState.settings.partyAlcoholFree}
                                speaker={speaker}
                                paused={partyPaused}
                                onPause={pausePartyMessage}
                                onResume={resumePartyMessage}
                                onExpand={safeMoment && !speaker ? () => { holdPartyMessage(); setPartyExpanded(true); } : undefined}
                                onDismiss={() => { setPartyExpanded(false); dismissPartyMessage(); }}
                            />
                        </Suspense>
                        </OptionalBoundary>
                    </div>
                );
            })()}

            {showMagistradoAnnouncement && gameState.magistradoData && (() => {
                const continueToResults = () => {
                    setShowMagistradoAnnouncement(false);
                    setGameState(prev => ({ ...prev, phase: 'results' }));
                    if (gameState.settings.partyMode) later(() => triggerPartyMessage('results'), 500);
                };
                return (
                <OptionalBoundary label="anuncio Magistrado" onError={continueToResults}>
                <Suspense fallback={<LoadingSpinner theme={theme} />}>
                    <MagistradoAnnouncement
                        alcaldeName={gameState.magistradoData.alcaldePlayerName}
                        theme={theme}
                        onContinue={continueToResults}
                    />
                </Suspense>
                </OptionalBoundary>
                );
            })()}

            {/* Debug solo en setup: nunca accesible durante revelado/debate. */}
            {gameState.debugState.isEnabled && gameState.phase === 'setup' && (
                <OptionalBoundary
                    label="debug"
                    onError={() => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, isEnabled: false } }))}
                >
                <Suspense fallback={<LoadingSpinner theme={theme} />}>
                    <DebugConsole
                        gameState={visibleGameState}
                        theme={theme}
                        excludeRoundId={nightSummaryExcludeRoundId}
                        onClose={() => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, isEnabled: false } }))}
                        onForceTroll={(scenario) => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, forceTroll: scenario } }))}
                        onForceArchitect={(force) => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, forceArchitect: force } }))}
                        onForceRenuncia={(force) => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, forceRenuncia: force } }))}
                        onForceSifon={(force) => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, forceSifon: force } }))}
                        onForcePrisma={(force) => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, forcePrisma: force } }))}
                        onForcePrismaLite={(force) => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, forcePrismaLite: force } }))}
                        onForceBreakProtocol={(protocol) => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, forceBreakProtocol: protocol } }))}
                        onForceImpostorIds={(ids) => setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, forceImpostorIds: ids } }))}
                        onImportState={(stateStr) => {
                            try {
                                if (stateStr.length > 5_000_000) return false;
                                // Validar antes de desellar/tocar estado:
                                // un archivo equivocado (ajustes,
                                // categorías, {}) no debe borrar el
                                // historial; el historial exportado
                                // suelto sí se puede reimportar.
                                const imported = parseImportedGameState(JSON.parse(stateStr));
                                if (!imported) return false;
                                const importedPlayers = sanitizePlayerList(imported.playersRaw);
                                actions.clearSealedPreview();
                                invalidatePendingEvaluations();
                                setLastDecryptedRoundId(null);
                                setGameState(prev => ({
                                    ...prev,
                                    phase: 'setup',
                                    pendingRound: null,
                                    pendingNextIndex: null,
                                    currentPlayerIndex: 0,
                                    players: importedPlayers.length >= 3
                                        ? importedPlayers
                                        : prev.players,
                                    // Acotado a la mesa resultante: importar
                                    // 3 jugadores y 5 impostores dejaba el
                                    // resumen mintiendo tras la ronda.
                                    impostorCount: clampImpostorCount(
                                        imported.impostorCount ?? prev.impostorCount,
                                        (importedPlayers.length >= 3 ? importedPlayers : prev.players).length
                                    ),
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
                                    debugState: { ...clearedDebugForces(prev.debugState), roundWasForced: false },
                                    partyState: { ...prev.partyState, isHydrationLocked: false },
                                    history: imported.history,
                                    settings: imported.settingsRaw === undefined
                                        ? prev.settings
                                        : sanitizeSettings(imported.settingsRaw, prev.settings),
                                }));
                                return true;
                            } catch { return false; }
                        }}
                        onResetStats={() => {
                            actions.clearSealedPreview();
                            invalidatePendingEvaluations();
                            setLastDecryptedRoundId(null);
                            // «Borrar todo el historial» entero, no solo
                            // playerStats/matchLogs: quedaban nightRounds
                            // (con palabra e impostores de la ronda
                            // sellada), contadores y derivados. La ronda
                            // en curso también se descarta para que no
                            // vuelva a sembrar lo borrado.
                            setGameState(prev => ({
                                ...prev,
                                phase: 'setup',
                                pendingRound: null,
                                pendingNextIndex: null,
                                currentPlayerIndex: 0,
                                gameData: [],
                                oracleSetup: undefined,
                                renunciaData: undefined,
                                sifonData: undefined,
                                prismaData: undefined,
                                magistradoData: undefined,
                                isTrollEvent: false,
                                trollScenario: null,
                                isArchitectRound: false,
                                partyState: { ...prev.partyState, isHydrationLocked: false },
                                history: emptyHistory(),
                            }));
                        }}
                    />
                </Suspense>
                </OptionalBoundary>
            )}

            <main className="h-full" tabIndex={-1}>
            <Suspense fallback={<LoadingSpinner theme={theme} />}>
                {gameState.phase === 'setup' && (
                    <SetupView
                        gameState={visibleGameState}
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
                        visibleProgressions={visibleProgressions}
                        getPlayerProgression={getPlayerProgression}
                    />
                )}

                {/* Fases previas antiguas: solo aparecen en rondas
                    restauradas de versiones anteriores. En el flujo
                    actual Arquitecto (primer jugador) y Oráculo
                    (previo al impostor con margen) deciden dentro de
                    la carcasa de su carta, en su turno. */}

                {gameState.phase === 'oracle' && gameState.oracleSetup && !isShuffling && (
                    <OracleSelectionView
                        oraclePlayerId={gameState.oracleSetup.oraclePlayerId}
                        players={gameState.gameData}
                        availableHints={gameState.oracleSetup.availableHints}
                        civilWord={gameState.oracleSetup.civilWord}
                        theme={theme}
                        discreetMode={gameState.settings.discreetRevealMode ?? true}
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
                        initialGateOpen={!skipFirstGate}
                        onTransitionConfirm={handleTransitionConfirm}
                        onboarding={onboarding}
                        onProtocolExplained={actions.markProtocolExplained}
                        onOpenManual={openManual}
                    />
                )}

                {gameState.phase === 'results' && (
                    <ResultsView
                        gameState={visibleGameState}
                        theme={theme}
                        onBack={handleBackToSetup}
                        onReplay={handleReplay}
                        getPlayerProgression={getPlayerProgression}
                        onRoundComplete={duration => actions.recordRoundDuration(
                            duration,
                            gameState.pendingRound?.id ?? latestConfirmedRoundId ?? undefined)}
                        debateClock={neutralDebate?.clock}
                        debateDisplaySettings={neutralDebate?.displaySettings}
                        restoredDebate={!!neutralDebate && !gameState.pendingRound}
                        onDebateClockChange={actions.updateDebateClock}
                        onDecrypted={() => {
                            // Descifrar desella: desde este render
                            // las superficies enseñan el estado ya
                            // actualizado de esta ronda. La copia
                            // neutra del debate se retira de disco y
                            // queda solo en memoria para el resumen.
                            actions.clearSealedPreview(
                                gameState.pendingRound?.id ?? latestConfirmedRoundId ?? undefined,
                                true);
                            setResultsDecrypted(true);
                            setLastDecryptedRoundId(
                                gameState.pendingRound?.id ?? latestConfirmedRoundId);
                        }}
                        timerPaused={showMagistradoAnnouncement}
                    />
                )}
            </Suspense>
            </main>

            {/* Región viva persistente: siempre montada, solo cambia
                el texto. Los avisos visibles son presentación + cierre
                (el texto va aria-hidden para no anunciar dos veces;
                el botón de cierre lleva el mensaje en su etiqueta). */}
            <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-live-region>
                {toastAnnouncement}
            </div>
            <div className="absolute top-[calc(0.75rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[300] flex flex-col items-center gap-2 w-max max-w-[calc(100vw-2rem)] pointer-events-none">
                {([
                    konamiToast && {
                        key: 'konami' as ToastKey, message: KONAMI_MESSAGE,
                        hide: () => setKonamiToast(false),
                        style: { backgroundColor: theme.cardBg, color: theme.text, border: `1px solid ${theme.accent}` },
                    },
                    storageWarning && {
                        key: 'storage' as ToastKey, message: storageWarning,
                        hide: () => setStorageWarning(null),
                        style: { backgroundColor: 'rgba(120,53,15,0.92)', color: '#fde68a' },
                    },
                    corruptWarning && {
                        key: 'corrupt' as ToastKey, message: corruptWarning,
                        hide: () => setCorruptWarning(null),
                        style: { backgroundColor: 'rgba(120,53,15,0.92)', color: '#fde68a' },
                    },
                    userCategoriesWarning && {
                        key: 'userCategories' as ToastKey, message: userCategoriesWarning,
                        hide: () => setUserCategoriesWarning(null),
                        style: { backgroundColor: 'rgba(120,53,15,0.92)', color: '#fde68a' },
                    },
                    catalogWarning && {
                        key: 'catalog' as ToastKey, message: CATALOG_WARNING,
                        hide: () => setCatalogWarning(false),
                        style: { backgroundColor: 'rgba(120,53,15,0.92)', color: '#fde68a' },
                    },
                    multiTabWarning && {
                        key: 'multiTab' as ToastKey, message: MULTI_TAB_WARNING,
                        hide: () => setMultiTabWarning(false),
                        style: { backgroundColor: 'rgba(120,53,15,0.92)', color: '#fde68a' },
                    },
                ].filter(Boolean) as {
                    key: ToastKey; message: string; hide: () => void;
                    style: React.CSSProperties;
                }[]).map(toast => (
                    <div
                        key={toast.key}
                        data-toast={toast.key}
                        onMouseEnter={() => pauseToast(toast.key)}
                        onMouseLeave={() => resumeToast(toast.key)}
                        onFocus={() => pauseToast(toast.key)}
                        onBlur={e => {
                            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                                resumeToast(toast.key);
                            }
                        }}
                        className="pointer-events-auto flex items-center gap-1 pl-4 pr-1.5 py-1.5 rounded-full text-[11px] font-bold shadow-xl text-center max-w-full animate-in fade-in slide-in-from-top-2 duration-300"
                        style={toast.style}
                    >
                        <span aria-hidden="true" className="min-w-0 break-words">{toast.message}</span>
                        <button
                            type="button"
                            aria-label={`Cerrar aviso: ${toast.message}`}
                            onClick={() => closeToast(toast.key, toast.hide)}
                            className="w-11 h-11 shrink-0 flex items-center justify-center rounded-full active:scale-95 transition-transform"
                        >
                            <span aria-hidden="true" className="text-base leading-none">✕</span>
                        </button>
                    </div>
                ))}
            </div>

            {/* Ronda restaurada tras recarga: pantalla neutra anti-spoiler */}
            {restoredRound && gameState.phase === 'setup' && (
                <div className="absolute inset-0 z-[250] flex justify-center p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] overflow-y-auto animate-in fade-in duration-300"
                    style={{ backgroundColor: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(14px)' }}>
                    <div ref={restoredDialogRef} role="dialog" aria-modal="true"
                        aria-label={`Ronda en curso recuperada. Pasa el móvil a ${resumePromptFor(restoredRound).nextPlayerName}`}
                        className="w-full max-w-sm m-auto rounded-3xl border p-6 text-center space-y-4 animate-in zoom-in-95 fade-in duration-300"
                        style={{ backgroundColor: theme.cardBg, borderColor: theme.border, color: theme.text }}>
                        <p className="ev-eyebrow">
                            Ronda en curso recuperada{restoredRound.phase === 'revealing' ? ` · ${resumePromptFor(restoredRound).index + 1}/${resumePromptFor(restoredRound).total}` : ''}
                        </p>
                        <h2 tabIndex={-1} data-dialog-initial className="ev-section-title break-words">
                            Pasa el móvil a {resumePromptFor(restoredRound).nextPlayerName}
                        </h2>
                        <p className="text-xs" style={{ color: theme.sub }}>
                            Nadie ha visto ningún rol en esta pantalla. Reanuda donde iba el revelado o abandona la ronda sin confirmar estadísticas.
                        </p>
                        <button
                            onClick={async () => {
                                if (!await actions.resumeRestoredRound()) {
                                    showCatalogWarning();
                                }
                            }}
                            className="ev-btn ev-btn-primary w-full min-h-[52px] text-sm"
                            style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                        >
                            Reanudar revelado
                        </button>
                        <button
                            onClick={actions.discardRestoredRound}
                            className="ev-btn ev-btn-ghost w-full min-h-[52px] border text-sm"
                            style={{ borderColor: theme.border, color: theme.sub }}
                        >
                            Abandonar sin confirmar
                        </button>
                    </div>
                </div>
            )}

            {gameState.phase === 'setup' && !restoredRound &&
                shouldShowIntro(onboarding, visibleGameState.history.roundCounter) && (
                <IntroOverlay
                    theme={theme}
                    hintMode={gameState.settings.hintMode}
                    onDone={actions.dismissIntro}
                    // Abrir el manual no quema la intro: se suspende
                    // y vuelve al cerrarlo, en el mismo paso.
                    suspended={howToPlayOpen}
                    onOpenManual={openManual}
                />
            )}

            {/* Progression Unlock Overlay */}
            {pendingUnlocks.length > 0 && unlocksVisible && (
                <OptionalBoundary label="desbloqueos" onError={dismissUnlocks}>
                <Suspense fallback={null}>
                    <UnlockNotification
                        unlocks={pendingUnlocks}
                        theme={theme}
                        onDismiss={dismissUnlocks}
                    />
                </Suspense>
                </OptionalBoundary>
            )}

            <Suspense fallback={<LoadingSpinner theme={theme} />}>
                {settingsEverOpen && (
                <OptionalBoundary
                    label="ajustes"
                    fallback={settingsOpen ? <ChunkFallback label="los ajustes" onClose={closeSettings} /> : null}
                >
                <SettingsDrawer
                    isOpen={settingsOpen}
                    onClose={closeSettings}
                    theme={theme}
                    themeName={themeName}
                    setThemeName={setThemeName}
                    gameState={visibleGameState}
                    visibleProgressions={visibleProgressions}
                    onUpdateSettings={actions.updateSettings}
                    onOpenHowToPlay={openManual}
                    volume={volume}
                    setVolume={setVolume}
                    settingsPresets={settingsPresets}
                    onSaveSettingsPreset={actions.saveSettingsPreset}
                    onLoadSettingsPreset={actions.loadSettingsPreset}
                    onDeleteSettingsPreset={actions.deleteSettingsPreset}
                />
                </OptionalBoundary>
                )}

                {/* En layout con pestañas el selector vive inline en setup;
                    montar también el modal duplicaba estado y su foto vieja
                    de conjuntos podía pisar los guardados en el inline. */}
                {!gameState.settings.useTabbedLayout && categoriesEverOpen && (
                <OptionalBoundary
                    label="categorías"
                    fallback={categoriesOpen ? <ChunkFallback label="las categorías" onClose={closeCategories} /> : null}
                >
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
                    temporaryBlacklist={visibleGameState.history.temporaryBlacklist}
                    onSetCategories={actions.setCategories}
                    userCategories={userCategories}
                    onUpsertUserCategory={actions.upsertUserCategory}
                    onDeleteUserCategory={actions.deleteUserCategory}
                    onImportUserCategories={actions.importUserCategories}
                    onExportUserCategoriesText={actions.exportUserCategoriesText}
                    categoryPresets={categoryPresets}
                    onCategoryPresetsChange={setCategoryPresets}
                />
                </OptionalBoundary>
                )}

                {manualEverOpen && (
                <OptionalBoundary
                    label="manual"
                    fallback={howToPlayOpen ? <ChunkFallback label="el manual" onClose={closeManual} /> : null}
                >
                <ManualView
                    isOpen={howToPlayOpen}
                    onClose={closeManual}
                    theme={theme}
                />
                </OptionalBoundary>
                )}
            </Suspense>
        </div>
    );
}

export default App;
