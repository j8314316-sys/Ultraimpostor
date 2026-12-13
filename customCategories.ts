
import { CategoryData } from './types';
import { CUSTOM_CATEGORIES_PART_1 } from './customCategoriesPart1';
import { CUSTOM_CATEGORIES_PART_2 } from './customCategoriesPart2';
import { CUSTOM_CATEGORIES_PART_3 } from './customCategoriesPart3';
import { CUSTOM_CATEGORIES_PART_4 } from './customCategoriesPart4';
import { CUSTOM_CATEGORIES_PART_5 } from './customCategoriesPart5';
import { CUSTOM_CATEGORIES_PART_6 } from './customCategoriesPart6';
import { CUSTOM_CATEGORIES_PART_7 } from './customCategoriesPart7';

/**
 * ARCHIVO DE EXTENSIÓN DE CATEGORÍAS
 * -----------------------------------
 * Integra todas las partes de categorías personalizadas.
 * Fase 2: las partes se concatenan por categoría; antes el spread
 * sobrescribía el array entero si dos partes repetían la misma clave
 * (p. ej. «Videojuegos» o «Animales»), perdiendo palabras en silencio.
 * La fusión canónica por ID y la deduplicación de pares repetidos se
 * hacen en categories.ts.
 */

const PARTS = [
    CUSTOM_CATEGORIES_PART_1,
    CUSTOM_CATEGORIES_PART_2,
    CUSTOM_CATEGORIES_PART_3,
    CUSTOM_CATEGORIES_PART_4,
    CUSTOM_CATEGORIES_PART_5,
    CUSTOM_CATEGORIES_PART_6,
    CUSTOM_CATEGORIES_PART_7,
];

export const CUSTOM_CATEGORIES: Record<string, CategoryData[]> = (() => {
    const merged: Record<string, CategoryData[]> = {};
    for (const part of PARTS) {
        for (const [name, pairs] of Object.entries(part)) {
            merged[name] = merged[name] ? [...merged[name], ...pairs] : [...pairs];
        }
    }
    return merged;
})();
