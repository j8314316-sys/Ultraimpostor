/**
 * Soporte PWA compartido (instalación, multi-pestaña, theme-color).
 *
 * Vive fuera de pwa.ts a propósito: pwa.ts importa el módulo virtual
 * `virtual:pwa-register`, y la UI de ajustes (chunk diferido) solo
 * necesita el estado del prompt de instalación, no el registro del
 * service worker. Aquí no hay imports virtuales: todo es testeable
 * en Node con scripts/test-pwa.mjs.
 */

// ---------------------------------------------------------------------------
// Prompt de instalación (beforeinstallprompt)
// ---------------------------------------------------------------------------

export interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type InstallAdvice = 'installed' | 'prompt' | 'ios-manual' | 'browser-menu';

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
let captureStarted = false;
const listeners = new Set<() => void>();

const notify = (): void => {
    listeners.forEach(listener => {
        try { listener(); } catch { /* un oyente roto no bloquea al resto */ }
    });
};

/** Suscripción para useSyncExternalStore. */
export const subscribeInstallState = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

/** Foto estable para useSyncExternalStore: cambia solo si cambia el estado. */
export interface InstallState {
    hasPrompt: boolean;
    installed: boolean;
}
let installState: InstallState = { hasPrompt: false, installed: false };
const refreshInstallState = (): void => {
    const next = { hasPrompt: deferredPrompt !== null, installed };
    if (next.hasPrompt !== installState.hasPrompt || next.installed !== installState.installed) {
        installState = next;
        notify();
    }
};
export const getInstallState = (): InstallState => installState;

/**
 * Captura `beforeinstallprompt` en cuanto arranca la app: si no se
 * guarda el evento, Chrome no ofrece instalación a petición y la
 * mesa depende del aviso automático del navegador. Idempotente.
 */
export const captureInstallPrompt = (): void => {
    if (captureStarted || typeof window === 'undefined') return;
    captureStarted = true;
    window.addEventListener('beforeinstallprompt', event => {
        // Sin preventDefault Chrome muestra su propio aviso; lo
        // diferimos al botón de Ajustes → Sistema, que no interrumpe
        // la mesa a mitad de preparación.
        event.preventDefault();
        deferredPrompt = event as BeforeInstallPromptEvent;
        refreshInstallState();
    });
    window.addEventListener('appinstalled', () => {
        installed = true;
        deferredPrompt = null;
        refreshInstallState();
    });
};

/**
 * Muestra el diálogo nativo de instalación. El evento es de un solo
 * uso: se consume sea cual sea el resultado.
 */
export const promptInstall = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const event = deferredPrompt;
    if (!event) return 'unavailable';
    deferredPrompt = null;
    refreshInstallState();
    try {
        await event.prompt();
        const choice = await event.userChoice;
        return choice.outcome;
    } catch {
        return 'dismissed';
    }
};

// ---------------------------------------------------------------------------
// Detección de entorno (pura, testeable)
// ---------------------------------------------------------------------------

/** true si la app ya corre instalada (standalone/fullscreen/minimal-ui). */
export const isStandaloneDisplay = (
    matchMediaFn: ((query: string) => { matches: boolean }) | null,
    navigatorStandalone: boolean | undefined
): boolean => {
    if (navigatorStandalone === true) return true; // iOS Safari
    if (!matchMediaFn) return false;
    try {
        return matchMediaFn('(display-mode: standalone)').matches ||
            matchMediaFn('(display-mode: fullscreen)').matches ||
            matchMediaFn('(display-mode: minimal-ui)').matches;
    } catch {
        return false;
    }
};

/**
 * iOS/iPadOS: Safari no dispara beforeinstallprompt; instalar es
 * manual (Compartir → Añadir a pantalla de inicio). iPadOS se
 * presenta como Macintosh pero con pantalla táctil.
 */
export const isIosDevice = (
    userAgent: string,
    platform: string,
    maxTouchPoints: number
): boolean => {
    if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
    return platform === 'MacIntel' && maxTouchPoints > 1;
};

/** Qué mostrar en Ajustes → Sistema según el entorno. */
export const installAdvice = (input: {
    standalone: boolean;
    hasPrompt: boolean;
    installed: boolean;
    isIos: boolean;
}): InstallAdvice => {
    if (input.standalone || input.installed) return 'installed';
    if (input.hasPrompt) return 'prompt';
    if (input.isIos) return 'ios-manual';
    return 'browser-menu';
};

/** Consejo para el navegador actual (envoltorio con globals). */
export const currentInstallAdvice = (state: InstallState): InstallAdvice => {
    if (typeof window === 'undefined') return 'browser-menu';
    const nav = window.navigator as Navigator & { standalone?: boolean };
    return installAdvice({
        standalone: isStandaloneDisplay(
            typeof window.matchMedia === 'function' ? window.matchMedia.bind(window) : null,
            nav.standalone
        ),
        hasPrompt: state.hasPrompt,
        installed: state.installed,
        isIos: isIosDevice(nav.userAgent || '', nav.platform || '', nav.maxTouchPoints || 0),
    });
};

// ---------------------------------------------------------------------------
// Multi-pestaña: qué claves compartidas merecen aviso
// ---------------------------------------------------------------------------

/**
 * Claves impostor_* cuyo cambio desde otra pestaña puede pisar esta
 * (sesión, historial, ronda en curso, ajustes, progresión…). Las
 * triviales (tema, volumen, pestaña de modos, snapshot de
 * rendimiento, id de sesión) no avisan: sincronizarlas a ojo no
 * rompe nada y avisar por ellas sería ruido en cada toque.
 * Los respaldos `.corrupt-*` tampoco: son la recuperación de la otra
 * pestaña, no un cambio de datos de juego.
 * `null` (localStorage.clear() en otra pestaña) sí avisa.
 *
 * Política (segura, sin decisión de Jose): solo avisar, nunca
 * recargar ni pisar el estado en memoria de esta pestaña. Si Jose
 * quiere sincronización automática entre pestañas, es una decisión
 * suya documentada en docs/MANANA-2026-12-14.md.
 */
const TRIVIAL_SHARED_KEYS = new Set([
    'impostor_theme_v1',
    'impostor_theme_color_v1',
    'impostor_volume_v1',
    'impostor_active_mode_tab',
    'impostor_reduced_motion_v1',
    'impostor_perf_snapshot_v1',
    'impostor_session_id_v1',
]);

export const isSharedStorageKey = (key: string | null): boolean => {
    if (key === null) return true;
    if (!key.startsWith('impostor_')) return false;
    if (key.includes('.corrupt-')) return false;
    return !TRIVIAL_SHARED_KEYS.has(key);
};

// ---------------------------------------------------------------------------
// theme-color desde el fondo del tema
// ---------------------------------------------------------------------------

/**
 * Color sólido para la meta theme-color (barra de estado) a partir
 * del `bg` del tema. Android/Brave no dejan dibujar bajo la barra
 * en una PWA (sin edge-to-edge web): la mejor integración es que
 * la barra lleve el color exacto del borde superior de la app.
 * En degradados se interpola el color arriba en el centro para
 * una pantalla tipo OnePlus 9 (412x915), no el primer hex, que
 * en un degradado diagonal es la esquina. Sin hex, negro.
 */
export const themeColorFromBg = (bg: string | undefined | null): string => {
    if (!bg) return '#000000';
    const stops = [...bg.matchAll(/(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})\b(?:\s*(\d+(?:\.\d+)?)%)?/g)]
        .map(m => ({ hex: m[1], at: m[2] ? Number(m[2]) / 100 : null }));
    if (!stops.length) return '#000000';
    if (!bg.includes('gradient') || stops.length === 1) return stops[0].hex;
    stops.forEach((s, i) => { if (s.at === null) s.at = i / (stops.length - 1); });
    let t: number;
    const angle = /linear-gradient\(\s*(-?\d+(?:\.\d+)?)deg/.exec(bg);
    if (angle) {
        const rad = Number(angle[1]) * Math.PI / 180;
        const dx = Math.sin(rad), dy = -Math.cos(rad);
        const len = Math.abs(412 * dx) + Math.abs(915 * dy);
        t = 0.5 + (-457.5 * dy) / len; // punto (centro, borde superior)
    } else if (bg.includes('at top')) {
        t = 0.3;
    } else {
        t = 0.75; // radial centrado: el borde superior va hacia el final
    }
    t = Math.min(1, Math.max(0, t));
    const rgb = (hex: string) => {
        const h = hex.length === 4 ? [...hex.slice(1)].map(c => c + c).join('') : hex.slice(1);
        return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
    };
    let a = stops[0], b = stops[stops.length - 1];
    for (let i = 0; i < stops.length - 1; i++) {
        if (t >= (stops[i].at ?? 0) && t <= (stops[i + 1].at ?? 1)) { a = stops[i]; b = stops[i + 1]; break; }
    }
    const span = (b.at ?? 1) - (a.at ?? 0);
    const f = span > 0 ? (t - (a.at ?? 0)) / span : 0;
    const [ra, ga, ba] = rgb(a.hex), [rb, gb, bb] = rgb(b.hex);
    const mix = (x: number, y: number) => Math.round(x + (y - x) * f).toString(16).padStart(2, '0');
    return `#${mix(ra, rb)}${mix(ga, gb)}${mix(ba, bb)}`;
};
