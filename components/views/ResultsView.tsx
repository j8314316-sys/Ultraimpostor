import React, { useState, useEffect, useRef, useCallback, memo } from 'react';
import { GameState, ThemeConfig, PlayerProgression } from '../../types';
import { Eye, AlertTriangle, Ghost, Clock, Beer, RotateCcw, Crown, Zap, Network, Menu, BatteryWarning, X, ChevronLeft, ChevronDown, Flame, Activity, FileText, Sparkles, Compass, Moon, Pause, Play, Fingerprint } from 'lucide-react';
import { playerColor } from '../../constants';
import { CONFIRM_WINDOW_MS } from '../../utils/confirmWindow';

import { IdentityCard } from '../IdentityCard';
import { getVault } from '../../utils/core/vault';
import { ProgressionBadge } from '../progression/ProgressionBadge';
import { PlayerProfileView } from '../progression/PlayerProfileView';
import { statsKeyForName } from '../../utils/identity';
import { NightSummary } from '../NightSummary';
import { useDialogA11y, useInitialFocus } from '../../hooks/useDialog';
import { useClockRest } from '../../hooks/useClockRest';
import { useWakeLock } from '../../hooks/useWakeLock';
import {
    CLOCK_REST_FADE_IN_MS,
    CLOCK_REST_FADE_OUT_MS,
    CLOCK_REST_HINT_DELAY_MS,
    CLOCK_REST_HINT_FADE_IN_MS,
    CLOCK_REST_HINT_FADE_OUT_MS,
    CLOCK_REST_SHIFT_TRANSITION_MS,
} from '../../utils/clockRest';
import { categoryDisplayName } from '../../categories';
import { StarterName } from '../StarterName';
import { sanitizeStarterAnimation, starterAnimationTheme } from '../../utils/starterAnimation';
import { vibrate } from '../../utils/haptics';
import { readableOn, withAlpha, alertTextColor, readableAccent } from '../../utils/color';
import { impostorHintLabel } from '../../utils/resultsLabels';
import {
    DebateClockState,
    DebateDisplaySettings,
    RESTORED_HINT_UNKNOWN,
    debateClockSeconds,
} from '../../utils/debateRestore';

interface Props {
    gameState: GameState;
    theme: ThemeConfig;
    onBack: () => void;
    onReplay: () => void;
    getPlayerProgression?: (name: string) => PlayerProgression;
    onRoundComplete?: (duration: number) => void;
    /** Avisa al descifrar: los desbloqueos diferidos pueden mostrarse. */
    onDecrypted?: () => void;
    /** Pausa el reloj ambiental (p. ej. anuncio del Magistrado abierto). */
    timerPaused?: boolean;
    /** Reloj del debate neutro: al recargar sigue donde iba. */
    debateClock?: DebateClockState;
    /** Ajustes de presentación congelados al confirmar la ronda. */
    debateDisplaySettings?: DebateDisplaySettings;
    /** Debate restaurado tras recargar: sin revisar cartas (no se
     *  persistieron) y con la pista vista como desconocida. */
    restoredDebate?: boolean;
    onDebateClockChange?: (clock: DebateClockState) => void;
}

// --- DÍGITO DEL RELOJ: directo, sin flip ni retraso de 300 ms ---
// Tamaño con presencia (Jose, 2026-12-19): a 412 px el dígito pasa
// de ~37×49 px (y escala 0,9) a ~64×87 px en MM:SS. Con horas
// (HH:MM:SS, seis dígitos) entra el tamaño compacto ~47×64 px para
// no desbordar los 380 px útiles; ambos con tabular-nums.
const ClockDigit: React.FC<{ value: number; theme: ThemeConfig; compact?: boolean }> = memo(({ value, theme, compact }) => (
    <div
        className="relative overflow-hidden rounded-2xl sm:rounded-3xl flex items-center justify-center shrink-0"
        style={{
            width: compact ? 'clamp(2.6rem, 11.5vw, 3.8rem)' : 'clamp(3.4rem, 15.5vw, 5rem)',
            height: compact ? 'clamp(3.6rem, 15.5vw, 5.2rem)' : 'clamp(4.6rem, 21vw, 6.8rem)',
            backgroundColor: theme.cardBg,
            border: `1px solid ${theme.border}`,
        }}
    >
        <span
            className="font-black ev-nums leading-none"
            style={{
                color: theme.text,
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: compact ? 'clamp(2rem, 9.5vw, 3.2rem)' : 'clamp(2.6rem, 12.5vw, 4.2rem)',
            }}
        >
            {value}
        </span>
    </div>
));

// --- RELOJ AMBIENTAL (estado local: no re-renderiza la vista) ---
const AmbientClock: React.FC<{
    theme: ThemeConfig;
    pausedExternally: boolean;
    onSeconds: (seconds: number) => void;
    /** Avisa de la pausa manual: el wake lock solo se pide en marcha. */
    onPausedChange: (paused: boolean) => void;
    /** Estado neutro al montar (debate restaurado tras recargar). */
    initialClock?: DebateClockState;
    /** Pausar/reanudar actualiza la copia neutra del debate. */
    onClockChange?: (clock: DebateClockState) => void;
    /** Reposo: solo quedan los dígitos; controles y avisos se funden. */
    resting?: boolean;
}> = memo(({ theme, pausedExternally, onSeconds, onPausedChange, initialClock, onClockChange, resting }) => {
    const [seconds, setSeconds] = useState(() =>
        initialClock ? debateClockSeconds(initialClock) : 0);
    const [manuallyPaused, setManuallyPaused] =
        useState(initialClock?.manuallyPaused ?? false);
    useEffect(() => { onPausedChange(manuallyPaused); }, [manuallyPaused, onPausedChange]);
    const onSecondsRef = useRef(onSeconds);
    onSecondsRef.current = onSeconds;
    const onClockChangeRef = useRef(onClockChange);
    onClockChangeRef.current = onClockChange;
    // Por marcas de tiempo, no contando ticks: con la pestaña oculta
    // setInterval se estrangula y el reloj se quedaba atrás. Al
    // restaurar, el tramo en marcha ya transcurrido se suma una vez
    // y el efecto de abajo rearma startedAt a ahora; la copia en
    // disco sigue dando el mismo total hasta la próxima pausa.
    const accumulatedRef = useRef(initialClock
        ? initialClock.accumulatedSeconds +
            (initialClock.startedAt !== null && !initialClock.manuallyPaused
                ? Math.max(0, Date.now() - initialClock.startedAt) / 1000
                : 0)
        : 0);
    const startedAtRef = useRef<number | null>(null);

    useEffect(() => {
        if (pausedExternally || manuallyPaused) {
            if (startedAtRef.current !== null) {
                accumulatedRef.current += (Date.now() - startedAtRef.current) / 1000;
                startedAtRef.current = null;
            }
            onClockChangeRef.current?.({
                accumulatedSeconds: accumulatedRef.current,
                startedAt: null,
                manuallyPaused,
            });
            return;
        }
        startedAtRef.current = Date.now();
        onClockChangeRef.current?.({
            accumulatedSeconds: accumulatedRef.current,
            startedAt: startedAtRef.current,
            manuallyPaused: false,
        });
        const tick = () => {
            const total = Math.floor(accumulatedRef.current +
                (startedAtRef.current ? (Date.now() - startedAtRef.current) / 1000 : 0));
            setSeconds(prev => (prev === total ? prev : total));
            onSecondsRef.current(total);
        };
        // En segundo plano no se ticka: nadie mira el reloj y el
        // total se recalcula por marcas de tiempo al volver, sin
        // perder ni ganar un segundo.
        let interval: ReturnType<typeof setInterval> | null = null;
        const startTicking = () => {
            if (interval !== null || document.hidden) return;
            tick();
            interval = setInterval(tick, 500);
        };
        const stopTicking = () => {
            if (interval !== null) {
                clearInterval(interval);
                interval = null;
            }
        };
        const onVisibility = () => {
            if (document.hidden) stopTicking();
            else startTicking();
        };
        startTicking();
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            stopTicking();
            document.removeEventListener('visibilitychange', onVisibility);
            if (startedAtRef.current !== null) {
                accumulatedRef.current += (Date.now() - startedAtRef.current) / 1000;
                startedAtRef.current = null;
            }
        };
    }, [pausedExternally, manuallyPaused]);

    const hh = Math.floor(seconds / 3600);
    const mm = Math.floor((seconds % 3600) / 60);
    const ss = seconds % 60;
    return (
        <div className="flex flex-col items-center gap-3">
            <div
                className="relative flex items-center justify-center gap-1.5 sm:gap-2 max-w-full"
                role="timer"
                aria-label={`Reloj ambiental: ${hh > 0 ? `${hh} hora${hh === 1 ? '' : 's'}, ` : ''}${mm} minuto${mm === 1 ? '' : 's'} y ${ss} segundo${ss === 1 ? '' : 's'}`}
            >
                {hh > 0 && (
                    <>
                        <ClockDigit value={Math.floor(hh / 10)} theme={theme} compact />
                        <ClockDigit value={hh % 10} theme={theme} compact />
                        <div aria-hidden="true" className="flex flex-col gap-2.5 sm:gap-3 px-0.5 shrink-0">
                            <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full" style={{ backgroundColor: theme.accent }} />
                            <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full delay-500" style={{ backgroundColor: theme.accent }} />
                        </div>
                    </>
                )}
                <ClockDigit value={Math.floor(mm / 10)} theme={theme} compact={hh > 0} />
                <ClockDigit value={mm % 10} theme={theme} compact={hh > 0} />
                <div aria-hidden="true" className="flex flex-col gap-2.5 sm:gap-3 px-0.5 shrink-0">
                    <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full" style={{ backgroundColor: theme.accent }} />
                    <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full delay-500" style={{ backgroundColor: theme.accent }} />
                </div>
                <ClockDigit value={Math.floor(ss / 10)} theme={theme} compact={hh > 0} />
                <ClockDigit value={ss % 10} theme={theme} compact={hh > 0} />
            </div>
            {(pausedExternally || manuallyPaused) && (
                <p className="text-xs font-semibold text-center transition-opacity" style={{ color: theme.text, opacity: resting ? 0 : 1, transitionDuration: `${resting ? CLOCK_REST_FADE_IN_MS : CLOCK_REST_FADE_OUT_MS}ms` }} role="status">
                    {pausedExternally
                        ? 'Reloj en pausa por un anuncio de la app'
                        : 'Reloj en pausa porque lo pausaste tú'}
                </p>
            )}
            <button
                type="button"
                onClick={() => setManuallyPaused(paused => !paused)}
                disabled={pausedExternally}
                className="ev-btn ev-btn-ghost min-h-[48px] px-4 border text-xs transition-opacity"
                style={{ borderColor: theme.border, color: theme.text, backgroundColor: theme.cardBg, opacity: resting ? 0 : 1, transitionDuration: `${resting ? CLOCK_REST_FADE_IN_MS : CLOCK_REST_FADE_OUT_MS}ms`, pointerEvents: resting ? 'none' : undefined }}
                aria-pressed={manuallyPaused}
            >
                {manuallyPaused ? <Play size={11} /> : <Pause size={11} />}
                {pausedExternally ? 'Pausado por la app' : manuallyPaused ? 'Reanudar reloj' : 'Pausar reloj'}
            </button>
        </div>
    );
});

// --- SUB-COMPONENT: RE-REVEAL MODAL ---
const ReRevealModal: React.FC<{
    gameState: GameState;
    theme: ThemeConfig;
    onClose: () => void;
}> = ({ gameState, theme, onClose }) => {
    const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
    const [gateConfirmedFor, setGateConfirmedFor] = useState<string | null>(null);
    const selectedPlayer = selectedPlayerId
        ? gameState.gameData.find(p => p.id === selectedPlayerId) ?? null
        : null;
    const selectedPlayerColor = selectedPlayer
        ? playerColor(selectedPlayer, gameState.gameData.findIndex(p => p.id === selectedPlayerId), theme)
        : '#ffffff';
    const dialogRef = useDialogA11y(true, onClose);
    const gateButtonRef = useInitialFocus<HTMLButtonElement>(
        selectedPlayer && gateConfirmedFor !== selectedPlayer.id ? `gate-${selectedPlayer.id}` : null
    );

    return (
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Revisar una carta"
            className="fixed inset-0 z-[200] flex flex-col items-center p-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] overflow-y-auto"
            style={{ backgroundColor: 'rgba(0,0,0,0.92)' }}
        >
            <div className="absolute inset-0" onClick={onClose} />

            <div
                className="relative z-10 w-full max-w-sm my-auto rounded-3xl overflow-hidden animate-in zoom-in-95 fade-in duration-300 max-h-[94dvh] flex flex-col"
                style={{ background: theme.bg, border: `1px solid ${theme.border}` }}
            >
                <div
                    className="flex items-center justify-between px-5 py-4 border-b shrink-0"
                    style={{ borderColor: withAlpha(theme.border, '50') }}
                >
                    {selectedPlayer ? (
                        <button
                            onClick={() => { setSelectedPlayerId(null); setGateConfirmedFor(null); }}
                            className="flex items-center gap-2 min-h-[44px] px-2 -ml-2 opacity-70 hover:opacity-100 transition-opacity active:scale-95"
                            style={{ color: theme.text }}
                            aria-label="Volver a la lista"
                        >
                            <ChevronLeft size={18} />
                            <span className="text-xs font-bold uppercase tracking-wider">Volver</span>
                        </button>
                    ) : (
                        <div className="flex items-center gap-2">
                            <Eye size={16} style={{ color: readableAccent(theme) }} />
                            <h2 tabIndex={-1} data-dialog-initial className="text-sm font-black uppercase tracking-wider" style={{ color: theme.text }}>
                                Revisar una carta
                            </h2>
                        </div>
                    )}
                    <button
                        onClick={onClose}
                        className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center active:scale-90 transition-all"
                        style={{ color: theme.text }}
                        aria-label="Cerrar"
                    >
                        <X size={18} />
                    </button>
                </div>

                {selectedPlayer ? (
                    <div className="p-4 flex flex-col items-center gap-3 overflow-y-auto min-h-0">
                        {gateConfirmedFor !== selectedPlayer.id ? (
                            <div className="w-full text-center space-y-4 py-6">
                                <p className="text-xs font-bold uppercase tracking-widest" style={{ color: theme.sub }}>
                                    Pasa el móvil a
                                </p>
                                <p className="font-extrabold break-words max-w-full leading-tight" style={{ color: theme.text, fontSize: 'clamp(1.5rem, 9vw, 2rem)' }}>
                                    {selectedPlayer.name}
                                </p>
                                <button
                                    ref={gateButtonRef}
                                    type="button"
                                    onClick={() => setGateConfirmedFor(selectedPlayer.id)}
                                    className="ev-btn ev-btn-primary min-h-[52px] px-6 text-base max-w-full break-words"
                                    style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                                >
                                    Soy {selectedPlayer.name}, ver mi carta
                                </button>
                            </div>
                        ) : (
                        <>
                        <div className="w-full mx-auto">
                            <IdentityCard
                                player={selectedPlayer}
                                theme={theme}
                                color={selectedPlayerColor}
                                onRevealStart={() => {}}
                                onRevealEnd={() => {}}
                                nextAction={() => {}}
                                readyForNext={false}
                                isLastPlayer={false}
                                hideNextAction
                                reviewMode
                                isParty={gameState.settings.partyMode}
                                partyAlcoholFree={gameState.settings.partyAlcoholFree}
                                                                        onOracleConfirm={() => {}}
                                impostorEffectsEnabled={gameState.settings.impostorEffects}
                                discreetMode={gameState.settings.discreetRevealMode ?? true}
                                hapticEnabled={gameState.settings.hapticFeedback}
                                revealSpeed={gameState.settings.holdRevealSpeed}
                            />
                        </div>
                        <p
                            className="text-[10px] font-mono uppercase tracking-widest text-center"
                            style={{ color: theme.sub }}
                        >
                            Solo lectura · No avanza turno
                        </p>
                        <button
                            onClick={onClose}
                            className="w-full mt-1 py-3 px-6 rounded-2xl font-black uppercase tracking-wider text-xs transition-all duration-300 active:scale-95 border shrink-0"
                            style={{
                                backgroundColor: theme.accent,
                                color: readableOn(theme.accent),
                                borderColor: 'rgba(255,255,255,0.1)',
                                boxShadow: `0 8px 30px -6px ${theme.accent}50`
                            }}
                        >
                            Ya he revisado mi carta
                        </button>
                        </>
                        )}
                    </div>
                ) : (
                    <div className="p-4 space-y-2 max-h-[60dvh] overflow-y-auto">
                        <p
                            className="text-[10px] font-mono uppercase tracking-widest mb-2 px-1"
                            style={{ color: theme.sub }}
                        >
                            Elige un nombre para ver su carta
                        </p>
                        <p
                            className="text-[11px] leading-snug mb-3 px-1 flex items-start gap-1.5"
                            style={{ color: alertTextColor(theme.text, 'warning') }}
                            role="note"
                        >
                            <AlertTriangle size={13} className="shrink-0 mt-0.5" aria-hidden="true" />
                            Ojo: esta lista permite abrir la carta de cualquier jugador, también las ajenas. Solo con acuerdo de la mesa.
                        </p>
                        {gameState.gameData.map((player, idx) => {
                            const color = playerColor(player, idx, theme);
                            return (
                                <button
                                    key={player.id}
                                    onClick={() => setSelectedPlayerId(player.id)}
                                    className="w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl border transition-all active:scale-[0.98] "
                                    style={{
                                        borderColor: withAlpha(theme.border, '60'),
                                        backgroundColor: 'transparent'
                                    }}
                                >
                                    <div
                                        className="w-2.5 h-2.5 rounded-full shrink-0"
                                        style={{ backgroundColor: color, boxShadow: `0 0 8px ${color}80` }}
                                    />
                                    <span className="text-sm font-bold text-left flex-1 min-w-0 break-words" style={{ color: theme.text }}>
                                        {player.name}
                                    </span>
                                    <Eye size={14} style={{ color: theme.sub }} className="" />
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
};

export const ResultsView: React.FC<Props> = ({ gameState, theme, onBack, onReplay, getPlayerProgression, onRoundComplete, onDecrypted, timerPaused = false, debateClock, debateDisplaySettings, restoredDebate = false, onDebateClockChange }) => {
    // Presentación de ESTA ronda con sus ajustes congelados al
    // confirmar: cambiar ajustes en otra pestaña (o recargar en
    // debate) no reescribe qué protocolos se jugaron. Revisar una
    // carta no se ofrece tras recargar: las cartas no se persistieron.
    const settings: GameState['settings'] = debateDisplaySettings
        ? {
            ...gameState.settings,
            ...debateDisplaySettings,
            memoryModeConfig: {
                ...gameState.settings.memoryModeConfig,
                enabled: debateDisplaySettings.memoryEnabled,
            },
            allowReReveal: restoredDebate
                ? false
                : gameState.settings.allowReReveal,
        }
        : gameState.settings;
    const impostors = gameState.gameData.filter(p => p.isImp);
    const civilWord = gameState.gameData.find(p => !p.isImp)?.realWord || "???";
    const isTroll = gameState.isTrollEvent;
    const trollScenario = gameState.trollScenario;
    const isParty = settings.partyMode;
    const lastLog = gameState.history.matchLogs[0] || {};
    
    const formatTime = (totalSeconds: number) => {
        const mins = Math.floor(totalSeconds / 60);
        const secs = totalSeconds % 60;
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };

    const activeProtocols: { name: string; icon: React.ReactNode }[] = [];
    if (settings.hintMode) activeProtocols.push({ name: 'Pistas', icon: <Compass size={12} /> });
    if (settings.trollMode && isTroll) activeProtocols.push({ name: 'Troll', icon: <Ghost size={12} /> });
    if (settings.partyMode) activeProtocols.push({ name: 'Fiesta', icon: <Beer size={12} /> });
    if (settings.memoryModeConfig?.enabled) activeProtocols.push({ name: 'Memoria', icon: <Activity size={12} /> });
    if (settings.architectMode && gameState.gameData.some(p => p.isArchitect)) activeProtocols.push({ name: 'Arquitecto', icon: <FileText size={12} /> });
    if (settings.protocolMagistrado && gameState.gameData.some(p => p.isAlcalde)) activeProtocols.push({ name: 'Magistrado', icon: <Crown size={12} /> });
    // Renuncia cuenta también si se aceptó o se transfirió, no solo al rechazar.
    const renunciaDecisionLabel = lastLog.renunciaDecision === 'accept'
        ? 'aceptó el rol'
        : lastLog.renunciaDecision === 'reject'
            ? 'rechazó el rol'
            : lastLog.renunciaDecision === 'transfer'
                ? 'transfirió el rol'
                : null;
    if (lastLog.renunciaTriggered || gameState.gameData.some(p => p.hasRejectedImpRole || p.isWitness || p.wasTransferred)) {
        activeProtocols.push({
            name: renunciaDecisionLabel ? `Renuncia: ${renunciaDecisionLabel}` : 'Renuncia',
            icon: <AlertTriangle size={12} />
        });
    }
    if (settings.useSifonMode && (gameState.gameData.some(p => p.isSiphoner) || lastLog.sifonTriggered)) activeProtocols.push({ name: 'Sifón', icon: <Network size={12} /> });
    const prismaChoice = gameState.gameData.find(p => p.prismaChoice)?.prismaChoice ?? lastLog.prismaDecision;
    const prismaChoiceLabel = prismaChoice === 'overload'
        ? 'Sobrecarga'
        : prismaChoice === 'eclipse'
            ? 'Eclipse'
            : null;
    if ((settings.usePrismaMode || settings.usePrismaLiteMode) && (prismaChoice || lastLog.prismaTriggered)) {
        const base = settings.usePrismaLiteMode && !settings.usePrismaMode ? 'Prisma Lite' : 'Prisma';
        activeProtocols.push({
            name: prismaChoiceLabel ? `${base}: ${prismaChoiceLabel}` : base,
            icon: <Sparkles size={12} />
        });
    }
    // Nexus solo existe si al final quedan 2 o más impostores que conocerse.
    if (settings.nexusMode && impostors.length > 1) activeProtocols.push({ name: 'Nexus', icon: <Zap size={12} /> });
    if (settings.oracleMode && gameState.gameData.some(p => p.isOracle)) activeProtocols.push({ name: 'Oráculo', icon: <Eye size={12} /> });
    if (settings.vanguardiaMode && gameState.gameData.some(p => p.isVanguardia)) activeProtocols.push({ name: 'Vanguardia', icon: <Flame size={12} /> });

    // viewTime se registra en milisegundos; se pinta en segundos.
    const viewTimeSeconds = (viewTimeMs: number) => viewTimeMs / 1000;
    const allViewTimes = gameState.gameData.map(p => p.viewTime || 0);
    const avgViewTime = allViewTimes.reduce((a, b) => a + b, 0) / (allViewTimes.length || 1);

    const getSuspicionLevel = (time: number): { label: string, color: string, dotColor: string } => {
        if (time === 0) return { label: "-", color: theme.sub, dotColor: '' };
        // En Memoria todos miran el mismo tiempo efectivo: sin etiqueta.
        if (settings.memoryModeConfig?.enabled) {
            return { label: "Memoria", color: theme.sub, dotColor: '' };
        }
        if (time > avgViewTime * 1.5) return { label: "Con calma", color: theme.sub, dotColor: '' };
        if (time < avgViewTime * 0.5) return { label: "De un vistazo", color: theme.sub, dotColor: '' };
        return { label: "Normal", color: theme.sub, dotColor: '' };
    };
    
    const [isDecrypted, setIsDecrypted] = useState(false);
    const [isHoldingDecrypt, setIsHoldingDecrypt] = useState(false);
    const frozenTimerRef = useRef(
        debateClock ? debateClockSeconds(debateClock) : 0
    );
    const [showMenuConfirm, setShowMenuConfirm] = useState(false);
    const confirmTimeoutRef = useRef<number | null>(null);
    const [expandedPlayerId, setExpandedPlayerId] = useState<string | null>(null);
    const [showReReveal, setShowReReveal] = useState(false);
    const [profileViewPlayer, setProfileViewPlayer] = useState<string | null>(null);
    const [showNightSummary, setShowNightSummary] = useState(false);
    const [summaryOpen, setSummaryOpen] = useState(false);
    const [clockManuallyPaused, setClockManuallyPaused] = useState(false);
    const handleClockPausedChange = useCallback(
        (paused: boolean) => setClockManuallyPaused(paused), []);

    // Reposo del reloj: solo en la pantalla de debate, sin modal de
    // revisión abierto.
    // Con el anuncio del Magistrado abierto tampoco: el velo
    // entraba tras él y al cerrarlo el debate ya estaba atenuado.
    const clockRestEnabled = !isDecrypted && !showReReveal && !timerPaused &&
        (settings.clockRestEnabled ?? true);
    const clockRest = useClockRest(clockRestEnabled);
    // Reposo centrado (Jose, 2026-12-24): al caer el velo todo
    // desaparece con fundido y solo queda el reloj, que viaja al
    // centro de la pantalla; al despertar vuelve todo con el
    // fundido corto. El desplazamiento se mide (FLIP) para que el
    // reloj acabe centrado sea cual sea el alto útil, sin saltos
    // de layout: el hueco en el flujo se conserva.
    const clockWrapRef = useRef<HTMLDivElement>(null);
    const [restClockShift, setRestClockShift] = useState(0);
    useEffect(() => {
        if (!clockRest.resting) {
            setRestClockShift(0);
            return;
        }
        const el = clockWrapRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const dy = window.innerHeight / 2 - (rect.top + rect.height / 2);
        setRestClockShift(Math.round(dy));
    }, [clockRest.resting]);
    const restFadeStyle: React.CSSProperties = {
        opacity: clockRest.resting ? 0 : 1,
        transition: `opacity ${clockRest.resting ? CLOCK_REST_FADE_IN_MS : CLOCK_REST_FADE_OUT_MS}ms var(--ev-ease-in-out)`,
        pointerEvents: clockRest.resting ? 'none' : undefined,
    };
    // Pantalla encendida con el reloj en marcha, independiente del
    // reposo (noche 2026-12-20): apagar «Reposo del reloj» quita el
    // atenuado, no la promesa del manual de pantalla encendida en
    // marcha; y revisar una carta tampoco la suelta. Caduca a los
    // 10 min sin tocar (useWakeLock) y se suelta al pausar/descifrar.
    // El anuncio del Magistrado es lectura activa: tampoco suelta
    // la pantalla (la caducidad de 10 min sigue protegiendo).
    useWakeLock(!isDecrypted && !clockManuallyPaused);
    // Tras despertar con un toque, el click que ese mismo gesto
    // genera al soltar no debe llegar a ningún botón. Por gesto,
    // no por ventana de tiempo: un toque largo en reposo (>700 ms)
    // despertaba al bajar y activaba el botón al soltar, y un
    // toque de verdad justo tras despertar veía su click comido.
    // La bandera la consume el primer click; si el gesto no genera
    // click (scroll), se limpia poco después de soltar.
    const suppressNextClickRef = useRef(false);
    const suppressClearTimerRef = useRef<number | null>(null);
    const wakeFromRest = () => {
        suppressNextClickRef.current = true;
        clockRest.wake();
    };
    const scheduleSuppressClear = () => {
        if (!suppressNextClickRef.current) return;
        if (suppressClearTimerRef.current !== null) {
            window.clearTimeout(suppressClearTimerRef.current);
        }
        suppressClearTimerRef.current = window.setTimeout(() => {
            suppressNextClickRef.current = false;
            suppressClearTimerRef.current = null;
        }, 350);
    };

    const holdTimeoutRef = useRef<number | null>(null);
    const holdPointerIdRef = useRef<number | null>(null);
    const wordHeadingRef = useInitialFocus<HTMLHeadingElement>(isDecrypted ? 'decrypted' : null);

    const decryptNow = () => {
        if (isDecrypted) return;
        setIsDecrypted(true);
        if (onDecrypted) onDecrypted();
        if (onRoundComplete) onRoundComplete(frozenTimerRef.current);
        vibrate([50, 50, 200]);
    };

    const handlePointerDown = (e: React.PointerEvent) => {
        e.preventDefault();
        if (isDecrypted || holdPointerIdRef.current !== null) return;
        holdPointerIdRef.current = e.pointerId;
        setIsHoldingDecrypt(true);
        vibrate(15);

        if (holdTimeoutRef.current) clearTimeout(holdTimeoutRef.current);
        holdTimeoutRef.current = window.setTimeout(decryptNow, 1000);
    };

    const handlePointerUpOrLeave = (e: React.PointerEvent) => {
        e.preventDefault();
        // Solo el puntero que empezó el gesto lo cancela; un segundo
        // dedo no debe ni completar ni cancelar el descifrado.
        if (holdPointerIdRef.current !== null &&
            e.pointerId !== holdPointerIdRef.current) return;
        holdPointerIdRef.current = null;
        setIsHoldingDecrypt(false);
        if (holdTimeoutRef.current) {
            clearTimeout(holdTimeoutRef.current);
            holdTimeoutRef.current = null;
        }
    };

    // Reloj ambiental opcional con estado local (AmbientClock):
    // no dirige la partida ni re-renderiza esta vista cada segundo.

    const handleMenuClick = (e: React.MouseEvent | React.PointerEvent) => {
        e.preventDefault();
        // Tras revelar ya no hay nada que perder saliendo: Menú va
        // directo, sin confirmación. La confirmación «Salir sin
        // revelar» solo tiene sentido antes de descifrar.
        if (isDecrypted) {
            vibrate(20);
            onBack();
            return;
        }
        if (showMenuConfirm) {
            vibrate(50);
            onBack();
        } else {
            vibrate(20);
            setShowMenuConfirm(true);
            if (confirmTimeoutRef.current) clearTimeout(confirmTimeoutRef.current);
            confirmTimeoutRef.current = window.setTimeout(() => {
                setShowMenuConfirm(false);
            }, CONFIRM_WINDOW_MS);
        }
    };

    useEffect(() => {
        return () => {
            if (confirmTimeoutRef.current) clearTimeout(confirmTimeoutRef.current);
            if (holdTimeoutRef.current) clearTimeout(holdTimeoutRef.current);
        };
    }, []);

    // --- RENDER: PRE-REVEAL (DEBATE PHASE) ---
    if (!isDecrypted) {
        return (
            <div
                className="flex flex-col h-full items-center relative z-10 animate-in fade-in duration-700 overflow-y-auto overflow-x-hidden no-scrollbar"
                onPointerDownCapture={e => {
                    if (!clockRestEnabled) return;
                    if (clockRest.resting) {
                        // Primer toque en reposo: solo despierta. No
                        // pausa, no sale, no descifra.
                        e.preventDefault();
                        e.stopPropagation();
                        wakeFromRest();
                    } else {
                        clockRest.wake();
                    }
                }}
                onPointerUpCapture={scheduleSuppressClear}
                onKeyUpCapture={scheduleSuppressClear}
                onClickCapture={e => {
                    if (clockRest.resting || suppressNextClickRef.current) {
                        e.preventDefault();
                        e.stopPropagation();
                        suppressNextClickRef.current = false;
                        if (clockRest.resting) clockRest.wake();
                    }
                }}
                onKeyDownCapture={e => {
                    if (!clockRestEnabled) return;
                    if (clockRest.resting) {
                        e.preventDefault();
                        e.stopPropagation();
                        wakeFromRest();
                    } else {
                        clockRest.wake();
                    }
                }}
            >

                {/* RE-REVEAL MODAL — available during debate phase */}
                {showReReveal && (
                    <ReRevealModal
                        gameState={gameState}
                        theme={theme}
                        onClose={() => setShowReReveal(false)}
                    />
                )}

                {/* Reposo del reloj: velo de atenuado + aviso. El velo
                    no captura toques; el primer toque despierta en el
                    contenedor. TalkBack lo oye por el status.
                    Desvanecimiento suave (Jose, 2026-12-19): entrada
                    larga con in-out, despertar corto con ease-out
                    para sentirse inmediato sin golpe; el aviso
                    aparece cuando el velo ya casi ha caído. */}
                <div
                    aria-hidden="true"
                    className="fixed inset-0 z-40 pointer-events-none bg-black transition-opacity"
                    style={{
                        opacity: clockRest.resting ? 0.85 : 0,
                        transitionDuration: `${clockRest.resting ? CLOCK_REST_FADE_IN_MS : CLOCK_REST_FADE_OUT_MS}ms`,
                        transitionTimingFunction: clockRest.resting
                            ? 'var(--ev-ease-in-out)'
                            : 'var(--ev-ease-out)',
                    }}
                />
                <p
                    aria-hidden="true"
                    className="fixed inset-x-0 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-50 text-center text-xs font-semibold text-white/70 pointer-events-none transition-opacity"
                    style={{
                        opacity: clockRest.resting ? 1 : 0,
                        transitionDuration: `${clockRest.resting ? CLOCK_REST_HINT_FADE_IN_MS : CLOCK_REST_HINT_FADE_OUT_MS}ms`,
                        transitionDelay: clockRest.resting ? `${CLOCK_REST_HINT_DELAY_MS}ms` : '0ms',
                        transitionTimingFunction: 'var(--ev-ease-in-out)',
                    }}
                >
                    Toca para despertar
                </p>
                <span role="status" aria-live="polite" className="sr-only">
                    {clockRest.resting
                        ? 'Pantalla en reposo para cuidar la pantalla. Toca para despertar.'
                        : ''}
                </span>

                {/* Caja de recorte del desplazamiento anti-quemado:
                    el transform del hijo no debe expandir el área
                    de scroll. Sin ella, los pasos con y>0 empujaban
                    el contenido min-h-full 1-4 px fuera del
                    contenedor overflow-y-auto y Brave enseñaba la
                    scrollbar un minuto sí y otro no (Jose,
                    2026-12-19). overflow-clip recorta ese exceso
                    sin crear otro contenedor de scroll, y shrink-0
                    deja que la caja crezca si el contenido es más
                    alto que la pantalla, para que el scroll
                    genuino siga llegando a los controles. */}
                <div className="flex flex-col min-h-full w-full shrink-0 overflow-clip">
                <div
                    className={`flex flex-col flex-1 shrink-0 w-full items-center ${clockRest.resting ? 'ev-clock-rest' : ''}`}
                    style={{
                        transform: clockRest.resting
                            ? `translate(${clockRest.offset.x}px, ${clockRest.offset.y}px)`
                            : undefined,
                        // En reposo, deriva lenta anti-quemado; al
                        // despertar vuelve a su sitio con el fundido
                        // corto, sin quedarse desplazado segundos.
                        transition: `transform ${clockRest.resting ? CLOCK_REST_SHIFT_TRANSITION_MS : CLOCK_REST_FADE_OUT_MS}ms var(--ev-ease-in-out)`,
                    }}
                >

                <div className="flex-1 w-full flex flex-col items-center justify-center gap-6 sm:gap-10 px-4 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-6">
                    <div
                        ref={clockWrapRef}
                        className="relative z-50"
                        style={{
                            transform: clockRest.resting ? `translateY(${restClockShift}px)` : undefined,
                            transition: `transform ${clockRest.resting ? CLOCK_REST_FADE_IN_MS : CLOCK_REST_FADE_OUT_MS}ms var(--ev-ease-in-out)`,
                        }}
                    >
                    <AmbientClock
                        theme={theme}
                        pausedExternally={timerPaused}
                        onSeconds={seconds => { frozenTimerRef.current = seconds; }}
                        onPausedChange={handleClockPausedChange}
                        initialClock={debateClock}
                        onClockChange={onDebateClockChange}
                        resting={clockRest.resting}
                    />
                    </div>

                    {/* NUEVO DISEÑO MINIMALISTA TIPOGRÁFICO */}
                    <div className="relative w-full max-w-sm sm:max-w-md flex flex-col items-center justify-center animate-in zoom-in-95 fade-in duration-500 my-8 sm:my-12" style={restFadeStyle} aria-hidden={clockRest.resting || undefined}>
                        <p className="ev-eyebrow mb-3" style={{ color: readableAccent(theme) }}>
                            Puede empezar
                        </p>
                        {starterAnimationTheme(sanitizeStarterAnimation(settings.starterAnimation)) ? (
                            <StarterName
                                name={gameState.startingPlayer || "Nadie"}
                                tableNames={gameState.players.map(p => p.name)}
                                theme={theme}
                                variant={starterAnimationTheme(sanitizeStarterAnimation(settings.starterAnimation))!.id}
                            />
                        ) : (
                        <h2
                            className="text-5xl sm:text-6xl font-extrabold leading-tight tracking-tight text-center break-words w-full"
                            style={{
                                color: theme.text,
                                fontFamily: theme.font,
                                textShadow: `0 0 50px ${theme.accent}60, 0 4px 15px rgba(0,0,0,0.5)`
                            }}
                        >
                            {gameState.startingPlayer || "Nadie"}
                        </h2>
                        )}
                        {isParty && (
                            <div className="mt-6 inline-flex items-center gap-2 px-4 py-2 rounded-full border border-pink-500/30 bg-pink-500/10 animate-in zoom-in duration-300" style={{ color: alertTextColor(theme.text, 'party') }}>
                                <Beer size={14} />
                                <span className="text-xs font-black uppercase tracking-wider">Modo Fiesta</span>
                            </div>
                        )}
                    </div>

                    <div className="w-full max-w-xs sm:max-w-sm pb-[calc(1.5rem+env(safe-area-inset-bottom))]" style={restFadeStyle} aria-hidden={clockRest.resting || undefined}>
                        {/* Aura de «Descifrar» (Jose, 2026-12-24):
                            resplandor del acento del tema alrededor
                            del botón, idéntico siempre —no depende
                            de roles ni del reparto—. Va fuera del
                            botón (que recorta su interior) y detrás
                            de él, sin desplazar layout ni tapar el
                            anillo; el pulso es solo opacidad/escala
                            y se para en reposo, ligero y movimiento
                            reducido (ver .decrypt-aura). */}
                        <div className="relative">
                        <span
                            aria-hidden="true"
                            className={`decrypt-aura ${isHoldingDecrypt ? 'is-holding' : ''}`}
                            style={{ background: `radial-gradient(ellipse closest-side, ${theme.accent}59 0%, ${theme.accent}26 45%, transparent 72%)` }}
                        />
                        <button
                            type="button"
                            aria-label="Descifrar: mantén pulsado para revelar la palabra y los impostores, o pulsa Enter para revelarlos directamente"
                            onClick={e => { if (e.detail === 0) decryptNow(); }}
                            className="md-decrypt group relative z-10 w-full h-20 sm:h-24 rounded-3xl overflow-hidden touch-none select-none active:scale-[0.98] transition-transform"
                            onPointerDown={handlePointerDown}
                            onPointerUp={handlePointerUpOrLeave}
                            onPointerLeave={handlePointerUpOrLeave}
                            onPointerCancel={handlePointerUpOrLeave}
                            onKeyDown={e => {
                                if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
                                    e.preventDefault();
                                    decryptNow();
                                }
                            }}
                            onContextMenu={(e) => e.preventDefault()}
                        >
                            {/* Glassmorphic Background */}
                            <div 
                                className="md-decrypt-bg absolute inset-0 transition-all duration-300"
                                style={{
                                    backgroundColor: isHoldingDecrypt ? 'rgba(255, 255, 255, 0.05)' : 'rgba(255, 255, 255, 0.08)',
                                                              border: `1.5px solid ${isHoldingDecrypt ? theme.accent : theme.border}`,
                                    borderRadius: '24px',
                                    boxShadow: isHoldingDecrypt 
                                        ? `0 0 50px -10px ${theme.accent}40, inset 0 0 12px ${theme.accent}15`
                                        : '0 8px 32px -8px rgba(0,0,0,0.3)'
                                }}
                            />

                            {/* Contenido: huella con anillo de progreso
                                (elección de Jose, 2026-12-19). El anillo
                                se llena en el mismo segundo de hold que
                                descifra; si se suelta antes, se vacía
                                sin descifrar. Mismo gesto y acción. */}
                            <div className="relative z-10 h-full flex items-center px-5 sm:px-6">
                                <div className="relative flex items-center justify-center shrink-0" style={{ width: '3.5rem', height: '3.5rem' }}>
                                    <svg
                                        aria-hidden="true"
                                        className="absolute inset-0 -rotate-90"
                                        width="56" height="56" viewBox="0 0 56 56"
                                    >
                                        <circle cx="28" cy="28" r="25" fill="none" strokeWidth="3"
                                            style={{ stroke: theme.border }} />
                                        <circle
                                            className="md-decrypt-ring"
                                            cx="28" cy="28" r="25" fill="none" strokeWidth="3"
                                            strokeLinecap="round"
                                            strokeDasharray={2 * Math.PI * 25}
                                            style={{
                                                stroke: theme.accent,
                                                strokeDashoffset: isHoldingDecrypt ? 0 : 2 * Math.PI * 25,
                                                transition: isHoldingDecrypt
                                                    ? 'stroke-dashoffset 1000ms linear'
                                                    : 'stroke-dashoffset 300ms cubic-bezier(0.16, 1, 0.3, 1)',
                                            }}
                                        />
                                    </svg>
                                    <div
                                        className="md-decrypt-icon relative z-10 w-11 h-11 rounded-full flex items-center justify-center transition-colors duration-300"
                                        style={{
                                            backgroundColor: isHoldingDecrypt ? theme.accent : theme.cardBg,
                                            color: isHoldingDecrypt ? readableOn(theme.accent) : theme.text,
                                            border: `1px solid ${theme.border}`
                                        }}
                                    >
                                        <Fingerprint size={22} aria-hidden="true" />
                                    </div>
                                </div>

                                <div className="flex-1 ml-5 text-left">
                                    <span
                                        className="block font-black uppercase tracking-[0.25em] text-sm sm:text-base transition-all duration-300"
                                        style={{
                                            color: theme.text,
                                            textShadow: isHoldingDecrypt ? `0 0 15px ${theme.accent}50` : 'none'
                                        }}
                                    >
                                        {isHoldingDecrypt ? "Revelando…" : "Descifrar"}
                                    </span>
                                    <span
                                        className="block text-[11px] uppercase tracking-wider mt-0.5 font-semibold"
                                        style={{ color: theme.sub }}
                                    >
                                        {isHoldingDecrypt ? "Revelando el reparto…" : "Mantén pulsado para ver la palabra y los impostores"}
                                    </span>
                                </div>
                            </div>
                        </button>
                        </div>
                        <div className="mt-3 text-center transition-opacity duration-300" style={{ opacity: isHoldingDecrypt ? 0 : 1 }}>
                            <button
                                type="button"
                                onClick={handleMenuClick}
                                aria-label={showMenuConfirm
                                    ? 'Confirmar salida sin revelar la palabra ni los impostores'
                                    : 'Salir sin revelar'}
                                className="ev-btn ev-btn-ghost mt-4 border text-sm"
                                style={{
                                    borderColor: showMenuConfirm ? 'rgba(239,68,68,0.5)' : theme.border,
                                    color: showMenuConfirm ? alertTextColor(theme.text, 'error') : theme.sub,
                                    backgroundColor: showMenuConfirm ? 'rgba(239,68,68,0.12)' : 'transparent',
                                }}
                            >
                                {showMenuConfirm ? '¿Seguro? Salir sin revelar' : 'Salir sin revelar'}
                            </button>
                            {settings.allowReReveal && (
                                <button
                                    type="button"
                                    onClick={() => { setShowReReveal(true); vibrate(20); }}
                                    className="ev-btn ev-btn-ghost mt-3 border text-sm"
                                    style={{ borderColor: theme.border, color: theme.text, backgroundColor: theme.cardBg }}
                                    aria-label="Revisar una carta (permite ver cartas ajenas)"
                                >
                                    <Eye size={16} aria-hidden="true" style={{ color: readableAccent(theme) }} />
                                    Revisar una carta
                                </button>
                            )}
                        </div>
                    </div>
                </div>
                </div>
                </div>
            </div>
        );
    }

    // --- RENDER: RESULTS ---
    return (
        <div className="h-full flex flex-col">
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden no-scrollbar" tabIndex={0} role="region" aria-label="Resultados de la ronda" data-scroll-region>
        <div className="flex flex-col min-h-full w-full items-center p-6 pb-6 animate-in slide-in-from-bottom duration-700 relative z-10 pt-[calc(1.5rem+env(safe-area-inset-top))]">

            {/* 1. HERO SECTION: THE WORD */}
            <div className="w-full max-w-sm mb-10 mt-4 text-center relative group">
                <p style={{ color: theme.sub }} className="ev-eyebrow mb-3">
                    {isTroll ? "Ronda Troll (Pandora)" : "La palabra secreta era"}
                </p>
                <h1
                    ref={wordHeadingRef}
                    tabIndex={-1}
                    className="text-5xl md:text-6xl font-black uppercase break-words leading-[0.9] tracking-tight relative z-10 drop-shadow-2xl"
                    style={{ 
                        color: isTroll ? '#ef4444' : theme.text,
                        background: 'none',
                        WebkitBackgroundClip: isTroll ? 'none' : 'text',
                        WebkitTextFillColor: isTroll ? '#ef4444' : theme.text,
                    }}
                >
                    {isTroll ? (
                        <span>PANDORA</span>
                    ) : civilWord === '???' ? (
                        <span className="text-3xl normal-case">No se pudo recuperar la palabra</span>
                    ) : (
                        civilWord
                    )}
                </h1>
                {!isTroll && civilWord === '???' && (
                    <p className="text-sm mt-4 leading-relaxed" style={{ color: theme.sub }}>
                        Algo falló al guardar esta ronda. Sal por Menú y vuelve a empezar desde la sala.
                    </p>
                )}
                {!isTroll && (
                    <div className="h-1 w-12 mx-auto mt-6 rounded-full opacity-50" style={{ backgroundColor: theme.accent }} />
                )}
            </div>

            {/* 2. IMPOSTORS REVEAL */}
            <div className="w-full max-w-sm mb-8">
                <div className="flex items-center gap-3 mb-4">
                    <Ghost size={16} style={{ color: readableAccent(theme) }} className="opacity-70" />
                    <span className="ev-eyebrow" style={{ color: theme.sub }}>
                        {impostors.length === 0
                            ? 'Sin impostor esta ronda'
                            : impostors.length === 1 ? 'El Impostor era' : 'Los Impostores eran'}
                    </span>
                    <div className="h-px flex-1 opacity-20" style={{ backgroundColor: theme.border }} />
                </div>
                {impostors.length === 0 && (
                    <p className="text-sm leading-relaxed" style={{ color: theme.sub }}>
                        Todos erais civiles: la palabra era la misma para toda la mesa.
                    </p>
                )}
                <div className="space-y-3">
                    {impostors.map((imp, idx) => {
                        const color = playerColor(imp, gameState.gameData.findIndex(p => p.id === imp.id), theme);
                        return (
                            <div
                                key={imp.id}
                                className="flex items-center gap-4 p-4 rounded-2xl border animate-in slide-in-from-left duration-500"
                                style={{
                                    animationDelay: `${idx * 100}ms`,
                                    backgroundColor: `${color}10`,
                                    borderColor: `${color}40`
                                }}
                            >
                                <div className="w-11 h-11 rounded-full flex items-center justify-center" style={{ backgroundColor: `${color}20` }}>
                                    <Ghost size={18} style={{ color }} />
                                </div>
                                <div className="flex-1">
                                    <p className="text-base font-black" style={{ color: theme.text }}>{imp.name}</p>
                                    <p className="text-[10px] font-mono uppercase" style={{ color: theme.sub }}>
                                        {impostorHintLabel(imp.word)}
                                    </p>
                                </div>
                                <div
                                    className="w-2.5 h-2.5 rounded-full"
                                    style={{ backgroundColor: color, boxShadow: `0 0 12px ${color}` }}
                                />
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* RESUMEN DEL REPARTO, plegado tras los impostores */}
            <div
                className="w-full max-w-sm border rounded-3xl mb-6 overflow-hidden"
                style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
            >
                <button
                    type="button"
                    aria-expanded={summaryOpen}
                    onClick={() => setSummaryOpen(open => !open)}
                    className="w-full flex items-center gap-2 p-5 min-h-[52px] text-left"
                >
                    <Compass size={16} style={{ color: readableAccent(theme) }} />
                    <span className="ev-eyebrow flex-1" style={{ color: theme.sub }}>Resumen del reparto</span>
                    <ChevronDown
                        size={18}
                        aria-hidden="true"
                        style={{ color: theme.text, transform: summaryOpen ? 'rotate(180deg)' : 'none', transition: 'transform 200ms ease' }}
                    />
                </button>
                {summaryOpen && (
                <div className="px-5 pb-5">

                <div className="grid grid-cols-2 gap-3 mb-4">
                    <div className="rounded-xl p-3 border" style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}>
                        <span className="ev-eyebrow block mb-1" style={{ color: theme.sub }}>Categoría</span>
                        <span className="text-xs font-black break-words block" style={{ color: theme.text }}>
                            {lastLog.category ? categoryDisplayName(lastLog.category) : 'Aleatoria'}
                        </span>
                    </div>
                    <div className="rounded-xl p-3 border" style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}>
                        <span className="ev-eyebrow block mb-1" style={{ color: theme.sub }}>Reloj ambiental</span>
                        <span className="text-xs font-black block" style={{ color: theme.text }}>
                            {formatTime(frozenTimerRef.current)}
                        </span>
                    </div>
                    <div className="rounded-xl p-3 border col-span-2 flex items-center justify-between" style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}>
                        <div>
                            <span className="ev-eyebrow block mb-1" style={{ color: theme.sub }}>Iniciador sugerido (opcional)</span>
                            <span className="text-xs font-black block" style={{ color: theme.text }}>
                                {gameState.startingPlayer ? gameState.startingPlayer : 'Nadie'}
                            </span>
                        </div>
                        <span className="text-lg opacity-80">🗣️</span>
                    </div>
                </div>

                {activeProtocols.length > 0 && (
                    <div className="border-t pt-3" style={{ borderColor: theme.border }}>
                        <span className="ev-eyebrow block mb-2" style={{ color: theme.sub }}>Protocolos activos</span>
                        <div className="flex flex-wrap gap-1.5">
                            {activeProtocols.map((p, pIdx) => (
                                <div 
                                    key={pIdx} 
                                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-black uppercase tracking-wider border"
                                    style={{ 
                                        backgroundColor: `${theme.accent}10`, 
                                        borderColor: `${theme.accent}30`, 
                                        color: readableAccent(theme) 
                                    }}
                                >
                                    {p.icon}
                                    <span>{p.name}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                            </div>
                )}
            </div>

            {/* CATEGORY EXHAUSTION WARNING */}
            {lastLog.exhaustionWarning && lastLog.exhaustionWarning !== 'none' && !isTroll && (
                <div className={`w-full max-w-sm mb-6 p-3 rounded-xl border flex items-center gap-3 animate-in slide-in-from-top duration-500 ${
                    lastLog.exhaustionWarning === 'critical' ? 'bg-red-500/10 border-red-500/30' : 'bg-amber-500/10 border-amber-500/30'
                }`}>
                    <BatteryWarning size={18} className={lastLog.exhaustionWarning === 'critical' ? 'animate-pulse shrink-0' : 'shrink-0'} style={{ color: alertTextColor(theme.text, lastLog.exhaustionWarning === 'critical' ? 'error' : 'warning') }} />
                    <div className="flex-1 min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-wide" style={{ color: alertTextColor(theme.text, lastLog.exhaustionWarning === 'critical' ? 'error' : 'warning') }}>
                            {lastLog.exhaustionWarning === 'critical' ? 'CATEGORÍA AGOTADA' : 'RESERVAS BAJAS'}
                        </p>
                        <p className="text-[11px] leading-tight break-words" style={{ color: theme.text }}>
                            Has usado el {Math.round((lastLog.categoryExhaustionRate || 0) * 100)} % de palabras en «{lastLog.category ? categoryDisplayName(lastLog.category) : '—'}». Añade más categorías para mantener la variedad.
                        </p>
                    </div>
                </div>
            )}

            {/* TROLL EVENT BANNER */}
            {isTroll && (
                <div 
                    className="md-troll relative overflow-hidden rounded-2xl border-2 p-5 animate-in fade-in slide-in-from-top duration-700 w-full max-w-sm mb-6"
                    style={{
                        borderColor: theme.accent,
                        background: `linear-gradient(135deg, ${theme.accent}15, ${theme.cardBg})`,
                        backdropFilter: 'blur(20px)'
                    }}
                >
                    <div 
                        className="absolute inset-0 opacity-5 pointer-events-none"
                        style={{
                            backgroundImage: `repeating-linear-gradient(45deg, ${theme.accent}40, ${theme.accent}40 10px, transparent 10px, transparent 20px)`
                        }}
                    />
                    <div className="relative z-10">
                        <div className="flex items-center gap-3 mb-3">
                            <div className="text-3xl" style={{ filter: `drop-shadow(0 0 10px ${theme.accent})` }}>🎭</div>
                            <div>
                                <h3 className="text-lg font-black uppercase tracking-wider" style={{ color: readableAccent(theme), textShadow: `0 0 20px ${theme.accent}40` }}>
                                    Protocolo PANDORA
                                </h3>
                                <p className="text-[10px] font-mono uppercase tracking-widest" style={{ color: theme.sub }}>Evento especial activado</p>
                            </div>
                        </div>
                        {trollScenario && (
                            <p className="text-sm leading-relaxed" style={{ color: theme.text }}>
                                {trollScenario === 'espejo_total'
                                    ? 'Espejo Total: todos erais impostores.'
                                    : trollScenario === 'civil_solitario'
                                        ? 'Civil Solitario: solo había un civil; el resto, impostores.'
                                        : 'Falsa Alarma: todos erais civiles, sin impostor.'}
                            </p>
                        )}
                    </div>
                </div>
            )}

            {/* 3. PLAYER STATS TABLE */}
            <div className="w-full max-w-sm mb-8">
                <div className="flex items-center gap-3 mb-4">
                    <Clock size={16} style={{ color: readableAccent(theme) }} className="opacity-70" />
                    <span className="ev-eyebrow" style={{ color: theme.sub }}>Tiempos de carta</span>
                    <div className="h-px flex-1 opacity-20" style={{ backgroundColor: theme.border }} />
                </div>
                <p className="text-xs mb-3" style={{ color: theme.sub }}>
                    Tiempo mirando la carta · no incluye decisiones
                </p>
                <div
                    className="rounded-2xl border overflow-hidden"
                    style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
                >
                    {gameState.gameData.map((player, idx) => {
                        const suspicion = getSuspicionLevel(player.viewTime || 0);
                        const isImp = player.isImp;
                        const isExpanded = expandedPlayerId === player.id;
                        const key = statsKeyForName(player.name);
                        const vault = getVault(key, gameState.history.playerStats);
                        const totalSessions = vault.metrics.totalSessions;
                        const impostorSessions = Math.round(vault.metrics.impostorRatio * totalSessions);
                        const civilSessions = totalSessions - impostorSessions;
                        const civilStreak = vault.metrics.civilStreak;

                        const modifiers: { label: string; icon: React.ReactNode }[] = [];
                        if (player.isOracle) modifiers.push({ label: 'Oráculo', icon: <Eye size={10} /> });
                        if (player.isVanguardia) modifiers.push({ label: 'Vanguardia', icon: <Flame size={10} /> });
                        if (player.isArchitect) modifiers.push({ label: 'Arquitecto', icon: <FileText size={10} /> });
                        if (player.isAlcalde) modifiers.push({ label: 'Alcalde', icon: <Crown size={10} /> });
                        if (player.hasRejectedImpRole) modifiers.push({ label: 'Renuncia: rechazó el rol', icon: <AlertTriangle size={10} /> });
                        if (player.isWitness) modifiers.push({ label: 'Renuncia: transfirió (testigo)', icon: <AlertTriangle size={10} /> });
                        if (player.wasTransferred) modifiers.push({ label: 'Renuncia: recibió la transferencia', icon: <AlertTriangle size={10} /> });
                        if (player.isSiphoner) modifiers.push({ label: 'Sifonador', icon: <Network size={10} /> });
                        if (player.isSiphoned) modifiers.push({ label: 'Sifonado', icon: <Network size={10} /> });
                        if (player.prismaChoice) modifiers.push({
                            label: player.prismaChoice === 'overload' ? 'Prisma: Sobrecarga' : 'Prisma: Eclipse',
                            icon: <Sparkles size={10} />
                        });
                        if ((player.leakedPrismaHints?.length ?? 0) > 0) modifiers.push({ label: 'Recibió filtración Prisma', icon: <Sparkles size={10} /> });
                        if ((player.leakedSifonHints?.length ?? 0) > 0) modifiers.push({ label: 'Recibió filtración Sifón', icon: <Network size={10} /> });

                        return (
                            <div key={player.id}>
                                <button
                                    aria-expanded={isExpanded}
                                    aria-controls={`results-player-${player.id}`}
                                    onClick={() => setExpandedPlayerId(isExpanded ? null : player.id)}
                                    className={`w-full flex items-center gap-3 px-4 py-3.5 transition-colors ${
                                        idx < gameState.gameData.length - 1 ? 'border-b' : ''
                                    } ${isExpanded ? ' border-b-0' : ''}`}
                                    style={{ borderColor: withAlpha(theme.border, '50') }}
                                >
                                    <div aria-hidden="true" className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: theme.border }} />
                                    <div className="flex-1 text-left min-w-0">
                                        <span className="text-sm font-bold break-words" style={{ color: isImp ? readableAccent(theme) : theme.text }}>
                                            {player.name}
                                            {isImp && <span className="ml-2 text-[11px] font-black">(Impostor)</span>}
                                        </span>
                                        {getPlayerProgression && (
                                            <div className="mt-0.5">
                                                <ProgressionBadge
                                                    progression={getPlayerProgression(player.name)}
                                                    theme={theme}
                                                    compact
                                                />
                                            </div>
                                        )}
                                    </div>
                                    <span className="text-[10px] font-mono tabular-nums shrink-0" style={{ color: suspicion.color }}>
                                        {player.viewTime ? `${viewTimeSeconds(player.viewTime).toFixed(1).replace('.', ',')} s` : '—'}
                                    </span>
                                    <span className="text-[11px] font-black uppercase px-2 py-0.5 rounded-full shrink-0 border" style={{ color: suspicion.color, borderColor: theme.border }}>
                                        {suspicion.label}
                                    </span>
                                    <ChevronDown
                                        size={16}
                                        aria-hidden="true"
                                        className="shrink-0"
                                        style={{ color: theme.sub, transform: isExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 200ms ease' }}
                                    />
                                </button>
                                {isExpanded && (
                                    <div
                                        id={`results-player-${player.id}`}
                                        className="px-5 pb-5 pt-3 border-b animate-in slide-in-from-top-2 duration-300 space-y-4"
                                        style={{ 
                                            borderColor: withAlpha(theme.border, '50'),
                                            backgroundColor: theme.cardBg
                                        }}
                                    >
                                        {/* Round Info */}
                                        <div className="grid grid-cols-2 gap-2">
                                            <div className="rounded-xl p-2.5 border" style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}>
                                                <span className="ev-eyebrow block mb-0.5" style={{ color: theme.sub }}>Rol esta ronda</span>
                                                <span className="text-xs font-bold block" style={{ color: isImp ? readableAccent(theme) : theme.text }}>
                                                    {isImp ? '🕵️ Impostor' : '🛡️ Civil'}
                                                </span>
                                            </div>
                                            <div className="rounded-xl p-2.5 border" style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}>
                                                <span className="ev-eyebrow block mb-0.5" style={{ color: theme.sub }}>Palabra asignada</span>
                                                <span className="text-xs font-bold block break-words" style={{ color: theme.text }}>
                                                    {!isImp
                                                        ? (player.realWord || player.word || '—')
                                                        : player.word === RESTORED_HINT_UNKNOWN
                                                            ? 'No recuperada tras recargar'
                                                            : player.word ? player.word.replace(/^PISTAS?:\s*/i, 'Pista: ') : '—'}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Modifiers */}
                                        {modifiers.length > 0 && (
                                            <div className="space-y-1">
                                                <span className="ev-eyebrow block" style={{ color: theme.sub }}>Roles especiales</span>
                                                <div className="flex flex-wrap gap-1">
                                                    {modifiers.map((mod, mIdx) => (
                                                        <div 
                                                            key={mIdx}
                                                            className="flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-black uppercase tracking-wider"
                                                            style={{ color: theme.text }}
                                                        >
                                                            {mod.icon}
                                                            <span>{mod.label}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {/* Historical Stats */}
                                        <div className="space-y-2 border-t pt-3" style={{ borderColor: theme.border }}>
                                            <div className="flex items-center justify-between">
                                                <span className="ev-eyebrow" style={{ color: theme.sub }}>Historial de repartos</span>
                                                {civilStreak > 0 && (
                                                    <span className="ev-eyebrow tracking-wider bg-green-500/10 border border-green-500/20 px-1.5 py-0.5 rounded shrink-0" style={{ color: alertTextColor(theme.text, 'success') }}>
                                                        Racha Civil: {civilStreak}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="grid grid-cols-3 gap-2 text-center">
                                                <div className="rounded-xl py-2 border" style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}>
                                                    <span className="text-xs font-black block" style={{ color: theme.text }}>{totalSessions}{' '}</span>
                                                    <span className="ev-eyebrow block" style={{ color: theme.sub }}>Rondas</span>
                                                </div>
                                                <div className="rounded-xl py-2 border" style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}>
                                                    <span className="text-xs font-black block" style={{ color: theme.text }}>{civilSessions}{' '}</span>
                                                    <span className="ev-eyebrow block" style={{ color: theme.sub }}>Civil</span>
                                                </div>
                                                <div className="rounded-xl py-2 border" style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}>
                                                    <span className="text-xs font-black block" style={{ color: theme.text }}>{impostorSessions}{' '}</span>
                                                    <span className="ev-eyebrow block" style={{ color: theme.sub }}>Impostor</span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Sequence History */}
                                        {vault.sequenceAnalytics.roleSequence.length > 0 && (
                                            <div className="space-y-1.5">
                                                <span className="ev-eyebrow block" style={{ color: theme.sub }}>Roles recientes (últimos 8)</span>
                                                <div className="flex gap-1.5">
                                                    {vault.sequenceAnalytics.roleSequence.slice(0, 8).map((wasImp, sIdx) => (
                                                        <div 
                                                            key={sIdx}
                                                            className="w-5 h-5 rounded-md flex items-center justify-center text-[11px] font-black border transition-all"
                                                            style={{
                                                                backgroundColor: wasImp ? `${theme.accent}15` : 'rgba(16,185,129,0.1)',
                                                                borderColor: wasImp ? `${theme.accent}45` : 'rgba(16,185,129,0.3)',
                                                                color: wasImp ? readableAccent(theme) : alertTextColor(theme.text, 'success')
                                                            }}
                                                            title={wasImp ? 'Impostor' : 'Civil'}
                                                            role="img"
                                                            aria-label={wasImp ? 'Impostor' : 'Civil'}
                                                        >
                                                            <span aria-hidden="true">{wasImp ? 'I' : 'C'}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {/* View Profile Button */}
                                        {getPlayerProgression && (
                                            <button
                                                onClick={(e) => { e.stopPropagation(); setProfileViewPlayer(player.name); }}
                                                className="w-full mt-2 py-2 min-h-[44px] rounded-xl flex items-center justify-center gap-1.5 text-[10px] font-black uppercase tracking-wider border transition-all active:scale-[0.98]"
                                                style={{
                                                    backgroundColor: `${theme.accent}10`,
                                                    borderColor: `${theme.accent}30`,
                                                    color: readableAccent(theme)
                                                }}
                                            >
                                                Ver Perfil & Progresión
                                            </button>
                                        )}
                                    </div>
                                    
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>

            {showNightSummary && (
                <NightSummary
                    gameState={gameState}
                    theme={theme}
                    onClose={() => setShowNightSummary(false)}
                />
            )}

            {/* PLAYER PROFILE OVERLAY */}
            {profileViewPlayer && getPlayerProgression && (
                <PlayerProfileView
                    playerName={profileViewPlayer}
                    progression={getPlayerProgression(profileViewPlayer)}
                    vault={getVault(statsKeyForName(profileViewPlayer), gameState.history.playerStats)}
                    theme={theme}
                    onClose={() => setProfileViewPlayer(null)}
                />
            )}

        </div>
        </div>

        {/* FIXED BOTTOM NAV BAR */}
        <div
            className="shrink-0 flex items-center gap-2 px-3 py-2 border-t"
            style={{
                backgroundColor: theme.cardBg,
                borderColor: withAlpha(theme.border, '60'),
                paddingBottom: 'calc(0.5rem + env(safe-area-inset-bottom))'
            }}
        >
            <button
                onClick={onReplay}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 ev-inner font-extrabold text-sm transition-transform active:scale-[0.97] border min-h-[52px]"
                style={{
                    backgroundColor: theme.accent,
                    borderColor: theme.accent,
                    color: readableOn(theme.accent)
                }}
            >
                <RotateCcw size={15} />
                Otra ronda
            </button>

            <button
                onClick={() => setShowNightSummary(true)}
                className="flex items-center justify-center gap-2 px-3 py-2.5 ev-inner font-extrabold text-sm transition-transform active:scale-[0.97] border min-h-[52px]"
                style={{
                    backgroundColor: theme.cardBg,
                    borderColor: withAlpha(theme.border, '80'),
                    color: theme.sub
                }}
                aria-label="Resumen de la noche"
            >
                <Moon size={15} />
                Noche
            </button>

            <button
                onClick={handleMenuClick}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 ev-inner font-extrabold text-sm transition-transform active:scale-[0.97] border min-h-[52px]"
                style={{
                    backgroundColor: theme.cardBg,
                    borderColor: withAlpha(theme.border, '80'),
                    color: theme.sub
                }}
            >
                <Menu size={15} />
                Menú
            </button>
        </div>
        </div>
    );
};
