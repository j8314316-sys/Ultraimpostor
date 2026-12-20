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
import { OracleDecisionView } from '../OracleDecisionView';

import { playerColor } from '../../constants';
import { CONFIRM_WINDOW_MS } from '../../utils/confirmWindow';
import { Smartphone } from 'lucide-react';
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
    onSifonDecision: (decision: SifonDecision, expectedActivePlayerId: string) => void;
    onPrismaDecision: (decision: PrismaDecision, expectedActivePlayerId: string) => void;
    architectOptions: [{ categoryName: string, wordPair: CategoryData }, { categoryName: string, wordPair: CategoryData }] | null;
    onAbandonRound?: () => void;
    architectRegenCount: number;
    isExiting: boolean;
    transitionName?: string | null;
    /** Puerta inicial ya hecha en la escena de barajado → pase. */
    initialGateOpen?: boolean;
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
    initialGateOpen = true,
    onTransitionConfirm,
    onboarding,
    onProtocolExplained,
    onOpenManual
}) => {
    const [hasSeenCurrentCard, setHasSeenCurrentCard] = useState(false);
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
    // Decisión especial abierta dentro de la carcasa del método:
    // a segundo plano se oculta a la puerta neutra, como antes.
    const [decisionOpen, setDecisionOpen] = useState(false);
    const [savedArchitectSel, setSavedArchitectSel] = useState<number | null>(null);
    const [savedRenunciaSel, setSavedRenunciaSel] = useState<RenunciaDecision | null>(null);
    const [savedSifonSel, setSavedSifonSel] = useState<SifonDecision | null>(null);
    const [savedPrismaSel, setSavedPrismaSel] = useState<PrismaDecision | null>(null);
    const [savedOracleSel, setSavedOracleSel] = useState<number | null>(null);
    // Puerta neutra también antes del primer jugador (antes solo
    // entre jugadores vía transitionName en App): al montar el
    // revelado se muestra «Pasa el móvil a X» y se entra tocando.
    const [firstGateOpen, setFirstGateOpen] = useState(
        // Primera carta siempre tras puerta, también con la puerta
        // entre jugadores apagada: quien pulsa EMPEZAR o confirma en
        // Arquitecto/Oráculo no debe quedar frente a la carta ajena.
        // passPhoneMode gobierna solo los pases entre jugadores.
        () => initialGateOpen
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
        setCardVisible(false);
        setExplanationCovered(false);
        setDecisionHidden(false);
        setDecisionOpen(false);
        setSavedArchitectSel(null);
        setSavedRenunciaSel(null);
        setSavedSifonSel(null);
        setSavedPrismaSel(null);
        setSavedOracleSel(null);
        // La confirmación de abandono armada no pasa al siguiente
        // jugador: su temporizador se cancela al cambiar de índice
        // y sin este reset quedaría armada sin caducidad.
        setConfirmAbandon(false);
    }, [gameState.currentPlayerIndex]);
    // Decisión de protocolo en pantalla y app a segundo plano: se
    // vuelve sola a la puerta neutra (selección conservada), igual
    // que con el botón «Ocultar» manual.
    useAutoHideOnBackground(
        decisionOpen && !decisionHidden,
        () => { setDecisionOpen(false); setDecisionHidden(true); }
    );
    // Abandono armado no sobrevive a un cambio de manos: al pasar a
    // puerta neutra (decision oculta o puerta de paso) se desarma,
    // para que quien recibe el movil no abandone de un toque.
    useEffect(() => {
        if (decisionHidden || firstGateOpen || transitionName) setConfirmAbandon(false);
    }, [decisionHidden, firstGateOpen, transitionName]);
    const isParty = gameState.settings.partyMode;
    const discreetMode = gameState.settings.discreetRevealMode ?? true;
    const isMemoryMode = (gameState.pendingRound?.memoryModeConfig ?? gameState.settings.memoryModeConfig)?.enabled;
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
            memoryEnabled: (gameState.pendingRound?.memoryModeConfig ?? gameState.settings.memoryModeConfig)?.enabled,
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

    // Silueta igualada (2026-12-15): la decisión especial vive
    // dentro de la carcasa del método elegido —tapa swipe, carta
    // Memoria o carta hold— tras el gesto normal de revelado. Antes
    // Arquitecto/Sifón/Prisma/Renuncia caían a carta hold y luego a
    // una pantalla de decisión a pantalla completa: de reojo se
    // sabía que ese jugador tenía decisión. El orden de información
    // no cambia: Sifón/Prisma/Arquitecto deciden antes de ver su
    // palabra y Renuncia después de ver su carta inicial; al
    // confirmar, el rol se ve en la misma carcasa sin segundo gesto
    // de revelado observable.
    const hideDecision = () => { setDecisionOpen(false); setDecisionHidden(true); };
    const impostorCount = gameState.gameData.filter(p => p.isImp).length;

    const renunciaBack = isRenunciaCard ? (
        <RenunciaDecisionView
            discreetMode={discreetMode}
            compact
            onHide={hideDecision}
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
    ) : null;

    const architectSelection = isArchitectCard && architectOptions ? (
        <ArchitectCuration
            discreetMode={discreetMode}
            compact
            onHide={hideDecision}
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

    const sifonSelection = sifonPending ? (
        <SifonDecisionView
            discreetMode={discreetMode}
            compact
            onHide={hideDecision}
            initialSelected={savedSifonSel}
            onSelectionChange={setSavedSifonSel}
            player={currentPlayer}
            theme={theme}
            impostorCount={impostorCount}
            hintCount={gameState.pendingRound ? realHints(gameState.pendingRound.wordPair).length : 2}
            hasNextCandidate={getNextSifonCandidate(gameState.gameData, gameState.currentPlayerIndex) !== null}
            onDecision={(decision) => gameState.sifonData && onSifonDecision(decision, gameState.sifonData.activePlayerId)}
        />
    ) : null;

    const prismaSelection = prismaPending ? (
        <PrismaDecisionView
            discreetMode={discreetMode}
            compact
            onHide={hideDecision}
            initialSelected={savedPrismaSel}
            onSelectionChange={setSavedPrismaSel}
            player={currentPlayer}
            theme={theme}
            isLite={gameState.prismaData?.isLite}
            hintCount={gameState.pendingRound ? realHints(gameState.pendingRound.wordPair).length : 2}
            onDecision={(decision) => gameState.prismaData && onPrismaDecision(decision, gameState.prismaData.activePlayerId)}
        />
    ) : null;

    // Oráculo en Memoria: la decisión va dentro de la carcasa
    // Memoria antes de memorizar (en hold/swipe vive en la propia
    // carta). Pistas reales del reparto, regeneradas si el
    // Arquitecto cambió la palabra en su turno.
    const oracleMemoryPending = !!isMemoryMode &&
        currentPlayer.isOracle && !currentPlayer.oracleHintChosen;
    const oracleSelection = oracleMemoryPending ? (
        <OracleDecisionView
            discreetMode={discreetMode}
            compact
            onHide={hideDecision}
            initialSelected={savedOracleSel}
            onSelectionChange={setSavedOracleSel}
            player={currentPlayer}
            availableHints={gameState.oracleSetup?.oraclePlayerId === currentPlayer.id
                ? gameState.oracleSetup.availableHints
                : realHints(gameState.pendingRound?.wordPair ?? { civ: currentPlayer.realWord, imp: '' }).slice(0, 3)}
            theme={theme}
            onConfirm={onOracleConfirm}
        />
    ) : null;

    const decisionContent = architectSelection ?? oracleSelection
        ?? sifonSelection ?? prismaSelection ?? renunciaBack ?? undefined;

    // Pistas reales para la carta hold/swipe del Oráculo: sin esto
    // la carta inventaba candidatas (categoría, «Ruido»…) cuando la
    // palabra tenía menos de 3 pistas reales.
    const oracleHints = gameState.oracleSetup?.oraclePlayerId === currentPlayer.id
        ? gameState.oracleSetup.availableHints
        : undefined;

    // Al confirmarse la decisión deja de estar pendiente: la
    // carcasa pasa a mostrar el rol y el auto-ocultado se desarma.
    useEffect(() => {
        if (!decisionContent) setDecisionOpen(false);
    }, [decisionContent]);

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
        <div data-protocol-explanation className="mt-3 w-full shrink-0 max-h-[38%] overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y no-scrollbar">
            <ProtocolExplanationCard
                protocolId={unseenProtocolForPlayer}
                theme={theme}
                onUnderstood={onProtocolExplained}
                onOpenManual={onOpenManual}
            />
        </div>
    ) : null;

    // Carta estirada solo con la decisión ya abierta tras el gesto
    // del método (propuesta de Jose, 2026-12-19): antes de revelar
    // la silueta es idéntica para todos y el estiramiento no delata
    // que hay decisión; dentro, las opciones se ven de un vistazo.
    const decisionStretched = decisionOpen && !!decisionContent && !decisionHidden;

    // Una sola carcasa por método para todos, con o sin decisión.
    const standardCard = isMemoryMode ? (
        <MemoryRevealCard
            player={currentPlayer}
            memoryConfig={gameState.pendingRound?.memoryModeConfig ?? gameState.settings.memoryModeConfig}
            theme={theme}
            decisionContent={decisionContent}
            decisionStretched={decisionStretched}
            onMemorized={(time) => {
                if (isRenunciaPhase1) setDecisionOpen(true);
                handleMemorized(time);
            }}
            onRevealStart={() => {
                setCardVisible(true);
                if (decisionContent) setDecisionOpen(true);
            }}
            onAbandonRound={onAbandonRound}
            seed={gameState.pendingRound?.id}
            partyAlcoholFree={gameState.settings.partyAlcoholFree}
            discreetMode={discreetMode}
        />
    ) : gameState.settings.revealMethod === 'swipe' ? (
        <SwipeRevealCard
            player={currentPlayer}
            theme={theme}
            color={currentPlayerColor}
            decisionContent={decisionContent}
            decisionStretched={decisionStretched}
            onRenunciaContinue={() => { setDecisionOpen(true); onRenunciaRoleSeen(); }}
            onRevealComplete={(time) => { setCardVisible(false); handleNext(time); }}
            onRevealStart={() => {
                setHasSeenCurrentCard(true);
                setCardVisible(true);
                setExplanationCovered(false);
                if (decisionContent) setDecisionOpen(true);
            }}
            onRevealHide={() => { setCardVisible(false); setExplanationCovered(true); }}
            settings={gameState.settings}
            isParty={isParty}
            isLastPlayer={isLastPlayer}
            isRenunciaPending={isRenunciaPhase1}
            onOracleConfirm={onOracleConfirm}
            oracleHints={oracleHints}
        />
    ) : (
        <IdentityCard
            player={currentPlayer}
            theme={theme}
            color={currentPlayerColor}
            decisionContent={decisionContent}
            decisionStretched={decisionStretched}
            onDecisionOpenChange={setDecisionOpen}
            onRevealStart={() => { setCardVisible(true); setExplanationCovered(false); }}
            onRevealHide={() => { setCardVisible(false); setExplanationCovered(true); }}
            onRevealEnd={() => {
                setCardVisible(false);
                if (!decisionContent
                    && (!currentPlayer.isOracle || currentPlayer.oracleHintChosen)) {
                    // Oráculo que ya eligió en su carta: al soltar
                    // queda vista y puede avanzar.
                    // Con decisión pendiente la carta aún no se ha
                    // visto: se abre la decisión dentro del marco.
                    setHasSeenCurrentCard(true);
                }
            }}
            nextAction={(time) => { setHasSeenCurrentCard(false); handleNext(time); }}
            readyForNext={hasSeenCurrentCard}
            isLastPlayer={isLastPlayer}
            isParty={gameState.settings.partyMode}
            partyAlcoholFree={gameState.settings.partyAlcoholFree}
            isRenunciaPending={!!isRenunciaPhase1}
            onOracleConfirm={(hint) => { setHasSeenCurrentCard(true); onOracleConfirm(hint); }}
            oracleHints={oracleHints}
            impostorEffectsEnabled={gameState.settings.impostorEffects}
            discreetMode={discreetMode}
            hapticEnabled={gameState.settings.hapticFeedback}
            revealSpeed={gameState.settings.holdRevealSpeed}
            specialHoldType={
                isArchitectCard ? 'architect' :
                isSifonCard ? 'sifon' :
                isPrismaCard ? 'prisma' :
                isRenunciaCard ? 'renuncia' : undefined
            }
        />
    );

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
        <div className="m-auto w-full max-w-[364px] h-full max-h-[485px] min-h-0 flex flex-col items-center justify-center relative animate-in zoom-in-95 duration-500">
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

    const architectEmpty = gameState.phase === 'architect'
        && currentPlayer.isArchitect && !architectOptions;

    return (
        // Sin scroll de pantalla (Jose, OnePlus 9, 2026-12-20): la
        // zona central NO desplaza; el alto se reparte por
        // construcción (flex-1 min-h-0) y la carta cede alto antes
        // que empujar Siguiente jugador o el pie fuera. El scroll,
        // si hace falta en pantallas bajas, vive dentro de la carta
        // (RoleContent/DecisionShell) o de la explicación.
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
            <div className="flex-1 min-h-0 w-[calc(100%+3rem)] -mx-6 px-6 overflow-hidden flex flex-col">
            <div
                key={gameState.currentPlayerIndex + (transitionName || '')}
                className={`w-full max-w-sm mx-auto h-full min-h-0 flex flex-col items-center justify-center py-1 ${isExiting ? 'card-exit' : 'card-enter'}`}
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
                ) : decisionHidden ? (
                    // Decisión oculta: misma puerta neutra que un pase
                    // de móvil; al reabrir se repite el gesto del
                    // método y la selección se conserva.
                    neutralGate(currentPlayer.name, () => setDecisionHidden(false))
                ) : (
                    // Carcasa del método para todos. La explicación de
                    // primera vez se monta tras ver la carta o con la
                    // decisión abierta dentro de la carcasa, y se tapa
                    // al ocultar o pasar a segundo plano.
                    <div className="relative w-full h-full min-h-0 flex flex-col">
                        <div className="flex-1 min-h-0 w-full flex flex-col">{standardCard}</div>
                        {(hasSeenCurrentCard || decisionOpen)
                            && !explanationCovered
                            && protocolExplanation}
                    </div>
                )}
            </div>
            </div>

            {/* Pie: en decisión se encoge a una sola fila (chip,
                puntos y Abandonar) con la misma animación que la
                carta estirada, para cederle el alto (Jose,
                2026-12-19). Piezas absolutas que se deslizan:
                normal, chip+puntos centrados y Abandonar debajo;
                estirado, chip a la izquierda, puntos al centro y
                Abandonar a la derecha, todo en 48px. */}
            <div
                className="relative mt-2 shrink-0 w-full max-w-sm"
                style={{
                    height: decisionStretched ? 48 : (!transitionName && !decisionHidden ? 92 : (onAbandonRound ? 44 : 0)),
                    transition: 'height var(--ev-dur-slow) var(--ev-ease-out)',
                }}
            >
                {!transitionName && !decisionHidden && (
                    <>
                        <span
                            className="absolute top-1"
                            style={{
                                left: decisionStretched ? 0 : '50%',
                                transform: decisionStretched ? 'translateX(0)' : 'translateX(calc(-100% - 6px))',
                                transition: 'left var(--ev-dur-slow) var(--ev-ease-out), transform var(--ev-dur-slow) var(--ev-ease-out)',
                            }}
                        >
                            {cardChip}
                        </span>
                        <div
                            aria-hidden="true"
                            className="absolute top-0 flex items-center justify-center gap-1.5 h-9 overflow-hidden"
                            style={{
                                left: '50%',
                                maxWidth: decisionStretched ? '30%' : '60%',
                                transform: decisionStretched ? 'translateX(-50%)' : 'translateX(6px)',
                                transition: 'transform var(--ev-dur-slow) var(--ev-ease-out), max-width var(--ev-dur-slow) var(--ev-ease-out)',
                            }}
                        >
                            {gameState.gameData.map((player, i) => {
                                const isActive = i === gameState.currentPlayerIndex;
                                return (
                                    <div
                                        key={player.id}
                                        className={`rounded-full shrink-0 ${isActive ? 'w-3.5 h-3.5' : 'w-2 h-2'}`}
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
                    </>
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
                        className="ev-btn ev-btn-ghost absolute min-h-[44px] px-4 border text-xs break-words"
                        style={{
                            color: confirmAbandon ? alertTextColor(theme.text, 'error') : theme.text,
                            backgroundColor: theme.cardBg,
                            borderColor: confirmAbandon ? alertTextColor(theme.text, 'error') : theme.border,
                            left: decisionStretched ? '100%' : '50%',
                            top: decisionStretched ? 0 : (!transitionName && !decisionHidden ? 48 : 0),
                            maxWidth: decisionStretched ? '46%' : '100%',
                            transform: decisionStretched ? 'translateX(-100%)' : 'translateX(-50%)',
                            transition: 'left var(--ev-dur-slow) var(--ev-ease-out), top var(--ev-dur-slow) var(--ev-ease-out), transform var(--ev-dur-slow) var(--ev-ease-out), max-width var(--ev-dur-slow) var(--ev-ease-out)',
                        }}
                    >
                        {confirmAbandon ? 'Pulsa otra vez para abandonar la ronda' : 'Abandonar ronda'}
                    </button>
                )}
            </div>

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
