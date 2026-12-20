import { useEffect, useRef, useState, memo } from 'react';
import { ThemeConfig } from '../types';
import { prefersReducedMotion } from '../hooks/useDialog';
import {
    BACKGROUND_FPS,
    BACKGROUND_MAX_DPR,
    BACKGROUND_MAX_PARTICLES,
    BACKGROUND_MAX_PARTICLES_LOW,
} from '../utils/performanceBudget';

interface BackgroundProps {
    theme: ThemeConfig;
    phase?: string;
    isTroll?: boolean;
    isParty?: boolean;
    activeColor?: string;
    performanceMode?: boolean;
}

export const Background = memo(({ theme, phase, isTroll, isParty, activeColor, performanceMode }: BackgroundProps) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const mousePosRef = useRef({ x: 50, y: 50 }); // Percentage 0-100
    const isPageVisibleRef = useRef(true);

    // Valores vivos para el canvas: cambiar de jugador/fase/color
    // NO reinicia las partículas (Fase 4), solo actualiza la ref.
    const liveRef = useRef({ theme, phase, isTroll, isParty, activeColor, performanceMode });
    liveRef.current = { theme, phase, isTroll, isParty, activeColor, performanceMode };

    // Movimiento reducido en caliente: activar el ajuste con la app
    // abierta debe parar el canvas ya montado, no solo al cambiar
    // de tema (el CSS global no para este bucle JS).
    const [reducedMotion, setReducedMotion] = useState(() => prefersReducedMotion());
    useEffect(() => {
        const sync = () => setReducedMotion(prefersReducedMotion());
        const observer = new MutationObserver(sync);
        observer.observe(document.documentElement, {
            attributes: true, attributeFilter: ['data-motion'],
        });
        const media = window.matchMedia('(prefers-reduced-motion: reduce)');
        media.addEventListener?.('change', sync);
        sync();
        return () => {
            observer.disconnect();
            media.removeEventListener?.('change', sync);
        };
    }, []);

    const blob1Ref = useRef<HTMLDivElement>(null);
    const blob2Ref = useRef<HTMLDivElement>(null);
    const blob3Ref = useRef<HTMLDivElement>(null);

    // MOUSE TRACKING FOR AURA MODE & PARTICLES (Uses Ref to avoid React re-renders)
    useEffect(() => {
        let lastEventTime = 0;
        const throttleDelay = performanceMode ? 32 : 16; // ~30fps vs ~60fps for pointer events

        const handleMouseMove = (e: MouseEvent) => {
            const now = performance.now();
            if (now - lastEventTime < throttleDelay) return;
            lastEventTime = now;
            
            const x = (e.clientX / window.innerWidth) * 100;
            const y = (e.clientY / window.innerHeight) * 100;
            mousePosRef.current = { x, y };
        };

        const handleTouchMove = (e: TouchEvent) => {
            const now = performance.now();
            if (now - lastEventTime < throttleDelay) return;
            lastEventTime = now;

            const touch = e.touches[0];
            const x = (touch.clientX / window.innerWidth) * 100;
            const y = (touch.clientY / window.innerHeight) * 100;
            mousePosRef.current = { x, y };
        };

        window.addEventListener('mousemove', handleMouseMove, { passive: true });
        window.addEventListener('touchmove', handleTouchMove, { passive: true });

        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('touchmove', handleTouchMove);
        };
    }, [performanceMode]);

    // PAGE VISIBILITY MONITOR (Pauses rendering tasks when page is hidden)
    useEffect(() => {
        const handleVisibilityChange = () => {
            const visible = document.visibilityState === 'visible';
            isPageVisibleRef.current = visible;
            if (blob3Ref.current) {
                blob3Ref.current.style.animationPlayState = visible ? 'running' : 'paused';
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => {
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, []);

    // RENDER AURA MODE (CSS BLOBS LOOP - direct DOM writes to skip React re-renders)
    useEffect(() => {
        if (theme.particleType !== 'aura') return;

        let auraAnimId = 0;
        let lastX = -999;
        let lastY = -999;

        // Sin bucle permanente: se despierta con el puntero y se
        // duerme en cuanto la posición deja de cambiar. Antes era
        // un rAF a la frecuencia de la pantalla (120 Hz) para
        // siempre, aunque nadie tocara nada.
        const updateBlobs = () => {
            auraAnimId = 0;
            if (!isPageVisibleRef.current) return;

            const { x, y } = mousePosRef.current;
            if (x === lastX && y === lastY) return;

            lastX = x;
            lastY = y;

            if (blob1Ref.current) {
                blob1Ref.current.style.transform = `translate3d(${x * 0.5}px, ${y * 0.5}px, 0)`;
            }
            if (blob2Ref.current) {
                blob2Ref.current.style.transform = `translate3d(-${x * 0.3}px, -${y * 0.3}px, 0)`;
            }
        };

        const wake = () => {
            if (!auraAnimId) auraAnimId = requestAnimationFrame(updateBlobs);
        };
        wake();
        window.addEventListener('mousemove', wake, { passive: true });
        window.addEventListener('touchmove', wake, { passive: true });

        return () => {
            cancelAnimationFrame(auraAnimId);
            window.removeEventListener('mousemove', wake);
            window.removeEventListener('touchmove', wake);
        };
    }, [theme.particleType]);

    // CANVAS ANIMATION (STANDARD & PREMIUM MODES)
    useEffect(() => {
        if (liveRef.current.theme.particleType === 'aura' || liveRef.current.theme.particleType === 'none') return;

        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        let animationFrameId: number;
        let time = 0;

        let particles: Particle[] = [];
        const dpr = Math.min(window.devicePixelRatio || 1, BACKGROUND_MAX_DPR);
        const resize = () => {
            canvas.width = Math.floor(window.innerWidth * dpr);
            canvas.height = Math.floor(window.innerHeight * dpr);
            canvas.style.width = `${window.innerWidth}px`;
            canvas.style.height = `${window.innerHeight}px`;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };
        // Resize con debounce: abrir el teclado en el móvil dispara
        // varios resize seguidos y reasignar el canvas en cada uno
        // es trabajo (y calor) innecesario.
        let resizeTimer = 0;
        const onResize = () => {
            window.clearTimeout(resizeTimer);
            resizeTimer = window.setTimeout(() => {
                resize();
                if (prefersReducedMotion() || liveRef.current.performanceMode) {
                    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
                    particles.forEach(pt => pt.draw());
                }
            }, 150);
        };
        window.addEventListener('resize', onResize);
        resize();

        // Particle Class
        class Particle {
            x: number;
            y: number;
            size: number;
            speedX: number;
            speedY: number;
            char: string;
            opacity: number;
            originalSpeedY: number;
            trail: { x: number, y: number, opacity: number }[]; // For Cyber theme
            hue: number; // For Party Mode

            // Premium Properties
            rotation: number;
            rotationSpeed: number;
            oscillationOffset: number;
            customColor: string;

            constructor() {
                this.x = Math.random() * window.innerWidth;
                this.y = Math.random() * window.innerHeight;

                // Base Speed
                const baseSpeed = liveRef.current.theme.particleSpeed || 0.5;

                // Type Specific Init
                switch (liveRef.current.theme.particleType) {
                    case 'silk':
                        this.size = Math.random() * 2 + 0.5;
                        this.speedY = -(Math.random() * baseSpeed + 0.1); // Upward
                        this.speedX = 0;
                        break;
                    case 'stardust':
                        this.size = Math.random() * 3 + 1;
                        this.speedY = (Math.random() - 0.5) * baseSpeed;
                        this.speedX = (Math.random() - 0.5) * baseSpeed;
                        break;
                    case 'foliage':
                        this.size = Math.random() * 4 + 2;
                        this.speedY = Math.random() * baseSpeed + 0.2; // Downward
                        this.speedX = 0;
                        break;
                    case 'aurora':
                        this.size = Math.random() * 20 + 10;
                        this.speedY = -(Math.random() * baseSpeed + 0.2); // Upward flow
                        this.speedX = 0;
                        break;
                    case 'goldleaf':
                        this.size = Math.random() * 8 + 4;
                        this.speedY = Math.random() * baseSpeed + 0.5; // Downward
                        this.speedX = (Math.random() - 0.5) * 1;
                        break;
                    case 'plankton':
                        this.size = Math.random() * 3 + 1;
                        this.speedY = (Math.random() - 0.5) * baseSpeed;
                        this.speedX = (Math.random() - 0.5) * baseSpeed;
                        break;
                    case 'ember':
                        this.size = Math.random() * 4 + 1;
                        this.speedY = -(Math.random() * baseSpeed + 0.5); // Upward
                        this.speedX = (Math.random() - 0.5) * 0.5;
                        break;
                    default:
                        // Classic behavior
                        this.size = Math.random() * (liveRef.current.theme.particleType !== 'circle' ? 14 : 3) + 1;
                        this.speedY = liveRef.current.theme.particleType === 'rain' || liveRef.current.theme.particleType === 'binary'
                            ? Math.random() * 3 + 2
                            : (Math.random() - 0.5) * 0.5;
                        this.speedX = liveRef.current.theme.particleType === 'rain' || liveRef.current.theme.particleType === 'binary'
                            ? 0
                            : (Math.random() - 0.5) * 0.5;
                }

                this.originalSpeedY = this.speedY;

                // Character for Binary/Rain
                this.char = liveRef.current.theme.particleType === 'binary' ? (Math.random() > 0.5 ? "1" : "0") : "";
                if (liveRef.current.theme.particleType === 'rain') {
                    const chars = "ﾊﾐﾋｰｳｼﾅﾓﾆｻﾜﾂｵﾘｱﾎﾃﾏｹﾒｴｶｷﾑﾕﾗｾﾈｽﾀﾇﾍ";
                    this.char = chars[Math.floor(Math.random() * chars.length)];
                }

                this.opacity = Math.random() * 0.5 + 0.1;
                this.trail = [];
                this.hue = Math.random() * 360;

                this.rotation = Math.random() * 360;
                this.rotationSpeed = (Math.random() - 0.5) * 2;
                this.oscillationOffset = Math.random() * 100;

                // Color Logic
                this.customColor = '';
                if (liveRef.current.theme.particleColor) {
                    if (Array.isArray(liveRef.current.theme.particleColor)) {
                        this.customColor = liveRef.current.theme.particleColor[Math.floor(Math.random() * liveRef.current.theme.particleColor.length)];
                    } else {
                        this.customColor = liveRef.current.theme.particleColor;
                    }
                }
            }

            update() {
                // Game State Reactivity
                let speedMultiplier = 1;
                if (liveRef.current.phase === 'revealing') speedMultiplier = 0.5;
                if (liveRef.current.isTroll) speedMultiplier = 4.0;
                if (liveRef.current.isParty) speedMultiplier = 2.0;

                // --- PREMIUM BEHAVIORS ---

                if (liveRef.current.theme.particleType === 'silk') {
                    // Sinusoidal movement
                    this.x += Math.sin(time * 0.01 + this.oscillationOffset) * 0.5;
                } else if (liveRef.current.theme.particleType === 'goldleaf') {
                    // Leaf falling physics
                    this.rotation += this.rotationSpeed;
                    this.x += Math.sin(time * 0.02 + this.oscillationOffset) * 1;
                } else if (liveRef.current.theme.particleType === 'ember') {
                    // Zigzag upward
                    this.x += Math.cos(time * 0.05 + this.oscillationOffset) * 0.5;
                    this.opacity -= 0.002;
                    if (this.opacity <= 0) this.reset();
                } else if (liveRef.current.theme.particleType === 'plankton' || liveRef.current.theme.particleType === 'stardust') {
                    // Interaction: Repel from mouse/touch (Optimized distance comparison)
                    const mPos = mousePosRef.current;
                    const dx = this.x - (mPos.x * window.innerWidth / 100);
                    const dy = this.y - (mPos.y * window.innerHeight / 100);
                    const distSq = dx * dx + dy * dy;
                    const radius = 150;
                    if (distSq < radius * radius) {
                        const dist = Math.sqrt(distSq);
                        if (dist > 0) {
                            const force = (radius - dist) / radius;
                            this.x += (dx / dist) * force * 5;
                            this.y += (dy / dist) * force * 5;
                        }
                    }
                }

                this.y += this.speedY * speedMultiplier;
                this.x += this.speedX * speedMultiplier;

                // Cyber Theme Trail
                if (liveRef.current.theme.name === "Night City") {
                    this.trail.push({ x: this.x, y: this.y, opacity: this.opacity });
                    if (this.trail.length > 5) this.trail.shift();
                }

                // Party Mode Jitter
                if (liveRef.current.isParty) {
                    this.hue = (this.hue + 5) % 360;
                    if (Math.random() > 0.95) this.x += (Math.random() - 0.5) * 10;
                }

                // Bounds Check & Reset
                if (this.y > window.innerHeight + 20 || this.y < -20 || this.x > window.innerWidth + 20 || this.x < -20) {
                    this.reset();
                }
            }

            reset() {
                this.x = Math.random() * window.innerWidth;
                // Respawn logic based on direction
                if (this.speedY > 0) this.y = -20;
                else if (this.speedY < 0) this.y = window.innerHeight + 20;
                else this.y = Math.random() * window.innerHeight;

                this.opacity = Math.random() * 0.5 + 0.1;
                if (liveRef.current.theme.particleType === 'ember') this.opacity = 0.8;
            }

            draw() {
                if (!ctx) return;

                // Logic for Colors
                let drawColor = this.customColor || liveRef.current.theme.accent;

                // Priority overrides
                if (liveRef.current.isParty) {
                    drawColor = `hsl(${this.hue}, 100%, 60%)`;
                } else if (liveRef.current.phase === 'revealing' && liveRef.current.activeColor && !this.customColor) {
                    drawColor = liveRef.current.activeColor;
                } else if (liveRef.current.isTroll) {
                    drawColor = Math.random() > 0.8 ? '#ef4444' : (this.customColor || liveRef.current.theme.accent);
                }

                ctx.fillStyle = drawColor;
                ctx.globalAlpha = this.opacity;

                // --- PREMIUM DRAWING ---

                if (liveRef.current.theme.particleType === 'goldleaf') {
                    ctx.save();
                    ctx.translate(this.x, this.y);
                    ctx.rotate(this.rotation * Math.PI / 180);
                    // Metallic effect simulation via gradient or simple shape
                    ctx.fillRect(-this.size / 2, -this.size / 2, this.size, this.size);
                    ctx.restore();
                } else if (liveRef.current.theme.particleType === 'silk') {
                    // Thin lines
                    ctx.beginPath();
                    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
                    ctx.fill();
                    // Optional trail for silk?
                } else if (liveRef.current.theme.particleType === 'aurora') {
                    // Vertical ribbons (simulated as elongated ellipses)
                    ctx.beginPath();
                    ctx.ellipse(this.x, this.y, this.size, this.size * 4, 0, 0, Math.PI * 2);
                    ctx.fill();
                } else if (liveRef.current.theme.particleType === 'circle' || liveRef.current.theme.particleType === 'stardust' || liveRef.current.theme.particleType === 'plankton' || liveRef.current.theme.particleType === 'ember') {
                    ctx.beginPath();
                    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
                    ctx.fill();
                } else if (liveRef.current.theme.particleType === 'foliage') {
                    // Simple leaf shape approximation
                    ctx.save();
                    ctx.translate(this.x, this.y);
                    ctx.rotate(this.rotation * Math.PI / 180);
                    ctx.beginPath();
                    ctx.ellipse(0, 0, this.size, this.size / 2, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                } else {
                    // Text based (Binary/Rain)
                    ctx.font = `${this.size}px ${liveRef.current.theme.font}`;
                    ctx.fillText(this.char, this.x, this.y);
                }

                // Cyber Theme Trails
                if (liveRef.current.theme.name === "Night City" && this.trail.length > 0 && !liveRef.current.isParty) {
                    for (let i = 0; i < this.trail.length; i++) {
                        const point = this.trail[i];
                        const trailOpacity = (i / this.trail.length) * this.opacity * 0.5;
                        ctx.fillStyle = liveRef.current.phase === 'revealing' && liveRef.current.activeColor ? liveRef.current.activeColor : liveRef.current.theme.accent;
                        ctx.globalAlpha = trailOpacity;
                        ctx.fillText(this.char, point.x, point.y);
                    }
                }
            }
        }

        const initParticles = () => {
            particles = [];
            let count = liveRef.current.theme.particleCount || (liveRef.current.theme.particleType === 'circle' ? 60 : 80);
            if (liveRef.current.isTroll || liveRef.current.isParty) count *= 1.5;
            
            // Hard particle count cap for performance
            const maxParticles = liveRef.current.performanceMode ? BACKGROUND_MAX_PARTICLES_LOW : BACKGROUND_MAX_PARTICLES;
            count = Math.min(Math.floor(count), maxParticles);

            for (let i = 0; i < count; i++) {
                particles.push(new Particle());
            }
        };

        initParticles();

        if (prefersReducedMotion() || liveRef.current.performanceMode) {
            // Fondo estático: un solo fotograma, sin bucle. En ligero
            // también: el manual promete «sin animaciones continuas» y
            // el canvas a 12 fps era el único bucle que quedaba (en
            // automático entra por calor: no debe seguir despertando
            // la GPU 12 veces/s). Al cambiar tema/ligero el efecto se
            // reinicia y repinta; en resize se redibuja arriba.
            ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
            particles.forEach(p => p.draw());
            return () => { window.clearTimeout(resizeTimer); window.removeEventListener('resize', onResize); };
        }

        // Bucle con presupuesto: se duerme con setTimeout hasta el
        // siguiente fotograma en vez de despertar en cada vsync
        // (120/s en pantallas de 120 Hz) y se para del todo con la
        // pestaña oculta o en reposo (data-idle tras 30 s sin
        // interacción, ver App.tsx), reanudando al volver/tocar.
        // El último fotograma queda pintado: el fondo no desaparece.
        const fps = BACKGROUND_FPS;
        const fpsInterval = 1000 / fps;
        let timerId = 0;
        let stopped = false;
        let idle = document.documentElement.dataset.idle === 'true';

        const drawFrame = () => {
            time++;
            ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
            particles.forEach(p => {
                p.update();
                p.draw();
            });
        };

        const schedule = () => {
            if (stopped || idle) return;
            timerId = window.setTimeout(() => {
                animationFrameId = requestAnimationFrame(() => {
                    if (!stopped && !idle && isPageVisibleRef.current) drawFrame();
                    schedule();
                });
            }, fpsInterval);
        };

        const resume = () => {
            if (stopped || idle) return;
            window.clearTimeout(timerId);
            cancelAnimationFrame(animationFrameId);
            drawFrame();
            schedule();
        };

        const onVisibility = () => {
            if (document.visibilityState === 'visible') resume();
        };
        document.addEventListener('visibilitychange', onVisibility);

        const idleObserver = new MutationObserver(() => {
            const nowIdle = document.documentElement.dataset.idle === 'true';
            if (nowIdle === idle) return;
            idle = nowIdle;
            if (idle) {
                window.clearTimeout(timerId);
                cancelAnimationFrame(animationFrameId);
            } else if (isPageVisibleRef.current) {
                resume();
            }
        });
        idleObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-idle'],
        });

        drawFrame();
        schedule();

        return () => {
            stopped = true;
            idleObserver.disconnect();
            window.clearTimeout(timerId);
            cancelAnimationFrame(animationFrameId);
            document.removeEventListener('visibilitychange', onVisibility);
            window.clearTimeout(resizeTimer);
            window.removeEventListener('resize', onResize);
        };
    // Tipo de partícula, tema y modo ligero reinician el sistema
    // (fps y nº de partículas se leen al montar: sin esto, activar
    // el ligero no aligeraba el canvas). Fase, color y fiesta se
    // leen de liveRef sin reiniciar.
    }, [theme.particleType, theme.name, performanceMode, reducedMotion]);

    // STATIC THEMES: sin partículas ni canvas. El retorno va DESPUÉS de
    // todos los hooks (Fase 1): antes estaba al principio y cambiar a
    // un tema sin partículas rompía el orden de hooks de React.
    if (theme.particleType === 'none') {
        return null;
    }

    // RENDER AURA MODE (CSS BLOBS)
    if (theme.particleType === 'aura') {
        const isLuminous = theme.name.includes("Luminous");
        const useActiveColor = phase === 'revealing' && activeColor;
        // QA 2026-12-14: las manchas lavaban el nombre del jugador y
        // los textos del reparto. Opacidad contenida siempre y aún
        // menor mientras se reparte o se ven resultados, donde manda
        // la legibilidad. Sin blur nuevo: solo menos alfa.
        const calm = phase && phase !== 'setup' ? 0.55 : 1;

        return (
            <div aria-hidden="true" className="fixed inset-0 overflow-hidden pointer-events-none z-0">
                {/* STOCHASTIC GRAIN LAYER */}
                <div
                    className="aura-grain absolute inset-0 z-[1] opacity-[0.05] pointer-events-none mix-blend-overlay"
                    style={{
                        backgroundImage: 'url("data:image/svg+xml,%3Csvg viewBox=\'0 0 200 200\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cfilter id=\'noiseFilter\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.8\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23noiseFilter)\'/%3E%3C/svg%3E")'
                    }}
                />

                {/* BLOB 1 */}
                <div
                    ref={blob1Ref}
                    className={`absolute rounded-full ${performanceMode ? 'blur-[40px]' : 'blur-[60px]'}`}
                    style={{
                        width: '50vw',
                        height: '50vw',
                        background: useActiveColor ? activeColor : (isLuminous ? '#FCD34D' : '#00D1FF'),
                        opacity: (isLuminous ? 0.28 : 0.1) * calm,
                        top: '-10%',
                        left: '-10%',
                        mixBlendMode: (isLuminous && !performanceMode) ? 'multiply' : 'normal'
                    }}
                />

                {/* BLOB 2 */}
                <div
                    ref={blob2Ref}
                    className={`absolute rounded-full ${performanceMode ? 'blur-[50px]' : 'blur-[80px]'}`}
                    style={{
                        width: '40vw',
                        height: '40vw',
                        background: useActiveColor ? activeColor : (isLuminous ? '#F472B6' : '#BD00FF'),
                        opacity: (isLuminous ? 0.22 : 0.08) * calm,
                        bottom: '10%',
                        right: '10%',
                        mixBlendMode: (isLuminous && !performanceMode) ? 'multiply' : 'normal'
                    }}
                />

                {/* BLOB 3 */}
                <div
                    ref={blob3Ref}
                    className={`aura-blob-pulse absolute rounded-full ${performanceMode ? 'blur-[60px]' : 'blur-[100px]'}`}
                    style={{
                        width: '60vw',
                        height: '60vw',
                        background: useActiveColor ? activeColor : (isLuminous ? '#67E8F9' : '#00FF85'),
                        // Pulso propio (index.css) alrededor de esta
                        // opacidad: el pulse genérico de Tailwind
                        // subía a 0,5 absoluto y en reposo podía
                        // quedar congelado ahí.
                        ['--aura-opacity' as string]: (isLuminous ? 0.16 : 0.05) * calm,
                        opacity: (isLuminous ? 0.16 : 0.05) * calm,
                        top: '50%',
                        left: '50%',
                        transform: 'translate(-50%, -50%)',
                        mixBlendMode: (isLuminous && !performanceMode) ? 'multiply' : 'normal'
                    }}
                />
            </div>
        );
    }

    return (
        <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="fixed inset-0 pointer-events-none z-0 opacity-60"
            // Sin filter: blur() CSS: era una pasada de desenfoque de
            // pantalla completa en cada fotograma (calor en móvil).
            // Las partículas ya son blandas por opacidad.
        />
    );
}, (prevProps, nextProps) => {
    // Optimization: Only re-render if visual themes or game state changes significantly
    return (
        prevProps.theme.name === nextProps.theme.name &&
        prevProps.theme.particleType === nextProps.theme.particleType &&
        prevProps.phase === nextProps.phase &&
        prevProps.isTroll === nextProps.isTroll &&
        prevProps.isParty === nextProps.isParty &&
        prevProps.activeColor === nextProps.activeColor &&
        prevProps.performanceMode === nextProps.performanceMode
    );
});