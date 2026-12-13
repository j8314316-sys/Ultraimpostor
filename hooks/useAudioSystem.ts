import { useEffect } from 'react';
import {
    setAudioConfig,
    noteUserGesture,
    handleAudioVisibility,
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
        return () => {
            window.removeEventListener('pointerdown', onGesture);
            window.removeEventListener('keydown', onGesture);
            document.removeEventListener('visibilitychange', onVisibility);
            stopAmbient();
        };
    }, []);
};
