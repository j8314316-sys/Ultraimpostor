/**
 * Exportación del historial (consola debug): CSV seguro para hojas de
 * cálculo. Los campos vienen de texto del usuario (palabras y
 * categorías propias, nombres de jugador): sin entrecomillar, una
 * coma rompía las columnas y un valor que empieza por `=`, `+`, `-`
 * o `@` se ejecutaba como fórmula al abrirlo en Excel/Sheets
 * (inyección CSV). Se entrecomilla todo, se duplican las comillas
 * internas y los inicios de fórmula se neutralizan con un apóstrofo.
 */
import { MatchLog } from '../types';

const csvField = (value: string): string => {
    const neutralized = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return `"${neutralized.replace(/"/g, '""')}"`;
};

export const buildHistoryCsv = (logs: MatchLog[]): string => {
    const lines = ['Ronda,Palabra,Categoría,Impostores,Fecha'];
    for (const log of logs) {
        lines.push([
            csvField(String(log.round || '?')),
            csvField(log.word),
            csvField(log.category),
            csvField(log.impostors.join(', ')),
            csvField(new Date(log.timestamp).toISOString()),
        ].join(','));
    }
    return lines.join('\n') + '\n';
};
