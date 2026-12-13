import { CATEGORIES_DATA } from '../categories';
import { MemoryDifficulty } from '../types';

export interface MemoryWordSet {
    displayWords: string[];
    correctIndex: number; // -1 for impostors
}

const shuffleArray = <T>(array: T[]): T[] => {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
};

/** Palabras civiles únicas de una categoría (hay civ repetidas con otro imp). */
const uniqueCivs = (category: string, exclude: string): string[] => {
    const seen = new Set<string>();
    const words: string[] = [];
    for (const item of CATEGORIES_DATA[category] || []) {
        if (item.civ === exclude || seen.has(item.civ)) continue;
        seen.add(item.civ);
        words.push(item.civ);
    }
    return words;
};

/**
 * Genera el conjunto de memoria sin cuelgues ni duplicados.
 *
 * - Los distractores son ÚNICOS y nunca incluyen la palabra real.
 * - Categorías pequeñas (propias de 1-5 pares o stubs canónicos de 5):
 *   si no hay distractores suficientes en la categoría se rellena con
 *   palabras de OTRAS categorías; si ni así se llega (catálogo vacío),
 *   se reduce el tamaño del conjunto. Nunca hay bucle de relleno.
 * - La dificultad tiene efecto real sobre el origen de los
 *   distractores, además del tiempo/número de `getMemoryConfigForDifficulty`:
 *   easy = distractores de otras categorías primero (la real destaca
 *   por tema); normal = mitad de la categoría y mitad de fuera;
 *   hard/extreme = de la misma categoría (se parecen a la real) y
 *   solo se sale fuera si la categoría no da para más.
 */
export const generateMemoryWords = (
    category: string,
    realWord: string,
    isImpostor: boolean,
    difficulty: MemoryDifficulty,
    wordCount: number
): MemoryWordSet => {
    const wanted = Math.max(1, Math.floor(wordCount) || 1);
    const needed = isImpostor ? wanted : wanted - 1;

    const sameCategory = shuffleArray(uniqueCivs(category, realWord));
    const sameSet = new Set(sameCategory);
    const otherCategories: string[] = [];
    const seenOther = new Set<string>();
    for (const other of Object.keys(CATEGORIES_DATA)) {
        if (other === category) continue;
        for (const word of uniqueCivs(other, realWord)) {
            if (sameSet.has(word) || seenOther.has(word)) continue;
            seenOther.add(word);
            otherCategories.push(word);
        }
    }
    const outside = shuffleArray(otherCategories);

    let distractors: string[];
    if (difficulty === 'easy') {
        distractors = [...outside, ...sameCategory].slice(0, needed);
    } else if (difficulty === 'normal') {
        const fromSame = Math.ceil(needed / 2);
        distractors = [
            ...sameCategory.slice(0, fromSame),
            ...outside.slice(0, needed - fromSame),
        ];
        if (distractors.length < needed) {
            const used = new Set(distractors);
            distractors = [
                ...distractors,
                ...[...sameCategory, ...outside].filter(w => !used.has(w)),
            ].slice(0, needed);
        }
    } else {
        // hard / extreme: misma categoría primero.
        distractors = [...sameCategory, ...outside].slice(0, needed);
    }

    if (isImpostor) {
        return { displayWords: distractors, correctIndex: -1 };
    }
    const finalSet = [...distractors];
    const correctIndex = Math.floor(Math.random() * (finalSet.length + 1));
    finalSet.splice(correctIndex, 0, realWord);
    return { displayWords: finalSet, correctIndex };
};

export const getMemoryConfigForDifficulty = (difficulty: MemoryDifficulty) => {
    switch (difficulty) {
        case 'easy':
            return { displayTime: 15, wordCount: 3, highlightIntensity: 0.9 };
        case 'normal':
            return { displayTime: 10, wordCount: 5, highlightIntensity: 0.5 };
        case 'hard':
            return { displayTime: 7, wordCount: 5, highlightIntensity: 0.2 };
        case 'extreme':
            return { displayTime: 5, wordCount: 7, highlightIntensity: 0 }; // 0 means no hint
        default:
            return { displayTime: 10, wordCount: 5, highlightIntensity: 0.5 };
    }
};
