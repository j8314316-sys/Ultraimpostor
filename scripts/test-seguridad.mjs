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
 * - Cabeceras/CSP de Vercel (vercel.json) sincronizadas con el
 *   script inline de primer pintado de index.html: si ese script
 *   cambia sin actualizar el hash, falla este test y no la app
 *   en la mesa. Ver docs/CSP-VERCEL.md.
 */
import fs from 'node:fs';
import { importTs } from './ts-loader.mjs';

const identity = await importTs('utils/identity.ts');
const { getVault } = await importTs('utils/core/vault.ts');
const { getProgression, createNewProgression } =
    await importTs('utils/progression/storage.ts');
const persistence = await importTs('utils/persistence.ts');
const categories = await importTs('categories.ts');
const { buildHistoryCsv, historyWithoutRound } = await importTs('utils/historyExport.ts');
const { validateUserCategory } = await importTs('utils/userCategories.ts');
const preview = await importTs('utils/historyPreview.ts');
const debateRestore = await importTs('utils/debateRestore.ts');
const { generateGameData } = await importTs('utils/gameLogic.ts');
const { confirmRound } = await importTs('utils/roundTransaction.ts');
// Catálogo diferido: el escenario de vista previa genera una ronda real.
await categories.loadCategoryCatalog();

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
    // Timestamp importado fuera de rango: fecha vacía, no excepción.
    const csvBadDate = buildHistoryCsv([{
        round: 1, word: 'Perro', category: 'Animales',
        impostors: ['Ana'], timestamp: 1e20,
    }]);
    check('CSV con timestamp imposible no lanza', csvBadDate.includes('"Perro"'));
}

// --- Exportación sin la ronda sin descifrar: derivados podados ---
{
    const vault = (roleSequence, partners = [], metrics = {}) => ({
        metrics, categoryDNA: { animales: { timesAsImpostor: 1, lastTimeAsImpostor: 999, affinityScore: 1 } },
        sequenceAnalytics: { roleSequence, lastImpostorPartners: partners, averageWaitTime: 0 },
    });
    const history = {
        roundCounter: 2, lastWords: ['Perro', 'Pizza'], lastCategories: ['animales', 'comida'],
        globalWordUsage: { 'animales|Perro': 1, 'comida|Pizza': 2 },
        categoryExhaustion: { animales: { usedWords: ['Perro', 'Gato'], totalWords: 10, lastReset: 0, cycleCount: 0 } },
        playerStats: {
            ana: vault([true, false], ['luis'], { totalSessions: 2, impostorRatio: 0.5, civilStreak: 0, quarantineRounds: 1 }),
            luis: vault([false, true], [], { totalSessions: 2, impostorRatio: 0.5, civilStreak: 1, quarantineRounds: 0 }),
            bea: vault([false]),
        },
        pastImpostorIds: ['ana', 'bea'],
        matchLogs: [
            { id: 'r2', round: 2, word: 'Perro', category: 'Animales', categoryId: 'animales',
              impostors: ['Ana'], civilians: ['Luis'], isTroll: false, timestamp: 2 },
            { id: 'r1', round: 1, word: 'Pizza', category: 'Comida', categoryId: 'comida',
              impostors: ['Bea'], civilians: ['Ana', 'Luis'], isTroll: false, timestamp: 1 },
        ],
        nightRounds: [{ id: 'r2', word: 'Perro' }, { id: 'r1', word: 'Pizza' }],
    };
    const exported = historyWithoutRound(history, 'r2');
    const serialized = JSON.stringify(exported);
    check('exportar sin descifrar: ni palabra ni derivados de la ronda',
        !serialized.includes('Perro') &&
        exported.matchLogs.length === 1 && exported.nightRounds.length === 1 &&
        exported.lastWords[0] === 'Pizza' &&
        exported.pastImpostorIds.join() === 'bea' &&
        exported.playerStats.ana.sequenceAnalytics.roleSequence.join() === 'false' &&
        exported.playerStats.ana.sequenceAnalytics.lastImpostorPartners.length === 0 &&
        exported.playerStats.ana.categoryDNA.animales.timesAsImpostor === 0 &&
        exported.playerStats.luis.sequenceAnalytics.roleSequence.join() === 'true' &&
        exported.playerStats.bea.sequenceAnalytics.roleSequence.join() === 'false');
    check('exportar sin descifrar: el historial real no se toca',
        history.lastWords[0] === 'Perro' && history.pastImpostorIds[0] === 'ana' &&
        history.playerStats.ana.sequenceAnalytics.roleSequence.length === 2);
    check('exportar sin descifrar: métricas revertidas, sin cuarentena del impostor',
        exported.roundCounter === 1 &&
        exported.playerStats.ana.metrics.totalSessions === 1 &&
        exported.playerStats.ana.metrics.impostorRatio === 0 &&
        exported.playerStats.ana.metrics.civilStreak === 1 &&
        exported.playerStats.ana.metrics.quarantineRounds === 0 &&
        exported.playerStats.luis.metrics.totalSessions === 1 &&
        exported.playerStats.luis.metrics.impostorRatio === 1 &&
        exported.playerStats.luis.metrics.civilStreak === 0);
    check('sin ronda que excluir: historial intacto',
        historyWithoutRound(history, null).matchLogs.length === 2);
}

// --- Vista previa histórica: confirmar sin descifrar no delata ---
{
    const players = ['Ana', 'Luis', 'Marta', 'Pablo']
        .map((name, i) => ({ id: `p${i}`, name, avatarIdx: i }));
    const config = (history, extra = {}) => ({
        players, impostorCount: 2, useHintMode: true, useTrollMode: false,
        useArchitectMode: false, useOracleMode: false, useVanguardiaMode: false,
        useNexusMode: false, useRenunciaMode: false, useMagistradoMode: false,
        useSifonMode: false, usePrismaMode: false, usePrismaLiteMode: false,
        selectedCats: [], history,
        memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5 },
        categorySettings: { repetitionAvoidance: 'medium', rareBoost: false, favorites: [] },
        ...extra,
    });
    const stateLike = (history, partySessionRounds = 5) => ({
        history,
        partyState: { sessionPartyRounds: partySessionRounds, isHydrationLocked: true },
    });

    // Escenario reproducido en la revisión: primera ronda, Ana y
    // Luis impostores. El historial real los distingue; la foto no.
    const before = persistence.emptyHistory();
    const generated = generateGameData(config(before, {
        debugOverrides: { forceImpostorIds: ['p0', 'p1'] },
    }));
    const sealed = preview.createSealedRoundPreview(
        generated.pendingRound.id, before, 4,
        { ana: { ...createNewProgression('ana'), xp: 10 } }
    );
    const confirmed = confirmRound(before, generated.pendingRound, {
        gameData: generated.players,
    });
    const real = confirmed.history;
    const visible = preview.applySealedPreview(stateLike(real), sealed);
    const metric = (history, uid, key) =>
        history.playerStats[uid]?.metrics[key];
    check('escenario: el historial real sí distingue impostores de civiles',
        metric(real, 'ana', 'totalSessions') === 1 &&
        metric(real, 'ana', 'impostorRatio') === 1 &&
        metric(real, 'ana', 'civilStreak') === 0 &&
        metric(real, 'ana', 'quarantineRounds') === 1 &&
        metric(real, 'marta', 'impostorRatio') === 0 &&
        metric(real, 'marta', 'civilStreak') === 1 &&
        metric(real, 'marta', 'quarantineRounds') === 0);
    check('vista previa: setup/Centinela/estadísticas ven el estado anterior exacto',
        JSON.stringify(visible.history) === JSON.stringify(before) &&
        visible.history.roundCounter === 0 &&
        visible.history.matchLogs.length === 0 &&
        Object.keys(visible.history.playerStats).length === 0 &&
        visible.partyState.sessionPartyRounds === 4 &&
        visible.partyState.isHydrationLocked === true);
    const exported = historyWithoutRound(visible.history, sealed.roundId);
    check('vista previa: la exportación no lleva palabra ni derivados de la ronda',
        !JSON.stringify(exported).includes(generated.pendingRound.wordPair.civ) &&
        exported.roundCounter === 0 && exported.matchLogs.length === 0);
    check('vista previa: la progresión visible es la anterior a evaluar',
        sealed.progressions.ana.xp === 10);

    // Troll: el real sube el contador sin sesiones; la foto no
    // enseña ni el incremento ni su ausencia diferencial.
    const trollBefore = persistence.emptyHistory();
    const trollGen = generateGameData(config(trollBefore, {
        useTrollMode: true,
        debugOverrides: { forceTroll: 'espejo_total' },
    }));
    const trollSealed = preview.createSealedRoundPreview(
        trollGen.pendingRound.id, trollBefore, 0, {});
    const trollConfirmed = confirmRound(trollBefore, trollGen.pendingRound, {
        gameData: trollGen.players,
    });
    const trollVisible = preview.applySealedPreview(
        stateLike(trollConfirmed.history, 1), trollSealed);
    check('vista previa Troll: ni contador ni ausencia de sesiones delatan el evento',
        trollConfirmed.history.roundCounter === 1 &&
        trollVisible.history.roundCounter === 0 &&
        JSON.stringify(trollVisible.history) === JSON.stringify(trollBefore));

    // Recarga: la foto saneada desde disco sigue mandando si es la
    // última confirmada; importar/resetear/otra ronda la invalidan.
    const restored = preview.sanitizeSealedRoundPreview(
        JSON.parse(JSON.stringify(sealed)));
    check('vista previa: sobrevive a recarga (saneado) y sigue vigente',
        restored?.roundId === sealed.roundId &&
        preview.isSealedPreviewCurrent(restored, real) &&
        preview.visibleHistory(real, restored).roundCounter === 0);
    const resetHistory = { ...real, playerStats: {}, matchLogs: [] };
    const otherHistory = {
        ...real,
        matchLogs: [{ ...real.matchLogs[0], id: 'otra-ronda' }],
        confirmedRoundIds: [...real.confirmedRoundIds, 'otra-ronda'],
    };
    check('vista previa: reset, importación u otra ronda la dejan obsoleta',
        !preview.isSealedPreviewCurrent(restored, resetHistory) &&
        !preview.isSealedPreviewCurrent(restored, otherHistory) &&
        preview.applySealedPreview(stateLike(resetHistory), restored).history === resetHistory);
    check('vista previa: foto corrupta se descarta sin romper',
        preview.sanitizeSealedRoundPreview(null) === null &&
        preview.sanitizeSealedRoundPreview({ roundId: 3 }) === null &&
        preview.sanitizeSealedRoundPreview({ roundId: 'x' }) === null);

    // Lote A: recargar en debate restaura la pantalla neutra desde
    // una copia SIN palabra ni roles (lista blanca: ni un almacén
    // manipulado cuela secretos), descifrar reconstruye desde el
    // log ya guardado y salir sin descifrar deja la foto intacta.
    {
        const realSealed = { ...real, sealedRoundId: generated.pendingRound.id };
        const now = Date.now();
        const debate = debateRestore.sanitizeNeutralDebate({
            roundId: generated.pendingRound.id,
            startingPlayer: generated.designatedStarter,
            players,
            impostorCount: 2,
            clock: { accumulatedSeconds: 90, startedAt: now - 30_000, manuallyPaused: false },
            displaySettings: { hintMode: true, partyMode: false, word: 'secreto' },
            partySessionRounds: 0,
            hydrationLocked: false,
            createdAt: now - 120_000,
            // Campos prohibidos que un almacén manipulado intentara colar:
            word: generated.pendingRound.wordPair.civ,
            impostors: ['Ana', 'Luis'],
            gameData: generated.players,
        }, now);
        const debateJson = JSON.stringify(debate);
        check('debate neutro: copia sin palabra, impostores ni roles',
            !!debate &&
            !debateJson.includes(generated.pendingRound.wordPair.civ) &&
            !('word' in debate) && !('impostors' in debate) &&
            !('gameData' in debate) &&
            debate.players.every(p => !('isImp' in p) && !('word' in p)) &&
            debateRestore.debateClockSeconds(debate.clock, now) === 120);
        check('debate neutro: vigente solo sellado y como última confirmada',
            debateRestore.isNeutralDebateCurrent(debate, realSealed) &&
            !debateRestore.isNeutralDebateCurrent(debate, real) &&
            !debateRestore.isNeutralDebateCurrent(debate, otherHistory));
        const restoredData = debateRestore.buildRestoredDebateGameData(
            debate, realSealed.matchLogs[0]);
        check('debate neutro: descifrar tras recargar reconstruye palabra e impostores',
            restoredData?.filter(p => p.isImp).map(p => p.name).join() === 'Ana,Luis' &&
            restoredData.every(p => p.realWord === generated.pendingRound.wordPair.civ) &&
            restoredData.filter(p => p.isImp)
                .every(p => p.word === debateRestore.RESTORED_HINT_UNKNOWN) &&
            restoredData.every(p => p.viewTime === 0));
        check('debate neutro: salir sin descifrar no mueve estadísticas visibles',
            JSON.stringify(preview.applySealedPreview(stateLike(realSealed), sealed).history) ===
                JSON.stringify(before));
        const useGame = read('hooks/useGameState.ts');
        const progression = read('hooks/useProgression.ts');
        check('debate neutro: confirmar guarda, salir retira sin desellar, progresión no reevalúa',
            useGame.includes('saveNeutralDebate(debate)') &&
            useGame.includes('clearNeutralDebate();\n        setNeutralDebate(null);') &&
            progression.includes('if (!gameState.pendingRound || gameState.pendingRound.id !== matchLog.id) return;'));
    }

    // Diagnóstico: tamaños sensibles fuera siempre (presencia y
    // longitud delatarían la ronda sellada).
    const { storageSizes } = await importTs('utils/debugDiagnostics.ts');
    const fakeStorage = {
        length: 5,
        key: i => ['impostor_game_history_v2', 'impostor_sealed_round_preview_v1',
            'impostor_game_history_v2.corrupt-1', 'impostor_onboarding_v1',
            'impostor_theme_v1'][i],
        getItem: () => 'x'.repeat(10),
    };
    const sizes = storageSizes(fakeStorage);
    check('diagnóstico: tamaños de historial/foto/ronda/onboarding omitidos siempre',
        Object.keys(sizes).join() === 'impostor_theme_v1');
}

// --- Guardas estáticas del bloque ---
{
    const app = read('App.tsx');
    const debug = read('components/DebugConsole.tsx');
    check('debug excluye la ronda sin descifrar (telemetría y exportaciones)',
        app.includes('excludeRoundId={nightSummaryExcludeRoundId}') &&
        debug.includes('log.id !== excludeRoundId') &&
        debug.includes('historyWithoutRound(gameState.history, excludeRoundId)') &&
        debug.includes('buildHistoryCsv(data.matchLogs)'));
    const gameHook = read('hooks/useGameState.ts');
    const progressionHook = read('hooks/useProgression.ts');
    const statsSection = read('components/settings/StatsSection.tsx');
    check('vista previa: sellar solo al confirmar de verdad y desellar al descifrar/empezar otra',
        gameHook.includes('!result.alreadyConfirmed && result.log?.id === pending.id') &&
        gameHook.includes('saveSealedRoundPreview(preview)') &&
        gameHook.includes('clearSealedPreview();') &&
        app.includes('actions.clearSealedPreview(') &&
        app.includes('gameState={visibleGameState}') &&
        app.includes('temporaryBlacklist={visibleGameState.history.temporaryBlacklist}') &&
        // Fiesta lee la foto sellada; solo el contador de sesión
        // real la acompaña (no deriva de roles, como la pausa).
        app.includes('usePartyPrompts(') && app.includes('visibleGameState,') &&
        app.includes('gameState.partyState.sessionPartyRounds,'));
    check('vista previa: progresión adjunta antes de evaluar y estadísticas sin leer disco',
        progressionHook.indexOf('attachSealedProgressions?.(matchLog.id') <
            progressionHook.indexOf('evaluateProgression(') &&
        !statsSection.includes('loadAllProgressions') &&
        statsSection.includes('visibleProgressions'));
    check('importación debug con tope de tamaño en archivo y en App',
        debug.includes('file.size > 5_000_000') &&
        app.includes('stateStr.length > 5_000_000'));
    const system = read('components/settings/SystemSection.tsx');
    check('ajustes: exportación con lista blanca e importación acotada',
        !system.includes('settings: gameState.settings') &&
        system.includes('text.length > 512_000') &&
        system.includes('Math.min(120, Math.max(1, m.displayTime))') &&
        !system.includes('settings.memoryModeConfig = memory'));
    // En modo ligero «Siempre» la copia incluye el snapshot de
    // sub-ajustes originales y al importar se restaura validado;
    // un reemplazo completo no pisa el snapshot existente si se
    // sigue en «Siempre» (los campos ya vienen aligerados).
    const gameStateHook = read('hooks/useGameState.ts');
    check('ajustes: snapshot ligero viaja en la copia y no se pisa al importar',
        system.includes('perfSnapshot ? { perfSnapshot }') &&
        system.includes('sanitizePerfSnapshot(envelope.perfSnapshot)') &&
        system.includes('savePerfSnapshot(parsed.perfSnapshot)') &&
        gameStateHook.includes('const keepExisting = nextPreference'));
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

// --- Secreto en segundo plano (noche 2026-12-14) ---
// Las tres cartas se tapan/pausan si la app pasa a segundo plano;
// ninguna debe quedar revelada en la miniatura de recientes.
{
    const hook = read('hooks/useAutoHide.ts');
    check('auto-ocultado escucha visibilitychange, pagehide y blur',
        hook.includes("addEventListener('visibilitychange'") &&
        hook.includes("addEventListener('pagehide'") &&
        hook.includes("addEventListener('blur'") &&
        hook.includes('document.hidden'));
    const swipe = read('components/SwipeRevealCard.tsx');
    check('carta swipe se tapa en segundo plano sin avanzar (tambien en transmision/salida)',
        swipe.includes('useAutoHideOnBackground(') &&
        swipe.includes('isRevealed || isDragging') &&
        swipe.includes('if (isExiting || isTransmitting) { setIsRevealed(false); return; }'));
    const identity = read('components/IdentityCard.tsx');
    check('carta hold se tapa en segundo plano (Oráculo y teclado incluidos)',
        identity.includes('useAutoHideOnBackground(isHolding || roleOpen, coverOnBackground)') &&
        identity.includes('onRevealHide?.()'));
    const memory = read('components/MemoryRevealCard.tsx');
    check('memoria se pausa y oculta palabras en segundo plano',
        memory.includes('useAutoHideOnBackground(step === \'reveal\' || isHolding') &&
        memory.includes(') : paused ? (') &&
        memory.includes('remainingMsRef'));
    const revealing = read('components/views/RevealingView.tsx');
    check('decisiones de protocolo vuelven a la puerta en segundo plano',
        revealing.includes('useAutoHideOnBackground(') &&
        revealing.includes('setDecisionOpen(false); setDecisionHidden(true)'));
    const oracle = read('components/views/OracleSelectionView.tsx');
    check('fase previa del Oráculo cierra su puerta en segundo plano',
        oracle.includes('useAutoHideOnBackground(gateOpen || isHoldingGate') &&
        oracle.includes('setGateOpen(false)'));
}

// --- Topes del historial importado/cargado (noche 2026-12-14) ---
{
    const playerStats = {};
    for (let i = 0; i < 20000; i++) {
        playerStats['jugador' + i] = { metrics: { totalSessions: i } };
    }
    const h = persistence.sanitizeHistory({ playerStats });
    const keys = Object.keys(h.playerStats);
    check('playerStats acotado a 500 vaults al sanear',
        keys.length === persistence.MAX_PLAYER_STATS &&
        h.playerStats.jugador19999?.metrics.totalSessions === 19999 &&
        !('jugador0' in h.playerStats),
        `${keys.length} vaults`);
    check('poda de cuota recorta playerStats (250/100) y no en nivel 1',
        Object.keys(persistence.pruneHistoryForQuota(h, 1).playerStats).length === 500 &&
        Object.keys(persistence.pruneHistoryForQuota(h, 2).playerStats).length === 250 &&
        Object.keys(persistence.pruneHistoryForQuota(h, 3).playerStats).length === 100);
    const longKey = persistence.sanitizeHistory({
        playerStats: { ['n'.repeat(5000)]: { metrics: { totalSessions: 3 } } },
    });
    check('clave de vault truncada a 80 grafemas',
        Object.keys(longKey.playerStats).every(k => [...k].length <= 80));
}
{
    const log = {
        id: 'r'.repeat(500), timestamp: 1, round: 7, category: 'Animales',
        word: 'p'.repeat(5000), impostors: ['i'.repeat(500)], civilians: ['Luis'],
        isTroll: false, trollScenario: 'inventado', paranoiaLevel: 10,
        breakProtocol: null, architect: null, protocols: ['nexus'],
        winner: 'civilians', relleno: 'x'.repeat(40000),
        renunciaDecision: 'accept', oracleHint: 'pista legítima',
        sifonVictims: ['Ana'], prismaExposureCount: 99,
        telemetry: [{ playerId: 'p1', playerName: 'n'.repeat(5000), baseWeight: 2,
            paranoiaAdjustment: 0, synergyPenalty: 0, finalWeight: 2,
            probabilityPercent: 50, extra: 'y'.repeat(5000) }],
    };
    const [clean] = persistence.sanitizeHistory({ matchLogs: [log] }).matchLogs;
    check('matchLog con lista blanca: extras y winner fuera, legítimos dentro',
        !('relleno' in clean) && !('winner' in clean) &&
        clean.renunciaDecision === 'accept' &&
        clean.oracleHint === 'pista legítima' &&
        clean.sifonVictims?.[0] === 'Ana' && clean.protocols[0] === 'nexus');
    check('matchLog: cadenas y rangos acotados, enum inventado a null',
        [...clean.id].length === 128 && [...clean.word].length === 120 &&
        [...clean.impostors[0]].length === 80 &&
        clean.trollScenario === null && clean.prismaExposureCount === 20 &&
        !('extra' in clean.telemetry[0]) &&
        [...clean.telemetry[0].playerName].length === 80);
    const night = persistence.sanitizeHistory({
        nightRounds: [
            { id: 'a'.repeat(200) + '1', word: 'w'.repeat(500), impostors: ['Ana'] },
            { id: 'a'.repeat(200) + '2', word: 'Casa', impostors: ['Luis'] },
        ],
        globalWordUsage: { ['k'.repeat(500)]: 5, 'animales|Perro': 3 },
        lastWords: ['w'.repeat(500)],
    });
    check('nightRounds acotado y sin duplicados tras truncar el id',
        night.nightRounds.length === 1 &&
        [...night.nightRounds[0].word].length === 120);
    check('globalWordUsage descarta claves imposibles y conserva las reales',
        night.globalWordUsage['animales|Perro'] === 3 &&
        Object.keys(night.globalWordUsage).length === 1 &&
        [...night.lastWords[0]].length === 120);
}

{
    // Exhaustión inflada sin catálogo cargado: el manifiesto acota.
    const fake = Array.from({ length: 800 }, (_, i) => 'falsa-' + i);
    const h = persistence.sanitizeHistory({
        categoryExhaustion: { animales: { usedWords: fake, totalWords: 99999 } },
    });
    check('categoryExhaustion acotada a las civs reales sin catálogo cargado',
        h.categoryExhaustion.animales.usedWords.length <= 102 &&
        h.categoryExhaustion.animales.totalWords === 102,
        `${h.categoryExhaustion.animales.usedWords.length} usadas`);
    const inflated = { categoryExhaustion: { animales: { usedWords: fake, totalWords: 102 } } };
    check('poda de cuota recorta la exhaustión (200 en nivel 2, fuera en 3)',
        persistence.pruneHistoryForQuota(inflated, 2)
            .categoryExhaustion.animales.usedWords.length === 200 &&
        Object.keys(persistence.pruneHistoryForQuota(inflated, 3)
            .categoryExhaustion).length === 0);
}

{
    // IDs/cadenas gigantes: regenerados o acotados, no re-guardados.
    const giant = 'x'.repeat(500000);
    const [player] = identity.sanitizePlayers([
        { id: giant, profileId: giant, name: 'Ana' },
    ]);
    const [profile] = persistence.sanitizeProfiles([
        { profileId: giant, name: 'Ana', statsKey: 'ana' },
    ]);
    const [preset] = persistence.sanitizeCategoryPresets([
        { id: giant, name: 'Mesa', categories: [] },
    ]);
    check('IDs gigantes regenerados en jugador, perfil y preset',
        player.id.length <= 128 && !player.profileId &&
        profile.profileId.length <= 128 && preset.id.length <= 128);
    const progs = persistence.sanitizeProgressions({
        ana: {
            supremoTitle: giant,
            xpLog: [{ round: 1, amount: 5, reason: giant, timestamp: 1 }],
            appliedRoundIds: [giant],
            counters: { protocolsSeenDistinct: [giant] },
        },
    }, createNewProgression);
    const ana = Object.values(progs)[0];
    check('progresión: título, motivo e IDs acotados al sanear',
        ana.supremoTitle.length <= 80 && ana.xpLog[0].reason.length <= 120 &&
        ana.appliedRoundIds.every(id => id.length <= 128) &&
        ana.counters.protocolsSeenDistinct.every(id => id.length <= 40));
}

// --- Centinela: forzados de un solo uso, siempre anunciados ---
// Antes los forzados quedaban armados para siempre y al cerrar la
// consola seguían afectando a partidas reales sin indicador, y la
// progresión contaba esas rondas como «sin trampa».
{
    const { armedDebugForces, hasArmedDebugForces, clearedDebugForces } =
        await importTs('utils/debugForces.ts');
    const armed = {
        isEnabled: false, forceTroll: 'espejo_total', forceArchitect: true,
        forceRenuncia: false, forceSifon: true, forcePrisma: false,
        forcePrismaLite: true, forceBreakProtocol: 'mirror',
        forceImpostorIds: ['p1', 'p2'], roundWasForced: false,
        easterEggUnlocked: true,
    };
    check('centinela: forzados armados se enumeran todos',
        armedDebugForces(armed).join() ===
            'troll:espejo_total,arquitecto,sifon,prisma-lite,ruptura:mirror,impostores:2' &&
        hasArmedDebugForces(armed));
    const cleared = clearedDebugForces(armed);
    check('centinela: limpiar desarma todo sin tocar consola ni easter egg',
        !hasArmedDebugForces(cleared) && cleared.forceImpostorIds.length === 0 &&
        cleared.easterEggUnlocked === true && armed.forceTroll === 'espejo_total');
    const hook = read('hooks/useGameState.ts');
    check('centinela: los forzados se consumen al generar la ronda',
        hook.includes('clearedDebugForces(prev.debugState)') &&
        hook.includes('roundWasForced: hasArmedDebugForces(prev.debugState)'));
    const setup = read('components/views/SetupView.tsx');
    check('centinela: indicador visible con forzados armados y consola cerrada',
        setup.includes('const centinelaVisible = gameState.debugState.isEnabled || armedForces.length > 0') &&
        (setup.match(/centinelaVisible &&/g) || []).length >= 4);
    const engine = read('utils/progression/engine.ts');
    check('centinela: ronda forzada cuenta como debug en progresión',
        engine.includes('gameState.debugState.isEnabled || !!gameState.debugState.roundWasForced'));
    const app = read('App.tsx');
    check('centinela: importar estado desarma también impostores forzados',
        app.includes('clearedDebugForces(prev.debugState)'));
    // Texto INFINITUM veraz: el ~2,5× es la asíntota de streakWeight
    // (Oráculo/receptor de Renuncia), no un tope del peso de impostor,
    // que crece logarítmicamente y se acota a 3,5× la mediana.
    const debugConsole = read('components/DebugConsole.tsx');
    check('centinela: texto de racha sin el falso tope ~2,5× del peso de impostor',
        !/Racha civil:<\/strong> sube el peso con rendimiento decreciente \(tope ~2,5×\)/.test(debugConsole) &&
        debugConsole.includes('sube el peso de impostor de forma logarítmica, sin tope propio') &&
        debugConsole.includes('se acota a 3,5× la mediana de la mesa') &&
        debugConsole.includes('El ~2,5× es solo para elegir Oráculo o receptor de Renuncia'));
}

// --- Diagnóstico Centinela: copiable sin filtrar el secreto ---
{
    const { buildDebugDiagnostics } = await importTs('utils/debugDiagnostics.ts');
    const state = {
        phase: 'setup', theme: 'luminous', impostorCount: 1,
        players: [{ id: 'p0', name: 'NombreSecretoAna' }, { id: 'p1', name: 'NombreSecretoLuis' }],
        gameData: [{ name: 'NombreSecretoAna', word: 'PalabraSecreta', isImp: true }],
        pendingRound: { wordPair: { civ: 'PalabraSecreta' } },
        settings: {
            hintMode: true, trollMode: false, partyMode: false, architectMode: false,
            oracleMode: false, vanguardiaMode: false, nexusMode: true, renunciaMode: false,
            protocolMagistrado: false, useSifonMode: false, usePrismaMode: true,
            usePrismaLiteMode: false, memoryModeConfig: { enabled: false },
            rotationMode: false, explorerMode: false, useTabbedLayout: false,
            revealMethod: 'hold', discreetRevealMode: true,
            performancePreference: 'auto', performanceMode: false, largeText: false,
            selectedCategories: ['animales', 'comida'],
        },
        history: { roundCounter: 7, paranoiaLevel: 30, coolingDownRounds: 0, matchLogs: [{}] },
        debugState: { isEnabled: true, forceTroll: null, forceArchitect: true, forceImpostorIds: ['p0'] },
    };
    const report = buildDebugDiagnostics(state, {
        now: new Date('2026-12-15T12:00:00Z'), viewportWidth: 412, viewportHeight: 915,
        devicePixelRatio: 2.625, userAgent: 'Brave Android',
        storageSizes: { impostor_theme_v1: 12 },
        serviceWorkerControlled: true, reducedMotion: false, online: true,
    });
    check('diagnóstico: sin palabra, impostores ni nombres; con entorno y forzados',
        !report.includes('PalabraSecreta') &&
        !report.includes('NombreSecreto') &&
        report.includes('412x915') && report.includes('arquitecto') &&
        report.includes('impostores:1') && report.includes('impostor_theme_v1: 12'));
}

// --- Cabeceras de seguridad / CSP en Vercel (vercel.json) ---
// La propuesta original del extra 5 (script-src 'self' a secas)
// bloqueaba el <script> inline de primer pintado de index.html
// (theme-color desde localStorage): un tema claro guardado
// arrancaría con la franja negra. Se autoriza ese único script
// por su hash sha256 exacto, sin 'unsafe-inline' en script-src.
// style-src sí lleva 'unsafe-inline': hay un <style> en index.html,
// <style> en 7 componentes y atributos style por toda la interfaz
// (temas dinámicos; no hasheables de forma estable).
// worker-src lleva blob: porque canvas-confetti crea su Worker
// desde un Blob; sin eso caería al hilo principal (tiene fallback,
// pero con tirones en el revelado). El SW va en 'self'.
{
    const { createHash } = await import('node:crypto');
    let vercel = null;
    try {
        vercel = JSON.parse(read('vercel.json'));
    } catch { /* el check de abajo lo reporta */ }
    const rule = vercel?.headers?.find(h => h.source === '/(.*)');
    const headers = Object.fromEntries(
        (rule?.headers ?? []).map(h => [h.key.toLowerCase(), h.value]));
    check('vercel.json válido con cabeceras para todas las rutas',
        !!rule && !!headers['content-security-policy']);

    const csp = headers['content-security-policy'] ?? '';
    const directives = Object.fromEntries(csp.split(';')
        .map(part => part.trim().split(/\s+/).filter(Boolean))
        .filter(tokens => tokens.length > 0)
        .map(([name, ...values]) => [name, values]));
    const has = (name, ...values) =>
        values.every(v => (directives[name] ?? []).includes(v));
    check('CSP: directivas clave restrictivas',
        has('default-src', "'none'") &&
        has('img-src', "'self'", 'data:') &&
        has('font-src', "'self'") &&
        has('connect-src', "'self'") &&
        has('worker-src', "'self'", 'blob:') &&
        has('manifest-src', "'self'") &&
        has('media-src', "'none'") &&
        has('object-src', "'none'") &&
        has('frame-src', "'none'") &&
        has('base-uri', "'none'") &&
        has('form-action', "'none'") &&
        has('frame-ancestors', "'none'"),
        csp);
    check("CSP: style-src 'self' 'unsafe-inline' (único unsafe-inline)",
        has('style-src', "'self'", "'unsafe-inline'") &&
        Object.entries(directives)
            .filter(([name]) => name !== 'style-src')
            .every(([, values]) => !values.includes("'unsafe-inline'")));
    check("CSP: sin 'unsafe-eval' en ninguna directiva",
        !csp.includes("'unsafe-eval'"));

    // El hash debe ser el del cuerpo exacto del único script
    // inline de index.html (Vite lo copia tal cual a dist; si un
    // día dejara de hacerlo, este check seguirá en verde pero el
    // arranque perdería el theme-color: revisar dist al tocarlo).
    const indexHtml = read('index.html');
    const inlineScripts = [...indexHtml.matchAll(
        /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
        .map(m => m[1]);
    const scriptSrc = directives['script-src'] ?? [];
    const hashTokens = scriptSrc.filter(v => v.startsWith("'sha256-"));
    const expectedHash = inlineScripts.length === 1
        ? `'sha256-${createHash('sha256')
            .update(inlineScripts[0], 'utf8').digest('base64')}'`
        : null;
    check('CSP: script-src autoriza el script inline por su hash exacto',
        inlineScripts.length === 1 &&
        scriptSrc.includes("'self'") &&
        hashTokens.length === 1 &&
        hashTokens[0] === expectedHash,
        `esperado ${expectedHash}, en vercel.json ${hashTokens[0] ?? '(ninguno)'}` +
        ' — si editaste el script de index.html, actualiza el hash en vercel.json');
    check("CSP: script-src sin 'unsafe-inline' ni 'unsafe-eval'",
        !scriptSrc.includes("'unsafe-inline'") &&
        !scriptSrc.includes("'unsafe-eval'"));

    const permissions = headers['permissions-policy'] ?? '';
    check('cabeceras: nosniff, no-referrer, DENY, COOP y CORP same-origin',
        headers['x-content-type-options'] === 'nosniff' &&
        headers['referrer-policy'] === 'no-referrer' &&
        headers['x-frame-options'] === 'DENY' &&
        headers['cross-origin-opener-policy'] === 'same-origin' &&
        headers['cross-origin-resource-policy'] === 'same-origin');
    check('Permissions-Policy: deja clipboard-write, wake-lock, batería, fullscreen y web-share',
        permissions.includes('clipboard-write=(self)') &&
        permissions.includes('screen-wake-lock=(self)') &&
        permissions.includes('battery=(self)') &&
        permissions.includes('fullscreen=(self)') &&
        permissions.includes('web-share=(self)'));
    check('Permissions-Policy: corta cámara, micro, ubicación y lectura de portapapeles',
        permissions.includes('camera=()') &&
        permissions.includes('microphone=()') &&
        permissions.includes('geolocation=()') &&
        permissions.includes('clipboard-read=()'));
}

// --- Segunda auditoría externa: guardado y borrado local ---
{
    // Fallo controlado de escritura: cuota en la clave de propias.
    const quotaStorage = {
        getItem: () => null,
        setItem: () => {
            const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e;
        },
        removeItem: () => {},
    };
    const failedSave = persistence.saveVersioned(
        'impostor_user_categories_v1', [], { storage: quotaStorage });
    check('categorías: guardado con cuota llena devuelve ok:false, no éxito',
        failedSave.ok === false);
    check('categorías: respaldo de descarte con cuota llena devuelve null',
        persistence.backupCorruptValue(
            quotaStorage, 'impostor_user_categories_v1', '{"x":1}') === null);

    const useGame = read('hooks/useGameState.ts');
    const panel = read('components/UserCategoriesPanel.tsx');
    check('categorías: upsert/importar/borrar comprueban el guardado y avisan de sesión',
        useGame.includes('const persisted = persistUserCategories(nextCategories)') &&
        useGame.includes('persisted = persistUserCategories(categories)') &&
        panel.includes('disponible en esta sesión') &&
        panel.includes('Importado solo en esta sesión') &&
        panel.includes('borrada en esta sesión'));
    check('categorías: sin respaldo del descarte no se reescribe el original',
        useGame.includes('pendingDroppedCategoriesRaw') &&
        useGame.includes('userCategoriesDroppedBackupFailed') &&
        read('App.tsx').includes('USER_CATEGORIES_DROPPED_UNBACKED_WARNING'));
    check('ronda en curso: borrado centralizado que respeta copia protegida',
        useGame.includes('const removeStoredInProgressRound') &&
        useGame.includes('inProgressCorruptBackupFailed') &&
        (useGame.match(/localStorage\.removeItem\(STORAGE_KEY_IN_PROGRESS\)/g) || []).length === 1);
    check('reanudar: descarte durante la carga del catálogo no resucita',
        useGame.includes('restoredRoundRef.current !== round'));
    check('PWA: la actualización espera a que acabe la generación',
        read('pwa.ts').includes('generationInFlight') &&
        useGame.includes("entrevelo:generation"));
    check('estado: la referencia se actualiza síncrona, fuera del actualizador',
        useGame.includes('stateRef.current = next;\n        setGameStateRaw(next);'));

    // Foto no guardada + historial guardado con marca: al recargar,
    // la presentación se redacta y no adelanta la revelación.
    const sealedHistory = persistence.sanitizeHistory({
        ...persistence.emptyHistory(),
        roundCounter: 1,
        sealedRoundId: 'ronda-sellada-1',
        matchLogs: [{
            id: 'ronda-sellada-1', roundNumber: 1, timestamp: 1,
            category: 'Animales', word: 'Perro',
            impostors: ['Ana'], civilians: ['Luis'],
        }],
        confirmedRoundIds: ['ronda-sellada-1'],
        playerStats: {
            ana: { metrics: { totalSessions: 1 } },
            luis: { metrics: { totalSessions: 1 } },
        },
    });
    check('sellado: la marca viaja dentro del historial saneado',
        sealedHistory.sealedRoundId === 'ronda-sellada-1');
    const emergency = preview.emergencySealedPreview(sealedHistory);
    const visibleNoPhoto = preview.visibleHistory(sealedHistory, null);
    check('sellado sin foto: visible redactado, sin log ni stats de la ronda',
        !!emergency && emergency.progressions &&
        Object.keys(emergency.progressions).length === 0 &&
        visibleNoPhoto.matchLogs.length === 0 &&
        Object.keys(visibleNoPhoto.playerStats).length === 0 &&
        visibleNoPhoto.roundCounter === 0 &&
        visibleNoPhoto.sealedRoundId === undefined);
    check('sellado: confirmar escribe la marca con el historial',
        useGame.includes('sealedRoundId: pending.id'));
    // Emergencia completa: progresión redactada y derivados del
    // tipo de ronda fuera (pistas Troll, contadores, tiempos).
    const trollSealed = persistence.sanitizeHistory({
        ...sealedHistory,
        usedTrollHints: ['pista troll secreta'],
        consecutiveNormalRounds: 0,
        lastTrollRound: 1,
        lastArchitectRound: 1,
        rotationIndex: 3,
        lastRoundDurations: [120],
        roundStartTime: 12345,
    });
    const emergencyTroll = preview.effectiveSealedPreview(trollSealed, null);
    check('sellado sin foto: progresión y derivados Troll redactados',
        !!emergencyTroll && emergencyTroll.roundId === 'ronda-sellada-1' &&
        Object.keys(emergencyTroll.progressions).length === 0 &&
        emergencyTroll.history.usedTrollHints.length === 0 &&
        emergencyTroll.history.lastTrollRound === 0 &&
        emergencyTroll.history.lastArchitectRound === 0 &&
        emergencyTroll.history.rotationIndex === 0 &&
        emergencyTroll.history.lastRoundDurations.length === 0 &&
        emergencyTroll.history.roundStartTime === undefined &&
        read('hooks/useProgression.ts').includes('effectiveSealedPreview(gameState.history, sealedPreview)') &&
        read('App.tsx').includes('effectiveSealedPreview(gameState.history, sealedPreview)'));
}


// --- Importar Estado: archivo equivocado no borra; historial suelto sí ---
{
    const parse = persistence.parseImportedGameState;
    check('importar {} / ajustes / categorías se rechaza sin tocar nada',
        parse({}) === null &&
        parse({ app: 'entrevelo', kind: 'settings', settings: {} }) === null &&
        parse({ app: 'entrevelo', kind: 'user-categories', categories: [] }) === null &&
        parse([]) === null && parse(null) === null && parse('x') === null);
    const log = (id, ts) => ({
        id, timestamp: ts, round: ts, category: 'Objetos', word: 'Silla',
        impostors: ['A'], civilians: ['B', 'C'], isTroll: false,
        trollScenario: null, paranoiaLevel: 0, breakProtocol: null, architect: null,
    });
    const rootHistory = parse({ matchLogs: [log('vieja', 1), log('nueva', 2), log('nueva', 2)] });
    check('historial exportado en raíz se reimporta, ordenado y sin duplicados',
        !!rootHistory && rootHistory.settingsRaw === undefined &&
        rootHistory.history.matchLogs.map(l => l.id).join(',') === 'nueva,vieja');
    const full = parse({ history: { matchLogs: [log('a', 5)] }, settings: { hintMode: true }, impostorCount: 99 });
    check('estado completo válido: historial, ajustes e impostores acotados',
        !!full && full.history.matchLogs.length === 1 &&
        full.settingsRaw?.hintMode === true && full.impostorCount === 5);
    check('App valida la importación antes de desellar',
        read('App.tsx').indexOf('parseImportedGameState(JSON.parse(stateStr))') <
        read('App.tsx').indexOf('actions.clearSealedPreview();\n                                invalidatePendingEvaluations();\n                                setLastDecryptedRoundId(null);\n                                setGameState(prev => ({\n                                    ...prev,\n                                    phase: \'setup\',\n                                    pendingRound: null,\n                                    pendingNextIndex: null,\n                                    currentPlayerIndex: 0,\n                                    players:'));
    // Reset: historial entero vacío, sin nightRounds que destapen.
    const app = read('App.tsx');
    check('reset de estadísticas sustituye el historial entero',
        app.includes('history: emptyHistory(),') &&
        !app.includes('playerStats: {}, matchLogs: []'));
    // Saneados asociados: ID de preset acotado y perfiles tras corruptos.
    const defaults = {
        memoryModeConfig: { enabled: false, difficulty: 'normal', displayTime: 10, wordCount: 5, highlightIntensity: 0.5, timeMultiplier: 1 },
        magistradoMinPlayers: 6, categoryRepetitionAvoidance: 'medium',
        partyIntensity: 'auto', partyMessageFrequency: 'normal',
        starterImpostorBias: 'normal', vanguardiaCompensation: 'second_hint',
        revealMethod: 'hold', swipeSensitivity: 'medium', holdRevealSpeed: 'medium',
    };
    check('experiencePresetId gigante no sobrevive al saneado',
        persistence.sanitizeSettings(
            { experiencePresetId: 'x'.repeat(100000) }, defaults).experiencePresetId === null);
    const corrupt = Array.from({ length: 50 }, () => ({ name: '' }));
    const presets = persistence.sanitizeSettingsPresets(
        [...corrupt, { id: 'ok', name: 'Válido', settings: {}, createdAt: 1 }], defaults);
    check('perfil válido tras 50 corruptos no se pierde',
        presets.length === 1 && presets[0].name === 'Válido');
    const catPresets = persistence.sanitizeCategoryPresets(
        [...corrupt, { id: 'ok', name: 'Válido', emoji: '⭐', categories: [], createdAt: 1 }]);
    check('preset de categorías válido tras 50 corruptos no se pierde',
        catPresets.length === 1 && catPresets[0].name === 'Válido');
}

if (failures > 0) {
    console.error(`\n${failures} comprobación(es) de seguridad fallaron`);
    process.exit(1);
}
console.log('  Seguridad y privacidad: todo en verde');
