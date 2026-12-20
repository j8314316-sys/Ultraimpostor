import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ThemeConfig } from '../types';
import {
    ShuffleAnimationThemeId,
    shuffleAnimationTheme,
} from '../utils/shuffleAnimation';
import { prefersReducedMotion, useDialogA11y } from '../hooks/useDialog';
import { inkOnBackground, readableOn } from '../utils/color';

/**
 * Escena persistente barajado → pase (guía de animación v1.0).
 *
 * Contrato de secreto: este componente recibe SOLO el nombre
 * público del turno y parámetros de presentación. Nunca GameData,
 * rol, pista ni resultado del sorteo; duración, piezas, colores y
 * patrones son idénticos sea quien sea el destinatario. El
 * contenido de juego no se monta debajo: App no monta el revelado
 * hasta que la persona confirma «Soy [nombre], ver mi carta».
 *
 * Un solo reloj (un temporizador con la duración del tema) y un
 * único finishOnce: final natural, Saltar, doble toque, segundo
 * plano, giro del móvil o movimiento reducido aterrizan en el
 * mismo pase estático cerrado. La pieza principal es el mismo nodo
 * durante el barajado y en la puerta; al terminar se aplica su
 * estilo base y las piezas decorativas se retiran detrás.
 */

interface Props {
    /** Nombre público de quien recoge el móvil. Nada más del juego. */
    playerName: string;
    theme: ThemeConfig;
    variant: ShuffleAnimationThemeId;
    /** La ronda ya está generada: habilita confirmar el pase. */
    confirmEnabled: boolean;
    onConfirm: () => void;
}

/** Desplazamientos fijos de las piezas decorativas por tema: la
 *  misma coreografía en cada ronda, sin azar que pueda leerse. */
const PIECE_OFFSETS: Record<ShuffleAnimationThemeId, Array<[number, number, number]>> = {
    // [x px, y px, giro deg] — dos paquetes que se entrelazan.
    sealed: [[-64, -10, -7], [64, -6, 7], [-58, 14, -4], [58, 18, 4], [-40, -26, -10], [40, -24, 10]],
    // Dos elipses inclinadas, sentidos opuestos.
    orbit: [[-92, -34, -14], [92, -34, 14], [-104, 26, 10], [104, 26, -10], [-58, -64, -6], [58, 64, 6]],
    // Abanico diagonal con pivote bajo.
    illusionist: [[-78, 6, -24], [-48, -8, -14], [-16, -14, -5], [16, -14, 5], [48, -8, 14], [78, 6, 24]],
    // Dos columnas que se intercambian fichas.
    dossier: [[-72, -52, -3], [72, -52, 3], [-72, 0, 2], [72, 0, -2], [-72, 52, -2], [72, 52, 2]],
};

const PALETTES: Record<ShuffleAnimationThemeId, {
    piece: string; pieceEdge: string; main: string; mainEdge: string; detail: string;
}> = {
    sealed: { piece: '#ddd2ba', pieceEdge: '#b8a888', main: '#e8ddc9', mainEdge: '#a98f66', detail: '#b87333' },
    orbit: { piece: 'rgba(148,197,220,0.16)', pieceEdge: 'rgba(148,197,220,0.55)', main: 'rgba(20,28,36,0.72)', mainEdge: 'rgba(148,197,220,0.8)', detail: '#7dd3e8' },
    illusionist: { piece: '#f3ead8', pieceEdge: '#cbbd9d', main: '#f3ead8', mainEdge: '#b3a17c', detail: '#14532d' },
    dossier: { piece: '#e6dcc4', pieceEdge: '#b7a888', main: '#4a3b2a', mainEdge: '#2e2418', detail: '#b3402e' },
};

const AMBIENT: Record<ShuffleAnimationThemeId, string> = {
    sealed: 'radial-gradient(ellipse 90% 60% at 30% 38%, rgba(184,115,51,0.20), transparent 65%)',
    orbit: 'radial-gradient(ellipse 80% 55% at 50% 42%, rgba(125,211,232,0.14), transparent 65%)',
    illusionist: 'radial-gradient(ellipse 95% 65% at 50% 45%, rgba(20,83,45,0.45), transparent 70%)',
    dossier: 'radial-gradient(ellipse 90% 60% at 50% 40%, rgba(179,64,46,0.13), transparent 65%)',
};

export const ShufflePassScene: React.FC<Props> = ({
    playerName, theme, variant, confirmEnabled, onConfirm,
}) => {
    const def = shuffleAnimationTheme(variant);
    const palette = PALETTES[variant];
    const [finished, setFinished] = useState(false);
    const finishedRef = useRef(false);
    const finishedAtRef = useRef(0);
    const runIdRef = useRef(0);
    const skipRef = useRef<HTMLButtonElement>(null);
    const confirmRef = useRef<HTMLButtonElement>(null);

    // Único punto de finalización: la primera llamada gana y las
    // demás (doble toque, temporizador tardío) no hacen nada.
    const finishOnce = useCallback(() => {
        if (finishedRef.current) return;
        finishedRef.current = true;
        finishedAtRef.current = Date.now();
        setFinished(true);
    }, []);
    // Trampa de foco de diálogo modal; Escape salta la animación
    // (no confirma el pase ni cierra lo que haya detrás).
    const dialogRef = useDialogA11y(true, finishOnce);

    // Ventana muerta tras terminar: «Saltar» y «Soy X» ocupan la
    // misma zona; un doble toque (o tocar justo al vencer el
    // temporizador) no debe confirmar la identidad sin querer.
    // Misma idea que los 350 ms de la puerta neutra.
    const handleConfirm = useCallback(() => {
        if (Date.now() - finishedAtRef.current < 400) return;
        onConfirm();
    }, [onConfirm]);

    useEffect(() => {
        const runId = ++runIdRef.current;
        const reduced = prefersReducedMotion() ||
            document.documentElement.getAttribute('data-perf') === 'low';
        if (reduced) {
            // Movimiento reducido o modo ligero: pase estático, sin
            // comprimir la coreografía intensa en menos tiempo.
            finishOnce();
            return;
        }
        const timer = window.setTimeout(() => {
            if (runIdRef.current === runId) finishOnce();
        }, def.durationMs);
        const onVisibility = () => { if (document.hidden) finishOnce(); };
        const onOrientation = () => finishOnce();
        const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
        const onMotion = () => { if (motionQuery?.matches) finishOnce(); };
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('orientationchange', onOrientation);
        motionQuery?.addEventListener?.('change', onMotion);
        skipRef.current?.focus({ preventScroll: true });
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('orientationchange', onOrientation);
            motionQuery?.removeEventListener?.('change', onMotion);
        };
        // Una sola ejecución por escena montada: el tema y el nombre
        // no cambian durante el barajado (cambiar el ajuste aplica a
        // la ronda siguiente).
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Enfocar al terminar y también cuando la generación habilita
    // el botón después (si aún estaba deshabilitado, focus() no
    // hacía nada y el foco quedaba en el body).
    useEffect(() => {
        if (finished && confirmEnabled) {
            confirmRef.current?.focus({ preventScroll: true });
        }
    }, [finished, confirmEnabled]);

    const ink = inkOnBackground(theme, theme.text);
    const subInk = inkOnBackground(theme, theme.sub);

    return (
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={`Reparto de cartas. Pasa el móvil a ${playerName}`}
            className={`ev-shuffle-scene ev-shuffle-${variant}${finished ? ' is-finished' : ''}`}
            style={{
                background: theme.bg,
                color: ink,
                ['--ev-shuffle-duration' as string]: `${def.durationMs}ms`,
            }}
        >
            {/* Fondo persistente: misma luz en barajado y en puerta. */}
            <div aria-hidden="true" className="ev-shuffle-ambient" style={{ background: AMBIENT[variant] }} />

            {/* Zona reservada: encabezado. El nombre entra al final
                de la coreografía, sin salto de composición; la
                etiqueta accesible conserva el nombre completo. */}
            <header className="ev-shuffle-header">
                <p className="ev-eyebrow" style={{ color: subInk }}>Pasa el móvil a</p>
                <h2
                    className="ev-shuffle-name"
                    style={{ fontFamily: theme.font }}
                    aria-label={`Pasa el móvil a ${playerName}`}
                >
                    {playerName}
                </h2>
            </header>

            {/* Ancla de entrega: la pieza principal vive aquí desde
                el primer fotograma y es la misma en la puerta. */}
            <div className="ev-shuffle-anchor" aria-hidden="true">
                {PIECE_OFFSETS[variant].slice(0, def.pieceCount).map(([x, y, rot], i) => (
                    <div
                        key={i}
                        className="ev-shuffle-piece"
                        style={{
                            backgroundColor: palette.piece,
                            borderColor: palette.pieceEdge,
                            ['--ev-piece-x' as string]: `${x}px`,
                            ['--ev-piece-y' as string]: `${y}px`,
                            ['--ev-piece-rot' as string]: `${rot}deg`,
                            ['--ev-piece-i' as string]: i,
                        }}
                    >
                        <span className="ev-shuffle-piece-mark" style={{ borderColor: palette.detail }} />
                    </div>
                ))}

                {variant === 'orbit' && (
                    <>
                        <div className="ev-shuffle-ring ev-shuffle-ring-a" style={{ borderColor: palette.detail }} />
                        <div className="ev-shuffle-ring ev-shuffle-ring-b" style={{ borderColor: palette.detail }} />
                    </>
                )}

                <div
                    data-shuffle-main-piece
                    className="ev-shuffle-main"
                    style={{
                        backgroundColor: palette.main,
                        borderColor: palette.mainEdge,
                    }}
                >
                    {variant === 'sealed' && (
                        <>
                            <div className="ev-shuffle-flap" style={{ backgroundColor: palette.piece, borderColor: palette.mainEdge }} />
                            <div className="ev-shuffle-seal" style={{ backgroundColor: palette.detail, color: readableOn(palette.detail) }}>
                                <span aria-hidden="true">✦</span>
                            </div>
                        </>
                    )}
                    {variant === 'orbit' && (
                        <div className="ev-shuffle-frame" style={{ borderColor: palette.detail }}>
                            <span className="ev-shuffle-frame-dot" style={{ backgroundColor: palette.detail }} />
                        </div>
                    )}
                    {variant === 'illusionist' && (
                        <div className="ev-shuffle-cardback" style={{ borderColor: palette.detail }}>
                            <span className="ev-shuffle-diamond" style={{ borderColor: palette.detail }} />
                        </div>
                    )}
                    {variant === 'dossier' && (
                        <>
                            <div className="ev-shuffle-tab" style={{ backgroundColor: palette.main, borderColor: palette.mainEdge }} />
                            <div className="ev-shuffle-separators" aria-hidden="true">
                                <span /><span /><span />
                            </div>
                            <div className="ev-shuffle-stamp" style={{ color: palette.detail, borderColor: palette.detail }}>
                                RESERVADO
                            </div>
                        </>
                    )}
                </div>
            </div>

            {/* Zona reservada: acción. Saltar desde el inicio; el
                botón de ver carta solo existe al terminar. */}
            <div className="ev-shuffle-action">
                {finished ? (
                    <>
                        <button
                            ref={confirmRef}
                            type="button"
                            disabled={!confirmEnabled}
                            onClick={handleConfirm}
                            aria-label={`Soy ${playerName}, ver mi carta`}
                            className="ev-btn ev-btn-primary min-h-[52px] px-7 text-base max-w-full break-words disabled:opacity-60"
                            style={{ borderRadius: 999, backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                        >
                            Soy {playerName}, ver mi carta
                        </button>
                        {!confirmEnabled && (
                            <p className="text-xs" style={{ color: subInk }}>Preparando la ronda…</p>
                        )}
                        {/* Anuncio del turno, una sola vez. */}
                        <span className="sr-only" role="status" aria-live="polite">
                            Pasa el móvil a {playerName}
                        </span>
                    </>
                ) : (
                    <button
                        ref={skipRef}
                        type="button"
                        onClick={finishOnce}
                        aria-label="Saltar la animación de reparto"
                        className="ev-btn min-h-[52px] px-6 border text-sm"
                        style={{
                            borderColor: theme.border,
                            backgroundColor: theme.cardBg,
                            color: ink,
                        }}
                    >
                        Saltar
                    </button>
                )}
            </div>

            <style>{SHUFFLE_CSS}</style>
        </div>
    );
};

/**
 * Coreografías con transform/opacity. Cada tema reparte sus
 * tiempos como fracciones de la duración total del contrato
 * (guía: sobre 2.350, órbita 2.300, ilusionista 2.250,
 * expediente 2.200 ms). El estado .is-finished es el pase
 * estático común: pieza principal en su estilo base, sin giro
 * residual, y piezas decorativas retiradas detrás.
 */
const SHUFFLE_CSS = `
.ev-shuffle-scene{position:fixed;inset:0;z-index:300;display:flex;flex-direction:column;align-items:center;overflow:hidden;padding:calc(1.25rem + env(safe-area-inset-top)) 1.5rem calc(1rem + env(safe-area-inset-bottom));}
.ev-shuffle-ambient{position:absolute;inset:0;pointer-events:none;}
.ev-shuffle-header{position:relative;z-index:2;min-height:7.5rem;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;text-align:center;gap:.35rem;width:100%;max-width:24rem;}
.ev-shuffle-name{font-weight:800;letter-spacing:-.02em;line-height:1.15;overflow-wrap:anywhere;max-width:100%;font-size:clamp(1.75rem,10vw,2.5rem);animation:ev-shuffle-name-in var(--ev-shuffle-duration) ease-out both;}
@keyframes ev-shuffle-name-in{0%,76%{opacity:0;transform:translateY(10px)}92%,100%{opacity:1;transform:translateY(0)}}
.ev-shuffle-anchor{position:relative;z-index:1;flex:1;min-height:0;width:100%;max-width:24rem;display:flex;align-items:center;justify-content:center;}
.ev-shuffle-main{position:relative;z-index:3;width:min(46vw,240px);aspect-ratio:5/7;max-height:52dvh;border:2px solid;border-radius:1.1rem;box-shadow:0 24px 48px -18px rgba(0,0,0,.55);overflow:hidden;animation:ev-shuffle-main-settle var(--ev-shuffle-duration) cubic-bezier(.22,1,.36,1) both;transition:transform .18s ease-out,opacity .18s ease-out;}
@keyframes ev-shuffle-main-settle{0%{transform:translateY(26px) scale(.94);opacity:0}16%{transform:translateY(0) scale(1);opacity:1}82%{transform:translateY(0) scale(1)}100%{transform:translateY(0) scale(1);opacity:1}}
.ev-shuffle-piece{position:absolute;z-index:2;width:min(38vw,196px);aspect-ratio:5/7;max-height:44dvh;border:1.5px solid;border-radius:.9rem;box-shadow:0 14px 30px -14px rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;will-change:transform,opacity;animation-duration:var(--ev-shuffle-duration);animation-timing-function:cubic-bezier(.22,1,.36,1);animation-fill-mode:both;}
.ev-shuffle-piece-mark{width:34%;aspect-ratio:1;border:1.5px solid;border-radius:999px;opacity:.5;}
.ev-shuffle-action{position:relative;z-index:2;min-height:5.25rem;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.5rem;width:100%;max-width:24rem;text-align:center;}

/* Sobre lacrado: aterrizaje, entrelazado, solapa y sello. */
.ev-shuffle-sealed .ev-shuffle-piece{animation-name:ev-shuffle-sealed-piece;}
@keyframes ev-shuffle-sealed-piece{0%{transform:translate(0,30px) rotate(0deg);opacity:0}14%{transform:translate(calc(var(--ev-piece-x)*.35),calc(var(--ev-piece-y)*.35)) rotate(calc(var(--ev-piece-rot)*.4));opacity:1}34%{transform:translate(var(--ev-piece-x),var(--ev-piece-y)) rotate(var(--ev-piece-rot));opacity:1}52%{transform:translate(calc(var(--ev-piece-x)*-.55),calc(var(--ev-piece-y) - 8px)) rotate(calc(var(--ev-piece-rot)*-.7));opacity:1}72%{transform:translate(calc(var(--ev-piece-x)*.18),6px) rotate(calc(var(--ev-piece-rot)*.25));opacity:.9}88%,100%{transform:translate(0,10px) rotate(0deg) scale(.96);opacity:0}}
.ev-shuffle-flap{position:absolute;left:0;right:0;top:0;height:44%;border-bottom:2px solid;clip-path:polygon(0 0,100% 0,50% 100%);transform-origin:top center;animation:ev-shuffle-flap var(--ev-shuffle-duration) ease-in-out both;}
@keyframes ev-shuffle-flap{0%,48%{transform:rotateX(72deg);opacity:.85}76%,100%{transform:rotateX(0deg);opacity:1}}
.ev-shuffle-seal{position:absolute;left:50%;top:40%;width:3.4rem;height:3.4rem;margin:-1.7rem 0 0 -1.7rem;border-radius:999px;display:flex;align-items:center;justify-content:center;font-size:1.25rem;box-shadow:0 8px 18px -8px rgba(0,0,0,.6);animation:ev-shuffle-seal var(--ev-shuffle-duration) cubic-bezier(.22,1,.36,1) both;}
@keyframes ev-shuffle-seal{0%,62%{transform:scale(1.7);opacity:0}80%{transform:scale(.94);opacity:1}88%,100%{transform:scale(1);opacity:1}}

/* Órbita: arcos opuestos y contracción al marco. */
.ev-shuffle-orbit .ev-shuffle-piece{animation-name:ev-shuffle-orbit-piece;}
@keyframes ev-shuffle-orbit-piece{0%{transform:translate(0,0) rotate(0deg) scale(.8);opacity:0}18%{transform:translate(var(--ev-piece-x),var(--ev-piece-y)) rotate(var(--ev-piece-rot)) scale(.92);opacity:1}42%{transform:translate(calc(var(--ev-piece-x)*-.8),calc(var(--ev-piece-y)*1.25)) rotate(calc(var(--ev-piece-rot)*-1.4)) scale(.82);opacity:.85}64%{transform:translate(calc(var(--ev-piece-x)*.55),calc(var(--ev-piece-y)*-.7)) rotate(var(--ev-piece-rot)) scale(.9);opacity:.95}84%,100%{transform:translate(0,0) rotate(0deg) scale(.94);opacity:0}}
.ev-shuffle-ring{position:absolute;z-index:1;width:min(78vw,340px);aspect-ratio:1.55;border:1.5px solid;border-radius:999px;opacity:.55;animation:ev-shuffle-ring var(--ev-shuffle-duration) ease-in-out both;}
.ev-shuffle-ring-a{transform:rotate(-18deg);}
.ev-shuffle-ring-b{transform:rotate(16deg);animation-delay:calc(var(--ev-shuffle-duration)*.04);}
@keyframes ev-shuffle-ring{0%{scale:.55;opacity:0}24%{scale:1;opacity:.55}68%{scale:.94;opacity:.45}88%,100%{scale:.62;opacity:0}}
.ev-shuffle-frame{position:absolute;inset:.65rem;border:1.5px solid;border-radius:.8rem;animation:ev-shuffle-frame var(--ev-shuffle-duration) ease-out both;}
@keyframes ev-shuffle-frame{0%,58%{opacity:.25;transform:scale(1.05)}86%,100%{opacity:1;transform:scale(1)}}
.ev-shuffle-frame-dot{position:absolute;left:50%;top:-4px;width:7px;height:7px;margin-left:-3.5px;border-radius:999px;}

/* Ilusionista: abanico, corte falso y cascada. */
.ev-shuffle-illusionist .ev-shuffle-piece{transform-origin:50% 92%;animation-name:ev-shuffle-illusionist-piece;}
@keyframes ev-shuffle-illusionist-piece{0%{transform:translate(0,18px) rotate(0deg);opacity:0}20%{transform:translate(calc(var(--ev-piece-x)*.7),var(--ev-piece-y)) rotate(var(--ev-piece-rot));opacity:1}38%{transform:translate(var(--ev-piece-x),calc(var(--ev-piece-y) - 6px)) rotate(calc(var(--ev-piece-rot)*1.08));opacity:1}54%{transform:translate(calc(var(--ev-piece-x)*-.45),4px) rotate(calc(var(--ev-piece-rot)*-.5));opacity:.92}72%{transform:translate(calc(var(--ev-piece-x)*.22),calc(var(--ev-piece-i)*3px)) rotate(calc(var(--ev-piece-rot)*.22));opacity:.95}88%,100%{transform:translate(0,8px) rotate(0deg);opacity:0}}
.ev-shuffle-cardback{position:absolute;inset:.65rem;border:1.5px solid;border-radius:.8rem;display:flex;align-items:center;justify-content:center;}
.ev-shuffle-diamond{width:3.2rem;height:3.2rem;border:1.5px solid;transform:rotate(45deg);opacity:.75;}

/* Expediente: clasificación en tres golpes y sellado. */
.ev-shuffle-dossier .ev-shuffle-piece{width:min(34vw,170px);aspect-ratio:5/4.4;animation-name:ev-shuffle-dossier-piece;}
@keyframes ev-shuffle-dossier-piece{0%{transform:translate(0,24px) rotate(0deg);opacity:0}18%{transform:translate(var(--ev-piece-x),var(--ev-piece-y)) rotate(var(--ev-piece-rot));opacity:1}36%{transform:translate(calc(var(--ev-piece-x)*-.85),var(--ev-piece-y)) rotate(calc(var(--ev-piece-rot)*-1));opacity:1}52%{transform:translate(calc(var(--ev-piece-x)*.8),calc(var(--ev-piece-y)*.55)) rotate(var(--ev-piece-rot));opacity:1}66%{transform:translate(calc(var(--ev-piece-x)*-.35),calc(var(--ev-piece-y)*.3)) rotate(0deg);opacity:.95}84%,100%{transform:translate(0,12px) rotate(0deg) scale(.95);opacity:0}}
.ev-shuffle-tab{position:absolute;left:12%;top:-2px;width:42%;height:1.35rem;border:2px solid;border-bottom:none;border-radius:.55rem .55rem 0 0;animation:ev-shuffle-tab var(--ev-shuffle-duration) ease-out both;}
@keyframes ev-shuffle-tab{0%,70%{transform:translateY(10px);opacity:.6}88%,100%{transform:translateY(0);opacity:1}}
.ev-shuffle-separators{position:absolute;left:12%;right:12%;top:22%;display:flex;flex-direction:column;gap:.65rem;}
.ev-shuffle-separators span{display:block;height:2px;background:rgba(230,220,196,.55);border-radius:2px;}
.ev-shuffle-stamp{position:absolute;left:50%;top:52%;transform:translate(-50%,-50%) rotate(-8deg);border:3px solid;border-radius:.35rem;padding:.3rem .8rem;font-weight:900;letter-spacing:.18em;font-size:clamp(.95rem,5vw,1.3rem);background:rgba(230,220,196,.14);animation:ev-shuffle-stamp var(--ev-shuffle-duration) cubic-bezier(.22,1,.36,1) both;}
@keyframes ev-shuffle-stamp{0%,58%{opacity:0;scale:1.8}72%{opacity:1;scale:.96}80%,100%{opacity:1;scale:1}}

/* Pase estático común: mismo estado al terminar, saltar o reducir. */
.ev-shuffle-scene.is-finished .ev-shuffle-name{animation:none;opacity:1;transform:none;}
.ev-shuffle-scene.is-finished .ev-shuffle-main{animation:none;transform:none;opacity:1;}
.ev-shuffle-scene.is-finished .ev-shuffle-piece,
.ev-shuffle-scene.is-finished .ev-shuffle-ring{animation:none;opacity:0;transform:translate(0,10px) scale(.96);transition:opacity .18s ease-out,transform .18s ease-out;pointer-events:none;}
.ev-shuffle-scene.is-finished .ev-shuffle-flap{animation:none;transform:rotateX(0deg);opacity:1;}
.ev-shuffle-scene.is-finished .ev-shuffle-seal{animation:none;transform:scale(1);opacity:1;}
.ev-shuffle-scene.is-finished .ev-shuffle-frame{animation:none;opacity:1;transform:scale(1);}
.ev-shuffle-scene.is-finished .ev-shuffle-stamp{animation:none;opacity:1;scale:1;}
.ev-shuffle-scene.is-finished .ev-shuffle-tab{animation:none;transform:translateY(0);opacity:1;}

@media (prefers-reduced-motion: reduce){
  .ev-shuffle-scene *{animation:none !important;transition:none !important;}
  .ev-shuffle-name{opacity:1;transform:none;}
  .ev-shuffle-piece,.ev-shuffle-ring{opacity:0;}
}
`;
