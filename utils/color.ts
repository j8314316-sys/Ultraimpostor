/**
 * Utilidades de color para temas.
 *
 * Los temas definen cardBg/border como rgba() y bg a veces como
 * degradado, así que el viejo truco de pegar un sufijo hex
 * (withAlpha(theme.cardBg, 'F5')) producía colores inválidos que el navegador
 * descartaba en silencio: paneles sin fondo y bordes invisibles.
 * withAlpha sustituye el alfa de forma válida para hex y rgb/rgba;
 * ante un degradado u otro valor no parseable devuelve el valor tal
 * cual (mejor el fondo del tema que un color roto).
 */

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Parsea #rgb, #rrggbb, #rrggbbaa, rgb() y rgba(). Null si no puede. */
export const parseColor = (color: string): { r: number; g: number; b: number; a: number } | null => {
    const value = color.trim();
    const hex = value.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
    if (hex) {
        const h = hex[1];
        if (h.length === 3) {
            return {
                r: parseInt(h[0] + h[0], 16),
                g: parseInt(h[1] + h[1], 16),
                b: parseInt(h[2] + h[2], 16),
                a: 1,
            };
        }
        return {
            r: parseInt(h.slice(0, 2), 16),
            g: parseInt(h.slice(2, 4), 16),
            b: parseInt(h.slice(4, 6), 16),
            a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
        };
    }
    const rgb = value.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([\d.]+))?\s*\)$/);
    if (rgb) {
        return {
            r: Number(rgb[1]),
            g: Number(rgb[2]),
            b: Number(rgb[3]),
            a: rgb[4] === undefined ? 1 : clamp01(Number(rgb[4])),
        };
    }
    return null;
};

/**
 * Devuelve el color con el alfa indicado (0-1 o sufijo hex de dos
 * dígitos tipo 'F5', como se escribía antes). Sustituye el alfa
 * existente: `${cardBg}F5` quería decir «panel casi opaco».
 */
export const withAlpha = (color: string, alpha: number | string): string => {
    const parsed = parseColor(color);
    if (!parsed) return color;
    const a = typeof alpha === 'string'
        ? clamp01(parseInt(alpha, 16) / 255)
        : clamp01(alpha);
    return `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${Number(a.toFixed(3))})`;
};

const luminance = (r: number, g: number, b: number): number => {
    const channel = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};

/** Ratio de contraste WCAG entre dos colores parseables (1 si no). */
export const contrastRatio = (fg: string, bg: string): number => {
    const a = parseColor(fg);
    const b = parseColor(bg);
    if (!a || !b) return 1;
    const [hi, lo] = [luminance(a.r, a.g, a.b), luminance(b.r, b.g, b.b)]
        .sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
};

/**
 * Texto legible sobre un fondo dado: negro o blanco, el que más
 * contraste dé. Sobre cualquier color sólido, el mejor de los dos
 * supera siempre 4,5:1, así que sirve para acentos y colores de
 * jugador sin depender del tema.
 */
export const readableOn = (background: string): '#000000' | '#ffffff' =>
    contrastRatio('#000000', background) >= contrastRatio('#ffffff', background)
        ? '#000000'
        : '#ffffff';
