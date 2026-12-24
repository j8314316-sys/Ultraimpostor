import React, { useEffect, useRef, useState } from 'react';
import { Eye } from 'lucide-react';
import { ThemeConfig } from '../types';
import {
    SPOTLIGHT_STEP_MS, StarterAnimationThemeId, spotlightSequence,
    starterAnimationTheme,
} from '../utils/starterAnimation';
import { readableAccent } from '../utils/color';

/**
 * Nombre de «Puede empezar X» con animación opcional (Jose,
 * 2026-12-24). Contrato de secreto: solo recibe el nombre público
 * del iniciador, los nombres públicos de la mesa y el tema; la
 * coreografía es fija e idéntica salga quien salga. Toque para
 * saltar al estado final; en ligero/movimiento reducido se pinta
 * directo el estado final, igual que «Ninguna». No se repite al
 * despertar del reposo: el estado final se conserva montado.
 */
export const StarterName: React.FC<{
    name: string;
    tableNames: readonly string[];
    theme: ThemeConfig;
    variant: StarterAnimationThemeId;
}> = ({ name, tableNames, theme, variant }) => {
    const def = starterAnimationTheme(variant);
    const [done, setDone] = useState(false);
    const [spotIndex, setSpotIndex] = useState(0);
    const timersRef = useRef<number[]>([]);

    useEffect(() => {
        const reduced = typeof window !== 'undefined' && (
            window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
            document.documentElement.getAttribute('data-motion') === 'reduced' ||
            document.documentElement.getAttribute('data-perf') === 'low'
        );
        if (reduced || !def) {
            setDone(true);
            return;
        }
        const timers = timersRef.current;
        if (variant === 'spotlight') {
            let at = 0;
            SPOTLIGHT_STEP_MS.forEach((ms, i) => {
                at += ms;
                timers.push(window.setTimeout(() => setSpotIndex(i + 1), at));
            });
        }
        timers.push(window.setTimeout(() => setDone(true), def.durationMs));
        return () => {
            timers.forEach(t => window.clearTimeout(t));
            timersRef.current = [];
        };
        // Una sola vez al montar: despertar del reposo no la repite.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const skip = () => {
        timersRef.current.forEach(t => window.clearTimeout(t));
        timersRef.current = [];
        setSpotIndex(SPOTLIGHT_STEP_MS.length);
        setDone(true);
    };

    const sequence = variant === 'spotlight'
        ? spotlightSequence(tableNames, name)
        : [name];
    const shown = done ? name : sequence[Math.min(spotIndex, sequence.length - 1)];

    return (
        <div
            className="relative w-full overflow-hidden rounded-3xl"
            onPointerDown={done ? undefined : skip}
            aria-label={`Puede empezar ${name}`}
        >
            <h2
                aria-hidden={!done}
                className={`text-5xl sm:text-6xl font-extrabold leading-tight tracking-tight text-center break-words w-full ${!done && variant === 'seal' ? 'starter-seal-name' : ''} ${!done && variant === 'spotlight' ? 'starter-spot-name' : ''}`}
                style={{
                    color: theme.text,
                    fontFamily: theme.font,
                    textShadow: `0 0 50px ${theme.accent}60, 0 4px 15px rgba(0,0,0,0.5)`,
                    opacity: !done && variant === 'veil' ? 0.25 : 1,
                    transition: 'opacity 500ms ease 500ms',
                }}
            >
                {shown}
            </h2>

            {!done && variant === 'veil' && (
                <>
                    <span aria-hidden="true" className="starter-veil starter-veil-left"
                        style={{ background: `linear-gradient(100deg, ${theme.cardBg}, ${theme.accent}33)` }} />
                    <span aria-hidden="true" className="starter-veil starter-veil-right"
                        style={{ background: `linear-gradient(260deg, ${theme.cardBg}, ${theme.accent}33)` }} />
                    <span aria-hidden="true" className="starter-veil-eye" style={{ color: '#D4A94E' }}>
                        <Eye size={34} />
                    </span>
                </>
            )}
            {!done && variant === 'spotlight' && (
                <span aria-hidden="true" className="starter-spot-ring"
                    style={{ borderColor: readableAccent(theme) }} />
            )}
            {!done && variant === 'seal' && (
                <span aria-hidden="true" className="starter-seal"
                    style={{ background: `radial-gradient(circle at 35% 30%, ${theme.accent}, ${theme.accent}99 70%)` }}>
                    <Eye size={20} style={{ color: theme.bg }} />
                </span>
            )}
        </div>
    );
};
