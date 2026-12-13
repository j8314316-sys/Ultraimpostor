/** Normaliza para buscar sin acentos ni mayúsculas («oraculo» encuentra «Oráculo»). */
export const normalizeSearchText = (text: string): string =>
    text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const matchesSearchText = (text: string, query: string): boolean =>
    normalizeSearchText(text).includes(normalizeSearchText(query.trim()));
