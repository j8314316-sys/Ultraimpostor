

import { CATEGORIES_DATA, CATEGORY_IDS, CATEGORY_ID_SET } from '../../categories';
import { CategoryData, GameState, WordDifficultyLevel } from '../../types';
import {
    classifyCategoryWords, difficultyWeightMultiplier, globalHintFrequency,
    WordDifficultyInfo,
} from './wordDifficulty';
import { shuffleArray } from '../utils/helpers';
import { CATEGORY_AFFINITY_GROUPS } from '../../constants';
import { globalWordUsageCount, resolveCategoryIds } from '../categoryId';

/**
 * IDs con pares en memoria, en orden de registro (canónicas del
 * manifiesto y propias al final). Object.keys(CATEGORIES_DATA) daría
 * las propias primero si se registraron antes de cargar el catálogo
 * diferido, cambiando el orden de rotación/explorador según el
 * momento de carga.
 */
const loadedCategoryIds = (): string[] =>
    CATEGORY_IDS.filter(id => (CATEGORIES_DATA[id]?.length ?? 0) > 0);

interface LexiconSelection {
    categoryName: string;
    wordPair: CategoryData;
}

interface CategoryWeight {
    name: string;
    weight: number;
    timesUsed: number;
}

export interface CategorySelectionTelemetry {
    candidateCategories: string[];
    weights: Record<string, number>;
    finalProbabilities: Record<string, number>;
    selectionReason: string;
}

/**
 * Opciones del Arquitecto (Fase 2): respetan las mismas reglas que la
 * selección normal —categorías seleccionadas, blacklist temporal,
 * anti-repetición de últimas categorías, exhaustión de palabras y
 * últimas palabras— y no repiten palabras ya ofrecidas al regenerar.
 * No marca nada como usado: solo la palabra finalmente elegida se
 * quema al confirmar la ronda.
 */
const architectPool = (
    selectedCats: string[],
    history?: GameState['history'],
    excludeCategories: string[] = []
): string[] => {
    const allCategories = loadedCategoryIds();
    const validSelected = resolveCategoryIds(selectedCats, CATEGORY_ID_SET);
    let pool = validSelected.length > 0 ? validSelected : allCategories;

    if (history) {
        const blacklist = history.temporaryBlacklist || {};
        const notBlocked = pool.filter(cat => !blacklist[cat] || blacklist[cat] <= 0);
        if (notBlocked.length > 0) pool = notBlocked;
        const recent = (history.lastCategories || []).slice(0, 2);
        const notRecent = pool.filter(cat => !recent.includes(cat));
        if (notRecent.length > 0) pool = notRecent;
    }
    // Explorador: las categorías ya jugadas en el ciclo no se ofrecen
    // al Arquitecto, o su elección repetiría categoría dentro del
    // ciclo y el deck marcaría la provisional, no la jugada.
    if (excludeCategories.length > 0) {
        const notInDeck = pool.filter(cat => !excludeCategories.includes(cat));
        if (notInDeck.length > 0) pool = notInDeck;
    }
    return pool;
};

/**
 * Palabras distintas que las opciones del Arquitecto pueden ofrecer
 * de verdad: pool de opciones, sin quemadas por exhaustión y sin la
 * palabra provisional. La puerta del protocolo exige ≥2; si no, las
 * dos opciones saldrían duplicadas o quemadas.
 */
export const architectAvailableWordCount = (
    selectedCats: string[],
    history: GameState['history'],
    excludeCiv: string,
    excludeCategories: string[] = []
): number => {
    const pool = architectPool(selectedCats, history, excludeCategories);
    const cooldown = new Set(history?.architectCooldownWords || []);
    const available = new Set<string>();
    for (const cat of pool) {
        const used = new Set(history?.categoryExhaustion?.[cat]?.usedWords || []);
        for (const word of CATEGORIES_DATA[cat] || []) {
            if (!used.has(word.civ) && word.civ !== excludeCiv && !cooldown.has(word.civ)) {
                available.add(word.civ);
            }
        }
    }
    return available.size;
};

/**
 * Categoría que la Rotación jugará la ronda siguiente, con el mismo
 * pool que usa selectLexiconWord (blacklist aplicada, favoritas
 * primero). El Arquitecto no debe ofrecerla: si la elige esta ronda,
 * la Rotación la repetiría en la siguiente. Null sin selección
 * manual (la Rotación no actúa) o sin categorías válidas.
 */
export const nextRotationCategory = (
    selectedCats: string[],
    history?: GameState['history'],
    favorites: string[] = []
): string | null => {
    const valid = resolveCategoryIds(selectedCats, CATEGORY_ID_SET);
    if (valid.length === 0) return null;
    const blacklist = history?.temporaryBlacklist || {};
    const notBlocked = valid.filter(cat => !blacklist[cat] || blacklist[cat] <= 0);
    const workingPool = notBlocked.length > 0 ? notBlocked : valid;
    const rotationPool = favorites.length > 0
        ? [
            ...workingPool.filter(cat => favorites.includes(cat)),
            ...workingPool.filter(cat => !favorites.includes(cat)),
        ]
        : workingPool;
    const nextIndex = (history?.rotationIndex || 0) + 1;
    return rotationPool[nextIndex % rotationPool.length];
};

export const generateArchitectOptions = (
    selectedCats: string[],
    history?: GameState['history'],
    excludeWords: string[] = [],
    excludeCategories: string[] = [],
    // Nivel objetivo de dificultad de la ronda: las dos opciones lo
    // respetan con la misma ponderación suave que la selección
    // normal, para que elegir no sea una vía de escape del ajuste.
    difficultyTarget: WordDifficultyLevel | null = null
): [LexiconSelection, LexiconSelection] => {
    const pool = architectPool(selectedCats, history, excludeCategories);

    // Exclusión temporal de una ronda: lo ofrecido y no elegido en
    // la ronda anterior tampoco se ofrece en esta.
    const excluded = new Set([
        ...excludeWords,
        ...(history?.architectCooldownWords || []),
    ]);
    const usedInCategory = (cat: string): Set<string> =>
        new Set(history?.categoryExhaustion?.[cat]?.usedWords || []);
    const recentWords = new Set(history?.lastWords || []);

    const pickFrom = (cat: string, taken: Set<string>): CategoryData | null => {
        const words = CATEGORIES_DATA[cat] || [];
        const used = usedInCategory(cat);
        const unused = words.filter(w => !used.has(w.civ));
        // Las no usadas mandan siempre: una categoría agotada no se
        // ofrece si quedan otras (el fallback final cubre el caso de
        // que TODAS estén agotadas).
        if (unused.length === 0) return null;
        const basePool = unused;
        let candidates = basePool.filter(w =>
            !taken.has(w.civ) && !excluded.has(w.civ) && !recentWords.has(w.civ)
        );
        if (candidates.length === 0) {
            // Relajar solo anti-repetición reciente.
            candidates = basePool.filter(w =>
                !taken.has(w.civ) && !excluded.has(w.civ)
            );
        }
        if (candidates.length === 0) return null;
        // Peso inverso al uso global (clave categoría|civ), como la
        // normal, por el multiplicador de dificultad si la ronda
        // pide un nivel.
        const levels = difficultyTarget
            ? classifyCategoryWords(words, globalHintFrequency(CATEGORIES_DATA))
            : null;
        const weighted = candidates.map(w => ({
            word: w,
            weight: (1 / (globalWordUsageCount(history?.globalWordUsage, cat, w.civ) + 1)) *
                difficultyWeightMultiplier(difficultyTarget, levels?.get(w.civ)?.level ?? 'normal'),
        }));
        const total = weighted.reduce((sum, item) => sum + item.weight, 0);
        let ticket = Math.random() * total;
        for (const item of weighted) {
            ticket -= item.weight;
            if (ticket <= 0) return item.word;
        }
        return weighted[weighted.length - 1].word;
    };

    const shuffledPool = shuffleArray(pool);
    const options: LexiconSelection[] = [];
    const taken = new Set<string>();
    // Preferir categorías distintas si el pool lo permite.
    for (const cat of shuffledPool) {
        if (options.length >= 2) break;
        const wordPair = pickFrom(cat, taken);
        if (wordPair) {
            options.push({ categoryName: cat, wordPair });
            taken.add(wordPair.civ);
        }
    }
    // Segunda opción de la misma categoría si el pool solo tiene
    // una (o las demás no pudieron ofrecer): misma selección
    // ponderada, no la primera palabra del catálogo. Sin esto, con
    // una sola categoría seleccionada la segunda opción era siempre
    // la primera palabra de la lista («Móvil» en Objetos), predecible
    // y ajena al nivel de dificultad pedido.
    if (options.length === 1) {
        for (const cat of shuffleArray(pool)) {
            const wordPair = pickFrom(cat, taken);
            if (wordPair) {
                options.push({ categoryName: cat, wordPair });
                taken.add(wordPair.civ);
                break;
            }
        }
    }
    while (options.length < 2) {
        // Fallback: pool agotado/excluido. Orden de preferencia en
        // todo el pool: sin quemar y no excluida > quemada no
        // excluida > excluida sin quemar > cualquier no repetida.
        // Antes se cogía una categoría al azar y se reofrecía la
        // palabra excluida (o duplicada) aunque hubiera alternativa.
        const tiers: Array<(cat: string, w: CategoryData) => boolean> = [
            (cat, w) => !usedInCategory(cat).has(w.civ) && !excluded.has(w.civ),
            (_cat, w) => !excluded.has(w.civ),
            (cat, w) => !usedInCategory(cat).has(w.civ),
            () => true,
        ];
        let found: LexiconSelection | null = null;
        for (const tier of tiers) {
            // Todas las candidatas del nivel, no la primera del
            // catálogo: coger la primera hacía el fallback
            // predecible («la primera palabra de la lista») y ajeno
            // al nivel de dificultad pedido. Misma ponderación que
            // la vía normal: uso inverso × dificultad.
            const tierCandidates: LexiconSelection[] = [];
            for (const cat of pool) {
                for (const w of CATEGORIES_DATA[cat] || []) {
                    if (!taken.has(w.civ) && tier(cat, w)) {
                        tierCandidates.push({ categoryName: cat, wordPair: w });
                    }
                }
            }
            if (tierCandidates.length === 0) continue;
            const levelsByCat = new Map<string, ReturnType<typeof classifyCategoryWords>>();
            const weighted = tierCandidates.map(candidate => {
                let level: WordDifficultyLevel = 'normal';
                if (difficultyTarget) {
                    if (!levelsByCat.has(candidate.categoryName)) {
                        levelsByCat.set(candidate.categoryName, classifyCategoryWords(
                            CATEGORIES_DATA[candidate.categoryName] || [],
                            globalHintFrequency(CATEGORIES_DATA)
                        ));
                    }
                    level = levelsByCat.get(candidate.categoryName)
                        ?.get(candidate.wordPair.civ)?.level ?? 'normal';
                }
                return {
                    candidate,
                    weight: (1 / (globalWordUsageCount(
                        history?.globalWordUsage,
                        candidate.categoryName,
                        candidate.wordPair.civ
                    ) + 1)) * difficultyWeightMultiplier(difficultyTarget, level),
                };
            });
            const total = weighted.reduce((sum, item) => sum + item.weight, 0);
            let ticket = Math.random() * total;
            found = weighted[weighted.length - 1].candidate;
            for (const item of weighted) {
                ticket -= item.weight;
                if (ticket <= 0) { found = item.candidate; break; }
            }
            break;
        }
        // Pool de una sola palabra distinta: duplicar es inevitable;
        // la puerta del protocolo (architectAvailableWordCount) evita
        // llegar aquí en una ronda real.
        const fallback = found || {
            categoryName: pool[0],
            wordPair: CATEGORIES_DATA[pool[0]][0],
        };
        options.push(fallback);
        taken.add(fallback.wordPair.civ);
    }
    return [options[0], options[1]];
};

// --- NEW SMART SELECTION LOGIC ---

/**
 * 🆕 Calcula pesos basados en uso histórico de categorías
 */
const calculateCategoryWeights = (
    availableCategories: string[],
    history: GameState['history']
): CategoryWeight[] => {
    const stats = history.categoryUsageStats || {};
    
    return availableCategories.map(catName => {
        const catStats = stats[catName];
        const timesUsed = catStats?.totalTimesSelected || 0;
        
        // Penalizar categorías exhaustas (>80% palabras usadas)
        const exhaustionRate = catStats?.exhaustionRate || 0;
        const exhaustionPenalty = exhaustionRate > 0.8 ? 0.3 : 1.0;

        // Peso = uso suavizado × tamaño.
        // - Uso: 100/√(usos+1): la primera vez ya no vale 100× la
        //   segunda (antes 100 frente a 50, y 1 uso = 1/100 de peso
        //   frente a nunca usada); decae despacio y nunca se apaga.
        // - Tamaño: √(n/50): un stub de 5 pares pesa ~0,32 y una de
        //   134 pares ~1,64 (≈5× más), en vez de salir igual de a
        //   menudo y quemar sus 5 palabras en seguida. La raíz evita
        //   que las grandes aplasten al resto del catálogo.
        const size = CATEGORIES_DATA[catName]?.length || 0;
        const sizeFactor = Math.sqrt(Math.max(1, size) / 50);
        const baseWeight = (100 / Math.sqrt(timesUsed + 1)) * sizeFactor;
        const finalWeight = baseWeight * exhaustionPenalty;
        
        return {
            name: catName,
            weight: finalWeight,
            timesUsed: timesUsed
        };
    });
};

/**
 * 🆕 Selección ponderada de categoría
 */
const selectWeightedCategory = (weights: CategoryWeight[]): string => {
    const totalWeight = weights.reduce((sum, w) => sum + w.weight, 0);
    
    if (totalWeight <= 0) return weights[0].name;

    let randomTicket = Math.random() * totalWeight;
    
    for (const item of weights) {
        randomTicket -= item.weight;
        if (randomTicket <= 0) {
            return item.name;
        }
    }
    
    // Fallback (no debería ocurrir)
    return weights[0].name;
};

/**
 * 🆕 Filtra categorías con anti-repetición adaptativa
 */
const applyAntiRepetitionFilter = (
    categories: string[],
    history: GameState['history'],
    aggressiveness: 'none' | 'soft' | 'medium' | 'hard'
): string[] => {
    if (aggressiveness === 'none' || categories.length <= 1) {
        return categories;
    }
    
    const lastCategories = history.lastCategories || [];
    let filtered = categories;
    
    switch (aggressiveness) {
        case 'soft':
            // Solo evitar LA ÚLTIMA categoría
            filtered = categories.filter(cat => cat !== lastCategories[0]);
            break;
            
        case 'medium':
            // Evitar últimas 2 categorías
            filtered = categories.filter(cat => 
                !lastCategories.slice(0, 2).includes(cat)
            );
            break;
            
        case 'hard':
            // Evitar últimas 3 categorías
            filtered = categories.filter(cat => 
                !lastCategories.slice(0, 3).includes(cat)
            );
            break;
    }
    
    // Fallback: Si filtrado elimina TODO, usar pool completo
    return filtered.length > 0 ? filtered : categories;
};

/**
 * 🆕 Detecta el grupo de afinidad de una categoría
 */
const getCategoryGroup = (categoryName: string): string | null => {
    for (const [group, categories] of Object.entries(CATEGORY_AFFINITY_GROUPS)) {
        if (categories.includes(categoryName)) {
            return group;
        }
    }
    return null;
};

/**
 * 🆕 Aplica bonus de diversidad temática
 */
const applyAffinityDiversityBonus = (
    weights: CategoryWeight[],
    history: GameState['history']
): CategoryWeight[] => {
    const lastCategories = history.lastCategories || [];
    // Tomar últimos 3 grupos usados
    const recentGroups = lastCategories
        .slice(0, 3)
        .map(cat => getCategoryGroup(cat))
        .filter(g => g !== null);
    
    return weights.map(w => {
        const group = getCategoryGroup(w.name);
        
        // ✅ Si la categoría es de un grupo NO usado recientemente → Bonus
        if (group && !recentGroups.includes(group)) {
            return {
                ...w,
                weight: w.weight * 1.5 // +50% de probabilidad
            };
        }
        
        return w;
    });
};

/**
 * 🆕 Detecta y prioriza categorías "raras" (poco usadas)
 */
const applyRareCategoryBoost = (
    weights: CategoryWeight[],
    threshold: number = 3 // Categorías con <3 usos se consideran "raras"
): CategoryWeight[] => {
    return weights.map(w => {
        if (w.timesUsed < threshold) {
            return {
                ...w,
                weight: w.weight * 3 // 3x de probabilidad
            };
        }
        return w;
    });
};

/**
 * ✨ NUEVO: Aplica boost a Favoritos (2x peso)
 */
const applyFavoritesBoost = (
    weights: CategoryWeight[],
    favorites: string[]
): CategoryWeight[] => {
    if (!favorites || favorites.length === 0) return weights;
    
    return weights.map(w => {
        if (favorites.includes(w.name)) {
            return {
                ...w,
                weight: w.weight * 2 // 2x Probabilidad para favoritos
            };
        }
        return w;
    });
};

/**
 * 🆕 Calcula cooldown óptimo según tamaño del pool (para modo omnisciente principalmente)
 */
const calculateOptimalCooldown = (poolSize: number): number => {
    if (poolSize <= 3) return 0;      // Sin cooldown, muy pocas opciones
    if (poolSize <= 5) return 1;      // Evitar 1 (20% del pool)
    if (poolSize <= 10) return 2;     // Evitar 2 (20% del pool)
    if (poolSize <= 20) return 3;     // Evitar 3 (15% del pool)
    return Math.min(5, Math.floor(poolSize * 0.15)); // 15% del pool, max 5
};

/**
 * 🆕 Aplica cooldown dinámico
 */
const applyDynamicCooldown = (
    categories: string[],
    history: GameState['history']
): string[] => {
    const cooldownCount = calculateOptimalCooldown(categories.length);
    
    if (cooldownCount === 0) return categories;
    
    const lastCategories = history.lastCategories?.slice(0, cooldownCount) || [];
    const filtered = categories.filter(cat => !lastCategories.includes(cat));
    
    return filtered.length > 0 ? filtered : categories;
};

/**
 * 🆕 NUEVA FUNCIÓN: Selección exhaustiva e inteligente de palabras
 */
export const selectLexiconWord = (
    selectedCats: string[], 
    history: GameState['history'],
    settings?: {
        repetitionAvoidance?: 'none' | 'soft' | 'medium' | 'hard';
        rareBoost?: boolean;
        rotationMode?: boolean; // v12.3 New
        favorites?: string[]; // v12.4 New
        explorerMode?: boolean; // v12.4 New
        /** Nivel objetivo de dificultad; null/ausente = como siempre. */
        difficultyTarget?: WordDifficultyLevel | null;
    }
): LexiconSelection & {
    telemetry: CategorySelectionTelemetry;
    rotationIndexAfter?: number;
    explorerDeckAfter?: string[];
    /** Nivel real de la palabra elegida dentro de su categoría. */
    wordDifficulty: WordDifficultyInfo;
} => {
    // Fase 2 (ronda transaccional): seleccionar NO muta el historial.
    // Exhaustión, uso de categoría, rotación y deck explorador se
    // aplican al confirmar la ronda (utils/roundTransaction.ts).
    const allCategories = loadedCategoryIds();
    // Categorías persistidas que ya no existen se descartan (Fase 1);
    // si no queda ninguna válida se usa el pool completo.
    selectedCats = resolveCategoryIds(selectedCats, CATEGORY_ID_SET);
    let activePoolCategories: string[] = [];
    let rotationIndexAfter: number | undefined;
    let explorerDeckAfter: string[] | undefined;
    let chosenCategoryName = "";
    let selectionReason = "standard_weighted";

    // Determinar pool de categorías activas inicial (antes de filtros)
    const isSingleMode = selectedCats.length === 1;
    const isOmniscientMode = selectedCats.length === 0 || selectedCats.length === allCategories.length;
    const initialPool = (selectedCats.length > 0 ? selectedCats : allCategories);

    // ✨ NUEVO: Filtro Blacklist Temporal
    // Eliminar categorías que tienen rondas pendientes en el blacklist
    const blacklist = history.temporaryBlacklist || {};
    const filteredByBlacklist = initialPool.filter(cat => {
        return !blacklist[cat] || blacklist[cat] <= 0;
    });
    
    // Si la blacklist elimina todo, ignorarla
    const workingPool = filteredByBlacklist.length > 0 ? filteredByBlacklist : initialPool;

    // --- 0. ROTATION MODE OVERRIDE ---
    if (settings?.rotationMode && selectedCats.length > 0) {
        // Rotación estricta sobre el pool válido (blacklist aplicada),
        // con las favoritas primero en el orden de cada ciclo: salen
        // antes, pero todas rotan. (En explorador el boost de
        // favoritas ya entra por los pesos de abajo.)
        const favorites = settings?.favorites || [];
        const rotationPool = favorites.length > 0
            ? [
                ...workingPool.filter(cat => favorites.includes(cat)),
                ...workingPool.filter(cat => !favorites.includes(cat)),
            ]
            : workingPool;
        const index = history.rotationIndex || 0;
        chosenCategoryName = rotationPool[index % rotationPool.length];
        
        // Update Rotation Index for next time
        rotationIndexAfter = index + 1;
        selectionReason = "rotation_mode";
        
        // Mock weights for telemetry
        activePoolCategories = rotationPool;
    } else if (settings?.explorerMode) {
        // --- 0.5. EXPLORER MODE OVERRIDE (Baraja de Cartas) ---
        // Garantiza que todo salga una vez antes de repetir
        
        const deck = history.explorerDeck || [];
        
        // Candidatos = Pool actual MENOS los ya jugados
        let candidates = workingPool.filter(cat => !deck.includes(cat));
        
        // Si no quedan candidatos (se completó el ciclo), reiniciar deck
        if (candidates.length === 0) {
            candidates = workingPool;
            explorerDeckAfter = []; // Reset deck (se aplica al confirmar)
            selectionReason = "explorer_mode_reset";
        } else {
            selectionReason = "explorer_mode";
        }
        
        activePoolCategories = candidates;
        
        // En Explorer Mode, la selección suele ser uniforme entre los restantes para máxima variedad,
        // pero podemos aplicar un peso ligero por favoritos si se desea.
        // Por simplicidad, usaremos la lógica de pesos estándar pero restringida a este pool reducido.
        
    } else {
        // --- 1. FILTRADO ESTÁNDAR (Pool Definition) ---
        if (isSingleMode) {
            activePoolCategories = workingPool;
            selectionReason = "single_selection";
        } else if (isOmniscientMode) {
            // En modo Omnisciente, usamos cooldown dinámico basado en tamaño total
            activePoolCategories = applyDynamicCooldown(workingPool, history);
        } else {
            // En modo Selección Manual, usamos el filtro configurado o dinámico
            const avoidance = settings?.repetitionAvoidance || 'medium';
            activePoolCategories = applyAntiRepetitionFilter(
                workingPool,
                history,
                avoidance
            );
            // Fallback: Si el filtro es muy agresivo para el pool pequeño, usar dinámico
            if (activePoolCategories.length === 0) {
                 activePoolCategories = applyDynamicCooldown(workingPool, history);
                 selectionReason = "fallback_dynamic";
            }
        }
    }

    // --- 2. CÁLCULO DE PESOS (Smart Weighing) ---
    // Only calculate if not already chosen by Rotation Mode
    let weights: CategoryWeight[] = [];
    
    if (!chosenCategoryName) {
        weights = calculateCategoryWeights(activePoolCategories, history);

        // --- 3. BONUS POR DIVERSIDAD TEMÁTICA ---
        weights = applyAffinityDiversityBonus(weights, history);

        // --- 4. BONUS POR RAREZA (Opcional) ---
        if (settings?.rareBoost) {
            weights = applyRareCategoryBoost(weights);
        }
        
        // ✨ NUEVO: 5. BONUS POR FAVORITOS (2x) ---
        if (settings?.favorites && settings.favorites.length > 0) {
            weights = applyFavoritesBoost(weights, settings.favorites);
        }

        // --- 6. SELECCIÓN FINAL DE CATEGORÍA ---
        chosenCategoryName = selectWeightedCategory(weights);
    } else {
        // If rotation mode selected it, just create dummy weights for telemetry
        weights = [{ name: chosenCategoryName, weight: 100, timesUsed: 0 }];
    }
    
    // Actualizar Explorer Deck solo si el explorador gobierna la
    // selección: con Rotación+Explorador a la vez manda la rotación
    // y el deck acumulaba duplicados sin ciclo que lo reseteara.
    if (settings?.explorerMode && !settings?.rotationMode) {
        explorerDeckAfter = [...(explorerDeckAfter ?? history.explorerDeck ?? []), chosenCategoryName];
    }
    
    // --- TELEMETRY GENERATION ---
    const totalWeight = weights.reduce((sum, w) => sum + w.weight, 0);
    const telemetry: CategorySelectionTelemetry = {
        candidateCategories: activePoolCategories,
        weights: Object.fromEntries(weights.map(w => [w.name, w.weight])),
        finalProbabilities: Object.fromEntries(
            weights.map(w => [w.name, totalWeight > 0 ? (w.weight / totalWeight) * 100 : 0])
        ),
        selectionReason: selectionReason
    };
    
    // --- LÓGICA DE PALABRAS (sin mutar historial) ---
    const categoryWords = CATEGORIES_DATA[chosenCategoryName] || [];
    const exhaustion = history.categoryExhaustion?.[chosenCategoryName];
    const usedWords = new Set(exhaustion?.usedWords || []);
    // Reset de exhaustión conservando las no usadas como prioritarias:
    // mientras quede alguna palabra sin usar en el ciclo, solo salen
    // esas (aunque sean el 4% final); el ciclo solo se reinicia
    // cuando no queda ninguna. Antes, al pasar del 95% se reiniciaba
    // todo y las nunca usadas competían con las ya quemadas.
    const unusedWords = categoryWords.filter(w => !usedWords.has(w.civ));
    let availableWords = unusedWords.length > 0 ? unusedWords : categoryWords;
    // Anti-repetición de últimas palabras también en selección normal
    // (antes solo la aplicaba el Arquitecto): se excluyen las civ de
    // lastWords si queda alternativa; si no, se relaja.
    // Palabras que el Arquitecto vio y no eligió la ronda anterior:
    // fuera esta ronda si la categoría ofrece alternativa (si es una
    // categoría propia mínima y todas están en exclusión, se relaja
    // antes que quedarse sin palabra).
    const cooldownWords = new Set(history.architectCooldownWords || []);
    const notCooldown = availableWords.filter(w => !cooldownWords.has(w.civ));
    if (notCooldown.length > 0) availableWords = notCooldown;
    const recentWords = new Set(history.lastWords || []);
    const notRecent = availableWords.filter(w => !recentWords.has(w.civ));
    if (notRecent.length > 0) availableWords = notRecent;

    // Dificultad: la categoría se elige como siempre (rotación,
    // explorador, favoritas y anti-repetición intactos) y el nivel
    // solo pondera qué palabra sale dentro de ella. Sin objetivo el
    // multiplicador es 1 y la distribución es idéntica a la de
    // siempre; con objetivo, ponderación suave (ver wordDifficulty)
    // que degrada sola si la categoría no tiene ese nivel.
    const difficultyLevels = classifyCategoryWords(
        categoryWords, globalHintFrequency(CATEGORIES_DATA)
    );
    const weightedPool = availableWords.map(w => {
        const globalUsage = globalWordUsageCount(
            history.globalWordUsage, chosenCategoryName, w.civ
        );
        return {
            word: w,
            weight: (1 / (globalUsage + 1)) * difficultyWeightMultiplier(
                settings?.difficultyTarget,
                difficultyLevels.get(w.civ)?.level ?? 'normal'
            ),
        };
    });
    const totalWordWeight = weightedPool.reduce((sum, item) => sum + item.weight, 0);
    let randomTicket = Math.random() * totalWordWeight;
    let selectedPair: CategoryData = weightedPool[0].word;
    for (const item of weightedPool) {
        randomTicket -= item.weight;
        if (randomTicket <= 0) {
            selectedPair = item.word;
            break;
        }
    }

    return {
        categoryName: chosenCategoryName,
        wordPair: selectedPair,
        telemetry: telemetry,
        rotationIndexAfter,
        explorerDeckAfter,
        wordDifficulty: difficultyLevels.get(selectedPair.civ) ??
            { level: 'normal', score: 0.5 },
    };
};

/**
 * Pistas reales de un par, sin placeholders inventados: las
 * categorías propias pueden tener 1 sola pista (o ninguna), y
 * Sifón/Prisma/Vanguardia/Oráculo deben degradar honestamente
 * en vez de mostrar «Pista Secundaria»/«RUIDO» como si fueran reales.
 */
export const realHints = (pair: CategoryData): string[] => {
    const hints = [...(pair.hints || [])];
    if (pair.hint && !hints.includes(pair.hint)) hints.push(pair.hint);
    // Sin duplicados (también tras recortar): una pista repetida en
    // el par salía dos veces en Oráculo/Sifón/Prisma/Vanguardia.
    return [...new Set(hints
        .map(h => h.trim())
        .filter(h => h.length > 0 && h !== 'Sin Pista' && h !== 'RUIDO'))];
};

export const generateSmartHint = (pair: CategoryData): string => {
    const hints = realHints(pair);
    if (hints.length > 0) {
        return hints[Math.floor(Math.random() * hints.length)];
    }
    return NO_CATEGORY_HINT;
};

/** Centinela de «esta categoría no tiene pistas» (categorías propias). */
export const NO_CATEGORY_HINT = 'Sin pista en esta categoría';

/**
 * Campo `word` del impostor para una pista única. La ausencia de
 * pista no se presenta como pista («PISTA: Sin pista en esta
 * categoría» en la carta y en resultados, auditoría externa): va
 * como estado explícito sin prefijo.
 */
export const impostorHintWord = (hint: string): string =>
    hint === NO_CATEGORY_HINT
        ? 'SIN PISTA EN ESTA CATEGORÍA'
        : `PISTA: ${hint}`;

/**
 * Hasta `count` pistas reales al azar, sin sesgo posicional del
 * catálogo: la tercera pista también puede salir. Lo usan
 * Vanguardia, Sobrecarga de Prisma y Sifón (estos dos últimos
 * tomaban siempre las dos primeras, en orden de catálogo).
 */
export const pickHints = (pair: CategoryData, count: number): string[] =>
    shuffleArray(realHints(pair)).slice(0, count);

export const generateVanguardHints = (pair: CategoryData): string => {
    const selected = pickHints(pair, 2);
    if (selected.length === 0) return impostorHintWord(NO_CATEGORY_HINT);
    if (selected.length === 1) return `PISTA: ${selected[0]}`;
    return `PISTAS: ${selected[0]} | ${selected[1]}`;
};
/**
 * Recorta la telemetría de selección para persistirla: guardar los
 * pesos y probabilidades de las 53 categorías en cada uno de los 100
 * matchLogs es el grueso del historial. Se conservan las 8 categorías
 * de mayor peso (y la elegida, si se conoce) con su probabilidad.
 */
export const MAX_TELEMETRY_CATEGORIES = 8;
export const trimCategorySelectionTelemetry = (
    telemetry: CategorySelectionTelemetry | undefined,
    chosenCategory?: string
): CategorySelectionTelemetry | undefined => {
    if (!telemetry) return undefined;
    const weights = telemetry.weights || {};
    const ranked = Object.keys(weights)
        .sort((a, b) => (weights[b] || 0) - (weights[a] || 0));
    const keep = new Set(ranked.slice(0, MAX_TELEMETRY_CATEGORIES));
    if (chosenCategory && chosenCategory in weights) keep.add(chosenCategory);
    const kept = ranked.filter(cat => keep.has(cat));
    return {
        candidateCategories: kept,
        weights: Object.fromEntries(kept.map(cat => [cat, weights[cat]])),
        finalProbabilities: Object.fromEntries(
            kept.map(cat => [cat, telemetry.finalProbabilities?.[cat] || 0])
        ),
        selectionReason: telemetry.selectionReason,
    };
};
