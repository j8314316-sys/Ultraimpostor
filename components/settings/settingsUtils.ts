import { ThemeName } from '../../types';
import { normalizeSearchText as normalizeBase } from '../../utils/searchText';

export type ThemeCategory = 'exclusivo' | 'sensorial' | 'oscuro' | 'vibrante' | 'retro' | 'estático';

export const THEME_CATEGORIES: Record<ThemeCategory, ThemeName[]> = {
    exclusivo: ['luminous', 'aura'],
    sensorial: ['silk_soul', 'nebula_dream', 'crystal_garden', 'aurora_borealis', 'liquid_gold', 'luminescent_ocean', 'zen_sunset'],
    oscuro: ['midnight', 'obsidian', 'space', 'zenith', 'bond', 'noir', 'protocol', 'ethereal'],
    vibrante: ['cyber', 'nightclub', 'solar', 'illojuan', 'material'],
    retro: ['terminal84', 'turing', 'paper', 'soft'],
    'estático': ['clean_dark', 'clean_light']
};

export const PREMIUM_THEMES: ThemeName[] = ['aura', 'luminous'];

export const DIFFICULTY_LABELS: Record<string, string> = {
    easy: 'Fácil',
    normal: 'Normal',
    hard: 'Difícil',
    extreme: 'Extremo'
};

export const REPETITION_LABELS: Record<string, string> = {
    none: 'No',
    soft: 'Baja',
    medium: 'Media',
    hard: 'Alta'
};

export const getThemeCategory = (name: ThemeName): ThemeCategory => {
    for (const [cat, themes] of Object.entries(THEME_CATEGORIES)) {
        if ((themes as ThemeName[]).includes(name)) return cat as ThemeCategory;
    }
    return 'sensorial';
};

// ---------------------------------------------------------------------------
// Buscador de ajustes: normalización sin acentos (NFD) y coincidencia por
// palabras. Las palabras clave viven aquí para que cada sección y el
// drawer (estado «sin resultados») compartan la misma fuente.
// ---------------------------------------------------------------------------

export const normalizeSearchText = (text: string): string =>
    normalizeBase(text).replace(/\s+/g, ' ').trim();

/** true si cada palabra de la consulta aparece en las palabras clave. */
export const matchesSearch = (query: string, keywords: string): boolean => {
    const normalizedQuery = normalizeSearchText(query);
    if (!normalizedQuery) return true;
    const haystack = normalizeSearchText(keywords);
    return normalizedQuery.split(' ').every(token =>
        haystack.includes(token) ||
        // Plural tolerante: «mínimos» encuentra «minimo», etc.
        (token.length > 4 && token.endsWith('s') && haystack.includes(token.slice(0, -1)))
    );
};

export const SECTION_KEYWORDS = {
    categorias:
        'categorias logica repeticion anti-repeticion modo rotacion modo explorador mazo rareza boost seleccion manual favoritas favorita solo favoritas',
    fiesta:
        'fiesta party alcohol sin alcohol intensidad retos voz altavoz mensajes frecuencia aperitivo hora punta after hours resaca camarero vip alguacil bufon cronista anfitrion roles sociales brindis',
    magistrado:
        'magistrado alcalde minimo jugadores protocolo desempate mesa',
    revelacion:
        'revelacion cartas mantener deslizar hold swipe sensibilidad velocidad pulsar consulta de rol modo discreto secreto haptico vibracion metodo',
    memoria:
        'memoria dificultad recordar palabras fugaces retencion',
    visual:
        'visual tema temas motor grafico colores estetica apariencia fondo brillo exclusivo sensorial oscuro vibrante retro estatico premium',
    interfaz:
        'interfaz diseno pestanas tabs navegacion layout progresion nivel popups accesibilidad texto grande contraste letra fuente tamano zoom lector talkback pantalla',
    sensorial:
        'sensorial audio volumen sonido efectos de impostor particulas pases barajar barajado animacion puerta pasar movil telefono neutro neutra transicion entre jugadores orden jugadores rotar',
    rendimiento:
        'rendimiento performance bateria fps lag optimizacion modo ligero adaptativo automatico calor calentamiento fluidez',
    perfiles:
        'perfiles presets configuracion guardar cargar perfil',
    sistema:
        'sistema restablecer fabrica exportar importar copia seguridad configuracion json respaldo movimiento reducido animaciones accesibilidad datos instalar instalacion offline sin conexion pantalla inicio app pwa actualizar actualizacion',
    estadisticas:
        'estadisticas stats infinitum progreso clasificacion ranking xp historial rondas',
} as const;

export type SettingsSectionId = keyof typeof SECTION_KEYWORDS;

/** ¿Alguna sección coincide con la consulta? (para «sin resultados»). */
export const hasSearchResults = (query: string): boolean =>
    Object.values(SECTION_KEYWORDS).some(keywords => matchesSearch(query, keywords));
