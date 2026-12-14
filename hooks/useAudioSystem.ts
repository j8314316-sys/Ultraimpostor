import { useEffect } from 'react';
import {
    setAudioConfig,
    noteUserGesture,
    handleAudioVisibility,
    handleAudioIdle,
    stopAmbient,
} from '../utils/audio';

/**
 * Puente entre los ajustes y el motor de audio sintetizado
 * (utils/audio.ts). Sin archivos: ambiente generado + efectos
 * neutros idénticos por rol. Solo suena tras un gesto del usuario
 * y se pausa en segundo plano.
 */
export const useAudioSystem = (soundEnabled: boolean, volume: number) => {
    useEffect(() => {
        setAudioConfig({ enabled: soundEnabled, volume });
    }, [soundEnabled, volume]);

    useEffect(() => {
        const onGesture = () => noteUserGesture();
        const onVisibility = () =>
            handleAudioVisibility(document.visibilityState === 'visible');
        window.addEventListener('pointerdown', onGesture);
        window.addEventListener('keydown', onGesture);
        document.addEventListener('visibilitychange', onVisibility);
        // Reposo (data-idle): el ambiente también para, como el
        // canvas y las animaciones decorativas.
        const idleObserver = new MutationObserver(() =>
            handleAudioIdle(document.documentElement.dataset.idle === 'true'));
        idleObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-idle'],
        });
        return () => {
            window.removeEventListener('pointerdown', onGesture);
            window.removeEventListener('keydown', onGesture);
            document.removeEventListener('visibilitychange', onVisibility);
            idleObserver.disconnect();
            stopAmbient();
        };
    }, []);
};
