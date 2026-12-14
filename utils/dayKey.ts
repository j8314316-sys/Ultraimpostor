/**
 * Día natural local del dispositivo (YYYY-MM-DD).
 * Vive fuera de utils/progression/engine.ts para que el hook de
 * progresión no arrastre el motor (medallas/trofeos/coleccionables)
 * al chunk de arranque: el motor se importa dinámicamente al llegar
 * a resultados (bloque 3, 2026-12-14).
 */
export function localDayKey(now = Date.now()): string {
    const d = new Date(now);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
