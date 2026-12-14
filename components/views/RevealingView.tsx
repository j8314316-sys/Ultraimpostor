import React, { useState, useEffect, useRef } from 'react';
import { GameState, ThemeConfig, RenunciaDecision, CategoryData, SifonDecision, PrismaDecision } from '../../types';
import { IdentityCard } from '../IdentityCard';
import { SwipeRevealCard } from '../SwipeRevealCard';
import { MemoryRevealCard } from '../MemoryRevealCard';
import { ArchitectCuration } from '../ArchitectCuration';
import { SifonDecisionView } from '../SifonDecisionView';
import { realHints } from '../../utils/lexicon/wordSelection';
import { getNextSifonCandidate } from '../../utils/protocols/sifon';
import { PrismaDecisionView } from '../PrismaDecisionView';

import { PLAYER_COLORS } from '../../constants';
import { Smartphone, ArrowRight, AlertTriangle, Sparkles } from 'lucide-react';
import { RenunciaDecisionView } from '../RenunciaDecisionView';
import { ProtocolExplanationCard } from '../Onboarding';
import { readableOn, alertTextColor, readableAccent } from '../../utils/color';
import { useInitialFocus } from '../../hooks/useDialog';
import {
    OnboardingState,
    protocolsForPlayer,
    shouldExplainProtocol,
} from '../../utils/onboarding';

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
    onSifonDecision: (decision: SifonDecision, expectedActivePlayerId?: string) => void;
    onPrismaDecision: (decision: PrismaDecision, expectedActivePlayerId?: string) => void;
    architectOptions: [{ categoryName: string, wordPair: CategoryData }, { categoryName: string, wordPair: CategoryData }] | null;
    onAbandonRound?: () => void;
    architectRegenCount: number;
    isExiting: boolean;
    transitionName?: string | null;
    onTransitionConfirm?: () => void;
    onboarding?: OnboardingState;
    onProtocolExplained?: (protocolId: string) => void;
    onOpenManual?: () => void;
}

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
    onAbandonRound,
    isExiting,
    transitionName,
    onTransitionConfirm,
    onboarding,
    onProtocolExplained,
    onOpenManual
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
    const [confirmAbandon, setConfirmAbandon] = useState(false);
    // Tras memorizar, si hay filtración o explicación pendiente se
    // pausa antes de pasar el móvil: antes esos textos competían con
    // las palabras durante la cuenta atrás y luego se avanzaba solo.
    const [postMemoryViewTime, setPostMemoryViewTime] = useState<number | null>(null);
    // Puerta neutra también antes del primer jugador (antes solo
    // entre jugadores vía transitionName en App): al montar el
    // revelado se muestra «Pasa el móvil a X» y se entra tocando.
    const [firstGateOpen, setFirstGateOpen] = useState(
        // Primera carta siempre tras puerta, también con la puerta
        // entre jugadores apagada: quien pulsa EMPEZAR o confirma en
        // Arquitecto/Oráculo no debe quedar frente a la carta ajena.
        // passPhoneMode gobierna solo los pases entre jugadores.
        () => true
    );

    // Puerta de paso: el botón «Soy X» recibe el foco al aparecer
    // (nombre público, sin secreto) para teclado y lector.
    const gateButtonRef = useInitialFocus<HTMLButtonElement>(
        transitionName ? `gate-${transitionName}` : firstGateOpen ? 'gate-first' : null
    );
    // Timeouts de transición/abandono: se cancelan al cambiar de
    // jugador o desmontar, sin setState huérfanos.
    const timeoutsRef = useRef<number[]>([]);
    const later = (fn: () => void, ms: number) => {
        timeoutsRef.current.push(window.setTimeout(fn, ms));
    };
    useEffect(() => () => {
        timeoutsRef.current.forEach(id => clearTimeout(id));
        timeoutsRef.current = [];
    }, [gameState.currentPlayerIndex]);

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
        setPostMemoryViewTime(null);
    }, [gameState.currentPlayerIndex]);
    const isParty = gameState.settings.partyMode;
    const isMemoryMode = gameState.settings.memoryModeConfig?.enabled;
    const currentPlayer = gameState.gameData[gameState.currentPlayerIndex];
    const isLastPlayer = gameState.currentPlayerIndex === gameState.gameData.length - 1;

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

    // Onboarding contextual: primera vez que un protocolo le toca a
    // quien tiene el móvil. Solo lo suyo, tras revelar su carta o
    // antes de su decisión; nunca delata a otro.
    const unseenProtocolForPlayer = onboarding && onProtocolExplained
        ? protocolsForPlayer(currentPlayer, {
            renunciaCandidateId: gameState.renunciaData?.candidatePlayerId,
            sifonActiveId: gameState.sifonData?.activePlayerId,
            prismaActiveId: gameState.prismaData?.activePlayerId,
            prismaLite: gameState.prismaData?.isLite,
            memoryEnabled: gameState.settings.memoryModeConfig?.enabled,
        // Memoria se explica en setup: durante la memorización no se
        // interrumpe con texto.
        }).filter(id => id !== 'memory')
            .find(id => shouldExplainProtocol(onboarding, id))
        : undefined;

    const hasPostMemoryInfo = hasSifonLeak || hasPrismaLeak || !!unseenProtocolForPlayer;
    // Renuncia aceptada con Memoria: el candidato decidió ANTES de
    // ver su carta (hasSeenInitialRole nace true), así que nunca
    // memorizó nada: debe ver su MemoryRevealCard normal, como
    // cualquier impostor. Antes se le saltaba con un «ya
    // memorizaste tu carta» falso.
    const renunciaAcceptedCurrent = false;
    const handleMemorized = (time: number) => {
        if (isRenunciaPhase1) {
            handleNext(time);
        } else if (hasPostMemoryInfo) {
            setHasSeenCurrentCard(true);
            setPostMemoryViewTime(time);
        } else {
            handleNext(time);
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
            onMemorized={handleMemorized}
            onRevealStart={() => { /* filtración/explicación: después de memorizar */ }}
            partyAlcoholFree={gameState.settings.partyAlcoholFree}
            discreetMode={gameState.settings.discreetRevealMode ?? true}
        />
    ) : (gameState.settings.revealMethod === 'swipe' && !isArchitectCard && !isSifonCard && !isPrismaCard && !isRenunciaCard) ? (
        <SwipeRevealCard
            player={currentPlayer}
            theme={theme}
            color={currentPlayerColor}
            onRevealComplete={(time) => handleNext(time)}
            onRevealStart={() => setHasSeenCurrentCard(true)}
            settings={gameState.settings}
            isParty={isParty}
            partyIntensity={gameState.partyState.intensity}
            isRenunciaPending={isRenunciaPhase1}
            onOracleConfirm={onOracleConfirm}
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
                    later(() => {
                        setShowArchitectSelection(true);
                        setIsArchitectTransitioning(false);
                    }, 150);
                } else if (isSifonCard) {
                    setIsSifonTransitioning(true);
                    later(() => {
                        setShowSifonSelection(true);
                        setIsSifonTransitioning(false);
                    }, 150);
                } else if (isPrismaCard) {
                    setIsPrismaTransitioning(true);
                    later(() => {
                        setShowPrismaSelection(true);
                        setIsPrismaTransitioning(false);
                    }, 150);
                } else if (isRenunciaCard) {
                    setIsRenunciaTransitioning(true);
                    later(() => {
                        setShowRenunciaSelection(true);
                        setIsRenunciaTransitioning(false);
                    }, 150);
                } else if (!currentPlayer.isOracle || currentPlayer.oracleHintChosen) {
                    // Oráculo que ya eligió en fase previa: al soltar
                    // su carta normal queda vista y puede avanzar.
                    setHasSeenCurrentCard(true);
                }
            }}
            nextAction={(time) => { setHasSeenCurrentCard(false); handleNext(time); }}
            readyForNext={(isArchitectCard || isSifonCard || isPrismaCard || isRenunciaCard) ? false : hasSeenCurrentCard}
            isLastPlayer={isLastPlayer}
            isParty={gameState.settings.partyMode}
            partyAlcoholFree={gameState.settings.partyAlcoholFree}
            partyIntensity={gameState.partyState.intensity}
            debugMode={false}
            isRenunciaPending={!!(isRenunciaPhase1 || isRenunciaPhase2)}
            onOracleConfirm={(hint) => { setHasSeenCurrentCard(true); onOracleConfirm(hint); }}
            impostorEffectsEnabled={gameState.settings.impostorEffects}
            discreetMode={gameState.settings.discreetRevealMode ?? true}
            hapticEnabled={gameState.settings.hapticFeedback}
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
                    !p.isAlcalde &&
                    !p.isOracle &&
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

    const protocolExplanation = unseenProtocolForPlayer && onProtocolExplained ? (
        <div className="mt-3 w-full">
            <ProtocolExplanationCard
                protocolId={unseenProtocolForPlayer}
                theme={theme}
                onUnderstood={onProtocolExplained}
                onOpenManual={onOpenManual}
            />
        </div>
    ) : null;

    const sifonSelection = sifonPending ? (
        <SifonDecisionView
            player={currentPlayer}
            theme={theme}
            impostorCount={impostorCount}
            hintCount={gameState.pendingRound ? realHints(gameState.pendingRound.wordPair).length : 2}
            hasNextCandidate={getNextSifonCandidate(gameState.gameData, gameState.currentPlayerIndex) !== null}
            onDecision={(decision) => onSifonDecision(decision, gameState.sifonData?.activePlayerId)}
        />
    ) : null;

    const prismaSelection = prismaPending ? (
        <PrismaDecisionView
            player={currentPlayer}
            theme={theme}
            isLite={gameState.prismaData?.isLite}
            hintCount={gameState.pendingRound ? realHints(gameState.pendingRound.wordPair).length : 2}
            onDecision={(decision) => onPrismaDecision(decision, gameState.prismaData?.activePlayerId)}
        />
    ) : null;

    return (
        <div className="flex flex-col h-full items-center justify-center p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] relative z-10 overflow-y-auto">
            {auraExplosion}

            {/* PartyNotification vive solo en App (una instancia): aquí
                duplicaba el prompt y el TTS durante el revelado. */}

            <div
                key={gameState.currentPlayerIndex + (transitionName || '')}
                className={`w-full max-w-sm flex flex-col items-center ${isExiting ? 'card-exit' : 'card-enter'}`}
            >
                {(transitionName || firstGateOpen) ? (
                    <div className="w-full aspect-[3/4] flex flex-col items-center justify-center relative animate-in zoom-in-95 duration-500">
                        <div
                            className="absolute inset-0 rounded-[3rem] border border-white/10 backdrop-blur-xl"
                            style={{
                                boxShadow: `0 20px 50px -10px ${theme.accent}20`,
                                background: theme.cardBg
                            }}
                        />
                        <div className="relative z-10 flex flex-col items-center gap-10 w-full px-8">
                            <div className="relative flex items-center justify-center">
                                <div className="absolute inset-0 bg-white/10 blur-[60px] rounded-full" />
                                <div className="relative z-10">
                                    <Smartphone
                                        size={100}
                                        strokeWidth={1}
                                        style={{ color: readableAccent(theme), filter: `drop-shadow(0 0 15px ${theme.accent}40)` }}
                                        className="transform -rotate-6 transition-transform duration-700"
                                    />
                                </div>
                                <div className="absolute -right-8 top-1/2 -translate-y-1/2 z-20 animate-pass-arrow">
                                    <div
                                        className="p-3 rounded-full border border-white/20 shadow-lg backdrop-blur-md"
                                        style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}
                                    >
                                        <ArrowRight size={24} style={{ color: theme.text }} strokeWidth={3} />
                                    </div>
                                </div>
                            </div>
                            <div className="text-center w-full space-y-4">
                                <div className="space-y-2">
                                    <p style={{ color: theme.text }} className="text-xs font-bold uppercase tracking-widest">
                                        PASA EL TELÉFONO A
                                    </p>
                                    <h2
                                        className="text-4xl font-black uppercase tracking-tight leading-none break-words"
                                        style={{ color: theme.text, fontFamily: theme.font, textShadow: `0 0 40px ${theme.accent}30` }}
                                    >
                                        {transitionName ?? currentPlayer.name}
                                    </h2>
                                </div>
                                <button
                                    ref={gateButtonRef}
                                    type="button"
                                    onClick={() => {
                                        if (transitionName) onTransitionConfirm?.();
                                        else setFirstGateOpen(false);
                                    }}
                                    className="px-6 py-3 min-h-[44px] rounded-full font-black uppercase tracking-widest text-sm active:scale-95 transition-transform"
                                    style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                                >
                                    Soy {transitionName ?? currentPlayer.name}, ver mi carta
                                </button>
                            </div>
                        </div>
                    </div>
                ) : renunciaAcceptedCurrent ? (
                    <div className="w-full flex flex-col items-center gap-4 py-10 text-center">
                        <p className="text-sm font-bold uppercase tracking-widest" style={{ color: theme.text }}>
                            Ya memorizaste tu carta
                        </p>
                        <p className="text-sm max-w-xs leading-relaxed" style={{ color: theme.sub }}>
                            Tu decisión queda registrada. Pasa el móvil cuando quieras.
                        </p>
                        {protocolExplanation}
                        <button
                            type="button"
                            onClick={() => handleNext(gameState.settings.memoryModeConfig.displayTime * 1000)}
                            className="min-h-[44px] px-6 py-3 rounded-full font-black uppercase tracking-widest text-sm active:scale-95 transition-transform"
                            style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                        >
                            Continuar
                        </button>
                    </div>
                ) : isArchitectCard && architectSelection ? (
                    showArchitectSelection ? (
                        <div className="w-full h-full animate-in fade-in slide-in-from-bottom-4 duration-400">
                            {protocolExplanation}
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
                            {protocolExplanation}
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
                            {protocolExplanation}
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
                            {protocolExplanation}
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
                        {hasSeenCurrentCard && protocolExplanation}
                        {hasSeenCurrentCard && hasSifonLeak && (
                            <div
                                className="mt-3 mx-auto w-full max-w-xs rounded-2xl p-4 flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2 duration-500"
                                style={{
                                    backgroundColor: theme.cardBg,
                                    border: '1px solid rgba(6,182,212,0.3)',
                                    boxShadow: '0 0 20px rgba(6,182,212,0.15)'
                                }}
                            >
                                <AlertTriangle size={16} style={{ color: readableAccent(theme), flexShrink: 0, marginTop: 2 }} />
                                <div>
                                    <p className="text-[9px] font-bold uppercase tracking-[0.2em] mb-1.5" style={{ color: readableAccent(theme) }}>
                                        🚨 Filtración Interceptada
                                    </p>
                                    <p className="text-[10px] leading-relaxed" style={{ color: theme.text }}>
                                        Uno de los impostores tiene estas pistas:{' '}
                                        <span className="font-bold" style={{ color: readableAccent(theme) }}>
                                            {currentPlayer.leakedSifonHints!.join(' • ')}
                                        </span>
                                    </p>
                                </div>
                            </div>
                        )}
                        {hasSeenCurrentCard && hasPrismaLeak && !isPrismaLiteLeak && (
                            <div
                                className="mt-3 mx-auto w-full max-w-xs rounded-2xl p-4 flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2 duration-500 overflow-hidden relative"
                                style={{
                                    backgroundColor: theme.cardBg,
                                    border: '1px solid rgba(6,182,212,0.3)',
                                    boxShadow: '0 0 25px rgba(6,182,212,0.2)'
                                }}
                            >
                                <div 
                                    className="absolute inset-0 opacity-5 pointer-events-none"
                                    style={{
                                        background: 'linear-gradient(90deg, rgba(239,68,68,1) 0%, rgba(245,158,11,1) 17%, rgba(16,185,129,1) 33%, rgba(6,182,212,1) 50%, rgba(59,130,246,1) 67%, rgba(139,92,246,1) 83%, rgba(236,72,153,1) 100%)',
                                        backgroundSize: '200% 100%',
                                    }}
                                />
                                <Sparkles size={16} style={{ color: readableAccent(theme), flexShrink: 0, marginTop: 2 }} className="relative z-10" />
                                <div className="relative z-10">
                                    <p className="text-[9px] font-bold uppercase tracking-[0.2em] mb-1.5" style={{ color: readableAccent(theme) }}>
                                        🌈 Resplandor del Prisma
                                    </p>
                                    <p className="text-[10px] leading-relaxed" style={{ color: theme.text }}>
                                        La luz refractada revela {currentPlayer.leakedPrismaHints!.length > 1 ? 'dos palabras clave' : 'una palabra clave'} del Infiltrado:{' '}
                                        <span className="font-extrabold tracking-wide" style={{ color: readableAccent(theme) }}>
                                            {currentPlayer.leakedPrismaHints!.join(' • ')}
                                        </span>
                                    </p>
                                </div>
                            </div>
                        )}
                        {hasSeenCurrentCard && isPrismaLiteLeak && (
                            <div
                                className="mt-3 mx-auto w-full max-w-xs rounded-2xl p-4 flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2 duration-500 overflow-hidden relative"
                                style={{
                                    backgroundColor: theme.cardBg,
                                    border: '1px solid rgba(6,182,212,0.3)',
                                    boxShadow: '0 0 25px rgba(6,182,212,0.2)'
                                }}
                            >
                                <div 
                                    className="absolute inset-0 opacity-5 pointer-events-none"
                                    style={{
                                        background: 'linear-gradient(90deg, rgba(239,68,68,1) 0%, rgba(245,158,11,1) 17%, rgba(16,185,129,1) 33%, rgba(6,182,212,1) 50%, rgba(59,130,246,1) 67%, rgba(139,92,246,1) 83%, rgba(236,72,153,1) 100%)',
                                        backgroundSize: '200% 100%',
                                    }}
                                />
                                <Sparkles size={16} style={{ color: readableAccent(theme), flexShrink: 0, marginTop: 2 }} className="relative z-10" />
                                <div className="relative z-10">
                                    <p className="text-[9px] font-bold uppercase tracking-[0.2em] mb-1.5" style={{ color: readableAccent(theme) }}>
                                        🌈 Resplandor del Prisma
                                    </p>
                                    <p className="text-[10px] leading-relaxed" style={{ color: theme.text }}>
                                        El impostor tiene las pistas:{' '}
                                        <span className="font-extrabold tracking-wide" style={{ color: readableAccent(theme) }}>
                                            {currentPlayer.leakedPrismaHints!.join(' y ')}
                                        </span>
                                    </p>
                                </div>
                            </div>
                        )}
                        {postMemoryViewTime !== null && (
                            <button
                                type="button"
                                onClick={() => {
                                    const time = postMemoryViewTime;
                                    setPostMemoryViewTime(null);
                                    handleNext(time);
                                }}
                                className="mt-4 mx-auto flex min-h-[44px] items-center px-6 py-3 rounded-full font-black uppercase tracking-widest text-sm active:scale-95 transition-transform"
                                style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                            >
                                Continuar
                            </button>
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
                        className="text-[9px] font-mono tracking-[0.3em] uppercase px-2.5 py-1 rounded-full border"
                        style={{ color: theme.text, backgroundColor: theme.cardBg, borderColor: theme.border }}
                    >
                        {gameState.currentPlayerIndex + 1}/{gameState.gameData.length}
                    </span>
                    <div className="flex items-center gap-2">
                        {gameState.gameData.map((_, i) => {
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

            {onAbandonRound && (
                <button
                    onClick={() => {
                        if (confirmAbandon) onAbandonRound();
                        else {
                            setConfirmAbandon(true);
                            later(() => setConfirmAbandon(false), 10000);
                        }
                    }}
                    className="absolute bottom-[calc(0.75rem+env(safe-area-inset-bottom))] right-3 z-20 min-h-[44px] max-w-[calc(100vw-1.5rem)] px-4 py-3 rounded-full border text-[10px] font-black uppercase tracking-widest text-center break-words transition-transform active:scale-95"
                    style={{ color: confirmAbandon ? alertTextColor(theme.text, 'error') : theme.text, backgroundColor: theme.cardBg, borderColor: confirmAbandon ? alertTextColor(theme.text, 'error') : theme.border }}
                >
                    {confirmAbandon ? 'Pulsa otra vez para abandonar sin confirmar' : 'Abandonar ronda'}
                </button>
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
                @keyframes scanline {
                    0% { transform: translateY(-100%); }
                    100% { transform: translateY(100%); }
                }
                .animate-scanline { animation: scanline 2s linear infinite; }
            `}</style>
        </div>
    );
});
