import React, { useId, useState } from 'react';
import { ThemeConfig, SettingsPreset, GameState } from '../../types';
import { Save, Download, Trash2, Check } from 'lucide-react';
import { SectionContainer, SectionHeader, ContentCard } from './SettingsComponents';
import { matchesSearch, SECTION_KEYWORDS, normalizeSearchText } from './settingsUtils';
import { readableOn, withAlpha, alertTextColor, readableAccent, cardSurface } from '../../utils/color';
import { focusAfterRender, useInlineAlertDialog } from '../../hooks/useDialog';

interface PresetsSectionProps {
    presets: SettingsPreset[];
    /** Configuración actual, para resumen e indicador de perfil activo. */
    currentSettings?: GameState['settings'];
    onSave: (name: string) => 'saved' | 'session' | 'rejected' | void;
    onLoad: (id: string) => { droppedCategories: number; fellBackToAll: boolean } | null | void;
    onDelete: (id: string) => void;
    theme: ThemeConfig;
    searchQuery?: string;
}

const MAX_PROFILES = 50;
const MAX_NAME_LENGTH = 40;

/** Igualdad de ajustes ignorando el preset de experiencia y el orden de categorías. */
const settingsMatchProfile = (
    current: GameState['settings'],
    profile: GameState['settings']
): boolean => {
    const normalize = (settings: GameState['settings']) => {
        const { experiencePresetId, experiencePresetBackup, experiencePresetApplied, ...rest } = settings;
        void experiencePresetId; void experiencePresetBackup; void experiencePresetApplied;
        return JSON.stringify({
            ...rest,
            selectedCategories: [...(rest.selectedCategories || [])].sort(),
            favoriteCategories: [...(rest.favoriteCategories || [])].sort(),
        });
    };
    return normalize(current) === normalize(profile);
};

const profileSummary = (settings: GameState['settings']): string[] => {
    const protocols = [
        settings.hintMode && 'Pistas',
        settings.trollMode && 'Troll',
        settings.partyMode && 'Fiesta',
        settings.architectMode && 'Arquitecto',
        settings.oracleMode && 'Oráculo',
        settings.vanguardiaMode && 'Vanguardia',
        settings.nexusMode && 'Nexus',
        settings.renunciaMode && 'Renuncia',
        settings.protocolMagistrado && 'Magistrado',
        settings.memoryModeConfig?.enabled && 'Memoria',
        settings.useSifonMode && 'Sifón',
        settings.usePrismaMode && 'Prisma',
        settings.usePrismaLiteMode && 'Prisma Lite',
    ].filter(Boolean) as string[];
    const preference = settings.performancePreference
        ?? (settings.performanceMode ? 'on' : 'auto');
    return [
        `Revelado: ${settings.revealMethod === 'swipe' ? 'deslizar' : 'mantener'} · modo discreto ${settings.discreetRevealMode ? 'activado' : 'apagado'}`,
        settings.selectedCategories.length === 0
            ? 'Categorías: todas'
            : `Categorías: selección manual de ${settings.selectedCategories.length}`,
        protocols.length > 0
            ? `Protocolos: ${protocols.join(', ')}`
            : 'Protocolos: ninguno',
        `Sonido ${settings.soundEnabled ? 'sí' : 'no'} · Vibración ${settings.hapticFeedback ? 'sí' : 'no'} · Modo ligero: ${preference === 'on' ? 'siempre' : preference === 'off' ? 'nunca' : 'automático'}`,
    ];
};

export const PresetsSection: React.FC<PresetsSectionProps> = ({
    presets = [], currentSettings, onSave, onLoad, onDelete, theme, searchQuery = ''
}) => {
    // Hooks antes de cualquier retorno.
    const [newName, setNewName] = useState('');
    const [message, setMessage] = useState<string | null>(null);
    const [confirmLoadId, setConfirmLoadId] = useState<string | null>(null);
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
    const nameInputId = useId();
    const loadAlert = useInlineAlertDialog(!!confirmLoadId, () => setConfirmLoadId(null));
    const loadTitleId = useId();
    const loadDescId = useId();

    if (!matchesSearch(searchQuery, SECTION_KEYWORDS.perfiles)) return null;

    const atCap = presets.length >= MAX_PROFILES;

    const handleSave = () => {
        const name = newName.trim();
        if (!name) {
            setMessage('Escribe un nombre para el perfil.');
            return;
        }
        if (name.length > MAX_NAME_LENGTH) {
            setMessage(`El nombre no puede superar ${MAX_NAME_LENGTH} caracteres.`);
            return;
        }
        if (atCap) {
            setMessage(`Ya tienes ${MAX_PROFILES} perfiles (el máximo). Borra uno para guardar otro.`);
            return;
        }
        const duplicate = presets.some(
            preset => normalizeSearchText(preset.name) === normalizeSearchText(name)
        );
        if (duplicate) {
            setMessage(`Ya existe un perfil llamado «${name}». Elige otro nombre; no se sobrescribe nada.`);
            return;
        }
        const saved = onSave(name);
        if (saved === 'rejected') {
            setMessage('No se pudo guardar el perfil (nombre duplicado o máximo alcanzado).');
            return;
        }
        setNewName('');
        setMessage(saved === 'session'
            ? `Perfil «${name}» creado solo en esta sesión: no se pudo guardar en el dispositivo.`
            : `Perfil «${name}» guardado con la configuración actual.`);
    };

    const confirmLoad = presets.find(preset => preset.id === confirmLoadId) || null;

    return (
        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-100 fill-mode-both">
            <SectionHeader icon={<Save size={16} />} title="Perfiles de configuración" subtitle="Guarda tus reglas favoritas" theme={theme} />
            <ContentCard theme={theme}>
                <div className="space-y-3">
                    <label
                        htmlFor={nameInputId}
                        className="text-xs font-bold block"
                        style={{ color: theme.text }}
                    >
                        Nombre del nuevo perfil
                    </label>
                    <div className="flex gap-2">
                        <input
                            id={nameInputId}
                            type="text"
                            value={newName}
                            maxLength={MAX_NAME_LENGTH + 10}
                            onChange={event => { setNewName(event.target.value); setMessage(null); }}
                            onKeyDown={event => { if (event.key === 'Enter') handleSave(); }}
                            placeholder="Ej.: Noche tranquila" autoComplete="off" enterKeyHint="done"
                            disabled={atCap}
                            className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 disabled:opacity-50"
                            style={{
                                backgroundColor: cardSurface(theme, '80'),
                                borderColor: withAlpha(theme.border, '40'),
                                color: theme.text,
                                '--tw-ring-color': `${theme.accent}50`,
                            } as React.CSSProperties}
                        />
                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={atCap}
                            className="min-h-[44px] px-4 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50"
                            style={{ backgroundColor: `${theme.accent}15`, borderColor: `${theme.accent}40`, color: readableAccent(theme) }}
                        >
                            <Save size={14} /> Guardar
                        </button>
                    </div>
                    <p className="text-[11px] leading-snug" style={{ color: theme.sub }}>
                        {presets.length}/{MAX_PROFILES} perfiles.
                        {atCap && ' Has llegado al máximo: borra un perfil para guardar otro.'}
                    </p>
                    {message && (
                        <p role="status" aria-live="polite" className="text-xs leading-snug font-medium" style={{ color: theme.text }}>
                            {message}
                        </p>
                    )}

                    {confirmLoad && (
                        <div
                            ref={loadAlert.panelRef}
                            data-inline-alert
                            onKeyDown={loadAlert.onKeyDown}
                            role="alertdialog"
                            aria-labelledby={loadTitleId}
                            aria-describedby={loadDescId}
                            className="p-4 rounded-2xl border space-y-3"
                            style={{ backgroundColor: `${theme.accent}08`, borderColor: `${theme.accent}35` }}
                        >
                            <p id={loadTitleId} className="text-sm font-bold break-words" style={{ color: theme.text }}>
                                ¿Cargar «{confirmLoad.name}»?
                            </p>
                            <ul className="text-xs leading-relaxed space-y-1" style={{ color: theme.sub }}>
                                {profileSummary(confirmLoad.settings).map(line => (
                                    <li key={line}>{line}</li>
                                ))}
                            </ul>
                            <p id={loadDescId} className="text-[11px] leading-snug" style={{ color: theme.sub }}>
                                Sustituye tu configuración actual. Los jugadores y el historial no se tocan.
                            </p>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => loadAlert.close(() => {
                                        const result = onLoad(confirmLoad.id);
                                        setConfirmLoadId(null);
                                        setMessage(result && result.droppedCategories > 0
                                            ? `Perfil «${confirmLoad.name}» cargado. ${result.droppedCategories} categoría${result.droppedCategories === 1 ? '' : 's'} guardada${result.droppedCategories === 1 ? '' : 's'} ya no existe${result.droppedCategories === 1 ? '' : 'n'}${result.fellBackToAll ? ': al no quedar ninguna marcada, ahora entran todas' : ' y se ha omitido de la selección'}.`
                                            : `Perfil «${confirmLoad.name}» cargado.`);
                                    })}
                                    className="flex-1 min-h-[44px] rounded-xl text-xs font-extrabold transition-all active:scale-95"
                                    style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                                >
                                    Cargar perfil
                                </button>
                                <button
                                    type="button"
                                    data-alert-cancel
                                    onClick={() => loadAlert.close(() => setConfirmLoadId(null))}
                                    className="flex-1 min-h-[44px] rounded-xl border text-xs font-extrabold transition-all active:scale-95"
                                    style={{ borderColor: withAlpha(theme.border, '60'), color: theme.sub }}
                                >
                                    Cancelar
                                </button>
                            </div>
                        </div>
                    )}

                    {presets.length === 0 && (
                        <p className="text-[11px] leading-snug mt-4" style={{ color: theme.sub }}>
                            Todavía no hay perfiles guardados. Guarda la configuración actual con el formulario de arriba.
                        </p>
                    )}

                    {presets.length > 0 && (
                        <div className="space-y-2 mt-4">
                            {presets.map(preset => {
                                const isActive = !!currentSettings &&
                                    settingsMatchProfile(currentSettings, preset.settings);
                                const confirmingDelete = confirmDeleteId === preset.id;
                                return (
                                    <div
                                        key={preset.id}
                                        className="flex items-center justify-between gap-2 p-3 rounded-xl border"
                                        style={{
                                            backgroundColor: isActive ? `${theme.accent}10` : 'rgba(255,255,255,0.02)',
                                            borderColor: isActive ? `${theme.accent}50` : withAlpha(theme.border, '40'),
                                        }}
                                    >
                                        <span className="flex-1 min-w-0">
                                            <span className="text-sm font-bold break-words block" style={{ color: theme.text }}>
                                                {preset.name}
                                            </span>
                                            {isActive && (
                                                <span
                                                    className="inline-flex items-center gap-1 text-[11px] font-extrabold mt-0.5"
                                                    style={{ color: readableAccent(theme) }}
                                                >
                                                    <Check size={10} /> Activo ahora
                                                </span>
                                            )}
                                        </span>
                                        <div className="flex gap-2 shrink-0">
                                            {confirmingDelete ? (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => { onDelete(preset.id); setConfirmDeleteId(null); focusAfterRender(`#${CSS.escape(nameInputId)}`); }}
                                                        className="min-w-[44px] min-h-[44px] px-2 rounded-lg bg-red-500/15 text-[11px] font-extrabold"
                                                        style={{ color: alertTextColor(theme.text, 'error') }}
                                                        aria-label={`Confirmar borrado del perfil ${preset.name}`}
                                                    >
                                                        Borrar
                                                    </button>
                                                    <button
                                                        type="button"
                                                        autoFocus
                                                        onClick={() => { setConfirmDeleteId(null); focusAfterRender(`[data-delete-profile="${CSS.escape(preset.id)}"]`); }}
                                                        className="min-w-[44px] min-h-[44px] px-2 rounded-lg bg-black/20 text-[11px] font-extrabold"
                                                        style={{ color: theme.sub }}
                                                        aria-label="Cancelar borrado"
                                                    >
                                                        No
                                                    </button>
                                                </>
                                            ) : (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => { setConfirmLoadId(preset.id); setConfirmDeleteId(null); }}
                                                        className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-lg bg-black/20 hover:bg-black/40 transition-colors flex items-center justify-center active:bg-black/40"
                                                        style={{ color: readableAccent(theme) }}
                                                        aria-label={`Cargar perfil ${preset.name}`}
                                                    >
                                                        <Download size={16} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        data-delete-profile={preset.id}
                                                        onClick={() => { setConfirmDeleteId(preset.id); setConfirmLoadId(null); }}
                                                        className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-lg bg-black/20 hover:bg-black/40 transition-colors flex items-center justify-center active:bg-black/40"
                                                        style={{ color: alertTextColor(theme.text, 'error') }}
                                                        aria-label={`Borrar perfil ${preset.name}`}
                                                    >
                                                        <Trash2 size={16} />
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </ContentCard>
        </SectionContainer>
    );
};
