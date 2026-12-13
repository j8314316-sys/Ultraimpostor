import { registerSW } from 'virtual:pwa-register';

/**
 * Registro del service worker con actualización diferida.
 *
 * Entrevelo se juega pasando el móvil en la mesa: una recarga automática
 * a mitad del revelado arruinaría la ronda. Por eso el plugin va en modo
 * `prompt` y aquí solo aplicamos la actualización cuando la app está en
 * la pantalla de configuración (fase `setup`), nunca durante una partida.
 * App.tsx emite `entrevelo:phase` en cada cambio de fase.
 */
let pendingUpdate: (() => Promise<void>) | null = null;
let currentPhase = 'setup';

function applyPendingUpdate() {
  if (!pendingUpdate || currentPhase !== 'setup') return;
  const update = pendingUpdate;
  pendingUpdate = null;
  void update();
}

export function registerEntreveloPwa() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  window.addEventListener('entrevelo:phase', (event) => {
    const phase = (event as CustomEvent<string>).detail;
    if (typeof phase === 'string') currentPhase = phase;
    // Pequeña espera para no recargar justo al volver a setup si el grupo
    // va a empezar otra ronda al instante; si cambia de fase, se cancela.
    window.setTimeout(applyPendingUpdate, 1500);
  });

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      pendingUpdate = () => updateSW(true);
      applyPendingUpdate();
    },
    onOfflineReady() {
      // La app ya funciona sin conexión; no interrumpimos al grupo.
    },
  });
}
