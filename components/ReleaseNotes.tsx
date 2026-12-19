import React from 'react';
import { ScrollText, X } from 'lucide-react';
import { ThemeConfig } from '../types';
import { APP_VERSION, RELEASE_NOTES } from '../utils/appVersion';
import { cardSurface, readableAccent } from '../utils/color';
import { useDialogA11y } from '../hooks/useDialog';

interface Props {
    theme: ThemeConfig;
    onClose: () => void;
}

const formatDate = (iso: string): string => {
    const [year, month, day] = iso.split('-').map(Number);
    if (!year || !month || !day) return iso;
    return new Intl.DateTimeFormat('es-ES', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    }).format(new Date(year, month - 1, day));
};

/**
 * Notas de versión: hoja modal desde Ajustes → Sistema y datos.
 * Lee de RELEASE_NOTES (utils/appVersion.ts); añadir una versión
 * nueva es añadir una entrada allí, sin tocar esta vista.
 */
export const ReleaseNotes: React.FC<Props> = ({ theme, onClose }) => {
    const dialogRef = useDialogA11y(true, onClose);

    return (
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="release-notes-title"
            className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center animate-in fade-in duration-200"
            style={{ backgroundColor: 'rgba(0,0,0,0.55)' }}
            onClick={onClose}
        >
            <div
                className="md-sheet-handle w-full max-w-md max-h-[85dvh] flex flex-col border animate-in slide-in-from-bottom-4 duration-300"
                style={{
                    backgroundColor: cardSurface(theme, 'F8'),
                    borderColor: theme.border,
                    borderRadius: '24px 24px 0 0',
                    boxShadow: '0 -12px 48px -12px rgba(0,0,0,0.45)',
                    marginBottom: 'env(safe-area-inset-bottom)',
                }}
                onClick={e => e.stopPropagation()}
            >
                <div className="flex items-start gap-3 px-5 pt-5 pb-3">
                    <span
                        aria-hidden="true"
                        className="shrink-0 w-10 h-10 rounded-full border flex items-center justify-center"
                        style={{ borderColor: theme.border, color: readableAccent(theme) }}
                    >
                        <ScrollText size={18} />
                    </span>
                    <div className="flex-1 min-w-0">
                        <h2
                            id="release-notes-title"
                            data-dialog-initial
                            tabIndex={-1}
                            className="text-lg font-black leading-tight outline-none"
                            style={{ color: theme.text }}
                        >
                            Notas de versión
                        </h2>
                        <p className="text-sm font-semibold" style={{ color: theme.sub }}>
                            Versión actual: v{APP_VERSION}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Cerrar notas de versión"
                        className="shrink-0 w-11 h-11 -mr-2 -mt-1 rounded-full flex items-center justify-center active:scale-95 transition-transform"
                        style={{ color: theme.sub }}
                    >
                        <X size={20} />
                    </button>
                </div>

                <div className="overflow-y-auto no-scrollbar px-5 pb-6 space-y-6">
                    {RELEASE_NOTES.map((entry, index) => (
                        <section key={entry.version} aria-label={`Versión ${entry.version}`}>
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                                <h3 className="text-base font-black" style={{ color: theme.text }}>
                                    Versión {entry.version}
                                </h3>
                                {index === 0 && entry.version === APP_VERSION && (
                                    <span
                                        className="px-2 py-0.5 rounded-full border text-[11px] font-bold"
                                        style={{
                                            borderColor: theme.border,
                                            color: readableAccent(theme),
                                            backgroundColor: cardSurface(theme, 'E6'),
                                        }}
                                    >
                                        Actual
                                    </span>
                                )}
                                {entry.date && (
                                    <span className="text-xs font-semibold" style={{ color: theme.sub }}>
                                        {formatDate(entry.date)}
                                    </span>
                                )}
                            </div>
                            <ul className="mt-2 space-y-2">
                                {entry.notes.map(note => (
                                    <li
                                        key={note}
                                        className="flex gap-2.5 text-sm leading-relaxed"
                                        style={{ color: theme.text }}
                                    >
                                        <span
                                            aria-hidden="true"
                                            className="mt-[9px] shrink-0 w-1.5 h-1.5 rounded-full"
                                            style={{ backgroundColor: readableAccent(theme) }}
                                        />
                                        <span>{note}</span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))}
                </div>
            </div>
        </div>
    );
};
