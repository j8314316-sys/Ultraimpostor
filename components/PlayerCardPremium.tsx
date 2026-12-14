import React, { memo, useState } from 'react';
import { readableAccent } from '../utils/color';
import { Player, ThemeConfig } from '../types';
import { X, ChevronUp, ChevronDown, Palette, TrendingUp, Crown, Shield } from 'lucide-react';
import { getPlayerColor } from '../utils/playerHelpers';

interface PlayerCardPremiumProps {
  player: Player;
  index: number;
  total: number;
  theme: ThemeConfig;
  onRemove: (id: string) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  isEditing: boolean;
  className?: string;
  stats?: { games: number; impostorTimes: number; civilStreak: number } | null;
  onCycleColor: (id: string) => void;
}

// Memo: teclear un nombre re-renderiza SetupView entero; con props
// estables (callbacks de actions/handleMovePlayer, stats del memo
// playerVaults, tema memoizado) las tarjetas no se repintan.
export const PlayerCardPremium: React.FC<PlayerCardPremiumProps> = memo(({
  player, index, total, theme, onRemove, onMove, isEditing, className, stats, onCycleColor
}) => {
  const [showStats, setShowStats] = useState(false);

  const colorIndex = player.avatarIdx !== undefined ? player.avatarIdx : index;
  const avatarColor = getPlayerColor(colorIndex);

  return (
    <div
      className={`relative group min-w-0 max-w-full animate-in slide-in-from-left fade-in duration-300 ${className || ''}`}
      onMouseEnter={() => setShowStats(true)}
      onMouseLeave={() => setShowStats(false)}
      onFocus={() => setShowStats(true)}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setShowStats(false); }}
    >
      <div
        className={`relative overflow-hidden rounded-xl p-2.5 transition-all duration-300 ${
          isEditing ? 'pr-1' : ''
        } hover:scale-[1.02]`}
        style={{
          backgroundColor: avatarColor.bg,
          boxShadow: `0 4px 12px -6px ${avatarColor.bg}80`,
          animationDelay: `${index * 50}ms`
        }}
      >
        <div className="absolute inset-0 opacity-10" style={{ background: 'linear-gradient(135deg, rgba(255,255,255,0.2), transparent)' }} />
        <div
          className="absolute -right-4 -top-4 w-20 h-20 opacity-5"
          style={{ background: 'radial-gradient(circle, white 2px, transparent 2px)', backgroundSize: '10px 10px' }}
        />

        <div className="relative z-10 flex items-center gap-2 pl-1">
          <span
            aria-label={`Posición ${index + 1} en el orden de paso`}
            title={`Orden de paso: ${index + 1}`}
            className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 bg-black/25"
            style={{ color: avatarColor.text }}
          >
            {index + 1}
          </span>

          <span className="flex-1 min-w-0 truncate font-bold text-xs leading-tight" style={{ color: avatarColor.text }}>
            {player.name}
          </span>

          {isEditing ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label={`Cambiar color de ${player.name}`}
                onClick={(e) => { e.stopPropagation(); onCycleColor(player.id); }}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center bg-black/20 hover:bg-black/40 transition-all active:scale-95"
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
                  className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded hover:bg-white/20 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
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
                  className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded hover:bg-white/20 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                  style={{ color: avatarColor.text }}
                >
                  <ChevronDown size={16} strokeWidth={3} />
                </button>
              </div>
              <button
                type="button"
                aria-label={`Quitar a ${player.name}`} data-player-action="remove" data-player-id={player.id}
                onClick={(e) => { e.stopPropagation(); onRemove(player.id); }}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center bg-white/10 hover:bg-red-500/80 transition-all duration-200 shrink-0"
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
              className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-md flex items-center justify-center opacity-80 hover:opacity-100 transition-all duration-200 hover:bg-white/20 active:scale-90 shrink-0"
              style={{ color: avatarColor.text }}
            >
              <X size={14} strokeWidth={3} />
            </button>
          )}
        </div>

        {showStats && stats && !isEditing && (
          <div
            className="absolute top-full left-0 right-0 mt-2 p-3 rounded-xl backdrop-blur-2xl border z-50 animate-in slide-in-from-top-2 fade-in duration-200"
            style={{
              backgroundColor: theme.cardBg,
              borderColor: avatarColor.bg,
              boxShadow: `0 10px 40px -10px ${avatarColor.bg}60`
            }}
          >
            <div className="grid grid-cols-3 gap-3 text-center">
              <div>
                <div className="flex items-center justify-center mb-1"><TrendingUp size={12} style={{ color: readableAccent(theme) }} /></div>
                <p className="text-lg font-black" style={{ color: theme.text }}>{stats.games}</p>
                <p className="text-[8px] font-bold uppercase" style={{ color: theme.sub }}>Partidas</p>
              </div>
              <div>
                <div className="flex items-center justify-center mb-1"><Crown size={12} className="text-yellow-400" /></div>
                <p className="text-lg font-black" style={{ color: theme.text }}>{stats.impostorTimes}</p>
                <p className="text-[8px] font-bold uppercase" style={{ color: theme.sub }}>Impostor</p>
              </div>
              <div>
                <div className="flex items-center justify-center mb-1"><Shield size={12} className="text-green-400" /></div>
                <p className="text-lg font-black" style={{ color: theme.text }}>{stats.civilStreak}</p>
                <p className="text-[8px] font-bold uppercase" style={{ color: theme.sub }}>Racha</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
