/**
 * Manifiesto ligero del catálogo canónico (noche 2026-12-13/14).
 *
 * Solo IDs, nombres visibles y conteos: lo que el arranque necesita
 * para sanear referencias guardadas sin parsear los 3.031 pares de
 * categoryCatalog.ts (~207 kB). Desde el bloque extra de la mañana
 * 2026-12-14 SÍ sustituye al catálogo en el arranque: categories.ts
 * construye su registro ligero desde aquí y los pares entran con
 * import dinámico en reposo/revelado. El test de sincronía en
 * scripts/test-pure.mjs obliga a que este manifiesto y el catálogo
 * real coincidan siempre (un ID ausente podaría referencias
 * guardadas al arrancar).
 */
export interface CategoryManifestEntry {
    id: string;
    name: string;
    /** Pares civil/impostor de la categoría. */
    pairs: number;
    /** Palabras civiles distintas (totalWords del historial). */
    civs: number;
}

export const CANONICAL_CATEGORY_MANIFEST: readonly CategoryManifestEntry[] = [
    { id: "objetos-cotidianos", name: "Objetos Cotidianos", pairs: 92, civs: 92 },
    { id: "personas-famosas", name: "Personas Famosas", pairs: 33, civs: 33 },
    { id: "comidas-y-bebidas", name: "Comidas y Bebidas", pairs: 105, civs: 105 },
    { id: "animales", name: "Animales", pairs: 102, civs: 102 },
    { id: "marcas-y-logotipos", name: "Marcas y Logotipos", pairs: 88, civs: 88 },
    { id: "colores-y-formas", name: "Colores y Formas", pairs: 99, civs: 99 },
    { id: "paises-y-ciudades", name: "Países y Ciudades", pairs: 106, civs: 106 },
    { id: "emociones-y-sentimientos", name: "Emociones y Sentimientos", pairs: 109, civs: 109 },
    { id: "aficiones-y-actividades", name: "Aficiones y Actividades", pairs: 99, civs: 99 },
    { id: "cultura-de-internet", name: "Cultura de Internet", pairs: 102, civs: 102 },
    { id: "cocina-y-gastronomia", name: "Cocina y Gastronomía", pairs: 111, civs: 111 },
    { id: "peliculas-y-series", name: "Películas y Series", pairs: 114, civs: 114 },
    { id: "musica-y-bandas", name: "Música y Bandas", pairs: 99, civs: 99 },
    { id: "profesiones", name: "Profesiones", pairs: 113, civs: 113 },
    { id: "escuela-y-educacion", name: "Escuela y Educación", pairs: 114, civs: 114 },
    { id: "ciencia-y-tecnologia", name: "Ciencia y Tecnología", pairs: 99, civs: 99 },
    { id: "deportes", name: "Deportes", pairs: 109, civs: 109 },
    { id: "superheroes", name: "Superhéroes", pairs: 121, civs: 121 },
    { id: "transporte", name: "Transporte", pairs: 104, civs: 104 },
    { id: "videojuegos", name: "Videojuegos", pairs: 102, civs: 102 },
    { id: "clima-y-naturaleza", name: "Clima y Naturaleza", pairs: 105, civs: 105 },
    { id: "series-de-exito", name: "Series de Éxito", pairs: 27, civs: 27 },
    { id: "dibujos-animados-retro", name: "Dibujos Animados Retro", pairs: 27, civs: 27 },
    { id: "iconos-del-pop", name: "Iconos del Pop", pairs: 27, civs: 27 },
    { id: "cine-de-terror", name: "Cine de Terror", pairs: 27, civs: 27 },
    { id: "mundo-gamer", name: "Mundo Gamer", pairs: 27, civs: 27 },
    { id: "universo-marvel-dc", name: "Universo Marvel/DC", pairs: 27, civs: 27 },
    { id: "gastronomia-regional", name: "Gastronomía Regional", pairs: 27, civs: 27 },
    { id: "monumentos-nacionales", name: "Monumentos Nacionales", pairs: 27, civs: 27 },
    { id: "fiestas-populares", name: "Fiestas Populares", pairs: 27, civs: 27 },
    { id: "islas-del-archipielago", name: "Islas del Archipiélago", pairs: 27, civs: 27 },
    { id: "supermercados-locales", name: "Supermercados Locales", pairs: 27, civs: 27 },
    { id: "cuerpo-humano-organos", name: "Cuerpo Humano (Órganos)", pairs: 27, civs: 27 },
    { id: "astronomia", name: "Astronomía", pairs: 27, civs: 27 },
    { id: "elementos-quimicos", name: "Elementos Químicos", pairs: 27, civs: 27 },
    { id: "clima-extremo", name: "Clima Extremo", pairs: 27, civs: 27 },
    { id: "tecnologia-del-manana", name: "Tecnología del Mañana", pairs: 27, civs: 27 },
    { id: "herramientas-de-bricolaje", name: "Herramientas de Bricolaje", pairs: 27, civs: 27 },
    { id: "oficios-en-extincion", name: "Oficios en Extinción", pairs: 27, civs: 27 },
    { id: "instrumentos-de-cuerda", name: "Instrumentos de Cuerda", pairs: 27, civs: 27 },
    { id: "deportes-de-raqueta", name: "Deportes de Raqueta", pairs: 27, civs: 27 },
    { id: "moda-inditex", name: "Moda (Inditex)", pairs: 27, civs: 27 },
    { id: "zodiaco", name: "Zodiaco", pairs: 25, civs: 25 },
    { id: "mitologia-griega", name: "Mitología Griega", pairs: 27, civs: 27 },
    { id: "emociones-complejas", name: "Emociones Complejas", pairs: 26, civs: 26 },
    { id: "filosofia", name: "Filosofía", pairs: 27, civs: 27 },
    { id: "electrodomesticos-pequenos", name: "Electrodomésticos Pequeños", pairs: 27, civs: 27 },
    { id: "papeleria-y-oficina", name: "Papelería y Oficina", pairs: 27, civs: 27 },
    { id: "transporte-de-lujo", name: "Transporte de Lujo", pairs: 27, civs: 27 },
    { id: "juegos-de-mesa-clasicos", name: "Juegos de Mesa Clásicos", pairs: 27, civs: 27 },
    { id: "vida-nocturna", name: "Vida Nocturna", pairs: 26, civs: 26 },
    { id: "personas-famosas-y-marcas", name: "Personas famosas y marcas", pairs: 59, civs: 59 },
    { id: "navidad-en-la-mesa", name: "Navidad en la mesa", pairs: 40, civs: 40 },
];

export const CANONICAL_CATEGORY_ID_SET: ReadonlySet<string> = new Set(
    CANONICAL_CATEGORY_MANIFEST.map(entry => entry.id)
);
