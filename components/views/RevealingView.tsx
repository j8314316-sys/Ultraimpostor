import React, { useState, useEffect, useRef, useCallback } from 'react';
import { GameState, ThemeConfig, RenunciaDecision, CategoryData, SifonDecision, PrismaDecision } from '../../types';
import { IdentityCard } from '../IdentityCard';
import { SwipeRevealCard } from '../SwipeRevealCard';
import { MemoryRevealCard } from '../MemoryRevealCard';
import { PartyNotification } from '../PartyNotification';
import { ArchitectCuration } from '../ArchitectCuration';
import { SifonDecisionView } from '../SifonDecisionView';
import { PrismaDecisionView } from '../PrismaDecisionView';
import { applySifonDecision } from '../../utils/protocols/sifon';
import { PLAYER_COLORS } from '../../constants';
import { Smartphone, ArrowRight, AlertTriangle, Sparkles } from 'lucide-react';
import { RenunciaDecisionView } from '../RenunciaDecisionView';

interface Props {
    gameState: GameState;
    theme: ThemeConfig;
    currentPlayerColor: string;
    onNextPlayer: (viewTime: number) => void;
    onOracleConfirm: (hint: string) => void;
    onRenunciaDecision: (decision: RenunciaDecision) => void;
    onRenunciaRoleSeen: () => void;
    onArchitectConfirm: (selection: { categoryName: string, wordPair: CategoryData }) => void;
    onArchitectRegenerate: () => void;
    onSifonDecision: (decision: SifonDecision) => void;
    onPrismaDecision: (decision: PrismaDecision) => void;
    architectOptions: [{ categoryName: string, wordPair: CategoryData }, { categoryName: string, wordPair: CategoryData }] | null;
    architectRegenCount: number;
    isExiting: boolean;
    transitionName?: string | null;
}

// ---------------------------------------------------------------------------
// RENUNCIA FLIP GATE
// ---------------------------------------------------------------------------
const RenunciaFlipGate: React.FC<{
    front: React.ReactNode;
    back: React.ReactNode;
    theme: ThemeConfig;
}> = ({ front, back, theme }) => {
    const HOLD_DURATION = 1200;
    const [flipped, setFlipped] = useState(false);
    const [holdProgress, setHoldProgress] = useState(0);
    const [isHolding, setIsHolding] = useState(false);
    const holdStart = useRef<number | null>(null);
    const rafRef = useRef<number | null>(null);

    const startHold = (e: React.PointerEvent) => {
        if (flipped) return;
        e.preventDefault();
        holdStart.current = performance.now();
        setIsHolding(true);
        const tick = () => {
            if (!holdStart.current) return;
            const elapsed = performance.now() - holdStart.current;
            const progress = Math.min(elapsed / HOLD_DURATION, 1);
            setHoldProgress(progress);
            if (progress < 1) {
                rafRef.current = requestAnimationFrame(tick);
            } else {
                if (navigator.vibrate) navigator.vibrate([30, 60, 100]);
                setFlipped(true);
                setIsHolding(false);
                setHoldProgress(0);
            }
        };
        rafRef.current = requestAnimationFrame(tick);
    };

    const cancelHold = () => {
        if (flipped) return;
        holdStart.current = null;
        setIsHolding(false);
        setHoldProgress(0);
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };

    useEffect(() => () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); }, []);

    const RADIUS = 28;
    const CIRCUM = 2 * Math.PI * RADIUS;

    return (
        <div className="relative w-full" style={{ perspective: '1200px' }}>
            <div
                className="relative w-full"
                style={{
                    transformStyle: 'preserve-3d',
                    transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
                    transition: flipped ? 'transform 0.6s cubic-bezier(0.16, 1, 0.3, 1)' : 'none',
                }}
            >
                <div
                    className="w-full touch-none select-none"
                    style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}
                    onPointerDown={startHold}
                    onPointerUp={cancelHold}
                    onPointerLeave={cancelHold}
                    onPointerCancel={cancelHold}
                    onContextMenu={e => e.preventDefault()}
                >
                    {front}
                    {isHolding && holdProgress > 0 && (
                        <div className="absolute bottom-3 right-3 z-50 pointer-events-none" style={{ opacity: Math.min(holdProgress * 4, 1) }}>
                            <svg width={RADIUS * 2 + 8} height={RADIUS * 2 + 8} style={{ transform: 'rotate(-90deg)' }}>
                                <circle cx={RADIUS + 4} cy={RADIUS + 4} r={RADIUS} fill="none" stroke={`${theme.accent}30`} strokeWidth={3} />
                                <circle cx={RADIUS + 4} cy={RADIUS + 4} r={RADIUS} fill="none" stroke={theme.accent} strokeWidth={3} strokeLinecap="round"
                                    strokeDasharray={CIRCUM} strokeDashoffset={CIRCUM * (1 - holdProgress)}
                                    style={{ transition: 'stroke-dashoffset 0.05s linear' }}
                                />
                            </svg>
                        </div>
                    )}
                </div>
                <div
                    className="absolute inset-0 w-full"
                    style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
                >
                    {back}
                </div>
            </div>
        </div>
    );
};



export const RevealingView: React.FC<Props> = React.memo(({
    gameState,
    theme,
    currentPlayerColor,
    onNextPlayer,
    onOracleConfirm,
    onRenunciaDecision,
    onRenunciaRoleSeen,
    onArchitectConfirm,
    onArchitectRegenerate,
    onSifonDecision,
    onPrismaDecision,
    architectOptions,
    architectRegenCount,
    isExiting,
    transitionName
}) => {
    const [hasSeenCurrentCard, setHasSeenCurrentCard] = useState(false);
    const [isArchitectTransitioning, setIsArchitectTransitioning] = useState(false);
    const [showArchitectSelection, setShowArchitectSelection] = useState(false);
    const [isSifonTransitioning, setIsSifonTransitioning] = useState(false);
    const [showSifonSelection, setShowSifonSelection] = useState(false);
    const [isPrismaTransitioning, setIsPrismaTransitioning] = useState(false);
    const [showPrismaSelection, setShowPrismaSelection] = useState(false);
    const [isRenunciaTransitioning, setIsRenunciaTransitioning] = useState(false);
    const [showRenunciaSelection, setShowRenunciaSelection] = useState(false);

    useEffect(() => {
        setHasSeenCurrentCard(false);
        setIsArchitectTransitioning(false);
        setShowArchitectSelection(false);
        setIsSifonTransitioning(false);
        setShowSifonSelection(false);
        setIsPrismaTransitioning(false);
        setShowPrismaSelection(false);
        setIsRenunciaTransitioning(false);
        setShowRenunciaSelection(false);
    }, [gameState.currentPlayerIndex]);
    const isParty = gameState.settings.partyMode;
    const isMemoryMode = gameState.settings.memoryModeConfig?.enabled;
    const currentPlayer = gameState.gameData[gameState.currentPlayerIndex];
    const isLastPlayer = gameState.currentPlayerIndex === gameState.players.length - 1;

    // --- RENUNCIA LOGIC ---
    const isRenunciaPhase1 = gameState.renunciaData &&
        currentPlayer.id === gameState.renunciaData.candidatePlayerId &&
        gameState.renunciaData.decision === 'pending' &&
        !gameState.renunciaData.hasSeenInitialRole;

    const isRenunciaPhase2 = gameState.renunciaData &&
        currentPlayer.id === gameState.renunciaData.candidatePlayerId &&
        gameState.renunciaData.decision === 'pending' &&
        gameState.renunciaData.hasSeenInitialRole;

    // --- SIFÓN LOGIC ---
    // El Sifón intercepta la pantalla cuando el jugador activo tiene la decisión pendiente.
    // Se muestra en lugar de la tarjeta normal (full-screen overlay).
    const sifonPending =
        !!gameState.sifonData &&
        gameState.sifonData.decision === 'pending' &&
        currentPlayer.id === gameState.sifonData.activePlayerId;

    // Badge de filtración para civiles que recibieron las pistas del sifonador
    const hasSifonLeak = !currentPlayer.isImp && (currentPlayer.leakedSifonHints?.length ?? 0) > 0;

    // --- PRISMA LOGIC ---
    const prismaPending =
        !!gameState.prismaData &&
        gameState.prismaData.decision === 'pending' &&
        currentPlayer.id === gameState.prismaData.activePlayerId;

    // Find the impostor index who selected Overload path
    const activePrismaImpIndex = gameState.prismaData 
        ? gameState.gameData.findIndex(p => p.id === gameState.prismaData?.activePlayerId)
        : -1;
    const hasPrismaLeak = !currentPlayer.isImp && (currentPlayer.leakedPrismaHints?.length ?? 0) > 0;
    const isPrismaLiteLeak = hasPrismaLeak && gameState.prismaData?.isLite;

    // --- ARCHITECT LOGIC ---
    const isArchitectCard = gameState.isArchitectRound &&
        currentPlayer.isArchitect &&
        !!architectOptions;

    const isSifonCard = sifonPending;
    const isPrismaCard = prismaPending;
    const isRenunciaCard = isRenunciaPhase2;

    const handleNext = (viewTime: number) => {
        if (isRenunciaPhase1) {
            onRenunciaRoleSeen();
        } else {
            onNextPlayer(viewTime);
        }
    };

    const auraExplosion = isExiting && (
        <div className="fixed inset-0 z-0 flex items-center justify-center pointer-events-none">
            <div
                style={{ backgroundColor: currentPlayerColor, animation: 'aura-expand 0.6s ease-out forwards' }}
                className="w-64 h-64 rounded-full blur-3xl opacity-80"
            />
        </div>
    );

    // Tarjeta estándar (compartida por todas las gates)
    const standardCard = (isMemoryMode && !isArchitectCard && !isSifonCard && !isPrismaCard && !isRenunciaCard) ? (
        <MemoryRevealCard
            player={currentPlayer}
            memoryConfig={gameState.settings.memoryModeConfig}
            theme={theme}
            onMemorized={(time) => handleNext(time)}
        />
    ) : (gameState.settings.revealMethod === 'swipe' && !isArchitectCard && !isSifonCard && !isPrismaCard && !isRenunciaCard) ? (
        <SwipeRevealCard
            player={currentPlayer}
            theme={theme}
            color={currentPlayerColor}
            onRevealComplete={(time) => handleNext(time)}
            settings={gameState.settings}
            isParty={isParty}
            partyIntensity={gameState.partyState.intensity}
            isRenunciaPending={isRenunciaPhase1}
        />
    ) : (
        <IdentityCard
            player={currentPlayer}
            theme={theme}
            color={currentPlayerColor}
            onRevealStart={() => {}}
            onRevealEnd={() => {
                if (isArchitectCard) {
                    setIsArchitectTransitioning(true);
                    setTimeout(() => {
                        setShowArchitectSelection(true);
                        setIsArchitectTransitioning(false);
                    }, 150);
                } else if (isSifonCard) {
                    setIsSifonTransitioning(true);
                    setTimeout(() => {
                        setShowSifonSelection(true);
                        setIsSifonTransitioning(false);
                    }, 150);
                } else if (isPrismaCard) {
                    setIsPrismaTransitioning(true);
                    setTimeout(() => {
                        setShowPrismaSelection(true);
                        setIsPrismaTransitioning(false);
                    }, 150);
                } else if (isRenunciaCard) {
                    setIsRenunciaTransitioning(true);
                    setTimeout(() => {
                        setShowRenunciaSelection(true);
                        setIsRenunciaTransitioning(false);
                    }, 150);
                } else if (!currentPlayer.isOracle) {
                    setHasSeenCurrentCard(true);
                }
            }}
            nextAction={(time) => { setHasSeenCurrentCard(false); handleNext(time); }}
            readyForNext={(isArchitectCard || isSifonCard || isPrismaCard || isRenunciaCard) ? false : hasSeenCurrentCard}
            isLastPlayer={isLastPlayer}
            isParty={gameState.settings.partyMode}
            partyIntensity={gameState.partyState.intensity}
            debugMode={gameState.debugState.isEnabled}
            onOracleConfirm={(hint) => { setHasSeenCurrentCard(true); onOracleConfirm(hint); }}
            impostorEffectsEnabled={gameState.settings.impostorEffects}
            revealSpeed={gameState.settings.holdRevealSpeed}
            isArchitectLoading={isArchitectTransitioning || isSifonTransitioning || isPrismaTransitioning || isRenunciaTransitioning}
            specialHoldType={
                isArchitectCard ? 'architect' :
                isSifonCard ? 'sifon' :
                isPrismaCard ? 'prisma' :
                isRenunciaCard ? 'renuncia' : undefined
            }
        />
    );

    const renunciaBack = (
        <RenunciaDecisionView
            candidatePlayer={currentPlayer}
            otherPlayers={gameState.gameData.filter(p => p.id !== currentPlayer.id)}
            theme={theme}
            canTransfer={
                gameState.gameData.filter((p, index) =>
                    index > gameState.currentPlayerIndex &&
                    !p.isImp &&
                    !p.isArchitect &&
                    p.id !== gameState.oracleSetup?.oraclePlayerId
                ).length > 0
            }
            onDecision={(decision) => onRenunciaDecision(decision)}
        />
    );

    const architectSelection = architectOptions ? (
        <ArchitectCuration
            architect={currentPlayer}
            currentOptions={architectOptions}
            onRegenerate={onArchitectRegenerate}
            onConfirm={onArchitectConfirm}
            regenCount={architectRegenCount}
            theme={theme}
        />
    ) : null;

    const impostorCount = gameState.gameData.filter(p => p.isImp).length;

    const sifonSelection = sifonPending ? (
        <SifonDecisionView
            player={currentPlayer}
            theme={theme}
            impostorCount={impostorCount}
            onDecision={onSifonDecision}
        />
    ) : null;

    const prismaSelection = prismaPending ? (
        <PrismaDecisionView
            player={currentPlayer}
            theme={theme}
            isLite={gameState.prismaData?.isLite}
            onDecision={onPrismaDecision}
        />
    ) : null;

    return (
        <div className="flex flex-col h-full items-center justify-center p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] relative z-10">
            {auraExplosion}

            {isParty && gameState.currentDrinkingPrompt && (
                <div className="absolute top-20 left-0 right-0 z-50 flex justify-center px-4 pointer-events-none">
                    <PartyNotification
                        key={gameState.currentDrinkingPrompt}
                        prompt={gameState.currentDrinkingPrompt}
                        theme={theme}
                    />
                </div>
            )}

            <div
                key={gameState.currentPlayerIndex + (transitionName || '')}
                className={`w-full max-w-sm flex flex-col items-center ${isExiting ? 'card-exit' : 'card-enter'}`}
            >
                {transitionName ? (
                    <div className="w-full aspect-[3/4] flex flex-col items-center justify-center relative animate-in zoom-in-95 duration-500">
                        <div
                            className="absolute inset-0 rounded-[3rem] border border-white/10 backdrop-blur-xl"
                            style={{
                                boxShadow: `0 20px 50px -10px ${theme.accent}20`,
                                background: `linear-gradient(135deg, ${theme.cardBg} 0%, rgba(0,0,0,0) 100%)`
                            }}
                        />
                        <div className="relative z-10 flex flex-col items-center gap-10 w-full px-8">
                            <div className="relative flex items-center justify-center">
                                <div className="absolute inset-0 bg-white/10 blur-[60px] rounded-full" />
                                <div className="relative z-10">
                                    <Smartphone
                                        size={100}
                                        strokeWidth={1}
                                        style={{ color: theme.accent, filter: `drop-shadow(0 0 15px ${theme.accent}40)` }}
                                        className="transform -rotate-6 transition-transform duration-700"
                                    />
                                </div>
                                <div className="absolute -right-8 top-1/2 -translate-y-1/2 z-20 animate-pass-arrow">
                                    <div
                                        className="p-3 rounded-full border border-white/20 shadow-lg backdrop-blur-md"
                                        style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}
                                    >
                                        <ArrowRight size={24} className="text-white" strokeWidth={3} />
                                    </div>
                                </div>
                            </div>
                            <div className="text-center w-full space-y-4">
                                <div className="space-y-2">
                                    <p style={{ color: theme.text }} className="text-xs font-bold uppercase tracking-widest opacity-60">
                                        PASA EL TELÉFONO A
                                    </p>
                                    <h2
                                        className="text-4xl font-black uppercase tracking-tight leading-none break-words"
                                        style={{ color: theme.text, fontFamily: theme.font, textShadow: `0 0 40px ${theme.accent}30` }}
                                    >
                                        {transitionName}
                                    </h2>
                                </div>
                            </div>
                        </div>
                    </div>
                ) : isArchitectCard && architectSelection ? (
                    showArchitectSelection ? (
                        <div className="w-full h-full animate-in fade-in slide-in-from-bottom-4 duration-400">
                            {architectSelection}
                        </div>
                    ) : (
                        <div
                            className="w-full transition-all duration-150 ease-out"
                            style={{
                                opacity: isArchitectTransitioning ? 0 : 1,
                                transform: isArchitectTransitioning ? 'scale(0.98)' : 'scale(1)',
                                filter: isArchitectTransitioning ? 'blur(2px)' : 'none'
                            }}
                        >
                            {standardCard}
                        </div>
                    )
                ) : isSifonCard && sifonSelection ? (
                    showSifonSelection ? (
                        <div className="w-full h-full animate-in fade-in slide-in-from-bottom-4 duration-400">
                            {sifonSelection}
                        </div>
                    ) : (
                        <div
                            className="w-full transition-all duration-150 ease-out"
                            style={{
                                opacity: isSifonTransitioning ? 0 : 1,
                                transform: isSifonTransitioning ? 'scale(0.98)' : 'scale(1)',
                                filter: isSifonTransitioning ? 'blur(2px)' : 'none'
                            }}
                        >
                            {standardCard}
                        </div>
                    )
                ) : isPrismaCard && prismaSelection ? (
                    showPrismaSelection ? (
                        <div className="w-full h-full animate-in fade-in slide-in-from-bottom-4 duration-400">
                            {prismaSelection}
                        </div>
                    ) : (
                        <div
                            className="w-full transition-all duration-150 ease-out"
                            style={{
                                opacity: isPrismaTransitioning ? 0 : 1,
                                transform: isPrismaTransitioning ? 'scale(0.98)' : 'scale(1)',
                                filter: isPrismaTransitioning ? 'blur(2px)' : 'none'
                            }}
                        >
                            {standardCard}
                        </div>
                    )
                ) : isRenunciaCard && renunciaBack ? (
                    showRenunciaSelection ? (
                        <div className="w-full h-full animate-in fade-in slide-in-from-bottom-4 duration-400">
                            {renunciaBack}
                        </div>
                    ) : (
                        <div
                            className="w-full transition-all duration-150 ease-out"
                            style={{
                                opacity: isRenunciaTransitioning ? 0 : 1,
                                transform: isRenunciaTransitioning ? 'scale(0.98)' : 'scale(1)',
                                filter: isRenunciaTransitioning ? 'blur(2px)' : 'none'
                            }}
                        >
                            {standardCard}
                        </div>
                    )
                ) : (
                    // Tarjeta estándar + badge de filtración si el civil recibió las pistas del sifonador
                    <div className="relative w-full">
                        {standardCard}
                        {hasSifonLeak && (
                            <div
                                className="mt-3 mx-auto w-full max-w-xs rounded-2xl p-4 flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2 duration-500"
                                style={{
                                    background: 'linear-gradient(135deg, rgba(6,182,212,0.12), rgba(76,29,149,0.18))',
                                    border: '1px solid rgba(6,182,212,0.3)',
                                    boxShadow: '0 0 20px rgba(6,182,212,0.15)'
                                }}
                            >
                                <AlertTriangle size={16} style={{ color: '#67e8f9', flexShrink: 0, marginTop: 2 }} />
                                <div>
                                    <p className="text-[9px] font-bold uppercase tracking-[0.2em] mb-1.5" style={{ color: 'rgba(103,232,249,0.7)' }}>
                                        🚨 Filtración Interceptada
                                    </p>
                                    <p className="text-[10px] leading-relaxed" style={{ color: 'rgba(207,250,254,0.8)' }}>
                                        Uno de los impostores tiene estas pistas:{' '}
                                        <span className="font-bold" style={{ color: '#67e8f9' }}>
                                            {currentPlayer.leakedSifonHints!.join(' • ')}
                                        </span>
                                    </p>
                                </div>
                            </div>
                        )}
                        {hasPrismaLeak && !isPrismaLiteLeak && (
                            <div
                                className="mt-3 mx-auto w-full max-w-xs rounded-2xl p-4 flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2 duration-500 overflow-hidden relative"
                                style={{
                                    background: 'linear-gradient(135deg, rgba(168,85,247,0.12), rgba(6,182,212,0.18))',
                                    border: '1px solid rgba(6,182,212,0.3)',
                                    boxShadow: '0 0 25px rgba(6,182,212,0.2)'
                                }}
                            >
                                <div 
                                    className="absolute inset-0 opacity-5 mix-blend-screen pointer-events-none animate-shimmer"
                                    style={{
                                        background: 'linear-gradient(90deg, rgba(239,68,68,1) 0%, rgba(245,158,11,1) 17%, rgba(16,185,129,1) 33%, rgba(6,182,212,1) 50%, rgba(59,130,246,1) 67%, rgba(139,92,246,1) 83%, rgba(236,72,153,1) 100%)',
                                        backgroundSize: '200% 100%',
                                    }}
                                />
                                <Sparkles size={16} style={{ color: '#22d3ee', flexShrink: 0, marginTop: 2 }} className="relative z-10" />
                                <div className="relative z-10">
                                    <p className="text-[9px] font-bold uppercase tracking-[0.2em] mb-1.5" style={{ color: 'rgba(34,211,238,0.8)' }}>
                                        🌈 Resplandor del Prisma
                                    </p>
                                    <p className="text-[10px] leading-relaxed" style={{ color: 'rgba(207,250,254,0.9)' }}>
                                        La luz refractada revela dos palabras clave del Infiltrado:{' '}
                                        <span className="font-extrabold tracking-wide text-cyan-300">
                                            {currentPlayer.leakedPrismaHints!.join(' • ')}
                                        </span>
                                    </p>
                                </div>
                            </div>
                        )}
                        {isPrismaLiteLeak && (
                            <div
                                className="mt-3 mx-auto w-full max-w-xs rounded-2xl p-4 flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2 duration-500 overflow-hidden relative"
                                style={{
                                    background: 'linear-gradient(135deg, rgba(168,85,247,0.12), rgba(6,182,212,0.18))',
                                    border: '1px solid rgba(6,182,212,0.3)',
                                    boxShadow: '0 0 25px rgba(6,182,212,0.2)'
                                }}
                            >
                                <div 
                                    className="absolute inset-0 opacity-5 mix-blend-screen pointer-events-none animate-shimmer"
                                    style={{
                                        background: 'linear-gradient(90deg, rgba(239,68,68,1) 0%, rgba(245,158,11,1) 17%, rgba(16,185,129,1) 33%, rgba(6,182,212,1) 50%, rgba(59,130,246,1) 67%, rgba(139,92,246,1) 83%, rgba(236,72,153,1) 100%)',
                                        backgroundSize: '200% 100%',
                                    }}
                                />
                                <Sparkles size={16} style={{ color: '#22d3ee', flexShrink: 0, marginTop: 2 }} className="relative z-10" />
                                <div className="relative z-10">
                                    <p className="text-[9px] font-bold uppercase tracking-[0.2em] mb-1.5" style={{ color: 'rgba(34,211,238,0.8)' }}>
                                        🌈 Resplandor del Prisma
                                    </p>
                                    <p className="text-[10px] leading-relaxed" style={{ color: 'rgba(207,250,254,0.9)' }}>
                                        El impostor tiene las pistas:{' '}
                                        <span className="font-extrabold tracking-wide text-cyan-300">
                                            {currentPlayer.leakedPrismaHints![0]} y {currentPlayer.leakedPrismaHints![1]}
                                        </span>
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {!transitionName && 
             (!isArchitectCard || !showArchitectSelection) && 
             (!isSifonCard || !showSifonSelection) && 
             (!isPrismaCard || !showPrismaSelection) && 
             (!isRenunciaCard || !showRenunciaSelection) && (
                <div className="mt-auto mb-6 flex flex-col items-center gap-2.5 shrink-0">
                    <span
                        className="text-[9px] font-mono tracking-[0.3em] uppercase opacity-30"
                        style={{ color: theme.sub }}
                    >
                        {gameState.currentPlayerIndex + 1}/{gameState.players.length}
                    </span>
                    <div className="flex items-center gap-2">
                        {gameState.players.map((_, i) => {
                            const isActive = i === gameState.currentPlayerIndex;
                            const isPast = i < gameState.currentPlayerIndex;
                            const playerColor = PLAYER_COLORS[i % PLAYER_COLORS.length];
                            return (
                                <div key={i} className="relative flex items-center justify-center">
                                    {isActive && (
                                        <>
                                            <div className="absolute w-8 h-8 rounded-full blur-md opacity-40"
                                                style={{ backgroundColor: playerColor, animation: 'ping 2s cubic-bezier(0, 0, 0.2, 1) infinite' }} />
                                            <div className="absolute w-6 h-6 rounded-full blur-sm opacity-60 animate-pulse"
                                                style={{ backgroundColor: playerColor }} />
                                            <div className="absolute w-5 h-5 rounded-full opacity-20 animate-pulse"
                                                style={{ backgroundColor: playerColor, animationDelay: '0.5s' }} />
                                        </>
                                    )}
                                    <div
                                        className={`relative rounded-full transition-all duration-700 ease-out ${isActive ? 'w-3.5 h-3.5 scale-100' : 'w-2 h-2'}`}
                                        style={{
                                            backgroundColor: isActive || isPast ? playerColor : 'rgba(255, 255, 255, 0.1)',
                                            boxShadow: isActive
                                                ? `0 0 20px ${playerColor}, 0 0 10px ${playerColor}, 0 0 5px ${playerColor}, inset 0 0 5px rgba(255, 255, 255, 0.5)`
                                                : isPast ? `0 0 8px ${playerColor}50` : 'none',
                                            opacity: isActive || isPast ? 1 : 0.25
                                        }}
                                    >
                                        {isActive && (
                                            <div className="absolute inset-0 rounded-full"
                                                style={{ background: 'radial-gradient(circle at 30% 30%, rgba(255,255,255,0.6) 0%, transparent 60%)', animation: 'pulse 2s ease-in-out infinite' }} />
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            <style>{`
                .card-enter { animation: slideInRight 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
                .card-exit { animation: slideOutLeft 0.3s cubic-bezier(0.7, 0, 0.84, 0) forwards; }
                @keyframes slideInRight {
                    from { opacity: 0; transform: translateX(100px) scale(0.95) rotate(2deg); filter: blur(4px); }
                    to { opacity: 1; transform: translateX(0) scale(1) rotate(0deg); filter: blur(0); }
                }
                @keyframes slideOutLeft {
                    from { opacity: 1; transform: translateX(0) scale(1) rotate(0deg); filter: blur(0); }
                    to { opacity: 0; transform: translateX(-100px) scale(0.95) rotate(-2deg); filter: blur(4px); }
                }
                @keyframes aura-expand {
                    0% { transform: scale(0.5); opacity: 0; }
                    30% { opacity: 0.6; }
                    100% { transform: scale(20); opacity: 0; }
                }
                @keyframes pass-arrow {
                    0%, 100% { transform: translate(0, -50%); }
                    50% { transform: translate(10px, -50%); }
                }
                .animate-pass-arrow { animation: pass-arrow 1.5s ease-in-out infinite; }
                @keyframes glitch-skew {
                    0% { transform: skew(0deg); }
                    10% { transform: skew(-2deg); }
                    20% { transform: skew(1deg); }
                    30% { transform: skew(-1deg); }
                    40% { transform: skew(0.5deg); }
                    50% { transform: skew(-0.5deg); }
                    60% { transform: skew(0deg); }
                    100% { transform: skew(0deg); }
                }
                @keyframes scanline {
                    0% { transform: translateY(-100%); }
                    100% { transform: translateY(100%); }
                }
                .animate-scanline { animation: scanline 2s linear infinite; }
            `}</style>
        </div>
    );
});
