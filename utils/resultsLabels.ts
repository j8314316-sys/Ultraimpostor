/**
 * Etiqueta de la «pista» del impostor en resultados.
 *
 * El campo `word` del impostor no siempre es una pista: Eclipse y
 * Sifón-Silencio dejan el marcador «MODO FANTASMA — SIN PISTAS» y un
 * impostor sifonado lleva «Tu compañero impostor X te ha robado la
 * pista». Anteponer «Pista: » a eso mentía («Pista: MODO FANTASMA —
 * SIN PISTAS»). Aquí se clasifica antes de etiquetar.
 */
export function impostorHintLabel(word: string | undefined | null): string {
    const text = (word || '').trim();
    if (!text || text.startsWith('ERES')) return 'Impostor sin pista';
    // Debate restaurado tras recargar: la pista vista no se persiste
    // (solo datos neutros), así que no se inventa ni se dice que no
    // hubiera pista.
    if (/^PISTA NO RECUPERADA/i.test(text)) return 'Pista no recuperada tras recargar';
    if (/^MODO FANTASMA/i.test(text)) return 'Modo fantasma — sin pistas';
    if (/sin pista en esta categoría/i.test(text)) return 'Sin pista en esta categoría';
    if (/te ha robado la pista/i.test(text)) return text;
    return `Pista: ${text.replace(/^PISTAS?:\s*/i, '')}`;
}
