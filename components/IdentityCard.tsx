import React, { useRef, useState, useEffect } from 'react';
import { GamePlayer, ThemeConfig } from '../types';
import { Fingerprint, Lock, Play, ArrowRight, Eye, EyeOff, MousePointerClick } from 'lucide-react';
import { buildOracleOptions, oracleConfirmDelayMs } from '../utils/oracleHints';
import { readableOn } from '../utils/color';
import { RoleContent } from './RoleContent';
import { revealImpostorEffect } from '../utils/effects';
import { playSoundEffect } from '../utils/audio';
import { vibrate } from '../utils/haptics';
import { useAutoHideOnBackground } from '../hooks/useAutoHide';

interface Props {
    player: GamePlayer;
    theme: ThemeConfig;
    color: string;
    onRevealStart: () => void;
    onRevealEnd: () => void;
    /** Se llama al taparse sola en segundo plano, sin avanzar. */
    onRevealHide?: () => void;
    nextAction: (viewTime: number) => void;
    readyForNext: boolean;
    isLastPlayer: boolean;
    isParty?: boolean;
    partyAlcoholFree?: boolean;
    onOracleConfirm?: (hint: string) => void;
    isRenunciaPending?: boolean;
    /** Pistas reales candidatas del Oráculo (0 si la categoría no
        tiene); sin esto la carta inventaba candidatas. */
    oracleHints?: string[];
    impostorEffectsEnabled?: boolean;
    /** Modo discreto (defecto): mismo color/vibración/efectos para todos los roles. */
    discreetMode?: boolean;
    hapticEnabled?: boolean;
    revealSpeed?: 'low' | 'medium' | 'high';
    isArchitectLoading?: boolean;
    /** Revisar carta: sin botón Siguiente ni su hueco invisible. */
    hideNextAction?: boolean;
    /** Hoja de revisión (solo lectura): elevación menor y contenido
        compacto para que todo quepa legible en la hoja, que es más
        baja que la pantalla de revelación (OnePlus 9, 2026-12-15). */
    reviewMode?: boolean;
    specialHoldType?: 'architect' | 'sifon' | 'renuncia' | 'prisma';
    /** Decisión especial dentro de la misma carcasa hold: mantener
        muestra la puerta neutra de siempre y al soltar la decisión
        se abre dentro del marco de la carta; al confirmar, el rol
        se ve en ese mismo marco sin exigir un segundo hold. */
    decisionContent?: React.ReactNode;
    onDecisionOpenChange?: (open: boolean) => void;
    /** Decisión abierta tras el gesto: la carta se estira y la
        cabecera se compacta para ver las opciones de un vistazo
        (propuesta de Jose, 2026-12-19). Solo tras revelar: antes
        del gesto la silueta es la de siempre. */
    decisionStretched?: boolean;
}

export const IdentityCard: React.FC<Props> = ({ 
    player, 
    theme, 
    color, 
    onRevealStart, 
    onRevealEnd,
    onRevealHide,
    nextAction, 
    readyForNext, 
    isLastPlayer, 
    isParty, 
    partyAlcoholFree = false,
    onOracleConfirm,
    oracleHints,
    isRenunciaPending,
    impostorEffectsEnabled = true,
    discreetMode = true,
    hapticEnabled = true,
    revealSpeed = 'medium',
    isArchitectLoading = false,
    hideNextAction = false,
    reviewMode = false,
    specialHoldType,
    decisionContent,
    onDecisionOpenChange,
    decisionStretched = false
}) => {
    const [isHolding, setIsHolding] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    // Posición de arrastre en refs: pointermove escribe el transform
    // directamente en el DOM, sin re-render por movimiento (Fase 4).
    const dragPos = useRef({ x: 0, y: 0 });
    const isHoldingRef = useRef(false);
    const glowRef = useRef<HTMLDivElement>(null);
    const shadowRef = useRef<HTMLDivElement>(null);
    
    // --- NUEVO ESTADO PARA LA ANIMACIÓN DE INTRODUCCIÓN ---
    const [isIntroAnim, setIsIntroAnim] = useState(true);
    
    const viewStartTime = useRef<number>(0);
    const totalViewTime = useRef<number>(0);

    const [oracleSelectionMade, setOracleSelectionMade] = useState(false);
    // Decisión especial abierta dentro del marco y rol final visible
    // en el marco tras confirmar (sin segundo hold observable).
    const [decisionOpen, setDecisionOpen] = useState(false);
    const [roleOpen, setRoleOpen] = useState(false);
    const [afterDecision, setAfterDecision] = useState(false);
    const hasHeldRef = useRef(false);
    const prevDecisionRef = useRef(!!decisionContent);
    const [oracleOptions, setOracleOptions] = useState<string[]>([]);
    const [isTransmitting, setIsTransmitting] = useState(false);

    const oracleTimerRef = useRef<number | null>(null);
    useEffect(() => () => {
        if (oracleTimerRef.current) window.clearTimeout(oracleTimerRef.current);
    }, [player.id]);
    const cardRef = useRef<HTMLDivElement>(null);
    const nextButtonRef = useRef<HTMLButtonElement>(null);
    const startPos = useRef({ x: 0, y: 0 });
    const isPointerDown = useRef(false);
    const activePointerId = useRef<number | null>(null);
    // Antirrebote de puerta neutra: el segundo toque de un doble
    // toque accidental aterriza sobre la carta recien montada y la
    // destapaba un instante, marcandola como vista sin leerla.
    const mountedAtRef = useRef(Date.now());

    const isPremium = theme.particleType === 'aura' || ['silk', 'stardust', 'foliage', 'aurora', 'goldleaf', 'plankton', 'ember'].includes(theme.particleType);

    // --- DETERMINAR COLOR DEL ROL ---
    const getRoleColor = () => {
        if (specialHoldType === 'architect') return '#10b981'; // Verde Arquitecto
        if (specialHoldType === 'sifon') return '#06b6d4'; // Cian Sifón
        if (specialHoldType === 'renuncia') return '#f59e0b'; // Ámbar Renuncia
        if (specialHoldType === 'prisma') return '#d946ef'; // Fucsia Prisma
        if (player.isImp) return '#ef4444'; // Rojo Impostor
        if (player.isOracle) return '#8b5cf6'; // Violeta Oráculo
        if (player.isAlcalde) return '#FFD700'; // Dorado Alcalde
        return '#10b981'; // Verde Civil
    };

    const roleColor = discreetMode ? color : getRoleColor();
    const activeColor = (isHolding || isArchitectLoading) ? roleColor : color;

    // Reinicios y temporizador de animación al cambiar de jugador
    useEffect(() => {
        mountedAtRef.current = Date.now();
        isHoldingRef.current = false;
        setIsHolding(false);
        dragPos.current = { x: 0, y: 0 };
        totalViewTime.current = 0;
        isPointerDown.current = false;
        activePointerId.current = null;
        setOracleSelectionMade(!!player.oracleHintChosen);
        setIsTransmitting(false);
        setDecisionOpen(false);
        setRoleOpen(false);
        setAfterDecision(false);
        hasHeldRef.current = false;
        prevDecisionRef.current = !!decisionContent;
        
        // Activar animación cinematográfica inicial
        setIsIntroAnim(true);
        const timer = setTimeout(() => {
            setIsIntroAnim(false);
        }, 800);

        // Reset siempre: sin opciones heredadas del jugador anterior.
        // Pistas reales del reparto; el fallback solo cubre rondas
        // restauradas sin datos de Oráculo.
        setOracleOptions(
            player.isOracle && !player.isImp
                ? (oracleHints ?? buildOracleOptions(player.category, player.realWord))
                : []
        );

        return () => clearTimeout(timer);
    }, [player.id]);

    useEffect(() => {
        const had = prevDecisionRef.current;
        prevDecisionRef.current = !!decisionContent;
        if (decisionContent && !had && hasHeldRef.current && !isHoldingRef.current) {
            // Renuncia: ya vio su carta inicial y pulsó avanzar; la
            // decisión se abre en esta misma carcasa.
            setDecisionOpen(true);
            onDecisionOpenChange?.(true);
        } else if (!decisionContent && had && decisionOpen) {
            setDecisionOpen(false);
            onDecisionOpenChange?.(false);
            setAfterDecision(true);
            setRoleOpen(true);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [decisionContent]);

    useEffect(() => {
        const handleGlobalRelease = (event: Event) => {
            // Solo suelta el puntero que empezó el gesto: un
            // segundo dedo no debe destapar la decisión ajena.
            if (activePointerId.current !== null) {
                const pid = (event as PointerEvent).pointerId;
                if (typeof pid !== 'number' || pid !== activePointerId.current) return;
            }
            if (isPointerDown.current) {
                isPointerDown.current = false;
                activePointerId.current = null;
                setIsDragging(false);
                dragPos.current = { x: 0, y: 0 };
                applyDragTransform();
                if (viewStartTime.current > 0) {
                    totalViewTime.current += Date.now() - viewStartTime.current;
                    viewStartTime.current = 0;
                }
                isHoldingRef.current = false;
                setIsHolding(false);
                // Soltar con el dedo llega por aquí, no por
                // endReveal: la decisión también se abre en el marco.
                if (decisionContent) {
                    setDecisionOpen(true);
                    onDecisionOpenChange?.(true);
                }
                onRevealEnd();
            }
        };
        window.addEventListener('pointerup', handleGlobalRelease);
        window.addEventListener('touchend', handleGlobalRelease);
        window.addEventListener('pointercancel', handleGlobalRelease);
        return () => {
            window.removeEventListener('pointerup', handleGlobalRelease);
            window.removeEventListener('touchend', handleGlobalRelease);
            window.removeEventListener('pointercancel', handleGlobalRelease);
        };
    }, [onRevealEnd, player.isOracle, oracleSelectionMade, isHolding, decisionContent, onDecisionOpenChange]);

    useEffect(() => {
        if (isHolding && player.isImp && impostorEffectsEnabled && !discreetMode) {
            revealImpostorEffect();
        }
    }, [isHolding, player.isImp, impostorEffectsEnabled, discreetMode]);

    const liftPx = reviewMode ? -16 : -40;
    const liftScale = reviewMode ? 1.01 : 1.03;
    const applyDragTransform = () => {
        const { x, y } = dragPos.current;
        const lift = isHoldingRef.current ? liftPx : 0;
        const scale = isHoldingRef.current ? liftScale : 1;
        if (cardRef.current) {
            cardRef.current.style.transform =
                `translate3d(${x}px, ${y + lift}px, 0) scale(${scale}) rotate(${x * 0.03}deg)`;
        }
        if (glowRef.current) {
            glowRef.current.style.transform =
                `translate3d(${x}px, ${y + lift}px, 0) rotate(${x * 0.05}deg)`;
        }
        if (shadowRef.current) {
            shadowRef.current.style.transform =
                `translate3d(${x}px, ${y + lift}px, 0) scale(${scale}) rotate(${x * 0.03}deg)`;
        }
    };
    const startReveal = () => {
        // Si el Oráculo ya eligió en la fase previa, su turno de
        // revelado es una carta normal de solo lectura: debe poder
        // abrirla y avanzar como todos.
        if (isHoldingRef.current || decisionOpen || roleOpen) return;
        hasHeldRef.current = true;
        isHoldingRef.current = true;
        viewStartTime.current = Date.now();
        setIsHolding(true);
        onRevealStart();
        // Sonido neutro idéntico para todos los roles.
        playSoundEffect('reveal');
        if (hapticEnabled) vibrate(discreetMode ? [40] : (player.isImp ? [50, 50, 50, 50, 100] : (player.isOracle ? [20, 50, 20] : [40])));
        requestAnimationFrame(applyDragTransform);
    };

    const endReveal = () => {
        if (!isHoldingRef.current) return;
        isHoldingRef.current = false;
        if (viewStartTime.current > 0) {
            totalViewTime.current += Date.now() - viewStartTime.current;
            viewStartTime.current = 0;
        }
        // Oraculo sin elegir: puede tapar su carta a voluntad (si
        // alguien se acerca); Siguiente sigue bloqueado hasta que
        // elija, porque readyForNext no se activa sin eleccion.
        setIsHolding(false);
        if (decisionContent) {
            // La decisión se abre dentro del marco al soltar: mismo
            // gesto y misma silueta que soltar una carta normal.
            setDecisionOpen(true);
            onDecisionOpenChange?.(true);
        }
        onRevealEnd();
        requestAnimationFrame(applyDragTransform);
    };

    // Segundo plano con la carta abierta: se tapa sin contar como
    // vista ni avanzar (antes, blur solo soltaba si el dedo seguía
    // apoyado; la carta del Oráculo bloqueada abierta y el
    // alternado por teclado/TalkBack quedaban reveladas al volver
    // —y en la miniatura de recientes—). Al regresar hay que
    // mantener de nuevo, como si nada hubiera pasado.
    const coverOnBackground = () => {
        if (roleOpen) { setRoleOpen(false); return; }
        if (!isHoldingRef.current) return;
        isPointerDown.current = false;
        setIsDragging(false);
        dragPos.current = { x: 0, y: 0 };
        if (viewStartTime.current > 0) {
            totalViewTime.current += Date.now() - viewStartTime.current;
            viewStartTime.current = 0;
        }
        isHoldingRef.current = false;
        setIsHolding(false);
        onRevealHide?.();
        requestAnimationFrame(applyDragTransform);
    };
    useAutoHideOnBackground(isHolding || roleOpen, coverOnBackground);

    const handlePointerDown = (e: React.PointerEvent) => {
        if (!reviewMode && Date.now() - mountedAtRef.current < 350) return;
        // Con la carta del Oráculo bloqueada abierta, los botones de
        // pista mandan: no capturar ni prevenir su click.
        if ((e.target as Element).closest('button')) return;
        if (isPointerDown.current) return;
        e.preventDefault();
        try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch (err) { }
        isPointerDown.current = true;
        activePointerId.current = e.pointerId;
        startPos.current = { x: e.clientX, y: e.clientY };
        startReveal();
    };

    const dragRafRef = useRef<number | null>(null);
    const handlePointerMove = (e: React.PointerEvent) => {
        if (!isPointerDown.current || e.pointerId !== activePointerId.current) return;
        const deltaX = e.clientX - startPos.current.x;
        const deltaY = e.clientY - startPos.current.y;
        if (!isDragging && Math.hypot(deltaX, deltaY) > 5) setIsDragging(true);
        // Arrastre acotado: la carta no debe pegarse a los bordes
        // del contenedor sin scroll, donde la sombra se recortaría.
        dragPos.current = {
            x: Math.max(-4, Math.min(4, deltaX * 0.4)),
            y: Math.max(-16, Math.min(32, deltaY * 0.4)),
        };
        // Coalescido a un fotograma: el muestreo táctil a 120 Hz
        // puede superar el refresco y escribir estilo entre frames.
        if (dragRafRef.current === null) {
            dragRafRef.current = requestAnimationFrame(() => {
                dragRafRef.current = null;
                applyDragTransform();
            });
        }
    };

    // Alternativa de teclado/lector: Enter/Espacio ALTERNA revelar/
    // ocultar en vez de exigir mantener pulsado. Mantener una tecla
    // mientras se navega el contenido con el lector es imposible, y
    // el doble toque de TalkBack llega como clic sintético
    // (detail 0), no como pulsación sostenida. El dedo sigue
    // funcionando como siempre: mantener revela, soltar oculta.
    const toggleReveal = () => {
        if (isHoldingRef.current) endReveal();
        else startReveal();
    };
    const handleKeyDown = (e: React.KeyboardEvent) => {
        if ((e.target as Element).closest('button')) return;
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
            e.preventDefault();
            toggleReveal();
        }
    };
    const handleKeyUp = (e: React.KeyboardEvent) => {
        if ((e.target as Element).closest('button')) return;
        if (e.key === 'Enter' || e.key === ' ') e.preventDefault();
    };

    const handlePointerUp = (e: React.PointerEvent) => {
        try { (e.currentTarget as Element).releasePointerCapture(e.pointerId); } catch (e) {}
    };

    const handleOracleOptionSelect = (hint: string) => {
        if (oracleSelectionMade || isTransmitting) return;
        if (!discreetMode) vibrate([50, 100, 50]);
        if (oracleTimerRef.current) window.clearTimeout(oracleTimerRef.current);
        const finish = () => {
            setIsTransmitting(false);
            setOracleSelectionMade(true);
            isHoldingRef.current = false;
            setIsHolding(false);
            onRevealEnd();
            if (onOracleConfirm) onOracleConfirm(hint);
        };
        // En discreto no hay espera de transmisión: era una firma
        // temporal que solo marcaba a este jugador (lote A).
        const delayMs = oracleConfirmDelayMs(discreetMode);
        if (delayMs === 0) {
            finish();
            return;
        }
        setIsTransmitting(true);
        oracleTimerRef.current = window.setTimeout(finish, delayMs);
    };

    const isButtonVisible = ((readyForNext || afterDecision) && !isHolding && !isDragging && !decisionOpen) && (!player.isOracle || oracleSelectionMade);

    // Al aparecer SIGUIENTE tras elegir pista del Oráculo, el botón
    // de pista enfocado se desmonta y el foco caía a <body>: se
    // recoge en SIGUIENTE solo si nadie tiene el foco.
    useEffect(() => {
        if (isButtonVisible && document.activeElement === document.body) {
            nextButtonRef.current?.focus({ preventScroll: true });
        }
    }, [isButtonVisible]);
    const isOracleLockedOpen = player.isOracle && !oracleSelectionMade && isHolding;
    const stretched = decisionStretched && !reviewMode;
    // Estiramiento de decisión: 485 -> 588 px a 412×915 (+103),
    // con la duración lenta del sistema de movimiento; modo
    // ligero y movimiento reducido lo dejan casi instantáneo
    // (index.css recorta toda transición). En pantallas bajas el
    // tope 100dvh-14rem deja el scroll interior de DecisionShell
    // como red de seguridad, sin solapes.
    const stretchTransition = 'height var(--ev-dur-slow) var(--ev-ease-out)';

    // Carta a tamaño completo (364px a 412px): quedan 24px por
    // lado hasta el borde de pantalla. Spread negativo para que
    // el alcance de la sombra (blur + spread <= 14px) muera dentro
    // de ese margen, también con la carta elevada x1.03 al
    // mantener, sin encoger la carta (petición de Jose tras PR #16).
    const idleShadowOuter = `0 0 18px -7px ${color}40, 0 0 28px -17px ${color}20`;
    const revealShadowOuter = `0 0 22px -8px ${roleColor}, 0 0 34px -20px ${roleColor}55`;
    const insetShadow = (isHolding || isArchitectLoading) ? `inset 0 0 40px ${roleColor}30` : `inset 0 0 30px ${color}10`;

    const premiumStyle: React.CSSProperties = isPremium ? {
        backgroundImage: `linear-gradient(135deg, ${theme.cardBg} 0%, ${activeColor}10 100%)`,
        border: `2px solid ${activeColor}`,
        boxShadow: insetShadow,
        backgroundClip: 'padding-box',
        WebkitBackgroundClip: 'padding-box',
    } : {
        backgroundImage: `linear-gradient(135deg, ${theme.cardBg} 0%, ${activeColor}15 100%)`,
        border: `2px solid ${activeColor}`,
        borderColor: activeColor, 
        boxShadow: insetShadow,
        backgroundClip: 'padding-box',
        WebkitBackgroundClip: 'padding-box',
    };

    const getTransitionDuration = () => {
        if (revealSpeed === 'high') return '0.3s';
        if (revealSpeed === 'low') return '1.2s';
        return '0.6s'; 
    };
    
    const transitionDuration = getTransitionDuration();

    const currentTransition = isDragging
        ? 'none'
        : isHolding
            ? 'transform 0.3s cubic-bezier(0.25, 1, 0.5, 1)'
            : `transform ${transitionDuration} cubic-bezier(0.175, 0.885, 0.32, 1.275)`;

    // Aire superior reservado = subida del cartel al mantener
    // (32px; 16 en revisión): sin él, cuando el contenido llena
    // la zona de scroll el cartel elevado sale por el borde
    // superior y queda recortado (OnePlus 9, 2026-12-15).
    return (
        <div className={`flex flex-col items-center justify-center ${reviewMode ? 'gap-3 pt-4' : stretched ? 'gap-3 pt-2 h-full min-h-0' : 'gap-6 pt-8 h-full min-h-0'} w-full max-w-sm z-10 relative`} style={{ transition: 'gap var(--ev-dur-slow) var(--ev-ease-out), padding-top var(--ev-dur-slow) var(--ev-ease-out)' }}>
            
            {/* ENCABEZADO CON ANIMACIÓN CINEMATOGRÁFICA Y AURA */}
            {/* Al mantener, la carta se eleva 40px (+7,3 de escala):
                con gap de 24px y el cartel subiendo 32px quedan
                ~11px limpios sin solape (antes gap 16 + subida 24
                dejaba el cartel montado sobre el borde, OnePlus 9
                2026-12-15). En revisión la elevación es menor y el
                cartel sube menos. */}
            <div className={`relative z-20 shrink-0 text-center origin-center ${isHolding ? (reviewMode ? 'scale-95 -translate-y-4' : 'scale-95 -translate-y-8') : 'scale-100 translate-y-0'} rounded-[2rem] border px-6 ${stretched ? 'py-2' : 'py-3'} max-w-full overflow-hidden`} style={{ backgroundColor: theme.cardBg, borderColor: theme.border, transition: 'transform 300ms ease-out, padding var(--ev-dur-slow) var(--ev-ease-out)' }}>
                {/* En decisión «TU CARTA» desaparece y el nombre se
                    eleva: el hueco va a la carta estirada. */}
                <p aria-hidden={stretched} style={{ color: theme.sub, maxHeight: stretched ? 0 : 24, opacity: stretched ? 0 : 1, marginBottom: stretched ? 0 : 8, overflow: 'hidden', transition: 'max-height var(--ev-dur-slow) var(--ev-ease-out), opacity var(--ev-dur-fast) ease-out, margin-bottom var(--ev-dur-slow) var(--ev-ease-out)' }} className="ev-eyebrow">Tu carta</p>
                
                {/* Contenedor relativo para alojar el Aura debajo del texto */}
                <div className="relative flex justify-center items-center min-h-10 w-full">
                    
                    {/* CAPA 1: AURA INFERIOR (Solo visible durante la Intro) */}
                    <h2
                        className="font-bold absolute pointer-events-none text-center leading-tight"
                        style={{
                            fontSize: stretched ? 'clamp(1.25rem, 7vw, 1.75rem)' : 'clamp(1.5rem, 8vw, 2.25rem)',
                            fontFamily: theme.font,
                            color: 'transparent',
                            // Usamos un easing elástico/smooth para el tamaño
                            transition: 'transform 700ms cubic-bezier(0.16, 1, 0.3, 1), opacity 700ms cubic-bezier(0.16, 1, 0.3, 1), text-shadow 700ms cubic-bezier(0.16, 1, 0.3, 1)',
                            transform: isIntroAnim ? 'scale(1.5) translateY(4px)' : 'scale(1) translateY(0)',
                            // La sombra se proyecta intensamente hacia abajo
                            textShadow: isIntroAnim ? `0 25px 40px ${activeColor}, 0 10px 20px ${activeColor}80` : 'none',
                            opacity: isIntroAnim ? 0.9 : 0,
                            zIndex: 0
                        }}
                        aria-hidden="true"
                    >
                        {player.name}
                    </h2>
                    
                    {/* CAPA 2: NOMBRE PRINCIPAL (Con gradiente brillante animado) */}
                    <h2
                        className={`font-bold relative z-10 break-words max-w-full text-center leading-tight `}
                        style={{
                            fontSize: stretched ? 'clamp(1.25rem, 7vw, 1.75rem)' : 'clamp(1.5rem, 8vw, 2.25rem)',
                            fontFamily: theme.font,
                            transition: 'font-size var(--ev-dur-slow) var(--ev-ease-out), transform 700ms cubic-bezier(0.16, 1, 0.3, 1), color 300ms ease',
                            transform: isIntroAnim ? 'scale(1.2)' : 'scale(1)',
                            // QA: el degradado blanco→color se lavaba sobre
                            // las manchas pastel. Nombre en color de texto
                            // del tema, siempre legible sobre la pastilla.
                            color: theme.text,
                            WebkitTextFillColor: 'initial',
                        }}
                    >
                        {player.name}
                    </h2>
                </div>
            </div>

            {/* Tamaño de antes del PR #16: todo el ancho útil
                (364px a 412px), acotado solo por el alto. */}
            {/* Alto por construcción (Jose, 2026-12-20): la carta es
                el único elemento flexible (flex-1 min-h-0) con tope
                485/588 y ancho completo 364 a 412; si la pantalla es
                baja cede alto ella y el contenido desplaza dentro,
                nunca empuja Siguiente jugador fuera ni crea scroll
                de página. En revisión conserva su proporción. */}
            <div className={`${reviewMode ? 'aspect-[3/4]' : 'flex-1 min-h-0 w-full max-w-[364px]'} relative mx-auto`} style={{ width: reviewMode ? 'min(100%, calc((100dvh - 24rem) * 0.75))' : undefined, maxHeight: reviewMode ? undefined : stretched ? 588 : 485, transition: `transform 0.3s ease-out, max-height var(--ev-dur-slow) var(--ev-ease-out)` }}>
                {/* Aura: se extiende 18px por lado y la máscara
                    horizontal la lleva a alfa 0 al final de esos 18px,
                    es decir 6px ANTES del borde de pantalla (margen
                    de 24px), sin encoger la carta ni añadir blur. El
                    recorte del contenedor va al borde de pantalla
                    (RevealingView), no al de la carta: si recortara
                    aquí, la máscara seguiría opaca y se vería la
                    línea de corte (OnePlus 9, 2026-12-15). */}
                <div ref={glowRef} aria-hidden="true" className="absolute pointer-events-none" style={{ width: 'calc(100% + 36px)', height: 'calc(100% + 36px)', top: -18, left: -18, background: `radial-gradient(ellipse 50% 50% at 50% 50%, ${activeColor}50 0%, ${activeColor}30 55%, ${activeColor}12 82%, transparent 96%)`, WebkitMaskImage: 'linear-gradient(90deg, transparent 0, black 18px, black calc(100% - 18px), transparent 100%)', maskImage: 'linear-gradient(90deg, transparent 0, black 18px, black calc(100% - 18px), transparent 100%)', zIndex: -1, transform: `translate3d(0px, ${isHolding ? liftPx : 0}px, 0)`, transition: isDragging ? 'none' : `${currentTransition}, background 0.5s ease`, opacity: 0.6, willChange: isHolding || isDragging ? 'transform' : 'auto' }} />
                
                {/* GPU-Accelerated Shadow Layers */}
                <div
                    ref={shadowRef}
                    aria-hidden="true"
                    className="absolute inset-0 pointer-events-none"
                    style={{
                        transform: `translate3d(0px, ${isHolding ? liftPx : 0}px, 0) scale(${isHolding ? liftScale : 1})`,
                        transition: currentTransition,
                        zIndex: 0
                    }}
                >
                    <div
                        className="absolute inset-0 transition-opacity duration-300 ease-out"
                        style={{
                            boxShadow: idleShadowOuter,
                            opacity: (isHolding || isArchitectLoading) ? 0 : 1,
                            // Sin willChange permanente: la transición
                            // de opacidad promueve la capa sola y en
                            // reposo no quedan dos capas de sombra
                            // retenidas en GPU.
                            borderRadius: theme.radius
                        }}
                    />
                    <div
                        className="absolute inset-0 transition-opacity duration-300 ease-out"
                        style={{
                            boxShadow: revealShadowOuter,
                            opacity: (isHolding || isArchitectLoading) ? 1 : 0,
                            borderRadius: theme.radius
                        }}
                    />
                </div>

                <div ref={cardRef} role={isOracleLockedOpen || decisionOpen || roleOpen ? undefined : isHolding ? 'group' : 'button'} tabIndex={isOracleLockedOpen || decisionOpen || roleOpen ? -1 : 0} aria-pressed={!isHolding && !isOracleLockedOpen && !decisionOpen && !roleOpen ? false : undefined}
                    aria-label={!decisionOpen && !roleOpen ? (isHolding ? `Carta de ${player.name} revelada. Recorre su contenido con el lector; pulsa Enter para ocultarla.` : `Carta de ${player.name} oculta. Mantén pulsado para revelar tu rol en secreto, o pulsa Enter para mostrarla y Enter otra vez para ocultarla.`) : undefined}
                    onKeyDown={handleKeyDown} onKeyUp={handleKeyUp}
                    onBlur={e => {
                        const next = e.relatedTarget as Element | null;
                        if (!e.currentTarget.contains(next) &&
                            !next?.closest?.('[data-protocol-explanation]')) endReveal();
                    }}
                    onClick={e => { if (e.detail === 0 && !(e.target as Element).closest('button')) toggleReveal(); }}
                    onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerUp} onContextMenu={(e) => e.preventDefault()} style={{ ...premiumStyle, borderRadius: theme.radius, backdropFilter: theme.blur ? `blur(${theme.blur})` : undefined, WebkitBackdropFilter: theme.blur ? `blur(${theme.blur})` : undefined, transition: isDragging ? 'none' : `${currentTransition}, border-color 0.3s ease, background 0.3s ease`, transform: `translate3d(0px, ${isHolding ? liftPx : 0}px, 0) scale(${isHolding ? liftScale : 1})`, touchAction: 'none', cursor: isDragging ? 'grabbing' : 'grab', willChange: isHolding || isDragging ? 'transform' : 'auto' } as React.CSSProperties} className={`w-full h-full relative overflow-hidden select-none touch-none group premium-border ${isHolding && !discreetMode && (player.isImp || player.isGlitchy) && impostorEffectsEnabled ? 'animate-impostor-shake' : ''}`}>
                    {isHolding && !discreetMode && (player.isImp || player.isGlitchy) && (
                        <>
                            {/* Ruido solo en los bordes: en el centro
                                tapaba el texto rojo en temas oscuros
                                (Jose, 2026-12-19). Máscara radial que
                                lo apaga donde va la palabra y opacidad
                                menor; la textura se conserva fuera. */}
                            <div className="absolute inset-0 z-0 pointer-events-none bg-repeat" style={{ opacity: 0.12, WebkitMaskImage: 'radial-gradient(ellipse 72% 62% at 50% 50%, transparent 55%, black 100%)', maskImage: 'radial-gradient(ellipse 72% 62% at 50% 50%, transparent 55%, black 100%)', backgroundImage: 'url("data:image/svg+xml,%3Csvg viewBox=\'0 0 200 200\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cfilter id=\'noiseFilter\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.65\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23noiseFilter)\'/%3E%3C/svg%3E")' }} />
                            <div className={`absolute inset-0 z-0 mix-blend-overlay animate-flash pointer-events-none ${player.isImp ? 'bg-red-500/10' : 'bg-green-500/10'}`} />
                        </>
                    )}
                    
                    {/* RENUNCIA BADGE */}
                    {isHolding && isRenunciaPending && (
                        <div className="absolute top-4 right-4 z-50 animate-in fade-in zoom-in duration-300">
                            <div className={`px-3 py-1.5 rounded-full border ${discreetMode ? '' : 'border-purple-500/50 shadow-[0_0_15px_rgba(168,85,247,0.3)] bg-purple-500/20'}`}
                            style={discreetMode ? { backgroundColor: theme.cardBg, borderColor: theme.border } : undefined}>
                                <p className={`text-[11px] font-black uppercase tracking-widest ${discreetMode ? '' : 'text-purple-300'}`} style={discreetMode ? { color: theme.text } : undefined}>
                                    DECISIÓN PENDIENTE
                                </p>
                            </div>
                        </div>
                    )}

                    {decisionOpen && decisionContent ? (
                        <div className="absolute inset-0 z-30 touch-pan-y" onPointerDown={e => e.stopPropagation()}>{decisionContent}</div>
                    ) : roleOpen ? (
                        <div className="absolute inset-0 z-10 flex flex-col justify-start pt-6 pb-24 px-6">
                            <RoleContent
                                player={player}
                                theme={theme}
                                color={roleColor}
                                isParty={isParty}
                                partyAlcoholFree={partyAlcoholFree}
                                isOracleSelectionMade={oracleSelectionMade}
                                oracleOptions={oracleOptions}
                                isTransmitting={isTransmitting}
                                onOracleOptionSelect={handleOracleOptionSelect}
                                discreetMode={discreetMode}
                                compact={reviewMode}
                            />
                            <div className="absolute bottom-8 left-0 w-full flex justify-center">
                                <button
                                    type="button"
                                    onClick={() => setRoleOpen(false)}
                                    className="ev-btn ev-btn-ghost border text-sm"
                                    style={{ borderColor: theme.border, color: theme.sub, backgroundColor: theme.cardBg }}
                                >
                                    <EyeOff size={14} aria-hidden="true" /> Ocultar
                                </button>
                            </div>
                        </div>
                    ) : (
                    // pt-14 al mantener: fila superior reservada para
                    // la píldora de soltar (top-3, ~28px)
                    // y la insignia de decisión pendiente, para que
                    // ningún badge en flujo (TESTIGO, ROL
                    // TRANSFERIDO, FILTRADO, ALCALDE) se pise con
                    // ellas (captura de Jose, 2026-12-19). Igual
                    // para todos al mantener: silueta intacta.
                    <div className={`absolute inset-0 z-10 flex flex-col ${(isHolding || isArchitectLoading) ? (reviewMode ? 'justify-start pt-12 pb-12' : 'justify-start pt-14 pb-12') : 'justify-between py-8'} px-6 transition-none`}>
                        {(!isHolding && !isArchitectLoading) ? (
                            <>
                                <div className="w-full text-center">
                                    <h3 className="text-[10px] font-black uppercase tracking-[0.3em] inline-block px-3 py-1.5 rounded-full border" style={{ color: theme.text, backgroundColor: theme.cardBg, borderColor: theme.border }}>
                                        TU ROL
                                    </h3>
                                </div>
                                <div className="flex-1 flex items-center justify-center">
                                    <div className="relative">
                                        <div className="absolute inset-0 bg-white/10 blur-2xl rounded-full transform scale-150" />
                                        {player.isOracle && readyForNext && !discreetMode ? (
                                             <div className="relative">
                                                <div className="absolute inset-0 bg-violet-500/50 blur-xl" />
                                                <Eye size={48} className="text-violet-400 relative z-10" />
                                             </div>
                                        ) : <Lock size={48} strokeWidth={1.5} style={{ color: theme.text }} />}
                                    </div>
                                </div>
                                <div className="flex-1 flex flex-col items-center justify-end gap-4">
                                    {!isArchitectLoading && (
                                        <>
                                            <div className="w-20 h-20 rounded-full border-2 flex items-center justify-center transition-colors duration-300 " style={{ borderColor: `${color}60` }}>
                                                <Fingerprint size={40} color={color} className="opacity-80" />
                                            </div>
                                            <p style={{ color: theme.text, backgroundColor: theme.cardBg, borderColor: theme.border }} className="ev-chip border">Mantener pulsado</p>
                                        </>
                                    )}
                                </div>
                            </>
                        ) : (
                            <RoleContent 
                                player={player} 
                                theme={theme} 
                                color={roleColor} 
                                isParty={isParty} 
                                partyAlcoholFree={partyAlcoholFree} 
                                isOracleSelectionMade={oracleSelectionMade} 
                                oracleOptions={oracleOptions} 
                                isTransmitting={isTransmitting} 
                                onOracleOptionSelect={handleOracleOptionSelect} 
                                specialHoldType={specialHoldType}
                                discreetMode={discreetMode}
                                compact={reviewMode}
                            />
                        )}
                    </div>
                    )}
                    {/* Píldora arriba a la izquierda, lejos del dedo:
                        abajo quedaba justo bajo la huella que se
                        mantiene pulsada y no se leía (Jose,
                        2026-12-19). Arriba a la izquierda no tapa el
                        secreto (centrado), ni el cartel (fuera de la
                        carta), ni las insignias de la derecha; misma
                        posición para todos, silueta intacta. */}
                    {isHolding && !oracleSelectionMade && !specialHoldType && (
                        <div className="absolute top-3 left-3 z-30 flex justify-start pointer-events-none">
                            <p style={{ color: isOracleLockedOpen && !discreetMode ? '#a78bfa' : theme.text, backgroundColor: theme.cardBg, borderColor: theme.border }} className="ev-chip border text-center">
                                {isOracleLockedOpen ? <><MousePointerClick size={12} className="" /> Selecciona una opción</> : "Suelta para ocultar"}
                            </p>
                        </div>
                    )}
                </div>
            </div>

            <div className="sr-only" role="status" aria-live="polite">
                {isHolding ? 'Carta revelada.' : ''}
            </div>
            {!hideNextAction && (
            <div className={`${stretched ? 'h-0 overflow-hidden' : 'h-14'} shrink-0 w-full flex items-center justify-center relative`} style={{ transition: stretchTransition }}>
                <button
                    ref={nextButtonRef}
                    onClick={() => { if (isButtonVisible) { vibrate(20); nextAction(totalViewTime.current); } }}
                    disabled={!isButtonVisible}
                    aria-hidden={!isButtonVisible}
                    tabIndex={isButtonVisible ? 0 : -1}
                    style={{ backgroundColor: color, color: readableOn(color), opacity: isButtonVisible ? 1 : 0, transform: isButtonVisible ? 'scale(1)' : 'scale(0.95)', pointerEvents: isButtonVisible ? 'auto' : 'none', touchAction: 'manipulation', boxShadow: isLastPlayer && isButtonVisible ? `0 0 18px -6px ${color}` : undefined, animation: 'none' }}
                    className={`relative z-20 w-full max-w-xs py-3 px-6 font-bold transition-[transform,opacity] duration-200 ease-out flex items-center justify-center gap-2 rounded-full overflow-hidden transform-gpu ${isLastPlayer ? 'active:scale-90' : 'active:scale-95'}`}
                >
                    <div className="absolute inset-[2px] rounded-full z-0" style={{ backgroundColor: color }} />
                    <span className="relative z-10 tracking-widest">
                        {isLastPlayer ? 'A la mesa' : 'Siguiente jugador'}
                    </span>
                    {isLastPlayer ? <Play size={20} fill="currentColor" className="relative z-10"/> : <ArrowRight size={20} className="relative z-10"/>}
                </button>
            </div>
            )}
        </div>
    );
};
