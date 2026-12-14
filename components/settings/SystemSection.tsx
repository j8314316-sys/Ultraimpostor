import React, { useEffect, useId, useRef, useState } from 'react';
import {
    Gavel, Minus, Plus, Wind, Download, Upload, Copy, RotateCcw, Settings2,
} from 'lucide-react';
import { ThemeConfig, ThemeName, GameState } from '../../types';
import { THEMES } from '../../constants';
import { DEFAULT_SETTINGS, STORAGE_KEY_REDUCED_MOTION } from '../../hooks/useGameState';
import {
    SectionContainer, SectionHeader, ContentCard, SettingRow, PremiumToggle,
} from './SettingsComponents';
import { matchesSearch, SECTION_KEYWORDS } from './settingsUtils';
import { readableOn, withAlpha } from '../../utils/color';
import { useInlineAlertDialog } from '../../hooks/useDialog';
import { CATEGORY_ID_SET } from '../../categories';
import { resolveCategoryIdsWithReport } from '../../utils/categoryId';

// ---------------------------------------------------------------------------
// Magistrado: mínimo de jugadores con control real (3–20)
// ---------------------------------------------------------------------------

export const MagistradoSection: React.FC<{
    gameState: GameState;
    theme: ThemeConfig;
    onUpdateSettings: (s: Partial<GameState['settings']>) => void;
    searchQuery?: string;
}> = ({ gameState, theme, onUpdateSettings, searchQuery = '' }) => {
    if (!matchesSearch(searchQuery, SECTION_KEYWORDS.magistrado)) return null;

    const min = Math.min(20, Math.max(3, gameState.settings.magistradoMinPlayers ?? 6));
    const players = gameState.players.length;
    const setMin = (next: number) =>
        onUpdateSettings({ magistradoMinPlayers: Math.min(20, Math.max(3, next)) });

    const stepperButton = (label: string, onClick: () => void, disabled: boolean, icon: React.ReactNode) => (
        <button
            type="button"
            aria-label={label}
            disabled={disabled}
            onClick={onClick}
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center transition-all active:scale-95 disabled:opacity-40"
            style={{ borderColor: withAlpha(theme.border, '60'), color: theme.text }}
        >
            {icon}
        </button>
    );

    return (
        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-100 fill-mode-both">
            <SectionHeader
                icon={<Gavel size={16} />}
                title="Magistrado"
                subtitle="Mínimo de jugadores para el alcalde"
                theme={theme}
            />
            <ContentCard theme={theme} variant="solid">
                <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                        <p className="text-sm font-bold break-words" style={{ color: theme.text }}>
                            Jugadores mínimos
                        </p>
                        <p className="text-[10px] leading-snug opacity-70 break-words" style={{ color: theme.sub }}>
                            El Magistrado se puede activar con {min} o más jugadores
                            (ahora hay {players} en la mesa
                            {players >= min ? ': ya se puede activar' : `: faltan ${min - players}`}).
                            El protocolo se enciende en Protocolos; el desempate se
                            resuelve en la mesa, la app solo reparte el rol.
                        </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        {stepperButton('Reducir jugadores mínimos del Magistrado', () => setMin(min - 1), min <= 3, <Minus size={16} />)}
                        <span
                            aria-live="polite"
                            aria-label={`Mínimo actual: ${min} jugadores`}
                            className="w-10 text-center text-xl font-black"
                            style={{ color: theme.accent }}
                        >
                            {min}
                        </span>
                        {stepperButton('Aumentar jugadores mínimos del Magistrado', () => setMin(min + 1), min >= 20, <Plus size={16} />)}
                    </div>
                </div>
            </ContentCard>
        </SectionContainer>
    );
};

// ---------------------------------------------------------------------------
// Sistema: movimiento reducido, copia de configuración, fábrica
// ---------------------------------------------------------------------------

interface SystemSectionProps {
    gameState: GameState;
    theme: ThemeConfig;
    themeName: ThemeName;
    setThemeName: (name: ThemeName) => void;
    volume?: number;
    setVolume?: (v: number) => void;
    onUpdateSettings: (s: Partial<GameState['settings']>) => void;
    searchQuery?: string;
}

const BOOL_KEYS = [
    'hintMode', 'trollMode', 'partyMode', 'architectMode', 'oracleMode',
    'vanguardiaMode', 'nexusMode', 'passPhoneMode', 'shuffleEnabled',
    'impostorEffects', 'hapticFeedback', 'soundEnabled', 'discreetRevealMode',
    'renunciaMode', 'protocolMagistrado', 'rareCategoryBoost', 'rotationMode',
    'explorerMode', 'allowReReveal', 'performanceMode', 'largeText',
    'highContrast', 'useSifonMode', 'usePrismaMode', 'usePrismaLiteMode',
    'useTabbedLayout', 'disableUnlockPopups',
    'partyAlcoholFree', 'partyVoiceEnabled', 'partySpeakerMode',
] as const;

const ENUM_KEYS: Record<string, readonly string[]> = {
    revealMethod: ['hold', 'swipe'],
    swipeSensitivity: ['low', 'medium', 'high'],
    holdRevealSpeed: ['low', 'medium', 'high'],
    categoryRepetitionAvoidance: ['none', 'soft', 'medium', 'hard'],
    performancePreference: ['auto', 'on', 'off'],
    partyIntensity: ['auto', 'aperitivo', 'hora_punta', 'after_hours', 'resaca'],
    partyMessageFrequency: ['off', 'low', 'normal', 'high'],
};

interface ParsedConfig {
    settings: Partial<GameState['settings']>;
    themeName?: ThemeName;
    volume?: number;
    reducedMotion?: boolean;
    ignoredKeys: number;
    /** Categorías del archivo que no existen en este dispositivo. */
    unknownCategories: number;
    /** La selección importada queda vacía (= todas) pese a traer categorías. */
    selectionFallsBackToAll: boolean;
}

/** Valida un JSON de configuración exportado. Lanza Error con motivo legible. */
const parseConfig = (text: string): ParsedConfig => {
    let raw: unknown;
    try {
        raw = JSON.parse(text);
    } catch {
        throw new Error('Eso no es JSON válido.');
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error('El archivo no contiene un objeto de configuración.');
    }
    const envelope = raw as Record<string, unknown>;
    if ('app' in envelope && envelope.app !== 'entrevelo') {
        throw new Error('El archivo no es una configuración de Entrevelo.');
    }
    if ('kind' in envelope && envelope.kind !== 'settings') {
        throw new Error('El archivo no es una copia de ajustes.');
    }
    const rawSettings = envelope.settings;
    if (!rawSettings || typeof rawSettings !== 'object' || Array.isArray(rawSettings)) {
        throw new Error('Falta el bloque «settings» de ajustes.');
    }
    const source = rawSettings as Record<string, unknown>;
    const settings: Record<string, unknown> = {};
    let ignoredKeys = 0;

    for (const key of BOOL_KEYS) {
        if (!(key in source)) continue;
        if (typeof source[key] !== 'boolean') {
            throw new Error(`El ajuste «${key}» debería ser verdadero/falso.`);
        }
        settings[key] = source[key];
    }
    for (const [key, allowed] of Object.entries(ENUM_KEYS)) {
        if (!(key in source)) continue;
        if (typeof source[key] !== 'string' || !allowed.includes(source[key] as string)) {
            throw new Error(`El ajuste «${key}» tiene un valor no válido.`);
        }
        settings[key] = source[key];
    }
    if ('magistradoMinPlayers' in source) {
        const value = source.magistradoMinPlayers;
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 3 || value > 20) {
            throw new Error('«magistradoMinPlayers» debe ser un número entre 3 y 20.');
        }
        settings.magistradoMinPlayers = Math.round(value);
    }
    let unknownCategories = 0;
    let selectionFallsBackToAll = false;
    for (const key of ['selectedCategories', 'favoriteCategories'] as const) {
        if (!(key in source)) continue;
        const value = source[key];
        if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
            throw new Error(`«${key}» debe ser una lista de categorías.`);
        }
        // Categorías de otro dispositivo (p. ej. propias que aquí no
        // existen) se cuentan para avisar antes de aplicar: antes
        // desaparecían en silencio al sanear, y si era la única
        // marcada la selección caía a «todas» sin decirlo.
        const report = resolveCategoryIdsWithReport(value, CATEGORY_ID_SET);
        unknownCategories += report.unknown;
        if (key === 'selectedCategories' && value.length > 0 && report.ids.length === 0) {
            selectionFallsBackToAll = true;
        }
        settings[key] = report.ids;
    }
    if ('memoryModeConfig' in source) {
        const memory = source.memoryModeConfig;
        if (!memory || typeof memory !== 'object' || Array.isArray(memory)) {
            throw new Error('«memoryModeConfig» no tiene el formato esperado.');
        }
        const m = memory as Record<string, unknown>;
        if (typeof m.enabled !== 'boolean' ||
            !['easy', 'normal', 'hard', 'extreme'].includes(m.difficulty as string) ||
            typeof m.displayTime !== 'number' ||
            typeof m.wordCount !== 'number' ||
            typeof m.highlightIntensity !== 'number') {
            throw new Error('«memoryModeConfig» tiene valores no válidos.');
        }
        settings.memoryModeConfig = memory;
    }
    const known = new Set<string>([
        ...BOOL_KEYS, ...Object.keys(ENUM_KEYS),
        'magistradoMinPlayers', 'selectedCategories', 'favoriteCategories',
        'memoryModeConfig',
        // El preset de experiencia nunca se importa: puede no encajar
        // con la mesa actual. Se descarta en silencio deliberado.
        'experiencePresetId', 'experiencePresetBackup', 'experiencePresetApplied',
    ]);
    for (const key of Object.keys(source)) {
        if (!known.has(key)) ignoredKeys += 1;
    }

    const parsed: ParsedConfig = {
        settings: settings as Partial<GameState['settings']>,
        ignoredKeys,
        unknownCategories,
        selectionFallsBackToAll,
    };
    if ('themeName' in envelope) {
        if (typeof envelope.themeName !== 'string' || !Object.prototype.hasOwnProperty.call(THEMES, envelope.themeName)) {
            throw new Error('El tema guardado no existe en esta versión.');
        }
        parsed.themeName = envelope.themeName as ThemeName;
    }
    if ('volume' in envelope) {
        if (typeof envelope.volume !== 'number' || !Number.isFinite(envelope.volume)) {
            throw new Error('El volumen guardado no es un número.');
        }
        parsed.volume = Math.min(1, Math.max(0, envelope.volume));
    }
    if ('reducedMotion' in envelope) {
        if (typeof envelope.reducedMotion !== 'boolean') {
            throw new Error('«reducedMotion» debería ser verdadero/falso.');
        }
        parsed.reducedMotion = envelope.reducedMotion;
    }
    return parsed;
};

export const SystemSection: React.FC<SystemSectionProps> = ({
    gameState, theme, themeName, setThemeName, volume, setVolume,
    onUpdateSettings, searchQuery = '',
}) => {
    // Hooks antes de cualquier retorno.
    const [reducedMotion, setReducedMotionState] = useState<boolean>(() => {
        try {
            return localStorage.getItem(STORAGE_KEY_REDUCED_MOTION) === '1' ||
                document.documentElement.getAttribute('data-motion') === 'reduced';
        } catch { return false; }
    });
    const [osReducedMotion] = useState<boolean>(() => {
        try {
            return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        } catch { return false; }
    });
    // Hay dos instancias (drawer e inline en Setup): se sincronizan
    // observando data-motion en <html>.
    useEffect(() => {
        const root = document.documentElement;
        const update = () =>
            setReducedMotionState(root.getAttribute('data-motion') === 'reduced');
        const observer = new MutationObserver(update);
        observer.observe(root, { attributes: true, attributeFilter: ['data-motion'] });
        return () => observer.disconnect();
    }, []);
    const [message, setMessage] = useState<string | null>(null);
    const [pasteText, setPasteText] = useState('');
    const importTextId = useId();
    const [confirmingReset, setConfirmingReset] = useState(false);
    const [confirmingImport, setConfirmingImport] = useState<ParsedConfig | null>(null);
    const importAlert = useInlineAlertDialog(!!confirmingImport, () => setConfirmingImport(null));
    const importTitleId = useId();
    const importDescId = useId();
    const resetTriggerRef = useRef<HTMLButtonElement | null>(null);
    const resetAlert = useInlineAlertDialog(confirmingReset, () => setConfirmingReset(false), resetTriggerRef);
    const resetTitleId = useId();
    const resetDescId = useId();
    const fileInputRef = useRef<HTMLInputElement>(null);

    if (!matchesSearch(searchQuery, SECTION_KEYWORDS.sistema)) return null;

    const applyReducedMotion = (next: boolean) => {
        setReducedMotionState(next);
        try {
            if (next) {
                localStorage.setItem(STORAGE_KEY_REDUCED_MOTION, '1');
                document.documentElement.setAttribute('data-motion', 'reduced');
            } else {
                localStorage.removeItem(STORAGE_KEY_REDUCED_MOTION);
                document.documentElement.removeAttribute('data-motion');
            }
        } catch { /* sin almacenamiento: vale para esta sesión */ }
    };

    const buildExportText = (): string => JSON.stringify({
        app: 'entrevelo',
        kind: 'settings',
        version: 1,
        exportedAt: new Date().toISOString(),
        settings: gameState.settings,
        themeName,
        volume: volume ?? 0.15,
        reducedMotion,
    }, null, 2);

    const handleExportFile = () => {
        try {
            const blob = new Blob([buildExportText()], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'entrevelo-ajustes.json';
            link.click();
            URL.revokeObjectURL(url);
            setMessage('Archivo de ajustes descargado.');
        } catch {
            setMessage('No se pudo descargar; usa «Copiar» y pega el texto donde quieras guardarlo.');
        }
    };

    const handleCopy = async () => {
        const text = buildExportText();
        setPasteText(text);
        try {
            await navigator.clipboard.writeText(text);
            setMessage('Configuración copiada al portapapeles.');
        } catch {
            setMessage('No se pudo copiar automáticamente: el texto está en el cuadro de abajo para copiarlo a mano.');
        }
    };

    const stageImport = (text: string) => {
        try {
            const parsed = parseConfig(text);
            setConfirmingImport(parsed);
            setMessage(null);
        } catch (error) {
            setConfirmingImport(null);
            setMessage(error instanceof Error ? error.message : 'No se pudo leer la configuración.');
        }
    };

    const applyImport = () => {
        if (!confirmingImport) return;
        const parsed = confirmingImport;
        // Reemplazo completo: lo no incluido conserva el valor actual y
        // el preset de experiencia se limpia siempre.
        onUpdateSettings({
            ...gameState.settings,
            ...parsed.settings,
            experiencePresetId: null,
            experiencePresetBackup: null,
            experiencePresetApplied: null,
        });
        if (parsed.themeName) setThemeName(parsed.themeName);
        if (parsed.volume !== undefined && setVolume) setVolume(parsed.volume);
        if (parsed.reducedMotion !== undefined) applyReducedMotion(parsed.reducedMotion);
        setConfirmingImport(null);
        setMessage(
            'Configuración importada.' +
            (parsed.ignoredKeys > 0
                ? ` Se ignoraron ${parsed.ignoredKeys} claves desconocidas.`
                : '') +
            (parsed.unknownCategories > 0
                ? ` ${parsed.unknownCategories} categorías del archivo no existen en este dispositivo y se omitieron.`
                : '') +
            (parsed.selectionFallsBackToAll
                ? ' La selección de categorías quedó vacía, así que entran todas.'
                : '')
        );
    };

    const handleReset = () => {
        onUpdateSettings({
            ...DEFAULT_SETTINGS,
            selectedCategories: [],
            favoriteCategories: [],
            memoryModeConfig: { ...DEFAULT_SETTINGS.memoryModeConfig },
            experiencePresetId: null,
            experiencePresetBackup: null,
            experiencePresetApplied: null,
        });
        setThemeName('luminous');
        if (setVolume) setVolume(0.15);
        applyReducedMotion(false);
        setConfirmingReset(false);
        setMessage('Ajustes restablecidos a fábrica. Jugadores, perfiles e historial se conservan.');
    };

    const actionButton = (
        label: string,
        icon: React.ReactNode,
        onClick: () => void,
        danger = false,
        ref?: React.Ref<HTMLButtonElement>
    ) => (
        <button
            ref={ref}
            type="button"
            onClick={onClick}
            className="flex-1 min-h-[44px] px-3 rounded-xl border text-xs font-black uppercase flex items-center justify-center gap-2 transition-all active:scale-95"
            style={danger
                ? { borderColor: 'rgba(239,68,68,0.45)', color: '#f87171', backgroundColor: 'rgba(239,68,68,0.08)' }
                : { borderColor: `${theme.accent}40`, color: theme.accent, backgroundColor: `${theme.accent}12` }}
        >
            {icon} {label}
        </button>
    );

    return (
        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-100 fill-mode-both">
            <SectionHeader
                icon={<Settings2 size={16} />}
                title="Sistema y Datos"
                subtitle="Copia, importación y restablecimiento"
                theme={theme}
            />
            <ContentCard theme={theme} variant="solid">
                <SettingRow
                    icon={<Wind size={16} />}
                    title="Movimiento reducido"
                    subtitle={osReducedMotion
                        ? 'Reduce animaciones y transiciones. Tu sistema ya lo pide, así que ya está aplicado aunque esto esté apagado.'
                        : 'Reduce animaciones y transiciones en toda la app, además de lo que pida tu sistema.'}
                    action={
                        <PremiumToggle
                            active={reducedMotion}
                            onClick={() => applyReducedMotion(!reducedMotion)}
                            theme={theme}
                        />
                    }
                    theme={theme}
                />

                <div className="pt-4 space-y-3">
                    <p className="text-sm font-bold" style={{ color: theme.text }}>
                        Copia de configuración
                    </p>
                    <p className="text-[10px] leading-snug opacity-70" style={{ color: theme.sub }}>
                        Exporta ajustes, tema y volumen a un JSON para guardarlos o
                        pasarlos a otro dispositivo. Al importar se valida el
                        contenido antes de aplicar nada.
                    </p>
                    <div className="flex gap-2 flex-wrap">
                        {actionButton('Exportar archivo', <Download size={14} />, handleExportFile)}
                        {actionButton('Copiar', <Copy size={14} />, () => { void handleCopy(); })}
                    </div>
                    <div className="flex gap-2 flex-wrap">
                        {actionButton('Importar archivo', <Upload size={14} />, () => fileInputRef.current?.click())}
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="application/json,.json"
                            className="hidden"
                            aria-label="Archivo JSON de configuración"
                            onChange={event => {
                                const file = event.target.files?.[0];
                                event.target.value = '';
                                if (!file) return;
                                if (file.size > 512_000) {
                                    setMessage('Archivo demasiado grande (máx. 512 KB).');
                                    return;
                                }
                                file.text()
                                    .then(stageImport)
                                    .catch(() => setMessage('No se pudo leer el archivo.'));
                            }}
                        />
                    </div>
                    <label
                        htmlFor={importTextId}
                        className="text-xs font-bold block"
                        style={{ color: theme.text }}
                    >
                        O pega aquí una configuración exportada
                    </label>
                    <textarea
                        id={importTextId}
                        value={pasteText}
                        onChange={event => setPasteText(event.target.value)}
                        rows={4}
                        placeholder='{"app":"entrevelo","kind":"settings",…}'
                        className="w-full px-3 py-2 rounded-xl border text-xs font-mono focus:outline-none focus:ring-2"
                        style={{
                            backgroundColor: withAlpha(theme.cardBg, '80'),
                            borderColor: withAlpha(theme.border, '40'),
                            color: theme.text,
                            '--tw-ring-color': `${theme.accent}50`,
                        } as React.CSSProperties}
                    />
                    <div className="flex gap-2">
                        {actionButton('Revisar e importar', <Upload size={14} />, () => stageImport(pasteText))}
                    </div>

                    {confirmingImport && (
                        <div
                            ref={importAlert.panelRef}
                            data-inline-alert
                            onKeyDown={importAlert.onKeyDown}
                            role="alertdialog"
                            aria-labelledby={importTitleId}
                            aria-describedby={importDescId}
                            className="p-4 rounded-2xl border space-y-3"
                            style={{ backgroundColor: `${theme.accent}08`, borderColor: `${theme.accent}35` }}
                        >
                            <p id={importTitleId} className="text-sm font-bold" style={{ color: theme.text }}>
                                ¿Aplicar la configuración importada?
                            </p>
                            <p id={importDescId} className="text-xs leading-relaxed" style={{ color: theme.sub }}>
                                Sustituye tus ajustes actuales
                                {confirmingImport.themeName ? ', el tema' : ''}
                                {confirmingImport.volume !== undefined ? ' y el volumen' : ''}.
                                Jugadores, perfiles e historial no se tocan.
                                {confirmingImport.unknownCategories > 0 && (
                                    <> {confirmingImport.unknownCategories} categorías del archivo no existen en este dispositivo y se omitirán.</>
                                )}
                                {confirmingImport.selectionFallsBackToAll && (
                                    <> La selección de categorías quedaría vacía, así que entrarían todas.</>
                                )}
                            </p>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => importAlert.close(applyImport)}
                                    className="flex-1 min-h-[44px] rounded-xl text-xs font-black uppercase transition-all active:scale-95"
                                    style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                                >
                                    Aplicar
                                </button>
                                <button
                                    type="button"
                                    data-alert-cancel
                                    onClick={() => importAlert.close(() => setConfirmingImport(null))}
                                    className="flex-1 min-h-[44px] rounded-xl border text-xs font-black uppercase transition-all active:scale-95"
                                    style={{ borderColor: withAlpha(theme.border, '60'), color: theme.sub }}
                                >
                                    Cancelar
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                <div className="pt-5 mt-5 border-t space-y-3" style={{ borderColor: withAlpha(theme.border, '30') }}>
                    <p className="text-sm font-bold" style={{ color: theme.text }}>
                        Restablecer ajustes
                    </p>
                    <p id={resetDescId} className="text-[10px] leading-snug opacity-70" style={{ color: theme.sub }}>
                        Vuelve a los valores de fábrica (tema y volumen incluidos).
                        No borra jugadores, perfiles guardados ni historial.
                    </p>
                    {confirmingReset ? (
                        <div
                            ref={resetAlert.panelRef}
                            data-inline-alert
                            onKeyDown={resetAlert.onKeyDown}
                            role="alertdialog"
                            aria-labelledby={resetTitleId}
                            aria-describedby={resetDescId}
                            className="p-4 rounded-2xl border space-y-3"
                            style={{ borderColor: 'rgba(239,68,68,0.4)', backgroundColor: 'rgba(239,68,68,0.06)' }}
                        >
                            <p id={resetTitleId} className="text-sm font-bold" style={{ color: theme.text }}>
                                ¿Restablecer todos los ajustes a fábrica?
                            </p>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => resetAlert.close(handleReset)}
                                    className="flex-1 min-h-[44px] rounded-xl text-xs font-black uppercase transition-all active:scale-95"
                                    style={{ backgroundColor: '#dc2626', color: '#fff' }}
                                >
                                    Sí, restablecer
                                </button>
                                <button
                                    type="button"
                                    data-alert-cancel
                                    onClick={() => resetAlert.close(() => setConfirmingReset(false))}
                                    className="flex-1 min-h-[44px] rounded-xl border text-xs font-black uppercase transition-all active:scale-95"
                                    style={{ borderColor: withAlpha(theme.border, '60'), color: theme.sub }}
                                >
                                    Cancelar
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="flex gap-2">
                            {actionButton('Restablecer a fábrica', <RotateCcw size={14} />, () => setConfirmingReset(true), true, resetTriggerRef)}
                        </div>
                    )}
                </div>

                {message && (
                    <p role="status" aria-live="polite" className="text-xs leading-snug font-medium pt-4" style={{ color: theme.text }}>
                        {message}
                    </p>
                )}
            </ContentCard>
        </SectionContainer>
    );
};
