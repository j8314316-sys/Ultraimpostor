import React, { memo } from 'react';
import { ThemeConfig, PlayerProgression } from '../../types';
import { xpToNextLevel } from '../../utils/progression/xpCurves';

interface Props {
    progression: PlayerProgression;
    theme: ThemeConfig;
    compact?: boolean;
}

export const ProgressionBadge: React.FC<Props> = memo(({ progression, theme, compact = false }) => {
    const { progress } = xpToNextLevel(progression.xp, progression.era);
    const rank = progression.rank;
    const rankIcon = rank.icon === '⬜' ? '🌱' : rank.icon;
    const isSupremo = progression.era === 'supremo';

    if (compact) {
        return (
            <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-black" style={{ color: rank.color }}>
                    {rankIcon}
                </span>
                <span className="text-[11px] font-mono tabular-nums" style={{ color: theme.sub }}>
                    {isSupremo ? '∞' : `Nv.${progression.level}`}
                </span>
            </div>
        );
    }

    return (
        <div
            className="flex items-center gap-2 px-2.5 py-1 rounded-xl border transition-all"
            style={{
                backgroundColor: `${rank.color}08`,
                borderColor: `${rank.color}25`,
            }}
        >
            <span className="text-sm" style={{ filter: rank.glow ? `drop-shadow(0 0 6px ${rank.color})` : 'none' }}>
                {rankIcon}
            </span>
            <div className="flex flex-col min-w-0">
                <span
                    className="text-[11px] font-black uppercase tracking-wider truncate leading-tight"
                    style={{ color: rank.color }}
                >
                    {isSupremo ? (progression.supremoTitle || 'SUPREMO') : `Nv.${progression.level}`}
                </span>
                {/* XP micro-bar */}
                {!isSupremo && (
                    <div className="w-full h-[2px] rounded-full mt-0.5 overflow-hidden" style={{ backgroundColor: `${rank.color}15` }}>
                        <div
                            className="h-full rounded-full w-full origin-left transition-transform duration-500"
                            style={{ transform: `scaleX(${progress})`, backgroundColor: rank.color }}
                        />
                    </div>
                )}
            </div>
        </div>
    );
});
