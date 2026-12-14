/**
 * Manifiesto ligero del catálogo canónico (noche 2026-12-13/14).
 *
 * Solo IDs, nombres visibles y conteos: lo que el arranque necesita
 * para sanear referencias guardadas sin parsear los 3.045 pares de
 * categories.ts (~210 KB). Aún NO sustituye a categories.ts en
 * runtime: el saneado de historial valida palabras civiles concretas
 * y el registro de categorías propias muta el catálogo vivo; ese
 * corte es el siguiente bloque. El test de sincronía en
 * scripts/test-pure.mjs obliga a que este manifiesto y el catálogo
 * real coincidan siempre (un ID ausente podaría referencias al
 * arrancar cuando se haga el corte).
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
    { id: "objetos-cotidianos", name: "Objetos Cotidianos", pairs: 97, civs: 97 },
    { id: "personas-famosas", name: "Personas Famosas", pairs: 34, civs: 34 },
    { id: "comidas-y-bebidas", name: "Comidas y Bebidas", pairs: 108, civs: 108 },
    { id: "animales", name: "Animales", pairs: 103, civs: 103 },
    { id: "marcas-y-logotipos", name: "Marcas y Logotipos", pairs: 92, civs: 92 },
    { id: "colores-y-formas", name: "Colores y Formas", pairs: 100, civs: 100 },
    { id: "paises-y-ciudades", name: "Países y Ciudades", pairs: 108, civs: 108 },
    { id: "emociones-y-sentimientos", name: "Emociones y Sentimientos", pairs: 112, civs: 112 },
    { id: "aficiones-y-actividades", name: "Aficiones y Actividades", pairs: 103, civs: 103 },
    { id: "cultura-de-internet", name: "Cultura de Internet", pairs: 106, civs: 106 },
    { id: "cocina-y-gastronomia", name: "Cocina y Gastronomía", pairs: 112, civs: 112 },
    { id: "peliculas-y-series", name: "Películas y Series", pairs: 117, civs: 117 },
    { id: "musica-y-bandas", name: "Música y Bandas", pairs: 100, civs: 100 },
    { id: "profesiones", name: "Profesiones", pairs: 115, civs: 115 },
    { id: "escuela-y-educacion", name: "Escuela y Educación", pairs: 115, civs: 115 },
    { id: "ciencia-y-tecnologia", name: "Ciencia y Tecnología", pairs: 101, civs: 101 },
    { id: "deportes", name: "Deportes", pairs: 112, civs: 112 },
    { id: "superheroes", name: "Superhéroes", pairs: 124, civs: 124 },
    { id: "transporte", name: "Transporte", pairs: 108, civs: 108 },
    { id: "videojuegos", name: "Videojuegos", pairs: 103, civs: 103 },
    { id: "clima-y-naturaleza", name: "Clima y Naturaleza", pairs: 106, civs: 106 },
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
    { id: "emociones-complejas", name: "Emociones Complejas", pairs: 27, civs: 27 },
    { id: "filosofia", name: "Filosofía", pairs: 27, civs: 27 },
    { id: "electrodomesticos-pequenos", name: "Electrodomésticos Pequeños", pairs: 27, civs: 27 },
    { id: "papeleria-y-oficina", name: "Papelería y Oficina", pairs: 27, civs: 27 },
    { id: "transporte-de-lujo", name: "Transporte de Lujo", pairs: 27, civs: 27 },
    { id: "juegos-de-mesa-clasicos", name: "Juegos de Mesa Clásicos", pairs: 27, civs: 27 },
    { id: "vida-nocturna", name: "Vida Nocturna", pairs: 27, civs: 27 },
    { id: "personas-famosas-y-marcas", name: "Personas famosas y marcas", pairs: 61, civs: 61 },
];

export const CANONICAL_CATEGORY_ID_SET: ReadonlySet<string> = new Set(
    CANONICAL_CATEGORY_MANIFEST.map(entry => entry.id)
);
