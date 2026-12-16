import React from 'react';

/**
 * Red de seguridad de arranque/render.
 *
 * Si algo lanza al montar (un dato guardado que se escapó del
 * saneado, un chunk diferido que ya no existe tras un despliegue y
 * el SW viejo lo pide…), sin esto la mesa se queda con una pantalla
 * negra sin salida. Aquí se ofrece recargar a mano: nunca recarga
 * automática (principio: no recargar en mitad de una ronda; si el
 * fallo fue a mitad, la ronda en curso está persistida y se ofrece
 * reanudarla al volver). El fallback no muestra ningún estado de
 * partida: ni roles, ni palabra, ni nombres.
 */
interface ErrorBoundaryState {
    failed: boolean;
}

/**
 * Frontera local para superficies opcionales o diferidas (fondo
 * decorativo, avisos Fiesta, animación de barajado, drawers…).
 *
 * Sin esto, un chunk diferido que ya no existe tras un despliegue
 * (o desalojado de la precache bajo presión de espacio) o un error
 * de render en un adorno subía hasta el ErrorBoundary raíz y la
 * mesa perdía la pantalla entera —a mitad de ronda si era el fondo
 * o un aviso— por algo que no es la partida. Aquí la superficie
 * simplemente desaparece (o muestra `fallback`) y `onError`
 * desbloquea el flujo que dependiera de ella: saltar la animación
 * de barajado, descartar el aviso, seguir a resultados…
 *
 * No usar en las vistas que SON la partida (setup, revelado,
 * resultados, decisiones): esas deben seguir cayendo en el
 * ErrorBoundary raíz, con su salida manual de recarga.
 */
export class OptionalBoundary extends React.Component<
    {
        children: React.ReactNode;
        /** Qué pintar en lugar de la superficie caída (defecto: nada). */
        fallback?: React.ReactNode;
        /** Desbloqueo del flujo al caer (descartar, saltar, cerrar…). */
        onError?: () => void;
        /** Nombre para el log de diagnóstico. */
        label: string;
    },
    ErrorBoundaryState
> {
    state: ErrorBoundaryState = { failed: false };

    static getDerivedStateFromError(): ErrorBoundaryState {
        return { failed: true };
    }

    componentDidCatch(error: unknown): void {
        console.error(
            `[Entrevelo] Superficie opcional caída (${this.props.label}):`,
            error
        );
        this.props.onError?.();
    }

    render(): React.ReactNode {
        if (!this.state.failed) return this.props.children;
        return this.props.fallback ?? null;
    }
}

/**
 * Sustituto visible cuando un drawer diferido no puede cargar:
 * decirlo y ofrecer cerrar, en vez de un toque que no abre nada
 * (el lazy cachea el rechazo y no reintentará hasta recargar).
 * Sin estado de partida: ni roles, ni palabra, ni nombres.
 */
export function ChunkFallback({
    label,
    onClose,
}: {
    label: string;
    onClose: () => void;
}): React.ReactElement {
    const closeRef = React.useRef<HTMLButtonElement>(null);
    React.useEffect(() => {
        closeRef.current?.focus();
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
            if (e.key === 'Tab') e.preventDefault();
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [onClose]);
    return (
        <div
            role="alertdialog"
            aria-modal="true"
            aria-label={`No se pudo cargar ${label}`}
            className="md-error-boundary fixed inset-0 z-[210] flex items-center justify-center p-6"
            style={{ backgroundColor: 'rgba(0,0,0,0.82)', color: '#f8fafc' }}
        >
            <div className="md-error-panel w-full max-w-sm text-center space-y-4">
                <p className="ev-eyebrow" style={{ color: '#e8c574' }}>
                    Entrevelo
                </p>
                <h2 className="ev-section-title">
                    No se pudo cargar {label}
                </h2>
                <p className="text-sm leading-relaxed" style={{ color: '#cbd5e1' }}>
                    Puede pasar tras una actualización. La partida y tus
                    datos están a salvo; recarga la app cuando puedas
                    para recuperarlo.
                </p>
                <button
                    ref={closeRef}
                    type="button"
                    onClick={onClose}
                    className="ev-btn ev-btn-primary w-full min-h-[52px] text-sm"
                    style={{ backgroundColor: '#e8c574', color: '#1a1205' }}
                >
                    Cerrar
                </button>
            </div>
        </div>
    );
}

export class ErrorBoundary extends React.Component<
    { children: React.ReactNode },
    ErrorBoundaryState
> {
    state: ErrorBoundaryState = { failed: false };

    static getDerivedStateFromError(): ErrorBoundaryState {
        return { failed: true };
    }

    componentDidCatch(error: unknown): void {
        console.error('[Entrevelo] Error de render capturado:', error);
    }

    render(): React.ReactNode {
        if (!this.state.failed) return this.props.children;
        return (
            <div
                role="alert"
                className="h-full w-full flex items-center justify-center p-6"
                style={{ backgroundColor: '#000000', color: '#f8fafc' }}
            >
                <div className="w-full max-w-sm text-center space-y-4">
                    <p className="ev-eyebrow" style={{ color: '#e8c574' }}>
                        Entrevelo
                    </p>
                    <h1 className="ev-section-title">
                        Algo se ha quedado entrevelado
                    </h1>
                    <p className="text-sm leading-relaxed" style={{ color: '#cbd5e1' }}>
                        La app ha tropezado al cargar. Tus jugadores, ajustes e
                        historial están guardados en el dispositivo; si había una
                        ronda en curso, al recargar se te ofrecerá reanudarla.
                    </p>
                    <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="ev-btn ev-btn-primary w-full min-h-[52px] text-sm"
                        style={{ backgroundColor: '#e8c574', color: '#1a1205' }}
                    >
                        Recargar Entrevelo
                    </button>
                </div>
            </div>
        );
    }
}
