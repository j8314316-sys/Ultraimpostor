import React from 'react';
import { normalizeSearchText } from '../../utils/searchText';

export { normalizeSearchText };

/**
 * Búsqueda por palabras: cada palabra de la consulta debe aparecer
 * en el texto (sin acentos), en cualquier orden. «impostor pista»
 * encuentra textos con ambas aunque no vayan seguidas.
 */
export const matchesSearch = (text: string, query: string): boolean => {
    const tokens = normalizeSearchText(query.trim()).split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return true;
    const haystack = normalizeSearchText(text);
    return tokens.every(token => haystack.includes(token));
};

/**
 * Resalta coincidencias de cada palabra de la búsqueda ignorando
 * acentos: se busca sobre el texto normalizado pero se marca el
 * texto original.
 */
// Los textos del manual son estáticos: normalizar carácter a
// carácter en cada tecla costaba ~7 ms en escritorio (158 nodos)
// y plausiblemente 15-30 ms en el OnePlus. Caché por texto con
// tope; si se llena, se vacía entera (se repuebla al buscar).
const normalizedCache = new Map<string, { normalized: string; indexMap: number[] }>();

const normalizedWithMap = (text: string) => {
    const cached = normalizedCache.get(text);
    if (cached) return cached;
    let normalized = '';
    const indexMap: number[] = [];
    for (let i = 0; i < text.length; i++) {
        const piece = normalizeSearchText(text[i]);
        for (const ch of piece) {
            normalized += ch;
            indexMap.push(i);
        }
    }
    if (normalizedCache.size >= 512) normalizedCache.clear();
    const entry = { normalized, indexMap };
    normalizedCache.set(text, entry);
    return entry;
};

export const HighlightedText: React.FC<{ text: string; query?: string }> = ({ text, query }) => {
    const tokens = normalizeSearchText((query ?? '').trim())
        .split(/\s+/)
        .filter(token => token.length >= 2);
    if (tokens.length === 0) return <>{text}</>;

    // Mapa índice normalizado -> índice original (la descomposición NFD
    // puede cambiar longitudes, así que no se puede reutilizar el índice).
    const { normalized, indexMap } = normalizedWithMap(text);

    // Intervalos [inicio, fin) en el texto original, sin solapes.
    const ranges: Array<[number, number]> = [];
    for (const token of tokens) {
        let searchFrom = 0;
        for (;;) {
            const found = normalized.indexOf(token, searchFrom);
            if (found === -1) break;
            ranges.push([indexMap[found], indexMap[found + token.length - 1] + 1]);
            searchFrom = found + token.length;
        }
    }
    if (ranges.length === 0) return <>{text}</>;
    ranges.sort((a, b) => a[0] - b[0]);

    const parts: React.ReactNode[] = [];
    let cursor = 0;
    for (const [start, end] of ranges) {
        if (end <= cursor) continue;
        const from = Math.max(start, cursor);
        if (from > cursor) parts.push(text.slice(cursor, from));
        parts.push(
            <mark key={`${from}-${end}`} className="rounded px-0.5 font-bold" style={{ backgroundColor: '#fde047', color: '#713f12' }}>
                {text.slice(from, end)}
            </mark>
        );
        cursor = end;
    }
    if (cursor < text.length) parts.push(text.slice(cursor));
    return <>{parts}</>;
};
