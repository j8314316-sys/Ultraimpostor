
import React, { useEffect, useState } from 'react';
import { ThemeConfig, Player } from '../types';
import { X, Search, UserPlus, Trash2, Check, Database } from 'lucide-react';
import { getPlayerColorForName, getPlayerInitials } from '../utils/playerHelpers';
import { normalizePlayerName } from '../utils/identity';
import { focusAfterRender, useDialogA11y, useInitialFocus } from '../hooks/useDialog';
import { useDelayedUnmount } from '../hooks/useDelayedUnmount';
import { matchesSearchText } from '../utils/searchText';
import { alertTextColor, readableAccent, cardSurface } from '../utils/color';
import { GAME_LIMITS } from '../constants';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    savedPlayers: string[];
    currentPlayers: Player[];
    onAddPlayer: (name: string) => boolean;
    onRemoveFromBank: (name: string) => void;
    theme: ThemeConfig;
}

export const PlayerBank: React.FC<Props> = ({
    isOpen,
    onClose,
    savedPlayers,
    currentPlayers,
    onAddPlayer,
    onRemoveFromBank,
    theme
}) => {
    const [searchQuery, setSearchQuery] = useState('');
    const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
    const [addNotice, setAddNotice] = useState<string | null>(null);
    const roomFull = currentPlayers.length >= GAME_LIMITS.MAX_PLAYERS;
    const handleClose = () => onClose();
    // Reseteo al abrir, no al cerrar: con la salida animada el
    // contenido no debe cambiar mientras se desvanece.
    useEffect(() => {
        if (isOpen) {
            setSearchQuery('');
            setConfirmDelete(null);
            setAddNotice(null);
        }
    }, [isOpen]);
    const mounted = useDelayedUnmount(isOpen, 200);
    const dialogRef = useDialogA11y(isOpen, handleClose);
    // Al pedir borrado, los botones se sustituyen: el foco va a
    // Cancelar (opción segura) en vez de perderse a <body>.
    const cancelDeleteRef = useInitialFocus<HTMLButtonElement>(confirmDelete);
    // Sin foco inicial en el buscador: abrir el banco no debe robar
    // el teclado; el foco entra en el título (data-dialog-initial).
    const searchRef = useInitialFocus<HTMLInputElement>(null);

    if (!mounted) return null;

    // Búsqueda sin acentos: «jose» encuentra «José».
    const filteredPlayers = savedPlayers.filter(name =>
        matchesSearchText(name, searchQuery)
    );

    const isPlayerInGame = (name: string) => {
        return currentPlayers.some(p => normalizePlayerName(p.name) === normalizePlayerName(name));
    };

    return (
        <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Banco de jugadores" aria-hidden={!isOpen || undefined} className={`fixed inset-0 z-[60] flex items-center justify-center p-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-6 ${isOpen ? 'animate-in fade-in duration-300' : 'ev-exit-zoom'}`}>
            {/* Backdrop */}
            <div 
                className="absolute inset-0 bg-black/60 transition-opacity"
                onClick={handleClose}
            />

            {/* Modal Content */}
            <div 
                className="relative w-full max-w-md h-[80dvh] max-h-full flex flex-col rounded-3xl border shadow-2xl overflow-hidden animate-in zoom-in-95 duration-300"
                style={{ 
                    background: theme.bg, 
                    borderColor: theme.border 
                }}
            >
                {/* Header */}
                <div className="flex items-center justify-between p-5 border-b shrink-0"
                    style={{ borderColor: theme.border, backgroundColor: cardSurface(theme, 'F0') }}>
                    <div className="flex items-center gap-3">
                        <div className="p-2 rounded-xl bg-white/5 border border-white/10">
                            <Database size={20} style={{ color: readableAccent(theme) }} />
                        </div>
                        <div>
                            <h2 tabIndex={-1} data-dialog-initial className="ev-section-title" style={{ color: theme.text }}>
                                Banco de jugadores
                            </h2>
                            <p className="text-[10px] font-bold" style={{ color: theme.sub }}>
                                {savedPlayers.length} perfiles guardados
                            </p>
                        </div>
                    </div>
                    <button
                        type="button" aria-label="Cerrar banco de jugadores"
                        onClick={handleClose}
                        className="w-11 h-11 shrink-0 flex items-center justify-center rounded-full hover:bg-white/5 transition-colors active:bg-white/5"
                        style={{ color: theme.text }}
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Search Bar */}
                <div className="p-4 border-b shrink-0" style={{ borderColor: theme.border, backgroundColor: theme.cardBg }}>
                    <div className="relative group">
                        <Search 
                            size={16} 
                            className="absolute left-4 top-1/2 -translate-y-1/2 transition-colors group-focus-within:text-white"
                            style={{ color: theme.sub }} 
                        />
                        <label htmlFor="player-bank-search" className="sr-only">Buscar jugador guardado</label>
                        <input
                            ref={searchRef}
                            id="player-bank-search"
                            type="search"
                            enterKeyHint="search"
                            autoComplete="off"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Buscar jugador…"
                            className="w-full pl-11 pr-14 py-3 rounded-xl outline-none text-sm font-bold transition-all border bg-black/20 focus:bg-black/30"
                            style={{
                                color: theme.text,
                                borderColor: theme.border
                            }}
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                aria-label="Limpiar búsqueda del banco"
                                onClick={() => { setSearchQuery(''); searchRef.current?.focus({ preventScroll: true }); }}
                                className="absolute right-1 top-1/2 -translate-y-1/2 w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg"
                                style={{ color: theme.sub }}
                            >
                                <X size={16} strokeWidth={2.5} />
                            </button>
                        )}
                    </div>
                </div>

                {roomFull && (
                    <p role="status" className="px-4 py-2.5 text-xs font-bold border-b shrink-0" style={{ borderColor: theme.border, backgroundColor: `${theme.accent}15`, color: readableAccent(theme) }}>
                        Sala completa ({currentPlayers.length}/{GAME_LIMITS.MAX_PLAYERS}): quita a alguien de la mesa para añadir más.
                    </p>
                )}
                {addNotice && (
                    <p role="status" className="px-4 py-2.5 text-xs font-bold border-b shrink-0" style={{ borderColor: theme.border, color: alertTextColor(theme.text, 'warning') }}>
                        {addNotice}
                    </p>
                )}

                {/* List */}
                <div className="flex-1 overflow-y-auto p-4 space-y-2 no-scrollbar" role="list" aria-label="Jugadores guardados">
                    {filteredPlayers.length === 0 ? (
                        <div className="md-empty-state flex flex-col items-center justify-center h-full text-center py-10">
                            <Database size={48} strokeWidth={1} className="mb-4 opacity-30" style={{ color: theme.text }} />
                            <p className="text-sm font-bold" style={{ color: theme.text }}>
                                {searchQuery ? 'Sin resultados' : 'El banco está vacío'}
                            </p>
                            <p className="text-[10px] mt-2 max-w-[200px] break-words" style={{ color: theme.sub }}>
                                {searchQuery
                                    ? `Ningún perfil guardado coincide con «${searchQuery}».`
                                    : 'Guarda jugadores desde la pantalla principal para verlos aquí.'}
                            </p>
                        </div>
                    ) : (
                        filteredPlayers.map((name) => {
                            const inGame = isPlayerInGame(name);
                            const isDeleting = confirmDelete === name;
                            const avatarColor = getPlayerColorForName(name, theme);

                            return (
                                <div 
                                    key={name}
                                    className="md-bank-row group flex items-center justify-between p-2 pl-3 rounded-xl border transition-all hover:border-white/20 hover:bg-white/5 active:border-white/20 active:bg-white/5"
                                    style={{ 
                                        backgroundColor: theme.cardBg,
                                        borderColor: isDeleting ? '#ef4444' : theme.border
                                    }}
                                >
                                    <div className="flex items-center gap-3 overflow-hidden">
                                        <div 
                                            className="md-bank-avatar w-11 h-11 rounded-lg flex items-center justify-center shrink-0 font-black text-sm transition-colors duration-200"
                                            style={{ 
                                                backgroundColor: avatarColor.bg, 
                                                color: avatarColor.text 
                                            }}
                                        >
                                            {getPlayerInitials(name)}
                                        </div>
                                        <span className="font-bold text-sm truncate" style={{ color: theme.text }}>
                                            {name}
                                        </span>
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0">
                                        {isDeleting ? (
                                            <div className="flex items-center gap-2 animate-in slide-in-from-right duration-200">
                                                <span className="text-[10px] font-bold uppercase mr-1" style={{ color: alertTextColor(theme.text, 'error') }}>¿Borrar?</span>
                                                <button
                                                    ref={cancelDeleteRef}
                                                    type="button"
                                                    aria-label={`Cancelar borrado de ${name}`}
                                                    onClick={() => { setConfirmDelete(null); focusAfterRender(`[data-delete-bank="${CSS.escape(name)}"]`); }}
                                                    className="w-11 h-11 flex items-center justify-center rounded-lg border transition-colors"
                                                    style={{ borderColor: theme.border, color: theme.text }}
                                                    title="Cancelar"
                                                >
                                                    <X size={14} />
                                                </button>
                                                <button
                                                    type="button"
                                                    aria-label={`Confirmar borrado de ${name} del banco`}
                                                    onClick={() => {
                                                        onRemoveFromBank(name);
                                                        setConfirmDelete(null);
                                                        requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true }));
                                                    }}
                                                    className="w-11 h-11 flex items-center justify-center rounded-lg bg-red-500 hover:bg-red-600 transition-colors shadow-lg active:bg-red-600"
                                                    title="Confirmar"
                                                >
                                                    <Trash2 size={14} className="text-white" />
                                                </button>
                                            </div>
                                        ) : (
                                            <>
                                                <button
                                                    type="button"
                                                    data-delete-bank={name}
                                                    aria-label={`Eliminar a ${name} del banco`}
                                                    onClick={() => setConfirmDelete(name)}
                                                    className="w-11 h-11 flex items-center justify-center rounded-lg opacity-60 hover:opacity-100 focus-visible:opacity-100 hover:bg-red-500/20 transition-all active:opacity-100 active:bg-red-500/20"
                                                    style={{ color: theme.sub }}
                                                    title="Eliminar del banco"
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                                
                                                <button
                                                    type="button"
                                                    aria-label={inGame ? `${name} ya está en juego` : roomFull ? `Sala completa: no se puede añadir a ${name}` : `Añadir a ${name} a la mesa`}
                                                    onClick={() => {
                                                        if (inGame || roomFull) return;
                                                        if (onAddPlayer(name)) {
                                                            setAddNotice(null);
                                                            requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true }));
                                                        } else {
                                                            setAddNotice(`No se pudo añadir a ${name}: sala completa o ya está en la mesa.`);
                                                        }
                                                    }}
                                                    disabled={inGame || roomFull}
                                                    className={`
                                                        ev-btn min-h-[48px] px-4 text-sm
                                                        ${inGame
                                                            ? 'bg-green-500/10 border border-green-500/20 cursor-default'
                                                            : roomFull
                                                                ? 'border cursor-not-allowed'
                                                                : 'border active:scale-95 shadow-sm'
                                                        }
                                                    `}
                                                    style={inGame
                                                        ? { color: alertTextColor(theme.text, 'success') }
                                                        : { color: theme.text, borderColor: theme.border, backgroundColor: theme.cardBg }}
                                                >
                                                    {inGame ? (
                                                        <>
                                                            <Check size={14} strokeWidth={3} />
                                                            <span className="hidden sm:inline">En juego</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <UserPlus size={14} />
                                                            <span>Añadir</span>
                                                        </>
                                                    )}
                                                </button>
                                            </>
                                        )}
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
                
                {/* Footer Info */}
                <div className="p-3 border-t flex justify-center" style={{ borderColor: theme.border, backgroundColor: cardSurface(theme, 'E6') }}>
                    <p className="text-[10px] text-center" style={{ color: theme.sub }}>
                        Los jugadores guardados se mantienen entre sesiones
                    </p>
                </div>
            </div>
        </div>
    );
};
