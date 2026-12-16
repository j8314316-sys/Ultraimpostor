import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { GameState, ThemeConfig } from '../types';
import {
    deriveNightRecords,
    nightSummaryShareText,
    summarizeNight,
} from '../utils/nightSummary';
import { Moon, X, Eye, EyeOff, Copy, Check, AlertTriangle } from 'lucide-react';
import { useDialogA11y, useInlineAlertDialog } from '../hooks/useDialog';
import { readableOn, alertTextColor, readableAccent } from '../utils/color';

interface Props {
    gameState: GameState;
    theme: ThemeConfig;
    onClose: () => void;
    /** Última ronda confirmada pero no descifrada: fuera del resumen. */
    excludeRoundId?: string | null;
}

const formatTime = (timestamp: number): string =>
    new Date(timestamp).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

/**
 * Resumen de la noche (Fase 3): rondas repartidas, categorías y
 * protocolos vividos, sin resultados. Palabras e impostores solo tras
 * confirmación explícita anti-spoiler, y nunca de una ronda en curso
 * sin confirmar.
 */
export const NightSummary: React.FC<Props> = ({ gameState, theme, onClose, excludeRoundId }) => {
    const [spoilersConfirmed, setSpoilersConfirmed] = useState(false);
    const [askingSpoilers, setAskingSpoilers] = useState(false);
    // Estado de copia por botón: éxito o error visible, anunciado con aria-live.
    const [copyState, setCopyState] = useState<Record<'plain' | 'spoilers', 'idle' | 'copied' | 'error'>>({
        plain: 'idle',
        spoilers: 'idle',
    });
    const copyTimeoutsRef = useRef<number[]>([]);
    useEffect(() => () => {
        copyTimeoutsRef.current.forEach(timeout => clearTimeout(timeout));
    }, []);
    const dialogRef = useDialogA11y(true, onClose);
    const spoilerTriggerRef = useRef<HTMLButtonElement | null>(null);
    const spoilerAlert = useInlineAlertDialog(
        askingSpoilers && !spoilersConfirmed,
        () => setAskingSpoilers(false),
        spoilerTriggerRef
    );
    const spoilerTitleId = useId();
    const spoilerDescId = useId();

    const pendingUnconfirmedId = gameState.pendingRound && !gameState.pendingRound.confirmed
        ? gameState.pendingRound.id
        : excludeRoundId ?? null;

    const { summary, legacyRounds } = useMemo(() => {
        const derived = deriveNightRecords(gameState.history);
        return {
            summary: summarizeNight(derived.records, {
                revealSpoilers: spoilersConfirmed,
                excludeRoundId: pendingUnconfirmedId,
                totalRounds: derived.totalRounds,
            }),
            legacyRounds: derived.legacyRounds,
        };
    }, [gameState.history, spoilersConfirmed, pendingUnconfirmedId]);

    const handleCopy = async (includeSpoilers: boolean) => {
        const key = includeSpoilers ? 'spoilers' : 'plain';
        const text = nightSummaryShareText(summary, { includeSpoilers });
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                // Fallback sin Clipboard API (contextos no seguros).
                const area = document.createElement('textarea');
                area.value = text;
                area.style.position = 'fixed';
                area.style.opacity = '0';
                document.body.appendChild(area);
                area.select();
                const copied = document.execCommand('copy');
                area.remove();
                if (!copied) throw new Error('copy failed');
            }
            setCopyState(prev => ({ ...prev, [key]: 'copied' }));
        } catch {
            setCopyState(prev => ({ ...prev, [key]: 'error' }));
        }
        const timeout = window.setTimeout(() => {
            setCopyState(prev => ({ ...prev, [key]: 'idle' }));
        }, 3000);
        copyTimeoutsRef.current.push(timeout);
    };

    return (
        <div
            ref={dialogRef}
            className="fixed inset-0 z-[220] flex items-end sm:items-center justify-center p-0 sm:p-6"
            style={{ backgroundColor: 'rgba(0,0,0,0.88)' }}
            role="dialog"
            aria-modal="true"
            aria-label="Resumen de la noche"
        >
            <div
                className="md-sheet-handle w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border animate-in slide-in-from-bottom duration-300"
                style={{ backgroundColor: theme.cardBg, borderColor: theme.border, color: theme.text }}
            >
              <div className="overflow-y-auto no-scrollbar p-5 pb-2">
                <div className="flex items-start justify-between gap-3 mb-1">
                    <h2 tabIndex={-1} data-dialog-initial className="ev-section-title flex items-center gap-2">
                        <Moon size={20} style={{ color: readableAccent(theme) }} />
                        Resumen de la noche
                    </h2>
                    <button
                        onClick={onClose}
                        aria-label="Cerrar resumen"
                        className="w-11 h-11 shrink-0 flex items-center justify-center rounded-full border active:scale-95 transition-transform"
                        style={{ borderColor: theme.border, color: theme.sub }}
                    >
                        <X size={16} />
                    </button>
                </div>
                <p className="text-[11px] mb-4" style={{ color: theme.sub }}>
                    Lo que se ha repartido esta noche. Sin ganadores: eso lo sabéis vosotros, en la mesa.
                </p>

                {summary.totalRounds === 0 ? (
                    <div className="text-center py-8 space-y-2">
                        <p className="text-sm font-black">Aún no hay rondas repartidas esta noche.</p>
                        <p className="text-[11px]" style={{ color: theme.sub }}>
                            {legacyRounds > 0
                                ? `Hay ${legacyRounds} ronda${legacyRounds === 1 ? '' : 's'} de antes de esta noche en el historial, pero no se mezclan aquí.`
                                : 'Cuando completemos el primer revelado, aparecerá aquí.'}
                        </p>
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-3 gap-2 mb-4 text-center">
                            <div className="rounded-2xl border p-3" style={{ borderColor: theme.border }}>
                                <p className="text-xl font-black">{summary.totalRounds}{' '}</p>
                                <p className="ev-eyebrow" style={{ color: theme.sub }}>Rondas</p>
                            </div>
                            <div className="rounded-2xl border p-3" style={{ borderColor: theme.border }}>
                                <p className="text-xl font-black">{summary.categories.length}{' '}</p>
                                <p className="ev-eyebrow" style={{ color: theme.sub }}>Categorías</p>
                            </div>
                            <div className="rounded-2xl border p-3" style={{ borderColor: theme.border }}>
                                <p className="text-xl font-black">{summary.protocols.length}{' '}</p>
                                <p className="ev-eyebrow" style={{ color: theme.sub }}>Protocolos</p>
                            </div>
                        </div>

                        {summary.shownRounds < summary.totalRounds && (
                            <p className="text-[10px] font-mono mb-3" style={{ color: theme.sub }}>
                                Detalle y conteos de categorías/protocolos de {summary.shownRounds === 1 ? 'la última ronda' : `las últimas ${summary.shownRounds} rondas`}; el total es {summary.totalRounds}.
                            </p>
                        )}
                        {summary.startedAt && summary.endedAt && (
                            <p className="text-[10px] font-mono mb-3" style={{ color: theme.sub }}>
                                De {formatTime(summary.startedAt)} a {formatTime(summary.endedAt)}
                                {legacyRounds > 0 ? ` · ${legacyRounds} ronda${legacyRounds === 1 ? '' : 's'} anterior${legacyRounds === 1 ? '' : 'es'} no incluida${legacyRounds === 1 ? '' : 's'}` : ''}
                            </p>
                        )}

                        {summary.categories.length > 0 && (
                            <div className="mb-3">
                                <h3 className="ev-eyebrow mb-1.5" style={{ color: theme.sub }}>
                                    Categorías vividas
                                </h3>
                                <div className="flex flex-wrap gap-1.5">
                                    {summary.categories.map(category => (
                                        <span
                                            key={category.name}
                                            className="text-[10px] font-bold px-2 py-1 rounded-full border break-words max-w-full"
                                            style={{ borderColor: theme.border }}
                                        >
                                            {category.name} ×{category.count}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                        {summary.protocols.length > 0 && (
                            <div className="mb-4">
                                <h3 className="ev-eyebrow mb-1.5" style={{ color: theme.sub }}>
                                    Protocolos vividos
                                </h3>
                                <div className="flex flex-wrap gap-1.5">
                                    {summary.protocols.map(protocol => (
                                        <span
                                            key={protocol.id}
                                            className="text-[10px] font-bold px-2 py-1 rounded-full"
                                            style={{ backgroundColor: `${theme.accent}18`, color: readableAccent(theme) }}
                                        >
                                            {protocol.label} ×{protocol.count}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                        <ul className="space-y-2 mb-4">
                            {summary.rounds.map(round => (
                                <li
                                    key={round.id}
                                    className="rounded-2xl border p-3"
                                    style={{ borderColor: theme.border }}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-black min-w-0 break-words">
                                            Ronda {round.round} · {round.categoryName}
                                            {round.isTroll ? ' · Pandora' : ''}
                                        </span>
                                        <span className="text-[11px] font-mono shrink-0" style={{ color: theme.sub }}>
                                            {formatTime(round.timestamp)}
                                        </span>
                                    </div>
                                    {round.protocols.length > 0 && (
                                        <p className="text-[10px] mt-0.5 break-words" style={{ color: theme.sub }}>
                                            {round.protocols.join(' · ')}
                                        </p>
                                    )}
                                    {spoilersConfirmed && round.word && (
                                        <p className="text-[11px] mt-1.5 break-words">
                                            Palabra: <strong>«{round.word}»</strong>
                                            {' · '}{(round.impostors?.length ?? 0) === 0
                                                ? <strong>sin impostor</strong>
                                                : <>Impostor{(round.impostors?.length ?? 0) > 1 ? 'es' : ''}:{' '}
                                                    <strong>{(round.impostors || []).join(', ')}</strong></>}
                                        </p>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </>
                )}

              </div>
              {/* Pie fijo con las acciones: siempre alcanzable sin
                  recorrer todas las rondas. */}
              {summary.totalRounds > 0 && (
              <div
                className="ev-action-bar shrink-0 border-t px-5 pt-3"
                style={{ background: theme.bg, borderColor: theme.border }}
              >
                {summary.totalRounds > 0 && !spoilersConfirmed && !askingSpoilers && (
                    <button
                        ref={spoilerTriggerRef}
                        onClick={() => setAskingSpoilers(true)}
                        className="w-full flex items-center justify-center gap-2 py-3 ev-inner border text-sm font-extrabold active:scale-95 transition-transform min-h-[52px] mb-2"
                        style={{ borderColor: theme.border, color: theme.text }}
                    >
                        <Eye size={15} /> Ver palabras e impostores
                    </button>
                )}

                {askingSpoilers && !spoilersConfirmed && (
                    <div
                        ref={spoilerAlert.panelRef}
                        data-inline-alert
                        onKeyDown={spoilerAlert.onKeyDown}
                        className="rounded-2xl border border-amber-500/50 bg-amber-500/10 p-4 mb-2 animate-in fade-in duration-300"
                        role="alertdialog"
                        aria-labelledby={spoilerTitleId}
                        aria-describedby={spoilerDescId}
                    >
                        <p id={spoilerTitleId} className="text-xs font-black flex items-center gap-2" style={{ color: alertTextColor(theme.text, 'warning') }}>
                            <AlertTriangle size={15} /> Esto enseña palabras e impostores
                        </p>
                        <p id={spoilerDescId} className="text-[11px] mt-1" style={{ color: theme.text }}>
                            Solo de rondas ya repartidas y confirmadas. Si alguien sigue jugando una ronda en curso, no la enseñes todavía.
                        </p>
                        <div className="flex gap-2 mt-3">
                            <button
                                onClick={() => spoilerAlert.close(() => { setSpoilersConfirmed(true); setAskingSpoilers(false); })}
                                className="flex-1 py-2.5 ev-inner bg-amber-500 text-black text-sm font-extrabold active:scale-95 transition-transform min-h-[52px]"
                            >
                                Enseñar
                            </button>
                            <button
                                data-alert-cancel
                                onClick={() => spoilerAlert.close(() => setAskingSpoilers(false))}
                                className="flex-1 py-2.5 ev-inner border border-amber-500/50 text-sm font-extrabold active:scale-95 transition-transform min-h-[52px]"
                                style={{ color: alertTextColor(theme.text, 'warning') }}
                            >
                                Mejor no
                            </button>
                        </div>
                    </div>
                )}

                {spoilersConfirmed && (
                    <button
                        ref={spoilerTriggerRef}
                        onClick={() => setSpoilersConfirmed(false)}
                        className="w-full flex items-center justify-center gap-2 py-3 ev-inner border text-sm font-extrabold active:scale-95 transition-transform min-h-[52px] mb-2"
                        style={{ borderColor: theme.border, color: theme.text }}
                    >
                        <EyeOff size={15} /> Ocultar palabras e impostores
                    </button>
                )}

                {summary.totalRounds > 0 && (
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => handleCopy(false)}
                            aria-live="polite"
                            className="flex-1 flex items-center justify-center gap-2 py-3 ev-inner text-sm font-extrabold active:scale-95 transition-transform min-h-[52px]"
                            style={{ backgroundColor: copyState.plain === 'error' ? '#dc2626' : theme.accent, color: readableOn(copyState.plain === 'error' ? '#dc2626' : theme.accent) }}
                        >
                            {copyState.plain === 'copied'
                                ? <Check size={15} strokeWidth={3} aria-hidden="true" />
                                : copyState.plain === 'error'
                                    ? <AlertTriangle size={15} aria-hidden="true" />
                                    : <Copy size={15} aria-hidden="true" />}
                            {copyState.plain === 'copied'
                                ? 'Copiado'
                                : copyState.plain === 'error'
                                    ? 'No se pudo copiar'
                                    : 'Copiar resumen sin destripes'}
                        </button>
                        {spoilersConfirmed && (
                            <button
                                type="button"
                                onClick={() => handleCopy(true)}
                                aria-live="polite"
                                className={`flex-1 flex items-center justify-center gap-2 py-3 ev-inner border text-sm font-extrabold active:scale-95 transition-transform min-h-[52px] ${
                                    copyState.spoilers === 'error'
                                        ? 'border-red-500/70 bg-red-500/10'
                                        : 'border-amber-500/60'
                                }`}
                                style={{ color: alertTextColor(theme.text, copyState.spoilers === 'error' ? 'error' : 'warning') }}
                            >
                                {copyState.spoilers === 'copied'
                                    ? <Check size={15} strokeWidth={3} aria-hidden="true" />
                                    : copyState.spoilers === 'error'
                                        ? <AlertTriangle size={15} aria-hidden="true" />
                                        : <Copy size={15} aria-hidden="true" />}
                                {copyState.spoilers === 'copied'
                                    ? 'Copiado'
                                    : copyState.spoilers === 'error'
                                        ? 'No se pudo copiar'
                                        : 'Copiar con destripes'}
                            </button>
                        )}
                    </div>
                )}
                {(copyState.plain === 'error' || copyState.spoilers === 'error') && (
                    <p className="text-[11px] mt-2 flex items-start gap-1.5" role="alert" style={{ color: alertTextColor(theme.text, 'error') }}>
                        <AlertTriangle size={13} className="shrink-0 mt-0.5" aria-hidden="true" />
                        El navegador no permitió copiar al portapapeles. Prueba de nuevo o haz una captura del resumen.
                    </p>
                )}
              </div>
              )}
            </div>
        </div>
    );
};
