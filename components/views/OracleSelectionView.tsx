import React, { useEffect, useRef, useState } from 'react';
import { GamePlayer, ThemeConfig } from '../../types';
import { Eye, Check, AlertTriangle, Fingerprint, Smartphone } from 'lucide-react';
import { vibrate } from '../../utils/haptics';
import { readableOn, alertTextColor, readableAccent } from '../../utils/color';
import { useInitialFocus } from '../../hooks/useDialog';

interface Props {
    oraclePlayerId: string;
    players: GamePlayer[];
    availableHints: string[];
    civilWord: string;
    theme: ThemeConfig;
    onHintSelected: (selectedHint: string) => void;
    /** Abandonar la ronda sin confirmar estadísticas. */
    onAbandonRound?: () => void;
}

export const OracleSelectionView: React.FC<Props> = ({ 
    oraclePlayerId, 
    players,
    availableHints, 
    civilWord, 
    theme,
    onHintSelected,
    onAbandonRound
}) => {
    const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
    const selectedHint = selectedIndex === null ? null : availableHints[selectedIndex];
    // Puerta neutra: hasta que quien recibe el móvil mantiene pulsado,
    // no se monta ni el rol, ni la palabra, ni las pistas. Antes esta
    // pantalla aparecía directamente con todo visible para la mesa.
    const [gateOpen, setGateOpen] = useState(false);
    const [isHoldingGate, setIsHoldingGate] = useState(false);
    const [confirmAbandon, setConfirmAbandon] = useState(false);
    const gateTimerRef = useRef<number | null>(null);
    const headingRef = useInitialFocus<HTMLHeadingElement>(gateOpen ? 'open' : null);
    const oraclePlayer = players.find(p => p.id === oraclePlayerId);

    useEffect(() => () => {
        if (gateTimerRef.current) clearTimeout(gateTimerRef.current);
    }, []);

    if (!oraclePlayer) return null;

    const startGateHold = () => {
        if (gateOpen) return;
        setIsHoldingGate(true);
        if (gateTimerRef.current) clearTimeout(gateTimerRef.current);
        gateTimerRef.current = window.setTimeout(() => {
            setGateOpen(true);
            setIsHoldingGate(false);
            vibrate(40);
        }, 700);
    };
    const endGateHold = () => {
        setIsHoldingGate(false);
        if (gateTimerRef.current) {
            clearTimeout(gateTimerRef.current);
            gateTimerRef.current = null;
        }
    };

    const abandonButton = onAbandonRound ? (
        <button
            type="button"
            onClick={() => {
                if (confirmAbandon) onAbandonRound();
                else {
                    setConfirmAbandon(true);
                    setTimeout(() => setConfirmAbandon(false), 10000);
                }
            }}
            className="absolute bottom-[calc(0.25rem+env(safe-area-inset-bottom))] right-2 z-20 min-h-[44px] px-3 py-3 text-[10px] font-bold uppercase tracking-widest opacity-70 hover:opacity-100 transition-opacity"
            style={{ color: confirmAbandon ? alertTextColor(theme.text, 'error') : theme.sub }}
        >
            {confirmAbandon ? 'Pulsa otra vez para abandonar sin confirmar' : 'Abandonar ronda'}
        </button>
    ) : null;

    if (!gateOpen) {
        return (
            <div className="flex flex-col h-full items-center justify-center p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] relative z-10 animate-in fade-in duration-500">
                <Smartphone size={64} strokeWidth={1} style={{ color: readableAccent(theme) }} className="mb-8 -rotate-6" />
                <p className="text-xs font-black uppercase tracking-[0.3em] mb-3" style={{ color: theme.sub }}>
                    Pasa el móvil a
                </p>
                <h1 className="text-4xl font-black uppercase text-center break-words mb-12" style={{ color: theme.text }}>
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
                    className={`w-24 h-24 rounded-full border-4 flex items-center justify-center transition-all duration-300 ${isHoldingGate ? 'scale-90 bg-white/10' : ''}`}
                    style={{ borderColor: isHoldingGate ? theme.accent : theme.border }}
                >
                    <Fingerprint size={40} style={{ color: theme.text }} className={isHoldingGate ? 'opacity-100' : 'opacity-60'} />
                </button>
                <p className="mt-4 text-[10px] font-black uppercase tracking-widest opacity-50" style={{ color: theme.text }}>
                    {isHoldingGate ? 'Abriendo…' : 'Mantén pulsado para ver tu carta'}
                </p>
                {abandonButton}
            </div>
        );
    }

    return (
        <div className="flex flex-col h-full items-center p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(3.5rem+env(safe-area-inset-bottom))] overflow-y-auto relative z-10 animate-in fade-in duration-500">
            {/* Header */}
            <div className="text-center mb-8 my-auto w-full max-w-sm">
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-violet-500/10 border border-violet-500/30 mb-4 animate-pulse">
                    <Eye size={16} style={{ color: readableAccent(theme) }} />
                    <span className="text-xs font-black uppercase tracking-widest" style={{ color: readableAccent(theme) }}>
                        PROTOCOLO ORÁCULO
                    </span>
                </div>
                
                <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-black mb-2 uppercase leading-tight break-words" style={{ color: theme.text }}>
                    {oraclePlayer.name}
                </h1>
                <p className="text-sm font-bold uppercase tracking-widest" style={{ color: theme.sub }}>
                    Carta de {oraclePlayer.name} · Eres el Oráculo
                </p>
                
                <div className="mt-6 p-4 rounded-xl bg-white/5 border border-white/10 backdrop-blur-md">
                    <p className="text-[10px] uppercase tracking-widest mb-1" style={{ color: theme.sub }}>La palabra civil es</p>
                    <p className="text-2xl font-black uppercase break-words" style={{ color: theme.text }}>{civilWord}</p>
                </div>
            </div>

            {/* Warning */}
            <div className="w-full max-w-sm mb-8 p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-start gap-3">
                <AlertTriangle size={16} className="shrink-0 mt-0.5" style={{ color: alertTextColor(theme.text, 'warning') }} />
                <p className="text-xs leading-relaxed" style={{ color: theme.text }}>
                    Elige la pista que recibirá el Impostor. 
                    <br/><span className="font-bold" style={{ color: alertTextColor(theme.text, 'warning') }}>El impostor sabrá que su pista fue elegida manualmente.</span>
                </p>
            </div>

            {/* Hint Selection */}
            <div role="group" aria-label="Pistas candidatas" className="w-full max-w-sm space-y-3 mb-8">
                {availableHints.length === 0 && (
                    <p className="text-sm text-center leading-relaxed" style={{ color: theme.sub }}>
                        Esta categoría no tiene pistas: el impostor jugará sin pista.
                    </p>
                )}
                {availableHints.map((hint, idx) => (
                    <button
                        key={idx}
                        onClick={() => setSelectedIndex(idx)} aria-pressed={selectedIndex === idx}
                        className={`w-full p-5 rounded-2xl border transition-all text-left group relative overflow-hidden ${
                            selectedIndex === idx 
                                ? 'scale-[1.02] shadow-xl' 
                                : 'hover:scale-[1.01] opacity-80 hover:opacity-100'
                        }`}
                        style={{
                            backgroundColor: selectedIndex === idx 
                                ? `${theme.accent}20` 
                                : theme.cardBg,
                            borderColor: selectedIndex === idx 
                                ? theme.accent 
                                : theme.border
                        }}
                    >
                         {selectedIndex === idx && (
                            <div className="absolute inset-0 bg-white/5 animate-pulse" />
                        )}
                        
                        <div className="flex items-center justify-between relative z-10">
                            <span className="text-sm font-bold uppercase tracking-wide" style={{ color: theme.text }}>
                                {hint}
                            </span>
                            <div 
                                className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${selectedIndex === idx ? 'scale-100 opacity-100' : 'scale-0 opacity-0'}`}
                                style={{ backgroundColor: theme.accent }}
                            >
                                <Check size={14} style={{ color: readableOn(theme.accent) }} strokeWidth={4} />
                            </div>
                        </div>
                    </button>
                ))}
            </div>

            {/* Confirm Button */}
            <div className="w-full max-w-sm mt-auto pb-8">
                <button
                    disabled={availableHints.length > 0 && !selectedHint}
                    onClick={() => onHintSelected(selectedHint ?? 'Sin pista en esta categoría')}
                    className="w-full py-4 rounded-full font-black uppercase tracking-widest text-xs disabled:opacity-30 disabled:cursor-not-allowed transition-all active:scale-95 shadow-lg"
                    style={{
                        backgroundColor: theme.accent,
                        color: readableOn(theme.accent),
                        boxShadow: selectedHint ? `0 10px 30px -10px ${theme.accent}60` : 'none'
                    }}
                >
                    {availableHints.length === 0 ? 'CONTINUAR SIN PISTA' : selectedHint ? 'CONFIRMAR Y PASAR EL MÓVIL' : 'SELECCIONA UNA PISTA'}
                </button>
            </div>
            {abandonButton}
        </div>
    );
};