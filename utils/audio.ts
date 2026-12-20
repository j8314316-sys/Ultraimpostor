/**
 * Audio sintetizado con WebAudio (Fase 4).
 *
 * Antes el ajuste de sonido intentaba reproducir un archivo de
 * ambiente que no existía en el repo: activar el sonido no sonaba.
 * Ahora todo se genera en el dispositivo, sin archivos binarios:
 *
 * - Ambiente opcional: un colchón grave muy suave (dos osciladores
 *   desafinados + filtro paso-bajo + LFO lento de ganancia).
 * - Efectos neutros e IDÉNTICOS para todos los roles (revelar, pasar,
 *   confirmar): en modo discreto el sonido no delata a nadie.
 *
 * Nada suena sin gesto previo del usuario (política autoplay): el
 * AudioContext se crea/reanuda solo desde un gesto o desde un efecto
 * que ya ha tenido uno. En segundo plano se suspende.
 */

export type SoundEffect = 'reveal' | 'pass' | 'confirm';

interface AudioConfig {
    enabled: boolean;
    /** 0..1, ya validado por quien llama; aquí se acota otra vez. */
    volume: number;
}

let config: AudioConfig = { enabled: false, volume: 0.15 };
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let ambientNodes: { stop: () => void } | null = null;
let gestureSeen = false;
/** Token de la suspensión diferida en reposo: cualquier actividad
 *  (despertar, gesto, efecto) lo invalida para no suspender a mitad. */
let idleSuspendEpoch = 0;

const clampVolume = (v: number) =>
    Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.15;

export function setAudioConfig(next: AudioConfig): void {
    config = { enabled: next.enabled, volume: clampVolume(next.volume) };
    if (master && ctx) {
        master.gain.setTargetAtTime(config.volume, ctx.currentTime, 0.05);
    }
    if (!config.enabled) stopAmbient();
    else if (gestureSeen) startAmbient();
}

/** Marca que ya hubo gesto: a partir de aquí el ambiente puede sonar. */
export function noteUserGesture(): void {
    gestureSeen = true;
    if (config.enabled) startAmbient();
}

function ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
        // Contexto cerrado (p. ej. tras una interrupción larga en
        // iOS): se descarta y se recrea, o el sonido moría para
        // toda la sesión.
        if (ctx && (ctx.state as string) === 'closed') {
            ctx = null;
            master = null;
            ambientNodes = null;
        }
        if (!ctx) {
            const AC = window.AudioContext ||
                (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!AC) return null;
            ctx = new AC();
            master = ctx.createGain();
            master.gain.value = config.volume;
            master.connect(ctx.destination);
        }
        // 'interrupted' es el estado de iOS tras auriculares/Siri/
        // alarma sin cambio de visibilidad: también hay que
        // reanudarlo, o el ambiente quedaba mudo hasta ocultar y
        // volver a mostrar la app.
        if ((ctx.state as string) !== 'running' && document.visibilityState === 'visible') {
            void ctx.resume().catch(() => { /* autoplay: se reintentará en el próximo gesto */ });
        }
        return ctx;
    } catch {
        return null;
    }
}

export function startAmbient(): void {
    if (!config.enabled || ambientNodes) return;
    // En reposo (data-idle) todo lo decorativo para, también el
    // ambiente: los osciladores mantenían despierto el hardware de
    // audio con el móvil olvidado sobre la mesa.
    if (typeof document !== 'undefined' &&
        document.documentElement.dataset.idle === 'true') return;
    const ac = ensureContext();
    if (!ac || !master) return;
    if (ac.state !== 'running') {
        // Reanudación asíncrona (primer gesto, iOS interrumpido):
        // sin reintento el ambiente quedaba mudo hasta el siguiente
        // efecto, aunque el ajuste estuviera activado.
        void ac.resume().then(() => startAmbient()).catch(() => { /* sin gesto válido */ });
        return;
    }

    const gain = ac.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(0.05, ac.currentTime, 1.2);

    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;

    // Acorde grave abierto (La2 + Mi3 + La3), desafinado unos cents
    // para que respire sin convertirse en melodía.
    const oscs = [110, 164.81, 220].map((freq, i) => {
        const osc = ac.createOscillator();
        osc.type = i === 2 ? 'triangle' : 'sine';
        osc.frequency.value = freq;
        osc.detune.value = i === 1 ? 4 : -3;
        osc.connect(filter);
        osc.start();
        return osc;
    });

    // LFO lentísimo sobre la ganancia: oleaje, no pulso.
    const lfo = ac.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ac.createGain();
    lfoGain.gain.value = 0.018;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    lfo.start();

    filter.connect(gain);
    gain.connect(master);

    ambientNodes = {
        stop: () => {
            try {
                gain.gain.setTargetAtTime(0, ac.currentTime, 0.3);
                const nodes = [...oscs, lfo];
                window.setTimeout(() => {
                    nodes.forEach(n => { try { n.stop(); } catch { /* ya parado */ } });
                    try { gain.disconnect(); } catch { /* noop */ }
                }, 900);
            } catch { /* noop */ }
        },
    };
}

export function stopAmbient(): void {
    ambientNodes?.stop();
    ambientNodes = null;
}

/** Pausa en segundo plano; reanuda al volver si el sonido sigue activo. */
export function handleAudioVisibility(visible: boolean): void {
    if (!ctx) return;
    if (!visible) {
        stopAmbient();
        void ctx.suspend().catch(() => { /* noop */ });
    } else if (config.enabled && gestureSeen) {
        void ctx.resume().then(() => startAmbient()).catch(() => { /* noop */ });
    }
}

/** Reposo: para el ambiente y suspende el contexto tras el fundido
 *  (sin nodos seguía renderizando silencio con la pantalla olvidada);
 *  al despertar, reanuda si sigue activo. */
export function handleAudioIdle(idle: boolean): void {
    if (idle) {
        stopAmbient();
        if (!ctx || typeof window === 'undefined') return;
        const epoch = ++idleSuspendEpoch;
        window.setTimeout(() => {
            if (epoch !== idleSuspendEpoch || ambientNodes || !ctx) return;
            if (document.documentElement.dataset.idle !== 'true') return;
            void ctx.suspend().catch(() => { /* noop */ });
        }, 1000);
    } else {
        idleSuspendEpoch++;
        if (config.enabled && gestureSeen && ctx) {
            void ctx.resume().then(() => startAmbient()).catch(() => { /* noop */ });
        }
    }
}

const EFFECT_NOTES: Record<SoundEffect, Array<{ freq: number; at: number; dur: number }>> = {
    // Mismo sonido para civil e impostor: neutro por diseño.
    reveal: [
        { freq: 392, at: 0, dur: 0.16 },
        { freq: 587.33, at: 0.07, dur: 0.22 },
    ],
    pass: [{ freq: 329.63, at: 0, dur: 0.14 }],
    confirm: [
        { freq: 440, at: 0, dur: 0.14 },
        { freq: 659.25, at: 0.08, dur: 0.2 },
    ],
};

export function playSoundEffect(effect: SoundEffect): void {
    if (!config.enabled) return;
    // Oculta no se programa nada: un temporizador que vence con el
    // móvil bloqueado (p. ej. «pass» a los 600 ms de pulsar
    // siguiente) dejaba las notas encoladas sobre el currentTime
    // congelado y el beep sonaba caducado al desbloquear, ya en
    // manos de otra persona. Tampoco cuenta como gesto.
    if (typeof document !== 'undefined' && document.hidden) return;
    idleSuspendEpoch++; // un efecto cancela la suspensión en reposo
    gestureSeen = true; // los efectos siempre nacen de un gesto
    const ac = ensureContext();
    if (!ac || !master) return;
    const schedule = () => {
        if (!master || (typeof document !== 'undefined' && document.hidden)) return;
        const now = ac.currentTime;
        for (const note of EFFECT_NOTES[effect]) {
            const osc = ac.createOscillator();
            osc.type = 'sine';
            osc.frequency.value = note.freq;
            const gain = ac.createGain();
            gain.gain.setValueAtTime(0, now + note.at);
            gain.gain.linearRampToValueAtTime(0.16, now + note.at + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + note.at + note.dur);
            osc.connect(gain);
            gain.connect(master);
            osc.start(now + note.at);
            osc.stop(now + note.at + note.dur + 0.05);
        }
        // Si el ambiente estaba esperando un gesto, este vale.
        startAmbient();
    };
    if ((ac.state as string) === 'running') {
        schedule();
    } else {
        // Suspendido/interrumpido visible: programar ya encolaría
        // las notas para cuando algo reanude el contexto (ráfaga
        // caducada). Se espera a la reanudación y solo suena si
        // sigue visible y casi al instante (primer gesto incluido).
        const startedAt = performance.now();
        void ac.resume()
            .then(() => {
                if (performance.now() - startedAt < 400) schedule();
            })
            .catch(() => { /* sin gesto válido: se descarta */ });
    }
}
