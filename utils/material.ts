import type { MaterialScheme, ThemeConfig, UiFontId } from '../types';
import { uiFontStack } from './uiFont';

/**
 * Modo Material Design (Material 3, m3.material.io), decisión de
 * Jose 2026-12-16: no es un tema de colores más, es una capa de
 * diseño completa (tokens de color por roles, forma, elevación
 * tonal, state layers, ripple, movimiento emphasized y anatomía
 * de componentes en material.css) que se activa en Ajustes >
 * Visual y, al desactivarse, devuelve la app exactamente al tema
 * visual y la fuente general que hubiera.
 *
 * Aquí viven los tokens: esquema claro y oscuro generados desde
 * la semilla de identidad de Entrevelo (violeta primario, dorado
 * terciario, como el icono velo). El objeto ThemeConfig que
 * reciben todas las pantallas se sustituye por estos roles, así
 * principal, revelación, resultados, ajustes, presets, logros,
 * manual y Centinela heredan M3 sin duplicar pantallas.
 */

export interface MaterialTokens {
    primary: string;
    onPrimary: string;
    primaryContainer: string;
    onPrimaryContainer: string;
    secondary: string;
    onSecondary: string;
    secondaryContainer: string;
    onSecondaryContainer: string;
    tertiary: string;
    onTertiary: string;
    tertiaryContainer: string;
    onTertiaryContainer: string;
    error: string;
    onError: string;
    errorContainer: string;
    onErrorContainer: string;
    surface: string;
    onSurface: string;
    onSurfaceVariant: string;
    surfaceContainerLowest: string;
    surfaceContainerLow: string;
    surfaceContainer: string;
    surfaceContainerHigh: string;
    surfaceContainerHighest: string;
    outline: string;
    outlineVariant: string;
    inverseSurface: string;
    inverseOnSurface: string;
    inversePrimary: string;
    scrim: string;
}

export const MATERIAL_TOKENS: Record<'light' | 'dark', MaterialTokens> = {
    light: {
        primary: '#5B4CAD',
        onPrimary: '#FFFFFF',
        primaryContainer: '#E9DEFF',
        onPrimaryContainer: '#22005D',
        secondary: '#625B71',
        onSecondary: '#FFFFFF',
        secondaryContainer: '#E8DEF8',
        onSecondaryContainer: '#1D192B',
        tertiary: '#7D5700',
        onTertiary: '#FFFFFF',
        tertiaryContainer: '#FFDEA8',
        onTertiaryContainer: '#271900',
        error: '#BA1A1A',
        onError: '#FFFFFF',
        errorContainer: '#FFDAD6',
        onErrorContainer: '#410002',
        surface: '#FEF7FF',
        onSurface: '#1D1B20',
        onSurfaceVariant: '#49454F',
        surfaceContainerLowest: '#FFFFFF',
        surfaceContainerLow: '#F7F2FA',
        surfaceContainer: '#F3EDF7',
        surfaceContainerHigh: '#ECE6F0',
        surfaceContainerHighest: '#E6E0E9',
        outline: '#79747E',
        outlineVariant: '#CAC4D0',
        inverseSurface: '#322F35',
        inverseOnSurface: '#F5EFF7',
        inversePrimary: '#CFBCFF',
        scrim: '#000000',
    },
    dark: {
        primary: '#CFBCFF',
        onPrimary: '#381E72',
        primaryContainer: '#4F378B',
        onPrimaryContainer: '#EADDFF',
        secondary: '#CCC2DC',
        onSecondary: '#332D41',
        secondaryContainer: '#4A4458',
        onSecondaryContainer: '#E8DEF8',
        tertiary: '#E7C365',
        onTertiary: '#3E2E00',
        tertiaryContainer: '#594400',
        onTertiaryContainer: '#FFDEA8',
        error: '#FFB4AB',
        onError: '#690005',
        errorContainer: '#93000A',
        onErrorContainer: '#FFDAD6',
        surface: '#141218',
        onSurface: '#E6E0E9',
        onSurfaceVariant: '#CAC4D0',
        surfaceContainerLowest: '#0F0D13',
        surfaceContainerLow: '#1D1B20',
        surfaceContainer: '#211F26',
        surfaceContainerHigh: '#2B2930',
        surfaceContainerHighest: '#36343B',
        outline: '#938F99',
        outlineVariant: '#49454F',
        inverseSurface: '#E6E0E9',
        inverseOnSurface: '#322F35',
        inversePrimary: '#5B4CAD',
        scrim: '#000000',
    },
};

export const sanitizeMaterialScheme = (raw: unknown): MaterialScheme =>
    raw === 'light' || raw === 'dark' || raw === 'auto' ? raw : 'auto';

/** Luminancia relativa de un hex #RRGGBB (0..1), -1 si no parsea. */
const luminance = (hex: string): number => {
    const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return -1;
    const n = parseInt(m[1], 16);
    const chan = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * chan((n >> 16) & 255) + 0.7152 * chan((n >> 8) & 255) + 0.0722 * chan(n & 255);
};

/**
 * Esquema efectivo: el elegido, o en automático el que pega con
 * el tema visual guardado (su primera parada de fondo manda),
 * para que activar Material no dé un fogonazo claro/oscuro.
 */
export const resolveMaterialScheme = (
    scheme: MaterialScheme,
    baseTheme: ThemeConfig,
): 'light' | 'dark' => {
    if (scheme === 'light' || scheme === 'dark') return scheme;
    const firstStop = baseTheme.bg.match(/#[0-9a-f]{6}/i)?.[0] ?? '';
    const lum = luminance(firstStop);
    return lum >= 0 && lum > 0.35 ? 'light' : 'dark';
};

/**
 * ThemeConfig M3 que sustituye al tema visual mientras el modo
 * está activo. La fuente general elegida sigue mandando (M3 no
 * impone la suya: Jose ya eligió Sora de fábrica y puede
 * cambiarla); la escala tipográfica M3 la aplica material.css.
 * Sin partículas: el fondo M3 es surface plana, sin aura.
 */
export const materialTheme = (
    scheme: 'light' | 'dark',
    uiFont: UiFontId,
): ThemeConfig => {
    const t = MATERIAL_TOKENS[scheme];
    return {
        name: scheme === 'light' ? 'Material Design · Claro' : 'Material Design · Oscuro',
        bg: t.surface,
        cardBg: t.surfaceContainerLow,
        accent: t.primary,
        text: t.onSurface,
        sub: t.onSurfaceVariant,
        // Radio extra-large M3 para la carta de revelación; las
        // tarjetas de interfaz usan 12px vía material.css.
        radius: '28px',
        font: uiFontStack(uiFont),
        border: t.outlineVariant,
        particleType: 'none',
        shadow: '0 1px 2px rgba(0,0,0,0.18), 0 1px 3px 1px rgba(0,0,0,0.12)',
    };
};

/** Aplica/retira el atributo raíz que enciende la capa M3. */
export const applyMaterialMode = (
    enabled: boolean,
    scheme: 'light' | 'dark',
): void => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (enabled) {
        root.setAttribute('data-material', 'on');
        root.setAttribute('data-material-scheme', scheme);
    } else {
        root.removeAttribute('data-material');
        root.removeAttribute('data-material-scheme');
    }
};
