import React, { useRef, useState } from 'react';
import { ThemeConfig, UserCategory, CategoryData } from '../types';
import { UserCategoryInput, MergeReport, ImportEntryError } from '../utils/userCategories';
import { readableOn, alertTextColor, readableAccent } from '../utils/color';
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
    ) => Promise<{ ok: boolean; errors: string[]; warnings: string[]; id?: string }>;
    onDelete: (id: string) => void;
    onImport: (text: string) => Promise<{
        report: MergeReport;
        errors: ImportEntryError[];
        warnings: string[];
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
    const fileInputRef = useRef<HTMLInputElement>(null);
    const deleteConfirmTimeoutRef = useRef<number | null>(null);

    const resetForm = () => {
        setEditingId(null);
        setShowForm(false);
        setName('');
        setPairs([emptyPair(), emptyPair(), emptyPair()]);
        setErrors([]);
        setWarnings([]);
    };

    const startCreate = () => {
        resetForm();
        setShowForm(true);
    };

    const startEdit = (category: UserCategory) => {
        setEditingId(category.id);
        setName(category.name);
        setPairs(category.pairs.map(p => ({
            civ: p.civ,
            imp: p.imp,
            hint: (p.hints && p.hints[0]) || p.hint || '',
            extraHints: (p.hints || []).slice(1),
        })));
        setErrors([]);
        setWarnings([]);
        setShowForm(true);
    };

    // Guardar/importar esperan al catálogo diferido (aviso de par
    // duplicado): guarda anti-doble-toque mientras tanto.
    const busyRef = useRef(false);
    const handleSave = async () => {
        if (busyRef.current) return;
        busyRef.current = true;
        try {
        const filled = pairs.filter(p => p.civ.trim() || p.imp.trim() || p.hint.trim());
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
        if (result.ok) {
            setNotice(editingId
                ? `«${name.trim()}» actualizada.`
                : `«${name.trim()}» creada y en juego.`);
            resetForm();
        }
        } finally {
            busyRef.current = false;
        }
    };

    const handleExportDownload = () => {
        const blob = new Blob([onExportText()], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'entrevelo-categorias-propias.json';
        a.click();
        URL.revokeObjectURL(url);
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
        try {
        const { report, errors: importErrors, warnings: importWarnings } = await onImport(text);
        const lines: string[] = [];
        if (report.created.length > 0) {
            lines.push(`Creadas: ${report.created.join(', ')}.`);
        }
        for (const merged of report.mergedInto) {
            lines.push(`«${merged.name}»: ${merged.addedPairs} pares nuevos, ${merged.skippedPairs} ya existían.`);
        }
        for (const skipped of report.skipped) {
            lines.push(`«${skipped.name}» omitida: ${skipped.reason}`);
        }
        for (const error of importErrors) {
            lines.push(`⚠ ${error.name ? `«${error.name}»` : `Entrada ${error.index + 1}`}: ${error.message}`);
        }
        lines.push(...importWarnings.map(w => `· ${w}`));
        setNotice(lines.length > 0 ? lines.join('\n') : 'Nada que importar.');
        setImportText('');
        setShowImport(false);
        } finally {
            busyRef.current = false;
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
                <h3 className="text-xs font-black uppercase tracking-[0.2em] flex items-center gap-2" style={{ color: theme.sub }}>
                    <FolderHeart size={15} style={{ color: readableAccent(theme) }} />
                    Tus categorías
                </h3>
                <span className="text-[9px] font-mono" style={{ color: theme.sub }}>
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
                                    <span className="block text-[9px] font-mono" style={{ color: theme.sub }}>
                                        {category.pairs.length} pares · {isSelected ? 'en juego' : 'fuera del reparto'}
                                    </span>
                                </button>
                                <button
                                    onClick={() => startEdit(category)}
                                    aria-label={`Editar ${category.name}`}
                                    className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl border active:scale-95 transition-transform"
                                    style={{ borderColor: theme.border, color: theme.sub }}
                                >
                                    <Pencil size={14} />
                                </button>
                                {deleteConfirmId === category.id ? (
                                    <button
                                        onClick={() => {
                                            const eraLaUnica = selectedCategories.length === 1 && selectedCategories[0] === category.id;
                                            onDelete(category.id);
                                            setDeleteConfirmId(null);
                                            setNotice(eraLaUnica
                                                ? `«${category.name}» borrada. Era la única marcada: ahora entran todas las categorías.`
                                                : `«${category.name}» borrada.`);
                                        }}
                                        className="px-3 min-h-[44px] rounded-xl bg-red-500 text-white text-[10px] font-black uppercase active:scale-95 transition-transform"
                                    >
                                        Borrar
                                    </button>
                                ) : (
                                    <button
                                        onClick={() => {
                                            if (deleteConfirmTimeoutRef.current) clearTimeout(deleteConfirmTimeoutRef.current);
                                            setDeleteConfirmId(category.id);
                                            deleteConfirmTimeoutRef.current = window.setTimeout(() => setDeleteConfirmId(null), 10000);
                                        }}
                                        aria-label={`Borrar ${category.name}`}
                                        className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl border active:scale-95 transition-transform"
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
                        onClick={startCreate}
                        className="flex items-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-xl text-[10px] font-black uppercase tracking-wider active:scale-95 transition-transform"
                        style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                    >
                        <Plus size={14} strokeWidth={3} /> Nueva categoría
                    </button>
                    <button
                        onClick={() => setShowImport(s => !s)} aria-expanded={showImport}
                        className="flex items-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-xl border text-[10px] font-black uppercase tracking-wider active:scale-95 transition-transform"
                        style={{ borderColor: theme.border, color: theme.text }}
                    >
                        <Upload size={14} /> Importar
                    </button>
                    {userCategories.length > 0 && (
                        <>
                            <button
                                onClick={handleExportDownload}
                                className="flex items-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-xl border text-[10px] font-black uppercase tracking-wider active:scale-95 transition-transform"
                                style={{ borderColor: theme.border, color: theme.text }}
                            >
                                <Download size={14} /> Exportar JSON
                            </button>
                            <button
                                onClick={handleExportCopy}
                                className="flex items-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-xl border text-[10px] font-black uppercase tracking-wider active:scale-95 transition-transform"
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
                            onClick={() => runImport(importText)}
                            disabled={!importText.trim()}
                            className="px-3 py-2.5 min-h-[44px] rounded-xl text-[10px] font-black uppercase tracking-wider disabled:opacity-40 active:scale-95 transition-transform"
                            style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                        >
                            Importar texto
                        </button>
                        <button
                            onClick={() => fileInputRef.current?.click()}
                            className="px-3 py-2.5 min-h-[44px] rounded-xl border text-[10px] font-black uppercase tracking-wider active:scale-95 transition-transform"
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
                        <label htmlFor="user-category-name" className="text-[9px] font-black uppercase tracking-widest" style={{ color: theme.sub }}>
                            Nombre de la categoría
                        </label>
                        <input
                            id="user-category-name"
                            value={name}
                            onChange={e => setName(e.target.value)}
                            placeholder="Ej.: Cosas de la abuela" enterKeyHint="next" autoComplete="off"
                            maxLength={40}
                            className="w-full mt-1 min-h-[44px] rounded-2xl border px-3 py-2.5 text-sm font-bold outline-none"
                            style={inputStyle}
                        />
                    </div>

                    <div className="space-y-2">
                        <p className="text-[9px] font-black uppercase tracking-widest" style={{ color: theme.sub }}>
                            Pares: palabra civil · palabra señuelo (no se muestra) · pista (una palabra)
                        </p>
                        {pairs.map((pair, index) => (
                            <div key={index} className="flex gap-1.5 items-center">
                                <input
                                    value={pair.civ}
                                    onChange={e => setPairs(prev => prev.map((p, i) => i === index ? { ...p, civ: e.target.value } : p))}
                                    placeholder="Civil" maxLength={60} enterKeyHint="next" autoComplete="off"
                                    aria-label={`Par ${index + 1}: palabra civil`}
                                    className="flex-1 min-w-0 min-h-[44px] rounded-xl border px-2.5 py-2 text-xs font-bold outline-none"
                                    style={inputStyle}
                                />
                                <input
                                    value={pair.imp}
                                    onChange={e => setPairs(prev => prev.map((p, i) => i === index ? { ...p, imp: e.target.value } : p))}
                                    placeholder="Señuelo" maxLength={60} enterKeyHint="next" autoComplete="off"
                                    aria-label={`Par ${index + 1}: palabra señuelo, no se muestra en juego`}
                                    className="flex-1 min-w-0 min-h-[44px] rounded-xl border px-2.5 py-2 text-xs font-bold outline-none"
                                    style={inputStyle}
                                />
                                <input
                                    value={pair.hint}
                                    onChange={e => setPairs(prev => prev.map((p, i) => i === index ? { ...p, hint: e.target.value } : p))}
                                    placeholder="Pista" maxLength={30} enterKeyHint="next" autoComplete="off"
                                    aria-label={`Par ${index + 1}: pista`}
                                    className="flex-1 min-w-0 min-h-[44px] rounded-xl border px-2.5 py-2 text-xs font-bold outline-none"
                                    style={inputStyle}
                                />
                                <button
                                    onClick={() => setPairs(prev => prev.filter((_, i) => i !== index))}
                                    aria-label={`Quitar par ${index + 1}`}
                                    className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg opacity-60 active:scale-95"
                                    style={{ color: theme.sub }}
                                >
                                    <X size={14} />
                                </button>
                            </div>
                        ))}
                        <button
                            onClick={() => setPairs(prev => [...prev, emptyPair()])}
                            className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider active:scale-95 transition-transform"
                            style={{ color: readableAccent(theme) }}
                        >
                            <Plus size={13} strokeWidth={3} /> Añadir par
                        </button>
                    </div>

                    {errors.length > 0 && (
                        <ul className="rounded-2xl border border-red-500/40 bg-red-500/10 p-3 space-y-1" role="alert">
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

                    <div className="flex gap-2">
                        <button
                            onClick={handleSave}
                            className="flex-1 py-3 min-h-[44px] rounded-2xl text-[11px] font-black uppercase tracking-wider active:scale-95 transition-transform"
                            style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                        >
                            {editingId ? 'Guardar cambios' : 'Crear categoría'}
                        </button>
                        <button
                            onClick={resetForm}
                            className="px-4 py-3 rounded-2xl border text-[11px] font-black uppercase tracking-wider active:scale-95 transition-transform"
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
