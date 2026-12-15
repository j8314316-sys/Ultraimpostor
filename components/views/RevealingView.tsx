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

import { playerColor } from '../../constants';
import { CONFIRM_WINDOW_MS } from '../../utils/confirmWindow';
import { Smartphone, EyeOff } from 'lucide-react';
import { RenunciaDecisionView } from '../RenunciaDecisionView';
import { ProtocolExplanationCard } from '../Onboarding';
import { readableOn, alertTextColor, readableAccent } from '../../utils/color';
import { useInitialFocus } from '../../hooks/useDialog';
import { useAutoHideOnBackground } from '../../hooks/useAutoHide';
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
    // Carta realmente visible ahora mismo (manteniendo / deslizada /
    // memorizando).
    const [cardVisible, setCardVisible] = useState(false);
    // Explicación de protocolo tapada por ocultado manual o segundo
    // plano: se destapa al volver a revelar la carta. Sin esto, la
    // explicación (que ahora vive tras ver la carta, no solo con ella
    // visible) quedaría en la miniatura de recientes o a la vista de
    // quien se acerca cuando el jugador oculta su carta swipe.
    const [explanationCovered, setExplanationCovered] = useState(false);
    // Ocultar una decisión a la puerta neutra sin perder la selección:
    // la decisión se desmonta (secreto fuera del DOM) y la selección
    // vive aquí hasta reabrir.
    const [decisionHidden, setDecisionHidden] = useState(false);
    const [savedArchitectSel, setSavedArchitectSel] = useState<number | null>(null);
    const [savedRenunciaSel, setSavedRenunciaSel] = useState<RenunciaDecision | null>(null);
    const [savedSifonSel, setSavedSifonSel] = useState<SifonDecision | null>(null);
    const [savedPrismaSel, setSavedPrismaSel] = useState<PrismaDecision | null>(null);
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
        setCardVisible(false);
        setExplanationCovered(false);
        setDecisionHidden(false);
        setSavedArchitectSel(null);
        setSavedRenunciaSel(null);
        setSavedSifonSel(null);
        setSavedPrismaSel(null);
        // La confirmación de abandono armada no pasa al siguiente
        // jugador: su temporizador se cancela al cambiar de índice
        // y sin este reset quedaría armada sin caducidad.
        setConfirmAbandon(false);
    }, [gameState.currentPlayerIndex]);
    // Decisión de protocolo en pantalla y app a segundo plano: se
    // vuelve sola a la puerta neutra (selección conservada), igual
    // que con el botón «Ocultar» manual.
    useAutoHideOnBackground(
        (showArchitectSelection || showSifonSelection ||
            showPrismaSelection || showRenunciaSelection) && !decisionHidden,
        () => setDecisionHidden(true)
    );
    // Abandono armado no sobrevive a un cambio de manos: al pasar a
    // puerta neutra (decision oculta o puerta de paso) se desarma,
    // para que quien recibe el movil no abandone de un toque.
    useEffect(() => {
        if (decisionHidden || firstGateOpen || transitionName) setConfirmAbandon(false);
    }, [decisionHidden, firstGateOpen, transitionName]);
    const isParty = gameState.settings.partyMode;
    const discreetMode = gameState.settings.discreetRevealMode ?? true;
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

    // --- PRISMA LOGIC ---
    const prismaPending =
        !!gameState.prismaData &&
        gameState.prismaData.decision === 'pending' &&
        currentPlayer.id === gameState.prismaData.activePlayerId;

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

    // Memoria: la filtración se lee dentro de la propia carta
    // (badge en MemoryRevealCard) mientras las palabras están
    // visibles; ya no hay pausa posterior que delate a quien la
    // recibió por tardar más en pasar el móvil. La explicación de
    // primera vez en Memoria se difiere a una ronda sin Memoria
    // (en decisiones sigue saliendo en su pantalla).
    const handleMemorized = (time: number) => {
        setCardVisible(false);
        handleNext(time);
    };

    const auraExplosion = isExiting && (
        <div className="fixed inset-0 z-0 flex items-center justify-center pointer-events-none overflow-hidden">
            <div
                style={{ backgroundColor: currentPlayerColor, animation: 'aura-expand 200ms ease-out forwards' }}
                className="w-64 h-64 rounded-full opacity-40"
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
            onRevealStart={() => setCardVisible(true)}
            onAbandonRound={onAbandonRound}
            seed={gameState.pendingRound?.id}
            partyAlcoholFree={gameState.settings.partyAlcoholFree}
            discreetMode={discreetMode}
        />
    ) : (gameState.settings.revealMethod === 'swipe' && !isArchitectCard && !isSifonCard && !isPrismaCard && !isRenunciaCard) ? (
        <SwipeRevealCard
            player={currentPlayer}
            theme={theme}
            color={currentPlayerColor}
            onRevealComplete={(time) => { setCardVisible(false); handleNext(time); }}
            onRevealStart={() => { setHasSeenCurrentCard(true); setCardVisible(true); setExplanationCovered(false); }}
            onRevealHide={() => { setCardVisible(false); setExplanationCovered(true); }}
            settings={gameState.settings}
            isParty={isParty}
            isLastPlayer={isLastPlayer}
            isRenunciaPending={isRenunciaPhase1}
            onOracleConfirm={onOracleConfirm}
        />
    ) : (
        <IdentityCard
            player={currentPlayer}
            theme={theme}
            color={currentPlayerColor}
            onRevealStart={() => { setCardVisible(true); setExplanationCovered(false); }}
            onRevealHide={() => { setCardVisible(false); setExplanationCovered(true); }}
            onRevealEnd={() => {
                setCardVisible(false);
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
            isRenunciaPending={!!(isRenunciaPhase1 || isRenunciaPhase2)}
            onOracleConfirm={(hint) => { setHasSeenCurrentCard(true); onOracleConfirm(hint); }}
            impostorEffectsEnabled={gameState.settings.impostorEffects}
            discreetMode={discreetMode}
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
            discreetMode={discreetMode}
            initialSelected={savedRenunciaSel}
            onSelectionChange={setSavedRenunciaSel}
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
            discreetMode={discreetMode}
            initialSelected={savedArchitectSel}
            onSelectionChange={setSavedArchitectSel}
            architect={currentPlayer}
            currentOptions={architectOptions}
            onRegenerate={onArchitectRegenerate}
            onConfirm={onArchitectConfirm}
            regenCount={architectRegenCount}
            theme={theme}
        />
    ) : null;

    const impostorCount = gameState.gameData.filter(p => p.isImp).length;

    // Con la carta ya tapada tras verla (hold soltado), la
    // explicación sigue en pantalla: a segundo plano se tapa sola,
    // igual que la carta. Con la carta visible manda el auto-tapado
    // de cada carta (onRevealHide cubre la explicación).
    useAutoHideOnBackground(
        hasSeenCurrentCard && !cardVisible && !explanationCovered
            && !!unseenProtocolForPlayer,
        () => setExplanationCovered(true)
    );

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
            discreetMode={discreetMode}
            initialSelected={savedSifonSel}
            onSelectionChange={setSavedSifonSel}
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
            discreetMode={discreetMode}
            initialSelected={savedPrismaSel}
            onSelectionChange={setSavedPrismaSel}
            player={currentPlayer}
            theme={theme}
            isLite={gameState.prismaData?.isLite}
            hintCount={gameState.pendingRound ? realHints(gameState.pendingRound.wordPair).length : 2}
            onDecision={(decision) => onPrismaDecision(decision, gameState.prismaData?.activePlayerId)}
        />
    ) : null;

    const cardChip = (
        <span
            className="ev-chip ev-nums border"
            style={{ color: theme.text, backgroundColor: theme.cardBg, borderColor: theme.border }}
        >
            {`Carta ${gameState.currentPlayerIndex + 1} de ${gameState.gameData.length}`}
        </span>
    );

    // Puerta neutra idéntica para pase, primera carta y «Ocultar»
    // una decisión: nombre público y nada que señale qué hay detrás.
    const neutralGate = (name: string, onConfirm: () => void, withRef = false) => (
        <div className="w-full aspect-[3/4] max-h-[calc(100dvh-10rem)] flex flex-col items-center justify-center relative animate-in zoom-in-95 duration-500">
            <div
                className="ev-dialog absolute inset-0 border"
                style={{ background: theme.cardBg, borderColor: theme.border }}
            />
            <div className="relative z-10 flex flex-col items-center gap-10 w-full px-8">
                <Smartphone
                    size={100}
                    strokeWidth={1}
                    style={{ color: readableAccent(theme) }}
                    className="transform -rotate-6"
                />
                <div className="text-center w-full space-y-4">
                    <div className="space-y-2">
                        <p style={{ color: theme.sub }} className="ev-eyebrow">
                            Pasa el móvil a
                        </p>
                        <h2
                            className="font-extrabold tracking-tight leading-tight break-words max-w-full"
                            style={{ color: theme.text, fontFamily: theme.font, fontSize: 'clamp(1.75rem, 10vw, 2.5rem)' }}
                        >
                            {name}
                        </h2>
                    </div>
                    <button
                        ref={withRef ? gateButtonRef : undefined}
                        type="button"
                        onClick={onConfirm}
                        className="ev-btn ev-btn-primary min-h-[52px] px-7 text-base max-w-full break-words"
                        style={{ borderRadius: 999, backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                    >
                        Soy {name}, ver mi carta
                    </button>
                </div>
            </div>
        </div>
    );

    // Decisión con chip, «Ocultar» a puerta neutra (selección
    // conservada en este componente, secreto desmontado) y la
    // explicación de primera vez en su pantalla privada.
    const decisionScreen = (selection: React.ReactNode) => decisionHidden
        ? neutralGate(currentPlayer.name, () => setDecisionHidden(false))
        : (
            <div className="w-full h-full animate-in fade-in slide-in-from-bottom-4 duration-400 flex flex-col">
                <div className="flex items-center justify-between gap-3 px-1 pb-2">
                    {cardChip}
                    <button
                        type="button"
                        onClick={() => setDecisionHidden(true)}
                        className="ev-btn ev-btn-ghost min-h-[44px] px-3 border text-xs"
                        style={{ borderColor: theme.border, color: theme.text, backgroundColor: theme.cardBg }}
                    >
                        <EyeOff size={14} aria-hidden="true" /> Ocultar
                    </button>
                </div>
                {protocolExplanation}
                {selection}
            </div>
        );

    const transitioningCard = (active: boolean) => (
        <div
            className="w-full transition-opacity duration-150 ease-out"
            style={{ opacity: active ? 0 : 1 }}
        >
            {standardCard}
        </div>
    );

    const architectEmpty = gameState.phase === 'architect'
        && currentPlayer.isArchitect && !architectOptions;

    return (
        // Sin scroll de pantalla (bug OnePlus 9): la raíz no desplaza;
        // solo la zona central admite scroll vertical de rescate
        // (texto grande/nombres largos) y el pie —chip, puntos y
        // Abandonar— queda siempre visible dentro de la safe-area.
        <div className="flex flex-col h-full max-h-full items-center px-6 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] relative z-10 overflow-hidden">
            {auraExplosion}

            {/* PartyNotification vive solo en App (una instancia): aquí
                duplicaba el prompt y el TTS durante el revelado. */}

            {/* Zona de scroll a todo el ancho de pantalla (-mx-6 compensa
                el px-6 de la raíz y el px-6 propio restaura la columna
                de 364px): el recorte overflow-x queda en el borde de
                pantalla, no en el borde de la carta. Antes recortaba
                justo donde la máscara del aura aún era opaca y se veía
                la línea de corte en el OnePlus 9 (2026-12-15). */}
            <div className="flex-1 min-h-0 w-[calc(100%+3rem)] -mx-6 px-6 overflow-y-auto overflow-x-hidden flex flex-col">
            <div
                key={gameState.currentPlayerIndex + (transitionName || '')}
                className={`w-full max-w-sm m-auto flex flex-col items-center justify-center py-1 ${isExiting ? 'card-exit' : 'card-enter'}`}
            >
                {(transitionName || firstGateOpen) ? (
                    neutralGate(transitionName ?? currentPlayer.name, () => {
                        if (transitionName) onTransitionConfirm?.();
                        else setFirstGateOpen(false);
                    }, true)
                ) : architectEmpty ? (
                    <div className="w-full flex flex-col items-center gap-3 py-10 text-center">
                        <p className="ev-section-title" style={{ color: theme.text }}>
                            No se pudo preparar esta carta
                        </p>
                        <p className="text-sm max-w-xs leading-relaxed" style={{ color: theme.sub }}>
                            Algo falló al repartir. Abandona la ronda y vuelve a empezar desde la sala.
                        </p>
                    </div>
                ) : isArchitectCard && architectSelection ? (
                    showArchitectSelection
                        ? decisionScreen(architectSelection)
                        : transitioningCard(isArchitectTransitioning)
                ) : isSifonCard && sifonSelection ? (
                    showSifonSelection
                        ? decisionScreen(sifonSelection)
                        : transitioningCard(isSifonTransitioning)
                ) : isPrismaCard && prismaSelection ? (
                    showPrismaSelection
                        ? decisionScreen(prismaSelection)
                        : transitioningCard(isPrismaTransitioning)
                ) : isRenunciaCard && renunciaBack ? (
                    showRenunciaSelection
                        ? decisionScreen(renunciaBack)
                        : transitioningCard(isRenunciaTransitioning)
                ) : (
                    // Carta estándar. La filtración se lee dentro de la
                    // carta (RoleContent/Memoria). La explicación de
                    // primera vez se monta DESPUÉS de ver la carta
                    // (hasSeenCurrentCard), no solo con ella visible:
                    // en hold el dedo está ocupado y al soltar se
                    // desmontaba sin poder leerla ni pulsar
                    // «Entendido»; en Memoria competía con la cuenta
                    // atrás (ahí hasSeen nunca se marca y se difiere,
                    // como ya se pretendía). En swipe hasSeen se marca
                    // al revelar y el dedo queda libre. Se tapa al
                    // ocultar la carta o pasar a segundo plano.
                    <div className="relative w-full">
                        {standardCard}
                        {hasSeenCurrentCard && !explanationCovered
                            && protocolExplanation}
                    </div>
                )}
            </div>
            </div>

            {!transitionName && !decisionHidden &&
             (!isArchitectCard || !showArchitectSelection) &&
             (!isSifonCard || !showSifonSelection) &&
             (!isPrismaCard || !showPrismaSelection) &&
             (!isRenunciaCard || !showRenunciaSelection) && (
                <div className="mt-3 flex items-center justify-center gap-3 shrink-0 max-w-full">
                    {cardChip}
                    <div aria-hidden="true" className="flex items-center justify-center gap-1.5 max-w-full flex-wrap">
                        {gameState.gameData.map((player, i) => {
                            const isActive = i === gameState.currentPlayerIndex;
                            return (
                                <div
                                    key={player.id}
                                    className={`rounded-full ${isActive ? 'w-3.5 h-3.5' : 'w-2 h-2'}`}
                                    style={{
                                        // Pasado/futuro neutros de tema; solo
                                        // el activo lleva su color de jugador.
                                        backgroundColor: isActive
                                            ? playerColor(player, i, theme)
                                            : theme.border,
                                        opacity: isActive ? 1 : 0.55,
                                    }}
                                />
                            );
                        })}
                    </div>
                </div>
            )}

            {onAbandonRound && (
                <button
                    type="button"
                    onClick={() => {
                        if (confirmAbandon) onAbandonRound();
                        else {
                            setConfirmAbandon(true);
                            later(() => setConfirmAbandon(false), CONFIRM_WINDOW_MS);
                        }
                    }}
                    className="ev-btn ev-btn-ghost mt-3 shrink-0 min-h-[44px] max-w-full px-4 border text-xs break-words"
                    style={{ color: confirmAbandon ? alertTextColor(theme.text, 'error') : theme.text, backgroundColor: theme.cardBg, borderColor: confirmAbandon ? alertTextColor(theme.text, 'error') : theme.border }}
                >
                    {confirmAbandon ? 'Pulsa otra vez para abandonar la ronda' : 'Abandonar ronda'}
                </button>
            )}

            <style>{`
                /* Paso de mano: salida 200ms + entrada 260ms (antes
                   300+300 con la espera de App: 600ms entre cartas).
                   Direccion coherente: sale a la izquierda, entra
                   desde la derecha, como pasar el movil. */
                .card-enter { animation: slideInRight 260ms cubic-bezier(0.16, 1, 0.3, 1) both; }
                .card-exit { animation: slideOutLeft 200ms cubic-bezier(0.7, 0, 0.84, 0) both; }
                @keyframes slideInRight {
                    from { opacity: 0; transform: translateX(20px) scale(0.985) rotate(0.6deg); }
                    to { opacity: 1; transform: translateX(0) scale(1) rotate(0deg); }
                }
                @keyframes slideOutLeft {
                    from { opacity: 1; transform: translateX(0) scale(1) rotate(0deg); }
                    to { opacity: 0; transform: translateX(-20px) scale(0.985) rotate(-0.6deg); }
                }
                /* Completa dentro de la salida (200ms): antes duraba
                   600ms y se desmontaba a mitad, con corte visible,
                   escalando un circulo solido x20 a pantalla completa. */
                @keyframes aura-expand {
                    0% { transform: scale(0.6); opacity: 0; }
                    35% { opacity: 0.35; }
                    100% { transform: scale(5); opacity: 0; }
                }
            `}</style>
        </div>
    );
});
