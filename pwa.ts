import { registerSW } from 'virtual:pwa-register';
import { captureInstallPrompt } from './utils/pwaSupport';

/**
 * Registro del service worker con actualización diferida.
 *
 * Entrevelo se juega pasando el móvil en la mesa: una recarga automática
 * a mitad del revelado arruinaría la ronda. Por eso el plugin va en modo
 * `prompt` y aquí solo aplicamos la actualización cuando la app está en
 * la pantalla de configuración (fase `setup`), nunca durante una partida.
 * App.tsx emite `entrevelo:phase` en cada cambio de fase.
 *
 * Descubrimiento de versiones: una PWA instalada puede vivir abierta
 * horas (toda la noche de partida) sin navegar, y el navegador solo
 * comprueba el SW al cargar. Por eso se pide `registration.update()`
 * cada hora y al volver a primer plano (con freno de 15 min): si hay
 * versión nueva, `onNeedRefresh` la deja pendiente y se aplica al
 * volver a setup, como siempre. Comprobar no recarga nada.
 */
let pendingUpdate: (() => Promise<void>) | null = null;
// Fase desconocida hasta el primer evento real: asumir 'setup' era
// inseguro si la mesa empezaba la ronda antes de registrar el SW
// (registro diferido a reposo) y el cambio a 'revealing' se perdía.
let currentPhase: string | null = null;
// Generación en marcha en setup (esperando el catálogo diferido):
// la fase aún dice setup, pero recargar ahí interrumpiría el
// arranque del reparto. useGameState lo anuncia por evento.
let generationInFlight = false;
let applyTimer: number | null = null;
let phaseWatchRegistered = false;

/**
 * Escucha la fase desde el arranque (index.tsx la llama antes de
 * pintar): el registro del SW sigue diferido a reposo, pero ningún
 * cambio de fase se pierde por el camino. Idempotente.
 */
export function watchEntreveloPhase() {
  if (phaseWatchRegistered || typeof window === 'undefined') return;
  phaseWatchRegistered = true;
  window.addEventListener('entrevelo:phase', (event) => {
    const phase = (event as CustomEvent<string>).detail;
    if (typeof phase === 'string') currentPhase = phase;
    scheduleApplyPendingUpdate();
  });
  window.addEventListener('entrevelo:generation', (event) => {
    generationInFlight = (event as CustomEvent<boolean>).detail === true;
    if (!generationInFlight) scheduleApplyPendingUpdate();
  });
}

/**
 * En setup tampoco se recarga sobre un borrador: diálogo abierto
 * (ronda restaurada, editor de categoría, importación pegada…) o
 * campo con foco. Se reintenta hasta que la sala esté libre.
 */
function updateWouldInterrupt(): boolean {
  try {
    const active = document.activeElement as HTMLElement | null;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' ||
        active.tagName === 'SELECT' || active.isContentEditable)) return true;
    return [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')]
      .some(el => el.getAttribute('aria-hidden') !== 'true' && el.getClientRects().length > 0);
  } catch { return false; }
}

function applyPendingUpdate() {
  applyTimer = null;
  if (!pendingUpdate || currentPhase !== 'setup') return;
  if (generationInFlight || updateWouldInterrupt()) {
    scheduleApplyPendingUpdate(5000);
    return;
  }
  const update = pendingUpdate;
  pendingUpdate = null;
  void update();
}

/**
 * Programa la aplicación con una pequeña espera: no recargar justo al
 * volver a setup si el grupo va a empezar otra ronda al instante (ni
 * mientras alguien teclea un nombre en setup cuando la actualización
 * se descubre estando ya en setup). Si la fase cambia antes de que
 * salte el temporizador, applyPendingUpdate lo cancela de hecho.
 */
function scheduleApplyPendingUpdate(delayMs = 1500) {
  if (!pendingUpdate || currentPhase !== 'setup' || applyTimer !== null) return;
  applyTimer = window.setTimeout(applyPendingUpdate, delayMs);
}

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;
const UPDATE_CHECK_MIN_GAP_MS = 15 * 60 * 1000;

function watchForUpdates(registration: ServiceWorkerRegistration) {
  let lastCheck = Date.now();
  const check = () => {
    const now = Date.now();
    if (now - lastCheck < UPDATE_CHECK_MIN_GAP_MS) return;
    lastCheck = now;
    // update() rechaza sin conexión: no es un error de la mesa.
    registration.update().catch(() => { /* sin conexión: ya se reintentará */ });
  };
  window.setInterval(check, UPDATE_CHECK_INTERVAL_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
}

/**
 * Almacenamiento persistente: sin esto, el navegador puede desalojar
 * localStorage + precache bajo presión de espacio y la mesa perdería
 * progresión e historial. Chrome lo concede según instalación/uso;
 * pedirlo es inocuo si lo deniega. Una sola vez por arranque.
 */
function requestPersistentStorage() {
  try {
    const storage = navigator.storage;
    if (!storage?.persist || !storage.persisted) return;
    void storage.persisted()
      .then(already => (already ? true : storage.persist()))
      .catch(() => { /* denegado o no soportado: se sigue igual */ });
  } catch { /* sin Storage API: nada que pedir */ }
}

export function registerEntreveloPwa() {
  if (typeof window === 'undefined') return;
  // La captura del prompt de instalación va antes que el guard del
  // SW: instalar debe ofrecerse aunque el SW no esté disponible.
  captureInstallPrompt();
  if (!('serviceWorker' in navigator)) return;

  watchEntreveloPhase();

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      pendingUpdate = () => updateSW(true);
      scheduleApplyPendingUpdate();
    },
    onOfflineReady() {
      // La app ya funciona sin conexión; no interrumpimos al grupo.
    },
    onRegisteredSW(_swScriptUrl, registration) {
      if (registration) watchForUpdates(registration);
      requestPersistentStorage();
    },
    onRegisterError(error) {
      // Sin SW la app sigue funcionando en línea; queda constancia
      // en consola para diagnóstico, sin molestar a la mesa.
      console.warn('[Entrevelo] No se pudo registrar el service worker:', error);
    },
  });
}
