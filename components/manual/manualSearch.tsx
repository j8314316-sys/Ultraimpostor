import React from 'react';

/** Normaliza para buscar sin acentos ni mayúsculas («oraculo» encuentra «Oráculo»). */
export const normalizeSearchText = (text: string): string =>
    text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const matchesSearch = (text: string, query: string): boolean =>
    normalizeSearchText(text).includes(normalizeSearchText(query.trim()));

/**
 * Resalta coincidencias de la búsqueda ignorando acentos: se busca sobre
 * el texto normalizado pero se marca el texto original.
 */
export const HighlightedText: React.FC<{ text: string; query?: string }> = ({ text, query }) => {
    const needle = normalizeSearchText((query ?? '').trim());
    if (needle.length < 2) return <>{text}</>;

    // Mapa índice normalizado -> índice original (la descomposición NFD
    // puede cambiar longitudes, así que no se puede reutilizar el índice).
    let normalized = '';
    const indexMap: number[] = [];
    for (let i = 0; i < text.length; i++) {
        const piece = normalizeSearchText(text[i]);
        for (const ch of piece) {
            normalized += ch;
            indexMap.push(i);
        }
    }

    const parts: React.ReactNode[] = [];
    let cursor = 0;
    let searchFrom = 0;
    for (;;) {
        const found = normalized.indexOf(needle, searchFrom);
        if (found === -1) break;
        const start = indexMap[found];
        const end = indexMap[found + needle.length - 1] + 1;
        if (start > cursor) parts.push(text.slice(cursor, start));
        parts.push(
            <mark key={`${start}-${end}`} className="bg-yellow-400/30 text-yellow-200 rounded px-0.5 font-bold">
                {text.slice(start, end)}
            </mark>
        );
        cursor = end;
        searchFrom = found + needle.length;
    }
    if (parts.length === 0) return <>{text}</>;
    if (cursor < text.length) parts.push(text.slice(cursor));
    return <>{parts}</>;
};
