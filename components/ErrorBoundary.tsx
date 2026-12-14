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
                    <p className="text-[10px] font-black uppercase tracking-[0.25em]" style={{ color: '#e8c574' }}>
                        Entrevelo
                    </p>
                    <h1 className="text-xl font-black leading-tight">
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
                        className="w-full min-h-[44px] rounded-2xl text-sm font-black uppercase transition-transform active:scale-95"
                        style={{ backgroundColor: '#e8c574', color: '#1a1205' }}
                    >
                        Recargar Entrevelo
                    </button>
                </div>
            </div>
        );
    }
}
