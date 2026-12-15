import React, { useEffect, useRef, useState } from 'react';
import { GamePlayer, ThemeConfig } from '../../types';
import { Check, AlertTriangle, Fingerprint, Smartphone, EyeOff } from 'lucide-react';
import { vibrate } from '../../utils/haptics';
import { readableOn, alertTextColor, readableAccent } from '../../utils/color';
import { useInitialFocus } from '../../hooks/useDialog';
import { useAutoHideOnBackground } from '../../hooks/useAutoHide';
import { CONFIRM_WINDOW_MS } from '../../utils/confirmWindow';

interface Props {
    oraclePlayerId: string;
    players: GamePlayer[];
    availableHints: string[];
    civilWord: string;
    theme: ThemeConfig;
    discreetMode?: boolean;
    onHintSelected: (selectedHint: string) => void;
    /** Abandonar la ronda sin confirmar estadísticas. */
    onAbandonRound?: () => void;
}

const GATE_HOLD_MS = 700;

export const OracleSelectionView: React.FC<Props> = ({
    oraclePlayerId,
    players,
    availableHints,
    civilWord,
    theme,
    discreetMode = true,
    onHintSelected,
    onAbandonRound
}) => {
    const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
    const selectedHint = selectedIndex === null ? null : availableHints[selectedIndex];
    // Puerta neutra: hasta que quien recibe el móvil mantiene pulsado,
    // no se monta ni el rol, ni la palabra, ni las pistas. Antes esta
    // pantalla aparecía directamente con todo visible para la mesa.
    // «Ocultar» vuelve a esta puerta sin perder la pista elegida.
    const [gateOpen, setGateOpen] = useState(false);
    const [isHoldingGate, setIsHoldingGate] = useState(false);
    const [holdProgress, setHoldProgress] = useState(0);
    const [confirmAbandon, setConfirmAbandon] = useState(false);
    useEffect(() => {
        if (!confirmAbandon) return;
        const t = window.setTimeout(() => setConfirmAbandon(false), CONFIRM_WINDOW_MS);
        return () => clearTimeout(t);
    }, [confirmAbandon]);
    const gateTimerRef = useRef<number | null>(null);
    const holdIntervalRef = useRef<number | null>(null);
    // Foco inicial neutro al abrir la puerta: el título dice «eres
    // el Oráculo» y el lector lo leería en voz alta sin gesto del
    // dueño; queda como siguiente parada al deslizar.
    const shellRef = useInitialFocus<HTMLDivElement>(gateOpen ? 'open' : null);
    const oraclePlayer = players.find(p => p.id === oraclePlayerId);

    // Segundo plano con la puerta abierta (palabra y pistas en
    // pantalla): se cierra sola, conservando la pista elegida,
    // igual que con «Ocultar» manual.
    useAutoHideOnBackground(gateOpen || isHoldingGate, () => {
        if (gateTimerRef.current) {
            clearTimeout(gateTimerRef.current);
            gateTimerRef.current = null;
        }
        if (holdIntervalRef.current) {
            clearInterval(holdIntervalRef.current);
            holdIntervalRef.current = null;
        }
        setIsHoldingGate(false);
        setHoldProgress(0);
        setGateOpen(false);
    });

    useEffect(() => () => {
        if (gateTimerRef.current) clearTimeout(gateTimerRef.current);
        if (holdIntervalRef.current) clearInterval(holdIntervalRef.current);
    }, []);

    const abandonButton = onAbandonRound ? (
        <button
            type="button"
            onClick={() => {
                if (confirmAbandon) onAbandonRound();
                else setConfirmAbandon(true);
            }}
            className="ev-btn ev-btn-ghost min-h-[44px] px-4 border text-xs mt-4"
            style={{
                borderColor: confirmAbandon ? alertTextColor(theme.text, 'error') : theme.border,
                color: confirmAbandon ? alertTextColor(theme.text, 'error') : theme.text,
                backgroundColor: theme.cardBg,
            }}
        >
            {confirmAbandon ? 'Pulsa otra vez para abandonar la ronda' : 'Abandonar ronda'}
        </button>
    ) : null;

    // Estado vacío: sin jugador Oráculo no hay decisión que tomar;
    // error neutro con salida, nunca pantalla en blanco.
    if (!oraclePlayer) {
        return (
            <div className="flex flex-col h-full items-center justify-center p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] relative z-10 text-center">
                <p className="ev-section-title" style={{ color: theme.text }}>
                    No se pudo preparar esta carta
                </p>
                <p className="text-sm mt-2 max-w-xs leading-relaxed" style={{ color: theme.sub }}>
                    Algo falló al repartir. Abandona la ronda y vuelve a empezar desde la sala.
                </p>
                {abandonButton}
            </div>
        );
    }

    const clearHold = () => {
        if (gateTimerRef.current) {
            clearTimeout(gateTimerRef.current);
            gateTimerRef.current = null;
        }
        if (holdIntervalRef.current) {
            clearInterval(holdIntervalRef.current);
            holdIntervalRef.current = null;
        }
    };
    const startGateHold = () => {
        if (gateOpen) return;
        setIsHoldingGate(true);
        clearHold();
        const startedAt = Date.now();
        holdIntervalRef.current = window.setInterval(() => {
            setHoldProgress(Math.min(100, ((Date.now() - startedAt) / GATE_HOLD_MS) * 100));
        }, 50);
        gateTimerRef.current = window.setTimeout(() => {
            clearHold();
            setHoldProgress(0);
            setGateOpen(true);
            setIsHoldingGate(false);
            vibrate(40);
        }, GATE_HOLD_MS);
    };
    const endGateHold = () => {
        setIsHoldingGate(false);
        setHoldProgress(0);
        clearHold();
    };

    if (!gateOpen) {
        return (
            <div className="flex flex-col h-full items-center justify-center p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] relative z-10 animate-in fade-in duration-500 overflow-y-auto overflow-x-hidden">
                <Smartphone size={64} strokeWidth={1} style={{ color: readableAccent(theme) }} className="mb-8 -rotate-6" />
                <p className="ev-eyebrow mb-3" style={{ color: theme.sub }}>
                    Pasa el móvil a
                </p>
                <h1
                    className="font-extrabold text-center break-words mb-12 leading-tight max-w-full"
                    style={{ color: theme.text, fontSize: 'clamp(1.75rem, 10vw, 2.5rem)' }}
                >
                    {oraclePlayer.name}
                </h1>
                <button
                    type="button"
                    aria-label={`Mantén pulsado para abrir tu carta, ${oraclePlayer.name}, o pulsa Enter para abrirla directamente`}
                    aria-pressed={isHoldingGate}
                    onClick={e => { if (e.detail === 0 && !gateOpen) { setGateOpen(true); vibrate(40); } }}
                    onPointerDown={startGateHold}
                    onPointerUp={endGateHold}
                    onPointerLeave={endGateHold}
                    onPointerCancel={endGateHold}
                    onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); setGateOpen(true); vibrate(40); } }}
                    onKeyUp={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); endGateHold(); } }}
                    className={`w-24 h-24 rounded-full border-4 flex items-center justify-center transition-all duration-300 ${isHoldingGate ? 'scale-90' : ''}`}
                    style={{ borderColor: isHoldingGate ? theme.accent : theme.border, backgroundColor: theme.cardBg }}
                >
                    <Fingerprint size={40} style={{ color: theme.text }} className={isHoldingGate ? 'opacity-100' : 'opacity-60'} />
                </button>
                <div
                    role="progressbar"
                    aria-label="Progreso para abrir la carta"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(holdProgress)}
                    className="w-40 h-1.5 rounded-full overflow-hidden mt-5"
                    style={{ backgroundColor: theme.border }}
                >
                    <div
                        className="h-full rounded-full"
                        style={{ width: `${holdProgress}%`, backgroundColor: theme.accent }}
                    />
                </div>
                <p className="mt-3 text-xs font-bold" style={{ color: theme.text }}>
                    {isHoldingGate ? 'Sigue manteniendo…' : 'Mantén pulsado para ver tu carta'}
                </p>
                {abandonButton}
            </div>
        );
    }

    return (
        <div
            ref={shellRef}
            tabIndex={-1}
            role="group"
            aria-label={`Carta privada de ${oraclePlayer.name}`}
            className="flex flex-col h-full items-center px-6 pt-[calc(1rem+env(safe-area-inset-top))] overflow-y-auto overflow-x-hidden relative z-10 animate-in fade-in duration-500"
        >
            <div className="w-full max-w-sm flex items-center justify-between gap-3">
                <h1
                    className="text-lg font-extrabold leading-snug break-words min-w-0"
                    style={{ color: theme.text }}
                >
                    {oraclePlayer.name} · eres el Oráculo y eliges la pista del impostor
                </h1>
                <button
                    type="button"
                    onClick={() => setGateOpen(false)}
                    className="ev-btn ev-btn-ghost min-h-[44px] px-3 border text-xs shrink-0"
                    style={{ borderColor: theme.border, color: theme.text, backgroundColor: theme.cardBg }}
                >
                    <EyeOff size={14} aria-hidden="true" /> Ocultar
                </button>
            </div>

            <div
                className="ev-inner w-full max-w-sm mt-4 p-4 border text-center"
                style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
            >
                <p className="ev-eyebrow mb-1" style={{ color: theme.sub }}>La palabra civil es</p>
                <p className="text-2xl font-extrabold break-words" style={{ color: theme.text }}>{civilWord}</p>
            </div>

            {availableHints.length > 0 && (
            <div
                className="ev-inner w-full max-w-sm mt-3 p-4 border flex items-start gap-3"
                style={{
                    backgroundColor: theme.cardBg,
                    borderColor: discreetMode ? theme.border : 'rgba(245,158,11,0.4)',
                }}
            >
                <AlertTriangle size={16} className="shrink-0 mt-0.5" style={{ color: discreetMode ? theme.text : alertTextColor(theme.text, 'warning') }} />
                <p className="text-xs leading-relaxed" style={{ color: theme.text }}>
                    Elige la pista que recibirán los impostores.{' '}
                    <span className="font-bold">Sabrán que su pista fue elegida manualmente.</span>
                </p>
            </div>
            )}

            <div role="group" aria-label="Pistas candidatas" className="w-full max-w-sm flex-1 flex flex-col justify-center gap-3 my-4">
                {availableHints.length === 0 && (
                    <p className="text-sm text-center leading-relaxed" style={{ color: theme.sub }}>
                        Esta categoría no tiene pistas: los impostores jugarán sin pista.
                    </p>
                )}
                {availableHints.map((hint, idx) => {
                    const selected = selectedIndex === idx;
                    return (
                        <button
                            key={idx}
                            type="button"
                            onClick={() => setSelectedIndex(idx)}
                            aria-pressed={selected}
                            className={`ev-inner ev-pressable w-full p-5 border text-left ${selected ? 'ev-selected' : ''}`}
                            style={{
                                '--ev-ring': theme.accent,
                                backgroundColor: theme.cardBg,
                                borderWidth: selected ? '2px' : '1px',
                                borderColor: selected ? theme.accent : theme.border,
                            } as React.CSSProperties}
                        >
                            <span className="flex items-center justify-between gap-3">
                                <span className="text-sm font-bold break-words min-w-0" style={{ color: theme.text }}>
                                    {hint}
                                </span>
                                {selected ? (
                                    <span
                                        aria-hidden="true"
                                        className="w-6 h-6 shrink-0 rounded-full flex items-center justify-center"
                                        style={{ backgroundColor: theme.accent }}
                                    >
                                        <Check size={14} strokeWidth={3.5} style={{ color: readableOn(theme.accent) }} />
                                    </span>
                                ) : (
                                    <Fingerprint size={18} aria-hidden="true" className="shrink-0" style={{ color: theme.sub }} />
                                )}
                            </span>
                        </button>
                    );
                })}
            </div>

            <div
                className="ev-action-bar w-full max-w-sm mt-auto border-t"
                style={{ background: theme.bg, borderColor: theme.border }}
            >
                <button
                    type="button"
                    disabled={availableHints.length > 0 && !selectedHint}
                    onClick={() => onHintSelected(selectedHint ?? 'Sin pista en esta categoría')}
                    className="ev-btn ev-btn-primary w-full min-h-[56px] text-base"
                    style={{
                        backgroundColor: theme.accent,
                        color: readableOn(theme.accent),
                    }}
                >
                    {availableHints.length === 0 ? 'Continuar sin pista' : selectedHint ? 'Confirmar y pasar el móvil' : 'Elige una pista'}
                </button>
                <div className="flex justify-center">{abandonButton}</div>
            </div>
        </div>
    );
};
