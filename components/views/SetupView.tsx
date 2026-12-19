import React, { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react';
import { LoadingSpinner } from '../LoadingSpinner';
import { GameState, ThemeConfig, ThemeName, SettingsPreset, UserCategory } from '../../types';
import { Users, X, Save, Check, Database, LayoutGrid, Settings, ChevronRight, ChevronUp, Lock, Droplets, ScanEye, Ghost, ShieldCheck, Network, Beer, Eye, Zap, UserMinus, Brain, Gavel, AlertTriangle, Gamepad2, Pencil, Pipette, Sparkles, Palette, Shield, ArrowUp, ArrowDown, Trophy, RotateCw, BookOpen, SlidersHorizontal, ScrollText } from 'lucide-react';
import { GameModeWithTabs, GameModeItem } from '../GameModeWithTabs';
import { OptionalBoundary } from '../ErrorBoundary';

// Sustituto en línea cuando una pestaña diferida no puede cargar
// (chunk caído tras una actualización): decirlo en vez de dejar
// la pestaña en blanco sin explicación.
const InlineChunkFallback: React.FC<{ label: string; theme: ThemeConfig }> = ({ label, theme }) => (
    <p role="alert" className="text-sm leading-relaxed p-4" style={{ color: theme.text }}>
        No se pudo cargar {label}. Puede pasar tras una actualización;
        tus datos están a salvo y recargar la app lo recupera.
    </p>
);
const CategorySelector = lazy(() => import('../CategorySelector').then(m => ({ default: m.CategorySelector })));
const SettingsDrawer = lazy(() => import('../SettingsDrawer').then(m => ({ default: m.SettingsDrawer })));
const StatsSection = lazy(() => import('../settings/StatsSection').then(m => ({ default: m.StatsSection })));
import { getMemoryConfigForDifficulty } from '../../utils/memoryWordGenerator';
import { effectiveMemorySeconds } from '../../utils/memoryTime';
import { getPlayerColor, getPlayerInitials } from '../../utils/playerHelpers';
import { getVault } from '../../utils/core/vault';
import { GAME_LIMITS } from '../../constants';
import { CANONICAL_CATEGORY_MANIFEST } from '../../categoryManifest';
import { ProgressionBadge } from '../progression/ProgressionBadge';
import { fireConfetti } from '../../utils/effects';
import { PlayerBank } from '../PlayerBank';
import { PlayerCardPremium } from '../PlayerCardPremium';
import { clampImpostorCount, findDuplicatePlayer, normalizePlayerName, statsKeyForName } from '../../utils/identity';
import { PresetsScreen } from '../PresetsScreen';
import { experiencePresetById } from '../../utils/experiencePresets';
import { PresetTableContext, recommendPreset } from '../../utils/presetAdvice';
const NightSummary = lazy(() => import('../NightSummary').then(m => ({ default: m.NightSummary })));
const ReleaseNotes = lazy(() => import('../ReleaseNotes').then(m => ({ default: m.ReleaseNotes })));
import { ProtocolExplanationCard } from '../Onboarding';
import { ExperiencePresetId } from '../../utils/experiencePresets';
import { OnboardingState, activeProtocolIds, shouldExplainProtocol } from '../../utils/onboarding';
import { deriveNightRecords } from '../../utils/nightSummary';
import { UserCategoryInput, MergeReport, ImportEntryError } from '../../utils/userCategories';
import { Moon } from 'lucide-react';
import {
    calculatePartyIntensity, PARTY_INTENSITY_LABELS, PARTY_ROLE_INFO, partyRolesForTable,
} from '../../utils/partyLogic';
import { vibrate } from '../../utils/haptics';
import { armedDebugForces } from '../../utils/debugForces';
import { readableOn, withAlpha, alertTextColor, readableAccent, cardSurface, inkOnBackground } from '../../utils/color';
import { useDialogA11y, useInitialFocus } from '../../hooks/useDialog';
import { useTabList } from '../../hooks/useTabList';


interface Props {
    gameState: GameState;
    setGameState: React.Dispatch<React.SetStateAction<GameState>>;
    savedPlayers: string[];
    onAddPlayer: (name: string) => boolean;
    onRemovePlayer: (id: string) => void;
    onSaveToBank: (name: string) => void;
    onDeleteFromBank: (name: string) => void;
    onUpdateSettings: (s: Partial<GameState['settings']>) => void;
    onStartGame: () => void;
    onOpenSettings: () => void;
    onOpenCategories: () => void;
    theme: ThemeConfig;
    hydrationTimer: number;
    onHydrationUnlock: () => void;
    onCyclePlayerColor: (id: string) => void;
    onToggleCategory: (cat: string) => void;
    onToggleCollection: (colId: string) => void;
    onToggleAllCategories: () => void;
    onSetCategories?: (cats: string[]) => void;
    onToggleFavoriteCategory?: (cat: string) => void;
    onBlockCategory?: (cat: string) => void;
    themeName: ThemeName;
    setThemeName: React.Dispatch<React.SetStateAction<ThemeName>>;
    volume?: number;
    setVolume?: (v: number) => void;
    onOpenHowToPlay?: () => void;
    settingsPresets?: SettingsPreset[];
    onSaveSettingsPreset?: (name: string) => void;
    onLoadSettingsPreset?: (id: string) => { droppedCategories: number; fellBackToAll: boolean } | null | void;
    onDeleteSettingsPreset?: (id: string) => void;
    // Fase 3: presets de experiencia, categorías propias, onboarding
    activeExperiencePreset?: ExperiencePresetId | 'personalizado' | null;
    canUndoPreset?: boolean;
    onApplyPreset?: (presetId: ExperiencePresetId) => string[];
    onUndoPreset?: () => string[] | null;
    userCategories?: UserCategory[];
    onUpsertUserCategory?: (
        input: UserCategoryInput,
        editingId?: string
    ) => Promise<{ ok: boolean; errors: string[]; warnings: string[]; id?: string; persisted?: boolean }>;
    onDeleteUserCategory?: (id: string) => boolean;
    onImportUserCategories?: (text: string) => Promise<{
        report: MergeReport;
        errors: ImportEntryError[];
        warnings: string[];
        persisted?: boolean;
    }>;
    onExportUserCategoriesText?: () => string;
    categoryPresets?: import('../../types').CategoryPreset[];
    onCategoryPresetsChange?: React.Dispatch<React.SetStateAction<import('../../types').CategoryPreset[]>>;
    onboarding?: OnboardingState;
    onProtocolExplained?: (protocolId: string) => void;
    nightSummaryExcludeRoundId?: string | null;
    getPlayerProgression?: (playerName: string) => import('../../types').PlayerProgression;
    visibleProgressions?: Record<string, import('../../types').PlayerProgression>;
}

export const SetupView: React.FC<Props> = ({
    gameState, setGameState, savedPlayers, onAddPlayer, onRemovePlayer, onSaveToBank, onDeleteFromBank,
    onUpdateSettings, onStartGame, onOpenSettings, onOpenCategories,
    theme, hydrationTimer, onHydrationUnlock, onCyclePlayerColor,
    onToggleCategory, onToggleCollection, onToggleAllCategories, onSetCategories,
    onToggleFavoriteCategory, onBlockCategory, themeName, setThemeName,
    volume, setVolume, onOpenHowToPlay,
    settingsPresets, onSaveSettingsPreset, onLoadSettingsPreset, onDeleteSettingsPreset,
    activeExperiencePreset, canUndoPreset, onApplyPreset, onUndoPreset,
    userCategories, onUpsertUserCategory, onDeleteUserCategory,
    onImportUserCategories, onExportUserCategoriesText,
    categoryPresets, onCategoryPresetsChange,
    onboarding, onProtocolExplained, nightSummaryExcludeRoundId, getPlayerProgression,
    visibleProgressions = {}
}) => {
    const [newPlayerName, setNewPlayerName] = useState('');
    const [showAutocomplete, setShowAutocomplete] = useState(false);
    const [autocompleteResults, setAutocompleteResults] = useState<string[]>([]);
    const [autocompleteIndex, setAutocompleteIndex] = useState(-1);
    const [validationError, setValidationError] = useState<string | null>(null);
    const [showBank, setShowBank] = useState(false);
    const [isEditingPlayers, setIsEditingPlayers] = useState(false);
    const [showProgressionModal, setShowProgressionModal] = useState(false);
    const progressionDialogRef = useDialogA11y(
        showProgressionModal,
        () => setShowProgressionModal(false)
    );
    const [showNightSummary, setShowNightSummary] = useState(false);
    const [showReleaseNotes, setShowReleaseNotes] = useState(false);
    const [showPresets, setShowPresets] = useState(false);
    // Hidratación: alertdialog modal de verdad (trampa de foco).
    // Escape no lo salta: la pausa se cumple o se espera; al llegar
    // a 0 el botón recibe el foco y se anuncia que ya se puede.
    const hydrationDialogRef = useDialogA11y(
        gameState.partyState.isHydrationLocked,
        () => { /* sin atajo: la pausa de agua no se salta con Escape */ }
    );
    const hydrationButtonRef = useInitialFocus<HTMLButtonElement>(
        gameState.partyState.isHydrationLocked && hydrationTimer <= 0 ? 'hydration-ready' : null
    );
    // Mejora 4: mostrar botón Save expandido dentro del área de Database
    const [showSaveInBank, setShowSaveInBank] = useState(false);
    // Menu Banco: cierra al tocar fuera (antes quedaba flotando).
    useEffect(() => {
        if (!showSaveInBank) return;
        const onDown = (e: PointerEvent) => {
            if (!(e.target as Element).closest('[data-bank-menu]')) setShowSaveInBank(false);
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowSaveInBank(false); };
        window.addEventListener('pointerdown', onDown);
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('pointerdown', onDown);
            window.removeEventListener('keydown', onKey);
        };
    }, [showSaveInBank]);
    const [activeTab, setActiveTab] = useState<'players' | 'protocols' | 'progression' | 'categories' | 'settings'>('players');
    const setupTabs = useTabList(
        ['players', 'protocols', 'progression', 'categories', 'settings'] as const,
        activeTab,
        (id) => { setActiveTab(id); vibrate(10); document.getElementById('main-scroll-container')?.scrollTo({ top: 0 }); }
    );
    // Anuncios neutros de mesa para lector: quitar/mover/rotar cambia
    // el orden de paso y hay que oírlo sin ver la pantalla.
    const [playerAnnouncement, setPlayerAnnouncement] = useState('');

    // Mejora UI Adaptativa: Apple Music-like scroll hide/show
    const [isCompactUI, setIsCompactUI] = useState(false);
    // M3: el extended FAB se encoge a FAB al bajar por la principal
    // y se despliega al volver arriba (histéresis para no parpadear).
    // Solo es visual en modo Material; fuera de él no cambia nada.
    const [fabCompact, setFabCompact] = useState(false);
    useEffect(() => {
        const el = document.querySelector('[data-scroll-region]');
        if (!el) return;
        let ticking = false;
        const onScroll = () => {
            if (ticking) return;
            ticking = true;
            window.requestAnimationFrame(() => {
                const y = (el as HTMLElement).scrollTop;
                setFabCompact(prev => (prev ? y > 140 : y > 260));
                ticking = false;
            });
        };
        el.addEventListener('scroll', onScroll, { passive: true });
        return () => el.removeEventListener('scroll', onScroll);
    }, [gameState.settings.useTabbedLayout]);

    useEffect(() => {
        if (!gameState.settings.useTabbedLayout) return;
        
        const scrollContainer = document.getElementById('main-scroll-container');
        if (!scrollContainer) return;

        let lastScrollY = scrollContainer.scrollTop;
        let ticking = false;

        const handleScroll = () => {
            if (!ticking) {
                window.requestAnimationFrame(() => {
                    const currentScrollY = scrollContainer.scrollTop;
                    const maxScroll = scrollContainer.scrollHeight - scrollContainer.clientHeight;
                    
                    if (currentScrollY > lastScrollY && currentScrollY > 60 && currentScrollY < maxScroll - 20) {
                        setIsCompactUI(true);
                    } else if (currentScrollY < lastScrollY - 10 || currentScrollY <= 60 || currentScrollY >= maxScroll - 20) {
                        setIsCompactUI(false);
                    }
                    
                    lastScrollY = currentScrollY;
                    ticking = false;
                });
                ticking = true;
            }
        };

        scrollContainer.addEventListener('scroll', handleScroll, { passive: true });
        return () => scrollContainer.removeEventListener('scroll', handleScroll);
    }, [gameState.settings.useTabbedLayout]);

    const autocompleteTimeoutRef = useRef<number | null>(null);

    const [tapCount, setTapCount] = useState(0);
    const [lastTapTime, setLastTapTime] = useState(0);
    const [showActivationProgress, setShowActivationProgress] = useState(false);
    const tapTimeoutRef = useRef<number | null>(null);

    // Puntos de velo estáticos: la animación infinita de cabecera
    // era calor y distracción sin informar de nada.
    const particles = useMemo(() =>
        Array.from({ length: 12 }, (_, i) => ({
            id: i,
            left: `${Math.random() * 100}%`,
            top: `${Math.random() * 100}%`,
        }))
    , []);

    const handleLogoTap = () => {
        if (gameState.debugState.isEnabled) return;
        const now = Date.now();
        const nextCount = now - lastTapTime > 2000 ? 1 : tapCount + 1;
        setTapCount(nextCount);
        setLastTapTime(now);
        setShowActivationProgress(true);
        vibrate(nextCount < 4 ? 30 : [50, 50, 100]);
        if (tapTimeoutRef.current) clearTimeout(tapTimeoutRef.current);
        tapTimeoutRef.current = window.setTimeout(() => {
            setShowActivationProgress(false);
            setTapCount(0);
        }, 2000);
        if (nextCount >= 5) {
            setGameState(prev => ({ ...prev, debugState: { ...prev.debugState, isEnabled: true } }));
            void fireConfetti({ particleCount: 100, spread: 70, origin: { y: 0.3 }, colors: [theme.accent, '#00ff00', '#ffffff'] });
            setTapCount(0);
            setShowActivationProgress(false);
        }
    };

    useEffect(() => {
        return () => {
            if (autocompleteTimeoutRef.current) clearTimeout(autocompleteTimeoutRef.current);
            if (tapTimeoutRef.current) clearTimeout(tapTimeoutRef.current);
        };
    }, []);

    const isParty = gameState.settings.partyMode;
    // Centinela visible siempre que pueda afectar a la próxima
    // ronda: consola abierta O forzados armados con la consola
    // cerrada. Sin esto, cerrar el panel dejaba la mesa jugando
    // rondas forzadas sin saberlo.
    const armedForces = armedDebugForces(gameState.debugState);
    const centinelaVisible = gameState.debugState.isEnabled || armedForces.length > 0;
    const isValidToStart = gameState.players.length >= 3;

    const { MIN_PLAYERS, MAX_PLAYERS } = GAME_LIMITS;
    const RECOMMENDED_PLAYERS = { min: GAME_LIMITS.RECOMMENDED_MIN, max: GAME_LIMITS.RECOMMENDED_MAX };

    const playerCount = gameState.players.length;
    const isUnderMin = playerCount < MIN_PLAYERS;
    const isOverMax = playerCount >= MAX_PLAYERS;
    const isRecommended = playerCount >= RECOMMENDED_PLAYERS.min && playerCount <= RECOMMENDED_PLAYERS.max;

    const validatePlayerName = useCallback((name: string): { valid: boolean; error?: string } => {
        const trimmed = name.trim();
        if (trimmed.length === 0) return { valid: false, error: 'El nombre no puede estar vacío' };
        if (trimmed.length < 2)  return { valid: false, error: 'Mínimo 2 caracteres' };
        if (trimmed.length > 20) return { valid: false, error: 'Máximo 20 caracteres' };
        if (findDuplicatePlayer(gameState.players, trimmed))
            return { valid: false, error: 'Ya existe un jugador con este nombre' };
        return { valid: true };
    }, [gameState.players]);

    useEffect(() => {
        const trimmed = newPlayerName.trim();
        if (trimmed.length >= 1) {
            const matches = savedPlayers
                .filter(name => normalizePlayerName(name).includes(normalizePlayerName(trimmed)) && !findDuplicatePlayer(gameState.players, name))
                .slice(0, 5);
            setAutocompleteResults(matches);
            setAutocompleteIndex(-1);
            setShowAutocomplete(matches.length > 0);
            const validation = validatePlayerName(newPlayerName);
            setValidationError(
                validation.valid || trimmed.length < 2
                    ? null
                    : validation.error || null
            );
        } else {
            setShowAutocomplete(false);
            setValidationError(null);
        }
    }, [newPlayerName, savedPlayers, gameState.players, validatePlayerName]);

    // Al añadir, el botón se deshabilita (nombre vacío): si la
    // activación vino de teclado/lector (clic sintético, detail 0),
    // el foco vuelve al campo para seguir escribiendo la mesa. Con
    // el dedo no se fuerza: no reabrir el teclado a quien ya acabó.
    const refocusPlayerInput = (syntheticClick: boolean) => {
        if (!syntheticClick) return;
        requestAnimationFrame(() => {
            document.getElementById('player-name-input-tabbed')?.focus({ preventScroll: true });
            document.getElementById('player-name-input')?.focus({ preventScroll: true });
        });
    };

    const handleAddPlayer = (syntheticClick = false) => {
        if (!validatePlayerName(newPlayerName).valid) return;
        if (!onAddPlayer(newPlayerName)) {
            setValidationError('Ya existe un jugador con este nombre');
            return;
        }
        setNewPlayerName('');
        setShowAutocomplete(false);
        setShowSaveInBank(false);
        refocusPlayerInput(syntheticClick);
    };

    const handleAddFromAutocomplete = (name: string, syntheticClick = false) => {
        if (!onAddPlayer(name)) {
            setValidationError('Ya existe un jugador con este nombre');
            return;
        }
        setNewPlayerName('');
        setShowAutocomplete(false);
        refocusPlayerInput(syntheticClick);
    };

    // Combobox del banco: flechas recorren sugerencias sin salir
    // del input, Enter elige la marcada (o añade lo escrito) y
    // Escape cierra la lista. Mismo handler en ambos layouts.
    const handlePlayerNameKeyDown = (e: React.KeyboardEvent) => {
        const listOpen = showAutocomplete && autocompleteResults.length > 0;
        if (e.key === 'ArrowDown' && listOpen) {
            e.preventDefault();
            setAutocompleteIndex(i => (i + 1) % autocompleteResults.length);
        } else if (e.key === 'ArrowUp' && listOpen) {
            e.preventDefault();
            setAutocompleteIndex(i => (i <= 0 ? autocompleteResults.length - 1 : i - 1));
        } else if (e.key === 'Escape' && listOpen) {
            e.preventDefault();
            setShowAutocomplete(false);
            setAutocompleteIndex(-1);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (listOpen && autocompleteIndex >= 0) {
                handleAddFromAutocomplete(autocompleteResults[autocompleteIndex]);
            } else if (!validationError) {
                handleAddPlayer();
            }
        }
    };

    // useCallback: identidad estable para el memo de
    // PlayerCardPremium (sin esto cada render repintaba las tarjetas).
    const playerTotal = gameState.players.length;
    const handleMovePlayer = useCallback((index: number, direction: -1 | 1) => {
        const newIndex = index + direction;
        if (newIndex < 0 || newIndex >= playerTotal) return;
        setGameState(prev => {
            if (newIndex >= prev.players.length) return prev;
            const newPlayers = [...prev.players];
            [newPlayers[index], newPlayers[newIndex]] = [newPlayers[newIndex], newPlayers[index]];
            return { ...prev, players: newPlayers };
        });
        vibrate(10);
    }, [playerTotal, setGameState]);

    // Segunda pasada de foco (bloque 5): quitar un jugador desmonta
    // el botón enfocado y moverlo al borde lo deshabilita; en ambos
    // casos el foco caía a <body> y el lector perdía la mesa. Ahora
    // va al siguiente jugador (o al anterior, o al campo de nombre)
    // y al botón contrario al llegar al borde, con anuncio neutro.
    const focusPlayerAction = useCallback((action: string, playerId?: string) => {
        requestAnimationFrame(() => {
            // CSS.escape: un id importado/corrupto con comillas o
            // corchetes rompía el selector (SyntaxError y foco perdido).
            const selector = playerId
                ? `[data-player-action="${action}"][data-player-id="${CSS.escape(playerId)}"]`
                : `[data-player-action="${action}"]`;
            const el = document.querySelector<HTMLButtonElement>(selector);
            if (el && !el.disabled) { el.focus({ preventScroll: true }); return; }
            document.getElementById('player-name-input-tabbed')?.focus({ preventScroll: true });
            document.getElementById('player-name-input')?.focus({ preventScroll: true });
        });
    }, []);

    const handleRemovePlayerWithFocus = useCallback((id: string) => {
        const index = gameState.players.findIndex(pl => pl.id === id);
        const removed = gameState.players[index];
        const next = gameState.players[index + 1] ?? gameState.players[index - 1];
        onRemovePlayer(id);
        if (removed) {
            const remaining = gameState.players.length - 1;
            setPlayerAnnouncement(
                `${removed.name} eliminado de la mesa. Quedan ${remaining} jugador${remaining === 1 ? '' : 'es'}.`
            );
        }
        if (next) focusPlayerAction('remove', next.id);
        else focusPlayerAction('remove');
    }, [gameState.players, onRemovePlayer, focusPlayerAction]);

    const handleMovePlayerWithFocus = useCallback((index: number, direction: -1 | 1) => {
        const player = gameState.players[index];
        const newIndex = index + direction;
        if (!player || newIndex < 0 || newIndex >= gameState.players.length) return;
        handleMovePlayer(index, direction);
        setPlayerAnnouncement(
            `${player.name} ahora va en la posición ${newIndex + 1} de ${gameState.players.length} en el orden de paso.`
        );
        // Al llegar al borde, el botón pulsado queda deshabilitado:
        // el foco pasa al contrario del mismo jugador.
        if (newIndex === 0) focusPlayerAction('move-down', player.id);
        else if (newIndex === gameState.players.length - 1) focusPlayerAction('move-up', player.id);
    }, [gameState.players, handleMovePlayer, focusPlayerAction]);

    // Rotar el orden de la lista: el móvil se pasa en este orden, así
    // que rotarlo entre sesiones reparte también los asientos que
    // favorecen o perjudican en protocolos dependientes del orden.
    const handleRotatePlayers = () => {
        if (gameState.players.length >= 2) {
            setPlayerAnnouncement(
                `Orden de paso rotado: ahora empieza ${gameState.players[1].name}.`
            );
        }
        setGameState(prev => prev.players.length < 2 ? prev : {
            ...prev,
            players: [...prev.players.slice(1), prev.players[0]],
        });
        vibrate(10);
    };

    const playerAnnouncementRegion = (
        <div role="status" aria-live="polite" className="sr-only">{playerAnnouncement}</div>
    );

    const rotateOrderButton = isEditingPlayers && gameState.players.length >= 2 ? (
        <button
            type="button"
            onClick={handleRotatePlayers}
            aria-label="Rotar el orden de jugadores (el primero pasa al final)"
            className="flex items-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-xl transition-all duration-300 hover:scale-105 active:scale-105"
            style={{
                backgroundColor: `${theme.accent}20`,
                color: readableAccent(theme),
                border: `1px solid ${theme.accent}40`
            }}
        >
            <RotateCw size={13} /><span className="text-[10px] font-black uppercase tracking-wider">Rotar</span>
        </button>
    ) : null;

    // useCallback: GameModeWithTabs ya era memo, pero recibía un
    // onModeToggle nuevo en cada render y el memo no servía de nada.
    const handleModeToggle = useCallback((id: string) => {
        switch (id) {
            case 'hint':       onUpdateSettings({ hintMode: !gameState.settings.hintMode }); break;
            case 'troll':      onUpdateSettings({ trollMode: !gameState.settings.trollMode }); break;
            case 'architect':  onUpdateSettings({ architectMode: !gameState.settings.architectMode }); break;
            case 'nexus':      onUpdateSettings({ nexusMode: !gameState.settings.nexusMode }); break;
            case 'party':      onUpdateSettings({ partyMode: !gameState.settings.partyMode }); break;
            case 'oracle':     onUpdateSettings({ oracleMode: !gameState.settings.oracleMode }); break;
            case 'vanguardia': onUpdateSettings({ vanguardiaMode: !gameState.settings.vanguardiaMode }); break;
            case 'renuncia':   onUpdateSettings({ renunciaMode: !gameState.settings.renunciaMode }); break;
            case 'magistrado': onUpdateSettings({ protocolMagistrado: !gameState.settings.protocolMagistrado }); break;
            case 'sifon':      onUpdateSettings({ useSifonMode: !gameState.settings.useSifonMode }); break;
            case 'prisma':     onUpdateSettings({ usePrismaMode: !gameState.settings.usePrismaMode, usePrismaLiteMode: false }); break;
            case 'prismaLite': onUpdateSettings({ usePrismaLiteMode: !gameState.settings.usePrismaLiteMode, usePrismaMode: false }); break;
            case 'memory': {
                const config = gameState.settings.memoryModeConfig;
                if (!config.enabled) {
                    const defaults = getMemoryConfigForDifficulty(config.difficulty);
                    onUpdateSettings({ memoryModeConfig: { ...config, enabled: true, ...defaults } });
                } else {
                    onUpdateSettings({ memoryModeConfig: { ...config, enabled: false } });
                }
                break;
            }
        }
    }, [gameState.settings, onUpdateSettings]);

    const modes: GameModeItem[] = useMemo(() => {
        const playerCount = gameState.players.length;
        const impostorCount = gameState.impostorCount;
        const hintMode = gameState.settings.hintMode;
        const renunciaEligible = playerCount >= 5 && impostorCount >= 2;
        const sifonEligible = hintMode && impostorCount >= 2;
        return [
        { id: 'hint',       name: 'Pistas',     description: 'Los impostores reciben una pista, si la categoría tiene.',    icon: <ScanEye size={20} />,     isActive: hintMode },
        { id: 'oracle',     name: 'Oráculo',    description: 'Un civil previo al impostor, con margen, puede elegir en secreto su pista.',        icon: <Eye size={20} />,         isActive: gameState.settings.oracleMode, isDisabled: !hintMode, disabledReason: !hintMode ? 'Requiere el modo Pistas.' : undefined },
        { id: 'prisma',     name: 'Prisma',     description: 'El impostor solitario elige pistas con filtración a civiles, o ninguna.',         icon: <Sparkles size={20} />,    isActive: gameState.settings.usePrismaMode, isDisabled: impostorCount !== 1 || !hintMode, disabledReason: impostorCount !== 1 ? 'Solo con exactamente 1 impostor.' : (!hintMode ? 'Requiere el modo Pistas.' : undefined) },
        { id: 'prismaLite', name: 'Prisma Lite',description: 'Como Prisma, pero la filtración llega a un solo civil posterior no inmediato, si lo hay.',    icon: <Sparkles size={20} />,    isActive: gameState.settings.usePrismaLiteMode, isDisabled: impostorCount !== 1 || !hintMode, disabledReason: impostorCount !== 1 ? 'Solo con exactamente 1 impostor.' : (!hintMode ? 'Requiere el modo Pistas.' : undefined) },
        { id: 'sifon',      name: 'Sifón',      description: 'Dos pistas a costa de sus aliados, con filtración a civiles posteriores.',        icon: <Pipette size={20} />,     isActive: gameState.settings.useSifonMode, isDisabled: !sifonEligible, disabledReason: sifonEligible ? undefined : (!hintMode ? 'Requiere el modo Pistas.' : 'Requiere ≥2 impostores.') },
        { id: 'vanguardia', name: 'Vanguardia', description: 'Compensación si el impostor es el iniciador sugerido: segunda pista o categoría excluida, según Ajustes.',            icon: <Zap size={20} />,         isActive: gameState.settings.vanguardiaMode, isDisabled: !hintMode, disabledReason: !hintMode ? 'Requiere el modo Pistas.' : undefined },
        { id: 'architect',  name: 'Arquitecto', description: 'El primer jugador puede elegir la palabra entre dos opciones en su turno.',       icon: <ShieldCheck size={20} />, isActive: gameState.settings.architectMode },
        { id: 'magistrado', name: 'Magistrado', description: 'Alcalde civil anunciado en público en ~85 % de las rondas elegibles; su voto desempata en la mesa.',       icon: <Gavel size={20} />,       isActive: gameState.settings.protocolMagistrado, isDisabled: playerCount < (gameState.settings.magistradoMinPlayers ?? 6) || playerCount - impostorCount < 3, disabledReason: playerCount < (gameState.settings.magistradoMinPlayers ?? 6) ? `Requiere ≥${gameState.settings.magistradoMinPlayers ?? 6} jugadores.` : (playerCount - impostorCount < 3 ? 'Requiere al menos 3 civiles.' : undefined) },
        { id: 'nexus',      name: 'Nexus',      description: impostorCount < 2 ? 'Inerte con 1 impostor: requiere ≥2.' : 'Los impostores se conocen entre sí.', icon: <Network size={20} />, isActive: gameState.settings.nexusMode, isDisabled: impostorCount < 2, disabledReason: impostorCount < 2 ? 'Requiere ≥2 impostores.' : undefined },
        { id: 'renuncia',   name: 'Renuncia',   description: 'En algunas rondas, un impostor puede aceptar, rechazar o pasar su rol a otro.',        icon: <UserMinus size={20} />,   isActive: gameState.settings.renunciaMode, isDisabled: !renunciaEligible, disabledReason: renunciaEligible ? undefined : 'Requiere ≥5 jugadores y ≥2 impostores.' },
        { id: 'memory',     name: 'Memoria',    description: 'La palabra aparece y desaparece; el impostor solo ve distractores.',             icon: <Brain size={20} />,       isActive: gameState.settings.memoryModeConfig.enabled },
        { id: 'party',      name: 'Fiesta',     description: gameState.settings.partyAlcoholFree ? 'Roles sociales y retos sin alcohol. Solo si la mesa quiere.' : 'Roles sociales y retos de bebida opcionales. Solo si la mesa quiere.',            icon: <Beer size={20} />,        isActive: gameState.settings.partyMode },
        { id: 'troll',      name: 'Troll',      description: 'Ronda torcida ocasional: sustituye a los demás protocolos; quedan Fiesta, Memoria y Pistas.',     icon: <Ghost size={20} />,       isActive: gameState.settings.trollMode },
        ];
    }, [gameState.settings, gameState.players.length, gameState.impostorCount]);

    // Avisos de configuración que no bloquean, pero conviene ver antes
    // de repartir. La app solo reparte/revela: avisar, no dirigir.
    const modeWarnings: string[] = [];
    if (gameState.settings.nexusMode && gameState.impostorCount < 2) {
        modeWarnings.push('Nexus está activo pero inerte con 1 impostor: no habrá aliados que revelar.');
    }
    if (gameState.players.length >= 3 && gameState.impostorCount >= gameState.players.length - 1) {
        modeWarnings.push(`Casi todos serían impostores (${gameState.impostorCount} de ${gameState.players.length}): quedaría como mucho un civil con la palabra.`);
    }
    const civilians = gameState.players.length - gameState.impostorCount;
    const specialCivilRoles = [
        gameState.settings.architectMode,
        gameState.settings.oracleMode && gameState.settings.hintMode,
        gameState.settings.protocolMagistrado,
    ].filter(Boolean).length;
    if (gameState.players.length >= 3 && civilians <= 2 && specialCivilRoles >= 2) {
        modeWarnings.push('Mesa pequeña con varios papeles civiles especiales: por eliminación puede deducirse quién es impostor. Considera apagar algún protocolo o añadir jugadores.');
    }
    const modeWarningsBlock = modeWarnings.length > 0 ? (
        <div className="space-y-2">
            {modeWarnings.map(warning => (
                <div
                    key={warning}
                    className="flex items-start gap-2 px-3 py-2 rounded-xl text-[10px] font-bold leading-relaxed bg-amber-500/10 border border-amber-500/20"
                    style={{ color: alertTextColor(theme.text, 'warning') }}
                >
                    <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                    <span>{warning}</span>
                </div>
            ))}
        </div>
    ) : null;

    // Total real de la noche (puede superar los 60 registros
    // conservados), menos la ronda excluida si está entre ellos.
    const nightDerived = deriveNightRecords(gameState.history);
    const nightRoundsCount = Math.max(
        nightDerived.records.filter(record => record.id !== nightSummaryExcludeRoundId).length,
        nightDerived.totalRounds -
            (nightDerived.records.some(record => record.id === nightSummaryExcludeRoundId) ? 1 : 0)
    );
    const unseenActiveProtocols = onboarding
        ? activeProtocolIds(gameState.settings).filter(id => shouldExplainProtocol(onboarding, id))
        : [];

    // Presets en pantalla aparte (2026-12-15): la principal solo
    // enseña el acceso con el activo/recomendado de un vistazo; la
    // recomendación según mesa e historial vive en presetAdvice y
    // nunca se aplica sola.
    const presetTable: PresetTableContext = (() => {
        const sessions = gameState.players.map(p =>
            getVault(statsKeyForName(p.name), gameState.history.playerStats)
                .metrics.totalSessions);
        return {
            playerCount: gameState.players.length,
            roundsPlayed: gameState.history.roundCounter,
            nightRounds: nightRoundsCount,
            newPlayerCount: sessions.filter(s => s === 0).length,
            minSessions: sessions.length > 0 ? Math.min(...sessions) : 0,
            partyModeOn: gameState.settings.partyMode,
            partySessionRounds: gameState.partyState.sessionPartyRounds ?? 0,
        };
    })();
    const presetRecommendation = recommendPreset(presetTable);
    const activePresetName = activeExperiencePreset
        && activeExperiencePreset !== 'personalizado'
        ? experiencePresetById(activeExperiencePreset)?.name
        : null;
    const recommendedPresetName = presetRecommendation.presetId
        ? experiencePresetById(presetRecommendation.presetId)?.name
        : null;
    const experiencePresetsBlock = onApplyPreset && onUndoPreset ? (
        <>
            <button
                type="button"
                onClick={() => { setShowPresets(true); vibrate(10); }}
                aria-haspopup="dialog"
                className="ev-card ev-pressable w-full p-5 border text-left relative overflow-hidden"
                style={{
                    backgroundColor: cardSurface(theme, 'F5'),
                    borderColor: theme.border,
                    borderRadius: '24px',
                    boxShadow: '0 20px 60px -15px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.05)',
                }}
            >
                <span className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 min-w-0">
                        <Sparkles size={16} style={{ color: readableAccent(theme) }} />
                        <span className="text-[15px] font-extrabold" style={{ color: theme.text }}>
                            ¿Cómo jugamos hoy?
                        </span>
                    </span>
                    <span
                        className="ev-chip shrink-0"
                        style={{ backgroundColor: `${theme.accent}18`, color: readableAccent(theme) }}
                    >
                        {activePresetName
                            ? <><Check size={10} strokeWidth={3} /> {activePresetName}</>
                            : activeExperiencePreset === 'personalizado'
                            ? <><SlidersHorizontal size={10} /> Personalizado</>
                            : <><SlidersHorizontal size={10} /> Sin preset</>}
                    </span>
                </span>
                <span className="ev-lead block mt-1.5" style={{ color: theme.sub }}>
                    {recommendedPresetName && recommendedPresetName !== activePresetName
                        ? `Presets según vuestra mesa e historial. Recomendado: ${recommendedPresetName}.`
                        : 'Presets según vuestra mesa e historial, con lo que cambiaría cada uno.'}
                </span>
                <span
                    className="flex items-center gap-1 mt-3 text-xs font-black"
                    style={{ color: readableAccent(theme) }}
                >
                    Ver presets <ChevronRight size={14} strokeWidth={3} />
                </span>
            </button>
            {showPresets && (
                <PresetsScreen
                    theme={theme}
                    settings={gameState.settings}
                    impostorCount={gameState.impostorCount}
                    table={presetTable}
                    userCategoryIds={(userCategories ?? []).map(c => c.id)}
                    activePreset={activeExperiencePreset ?? null}
                    canUndo={!!canUndoPreset}
                    onApply={onApplyPreset}
                    onUndo={onUndoPreset}
                    onClose={() => setShowPresets(false)}
                />
            )}
        </>
    ) : null;

    const nightSummaryButton = nightRoundsCount > 0 ? (
        <button
            onClick={() => setShowNightSummary(true)}
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-[24px] border text-[11px] font-black uppercase tracking-wider active:scale-95 transition-transform"
            style={{
                backgroundColor: cardSurface(theme, 'F5'),
                borderColor: theme.border,
                color: theme.text,
            }}
        >
            <Moon size={15} style={{ color: readableAccent(theme) }} />
            Resumen de la noche · {nightRoundsCount} ronda{nightRoundsCount === 1 ? '' : 's'}
        </button>
    ) : null;

    const protocolNoticesBlock = unseenActiveProtocols.length > 0 && onProtocolExplained ? (
        <div className="space-y-2">
            {unseenActiveProtocols.slice(0, 2).map(protocolId => (
                <ProtocolExplanationCard
                    key={protocolId}
                    protocolId={protocolId}
                    theme={theme}
                    onUnderstood={onProtocolExplained}
                    onOpenManual={onOpenHowToPlay}
                />
            ))}
        </div>
    ) : null;


    // Resumen Fiesta visible: intensidad de la noche y roles que
    // entran con esta mesa (fases 2-3). Solo si Fiesta está activo.
    const partySummaryBlock = gameState.settings.partyMode ? (() => {
        const intensity = calculatePartyIntensity(
            (gameState.partyState.sessionPartyRounds ?? 0) + 1,
            new Date(),
            gameState.settings.partyIntensity ?? 'auto'
        );
        const roleNames = partyRolesForTable(gameState.players.length)
            .map(role => PARTY_ROLE_INFO[role].name);
        return (
            <div
                className="flex items-start gap-2 px-3 py-2.5 rounded-xl text-[11px] font-bold leading-relaxed border"
                style={{ backgroundColor: `${theme.accent}10`, borderColor: `${theme.accent}35`, color: theme.text }}
            >
                <Beer size={14} className="shrink-0 mt-0.5" style={{ color: readableAccent(theme) }} aria-hidden="true" />
                <span>
                    Fiesta · {PARTY_INTENSITY_LABELS[intensity]}
                    {gameState.settings.partyAlcoholFree ? ' · sin alcohol' : ''}
                    {' · '}Roles esta ronda: {roleNames.join(', ')}.
                </span>
            </div>
        );
    })() : null;

    const nightSummaryModal = showNightSummary ? (
        <OptionalBoundary label="resumen de noche" onError={() => setShowNightSummary(false)}>
        <Suspense fallback={<LoadingSpinner theme={theme} />}>
            <NightSummary
                gameState={gameState}
                theme={theme}
                onClose={() => setShowNightSummary(false)}
                excludeRoundId={nightSummaryExcludeRoundId}
            />
        </Suspense>
        </OptionalBoundary>
    ) : null;

    // Mejora 5: etiqueta del contador de impostores con clave para transición
    const impostorLabel = gameState.impostorCount === 1 ? 'Clásico' : 'Varios impostores';

    // Resumen de un vistazo antes de Empezar: quién juega, cuántos
    // impostores, qué modos y qué categorías entran en el reparto.
    const activeModeNames = modes.filter(m => m.isActive && !m.isDisabled).map(m => m.name);
    const modesSummary = activeModeNames.length === 0
        ? 'Sin protocolos'
        : activeModeNames.length <= 4
            ? activeModeNames.join(', ')
            : `${activeModeNames.slice(0, 4).join(', ')} +${activeModeNames.length - 4}`;
    const totalCategories = CANONICAL_CATEGORY_MANIFEST.length + (userCategories?.length ?? 0);
    const selectedCategoryCount = gameState.settings.selectedCategories.length;
    const categoriesSummary = selectedCategoryCount === 0 || selectedCategoryCount >= totalCategories
        ? 'Todas las categorías'
        : `${selectedCategoryCount} de ${totalCategories} categorías`;
    const tableSummary = `${playerCount} jugador${playerCount === 1 ? '' : 'es'} · ${gameState.impostorCount} impostor${gameState.impostorCount === 1 ? '' : 'es'} · ${modesSummary} · ${categoriesSummary}`;
    const tableSummaryBlock = isValidToStart ? (
        <p
            className="pointer-events-none mb-2 mx-auto w-fit max-w-full px-3.5 py-1.5 rounded-full border text-xs font-bold text-center"
            style={{ backgroundColor: cardSurface(theme, 1), borderColor: theme.border, color: theme.text, boxShadow: '0 6px 18px -6px rgba(0,0,0,0.35)' }}
        >
            {tableSummary}
        </p>
    ) : null;

    // Sala compacta: con mesa grande (o texto grande) las tarjetas
    // bajan un escalón para ver el orden de paso de un vistazo.
    const compactTabbedRoom = playerCount > 10;
    const compactPlainRoom = playerCount > 12 || gameState.settings.largeText;
    const maxImpostors = Math.max(1, Math.min(GAME_LIMITS.MAX_IMPOSTORS, playerCount - 1));

    if (gameState.partyState.isHydrationLocked) {
        return (
            <div ref={hydrationDialogRef} className="md-water fixed inset-0 z-[100] bg-[#020617] flex flex-col items-center p-8 pt-[calc(2rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))] overflow-y-auto animate-in fade-in duration-500" role="alertdialog" aria-modal="true" aria-labelledby="hydration-title" aria-describedby="hydration-desc">
              <div className="my-auto flex flex-col items-center w-full">
                <div className="w-32 h-32 bg-blue-500/10 rounded-full flex items-center justify-center mb-8 relative shrink-0">
                    <div className="absolute inset-0 bg-blue-500/20 rounded-full opacity-20" />
                    <Droplets size={56} className="text-blue-400 drop-shadow-[0_0_20px_rgba(96,165,250,0.5)]" />
                </div>
                <h2 id="hydration-title" className="text-3xl font-extrabold text-blue-300 text-center mb-3">Pausa de agua</h2>
                <p id="hydration-desc" className="text-blue-100 text-center text-base max-w-xs mb-6 leading-relaxed">
                    Cada 5 rondas Fiesta toca pausa. Quince segundos de respiro
                    para la mesa; beber agua es cosa de cada uno.
                </p>
                <div
                    role="progressbar"
                    aria-label="Tiempo de pausa de agua"
                    aria-valuemin={0}
                    aria-valuemax={15}
                    aria-valuenow={Math.max(0, 15 - hydrationTimer)}
                    aria-valuetext={hydrationTimer > 0 ? `Quedan ${hydrationTimer} segundo${hydrationTimer === 1 ? '' : 's'}` : 'Pausa cumplida'}
                    className="w-full max-w-xs h-2 rounded-full overflow-hidden mb-8"
                    style={{ backgroundColor: 'rgba(147,197,253,0.25)' }}
                >
                    <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                            width: `${Math.min(100, Math.max(0, ((15 - hydrationTimer) / 15) * 100))}%`,
                            backgroundColor: '#60a5fa',
                        }}
                    />
                </div>
                <div className="sr-only" role="status" aria-live="polite">
                    {hydrationTimer <= 0 ? 'Pausa cumplida. Ya podéis continuar.' : ''}
                </div>
                <button
                    ref={hydrationButtonRef}
                    onClick={onHydrationUnlock}
                    disabled={hydrationTimer > 0}
                    aria-label={hydrationTimer > 0 ? `Quedan ${hydrationTimer} segundo${hydrationTimer === 1 ? '' : 's'} de pausa de agua` : 'Continuar'}
                    style={{ backgroundColor: hydrationTimer > 0 ? '#1e293b' : '#2563eb', color: hydrationTimer > 0 ? '#cbd5e1' : 'white' }}
                    className="ev-btn ev-btn-primary w-full max-w-xs min-h-[56px] text-base"
                >
                    {hydrationTimer > 0 ? <><Lock size={16} /> Quedan {hydrationTimer} s</> : <><Check size={20} strokeWidth={3} /> A seguir</>}
                </button>
              </div>
            </div>
        );
    }

    if (gameState.settings.useTabbedLayout) {
        return (
            <div className="flex flex-col h-full relative z-10 animate-in fade-in duration-300 overflow-x-hidden">
                {centinelaVisible && (
                    <div aria-hidden="true" className="fixed inset-0 pointer-events-none z-[60] border-4 border-amber-500/50" />
                )}
                {centinelaVisible && (
                    <div className="fixed right-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-[61] pointer-events-none px-2.5 py-1 rounded-full border-2 animate-in zoom-in duration-300"
                        style={{ backgroundColor: cardSurface(theme, 'F0'), borderColor: theme.accent }}>
                        <span className="text-[11px] font-black uppercase tracking-wider" style={{ color: readableAccent(theme) }}>
                            CENTINELA{armedForces.length > 0 ? ` · ${armedForces.length} forzado${armedForces.length === 1 ? '' : 's'}` : ''}
                        </span>
                    </div>
                )}

                <div id="main-scroll-container" tabIndex={0} role="region" aria-label="Pantalla principal" data-scroll-region className="flex-1 overflow-y-auto overflow-x-hidden px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(12rem+env(safe-area-inset-bottom))] no-scrollbar">
                    {activeTab === 'players' && (
                        <div {...setupTabs.panelProps('players')} className="space-y-6 pt-4 px-1 animate-in fade-in duration-300">
                            {/* Header */}
                            <div>
                                <h3 className="ev-section-title" style={{ color: inkOnBackground(theme, theme.text) }}>
                                    Sala de jugadores
                                </h3>
                                <p className="text-xs mt-0.5" style={{ color: inkOnBackground(theme, theme.sub) }}>
                                    El móvil pasará en este orden
                                </p>
                            </div>

                            {/* Impostores Count selector */}
                            <div 
                                className="ev-card p-5 border relative overflow-hidden"
                                style={{ backgroundColor: cardSurface(theme, 'F5'), borderColor: theme.border, borderRadius: '24px', boxShadow: '0 10px 30px -10px rgba(0,0,0,0.1)' }}
                            >
                                <div className="absolute inset-0 opacity-[0.02] pointer-events-none" style={{ background: `radial-gradient(circle at 50% 50%, ${theme.accent}, transparent 70%)` }} />
                                
                                <div className="flex items-center justify-between mb-4 relative z-10">
                                    <div className="flex items-center gap-2">
                                        <ShieldCheck size={16} style={{ color: readableAccent(theme) }} />
                                        <h3 className="ev-eyebrow" style={{ color: theme.sub }}>Impostores</h3>
                                    </div>
                                    <span className="text-[10px] font-mono uppercase tracking-widest px-2 py-0.5 rounded bg-white/5" style={{ color: readableAccent(theme) }}>
                                        {impostorLabel}
                                    </span>
                                </div>

                                <div className="flex items-center justify-between relative z-10">
                                    <div>
                                        <p className="text-base font-black uppercase tracking-wide" style={{ color: theme.text }}>
                                            {gameState.impostorCount === 1 ? '1 Impostor' : `${gameState.impostorCount} Impostores`}
                                        </p>
                                        <p className="text-[11px] font-mono" style={{ color: theme.sub }}>
                                            El reparto es secreto
                                        </p>
                                    </div>
                                    
                                    <div className="md-stepper flex items-center gap-1 bg-black/25 rounded-xl p-1 border border-white/5">
                                        <button
                                            type="button" aria-label="Un impostor menos" disabled={gameState.impostorCount <= 1} onClick={() => setGameState(prev => ({ ...prev, impostorCount: clampImpostorCount(prev.impostorCount - 1, prev.players.length) }))}
                                            className="w-11 h-11 rounded-lg flex items-center justify-center font-black text-lg transition-all duration-200 hover:bg-white/10 active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent active:bg-white/10"
                                            style={{ color: theme.text }}
                                        >-</button>
                                        <div role="status" aria-label={`${gameState.impostorCount} impostor${gameState.impostorCount === 1 ? '' : 'es'}`} className="w-8 text-center font-black text-sm" style={{ color: theme.text }}>
                                            {gameState.impostorCount}
                                        </div>
                                        <button
                                            type="button" aria-label="Un impostor más" disabled={gameState.impostorCount >= maxImpostors} onClick={() => setGameState(prev => ({ ...prev, impostorCount: clampImpostorCount(prev.impostorCount + 1, prev.players.length) }))}
                                            className="w-11 h-11 rounded-lg flex items-center justify-center font-black text-lg transition-all duration-200 hover:bg-white/10 active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent active:bg-white/10"
                                            style={{ color: theme.text }}
                                        >+</button>
                                    </div>
                                </div>
                            </div>

                            {/* Add Player Input */}
                            <div 
                                className="ev-card p-5 border relative overflow-visible"
                                style={{ backgroundColor: cardSurface(theme, 'F5'), borderColor: theme.border, borderRadius: '24px', boxShadow: '0 10px 30px -10px rgba(0,0,0,0.1)' }}
                            >
                                <div className="flex items-center justify-between mb-4 relative z-10">
                                    <div className="flex items-center gap-2">
                                        <Database size={16} style={{ color: readableAccent(theme) }} />
                                        <h3 className="ev-eyebrow" style={{ color: theme.sub }}>Jugadores</h3>
                                    </div>
                                    <div className="flex items-center gap-2">
                                    {rotateOrderButton}
                                    <button
                                        aria-pressed={isEditingPlayers} onClick={() => setIsEditingPlayers(!isEditingPlayers)}
                                        className={`flex items-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-xl transition-all duration-300 ${
                                            isEditingPlayers ? 'shadow-lg scale-105' : 'hover:scale-105'}
                                         active:scale-105`}
                                        style={{
                                            backgroundColor: isEditingPlayers ? theme.accent : `${theme.accent}20`,
                                            color: isEditingPlayers ? readableOn(readableAccent(theme)) : readableAccent(theme),
                                            border: `1px solid ${isEditingPlayers ? theme.accent : `${theme.accent}40`}`
                                        }}
                                    >
                                        {isEditingPlayers
                                            ? <><Check size={13} strokeWidth={3} /><span className="text-[10px] font-black uppercase tracking-wider">Listo</span></>
                                            : <><Pencil size={13} /><span className="text-[10px] font-black uppercase tracking-wider">Editar</span></>
                                        }
                                    </button>
                                    </div>
                                </div>

                                <div className="relative z-10 mb-4">
                                    <div className="md-name-field relative rounded-2xl overflow-visible mb-3" style={{ backgroundColor: theme.cardBg, border: `2px solid ${validationError ? '#ef4444' : theme.border}`, boxShadow: validationError ? '0 0 0 4px rgba(239,68,68,0.1)' : 'inset 0 2px 4px rgba(0,0,0,0.1)' }}>
                                        <div className="flex gap-2 p-2">
                                            <div data-bank-menu className="relative shrink-0" onKeyDown={e => { if (e.key === 'Escape' && showSaveInBank) { e.stopPropagation(); setShowSaveInBank(false); } }}>
                                                <button
                                                    onClick={() => setShowSaveInBank(s => !s)}
                                                    className="h-11 px-3 rounded-xl flex items-center gap-1.5 transition-all duration-200 hover:scale-105 active:scale-95 border border-white/5 active:scale-105"
                                                    style={{ backgroundColor: showSaveInBank ? theme.accent : `${theme.accent}15`, color: showSaveInBank ? readableOn(theme.accent) : readableAccent(theme) }}
                                                    title="Banco de jugadores" aria-label="Banco de jugadores" aria-expanded={showSaveInBank}
                                                >
                                                    <Database size={18} />
                                                    <span className="text-xs font-extrabold">Banco</span>
                                                </button>
                                                {showSaveInBank && (
                                                    <div className="absolute top-full left-0 mt-2 rounded-xl border shadow-xl z-50 overflow-hidden animate-in slide-in-from-top-2 fade-in duration-200" style={{ backgroundColor: cardSurface(theme, 'F8'), borderColor: theme.accent, minWidth: '160px' }}>
                                                        <button onClick={() => { setShowBank(true); setShowSaveInBank(false); }} className="w-full px-4 py-2.5 text-left flex items-center gap-2 hover:bg-white/10 transition-colors active:bg-white/10">
                                                            <Database size={13} style={{ color: readableAccent(theme) }} />
                                                            <span className="text-xs font-bold" style={{ color: theme.text }}>Ver banco</span>
                                                        </button>
                                                        <div className="h-px" style={{ backgroundColor: withAlpha(theme.border, '50') }} />
                                                        <button onClick={() => { if (newPlayerName.trim()) { onSaveToBank(newPlayerName); setNewPlayerName(''); } setShowSaveInBank(false); }} disabled={!newPlayerName.trim()} className="w-full px-4 py-2.5 text-left flex items-center gap-2 hover:bg-white/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed active:bg-white/10">
                                                            <Save size={13} style={{ color: readableAccent(theme) }} />
                                                            <span className="text-xs font-bold" style={{ color: theme.text }}>Guardar en banco</span>
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                            <label htmlFor="player-name-input-tabbed" className="sr-only md-name-label">Nombre del jugador</label>
                                            <input id="player-name-input-tabbed" role="combobox" aria-expanded={showAutocomplete && autocompleteResults.length > 0} aria-controls="player-name-listbox-tabbed" aria-activedescendant={autocompleteIndex >= 0 ? `player-name-option-tabbed-${autocompleteIndex}` : undefined} aria-autocomplete="list" aria-invalid={!!validationError} aria-describedby={validationError ? 'player-name-error-tabbed' : undefined} value={newPlayerName} onChange={(e) => setNewPlayerName(e.target.value)} onKeyDown={handlePlayerNameKeyDown} onFocus={() => { if (autocompleteTimeoutRef.current) clearTimeout(autocompleteTimeoutRef.current); if (newPlayerName.length >= 1) setShowAutocomplete(true); setShowSaveInBank(false); }} onBlur={() => { autocompleteTimeoutRef.current = window.setTimeout(() => setShowAutocomplete(false), 200); }} placeholder="Nombre del jugador…" disabled={playerCount >= MAX_PLAYERS} maxLength={20} enterKeyHint="done" autoCapitalize="words" className="flex-1 min-w-0 bg-transparent px-1.5 py-3 outline-none text-sm font-bold placeholder:opacity-80 placeholder:text-[13px] disabled:opacity-50" style={{ color: theme.text }} autoComplete="off" />
                                            {newPlayerName.length > 0 && ( <span className="self-center text-[11px] font-mono shrink-0" style={{ color: theme.sub }}>{newPlayerName.length}/20</span> )}
                                            <button onClick={e => handleAddPlayer(e.detail === 0)} aria-label="Añadir jugador" disabled={playerCount >= MAX_PLAYERS || !!validationError || newPlayerName.trim().length < 2} className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-all duration-200 hover:scale-105 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed shadow-lg active:scale-105" style={{ backgroundColor: playerCount >= MAX_PLAYERS || validationError || newPlayerName.trim().length < 2 ? theme.border : theme.accent, color: playerCount >= MAX_PLAYERS || validationError || newPlayerName.trim().length < 2 ? theme.sub : readableOn(theme.accent) }} >
                                                <Check size={20} strokeWidth={3} />
                                            </button>
                                        </div>
                                    </div>
                                    {validationError && (
                                        <div className="flex items-center gap-2 px-3 py-2 rounded-xl mb-3 animate-in slide-in-from-top-2 fade-in duration-200" style={{ backgroundColor: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)' }}>
                                            <AlertTriangle size={12} className="shrink-0" style={{ color: alertTextColor(theme.text, 'error') }} />
                                            <p id="player-name-error-tabbed" className="text-[10px] font-bold flex-1" style={{ color: alertTextColor(theme.text, 'error') }}>{validationError}</p>
                                        </div>
                                    )}
                                    {playerCount >= MAX_PLAYERS && !validationError && (
                                        <div className="flex items-center gap-2 px-3 py-2 rounded-xl mb-3 animate-in slide-in-from-top-2 fade-in duration-200" style={{ backgroundColor: `${theme.accent}15`, border: `1px solid ${theme.accent}30` }}>
                                            <Check size={12} style={{ color: readableAccent(theme) }} className="shrink-0" />
                                            <p className="text-[10px] font-bold flex-1" style={{ color: readableAccent(theme) }}>
                                                Sala completa ({playerCount}/{MAX_PLAYERS})
                                            </p>
                                        </div>
                                    )}
                                    {showAutocomplete && autocompleteResults.length > 0 && (
                                        <div id="player-name-listbox-tabbed" role="listbox" aria-label="Jugadores de tu banco" className="md-menu absolute top-full left-0 right-0 mt-2 rounded-2xl border overflow-hidden z-50 animate-in slide-in-from-top-4 fade-in duration-300" style={{ backgroundColor: cardSurface(theme, 1), borderColor: theme.accent, boxShadow: `0 20px 60px -15px ${theme.accent}30, 0 0 0 1px ${theme.accent}10 inset` }}>
                                            <div className="px-4 py-2 border-b flex items-center gap-2" style={{ backgroundColor: `${theme.accent}10`, borderColor: withAlpha(theme.border, '50') }}>
                                                <Database size={10} style={{ color: readableAccent(theme) }} />
                                                <span className="text-[11px] font-black uppercase tracking-wider" style={{ color: readableAccent(theme) }}>Desde tu banco</span>
                                            </div>
                                            {autocompleteResults.map((name, idx) => {
                                                const key = statsKeyForName(name);
                                                const vault = getVault(key, gameState.history.playerStats);
                                                return (
                                                    <button key={idx} id={`player-name-option-tabbed-${idx}`} role="option" aria-selected={autocompleteIndex === idx} tabIndex={-1} onMouseEnter={() => setAutocompleteIndex(idx)} onClick={e => handleAddFromAutocomplete(name, e.detail === 0)} className="w-full px-4 py-3 text-left hover:bg-white/10 transition-colors flex items-center justify-between border-b last:border-b-0 active:bg-white/10" style={{ borderColor: withAlpha(theme.border, '30'), backgroundColor: autocompleteIndex === idx ? `${theme.accent}20` : undefined }}>
                                                        <span className="text-xs font-bold truncate min-w-0" style={{ color: theme.text }}>{name}</span>
                                                        {vault.metrics.totalSessions > 0 && (
                                                            <span className="text-[11px] font-mono shrink-0 ml-2" style={{ color: theme.sub }}>{vault.metrics.totalSessions} part.</span>
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>

                                <div className="mb-2 relative z-10">
                                    <div className="relative h-2 rounded-full overflow-hidden bg-black/20">
                                        <div className="absolute inset-0 origin-left transition-transform duration-500 ease-out" style={{ transform: `scaleX(${Math.min(playerCount / MAX_PLAYERS, 1)})`, background: isUnderMin ? 'linear-gradient(90deg, #ef4444, #dc2626)' : isRecommended ? `linear-gradient(90deg, ${theme.accent}, ${theme.accent}CC)` : 'linear-gradient(90deg, #f59e0b, #d97706)' }} />
                                    </div>
                                    <div className="flex items-center justify-between mt-2">
                                        <p className="text-[10px] font-bold flex items-center gap-1.5" style={{ color: isUnderMin ? alertTextColor(theme.text, 'error') : isRecommended ? readableAccent(theme) : theme.sub }}>
                                            {isUnderMin && <AlertTriangle size={10} />}
                                            {isRecommended && <Check size={10} />}
                                            <span>
                                                {isUnderMin ? (MIN_PLAYERS - playerCount === 1 ? 'Falta 1 jugador' : `Faltan ${MIN_PLAYERS - playerCount} jugadores`) : isRecommended ? 'Listo para repartir' : isOverMax ? 'Sala completa' : 'Puedes añadir más'}
                                            </span>
                                        </p>
                                        <span className="text-xs font-black tabular-nums px-2 py-0.5 rounded-full" style={{ backgroundColor: isRecommended ? `${theme.accent}20` : 'rgba(0,0,0,0.2)', color: isUnderMin ? alertTextColor(theme.text, 'error') : isRecommended ? readableAccent(theme) : theme.text }}>
                                            {playerCount}/{MAX_PLAYERS}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Extended Player Grid: con más de 10 en la
                                mesa, tarjeta compacta a 2 columnas para
                                ver el orden de paso de un vistazo. */}
                            <div className={`grid ${compactTabbedRoom ? 'grid-cols-2 gap-2.5' : 'grid-cols-1 sm:grid-cols-2 gap-4'}`}>
                                {gameState.players.map((p, idx) => {
                                    const key = statsKeyForName(p.name);
                                    const vault = getVault(key, gameState.history.playerStats);
                                    const colorIndex = p.avatarIdx !== undefined ? p.avatarIdx : idx;
                                    const avatarColor = getPlayerColor(colorIndex, theme);
                                    const initials = getPlayerInitials(p.name);
                                    
                                    return (
                                        <div
                                            key={p.id}
                                            className={`ev-card border relative overflow-hidden transition-all duration-300 animate-in slide-in-from-bottom-3 duration-300 ${compactTabbedRoom ? 'p-3 flex flex-col' : 'p-5 hover:scale-[1.01]'} active:scale-[1.01]`}
                                            style={{
                                                backgroundColor: cardSurface(theme, 'F5'),
                                                borderColor: `${avatarColor.bg}40`,
                                                boxShadow: `0 10px 30px -10px ${avatarColor.bg}15`
                                            }}
                                        >
                                            <div className={`flex items-center ${compactTabbedRoom ? 'order-1 gap-2.5 mb-2' : 'gap-4 mb-4'}`}>
                                                <div
                                                    className={`${compactTabbedRoom ? 'w-11 h-11 rounded-xl text-sm shrink-0' : 'w-14 h-14 rounded-2xl text-lg'} flex items-center justify-center font-black shadow-inner transition-colors duration-200`}
                                                    style={{
                                                        color: avatarColor.text,
                                                        backgroundColor: avatarColor.bg,
                                                        boxShadow: `0 8px 20px -6px ${avatarColor.bg}`
                                                    }}
                                                >
                                                    {initials}
                                                </div>
                                                <div className={`min-w-0 ${compactTabbedRoom ? 'flex-1' : 'pr-28'}`}>
                                                    <h4 className="text-base font-black tracking-wide truncate" title={p.name} style={{ color: theme.text }}>
                                                        {p.name}
                                                    </h4>
                                                    <div className="flex items-center gap-2 mt-0.5">
                                                        <p className="text-[10px] font-mono" style={{ color: theme.sub }}>
                                                            Orden: {idx + 1}º
                                                        </p>
                                                        {getPlayerProgression && (
                                                            <ProgressionBadge
                                                                progression={getPlayerProgression(p.name)}
                                                                theme={theme}
                                                                compact
                                                            />
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                            
                                            <div className={`grid grid-cols-3 border-t border-white/5 text-center ${compactTabbedRoom ? 'order-2 gap-1.5 pt-2' : 'gap-2.5 pt-3'}`}>
                                                <div className={`rounded-xl px-1 ${compactTabbedRoom ? 'py-1' : 'py-2'}`} style={{ backgroundColor: cardSurface(theme, 'E6') }}>
                                                    <p className="text-xs font-black" style={{ color: theme.text }}>
                                                        {vault.metrics.totalSessions}
                                                    </p>
                                                    <p className="text-[11px] font-mono uppercase" style={{ color: theme.sub }}>
                                                        Rondas
                                                    </p>
                                                </div>
                                                <div className={`rounded-xl px-1 ${compactTabbedRoom ? 'py-1' : 'py-2'}`} style={{ backgroundColor: cardSurface(theme, 'E6') }}>
                                                    <p className="text-xs font-black" style={{ color: theme.text }}>
                                                        {vault.metrics.totalSessions - Math.round(vault.metrics.impostorRatio * vault.metrics.totalSessions)}
                                                    </p>
                                                    <p className="text-[11px] font-mono uppercase" style={{ color: theme.sub }}>
                                                        Civil
                                                    </p>
                                                </div>
                                                <div className={`rounded-xl px-1 ${compactTabbedRoom ? 'py-1' : 'py-2'}`} style={{ backgroundColor: cardSurface(theme, 'E6') }}>
                                                    <p className="text-xs font-black" style={{ color: theme.text }}>
                                                        {Math.round(vault.metrics.impostorRatio * vault.metrics.totalSessions)}
                                                    </p>
                                                    <p className="text-[11px] font-mono uppercase" style={{ color: theme.sub }}>
                                                        Impostor
                                                    </p>
                                                </div>
                                            </div>
                                            
                                            {vault.metrics.civilStreak > 0 && (
                                                <div 
                                                    className={`${compactTabbedRoom ? 'order-3 mt-2' : 'mt-3'} flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl text-[11px] font-bold uppercase tracking-wider bg-green-500/10 border border-green-500/20`}
                                                    style={{ color: alertTextColor(theme.text, 'success') }}
                                                >
                                                    <Shield size={10} />
                                                    Racha Civil: {vault.metrics.civilStreak}
                                                </div>
                                            )}
                                            {/* Acciones al final del DOM: visualmente van
                                                arriba a la derecha (absolute) o en su fila
                                                (order-4 en compacto), pero TalkBack debe
                                                leer nombre/orden/estadísticas antes que
                                                los botones de cada tarjeta. */}
                                            <div className={compactTabbedRoom ? 'order-4 mt-2 flex justify-end gap-1.5' : 'absolute top-4 right-4 flex gap-1.5 z-10'}>
                                                {isEditingPlayers ? (
                                                    <>
                                                        <button
                                                            data-player-action="move-up" data-player-id={p.id} onClick={() => handleMovePlayerWithFocus(idx, -1)}
                                                            disabled={idx === 0}
                                                            className="w-11 h-11 rounded-xl flex items-center justify-center bg-white/5 hover:bg-white/10 transition-colors disabled:opacity-30 disabled:cursor-not-allowed active:bg-white/10"
                                                            style={{ color: theme.text }}
                                                            title="Mover arriba" aria-label={`Mover a ${p.name} arriba en el orden de paso`}
                                                        >
                                                            <ArrowUp size={14} />
                                                        </button>
                                                        <button
                                                            data-player-action="move-down" data-player-id={p.id} onClick={() => handleMovePlayerWithFocus(idx, 1)}
                                                            disabled={idx === gameState.players.length - 1}
                                                            className="w-11 h-11 rounded-xl flex items-center justify-center bg-white/5 hover:bg-white/10 transition-colors disabled:opacity-30 disabled:cursor-not-allowed active:bg-white/10"
                                                            style={{ color: theme.text }}
                                                            title="Mover abajo" aria-label={`Mover a ${p.name} abajo en el orden de paso`}
                                                        >
                                                            <ArrowDown size={14} />
                                                        </button>
                                                    </>
                                                ) : (
                                                    <>
                                                        <button
                                                            onClick={() => onCyclePlayerColor(p.id)}
                                                            className="w-11 h-11 rounded-xl flex items-center justify-center bg-white/5 hover:bg-white/10 transition-colors active:bg-white/10"
                                                            style={{ color: theme.text }}
                                                            title="Cambiar color" aria-label={`Cambiar color de ${p.name}`}
                                                        >
                                                            <Palette size={14} />
                                                        </button>
                                                        <button
                                                            data-player-action="remove" data-player-id={p.id} onClick={() => handleRemovePlayerWithFocus(p.id)}
                                                            className="w-11 h-11 rounded-xl flex items-center justify-center bg-red-500/10 hover:bg-red-500/20 transition-colors active:bg-red-500/20"
                                                            style={{ color: alertTextColor(theme.text, 'error') }}
                                                            title="Eliminar" aria-label={`Eliminar a ${p.name}`}
                                                        >
                                                            <X size={14} />
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                            
                                        </div>
                                    );
                                })}
                                
                                {gameState.players.length === 0 && (
                                    <div
                                        className={`${compactTabbedRoom ? 'col-span-2' : 'col-span-1 sm:col-span-2'} py-12 text-center space-y-3 rounded-3xl border-2 border-dashed animate-in fade-in duration-300`}
                                        style={{ borderColor: withAlpha(theme.border, '40') }}
                                    >
                                        <Users size={48} style={{ color: readableAccent(theme) }} className="opacity-20 mx-auto" />
                                        <p className="text-base font-black" style={{ color: theme.text }}>¿Quién juega hoy?</p>
                                        <p className="text-xs max-w-xs mx-auto" style={{ color: theme.sub }}>
                                            Añade nombres arriba para montar la mesa.
                                        </p>
                                    </div>
                                )}
                            </div>

                            {experiencePresetsBlock}
                            {nightSummaryButton}
                            {onOpenHowToPlay && (
                                <div className="grid grid-cols-2 gap-3">
                                    <button
                                        type="button"
                                        onClick={onOpenHowToPlay}
                                        className="ev-card ev-pressable p-4 border text-left min-h-[72px]"
                                        style={{ backgroundColor: cardSurface(theme, 'F5'), borderColor: theme.border }}
                                    >
                                        <BookOpen size={18} style={{ color: readableAccent(theme) }} />
                                        <span className="text-sm font-extrabold block mt-2" style={{ color: theme.text }}>Cómo se juega</span>
                                        <span className="text-xs font-medium" style={{ color: theme.sub }}>Reglas y protocolos</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => { setActiveTab('progression'); vibrate(10); }}
                                        className="ev-card ev-pressable p-4 border text-left min-h-[72px]"
                                        style={{ backgroundColor: cardSurface(theme, 'F5'), borderColor: theme.border }}
                                    >
                                        <Trophy size={18} style={{ color: readableAccent(theme) }} />
                                        <span className="text-sm font-extrabold block mt-2" style={{ color: theme.text }}>Progresión</span>
                                        <span className="text-xs font-medium" style={{ color: theme.sub }}>XP por jugar, sin ganadores</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {activeTab === 'protocols' && (
                        <div {...setupTabs.panelProps('protocols')} className="space-y-6 pt-4 px-1 animate-in fade-in duration-300">
                            <div>
                                <h3 className="ev-section-title" style={{ color: inkOnBackground(theme, theme.text) }}>
                                    Protocolos y modos
                                </h3>
                                <p className="text-xs mt-0.5" style={{ color: inkOnBackground(theme, theme.sub) }}>
                                    Activa solo lo que la mesa quiera
                                </p>
                            </div>

                            {protocolNoticesBlock}
                            {partySummaryBlock}
                            {modeWarningsBlock}
                            <div className="space-y-4">
                                {modes.map(mode => {
                                    const isMemory = mode.id === 'memory';
                                    const isMagistrado = mode.id === 'magistrado';
                                    const isRenuncia = mode.id === 'renuncia';
                                    const isSifon = mode.id === 'sifon';
                                    const isPrisma = mode.id === 'prisma' || mode.id === 'prismaLite';
                                    
                                    return (
                                        <div 
                                            key={mode.id}
                                            className={`ev-card p-5 border relative overflow-hidden transition-all duration-300 ${
                                                mode.isDisabled && !mode.isActive ? '' : 'hover:scale-[1.01]'}
                                             active:scale-[1.01]`}
                                            style={{ 
                                                backgroundColor: mode.isActive ? `${theme.accent}08` : cardSurface(theme, 'F5'), 
                                                borderColor: mode.isActive ? theme.accent : theme.border,
                                                boxShadow: mode.isActive ? `0 10px 30px -10px ${theme.accent}20` : 'none'
                                            }}
                                        >
                                            <div className="flex items-start justify-between gap-4">
                                                <div className="flex gap-3 min-w-0">
                                                    <div 
                                                        className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
                                                        style={{ 
                                                            backgroundColor: mode.isActive ? `${theme.accent}20` : withAlpha(theme.border, '40'),
                                                            color: mode.isActive ? readableAccent(theme) : theme.sub
                                                        }}
                                                    >
                                                        {mode.icon}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <div className="flex items-center gap-2">
                                                            <h4 className="text-base font-black tracking-wide" style={{ color: theme.text }}>
                                                                {mode.name}
                                                            </h4>
                                                            {mode.isNew && (
                                                                <span className="text-[11px] font-black uppercase bg-emerald-700 text-white px-1.5 py-0.5 rounded-md">
                                                                    NUEVO
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="text-xs font-semibold leading-relaxed mt-1" style={{ color: theme.sub }}>
                                                            {mode.description}
                                                        </p>
                                                    </div>
                                                </div>
                                                
                                                <button
                                                    // Activo siempre apagable, aunque sea inelegible ahora.
                                                    disabled={mode.isDisabled && !mode.isActive}
                                                    aria-pressed={mode.isActive}
                                                    aria-label={`${mode.name}: ${mode.disabledReason ?? mode.description}`}
                                                    onClick={() => handleModeToggle(mode.id)}
                                                    className="md-no-fill md-protocol-switch relative w-[52px] h-11 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                                                >
                                                    {/* Objetivo 52×44 con pista visual 48×28
                                                        centrada: la regla global de 44px
                                                        deformaba el interruptor de 28px. */}
                                                    <span
                                                        aria-hidden="true"
                                                        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-12 h-7 rounded-full transition-colors duration-200 shadow-inner"
                                                        style={{
                                                            backgroundColor: mode.isActive ? theme.accent : withAlpha(theme.sub, '59'),
                                                            border: `1px solid ${mode.isActive ? theme.accent : theme.sub}`,
                                                        }}
                                                    />
                                                    <div
                                                        className={`absolute top-1/2 -translate-y-1/2 w-5 h-5 bg-white rounded-full transition-all duration-200 shadow-[0_2px_4px_rgba(0,0,0,0.2)] flex items-center justify-center ${
                                                            mode.isActive ? 'left-[26px]' : 'left-[6px]'
                                                        }`}
                                                    >
                                                        {mode.isActive && (
                                                            <div className="w-1.5 h-1.5 rounded-full bg-current opacity-20" style={{ color: readableAccent(theme) }} />
                                                        )}
                                                    </div>
                                                </button>
                                            </div>

                                            {/* Memory Mode inline controls */}
                                            {isMemory && mode.isActive && (
                                                <div className="mt-4 pt-4 border-t border-white/5 space-y-3 animate-in slide-in-from-top-2 duration-300">
                                                    <p className="text-[11px] font-black uppercase tracking-widest" style={{ color: theme.sub }}>
                                                        Dificultad de memoria
                                                    </p>
                                                    <div className="md-segmented flex gap-1.5 p-1 rounded-xl bg-black/20 border border-white/5">
                                                        {(['easy', 'normal', 'hard', 'extreme'] as const).map(diff => {
                                                            const active = gameState.settings.memoryModeConfig.difficulty === diff;
                                                            const labelMap = { easy: 'Fácil', normal: 'Normal', hard: 'Difícil', extreme: 'Extremo' };
                                                            return (
                                                                <button
                                                                    key={diff}
                                                                    type="button"
                                                                    aria-pressed={active}
                                                                    aria-label={`Dificultad de memoria: ${labelMap[diff]}${active ? ' (activa)' : ''}`}
                                                                    onClick={() => {
                                                                        const defaults = getMemoryConfigForDifficulty(diff);
                                                                        onUpdateSettings({
                                                                            memoryModeConfig: {
                                                                                ...gameState.settings.memoryModeConfig,
                                                                                difficulty: diff,
                                                                                ...defaults
                                                                            }
                                                                        });
                                                                    }}
                                                                    className="flex-grow py-2 rounded-lg text-[11px] font-black uppercase transition-all"
                                                                    style={{
                                                                        backgroundColor: active ? `${theme.accent}25` : 'transparent',
                                                                        color: active ? readableAccent(theme) : theme.sub,
                                                                    }}
                                                                >
                                                                    {labelMap[diff]}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                    <p className="text-[11px] font-mono" style={{ color: theme.sub }}>
                                                        {gameState.settings.memoryModeConfig.wordCount} palabras visibles durante {effectiveMemorySeconds(gameState.settings.memoryModeConfig)}s
                                                    </p>
                                                </div>
                                            )}

                                            {/* Magistrado: mínimo de jugadores configurable (3–20) */}
                                            {isMagistrado && (
                                                <div className="mt-4 pt-4 border-t border-white/5 space-y-2 animate-in slide-in-from-top-2 duration-300">
                                                    <div className="flex items-center justify-between gap-3">
                                                        <p className="text-[11px] font-black uppercase tracking-widest" style={{ color: theme.sub }}>
                                                            Jugadores mínimos
                                                        </p>
                                                        <div className="flex items-center gap-2">
                                                            <button
                                                                type="button"
                                                                aria-label="Reducir jugadores mínimos del Magistrado"
                                                                disabled={(gameState.settings.magistradoMinPlayers ?? 6) <= 3}
                                                                onClick={() => onUpdateSettings({ magistradoMinPlayers: Math.max(3, (gameState.settings.magistradoMinPlayers ?? 6) - 1) })}
                                                                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center font-black transition-all active:scale-95 disabled:opacity-40"
                                                                style={{ borderColor: withAlpha(theme.border, '60'), color: theme.text }}
                                                            >
                                                                −
                                                            </button>
                                                            <span
                                                                aria-live="polite"
                                                                aria-label={`Mínimo actual: ${gameState.settings.magistradoMinPlayers ?? 6} jugadores`}
                                                                className="w-10 text-center text-xl font-black"
                                                                style={{ color: readableAccent(theme) }}
                                                            >
                                                                {gameState.settings.magistradoMinPlayers ?? 6}
                                                            </span>
                                                            <button
                                                                type="button"
                                                                aria-label="Aumentar jugadores mínimos del Magistrado"
                                                                disabled={(gameState.settings.magistradoMinPlayers ?? 6) >= 20}
                                                                onClick={() => onUpdateSettings({ magistradoMinPlayers: Math.min(20, (gameState.settings.magistradoMinPlayers ?? 6) + 1) })}
                                                                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center font-black transition-all active:scale-95 disabled:opacity-40"
                                                                style={{ borderColor: withAlpha(theme.border, '60'), color: theme.text }}
                                                            >
                                                                +
                                                            </button>
                                                        </div>
                                                    </div>
                                                    <p className="text-[11px] font-mono" style={{ color: theme.sub }}>
                                                        Se puede activar con {gameState.settings.magistradoMinPlayers ?? 6} o más jugadores
                                                        (ahora hay {gameState.players.length} en la mesa).
                                                    </p>
                                                </div>
                                            )}

                                            {/* Additional guidelines based on restrictions */}
                                            {mode.isDisabled && (
                                                <div className="mt-3 flex items-center gap-1.5 py-1.5 px-3 rounded-xl text-[11px] font-bold uppercase tracking-wider bg-amber-500/10 border border-amber-500/20" style={{ color: alertTextColor(theme.text, 'warning') }}>
                                                    <AlertTriangle size={10} />
                                                    {mode.disabledReason ?? (isMagistrado ? 'Requiere más jugadores' : isRenuncia || isSifon ? 'No elegible con esta configuración' : isPrisma ? 'Solo con exactamente 1 impostor' : 'Requiere el modo Pistas')}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {activeTab === 'categories' && (
                        <div {...setupTabs.panelProps('categories')} className="animate-in fade-in duration-300">
                          <OptionalBoundary label="categorías (pestaña)" fallback={<InlineChunkFallback label="las categorías" theme={theme} />}>
                          <Suspense fallback={<LoadingSpinner theme={theme} inline />}>
                            <CategorySelector
                                isOpen={true}
                                onClose={() => {}}
                                selectedCategories={gameState.settings.selectedCategories}
                                onToggleCategory={onToggleCategory}
                                onToggleCollection={onToggleCollection}
                                onToggleAll={onToggleAllCategories}
                                theme={theme}
                                favoriteCategories={gameState.settings.favoriteCategories}
                                onToggleFavoriteCategory={onToggleFavoriteCategory}
                                onBlockCategory={onBlockCategory}
                                temporaryBlacklist={gameState.history.temporaryBlacklist}
                                onSetCategories={onSetCategories}
                                isInline={true}
                                userCategories={userCategories}
                                onUpsertUserCategory={onUpsertUserCategory}
                                onDeleteUserCategory={onDeleteUserCategory}
                                onImportUserCategories={onImportUserCategories}
                                onExportUserCategoriesText={onExportUserCategoriesText}
                                categoryPresets={categoryPresets}
                                onCategoryPresetsChange={onCategoryPresetsChange}
                            />
                          </Suspense>
                          </OptionalBoundary>
                        </div>
                    )}

                    {activeTab === 'progression' && (
                        <div {...setupTabs.panelProps('progression')} className="animate-in fade-in duration-300">
                            <OptionalBoundary label="estadísticas" fallback={<InlineChunkFallback label="las estadísticas" theme={theme} />}><Suspense fallback={null}><StatsSection gameState={gameState} theme={theme} visibleProgressions={visibleProgressions} /></Suspense></OptionalBoundary>
                        </div>
                    )}

                    {activeTab === 'settings' && (
                        <div {...setupTabs.panelProps('settings')} className="animate-in fade-in duration-300">
                          <OptionalBoundary label="ajustes (pestaña)" fallback={<InlineChunkFallback label="los ajustes" theme={theme} />}>
                          <Suspense fallback={<LoadingSpinner theme={theme} inline />}>
                            <SettingsDrawer
                                isOpen={true}
                                onClose={() => {}}
                                theme={theme}
                                themeName={themeName}
                                setThemeName={setThemeName}
                                gameState={gameState}
                                visibleProgressions={visibleProgressions}
                                onUpdateSettings={onUpdateSettings}
                                onOpenHowToPlay={onOpenHowToPlay || (() => {})}
                                volume={volume}
                                setVolume={setVolume}
                                isInline={true}
                                settingsPresets={settingsPresets || []}
                                onSaveSettingsPreset={onSaveSettingsPreset || (() => {})}
                                onLoadSettingsPreset={onLoadSettingsPreset || (() => {})}
                                onDeleteSettingsPreset={onDeleteSettingsPreset || (() => {})}
                            />
                          </Suspense>
                          </OptionalBoundary>
                        </div>
                    )}
                </div>

                {/* Floating start button */}
                {(activeTab === 'players' || activeTab === 'protocols') && (
                    <div 
                        className="fixed left-0 w-full px-6 z-30 pointer-events-none transition-transform duration-500 ease-in-out"
                        style={{ 
                            bottom: 'calc(1.5rem + env(safe-area-inset-bottom))', 
                            transform: isCompactUI ? 'translateY(-50px)' : 'translateY(-76px)' 
                        }}
                    >
                        <div className="max-w-md mx-auto relative group">
                            {tableSummaryBlock}
                            {/* Sin resplandor blur: rectángulo en ligero (QA). */}
                            <button
                                onClick={onStartGame}
                                disabled={!isValidToStart}
                                className={`md-start-fab ${fabCompact ? 'md-fab-compact' : ''} relative w-full h-14 pointer-events-auto rounded-full overflow-hidden transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 group shadow-lg`}
                                style={{
                                    backgroundColor: !isValidToStart ? '#334155' : theme.accent,
                                    borderColor: theme.border,
                                    borderWidth: 1
                                }}
                            >
                                {isValidToStart && (
                                    <div
                                        className="md-shine absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-1000 active:translate-x-full"
                                        style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent)', pointerEvents: 'none' }}
                                    />
                                )}
                                <div className="relative z-10 h-full flex items-center justify-center px-6">
                                    <span className="font-extrabold text-base flex items-center gap-1.5" style={{ color: isValidToStart ? readableOn(theme.accent) : '#e2e8f0' }}>
                                        <span className="md-fab-label">{isParty ? (gameState.settings.partyAlcoholFree ? 'Empezar la fiesta' : 'El botellón') : 'Empezar'}</span>
                                        <ChevronRight strokeWidth={4} size={16} />
                                    </span>
                                </div>
                            </button>
                            {!isValidToStart && (
                                <p className="pointer-events-none mt-2 text-center text-xs font-bold" style={{ color: theme.text }}>
                                    Añade {MIN_PLAYERS - playerCount === 1 ? '1 jugador más' : `${MIN_PLAYERS - playerCount} jugadores más`} para empezar
                                </p>
                            )}
                        </div>
                    </div>
                )}

                {/* iPhone style glassmorphic bottom Tab Bar (Adaptive Apple Music style) */}
                <div 
                    className={`fixed bottom-0 left-0 w-full px-6 pb-[calc(1rem+env(safe-area-inset-bottom))] z-40 transition-all duration-500 ease-in-out`}
                    style={{ transform: isCompactUI ? 'translateY(10px)' : 'translateY(0)' }}
                >
                    <div
                        {...setupTabs.tabListProps}
                        aria-label="Secciones de la pantalla principal"
                        className="md-nav-bar max-w-md mx-auto rounded-full border flex items-center justify-around px-4 shadow-lg relative overflow-hidden transition-all duration-500"
                        style={{
                            // Índice para el indicador deslizante M3 (material.css).
                            ['--md-nav-index' as string]: ['players', 'protocols', 'progression', 'categories', 'settings'].indexOf(activeTab),
                            height: isCompactUI ? '48px' : '64px',
                            backgroundColor: cardSurface(theme, 'F2'),
                            borderColor: theme.border,
                            boxShadow: '0 20px 40px -10px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.05)'
                        }}
                    >
                        {([
                            { id: 'players', label: 'Jugadores', shortLabel: 'Jugadores', icon: <Users size={18} /> },
                            { id: 'protocols', label: 'Protocolos', shortLabel: 'Modos', icon: <Gamepad2 size={18} /> },
                            { id: 'progression', label: 'Progreso', shortLabel: 'Progreso', icon: <Trophy size={18} /> },
                            { id: 'categories', label: 'Categorías', shortLabel: 'Temas', icon: <LayoutGrid size={18} /> },
                            { id: 'settings', label: 'Ajustes', shortLabel: 'Ajustes', icon: <Settings size={18} /> }
                        ] as const).map(tab => {
                            const active = activeTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    {...setupTabs.tabProps(tab.id)}
                                    aria-label={tab.label}
                                    onClick={() => {
                                        setActiveTab(tab.id);
                                        vibrate(10);
                                        document.getElementById('main-scroll-container')?.scrollTo({ top: 0 });
                                    }}
                                    className="flex flex-col items-center justify-center flex-1 min-w-0 h-full rounded-xl transition-all relative"
                                    style={{
                                        color: active ? readableAccent(theme) : theme.sub
                                    }}
                                >
                                    <div className={`transition-transform duration-200 ease-out ${active && !isCompactUI ? 'scale-110 -translate-y-0.5' : ''}`}>
                                        {tab.icon}
                                    </div>
                                    <span 
                                        className="text-[11px] font-black uppercase mt-1 tracking-normal break-words w-full text-center px-0.5 transition-[opacity,transform] duration-200 ease-out"
                                        style={{ 
                                            opacity: isCompactUI ? 0 : 1, 
                                            maxHeight: isCompactUI ? 0 : '32px',
                                            transform: isCompactUI ? 'translateY(10px)' : 'translateY(0)'
                                        }}
                                    >
                                        {tab.shortLabel}
                                    </span>
                                    {active && (
                                        <div 
                                            className="md-nav-dot absolute bottom-1 w-4 h-1 rounded-full animate-in zoom-in duration-300"
                                            style={{ backgroundColor: theme.accent }}
                                        />
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {playerAnnouncementRegion}
                <PlayerBank
                    isOpen={showBank}
                    onClose={() => setShowBank(false)}
                    savedPlayers={savedPlayers}
                    currentPlayers={gameState.players}
                    onAddPlayer={onAddPlayer}
                    onRemoveFromBank={onDeleteFromBank}
                    theme={theme}
                />
                {nightSummaryModal}
            </div>
        );
    }

    return (
        <div className="flex flex-col h-full relative z-10 animate-in fade-in duration-300 overflow-x-hidden">
            {centinelaVisible && (
                <div aria-hidden="true" className="fixed inset-0 pointer-events-none z-[60] border-4 border-amber-500/50" />
            )}

            <div className="absolute bottom-0 left-0 right-0 h-20 bg-gradient-to-t from-black/20 to-transparent z-20 pointer-events-none" />

            <div tabIndex={0} role="region" aria-label="Pantalla principal" data-scroll-region className="flex-1 overflow-y-auto overflow-x-hidden px-2 pb-[calc(15rem+env(safe-area-inset-bottom))] space-y-4 no-scrollbar">

                {/* ─── HEADER ─────────────────────────────────────────── */}
                {/* Mejora 1: sin caja intermedia, glow directo sobre h1 */}
                <header className="pt-[calc(2rem+env(safe-area-inset-top))] pb-6 text-center space-y-3 mb-4 relative">
                    <div className="absolute inset-0 overflow-hidden pointer-events-none">
                        {particles.map(p => (
                            <div
                                key={p.id}
                                className="absolute w-1 h-1 rounded-full opacity-20"
                                style={{
                                    left: p.left,
                                    top: p.top,
                                    backgroundColor: theme.accent,
                                }}
                            />
                        ))}
                    </div>

                    <div className="relative inline-block group">
                        {/* Glow directo bajo el h1, sin caja envolvente */}
                        <div
                            className="md-halo absolute inset-0 blur-3xl opacity-20 group-hover:opacity-35 transition-opacity duration-700 pointer-events-none active:opacity-35"
                            style={{ background: `radial-gradient(ellipse 120% 80%, ${theme.accent}60 0%, transparent 70%)` }}
                        />

                        {/* key por tema + sin transition-all: al cambiar de
                            tema, transicionar el degradado con
                            background-clip:text dejaba el título como
                            bloque sólido sin letras hasta recargar
                            (auditoría en vivo 2026-12-15). Solo se
                            transiciona el transform del hover. */}
                        <h1
                            key={themeName}
                            onClick={handleLogoTap}
                            className="md-wordmark relative text-4xl sm:text-6xl font-black italic tracking-tighter leading-tight select-none cursor-pointer transition-transform duration-300 hover:scale-105 active:scale-95 px-6 py-3 active:scale-105"
                            style={{
                                fontFamily: theme.font,
                                background: `linear-gradient(135deg, ${inkOnBackground(theme, theme.text, 3)} 0%, ${inkOnBackground(theme, theme.accent, 3)} 100%)`,
                                WebkitBackgroundClip: 'text',
                                WebkitTextFillColor: 'transparent',
                                backgroundClip: 'text',
                                filter: `drop-shadow(0 0 18px ${theme.accent}50)`
                            }}
                        >
                            ENTREVELO
                        </h1>
                        <p className="relative text-sm font-semibold text-center leading-snug mt-1" style={{ color: inkOnBackground(theme, theme.sub) }}>
                            Todos saben la palabra. Menos uno.
                        </p>

                        {/* Notas de versión: la versión vive dentro
                            de la hoja, no suelta en la principal
                            (petición de Jose, 2026-12-19). */}
                        <button
                            type="button"
                            onClick={() => setShowReleaseNotes(true)}
                            aria-haspopup="dialog"
                            className="md-version-chip relative mt-2 mx-auto w-fit min-h-[44px] px-4 rounded-full border text-xs font-bold flex items-center gap-1.5 active:scale-95 transition-transform"
                            style={{ backgroundColor: cardSurface(theme, 'E6'), borderColor: theme.border, color: theme.sub }}
                        >
                            <ScrollText size={14} aria-hidden="true" />
                            Notas de versión
                        </button>

                        {/* Konami progress dots */}
                        {showActivationProgress && (
                            <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 flex gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200">
                                {[...Array(5)].map((_, i) => (
                                    <div
                                        key={i}
                                        className="relative overflow-hidden rounded-full"
                                        style={{
                                            width: i < tapCount ? '24px' : '8px',
                                            height: '4px',
                                            backgroundColor: i < tapCount ? theme.accent : `${theme.sub}40`,
                                            transition: 'all 0.3s cubic-bezier(0.4,0,0.2,1)',
                                            boxShadow: i < tapCount ? `0 0 10px ${theme.accent}` : 'none'
                                        }}
                                    >
                                        {i < tapCount && (
                                            <div
                                                className="absolute inset-0"
                                                style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.5), transparent)' }}
                                            />
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* Debug badge */}
                        {centinelaVisible && (
                            <div className="absolute -top-3 -right-3 animate-in zoom-in duration-300">
                                <div
                                    className="relative px-3 py-1.5 rounded-xl border-2"
                                    style={{ backgroundColor: cardSurface(theme, 'F0'), borderColor: theme.accent, boxShadow: `0 0 20px ${theme.accent}60, inset 0 1px 0 rgba(255,255,255,0.2)` }}
                                >
                                    <div
                                        className="absolute inset-0 rounded-xl opacity-50"
                                        style={{ background: `linear-gradient(45deg, ${theme.accent}, transparent, ${theme.accent})`, backgroundSize: '200% 200%' }}
                                    />
                                    <div className="relative z-10 flex items-center gap-1.5">
                                        <span className="text-[11px] font-black uppercase tracking-wider" style={{ color: readableAccent(theme) }}>
                                            CENTINELA{armedForces.length > 0 ? ` · ${armedForces.length} forzado${armedForces.length === 1 ? '' : 's'}` : ''}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Mejora 9: Party badge — glow usa theme.accent en lugar de #ec4899 hardcoded */}
                    {isParty && (
                        <div className="relative inline-block animate-in zoom-in duration-500 delay-200">
                            <div
                                className="absolute inset-0 blur-xl opacity-40"
                                style={{ backgroundColor: theme.accent }}
                            />
                            <div
                                className="relative px-4 py-1.5 rounded-full border"
                                style={{ backgroundColor: 'rgba(236,72,153,0.1)', borderColor: 'rgba(236,72,153,0.3)' }}
                            >
                                <div className="flex items-center gap-2">
                                    <Beer size={12} className="" style={{ color: alertTextColor(theme.text, 'party') }} />
                                    <span className="text-xs font-black uppercase tracking-[0.3em]" style={{ color: alertTextColor(theme.text, 'party') }}>MODO FIESTA</span>
                                    <Beer size={12} className="" style={{ color: alertTextColor(theme.text, 'party'), animationDelay: '0.2s' }} />
                                </div>
                            </div>
                        </div>
                    )}
                </header>

                {/* ─── JUGADORES ───────────────────────────────────────── */}
                <div
                    className="ev-card p-5 border relative overflow-visible"
                    style={{ backgroundColor: cardSurface(theme, 'F5'), borderColor: theme.border, borderRadius: '24px', boxShadow: '0 20px 60px -15px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.05)' }}
                >
                    <div className="absolute inset-0 opacity-[0.02] pointer-events-none" style={{ background: `radial-gradient(circle at 50% 50%, ${theme.accent}, transparent 70%)` }} />

                    {/* Header de sección */}
                    <div className="flex items-center justify-between mb-3 relative z-10">
                        <div className="flex items-center gap-2">
                            <Users size={16} style={{ color: readableAccent(theme) }} />
                            <div>
                                <h3 className="ev-eyebrow" style={{ color: theme.sub }}>Sala de jugadores</h3>
                                <p className="text-xs mt-0.5" style={{ color: theme.sub }}>El móvil pasará en este orden</p>
                            </div>
                        </div>
                        {/* Mejora 8: label texto junto al icono lápiz */}
                        <div className="flex items-center gap-2">
                        {rotateOrderButton}
                        <button
                            aria-pressed={isEditingPlayers} onClick={() => setIsEditingPlayers(!isEditingPlayers)}
                            className={`flex items-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-xl transition-all duration-300 ${
                                isEditingPlayers ? 'shadow-lg scale-105' : 'hover:scale-105'}
                             active:scale-105`}
                            style={{
                                backgroundColor: isEditingPlayers ? theme.accent : `${theme.accent}20`,
                                color: isEditingPlayers ? readableOn(readableAccent(theme)) : readableAccent(theme),
                                border: `1px solid ${isEditingPlayers ? theme.accent : `${theme.accent}40`}`
                            }}
                        >
                            {isEditingPlayers
                                ? <><Check size={13} strokeWidth={3} /><span className="text-[10px] font-black uppercase tracking-wider">Listo</span></>
                                : <><Pencil size={13} /><span className="text-[10px] font-black uppercase tracking-wider">Editar</span></>
                            }
                        </button>
                        </div>
                    </div>

                    {/* Progress bar — Mejora 10: milestones más visibles + labels */}
                    <div className="mb-4 relative z-10">
                        <div className="relative h-2 rounded-full overflow-hidden bg-black/20">
                            <div
                                className="absolute inset-y-0 left-0 transition-all duration-500 ease-out"
                                style={{
                                    width: `${Math.min((playerCount / MAX_PLAYERS) * 100, 100)}%`,
                                    background: isUnderMin
                                        ? 'linear-gradient(90deg, #ef4444, #dc2626)'
                                        : isRecommended
                                            ? `linear-gradient(90deg, ${theme.accent}, ${theme.accent}CC)`
                                            : 'linear-gradient(90deg, #f59e0b, #d97706)',
                                    boxShadow: isRecommended ? `0 0 10px ${theme.accent}40` : 'none'
                                }}
                            />
                            {[MIN_PLAYERS, RECOMMENDED_PLAYERS.min, RECOMMENDED_PLAYERS.max, MAX_PLAYERS].map((milestone, i) => (
                                <div
                                    key={i}
                                    className="absolute top-0 bottom-0 w-px bg-white/40"
                                    style={{ left: `${(milestone / MAX_PLAYERS) * 100}%` }}
                                />
                            ))}
                        </div>
                        {/* Labels de milestones: 3 y 4 van pegados
                            (15 % y 20 % de la barra) y se separan hacia
                            fuera; el 20 se alinea a la derecha para no
                            salirse de la tarjeta. */}
                        <div className="relative h-4 mt-0.5" aria-hidden="true">
                            {[MIN_PLAYERS, RECOMMENDED_PLAYERS.min, RECOMMENDED_PLAYERS.max, MAX_PLAYERS].map((milestone, i) => (
                                <span
                                    key={i}
                                    className="absolute text-[11px] font-mono"
                                    style={{
                                        left: `${(milestone / MAX_PLAYERS) * 100}%`,
                                        color: theme.sub,
                                        transform: milestone === MAX_PLAYERS
                                            ? 'translateX(-100%)'
                                            : milestone === MIN_PLAYERS
                                                ? 'translateX(-100%)'
                                                : milestone === RECOMMENDED_PLAYERS.min
                                                    ? 'translateX(2px)'
                                                    : 'translateX(-50%)',
                                    }}
                                >
                                    {milestone}
                                </span>
                            ))}
                        </div>
                        <div className="flex items-center justify-between">
                            <p className="text-[10px] font-bold flex items-center gap-1.5" style={{ color: isUnderMin ? alertTextColor(theme.text, 'error') : isRecommended ? readableAccent(theme) : theme.sub }}>
                                {isUnderMin && <AlertTriangle size={10} />}
                                {isRecommended && <Check size={10} />}
                                <span>
                                    {isUnderMin
                                        ? (MIN_PLAYERS - playerCount === 1 ? 'Falta 1 jugador' : `Faltan ${MIN_PLAYERS - playerCount} jugadores`)
                                        : isRecommended
                                            ? 'Listo para repartir'
                                            : isOverMax
                                                ? 'Sala completa'
                                                : 'Puedes añadir más'}
                                </span>
                            </p>
                            <span
                                className="text-xs font-black tabular-nums px-2 py-0.5 rounded-full"
                                style={{
                                    backgroundColor: isRecommended ? `${theme.accent}20` : 'rgba(0,0,0,0.2)',
                                    color: isUnderMin ? alertTextColor(theme.text, 'error') : isRecommended ? readableAccent(theme) : theme.text
                                }}
                            >
                                {playerCount}/{MAX_PLAYERS}
                            </span>
                        </div>
                    </div>

                    {/* Añadir sobre la rejilla, como en pestañas. z-20: el
                        autocompletado se despliega sobre las tarjetas. */}
                    <div className="relative z-20 mb-4">
                        <div
                            className="md-name-field relative rounded-2xl overflow-visible mb-3"
                            style={{
                                backgroundColor: theme.cardBg,
                                border: `2px solid ${validationError ? '#ef4444' : theme.border}`,
                                boxShadow: validationError ? '0 0 0 4px rgba(239,68,68,0.1)' : 'inset 0 2px 4px rgba(0,0,0,0.1)'
                            }}
                        >
                            <div className="flex gap-2 p-2">
                                {/* Botón Database — al pulsar muestra inline el Save */}
                                <div data-bank-menu className="relative shrink-0" onKeyDown={e => { if (e.key === 'Escape' && showSaveInBank) { e.stopPropagation(); setShowSaveInBank(false); } }}>
                                    <button
                                        onClick={() => setShowSaveInBank(s => !s)}
                                        className="h-11 px-3 rounded-xl flex items-center gap-1.5 transition-all duration-200 hover:scale-105 active:scale-95 border border-white/5 active:scale-105"
                                        style={{
                                            backgroundColor: showSaveInBank ? theme.accent : `${theme.accent}15`,
                                            color: showSaveInBank ? readableOn(theme.accent) : readableAccent(theme)
                                        }}
                                        title="Banco de jugadores" aria-label="Banco de jugadores" aria-expanded={showSaveInBank}
                                    >
                                        <Database size={18} />
                                        <span className="text-xs font-extrabold">Banco</span>
                                    </button>
                                    {/* Panel expandido */}
                                    {showSaveInBank && (
                                        <div
                                            className="absolute top-full left-0 mt-2 rounded-xl border shadow-xl z-50 overflow-hidden animate-in slide-in-from-top-2 fade-in duration-200"
                                            style={{ backgroundColor: cardSurface(theme, 'F8'), borderColor: theme.accent, minWidth: '160px' }}
                                        >
                                            <button
                                                onClick={() => { setShowBank(true); setShowSaveInBank(false); }}
                                                className="w-full px-4 py-2.5 text-left flex items-center gap-2 hover:bg-white/10 transition-colors active:bg-white/10"
                                            >
                                                <Database size={13} style={{ color: readableAccent(theme) }} />
                                                <span className="text-xs font-bold" style={{ color: theme.text }}>Ver banco</span>
                                            </button>
                                            <div className="h-px" style={{ backgroundColor: withAlpha(theme.border, '50') }} />
                                            <button
                                                onClick={() => {
                                                    if (newPlayerName.trim()) {
                                                        onSaveToBank(newPlayerName);
                                                        setNewPlayerName('');
                                                    }
                                                    setShowSaveInBank(false);
                                                }}
                                                disabled={!newPlayerName.trim()}
                                                className="w-full px-4 py-2.5 text-left flex items-center gap-2 hover:bg-white/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed active:bg-white/10"
                                            >
                                                <Save size={13} style={{ color: readableAccent(theme) }} />
                                                <span className="text-xs font-bold" style={{ color: theme.text }}>Guardar en banco</span>
                                            </button>
                                        </div>
                                    )}
                                </div>

                                <label htmlFor="player-name-input" className="sr-only md-name-label">Nombre del jugador</label>
                                <input
                                    id="player-name-input"
                                    role="combobox"
                                    aria-expanded={showAutocomplete && autocompleteResults.length > 0}
                                    aria-controls="player-name-listbox"
                                    aria-activedescendant={autocompleteIndex >= 0 ? `player-name-option-${autocompleteIndex}` : undefined}
                                    aria-autocomplete="list"
                                    aria-invalid={!!validationError}
                                    aria-describedby={validationError ? 'player-name-error' : undefined}
                                    value={newPlayerName}
                                    onChange={(e) => setNewPlayerName(e.target.value)}
                                    onKeyDown={handlePlayerNameKeyDown}
                                    onFocus={() => {
                                        if (autocompleteTimeoutRef.current) clearTimeout(autocompleteTimeoutRef.current);
                                        if (newPlayerName.length >= 1) setShowAutocomplete(true);
                                        setShowSaveInBank(false);
                                    }}
                                    onBlur={() => {
                                        autocompleteTimeoutRef.current = window.setTimeout(() => setShowAutocomplete(false), 200);
                                    }}
                                    placeholder="Nombre del jugador…"
                                    disabled={playerCount >= MAX_PLAYERS}
                                    maxLength={20}
                                    enterKeyHint="done"
                                    autoCapitalize="words"
                                    className="flex-1 min-w-0 bg-transparent px-1.5 py-3 outline-none text-sm font-bold placeholder:opacity-80 placeholder:text-[13px] disabled:opacity-50"
                                    style={{ color: theme.text }}
                                    autoComplete="off"
                                />

                                {newPlayerName.length > 0 && (
                                    <span className="self-center text-[11px] font-mono shrink-0" style={{ color: theme.sub }}>
                                        {newPlayerName.length}/20
                                    </span>
                                )}

                                <button
                                    onClick={e => handleAddPlayer(e.detail === 0)}
                                    aria-label="Añadir jugador"
                                    disabled={playerCount >= MAX_PLAYERS || !!validationError || newPlayerName.trim().length < 2}
                                    className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-all duration-200 hover:scale-105 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed shadow-lg active:scale-105"
                                    style={{
                                        backgroundColor: playerCount >= MAX_PLAYERS || validationError || newPlayerName.trim().length < 2
                                            ? theme.border
                                            : theme.accent,
                                        color: playerCount >= MAX_PLAYERS || validationError || newPlayerName.trim().length < 2
                                            ? theme.sub
                                            : readableOn(theme.accent)
                                    }}
                                >
                                    <Check size={20} strokeWidth={3} />
                                </button>
                            </div>
                        </div>

                        {validationError && (
                            <div
                                className="flex items-center gap-2 px-3 py-2 rounded-xl mb-3 animate-in slide-in-from-top-2 fade-in duration-200"
                                style={{ backgroundColor: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)' }}
                            >
                                <AlertTriangle size={12} className="shrink-0" style={{ color: alertTextColor(theme.text, 'error') }} />
                                <p id="player-name-error" className="text-[10px] font-bold flex-1" style={{ color: alertTextColor(theme.text, 'error') }}>{validationError}</p>
                            </div>
                        )}

                        {playerCount >= MAX_PLAYERS && !validationError && (
                            <div className="flex items-center gap-2 px-3 py-2 rounded-xl mb-3 animate-in slide-in-from-top-2 fade-in duration-200" style={{ backgroundColor: `${theme.accent}15`, border: `1px solid ${theme.accent}30` }}>
                                <Check size={12} style={{ color: readableAccent(theme) }} className="shrink-0" />
                                <p className="text-[10px] font-bold flex-1" style={{ color: readableAccent(theme) }}>
                                    Sala completa ({playerCount}/{MAX_PLAYERS})
                                </p>
                            </div>
                        )}

                        {showAutocomplete && autocompleteResults.length > 0 && (
                            <div
                                id="player-name-listbox"
                                role="listbox"
                                aria-label="Jugadores de tu banco"
                                className="absolute top-full left-0 right-0 mt-2 rounded-2xl border overflow-hidden z-50 animate-in slide-in-from-top-4 fade-in duration-300"
                                style={{ backgroundColor: cardSurface(theme, 1), borderColor: theme.accent, boxShadow: `0 20px 60px -15px ${theme.accent}30, 0 0 0 1px ${theme.accent}10 inset` }}
                            >
                                <div className="px-4 py-2 border-b flex items-center gap-2" style={{ backgroundColor: `${theme.accent}10`, borderColor: withAlpha(theme.border, '50') }}>
                                    <Database size={10} style={{ color: readableAccent(theme) }} />
                                    <span className="text-[11px] font-black uppercase tracking-wider" style={{ color: readableAccent(theme) }}>Desde tu banco</span>
                                </div>
                                {autocompleteResults.map((name, idx) => {
                                    const key = statsKeyForName(name);
                                    const vault = getVault(key, gameState.history.playerStats);
                                    return (
                                        <button
                                            key={idx}
                                            id={`player-name-option-${idx}`}
                                            role="option"
                                            aria-selected={autocompleteIndex === idx}
                                            tabIndex={-1}
                                            onMouseEnter={() => setAutocompleteIndex(idx)}
                                            style={{ backgroundColor: autocompleteIndex === idx ? `${theme.accent}20` : undefined }}
                                            onClick={e => handleAddFromAutocomplete(name, e.detail === 0)}
                                            className="w-full px-4 py-3 text-left transition-all duration-200 hover:bg-white/10 active:bg-white/5 flex items-center gap-3 border-b border-white/5 last:border-0 group active:bg-white/10"
                                        >
                                            <div
                                                className="w-11 h-11 rounded-xl flex items-center justify-center font-black text-sm shrink-0 transition-[transform,background-color,color] duration-200 group-hover:scale-110 active:scale-110"
                                                style={{ backgroundColor: getPlayerColor(idx, theme).bg, color: getPlayerColor(idx, theme).text, boxShadow: `0 4px 12px ${getPlayerColor(idx, theme).bg}40` }}
                                            >
                                                {getPlayerInitials(name)}
                                            </div>
                                            <div className="flex-1">
                                                <p className="font-bold text-sm" style={{ color: theme.text }}>{name}</p>
                                                {vault.metrics.totalSessions > 0 && (
                                                    <span className="text-[11px] font-mono" style={{ color: theme.sub }}>{vault.metrics.totalSessions} ronda{vault.metrics.totalSessions === 1 ? '' : 's'}</span>
                                                )}
                                            </div>
                                            <ChevronRight size={16} style={{ color: theme.sub }} className="opacity-0 group-hover:opacity-100 transition-opacity active:opacity-100" />
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Rejilla de la sala: col-span-2 solo si el total es impar;
                        en edición los controles bajan de fila dentro de la tarjeta. */}
                    <div className={`grid grid-cols-2 relative z-10 ${compactPlainRoom ? 'gap-2' : 'gap-3'}`}>
                        {gameState.players.map((p, idx) => {
                            const isLastOdd = gameState.players.length % 2 !== 0 && idx === gameState.players.length - 1;
                            return (
                                <PlayerCardPremium
                                    key={p.id}
                                    player={p}
                                    index={idx}
                                    total={gameState.players.length}
                                    onRemove={handleRemovePlayerWithFocus}
                                    onMove={handleMovePlayerWithFocus}
                                    isEditing={isEditingPlayers}
                                    compact={compactPlainRoom}
                                    onCycleColor={onCyclePlayerColor}
                                    theme={theme}
                                    className={`transition-all duration-500 ease-in-out ${
                                        isLastOdd ? 'col-span-2' : ''
                                    }`}
                                />
                            );
                        })}

                        {/* Mejora 3: empty state más compacto y cálido */}
                        {gameState.players.length === 0 && (
                            <div
                                className="col-span-2 py-8 text-center space-y-3 rounded-2xl border-2 border-dashed animate-in fade-in duration-300"
                                style={{ borderColor: withAlpha(theme.border, '40') }}
                            >
                                <div className="flex flex-col items-center gap-2">
                                    <Users size={36} style={{ color: readableAccent(theme) }} className="opacity-30" />
                                    <p className="text-sm font-bold" style={{ color: theme.text }}>¿Quién juega hoy?</p>
                                    <p className="text-xs" style={{ color: theme.sub }}>Añade al menos {MIN_PLAYERS} jugadores para empezar</p>
                                    <ChevronUp
                                        size={18}
                                        style={{ color: readableAccent(theme) }}
                                        className="opacity-60 mt-1"
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Mejora 5: Contador impostores con transición suave en subtítulo */}
                    <div className="mt-5 pt-5 border-t relative" style={{ borderColor: withAlpha(theme.border, '50') }}>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className="p-2 rounded-xl" style={{ backgroundColor: `${theme.accent}10` }}>
                                    <Ghost size={16} style={{ color: readableAccent(theme) }} />
                                </div>
                                <div>
                                    <p className="text-xs font-black uppercase tracking-wider" style={{ color: theme.text }}>Impostores</p>
                                    <p
                                        key={impostorLabel}
                                        className="text-[11px] font-bold animate-in fade-in duration-300"
                                        style={{ color: theme.sub }}
                                    >
                                        {impostorLabel}
                                    </p>
                                </div>
                            </div>
                            <div
                                className="flex items-center gap-1 p-1 rounded-xl"
                                style={{ backgroundColor: theme.cardBg, border: `1px solid ${theme.border}` }}
                            >
                                <button
                                    type="button" aria-label="Un impostor menos" disabled={gameState.impostorCount <= 1} onClick={() => setGameState(prev => ({ ...prev, impostorCount: clampImpostorCount(prev.impostorCount - 1, prev.players.length) }))}
                                    className="w-11 h-11 rounded-lg flex items-center justify-center font-black text-lg transition-all duration-200 hover:bg-white/10 active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent active:bg-white/10"
                                    style={{ color: theme.text }}
                                >−</button>
                                <div
                                    role="status"
                                    aria-label={`${gameState.impostorCount} impostor${gameState.impostorCount === 1 ? '' : 'es'}`}
                                    className="w-12 h-9 rounded-lg flex items-center justify-center font-black text-lg transition-all duration-200"
                                    style={{ backgroundColor: `${theme.accent}20`, color: readableAccent(theme) }}
                                >
                                    {gameState.impostorCount}
                                </div>
                                <button
                                    type="button" aria-label="Un impostor más" disabled={gameState.impostorCount >= maxImpostors} onClick={() => setGameState(prev => ({ ...prev, impostorCount: clampImpostorCount(prev.impostorCount + 1, prev.players.length) }))}
                                    className="w-11 h-11 rounded-lg flex items-center justify-center font-black text-lg transition-all duration-200 hover:bg-white/10 active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent active:bg-white/10"
                                    style={{ color: theme.text }}
                                >+</button>
                            </div>
                        </div>
                    </div>
                </div>

                {experiencePresetsBlock}
                {nightSummaryButton}
                {protocolNoticesBlock}

                {/* ─── MODOS ───────────────────────────────────────────── */}
                <div
                    className="ev-card p-5 border relative overflow-hidden"
                    style={{ backgroundColor: cardSurface(theme, 'F5'), borderColor: theme.border, borderRadius: '24px', boxShadow: '0 20px 60px -15px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.05)' }}
                >
                    <div className="absolute inset-0 opacity-[0.02] pointer-events-none" style={{ background: `radial-gradient(circle at 50% 50%, ${theme.accent}, transparent 70%)` }} />
                    <div className="flex items-center gap-2 mb-4 relative z-10">
                        <Gamepad2 size={16} style={{ color: readableAccent(theme) }} />
                        <h3 className="ev-eyebrow" style={{ color: theme.sub }}>Protocolos y modos</h3>
                    </div>
                    <div className="relative z-10 space-y-3">
                        <GameModeWithTabs modes={modes} theme={theme} onModeToggle={handleModeToggle} />
                        {partySummaryBlock}
                        {modeWarningsBlock}
                    </div>
                </div>

                {/* ─── ACCIONES (Mejora 6: h de 102px para dar espacio al texto) ──────── */}
                <div className="grid grid-cols-2 gap-3">
                    <button
                        onClick={onOpenCategories}
                        className="relative ev-card ev-pressable p-4 border overflow-hidden group text-left"
                        style={{ backgroundColor: cardSurface(theme, 'F5'), borderColor: theme.border, boxShadow: '0 10px 40px -10px rgba(0,0,0,0.2)', minHeight: '102px' }}
                    >
                        <div className="relative z-10 flex flex-col justify-between h-full">
                            <div className="p-2 rounded-xl w-fit" style={{ backgroundColor: `${theme.accent}15` }}>
                                <LayoutGrid size={18} style={{ color: readableAccent(theme) }} />
                            </div>
                            <div>
                                <span className="text-sm font-extrabold block" style={{ color: theme.text }}>Categorías</span>
                                <span className="text-xs font-medium" style={{ color: theme.sub }}>{categoriesSummary}</span>
                            </div>
                        </div>
                    </button>

                    <button
                        onClick={onOpenSettings}
                        className="relative ev-card ev-pressable p-4 border overflow-hidden group text-left"
                        style={{ backgroundColor: cardSurface(theme, 'F5'), borderColor: theme.border, boxShadow: '0 10px 40px -10px rgba(0,0,0,0.2)', minHeight: '102px' }}
                    >
                        <div className="relative z-10 flex flex-col justify-between h-full">
                            <div className="p-2 rounded-xl w-fit" style={{ backgroundColor: theme.border }}>
                                <Settings size={18} style={{ color: theme.sub }} />
                            </div>
                            <div>
                                <span className="text-sm font-extrabold block" style={{ color: theme.text }}>Ajustes</span>
                                <span className="text-xs font-medium" style={{ color: theme.sub }}>Configuración y ayuda</span>
                            </div>
                        </div>
                    </button>

                    {onOpenHowToPlay && (
                        <button
                            onClick={onOpenHowToPlay}
                            className="relative ev-card ev-pressable p-4 border overflow-hidden group text-left"
                            style={{ backgroundColor: cardSurface(theme, 'F5'), borderColor: theme.border, boxShadow: '0 10px 40px -10px rgba(0,0,0,0.2)', minHeight: '102px' }}
                        >
                            <div className="relative z-10 flex flex-col justify-between h-full">
                                <div className="p-2 rounded-xl w-fit" style={{ backgroundColor: `${theme.accent}15` }}>
                                    <BookOpen size={18} style={{ color: readableAccent(theme) }} />
                                </div>
                                <div>
                                    <span className="text-sm font-extrabold block" style={{ color: theme.text }}>Cómo se juega</span>
                                    <span className="text-xs font-medium" style={{ color: theme.sub }}>Reglas y protocolos</span>
                                </div>
                            </div>
                        </button>
                    )}

                    <button
                        onClick={() => setShowProgressionModal(true)}
                        className={`${onOpenHowToPlay ? '' : 'col-span-2'} relative ev-card ev-pressable p-4 border overflow-hidden group text-left`}
                        style={{ backgroundColor: cardSurface(theme, 'F5'), borderColor: theme.border, boxShadow: '0 10px 40px -10px rgba(0,0,0,0.2)', minHeight: '102px' }}
                    >
                        <div className="relative z-10 flex flex-col justify-between h-full">
                            <div className="p-2 rounded-xl w-fit" style={{ backgroundColor: `${theme.accent}15` }}>
                                <Trophy size={18} style={{ color: readableAccent(theme) }} />
                            </div>
                            <div>
                                <span className="text-sm font-extrabold block" style={{ color: theme.text }}>Progresión</span>
                                <span className="text-xs font-medium" style={{ color: theme.sub }}>XP por jugar, sin ganadores</span>
                            </div>
                        </div>
                    </button>
                </div>
            </div>

            {/* ─── BOTÓN START (Mejora 7) ──────────────────────────────── */}
            <div
                className="fixed bottom-0 left-0 w-full px-6 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] z-30 pointer-events-none"
                style={{ background: `linear-gradient(to top, ${cardSurface(theme, 1)} 82%, transparent)` }}
            >
                <div className="max-w-md mx-auto relative group">
                    {tableSummaryBlock}
                    {/* QA: el resplandor desenfocado tras EMPEZAR se volvía un
                        rectángulo sólido en modo ligero (blur apagado) y
                        era blur continuo. Fuera; manda la sombra del botón. */}
                    <button
                        onClick={onStartGame}
                        disabled={!isValidToStart}
                        className={`md-start-fab ${fabCompact ? 'md-fab-compact' : ''} relative w-full h-16 pointer-events-auto rounded-full overflow-hidden transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 group`}
                        style={{
                            backgroundColor: !isValidToStart ? '#334155' : theme.accent,
                            boxShadow: isValidToStart
                                ? `0 20px 60px -15px ${theme.accent}, 0 0 0 1px rgba(255,255,255,0.1) inset`
                                : '0 10px 30px -10px rgba(0,0,0,0.5)'
                        }}
                    >
                        {isValidToStart && (
                            <div
                                className="md-shine absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-1000 active:translate-x-full"
                                style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent)', pointerEvents: 'none' }}
                            />
                        )}
                        <div className="relative z-10 h-full flex items-center justify-center px-6">
                            {/* Texto + chevron: chevron no reserva espacio cuando invisible */}
                            <div className="flex items-center gap-2">
                                <span className="md-fab-label font-extrabold text-lg" style={{ color: isValidToStart ? readableOn(theme.accent) : '#e2e8f0' }}>
                                    {isParty ? (gameState.settings.partyAlcoholFree ? 'Empezar la fiesta' : 'El botellón') : 'Empezar'}
                                </span>
                                <span
                                    className="md-fab-icon transition-all duration-300 overflow-hidden"
                                    style={{
                                        width: isValidToStart ? '20px' : '0px',
                                        opacity: isValidToStart ? 1 : 0
                                    }}
                                >
                                    <ChevronRight strokeWidth={4} size={20} style={{ color: isValidToStart ? readableOn(theme.accent) : '#e2e8f0' }} />
                                </span>
                            </div>
                        </div>
                    </button>
                    {!isValidToStart && (
                        <p className="pointer-events-none mt-2 text-center text-xs font-bold" style={{ color: theme.text }}>
                            Añade {MIN_PLAYERS - playerCount === 1 ? '1 jugador más' : `${MIN_PLAYERS - playerCount} jugadores más`} para empezar
                        </p>
                    )}
                </div>
            </div>

            {/* PLAYER BANK MODAL */}
            {playerAnnouncementRegion}
            <PlayerBank
                isOpen={showBank}
                onClose={() => setShowBank(false)}
                savedPlayers={savedPlayers}
                currentPlayers={gameState.players}
                onAddPlayer={onAddPlayer}
                onRemoveFromBank={onDeleteFromBank}
                theme={theme}
            />

            {nightSummaryModal}

            {showReleaseNotes && (
                <OptionalBoundary label="notas de versión" onError={() => setShowReleaseNotes(false)}>
                    <Suspense fallback={<LoadingSpinner theme={theme} />}>
                        <ReleaseNotes theme={theme} onClose={() => setShowReleaseNotes(false)} />
                    </Suspense>
                </OptionalBoundary>
            )}

            {/* FULLSCREEN PROGRESSION MODAL */}
            {showProgressionModal && (
                <div
                    ref={progressionDialogRef}
                    role="dialog"
                    aria-modal="true"
                    aria-label="Progresión de jugadores"
                    className="fixed inset-0 z-[200] flex flex-col animate-in slide-in-from-bottom duration-500 overflow-hidden"
                    style={{ background: theme.bg, color: theme.text }}
                >
                    {/* Header */}
                    <div
                        className="flex items-center justify-between px-6 py-4 pt-[calc(1rem+env(safe-area-inset-top))] border-b shrink-0"
                        style={{
                            borderColor: theme.border,
                            backgroundColor: cardSurface(theme, 'F5')
                        }}
                    >
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="w-8 h-8 shrink-0 rounded-lg flex items-center justify-center" style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}>
                                <Trophy size={16} />
                            </div>
                            <h1 tabIndex={-1} data-dialog-initial className="text-lg font-black uppercase tracking-wider break-words">
                                Progresión de jugadores
                            </h1>
                        </div>
                        <button
                            onClick={() => setShowProgressionModal(false)}
                            aria-label="Cerrar progresión de jugadores"
                            className="w-11 h-11 shrink-0 ml-3 rounded-full flex items-center justify-center active:scale-95 hover:bg-white/10 border active:bg-white/10"
                            style={{
                                color: theme.text,
                                backgroundColor: 'rgba(255,255,255,0.05)',
                                borderColor: 'rgba(255,255,255,0.1)'
                            }}
                        >
                            <X size={20} />
                        </button>
                    </div>

                    {/* Content */}
                    <div className="flex-1 overflow-y-auto p-6 pb-[calc(6rem+env(safe-area-inset-bottom))] no-scrollbar">
                        <OptionalBoundary label="estadísticas" fallback={<InlineChunkFallback label="las estadísticas" theme={theme} />}><Suspense fallback={null}><StatsSection gameState={gameState} theme={theme} visibleProgressions={visibleProgressions} /></Suspense></OptionalBoundary>
                    </div>
                </div>
            )}
        </div>
    );
};
