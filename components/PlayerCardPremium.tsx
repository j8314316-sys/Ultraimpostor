import React, { memo } from 'react';
import { Player, ThemeConfig } from '../types';
import { X, ChevronUp, ChevronDown, Palette } from 'lucide-react';
import { getPlayerColor } from '../utils/playerHelpers';

interface PlayerCardPremiumProps {
  player: Player;
  index: number;
  total: number;
  onRemove: (id: string) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  isEditing: boolean;
  className?: string;
  /** Sala grande o texto grande: menos relleno, nombre más ancho. */
  compact?: boolean;
  onCycleColor: (id: string) => void;
  /** Tema activo: la tarjeta se tiñe según su paleta. */
  theme: ThemeConfig;
}

// Memo: teclear un nombre re-renderiza SetupView entero; con props
// estables (callbacks de actions/handleMovePlayer) las tarjetas
// no se repintan al teclear.
export const PlayerCardPremium: React.FC<PlayerCardPremiumProps> = memo(({
  player, index, total, onRemove, onMove, isEditing, className, compact, onCycleColor, theme
}) => {

  const colorIndex = player.avatarIdx !== undefined ? player.avatarIdx : index;
  const avatarColor = getPlayerColor(colorIndex, theme);

  return (
    <div
      className={`relative group min-w-0 max-w-full animate-in slide-in-from-left fade-in duration-300 ${className || ''}`}
    >
      <div
        className={`md-player-card relative overflow-hidden ev-inner transition-colors duration-200 ${
          compact ? 'p-1.5' : 'p-2'
        } ${isEditing ? 'pr-1' : ''}`}
        style={{
          backgroundColor: avatarColor.bg,
          // Tarjeta teñida según el tema (tono del jugador intacto,
          // saturación/luminosidad de la paleta). El filo en la tinta
          // legible del propio color sigue despegándola del fondo
          // donde el tinte se acerca a una parada del degradado.
          border: `1px solid ${avatarColor.text}59`,
          boxShadow: `0 4px 12px -6px ${avatarColor.bg}80`,
          animationDelay: `${index * 50}ms`
        }}
      >
        <div className="absolute inset-0 opacity-10" style={{ background: 'linear-gradient(135deg, rgba(255,255,255,0.2), transparent)' }} />
        <div
          className="absolute -right-4 -top-4 w-20 h-20 opacity-5"
          style={{ background: 'radial-gradient(circle, white 2px, transparent 2px)', backgroundSize: '10px 10px' }}
        />

        {/* En edición los controles bajan a su propia fila: la tarjeta
            sigue a media columna y el nombre no queda aplastado. */}
        <div className={`relative z-10 flex items-center ${compact ? 'gap-1.5' : 'gap-1.5'} ${isEditing ? 'flex-wrap' : ''}`}>
          <span
            aria-label={`Posición ${index + 1} en el orden de paso`}
            title={`Orden de paso: ${index + 1}`}
            className={`${compact ? 'w-5 h-5' : 'w-6 h-6'} rounded-full flex items-center justify-center ev-nums text-[11px] font-extrabold shrink-0`}
            style={{
              color: avatarColor.text,
              // El velo del distintivo va en el lado contrario a la
              // tinta: con tinta negra sobre pastel, un velo negro
              // hundía el número por debajo de AA.
              backgroundColor: avatarColor.text === '#000000'
                ? 'rgba(255,255,255,0.35)'
                : 'rgba(0,0,0,0.25)',
            }}
          >
            {index + 1}
          </span>

          <span title={player.name} className={`flex-1 min-w-0 font-bold text-sm leading-tight break-words line-clamp-2 ${isEditing ? '' : 'pr-11'}`} style={{ color: avatarColor.text }}>
            {player.name}
          </span>

          {isEditing ? (
            <div className="flex flex-wrap items-center gap-1.5 shrink-0 w-full justify-end">
              <button
                type="button"
                aria-label={`Cambiar color de ${player.name}`}
                onClick={(e) => { e.stopPropagation(); onCycleColor(player.id); }}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center bg-black/20 hover:bg-black/40 transition-all active:scale-95 active:bg-black/40"
                style={{ color: avatarColor.text }}
                title="Cambiar color"
              >
                <Palette size={14} strokeWidth={2.5} />
              </button>
              <div className="w-px h-6 bg-white/20" />
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  aria-label={`Subir a ${player.name} en el orden de paso`}
                  data-player-action="move-up" data-player-id={player.id}
                  onClick={(e) => { e.stopPropagation(); onMove(index, -1); }}
                  disabled={index === 0}
                  className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded hover:bg-white/20 disabled:opacity-30 disabled:hover:bg-transparent transition-colors active:bg-white/20"
                  style={{ color: avatarColor.text }}
                >
                  <ChevronUp size={16} strokeWidth={3} />
                </button>
                <button
                  type="button"
                  aria-label={`Bajar a ${player.name} en el orden de paso`}
                  data-player-action="move-down" data-player-id={player.id}
                  onClick={(e) => { e.stopPropagation(); onMove(index, 1); }}
                  disabled={index === total - 1}
                  className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded hover:bg-white/20 disabled:opacity-30 disabled:hover:bg-transparent transition-colors active:bg-white/20"
                  style={{ color: avatarColor.text }}
                >
                  <ChevronDown size={16} strokeWidth={3} />
                </button>
              </div>
              <button
                type="button"
                aria-label={`Quitar a ${player.name}`} data-player-action="remove" data-player-id={player.id}
                onClick={(e) => { e.stopPropagation(); onRemove(player.id); }}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center bg-white/10 hover:bg-red-500/80 transition-all duration-200 shrink-0 active:bg-red-500/80"
                style={{ color: avatarColor.text }}
              >
                <X size={16} strokeWidth={3} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              aria-label={`Quitar a ${player.name}`} data-player-action="remove" data-player-id={player.id}
              onClick={(e) => { e.stopPropagation(); onRemove(player.id); }}
              className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 min-w-[44px] min-h-[44px] rounded-md flex items-center justify-center opacity-80 hover:opacity-100 transition-all duration-200 hover:bg-white/20 active:scale-90 shrink-0 active:opacity-100 active:bg-white/20"
              style={{ color: avatarColor.text }}
            >
              <X size={14} strokeWidth={3} />
            </button>
          )}
        </div>

      </div>
    </div>
  );
});
