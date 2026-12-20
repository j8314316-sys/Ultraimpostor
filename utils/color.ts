/**
 * Utilidades de color para temas.
 *
 * Los temas definen cardBg/border como rgba() y bg a veces como
 * degradado, así que el viejo truco de pegar un sufijo hex
 * (`${cardBg}F5`) producía colores inválidos que el navegador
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

/**
 * Superficie de tarjeta OPACA (o con el alfa pedido) que conserva el
 * aspecto del cristal: compone cardBg sobre la primera parada del
 * fondo en vez de subir el alfa del tinte. Subirlo era el defecto de
 * Aura/Deep Space: su cardBg es blanco al 3–5 % (cristal sobre negro)
 * y withAlpha(cardBg, 'F5') lo convertía en blanco sólido con la
 * tinta blanca del tema encima (blanco sobre blanco en principal y
 * ajustes, auditoría en vivo 2026-12-15). La composición es el color
 * efectivo que test-contrast ya valida (text/sub ≥4,5:1 sobre cada
 * parada), así que cualquier parada sirve; la primera es la de la
 * zona superior, donde viven cabeceras y pastillas.
 */
export const cardSurface = (
    theme: { cardBg: string; bg: string },
    alpha: number | string = 1
): string => {
    const card = parseColor(theme.cardBg);
    const stopHex = (theme.bg.match(/#[0-9a-fA-F]{6}/g) || [])[0];
    const stop = stopHex ? parseColor(stopHex) : null;
    if (!card || !stop) return withAlpha(theme.cardBg, alpha);
    const mix = (fg: number, bg: number) => Math.round(fg * card.a + bg * (1 - card.a));
    const a = typeof alpha === 'string'
        ? clamp01(parseInt(alpha, 16) / 255)
        : clamp01(alpha);
    return `rgba(${mix(card.r, stop.r)}, ${mix(card.g, stop.g)}, ${mix(card.b, stop.b)}, ${Number(a.toFixed(3))})`;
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

/**
 * Tinta legible directamente sobre el FONDO del tema (cabecera de la
 * principal: título, lema), no sobre tarjeta. text/sub cumplen AA
 * sobre la tarjeta, pero Jardín de Cristal tiene tinta oscura sobre
 * tarjetas claras y un fondo que arranca en verde oscuro: el lema
 * caía a 1,05:1. Se ajusta el color hacia blanco o negro (según la
 * primera parada del fondo, la zona de la cabecera) hasta el ratio
 * pedido; si ya lo cumple, se devuelve intacto.
 */
export const inkOnBackground = (
    theme: { bg: string },
    color: string,
    minRatio = 4.5,
    stopAt: 'first' | 'last' = 'first'
): string => {
    const ink = parseColor(color);
    const stops = theme.bg.match(/#[0-9a-fA-F]{6}/g) || [];
    const stopHex = stopAt === 'last' ? stops[stops.length - 1] : stops[0];
    const stop = stopHex ? parseColor(stopHex) : null;
    if (!ink || !stop) return color;
    const ratioVsStop = (c: { r: number; g: number; b: number }) => {
        const [hi, lo] = [luminance(c.r, c.g, c.b), luminance(stop.r, stop.g, stop.b)]
            .sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
    };
    if (ratioVsStop(ink) >= minRatio) return color;
    const target = luminance(stop.r, stop.g, stop.b) < 0.18 ? 255 : 0;
    let { r, g, b } = ink;
    for (let i = 0; i < 40; i++) {
        r += (target - r) * 0.14;
        g += (target - g) * 0.14;
        b += (target - b) * 0.14;
        if (ratioVsStop({ r, g, b }) >= minRatio) break;
    }
    return `#${[r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
};

/**
 * Texto de aviso (error/ámbar/éxito/Fiesta) legible en cualquier
 * tema. Los colores pastel fijos (red-300, amber-200…) solo se leen
 * sobre fondo oscuro; en los temas claros caían a ~2:1. Se elige el
 * tono según la luminancia del texto del tema: texto oscuro ⇒ fondo
 * claro ⇒ tono oscuro, y viceversa. Como theme.text cumple AA sobre
 * la tarjeta, el tono de su mismo lado también queda legible.
 */
export type AlertKind = 'error' | 'warning' | 'success' | 'party';

const ALERT_COLORS: Record<AlertKind, { onLight: string; onDark: string }> = {
    error: { onLight: '#b91c1c', onDark: '#fca5a5' },
    warning: { onLight: '#92400e', onDark: '#fcd34d' },
    success: { onLight: '#047857', onDark: '#6ee7b7' },
    party: { onLight: '#be185d', onDark: '#f9a8d4' },
};

export const alertTextColor = (themeText: string, kind: AlertKind): string => {
    const parsed = parseColor(themeText);
    const isDarkText = parsed
        ? luminance(parsed.r, parsed.g, parsed.b) < 0.18
        : false;
    return isDarkText ? ALERT_COLORS[kind].onLight : ALERT_COLORS[kind].onDark;
};

/**
 * Aclara un color hasta que se lee (≥4,5:1) sobre fondo casi negro.
 * Para superficies fijas oscuras (perfil de agente, desbloqueo)
 * donde el acento de un tema claro o un color de rango oscuro se
 * usaría como texto y caería a ~3:1. Mezcla hacia blanco en pasos;
 * si el color no parsea, devuelve blanco.
 */
/**
 * Acento como TEXTO pequeño legible (≥4,5:1) sobre la tarjeta del
 * tema. El acento a secas solo garantiza ≥3:1 (gráficos/etiquetas
 * grandes) y en 9 de los 28 temas cae a 3,2–4,3:1: como texto de
 * 9–11px no llega a AA. Si ya pasa, se devuelve tal cual (identidad
 * intacta); si no, se mezcla hacia el color de texto del tema
 * hasta pasar contra la peor parada efectiva de la tarjeta
 * (cardBg translúcida sobre cada parada del fondo), igual que
 * calcula test-contrast. Para fondos/bordes/iconos grandes sigue
 * valiendo theme.accent sin tocar.
 */
export const readableAccent = (theme: {
    accent: string;
    text: string;
    cardBg: string;
    bg: string;
}): string => readableInkOnCard(theme, theme.accent);

/**
 * Acento como texto sobre su propio tinte (opción activa del
 * segmentado, accent al 25 % sobre la tarjeta): readableAccent
 * solo garantiza AA sobre la tarjeta desnuda y sobre el tinte
 * caía a 3,8-4,4:1 en muchos temas. Mismo algoritmo mezclando
 * hacia theme.text, pero contra la superficie ya teñida.
 */
export const readableAccentOnTint = (theme: {
    accent: string;
    text: string;
    cardBg: string;
    bg: string;
}, tintAlpha = 0x25 / 255): string => {
    const accent = parseColor(theme.accent);
    const text = parseColor(theme.text);
    if (!accent || !text) return theme.accent;
    const stops = (theme.bg.match(/#[0-9a-fA-F]{6}/g) || [])
        .map(hex => parseColor(hex))
        .filter((c): c is NonNullable<typeof c> => c !== null);
    const card = parseColor(theme.cardBg);
    const effective = (stops.length > 0 ? stops : [{ r: 0, g: 0, b: 0, a: 1 }]).map(stop => {
        const base = card
            ? {
                  r: card.r * card.a + stop.r * (1 - card.a),
                  g: card.g * card.a + stop.g * (1 - card.a),
                  b: card.b * card.a + stop.b * (1 - card.a),
              }
            : stop;
        return {
            r: accent.r * tintAlpha + base.r * (1 - tintAlpha),
            g: accent.g * tintAlpha + base.g * (1 - tintAlpha),
            b: accent.b * tintAlpha + base.b * (1 - tintAlpha),
        };
    });
    const worstRatio = (c: { r: number; g: number; b: number }) =>
        Math.min(...effective.map(bg => {
            const [hi, lo] = [luminance(c.r, c.g, c.b), luminance(bg.r, bg.g, bg.b)]
                .sort((x, y) => y - x);
            return (hi + 0.05) / (lo + 0.05);
        }));
    let { r, g, b } = accent;
    for (let i = 0; i < 32; i++) {
        if (worstRatio({ r, g, b }) >= 4.65) {
            return `#${[r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
        }
        r += (text.r - r) * 0.12;
        g += (text.g - g) * 0.12;
        b += (text.b - b) * 0.12;
    }
    return theme.text;
};

/**
 * Igual que readableAccent pero para cualquier color usado como
 * texto sobre la tarjeta del tema (p. ej. la inicial del jugador
 * en la carta swipe: con el tinte pastel caía a ~1,1:1 en temas
 * claros). Mezcla hacia theme.text hasta AA contra la peor parada.
 */
export const readableInkOnCard = (theme: {
    text: string;
    cardBg: string;
    bg: string;
}, color: string): string => {
    const accent = parseColor(color);
    const text = parseColor(theme.text);
    if (!accent || !text) return color;
    const stops = (theme.bg.match(/#[0-9a-fA-F]{6}/g) || [])
        .map(hex => parseColor(hex))
        .filter((c): c is NonNullable<typeof c> => c !== null);
    const card = parseColor(theme.cardBg);
    const effective = (stops.length > 0 ? stops : [{ r: 0, g: 0, b: 0, a: 1 }]).map(stop =>
        card
            ? {
                  r: card.r * card.a + stop.r * (1 - card.a),
                  g: card.g * card.a + stop.g * (1 - card.a),
                  b: card.b * card.a + stop.b * (1 - card.a),
              }
            : stop
    );
    const worstRatio = (c: { r: number; g: number; b: number }) =>
        Math.min(
            ...effective.map(bg => {
                const [hi, lo] = [luminance(c.r, c.g, c.b), luminance(bg.r, bg.g, bg.b)]
                    .sort((x, y) => y - x);
                return (hi + 0.05) / (lo + 0.05);
            })
        );
    let { r, g, b } = accent;
    for (let i = 0; i < 24; i++) {
        if (worstRatio({ r, g, b }) >= 4.65) { // margen: a veces va sobre tinte del acento
            return `#${[r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
        }
        r += (text.r - r) * 0.12;
        g += (text.g - g) * 0.12;
        b += (text.b - b) * 0.12;
    }
    return theme.text;
};

/**
 * Color de jugador teñido según el tema (decisión de Jose
 * 2026-12-15). Antes las tarjetas iban con el color saturado fijo
 * en los 28 temas: chocaban con los pasteles (Alma de Seda,
 * Nebulosa, Neumorphic) y el rojo se fundía en 007/Crimson.
 *
 * La identidad manda: el tono (hue) no se toca —azul sigue azul,
 * rojo sigue rojo—; lo que se armoniza es saturación y luminosidad
 * contra la paleta del tema:
 * - Polaridad por la luminancia de theme.text (texto oscuro ⇒
 *   superficies claras): en temas claros la tarjeta sube a
 *   luminosidad pastel (0,67) y en oscuros se queda en 0,55.
 * - Saturación objetivo según la del acento del tema (pastel en
 *   temas apagados, neón contenido en terminales), modulada por la
 *   saturación propia de cada color para no aplanarlos.
 * - La luminosidad propia de cada color se conserva atenuada y se
 *   suma un escalón determinista por índice: los pares de tono
 *   cercano (violeta/índigo, esmeralda/teal, ámbar/naranja) quedan
 *   separados también por luminosidad en cualquier tema.
 * - Si el tono cae sobre el acento del tema (rojo en 007/Crimson,
 *   verde en Turing/Terminal, fucsia en Nightclub), la luminosidad
 *   se aleja en proporción a la cercanía para no fundirse con los
 *   elementos de acento.
 * - Al final se empuja la luminancia fuera de la zona muerta de
 *   readableOn hasta que el nombre supera 4,85:1 (margen sobre el
 *   AA de 4,5 para el velo blanco decorativo de la tarjeta).
 *
 * Verificado por aritmética en test-contrast: en los 28 temas,
 * nombre ≥4,85:1, distancia CIELAB mínima entre jugadores ≥12 y
 * contra cualquier parada del fondo ≥18.
 */
const rgbToHsl = (r: number, g: number, b: number): { h: number; s: number; l: number } => {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l };
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h: number;
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
    return { h, s, l };
};

const hslToHex = (h: number, s: number, l: number): string => {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    const [rn, gn, bn] =
        h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
        : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return `#${[rn, gn, bn]
        .map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0'))
        .join('')}`;
};

export const tintedPlayerColor = (
    theme: { accent: string; text: string },
    baseColor: string,
    index: number
): { bg: string; text: '#000000' | '#ffffff' } => {
    const base = parseColor(baseColor);
    const accent = parseColor(theme.accent);
    const themeText = parseColor(theme.text);
    if (!base || !accent || !themeText) {
        return { bg: baseColor, text: readableOn(baseColor) };
    }
    const light = luminance(themeText.r, themeText.g, themeText.b) < 0.18;
    const accentHsl = rgbToHsl(accent.r, accent.g, accent.b);
    const baseHsl = rgbToHsl(base.r, base.g, base.b);

    let s = light
        ? Math.min(0.68, Math.max(0.55, 0.50 + 0.30 * accentHsl.s))
        : Math.min(0.82, Math.max(0.56, 0.52 + 0.28 * accentHsl.s));
    s *= 0.88 + 0.18 * baseHsl.s;

    const slot = ((index % 12) + 12) % 12;
    let l = (light ? 0.67 : 0.55)
        + (baseHsl.l - 0.55) * 0.55
        + (((slot * 6) % 9) - 4) * 0.022;

    const hueGap = Math.min(
        Math.abs(baseHsl.h - accentHsl.h),
        360 - Math.abs(baseHsl.h - accentHsl.h)
    );
    if (accentHsl.s > 0.4 && hueGap < 22) {
        l += (1 - hueGap / 22) * (light ? -0.09 : 0.08);
    }

    l = Math.min(0.84, Math.max(0.34, l));
    s = Math.min(0.95, Math.max(0.3, s));

    let bg = hslToHex(baseHsl.h, s, l);
    for (let i = 0; i < 5; i++) {
        if (Math.max(contrastRatio('#000000', bg), contrastRatio('#ffffff', bg)) >= 4.85) break;
        const parsed = parseColor(bg);
        l += parsed && luminance(parsed.r, parsed.g, parsed.b) > 0.183 ? 0.02 : -0.02;
        bg = hslToHex(baseHsl.h, s, Math.min(0.86, Math.max(0.32, l)));
    }
    return { bg, text: readableOn(bg) };
};

export const readableOnDark = (color: string): string => {
    const parsed = parseColor(color);
    if (!parsed) return '#ffffff';
    let { r, g, b } = parsed;
    for (let i = 0; i < 20; i++) {
        const hex = `#${[r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
        if (contrastRatio(hex, '#0a0a0a') >= 4.5) return hex;
        r += (255 - r) * 0.18;
        g += (255 - g) * 0.18;
        b += (255 - b) * 0.18;
    }
    return '#ffffff';
};
