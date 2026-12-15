import React, { useState, useRef } from 'react';
import { ThemeConfig, CategoryPreset } from '../../types';
import { useDialogA11y } from '../../hooks/useDialog';
import { readableOn, alertTextColor } from '../../utils/color';
import { normalizePlayerName } from '../../utils/identity';

interface Props {
    selectedCategories: string[];
    theme: ThemeConfig;
    /** Nombres de conjuntos ya guardados (sin duplicados). */
    existingNames?: string[];
    /** Tope de conjuntos guardados (el saneado poda por encima). */
    maxPresets?: number;
    onSave: (preset: CategoryPreset) => void;
    onClose: () => void;
}

export const SavePresetModal: React.FC<Props> = ({ selectedCategories, theme, existingNames = [], maxPresets = 50, onSave, onClose }) => {
    const [name, setName] = useState('');
    const [emoji, setEmoji] = useState('');
    const [error, setError] = useState<string | null>(null);
    const nameRef = useRef<HTMLInputElement>(null);
    const dialogRef = useDialogA11y(true, onClose);

    const handleSave = () => {
        const trimmedName = name.trim();
        if (!trimmedName) {
            nameRef.current?.focus();
            return;
        }
        // Sin esto, el conjunto 51 parecía guardarse y el saneado
        // lo podaba en silencio al recargar; y dos conjuntos con el
        // mismo nombre eran indistinguibles en la lista.
        if (existingNames.length >= maxPresets) {
            setError(`Ya hay ${maxPresets} conjuntos guardados: borra uno antes de guardar otro.`);
            return;
        }
        const key = normalizePlayerName(trimmedName);
        if (existingNames.some(existing => normalizePlayerName(existing) === key)) {
            setError('Ya hay un conjunto con ese nombre.');
            nameRef.current?.focus();
            return;
        }
        const preset: CategoryPreset = {
            id: Date.now().toString(),
            name: trimmedName,
            emoji: emoji.trim() || '⭐',
            categories: [...selectedCategories],
            createdAt: Date.now()
        };
        onSave(preset);
        onClose();
    };

    return (
        <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Guardar conjunto de categorías" className="fixed inset-0 z-[60] flex justify-center p-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] overflow-y-auto bg-black/60 animate-in fade-in duration-200" onClick={onClose}>
            <div
                className="w-full max-w-sm m-auto p-6 rounded-3xl border shadow-2xl animate-in zoom-in-95 duration-300"
                style={{ background: theme.bg, borderColor: theme.border }}
                onClick={e => e.stopPropagation()}
            >
                <h3 className="text-lg font-extrabold mb-1" style={{ color: theme.text }}>Guardar conjunto</h3>
                <p className="text-xs mb-4" style={{ color: theme.sub }}>
                    {selectedCategories.length} categoría{selectedCategories.length === 1 ? '' : 's'} marcada{selectedCategories.length === 1 ? '' : 's'}
                </p>

                <label htmlFor="category-set-name" className="block text-xs font-bold mb-1" style={{ color: theme.text }}>Nombre del conjunto</label>
                <input
                    id="category-set-name"
                    ref={nameRef}
                    type="text"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleSave()}
                    placeholder="Ej.: Fiesta loca" enterKeyHint="done" autoComplete="off"
                    aria-invalid={!!error} aria-describedby={error ? 'category-set-error' : undefined}
                    className="w-full px-4 py-3 rounded-xl mb-3 outline-none text-sm font-bold border focus:border-white/50 transition-colors"
                    style={{ backgroundColor: theme.cardBg, color: theme.text, borderColor: name ? theme.accent : theme.border }}
                    autoFocus
                    maxLength={30}
                />

                <label htmlFor="category-set-emoji" className="block text-xs font-bold mb-1" style={{ color: theme.text }}>Emoji del conjunto</label>
                <input
                    id="category-set-emoji"
                    type="text"
                    value={emoji}
                    onChange={e => setEmoji(e.target.value)}
                    placeholder="Emoji (ej: 🍕)" enterKeyHint="done" autoComplete="off"
                    maxLength={8}
                    className="w-full px-4 py-3 min-h-[52px] rounded-xl mb-6 outline-none text-center text-2xl border transition-colors"
                    style={{ backgroundColor: theme.cardBg, color: theme.text, borderColor: theme.border }}
                />

                {error && (
                    <p id="category-set-error" role="alert" className="text-[11px] font-bold mb-3" style={{ color: alertTextColor(theme.text, 'error') }}>
                        {error}
                    </p>
                )}
                <div className="flex gap-3">
                    <button
                        type="button"
                        onClick={onClose}
                        className="ev-btn ev-btn-ghost flex-1 min-h-[52px] border text-sm"
                        style={{ borderColor: theme.border, color: theme.text, backgroundColor: theme.cardBg }}
                    >
                        Cancelar
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={!name.trim()}
                        className="ev-btn flex-1 min-h-[52px] text-sm shadow-lg disabled:opacity-40"
                        style={{ backgroundColor: theme.accent, color: readableOn(theme.accent) }}
                    >
                        Guardar
                    </button>
                </div>
            </div>
        </div>
    );
};
