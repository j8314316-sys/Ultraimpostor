

import { ThemeConfig, ThemeName, CuratedCollection } from './types';
import { slugifyCategory } from './utils/categoryId';
import { tintedPlayerColor } from './utils/color';

export const GAME_LIMITS = {
    MIN_PLAYERS: 3,
    MAX_PLAYERS: 20,
    RECOMMENDED_MIN: 4,
    RECOMMENDED_MAX: 10,
    MIN_IMPOSTORS: 1,
    MAX_IMPOSTORS: 5
} as const;

// Fase 2: los grupos y colecciones se escriben con nombres visibles por
// legibilidad, pero se exportan con IDs canónicos (slug), que es lo que
// guarda el estado. Así «Comidas y bebidas» resuelve a la categoría
// fusionada «comidas-y-bebidas» aunque el nombre visible difiera en
// capitalización.
const CATEGORY_AFFINITY_GROUPS_BY_NAME: Record<string, string[]> = {
    'entertainment': [
        "Películas y series", "Series de Éxito", "Dibujos Animados Retro", "Iconos del Pop",
        "Cine de Terror", "Mundo Gamer", "Universo Marvel/DC", "Videojuegos", "Música y bandas",
        "Cultura de internet"
    ],
    'food': [
        "Comidas y bebidas", "Cocina y gastronomía", "Gastronomía Regional", "Supermercados Locales"
    ],
    'geography': [
        "Países y ciudades", "Islas del Archipiélago", "Monumentos Nacionales", "Transporte",
        "Transporte de Lujo", "Clima y naturaleza", "Clima Extremo"
    ],
    'knowledge': [
        "Personas famosas", "Profesiones", "Escuela y educación", "Filosofía", "Zodiaco",
        "Mitología Griega", "Ciencia y tecnología", "Tecnología del Mañana", "Elementos Químicos", "Personas famosas y marcas",
        "Astronomía", "Cuerpo Humano (Órganos)", "Oficios en Extinción"
    ],
    'lifestyle': [
        "Objetos cotidianos", "Marcas y logotipos", "Moda (Inditex)", "Vida Nocturna",
        "Aficiones y actividades", "Juegos de Mesa Clásicos", "Papelería y Oficina",
        "Colores y formas", "Emociones y sentimientos", "Emociones Complejas",
        "Herramientas de Bricolaje", "Instrumentos de Cuerda", "Electrodomésticos Pequeños", "Fiestas Populares",
        "Navidad en la mesa"
    ],
    'sports': [
        "Deportes", "Deportes de Raqueta", "Superhéroes"
    ],
    'nature': [
        "Animales"
    ]
};

export const CATEGORY_AFFINITY_GROUPS: Record<string, string[]> = Object.fromEntries(
    Object.entries(CATEGORY_AFFINITY_GROUPS_BY_NAME).map(([group, names]) => [
        group,
        names.map(slugifyCategory),
    ])
);

// Contraste (tercera oleada): text/sub cumplen AA (≥4,5:1) y accent
// ≥3:1 sobre la tarjeta efectiva (cardBg sobre el fondo, peor parada
// del degradado) en los 29 temas. Si tocas un color, recalcula el
// ratio antes de darlo por bueno: los sub pastel sobre negro y los
// degradados claros al final eran los fallos históricos.
export const THEMES: Record<ThemeName, ThemeConfig> = {
    aura: {
        name: "Aura Premium",
        bg: "#020202", // OLED Pure Black
        cardBg: "rgba(255, 255, 255, 0.03)", // Ultra subtle glass
        accent: "#00D1FF", // Azul Eléctrico (Primary Aura)
        text: "#FFFFFF",
        sub: "#9CA3AF", // Cool Gray
        radius: "1.5rem",
        font: "'Inter', sans-serif", // Tech Sans-Serif
        border: "rgba(255, 255, 255, 0.15)", // Base border
        particleType: 'aura'
    },
    luminous: {
        name: "Luminous Premium",
        bg: "#F8FAFC", // Slate 50 (Pure White feel)
        cardBg: "rgba(255, 255, 255, 0.6)", // High opacity frosted glass
        accent: "#B45309", // Golden Amber
        text: "#1E293B", // Slate 800
        sub: "#64748B", // Slate 500
        radius: "1.5rem",
        font: "'Inter', sans-serif",
        border: "rgba(0, 0, 0, 0.05)",
        particleType: 'aura'
    },
    silk_soul: {
        name: "Alma de Seda",
        bg: "linear-gradient(135deg, #FAFAFA 0%, #F5F3F0 25%, #EEEBE7 50%, #F8F6F3 75%, #FFFFFF 100%)",
        cardBg: "rgba(255, 255, 255, 0.65)",
        accent: "#8A7A6B",
        text: "#2C2C2C",
        sub: "#6B6B6B",
        radius: "36px",
        font: "'Cormorant Garamond', serif",
        border: "rgba(212, 197, 185, 0.3)",
        blur: "28px",
        shadow: "0 20px 60px rgba(44, 44, 44, 0.08), 0 8px 24px rgba(212, 197, 185, 0.12)",
        particleType: 'silk',
        particleColor: "rgba(212, 197, 185, 0.15)",
        particleCount: 35,
        particleSpeed: 0.3
    },
    nebula_dream: {
        name: "Nebulosa de Ensueño",
        bg: "radial-gradient(ellipse at top left, #E8D5F2 0%, #F5E6FF 20%, #FFE5EC 40%, #FFF0E5 60%, #E5F5FF 80%, #F0E5FF 100%)",
        cardBg: "rgba(245, 230, 255, 0.55)",
        accent: "#8B6FA8",
        text: "#5A4A6B",
        sub: "#6C6178",
        radius: "40px",
        font: "'Outfit', sans-serif",
        border: "rgba(201, 160, 220, 0.35)",
        blur: "32px",
        shadow: "0 24px 72px rgba(201, 160, 220, 0.25), 0 0 40px rgba(255, 229, 236, 0.3)",
        particleType: 'stardust',
        particleColor: ["rgba(201, 160, 220, 0.4)", "rgba(255, 192, 203, 0.3)", "rgba(173, 216, 230, 0.35)"],
        particleCount: 60,
        particleSpeed: 0.5
    },
    crystal_garden: {
        name: "Jardín de Cristal",
        bg: "linear-gradient(160deg, #0A3D2E 0%, #1A5D4A 25%, #2A7D6A 50%, #3A9D8A 75%, #E8F5F1 100%)",
        cardBg: "rgba(232, 245, 241, 0.85)",
        accent: "#047857",
        text: "#054131",
        sub: "#02412F",
        radius: "34px",
        font: "'DM Serif Display', serif",
        border: "rgba(167, 243, 208, 0.4)",
        blur: "30px",
        shadow: "0 18px 56px rgba(10, 61, 46, 0.3), inset 0 1px 2px rgba(167, 243, 208, 0.2)",
        particleType: 'foliage',
        particleColor: "rgba(167, 243, 208, 0.25)",
        particleCount: 45,
        particleSpeed: 0.4
    },
    aurora_borealis: {
        name: "Aurora Boreal",
        bg: "linear-gradient(180deg, #0B1A2E 0%, #1A2F4E 20%, #2A4A7E 40%, #3A6AAE 60%, #3D639C 80%, #4E7CB8 100%)",
        cardBg: "rgba(23, 43, 77, 0.80)",
        accent: "#B79CFC",
        text: "#E0F2FE",
        sub: "#BAE6FD",
        radius: "38px",
        font: "'Space Grotesk', sans-serif",
        border: "rgba(139, 92, 246, 0.5)",
        blur: "34px",
        shadow: "0 0 60px rgba(139, 92, 246, 0.4), 0 20px 40px rgba(11, 26, 46, 0.6)",
        particleType: 'aurora',
        particleColor: ["rgba(139, 92, 246, 0.6)", "rgba(96, 165, 250, 0.5)", "rgba(34, 211, 238, 0.45)"],
        particleCount: 25,
        particleSpeed: 0.7,
        pulseInterval: 3000
    },
    liquid_gold: {
        name: "Oro Líquido",
        bg: "radial-gradient(circle at center, #1A1A1A 0%, #0F0F0F 50%, #000000 100%)",
        cardBg: "rgba(26, 26, 26, 0.75)",
        accent: "#D4AF37",
        text: "#F5E6D3",
        sub: "#C9A87C",
        radius: "32px",
        font: "'Playfair Display', serif",
        border: "rgba(212, 175, 55, 0.5)",
        blur: "24px",
        shadow: "0 28px 80px rgba(212, 175, 55, 0.3), 0 12px 32px rgba(0, 0, 0, 0.8), inset 0 1px 1px rgba(212, 175, 55, 0.15)",
        particleType: 'goldleaf',
        particleColor: "rgba(212, 175, 55, 0.5)",
        particleCount: 30,
        particleSpeed: 0.6
    },
    luminescent_ocean: {
        name: "Océano Luminiscente",
        bg: "linear-gradient(165deg, #001B3D 0%, #003666 30%, #005B99 60%, #0077A8 90%, #0090C4 100%)",
        cardBg: "rgba(0, 51, 92, 0.80)",
        accent: "#66FFFF",
        text: "#E0F7FF",
        sub: "#7DD3FC",
        radius: "36px",
        font: "'Inter', sans-serif",
        border: "rgba(0, 255, 255, 0.4)",
        blur: "36px",
        shadow: "0 0 50px rgba(0, 255, 255, 0.4), 0 22px 64px rgba(0, 27, 61, 0.7)",
        particleType: 'plankton',
        particleColor: "rgba(0, 255, 255, 0.5)",
        particleCount: 50,
        particleSpeed: 0.5
    },
    zen_sunset: {
        name: "Atardecer Zen",
        bg: "linear-gradient(180deg, #2D1B3D 0%, #5A3A5E 20%, #8A5A7E 40%, #BA7A9E 60%, #A8547F 80%, #BC6E97 100%)",
        cardBg: "rgba(74, 44, 82, 0.82)",
        accent: "#FFB3CC",
        text: "#FFF5F7",
        sub: "#FFD4E5",
        radius: "40px",
        font: "'Lora', serif",
        border: "rgba(255, 107, 157, 0.45)",
        blur: "28px",
        shadow: "0 20px 60px rgba(255, 107, 157, 0.35), 0 8px 24px rgba(45, 27, 61, 0.5)",
        particleType: 'ember',
        particleColor: ["rgba(255, 107, 157, 0.4)", "rgba(234, 154, 190, 0.35)", "rgba(255, 186, 221, 0.3)"],
        particleCount: 40,
        particleSpeed: 0.35
    },
    midnight: { 
        name: "Midnight", 
        bg: "#050508", 
        cardBg: "rgba(18, 18, 26, 0.7)", 
        accent: "#6366f1", 
        text: "#ffffff", 
        sub: "#94a3b8", 
        radius: "0rem", 
        font: "'Inter', sans-serif", 
        border: "rgba(255,255,255,0.1)",
        particleType: 'circle'
    },
    bond: { 
        name: "007 Protocol", 
        bg: "#0a0a0a", 
        cardBg: "rgba(20, 20, 20, 0.8)", 
        accent: "#dc2626", 
        text: "#e5e5e5", 
        sub: "#8A8A8A", 
        radius: "0rem", 
        font: "'Playfair Display', serif", 
        border: "rgba(220,38,38,0.3)",
        particleType: 'circle'
    },
    turing: { 
        name: "Turing", 
        bg: "#050505", 
        cardBg: "rgba(15, 15, 15, 0.9)", 
        accent: "#22c55e", 
        text: "#22c55e", 
        sub: "#5FA37C", 
        radius: "0rem", 
        font: "'JetBrains Mono', monospace", 
        border: "rgba(34,197,94,0.4)",
        particleType: 'binary'
    },
    solar: { 
        name: "Solar", 
        bg: "#fffdf0", 
        cardBg: "rgba(255, 255, 255, 0.6)", 
        accent: "#d97706", 
        text: "#451a03", 
        sub: "#92400e", 
        radius: "3rem", 
        font: "'Inter', sans-serif", 
        border: "rgba(217,119,6,0.15)",
        particleType: 'circle'
    },
    illojuan: { 
        name: "Andaluz", 
        bg: "#f0fdf4", 
        cardBg: "rgba(255, 255, 255, 0.7)", 
        accent: "#16a34a", 
        text: "#14532d", 
        sub: "#166534", 
        radius: "2rem", 
        font: "'Inter', sans-serif", 
        border: "rgba(22,163,74,0.2)",
        particleType: 'circle'
    },
    obsidian: { 
        name: "Obsidian", 
        bg: "#080706", 
        cardBg: "rgba(18, 17, 15, 0.8)", 
        accent: "#f59e0b", 
        text: "#ffffff", 
        sub: "#a8a29e", 
        radius: "1.5rem", 
        font: "'Inter', sans-serif", 
        border: "rgba(245,158,11,0.2)",
        particleType: 'circle'
    },
    cyber: { 
        name: "Night City", 
        bg: "#020205", 
        cardBg: "rgba(10, 10, 25, 0.7)", 
        accent: "#00ff9f", // Verde Neón
        text: "#fcee0a", // Amarillo Cyber
        sub: "#ff003c", // Rojo Magenta
        radius: "1rem", 
        font: "'JetBrains Mono', monospace", 
        border: "rgba(0, 255, 159, 0.4)",
        particleType: 'rain'
    },
    material: { 
        name: "Material You", 
        bg: "#f7f2fa", 
        cardBg: "rgba(234, 221, 255, 0.5)", 
        accent: "#6750a4", 
        text: "#1d1b20", 
        sub: "#49454f", 
        radius: "2.5rem", 
        font: "'Inter', sans-serif", 
        border: "rgba(103, 80, 164, 0.15)",
        particleType: 'circle'
    },
    zenith: { 
        name: "Zenith Glass", 
        bg: "#020617", 
        cardBg: "rgba(30, 41, 59, 0.5)", 
        accent: "#38bdf8", 
        text: "#f8fafc", 
        sub: "#94a3b8", 
        radius: "2.5rem", 
        font: "'Inter', sans-serif", 
        border: "rgba(56, 189, 248, 0.2)",
        particleType: 'circle'
    },
    protocol: { 
        name: "Crimson Protocol", 
        bg: "#0a0000", 
        cardBg: "rgba(20, 0, 0, 0.8)", 
        accent: "#ff0000", 
        text: "#ffcccc", 
        sub: "#C46A6A", 
        radius: "0rem", 
        font: "'JetBrains Mono', monospace", 
        border: "rgba(255, 0, 0, 0.4)",
        particleType: 'rain'
    },
    ethereal: { 
        name: "Ethereal Gold", 
        bg: "#0f1115", 
        cardBg: "rgba(28, 30, 35, 0.6)", 
        accent: "#fbbf24", 
        text: "#ffffff", 
        sub: "#8B8B94", 
        radius: "1rem", 
        font: "'Playfair Display', serif", 
        border: "rgba(251, 191, 36, 0.15)",
        particleType: 'circle'
    },
    terminal84: { 
        name: "Terminal 1984", 
        bg: "#0d0d0d", 
        cardBg: "rgba(0, 20, 0, 0.9)", 
        accent: "#00ff41", 
        text: "#00ff41", 
        sub: "#5FA35F", 
        radius: "0rem", 
        font: "'JetBrains Mono', monospace", 
        border: "rgba(0, 255, 65, 0.5)",
        particleType: 'binary'
    },
    soft: { 
        name: "Neumorphic Soft", 
        bg: "#e0e5ec", 
        cardBg: "rgba(224, 229, 236, 0.6)", 
        accent: "#6B7A90", 
        text: "#44475a", 
        sub: "#5F5F68", 
        radius: "3rem", 
        font: "'Inter', sans-serif", 
        // Borde visible: el blanco al 80 % sobre #e0e5ec fundía las
        // tarjetas con el fondo (auditoría en vivo 2026-12-15).
        border: "rgba(107, 122, 144, 0.4)",
        shadow: "8px 8px 16px rgba(163, 177, 198, 0.45), -8px -8px 16px rgba(255, 255, 255, 0.7)",
        particleType: 'circle'
    },
    noir: { 
        name: "Noir Detective", 
        bg: "#1a1a1a", 
        cardBg: "rgba(35, 35, 35, 0.8)", 
        accent: "#e5e5e5", 
        text: "#ffffff", 
        sub: "#909090", 
        radius: "0.25rem", 
        font: "'Playfair Display', serif", 
        border: "rgba(255, 255, 255, 0.1)",
        particleType: 'circle'
    },
    paper: { 
        name: "Expediente 1950", 
        bg: "#f2e8cf", // Color hueso/papel antiguo
        cardBg: "rgba(255, 255, 255, 0.4)", 
        accent: "#386641", // Verde militar oscuro
        text: "#1a1a1a", 
        sub: "#6a6a6a", 
        radius: "0.25rem", 
        font: "'Playfair Display', serif", 
        border: "rgba(0, 0, 0, 0.1)",
        particleType: 'circle'
    },
    space: { 
        name: "Deep Space", 
        bg: "#000000", 
        cardBg: "rgba(255, 255, 255, 0.05)", 
        accent: "#ffffff", 
        text: "#ffffff", 
        sub: "#8A94A3", 
        radius: "3rem", 
        font: "'Inter', sans-serif", 
        border: "rgba(255, 255, 255, 0.2)",
        particleType: 'circle'
    },
    nightclub: {
        name: "Nightclub",
        bg: "#1a0033",
        cardBg: "rgba(26, 0, 51, 0.85)",
        accent: "#ff00ff", // Neon Fuchsia
        text: "#00ffff", // Cyan
        sub: "#d1d5db",
        radius: "1.5rem",
        font: "'Inter', sans-serif",
        border: "rgba(255, 0, 255, 0.5)",
        particleType: 'circle'
    },
    clean_dark: {
        name: "Pizarra Nocturna",
        bg: "#111114",
        cardBg: "rgba(30, 30, 38, 0.85)",
        accent: "#7C8CF8", // Soft Indigo
        text: "#E8E8EC",
        sub: "#8888A0",
        radius: "1.25rem",
        font: "'Inter', sans-serif",
        border: "rgba(124, 140, 248, 0.18)",
        shadow: "0 4px 24px rgba(0, 0, 0, 0.5)",
        particleType: 'none'
    },
    oled: {
        // Negro puro de verdad: píxeles apagados en OLED. Superficies
        // apenas por encima (blanco al 4 % sobre negro) solo para
        // separar capas; dorado del velo sin brillos. Contraste:
        // text 17,7:1, sub 8,4:1 y accent 9,0:1 sobre la tarjeta.
        name: "Negro OLED",
        bg: "#000000",
        cardBg: "rgba(255, 255, 255, 0.04)",
        accent: "#D4A94E", // Dorado del velo
        text: "#F2F2F2",
        sub: "#A8A8B0",
        radius: "1.25rem",
        font: "'Inter', sans-serif",
        border: "rgba(212, 169, 78, 0.22)",
        shadow: "0 4px 24px rgba(0, 0, 0, 0.6)",
        particleType: 'none'
    },
    clean_light: {
        name: "Lienzo Diurno",
        bg: "#F5F5F0",
        cardBg: "rgba(255, 255, 255, 0.82)",
        accent: "#4A6CF7", // Vivid Blue
        text: "#1A1A2E",
        sub: "#6B6B80",
        radius: "1.25rem",
        font: "'Inter', sans-serif",
        border: "rgba(74, 108, 247, 0.15)",
        shadow: "0 4px 24px rgba(0, 0, 0, 0.08)",
        particleType: 'none'
    }
};

export const getTheme = (name: ThemeName): ThemeConfig => {
    // hasOwn: un nombre como «toString» heredaría del prototipo una
    // función truthy sin colores y rompería la interfaz.
    const theme = Object.prototype.hasOwnProperty.call(THEMES, name) ? THEMES[name] : undefined;
    if (!theme || typeof theme !== 'object' || !theme.bg) return THEMES['luminous']; // Fallback
    
    // Ensure critical properties exist with fallbacks
    return {
        ...theme,
        cardBg: theme.cardBg || theme.bg,
        border: theme.border || 'rgba(255,255,255,0.1)',
        shadow: theme.shadow || 'none'
    };
};

export const DEFAULT_PLAYERS = ["Agente 1", "Agente 2", "Agente 3", "Agente 4"];

export const PLAYER_COLORS = [
    "#3b82f6", // Blue
    "#ef4444", // Red
    "#10b981", // Emerald
    "#f59e0b", // Amber
    "#8b5cf6", // Violet
    "#ec4899", // Pink
    "#06b6d4", // Cyan
    "#f97316", // Orange
    "#84cc16", // Lime
    "#6366f1", // Indigo
    "#d946ef", // Fuchsia
    "#14b8a6", // Teal
];

/**
 * Color único de jugador en toda la app (carta, puntos de progreso,
 * resultados): manda el avatar elegido y, si no hay, la posición en
 * el orden de paso. Antes cada pantalla calculaba el suyo y el mismo
 * jugador cambiaba de color entre carta y resultados. Con tema, el
 * color va teñido según su paleta (mismo tinte que las tarjetas de
 * la principal, para que el jugador se reconozca entre pantallas).
 */
export const playerColor = (
    player: { avatarIdx?: number } | null | undefined,
    index: number,
    theme?: { accent: string; text: string }
): string => {
    const raw = player?.avatarIdx ?? index;
    const len = PLAYER_COLORS.length;
    const slot = ((raw % len) + len) % len;
    const base = PLAYER_COLORS[slot];
    return theme ? tintedPlayerColor(theme, base, slot).bg : base;
};

const CURATED_COLLECTIONS_BY_NAME: CuratedCollection[] = [
    {
        id: "impostor_original",
        name: "Impostor Original",
        description: "La experiencia esencial. Todas las categorías clásicas del juego.",
        vibe: "Variado, completo, desafiante.",
        icon: "Book",
        categories: [
            "Objetos cotidianos", "Personas famosas", "Comidas y bebidas", "Animales", 
            "Marcas y logotipos", "Colores y formas", "Países y ciudades", "Emociones y sentimientos", 
            "Aficiones y actividades", "Cultura de internet", "Cocina y gastronomía", 
            "Películas y series", "Música y bandas", "Profesiones", "Escuela y educación", 
            "Ciencia y tecnología", "Deportes", "Superhéroes", "Transporte", 
            "Videojuegos", "Clima y naturaleza"
        ]
    },
    {
        id: "spain",
        name: "Sabor de España",
        description: "Gastronomía y tradiciones locales.",
        vibe: "Cálido, tradicional, ideal para cenas.",
        icon: "Utensils",
        categories: ["Gastronomía Regional", "Cocina y gastronomía", "Comidas y bebidas", "Fiestas Populares", "Navidad en la mesa"]
    },
    {
        id: "digital",
        name: "Invasión Digital",
        description: "Tecnología, internet y el mundo gaming.",
        vibe: "Moderno, frenético, para nativos digitales.",
        icon: "Zap",
        categories: ["Cultura de internet", "Ciencia y tecnología", "Tecnología del Mañana", "Mundo Gamer", "Videojuegos"]
    },
    {
        id: "redcarpet",
        name: "Alfombra Roja",
        description: "Famosos, pop, cine y series.",
        vibe: "Glamuroso, ruidoso, cultura popular.",
        icon: "Clapperboard",
        categories: ["Personas famosas", "Iconos del Pop", "Películas y series", "Series de Éxito", "Cine de Terror"]
    },
    {
        id: "global",
        name: "Aventura Global",
        description: "Viajes, países y monumentos.",
        vibe: "Aventurero, visual, transporta al grupo.",
        icon: "Compass",
        categories: ["Países y ciudades", "Islas del Archipiélago", "Monumentos Nacionales", "Transporte"]
    },
    {
        id: "geek",
        name: "Mundo Geek",
        description: "Fantasía, nostalgia y héroes.",
        vibe: "Épico, nostálgico, referencias clásicas.",
        icon: "Gamepad2",
        categories: ["Superhéroes", "Universo Marvel/DC", "Dibujos Animados Retro", "Mitología Griega"]
    },
    {
        id: "lifestyle",
        name: "Lifestyle Premium",
        description: "Moda, lujo y vida nocturna.",
        vibe: "Elegante, exclusivo, perfecto para fiestas.",
        icon: "Diamond",
        categories: ["Marcas y logotipos", "Moda (Inditex)", "Transporte de Lujo", "Vida Nocturna"]
    },
    {
        id: "academic",
        name: "El Taller del Sabio",
        description: "Academia, ciencia y filosofía.",
        vibe: "Intelectual, analítico, léxico preciso.",
        icon: "Book",
        categories: ["Escuela y educación", "Filosofía", "Elementos Químicos", "Astronomía", "Cuerpo Humano (Órganos)"]
    },
    {
        id: "nature",
        name: "Esencia Natural",
        description: "Vida salvaje y entorno natural.",
        vibe: "Orgánico, salvaje, mundo físico.",
        icon: "Leaf",
        categories: ["Animales", "Clima y naturaleza", "Clima Extremo"]
    },
    {
        id: "mind",
        name: "Mente y Alma",
        description: "Psicología, emociones y zodiaco.",
        vibe: "Introspectivo, abstracto, dificultad alta.",
        icon: "Brain",
        categories: ["Emociones y sentimientos", "Emociones Complejas", "Filosofía", "Zodiaco"]
    },
    {
        id: "sports",
        name: "Arena Deportiva",
        description: "Competición y actividades físicas.",
        vibe: "Energético, dinámico, léxico deportivo.",
        icon: "Trophy",
        categories: ["Deportes", "Deportes de Raqueta", "Aficiones y actividades"]
    },
    {
        id: "daily",
        name: "Vida Cotidiana",
        description: "Hogar, rutina y objetos comunes.",
        vibe: "Familiar, cercano, para principiantes.",
        icon: "Home",
        categories: ["Objetos cotidianos", "Electrodomésticos Pequeños", "Papelería y Oficina", "Supermercados Locales"]
    }
];
/** Colecciones con categorías ya resueltas a IDs canónicos. */
export const CURATED_COLLECTIONS: CuratedCollection[] = CURATED_COLLECTIONS_BY_NAME.map(collection => ({
    ...collection,
    categories: [...new Set(collection.categories.map(slugifyCategory))],
}));
