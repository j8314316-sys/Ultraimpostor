/**
 * Vibración centralizada: un único interruptor global sincronizado
 * con el ajuste «Vibración» de la app. Antes cada pantalla llamaba a
 * navigator.vibrate por su cuenta y la mayoría ignoraba el ajuste:
 * apagar la vibración no la apagaba de verdad.
 */
let hapticsEnabled = true;

export const setHapticsEnabled = (enabled: boolean): void => {
    hapticsEnabled = enabled;
    if (!enabled) {
        try { navigator.vibrate?.(0); } catch { /* sin vibración */ }
    }
};

export const vibrate = (pattern: number | number[]): void => {
    if (!hapticsEnabled) return;
    try { navigator.vibrate?.(pattern); } catch { /* sin vibración */ }
};
