import { ThemeName } from '../../types';
import { normalizeSearchText as normalizeBase } from '../../utils/searchText';

export type ThemeCategory = 'exclusivo' | 'sensorial' | 'oscuro' | 'vibrante' | 'retro' | 'estático';

export const THEME_CATEGORIES: Record<ThemeCategory, ThemeName[]> = {
    exclusivo: ['luminous', 'aura'],
    sensorial: ['silk_soul', 'nebula_dream', 'crystal_garden', 'aurora_borealis', 'liquid_gold', 'luminescent_ocean', 'zen_sunset'],
    oscuro: ['midnight', 'obsidian', 'space', 'zenith', 'bond', 'noir', 'protocol', 'ethereal'],
    vibrante: ['cyber', 'nightclub', 'solar', 'illojuan', 'material'],
    retro: ['terminal84', 'turing', 'paper', 'soft'],
    'estático': ['clean_dark', 'oled', 'clean_light']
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

/**
 * true si cada palabra de la consulta es prefijo de alguna palabra
 * clave. Por prefijo y no por subcadena: «tema» no encuentra
 * «sistema» y «xp» no encuentra «explorador» ni «exportar».
 */
export const matchesSearch = (query: string, keywords: string): boolean => {
    const tokens = normalizeSearchText(query).split(/[^a-z0-9]+/).filter(Boolean);
    if (tokens.length === 0) return true;
    const words = normalizeSearchText(keywords).split(/[^a-z0-9]+/).filter(Boolean);
    return tokens.every(token =>
        words.some(word => word.startsWith(token)) ||
        // Plural tolerante: «mínimos» encuentra «minimo», etc.
        (token.length > 4 && token.endsWith('s') &&
            words.some(word => word.startsWith(token.slice(0, -1))))
    );
};

export const SECTION_KEYWORDS = {
    categorias:
        'categorias logica repeticion anti-repeticion antirepeticion modo rotacion modo explorador mazo rareza seleccion manual favoritas favorita solo favoritas propias personalizadas crear impulso rareza',
    fiesta:
        'fiesta party alcohol sin alcohol intensidad retos voz altavoz mensajes frecuencia aperitivo hora punta after hours resaca camarero vip alguacil bufon cronista anfitrion roles sociales brindis hidratacion agua pausa',
    magistrado:
        'magistrado alcalde minimo jugadores protocolo desempate mesa',
    vocalis:
        'vocalis vanguardia quien empieza iniciador sugerido comenzar hablar probabilidad impostor segunda pista categoria excluida compensacion descanso impostores repetir repeticion ultimas rondas',
    dificultad:
        'dificultad palabra facil normal dificil automatico impostor adivinar disimular nivel tercio calentar rampa noche',
    revelacion:
        'revelacion cartas mantener deslizar hold swipe sensibilidad velocidad pulsar consulta de rol revisar carta modo discreto secreto haptico haptica vibracion metodo',
    memoria:
        'memoria dificultad recordar palabras fugaces retencion tiempo extra multiplicador accesibilidad lector',
    visual:
        'visual tema temas claro clara oscuro negro oled colores estetica apariencia fondo brillo exclusivo sensorial vibrante retro estatico premium fuente fuentes tipografia letra sora manrope jakarta figtree inter material design m3 google claro oscuro esquema',
    interfaz:
        'interfaz diseno pestanas tabs navegacion nivel popups avisos accesibilidad texto grande contraste letra fuente tamano zoom lector talkback pantalla silenciar notificaciones prestigio',
    sensorial:
        'sensorial audio volumen sonido musica efectos de impostor particulas pases barajar barajado animacion puerta pasar movil telefono neutro neutra transicion entre jugadores orden jugadores rotar',
    rendimiento:
        'rendimiento performance bateria fps lag optimizacion modo ligero adaptativo automatico calor calentamiento fluidez',
    perfiles:
        'perfiles presets configuracion guardar cargar perfil',
    sistema:
        'sistema restablecer fabrica exportar importar copia seguridad configuracion json respaldo movimiento reducido animaciones accesibilidad datos privacidad borrar eliminar instalar instalacion offline sin conexion pantalla inicio app pwa actualizar actualizacion reloj reposo oled quemado atenuado pantalla debate notas version novedades cambios actualizacion',
    estadisticas:
        'estadisticas stats infinitum progreso progresion clasificacion ranking xp historial rondas medallas desbloqueos trofeos objetos prestigio rangos sets',
} as const;


/**
 * Callejones sin ajuste: búsquedas razonables que no tienen control
 * en Ajustes. En vez de un «sin resultados» mudo, una línea veraz
 * dice dónde vive eso (o que no se ajusta).
 */
const SEARCH_NOTICES: Array<{ match: (tokens: string[]) => boolean; text: string }> = [
    {
        match: tokens => tokens.some(t => t.startsWith('agua') || t.startsWith('hidrat')),
        text: 'La pausa de agua llega sola cada 5 rondas Fiesta de la sesión y dura 15 segundos: no hay ajuste de frecuencia. El resto de Fiesta (intensidad, mensajes, sin alcohol) está en su sección.',
    },
    {
        match: tokens => tokens.some(t => t.startsWith('reloj') || t.startsWith('temporizador') || t.startsWith('cronometro')),
        text: 'El reloj de debate aparece en resultados al terminar de repartir: ahí se pausa y se reanuda. No hay ajuste de duración; cuánto debate la mesa lo decidís vosotros. Su reposo (atenuado anti-quemado) se ajusta en Sistema y datos.',
    },
    {
        match: tokens => tokens.some(t => t.startsWith('propia') || t.startsWith('personalizada')),
        text: 'Las categorías propias se crean en la pantalla de Categorías (vista Lista), en el bloque «Tus categorías» con «Nueva categoría». Aquí solo se ajusta cómo se reparten.',
    },
    {
        match: tokens => tokens.some(t => t.startsWith('privacidad') || t.startsWith('borrar') || t.startsWith('eliminar')),
        text: 'Todo se guarda solo en este dispositivo y la app no envía nada a ningún servidor. «Restablecer a fábrica» (en Sistema) solo devuelve los ajustes: no borra jugadores ni historial. Para borrarlo todo, elimina los datos del sitio en tu navegador.',
    },
];

/** Líneas informativas para la consulta (puede haber varias). */
export const searchNotices = (query: string): string[] => {
    const tokens = normalizeSearchText(query).split(/[^a-z0-9]+/).filter(Boolean);
    if (tokens.length === 0) return [];
    return SEARCH_NOTICES.filter(notice => notice.match(tokens)).map(notice => notice.text);
};

/** ¿Alguna sección o aviso coincide con la consulta? (para «sin resultados»). */
export const hasSearchResults = (query: string): boolean =>
    Object.values(SECTION_KEYWORDS).some(keywords => matchesSearch(query, keywords)) ||
    searchNotices(query).length > 0;
