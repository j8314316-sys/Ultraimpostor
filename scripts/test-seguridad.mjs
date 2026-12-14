#!/usr/bin/env node
/**
 * Seguridad, privacidad y deuda (bloque extra 5, mañana 2026-12-14):
 * - Sin sumideros XSS ni red saliente en el código fuente.
 * - Claves de jugador/palabra reservadas («__proto__», «constructor»)
 *   no pierden estadísticas ni heredan del prototipo.
 * - Controles/bidi fuera de nombres y categorías propias.
 * - CSV del historial sin inyección de fórmulas ni columnas rotas.
 * - La ronda confirmada sin descifrar no sale por el debug.
 * - Exportación de ajustes con lista blanca e importación acotada.
 */
import fs from 'node:fs';
import { importTs } from './ts-loader.mjs';

const identity = await importTs('utils/identity.ts');
const { getVault } = await importTs('utils/core/vault.ts');
const { getProgression, createNewProgression } =
    await importTs('utils/progression/storage.ts');
const persistence = await importTs('utils/persistence.ts');
const categories = await importTs('categories.ts');
const { buildHistoryCsv } = await importTs('utils/historyExport.ts');
const { validateUserCategory } = await importTs('utils/userCategories.ts');

let failures = 0;
const check = (name, cond, detail = '') => {
    console.log(`  ${cond ? 'OK  ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!cond) failures++;
};
const read = rel => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

console.log('== SEGURIDAD Y PRIVACIDAD ==');

// --- Barrido de sumideros y red sobre todo el fuente ---
{
    const { execSync } = await import('node:child_process');
    const files = execSync('git ls-files', { encoding: 'utf8' })
        .split('\n')
        .filter(f => /\.(ts|tsx|html|css)$/.test(f) && !f.startsWith('scripts/'));
    const sinks = /dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|srcDoc/;
    const network = /fetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|navigator\.share|readText\(|https?:\/\//;
    const offenders = files.filter(f => {
        // El xmlns de los SVG data-URI no es una petición de red.
        const text = read(f).replaceAll('http://www.w3.org/2000/svg', '');
        return sinks.test(text) || network.test(text);
    });
    check('sin sumideros XSS ni red/URLs externas en el fuente',
        offenders.length === 0, offenders.join(', '));
}

// --- Claves reservadas ---
{
    const record = {};
    identity.setOwnProperty(record, '__proto__', { sesiones: 3 });
    check('setOwnProperty guarda «__proto__» como clave propia',
        Object.prototype.hasOwnProperty.call(record, '__proto__') &&
        JSON.stringify(record).includes('"__proto__"') &&
        record.sesiones === undefined);
    check('ownValue no hereda «constructor»/«__proto__»',
        identity.ownValue({}, 'constructor') === undefined &&
        identity.ownValue({}, '__proto__') === undefined &&
        identity.ownValue(record, '__proto__').sesiones === 3);
    check('getVault/getProgression con nombre reservado crean de cero',
        getVault('constructor', {}).metrics.totalSessions === 0 &&
        getVault('__proto__', {}).uid === '__proto__' &&
        getProgression('constructor', {}).xp === 0);
    const history = persistence.sanitizeHistory({
        playerStats: JSON.parse('{"__proto__":{"metrics":{"totalSessions":7}},"constructor":{"metrics":{"totalSessions":2}}}'),
        globalWordUsage: JSON.parse('{"__proto__":5,"animales|Perro":3}'),
    });
    check('historial saneado conserva stats y uso de claves reservadas',
        identity.ownValue(history.playerStats, '__proto__')?.metrics.totalSessions === 7 &&
        identity.ownValue(history.playerStats, 'constructor')?.metrics.totalSessions === 2 &&
        identity.ownValue(history.globalWordUsage, '__proto__') === 5);
    const progressions = persistence.sanitizeProgressions(
        JSON.parse('{"__proto__":{"xp":10,"totalXpAllTime":10,"lastSeenAt":1}}'),
        createNewProgression
    );
    check('progresión saneada conserva la clave «__proto__»',
        identity.ownValue(progressions, '__proto__')?.xp === 10);
    check('categoryDisplayName no hereda del prototipo',
        categories.categoryDisplayName('constructor') === 'constructor' &&
        categories.categoryDisplayName('__proto__') === '__proto__' &&
        categories.categoryPairCount('constructor') === 0);
}

// --- Controles de texto y lista blanca de jugadores ---
{
    check('stripTextControls retira bidi/controles y conserva ZWJ',
        identity.stripTextControls('Ana\u202Eal revés\u0007') === 'Anaal revés' &&
        identity.stripTextControls('👨\u200D👩') === '👨\u200D👩');
    const players = identity.sanitizePlayerList([
        { id: 'a', name: 'Ana\u202E', word: 'Perro', role: 'Impostor', avatarIdx: 2 },
        { id: 'b', name: 'Luis', profileId: 'p1', extra: { x: 1 } },
    ]);
    check('sanitizePlayerList: lista blanca y nombre sin bidi',
        players.length === 2 &&
        players[0].name === 'Ana' && !('word' in players[0]) &&
        !('role' in players[0]) && !('extra' in players[1]));
    const validation = validateUserCategory(
        { name: 'Mi\u202E categoría', pairs: [{ civ: 'Pe\u0007rro', imp: 'Lobo', hints: ['Animal'] }] },
        { canonicalNames: [], existing: [] }
    );
    check('categoría propia sin controles/bidi al validar',
        validation.value?.name === 'Mi categoría' &&
        validation.value?.pairs[0].civ === 'Perro');
}

// --- CSV del historial ---
{
    const csv = buildHistoryCsv([{
        round: 3, word: '=2+2', category: 'Mi, categoría',
        impostors: ['Ana "la mala"', '@Luis'], timestamp: 1700000000000,
    }]);
    check('CSV entrecomilla, escapa comillas y neutraliza fórmulas',
        csv.includes(`"'=2+2"`) &&
        csv.includes('"Mi, categoría"') &&
        csv.includes('"Ana ""la mala"", @Luis"') &&
        csv.includes(new Date(1700000000000).toISOString()));
}

// --- Guardas estáticas del bloque ---
{
    const app = read('App.tsx');
    const debug = read('components/DebugConsole.tsx');
    check('debug excluye la ronda sin descifrar (telemetría y exportaciones)',
        app.includes('excludeRoundId={nightSummaryExcludeRoundId}') &&
        app.includes('log.id !== nightSummaryExcludeRoundId') &&
        debug.includes('log.id !== excludeRoundId') &&
        debug.includes('record.id !== excludeRoundId') &&
        debug.includes('buildHistoryCsv(data.matchLogs)'));
    check('importación debug con tope de tamaño en archivo y en App',
        debug.includes('file.size > 5_000_000') &&
        app.includes('stateStr.length > 5_000_000'));
    const system = read('components/settings/SystemSection.tsx');
    check('ajustes: exportación con lista blanca e importación acotada',
        !system.includes('settings: gameState.settings') &&
        system.includes('text.length > 512_000') &&
        system.includes('Math.min(120, Math.max(1, m.displayTime))') &&
        !system.includes('settings.memoryModeConfig = memory'));
    const setup = read('components/views/SetupView.tsx');
    check('selector de foco con CSS.escape',
        setup.includes('CSS.escape(playerId)'));
    const prisma = read('utils/protocols/prisma.ts');
    const sifon = read('utils/protocols/sifon.ts');
    check('logs de protocolo sin IDs de jugador',
        !prisma.includes('gameData:\', prismaData') &&
        !sifon.includes('gameData:\', sifonData'));
    const pkg = JSON.parse(read('package.json'));
    check('sin dependencias de red/analítica en package.json',
        !Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
            .some(name => /analytics|gtag|sentry|firebase|supabase/i.test(name)));
}

if (failures > 0) {
    console.error(`\n${failures} comprobación(es) de seguridad fallaron`);
    process.exit(1);
}
console.log('  Seguridad y privacidad: todo en verde');
