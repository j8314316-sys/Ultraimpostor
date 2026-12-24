import React, { useEffect, useRef, useState } from 'react';
import { ThemeConfig, UserCategory, CategoryData } from '../types';
import { UserCategoryInput, MergeReport, ImportEntryError } from '../utils/userCategories';
import { readableOn, alertTextColor, readableAccent } from '../utils/color';
import { focusAfterRender, useInlineAlertDialog } from '../hooks/useDialog';
import { CONFIRM_WINDOW_MS } from '../utils/confirmWindow';
import { downloadBlob } from '../utils/download';
import {
    Plus, Pencil, Trash2, Download, Upload, Copy, Check, X, AlertTriangle, FolderHeart,
} from 'lucide-react';

interface Props {
    theme: ThemeConfig;
    userCategories: UserCategory[];
    selectedCategories: string[];
    onToggleCategory: (id: string) => void;
    onUpsert: (
        input: UserCategoryInput,
        editingId?: string
    ) => Promise<{ ok: boolean; errors: string[]; warnings: string[]; id?: string; persisted?: boolean }>;
    onDelete: (id: string) => boolean;
    onImport: (text: string) => Promise<{
        report: MergeReport;
        errors: ImportEntryError[];
        warnings: string[];
        persisted?: boolean;
        enteredSelection?: string[];
        notSelectedSelection?: string[];
    }>;
    onExportText: () => string;
}

interface PairDraft {
    civ: string;
    imp: string;
    hint: string;
    /** Pistas extra importadas: se conservan aunque la UI edite una. */
    extraHints?: string[];
}

const emptyPair = (): PairDraft => ({ civ: '', imp: '', hint: '' });

/**
 * Categorías propias del usuario (Fase 3): crear/editar/borrar con
 * validación, importar/exportar JSON (archivo y portapapeles). Vive
 * en setup: aquí se ven palabras porque es configuración, nunca
 * durante un revelado.
 */
export const UserCategoriesPanel: React.FC<Props> = ({
    theme, userCategories, selectedCategories, onToggleCategory,
    onUpsert, onDelete, onImport, onExportText,
}) => {
    const [editingId, setEditingId] = useState<string | null>(null);
    const [showForm, setShowForm] = useState(false);
    const [name, setName] = useState('');
    const [pairs, setPairs] = useState<PairDraft[]>([emptyPair(), emptyPair(), emptyPair()]);
    const [errors, setErrors] = useState<string[]>([]);
    const [warnings, setWarnings] = useState<string[]>([]);
    const [notice, setNotice] = useState<string | null>(null);
    const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
    const [importText, setImportText] = useState('');
    const [showImport, setShowImport] = useState(false);
    const [copied, setCopied] = useState(false);
    const [busy, setBusy] = useState(false);
    const [confirmingCancel, setConfirmingCancel] = useState(false);
    // Confirmación de descarte: foco en la opción segura y Escape
    // cancela solo el panel (antes no movía el foco y el primer
    // botón era el destructivo).
    const cancelAlert = useInlineAlertDialog(
        confirmingCancel, () => setConfirmingCancel(false)
    );
    // Foto del formulario al abrirlo: cancelar con cambios pide
    // confirmación en vez de perderlos en silencio.
    const initialDraftRef = useRef('');
    const errorsRef = useRef<HTMLUListElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const deleteConfirmTimeoutRef = useRef<number | null>(null);
    useEffect(() => () => {
        if (deleteConfirmTimeoutRef.current) clearTimeout(deleteConfirmTimeoutRef.current);
    }, []);

    const resetForm = () => {
        setEditingId(null);
        setShowForm(false);
        setName('');
        setPairs([emptyPair(), emptyPair(), emptyPair()]);
        setErrors([]);
        setWarnings([]);
        setConfirmingCancel(false);
        initialDraftRef.current = '';
    };

    const startCreate = () => {
        resetForm();
        initialDraftRef.current = JSON.stringify({
            name: '',
            pairs: [emptyPair(), emptyPair(), emptyPair()],
        });
        setShowForm(true);
    };

    const startEdit = (category: UserCategory) => {
        const draftPairs = category.pairs.map(p => ({
            civ: p.civ,
            imp: p.imp,
            hint: (p.hints && p.hints[0]) || p.hint || '',
            extraHints: (p.hints || []).slice(1),
        }));
        setEditingId(category.id);
        setName(category.name);
        setPairs(draftPairs);
        setErrors([]);
        setWarnings([]);
        setConfirmingCancel(false);
        initialDraftRef.current = JSON.stringify({ name: category.name, pairs: draftPairs });
        setShowForm(true);
    };

    const isDirty = showForm &&
        JSON.stringify({ name, pairs }) !== initialDraftRef.current;

    const handleCancel = () => {
        if (busy) return;
        if (isDirty && !confirmingCancel) {
            setConfirmingCancel(true);
            return;
        }
        resetForm();
    };

    // Errores al guardar: se llevan a la vista y reciben el foco,
    // no quedan escondidos bajo el teclado o fuera de pantalla.
    useEffect(() => {
        if (errors.length === 0) return;
        const el = errorsRef.current;
        if (!el) return;
        el.focus({ preventScroll: true });
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
            document.documentElement.getAttribute('data-motion') === 'reduced';
        el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    }, [errors]);

    // Guardar/importar esperan al catálogo diferido (aviso de par
    // duplicado): guarda anti-doble-toque mientras tanto.
    const busyRef = useRef(false);
    const handleSave = async () => {
        if (busyRef.current) return;
        busyRef.current = true;
        setBusy(true);
        try {
        const filled = pairs.filter(p => p.civ.trim() || p.imp.trim() || p.hint.trim() || (p.extraHints?.length ?? 0) > 0);
        const input: UserCategoryInput = {
            name,
            pairs: filled.map(p => ({
                civ: p.civ,
                imp: p.imp,
                hints: [...(p.hint.trim() ? [p.hint] : []), ...(p.extraHints || [])],
            } as CategoryData)),
        };
        const result = await onUpsert(input, editingId ?? undefined);
        setErrors(result.errors);
        setWarnings(result.warnings);
        if (result.ok && result.persisted === false) {
            // En memoria sí, en el dispositivo no: el borrador se
            // conserva para reintentar o exportar antes de cerrar.
            if (result.id) setEditingId(result.id);
            setNotice(`«${name.trim()}» está disponible en esta sesión, pero no se ha podido guardar en el dispositivo. Si cierras la app se perderá: libera espacio y vuelve a guardar, o expórtala ahora.`);
        } else if (result.ok) {
            // Los avisos no bloquean, pero deben leerse: resetForm
            // los limpiaba y en un guardado limpio nunca se veían.
            const base = editingId
                ? `«${name.trim()}» actualizada.`
                : `«${name.trim()}» creada y en juego.`;
            setNotice(result.warnings.length > 0
                ? `${base} Avisos: ${result.warnings.join(' ')}`
                : base);
            resetForm();
        }
        } finally {
            busyRef.current = false;
            setBusy(false);
        }
    };

    const handleExportDownload = () => {
        try {
            downloadBlob(new Blob([onExportText()], { type: 'application/json' }),
                'entrevelo-categorias-propias.json');
        } catch {
            setNotice('No se pudo descargar; usa «Copiar» y pega el texto donde quieras guardarlo.');
        }
    };

    const handleExportCopy = async () => {
        try {
            await navigator.clipboard.writeText(onExportText());
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            setNotice('No se pudo copiar. Descarga el archivo JSON en su lugar.');
        }
    };

    const runImport = async (text: string) => {
        if (!text.trim() || busyRef.current) return;
        busyRef.current = true;
        setBusy(true);
        try {
        const { report, errors: importErrors, warnings: importWarnings, persisted, enteredSelection, notSelectedSelection } = await onImport(text);
        const lines: string[] = [];
        if (report.created.length > 0) {
            lines.push(`Creadas: ${report.created.join(', ')}.`);
        }
        for (const merged of report.mergedInto) {
            lines.push(`«${merged.name}»: ${merged.addedPairs} par${merged.addedPairs === 1 ? '' : 'es'} nuevo${merged.addedPairs === 1 ? '' : 's'}, ${merged.skippedPairs} ya ${merged.skippedPairs === 1 ? 'existía' : 'existían'}.`);
        }
        for (const skipped of report.skipped) {
            lines.push(`«${skipped.name}» omitida: ${skipped.reason}`);
        }
        for (const error of importErrors) {
            lines.push(`⚠ ${error.name ? `«${error.name}»` : `Entrada ${error.index + 1}`}: ${error.message}`);
        }
        lines.push(...importWarnings.map(w => `· ${w}`));
        if (enteredSelection && enteredSelection.length > 0) {
            lines.push(`Entran en juego: ${enteredSelection.join(', ')}.`);
        }
        if (notSelectedSelection && notSelectedSelection.length > 0) {
            lines.push(`Quedan sin seleccionar, tu selección no cambia: ${notSelectedSelection.join(', ')}. Márcalas en el selector si quieres que entren.`);
        }
        // Tope de líneas: una importación al límite puede generar
        // miles de avisos y volcarlos enteros congelaba el panel.
        const MAX_NOTICE_LINES = 30;
        const shown = lines.slice(0, MAX_NOTICE_LINES);
        if (lines.length > MAX_NOTICE_LINES) {
            shown.push(`… y ${lines.length - MAX_NOTICE_LINES} avisos más.`);
        }
        if (persisted === false) {
            shown.push('⚠ Importado solo en esta sesión: no se ha podido guardar en el dispositivo. El texto se conserva para reintentar o exportar antes de cerrar.');
        }
        setNotice(shown.length > 0 ? shown.join('\n') : 'Nada que importar.');
        if (persisted !== false) {
            setImportText('');
            setShowImport(false);
        }
        } finally {
            busyRef.current = false;
            setBusy(false);
        }
    };

    const handleFile = (file: File | undefined) => {
        if (!file) return;
        if (file.size > 512_000) {
            setNotice('Archivo demasiado grande (máx. 512 KB).');
            return;
        }
        file.text().then(runImport).catch(() =>
            setNotice('No se pudo leer el archivo.')
        );
    };

    const inputStyle: React.CSSProperties = {
        backgroundColor: 'rgba(0,0,0,0.2)',
        borderColor: theme.border,
        color: theme.text,
    };

    return (
        <div
            className="rounded-3xl border p-4 mb-4"
            style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
        >
            <div className="flex items-center justify-between gap-2 mb-1">
                <h3 className="text-[15px] font-extrabold flex items-center gap-2" style={{ color: theme.sub }}>
                    <FolderHeart size={15} style={{ color: readableAccent(theme) }} />
                    Tus categorías
                </h3>
                <span className="text-[11px] font-mono" style={{ color: theme.sub }}>
                    {userCategories.length} propias
                </span>
            </div>
            <p className="text-[10px] mb-3" style={{ color: theme.sub }}>
                Crea temas de tu mesa (la familia, el curro, vuestro barrio). Entran en el reparto como una categoría más. Esto es configuración: aquí sí se ven las palabras.
            </p>

            {selectedCategories.length === 0 && userCategories.length > 0 && (
                <p className="text-[10px] leading-snug mb-3 px-1" style={{ color: theme.sub }}>
                    Sin filtro: tus categorías entran todas en el reparto. Tocar una pasa a filtrar solo por ella.
                </p>
            )}

            {notice && (
                <div
                    className="rounded-2xl border p-3 mb-3 text-[11px] whitespace-pre-line animate-in fade-in duration-300"
                    style={{ borderColor: `${theme.accent}50`, backgroundColor: `${theme.accent}0D`, color: theme.text }}
                    role="status"
                >
                    {notice}
                </div>
            )}

            {userCategories.length === 0 && !showForm && (
                <p className="text-[11px] leading-snug mb-3 px-1" style={{ color: theme.sub }}>
                    Todavía no tienes categorías propias. Crea la primera o importa un JSON de otra mesa.
                </p>
            )}

            {userCategories.length > 0 && (
                <ul className="space-y-2 mb-3">
                    {userCategories.map(category => {
                        const isSelected = selectedCategories.length === 0 ||
                            selectedCategories.includes(category.id);
                        return (
                            <li
                                key={category.id}
                                className="flex items-center gap-2 rounded-2xl border p-3"
                                style={{
                                    borderColor: isSelected ? theme.accent : theme.border,
                                    backgroundColor: isSelected ? `${theme.accent}10` : 'rgba(0,0,0,0.12)',
                                }}
                            >
                                <button
                                    onClick={() => onToggleCategory(category.id)}
                                    aria-pressed={isSelected}
                                    className="flex-1 text-left min-w-0 min-h-[44px]"
                                >
                                    <span className="block text-sm font-black truncate" style={{ color: theme.text }}>
                                        {category.name}
                                    </span>
                                    <span className="block text-[11px] font-mono" style={{ color: theme.sub }}>
                                        {category.pairs.length} pares · {isSelected ? 'en juego' : 'fuera del reparto'}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => startEdit(category)}
                                    disabled={showForm || busy}
                                    aria-label={showForm ? `Editar ${category.name}: cierra el formulario primero` : `Editar ${category.name}`}
                                    className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl border active:scale-95 transition-transform disabled:opacity-40"
                                    style={{ borderColor: theme.border, color: theme.sub }}
                                >
                                    <Pencil size={14} />
                                </button>
                                {deleteConfirmId === category.id ? (
                                    <>
                                    <button
                                        type="button"
                                        autoFocus
                                        onClick={() => { setDeleteConfirmId(null); focusAfterRender(`[data-delete-category="${CSS.escape(category.id)}"]`); }}
                                        aria-label={`Cancelar borrado de ${category.name}`}
                                        className="ev-btn min-h-[48px] px-3 text-xs border"
                                        style={{ borderColor: theme.border, color: theme.sub }}
                                    >
                                        No
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const eraLaUnica = selectedCategories.length === 1 && selectedCategories[0] === category.id;
                                            const persisted = onDelete(category.id);
                                            setDeleteConfirmId(null);
                                            focusAfterRender('[data-new-category]');
                                            setNotice(persisted === false
                                                ? `«${category.name}» borrada en esta sesión, pero el borrado no se ha podido guardar en el dispositivo: reaparecerá al reabrir.`
                                                : eraLaUnica
                                                    ? `«${category.name}» borrada. Era la única marcada: ahora entran todas las categorías.`
                                                    : `«${category.name}» borrada.`);
                                        }}
                                        className="ev-btn min-h-[48px] px-3 bg-red-500 text-white text-xs"
                                    >
                                        Borrar
                                    </button>
                                    </>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (deleteConfirmTimeoutRef.current) clearTimeout(deleteConfirmTimeoutRef.current);
                                            setDeleteConfirmId(category.id);
                                            deleteConfirmTimeoutRef.current = window.setTimeout(() => {
                                                setDeleteConfirmId(null);
                                                focusAfterRender(
                                                    `[data-delete-category="${CSS.escape(category.id)}"]`,
                                                    { onlyIfFocusLost: true });
                                            }, CONFIRM_WINDOW_MS);
                                        }}
                                        disabled={showForm || busy}
                                        data-delete-category={category.id}
                                        aria-label={showForm ? `Borrar ${category.name}: cierra el formulario primero` : `Borrar ${category.name}`}
                                        className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl border active:scale-95 transition-transform disabled:opacity-40"
                                        style={{ borderColor: theme.border, color: alertTextColor(theme.text, 'error') }}
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}

            {!showForm && (
                <div className="flex flex-wrap gap-2">
                    <button
                        data-new-category
                        onClick={startCreate}
                        className="ev-btn min-h-[48px] px-3 text-xs"
                        style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                    >
                        <Plus size={14} strokeWidth={3} /> Nueva categoría
                    </button>
                    <button
                        onClick={() => setShowImport(s => !s)} aria-expanded={showImport}
                        className="ev-btn ev-btn-ghost min-h-[48px] px-3 border text-xs"
                        style={{ borderColor: theme.border, color: theme.text }}
                    >
                        <Upload size={14} /> Importar
                    </button>
                    {userCategories.length > 0 && (
                        <>
                            <button
                                onClick={handleExportDownload}
                                className="ev-btn ev-btn-ghost min-h-[48px] px-3 border text-xs"
                                style={{ borderColor: theme.border, color: theme.text }}
                            >
                                <Download size={14} /> Exportar JSON
                            </button>
                            <button
                                onClick={handleExportCopy}
                                className="ev-btn ev-btn-ghost min-h-[48px] px-3 border text-xs"
                                style={{ borderColor: theme.border, color: theme.text }}
                            >
                                {copied ? <Check size={14} strokeWidth={3} /> : <Copy size={14} />}
                                {copied ? 'Copiado' : 'Copiar'}
                            </button>
                        </>
                    )}
                </div>
            )}

            {showImport && !showForm && (
                <div className="mt-3 space-y-2 animate-in fade-in duration-300">
                    <p className="text-[10px]" style={{ color: theme.sub }}>
                        Pega el JSON exportado por Entrevelo o sube el archivo. Si una categoría ya existe, se fusionan solo los pares nuevos.
                    </p>
                    <label htmlFor="user-categories-import" className="sr-only">JSON de categorías a importar</label>
                    <textarea
                        id="user-categories-import"
                        value={importText}
                        onChange={e => setImportText(e.target.value)}
                        placeholder='{"app":"entrevelo","kind":"user-categories",…}'
                        rows={4} maxLength={512000} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                        className="w-full rounded-2xl border p-3 text-[11px] font-mono outline-none"
                        style={inputStyle}
                    />
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => runImport(importText)}
                            disabled={!importText.trim() || busy}
                            className="ev-btn min-h-[48px] px-3 text-xs disabled:opacity-40"
                            style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                        >
                            {busy ? 'Importando…' : 'Importar texto'}
                        </button>
                        <button
                            onClick={() => fileInputRef.current?.click()}
                            className="ev-btn ev-btn-ghost min-h-[48px] px-3 border text-xs"
                            style={{ borderColor: theme.border, color: theme.text }}
                        >
                            Subir archivo
                        </button>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="application/json,.json"
                            aria-label="Archivo JSON de categorías"
                            className="hidden"
                            onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; handleFile(file); }}
                        />
                    </div>
                </div>
            )}

            {showForm && (
                <div className="mt-1 space-y-3 animate-in fade-in duration-300">
                    <div>
                        <label htmlFor="user-category-name" className="ev-eyebrow" style={{ color: theme.sub }}>
                            Nombre de la categoría
                        </label>
                        <input
                            id="user-category-name"
                            value={name}
                            onChange={e => setName(e.target.value)}
                            placeholder="Ej.: Cosas de la abuela" enterKeyHint="next" autoComplete="off"
                            maxLength={40}
                            disabled={busy}
                            className="w-full mt-1 min-h-[48px] rounded-2xl border px-3 py-2.5 text-sm font-bold outline-none"
                            style={inputStyle}
                        />
                    </div>

                    <div className="space-y-3">
                        <p className="text-xs leading-snug" style={{ color: theme.sub }}>
                            Cada par: la palabra que ven los civiles, una señuelo que no se
                            muestra en juego y una pista de una palabra para el impostor.
                        </p>
                        {pairs.map((pair, index) => {
                            const setPair = (patch: Partial<PairDraft>) =>
                                setPairs(prev => prev.map((p, i) => i === index ? { ...p, ...patch } : p));
                            const fieldLabel = "block text-xs font-bold mb-1";
                            const fieldInput = "w-full min-h-[48px] rounded-xl border px-3 py-2.5 text-sm font-bold outline-none";
                            return (
                            <fieldset
                                key={index}
                                aria-label={`Par ${index + 1}`}
                                className="rounded-2xl border p-3 space-y-3"
                                style={{ borderColor: theme.border, backgroundColor: 'rgba(0,0,0,0.08)' }}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span aria-hidden="true" className="text-sm font-extrabold" style={{ color: theme.text }}>
                                        Par {index + 1}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setPairs(prev => prev.filter((_, i) => i !== index))}
                                        disabled={busy}
                                        aria-label={`Quitar par ${index + 1}`}
                                        className="min-h-[44px] px-3 flex items-center gap-1 rounded-lg text-xs font-bold active:scale-95 disabled:opacity-40"
                                        style={{ color: alertTextColor(theme.text, 'error') }}
                                    >
                                        <X size={14} aria-hidden="true" /> Quitar
                                    </button>
                                </div>
                                <div>
                                    <label htmlFor={`pair-${index}-civ`} className={fieldLabel} style={{ color: theme.text }}>
                                        Palabra civil
                                    </label>
                                    <input
                                        id={`pair-${index}-civ`}
                                        value={pair.civ}
                                        onChange={e => setPair({ civ: e.target.value })}
                                        placeholder="La que ven los civiles" maxLength={60} enterKeyHint="next" autoComplete="off"
                                        disabled={busy}
                                        className={fieldInput}
                                        style={inputStyle}
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                    <div className="min-w-0">
                                        <label htmlFor={`pair-${index}-imp`} className={fieldLabel} style={{ color: theme.text }}>
                                            Señuelo
                                        </label>
                                        <input
                                            id={`pair-${index}-imp`}
                                            value={pair.imp}
                                            onChange={e => setPair({ imp: e.target.value })}
                                            placeholder="No se muestra" maxLength={60} enterKeyHint="next" autoComplete="off"
                                            disabled={busy}
                                            className={fieldInput}
                                            style={inputStyle}
                                        />
                                    </div>
                                    <div className="min-w-0">
                                        <label htmlFor={`pair-${index}-hint`} className={fieldLabel} style={{ color: theme.text }}>
                                            Pista
                                        </label>
                                        <input
                                            id={`pair-${index}-hint`}
                                            value={pair.hint}
                                            onChange={e => setPair({ hint: e.target.value })}
                                            placeholder="Una palabra" maxLength={30} enterKeyHint="next" autoComplete="off"
                                            disabled={busy}
                                            className={fieldInput}
                                            style={inputStyle}
                                        />
                                    </div>
                                </div>
                                {(pair.extraHints?.length ?? 0) > 0 && (
                                    <div className="flex items-start justify-between gap-2">
                                        <p className="text-[11px] leading-snug" style={{ color: theme.sub }}>
                                            Pistas extra importadas: {pair.extraHints!.join(' · ')}.
                                            También pueden salirle al impostor; se conservan al guardar.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => setPair({ extraHints: [] })}
                                            disabled={busy}
                                            aria-label={`Quitar pistas extra del par ${index + 1}`}
                                            className="min-h-[44px] px-2 shrink-0 rounded-lg text-xs font-bold disabled:opacity-40"
                                            style={{ color: alertTextColor(theme.text, 'error') }}
                                        >
                                            Quitar
                                        </button>
                                    </div>
                                )}
                            </fieldset>
                            );
                        })}
                        <button
                            type="button"
                            onClick={() => setPairs(prev => [...prev, emptyPair()])}
                            disabled={busy}
                            className="ev-btn ev-btn-ghost min-h-[48px] px-4 border text-sm disabled:opacity-40"
                            style={{ borderColor: theme.border, color: readableAccent(theme) }}
                        >
                            <Plus size={15} strokeWidth={3} aria-hidden="true" /> Añadir par
                        </button>
                    </div>

                    {errors.length > 0 && (
                        <ul ref={errorsRef} tabIndex={-1} className="rounded-2xl border border-red-500/40 bg-red-500/10 p-3 space-y-1" role="alert" aria-label="Errores al guardar la categoría">
                            {errors.map(error => (
                                <li key={error} className="text-[11px] flex gap-1.5" style={{ color: alertTextColor(theme.text, 'error') }}>
                                    <AlertTriangle size={12} className="shrink-0 mt-0.5" /> {error}
                                </li>
                            ))}
                        </ul>
                    )}
                    {warnings.length > 0 && (
                        <ul className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-1">
                            {warnings.map(warning => (
                                <li key={warning} className="text-[11px]" style={{ color: alertTextColor(theme.text, 'warning') }}>· {warning}</li>
                            ))}
                        </ul>
                    )}

                    {confirmingCancel && (
                        <div
                            ref={cancelAlert.panelRef}
                            onKeyDown={cancelAlert.onKeyDown}
                            data-inline-alert
                            role="alertdialog"
                            aria-label="Descartar los cambios del formulario"
                            className="rounded-2xl border p-3 space-y-3"
                            style={{ borderColor: 'rgba(239,68,68,0.4)', backgroundColor: 'rgba(239,68,68,0.06)' }}
                        >
                            <p className="text-sm font-bold" style={{ color: theme.text }}>
                                ¿Descartar los cambios sin guardar?
                            </p>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => cancelAlert.close(resetForm)}
                                    className="ev-btn flex-1 min-h-[48px] text-sm bg-red-600 text-white"
                                >
                                    Descartar
                                </button>
                                <button
                                    type="button"
                                    data-alert-cancel
                                    onClick={() => cancelAlert.close(() => setConfirmingCancel(false))}
                                    className="ev-btn ev-btn-ghost flex-1 min-h-[48px] border text-sm"
                                    style={{ borderColor: theme.border, color: theme.text }}
                                >
                                    Seguir editando
                                </button>
                            </div>
                        </div>
                    )}
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={busy}
                            className="ev-btn ev-btn-primary flex-1 min-h-[52px] text-sm disabled:opacity-40"
                            style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                        >
                            {busy ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Crear categoría'}
                        </button>
                        <button
                            type="button"
                            onClick={handleCancel}
                            disabled={busy}
                            className="ev-btn ev-btn-ghost min-h-[52px] px-4 border text-sm disabled:opacity-40"
                            style={{ borderColor: theme.border, color: theme.sub }}
                        >
                            Cancelar
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};
