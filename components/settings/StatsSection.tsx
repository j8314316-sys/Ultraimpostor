import React, { useMemo, useState } from 'react';
import { ThemeConfig, GameState } from '../../types';
import { BarChart3, Trophy, Skull, Medal } from 'lucide-react';
import { SectionContainer, SectionHeader, ContentCard } from './SettingsComponents';
import { loadAllProgressions, getProgression } from '../../utils/progression/storage';
import { normalizePlayerName } from '../../utils/identity';
import { matchesSearch, SECTION_KEYWORDS } from './settingsUtils';
import { ProgressionBadge } from '../progression/ProgressionBadge';
import { PlayerProfileView } from '../progression/PlayerProfileView';

interface StatsSectionProps {
    gameState: GameState;
    theme: ThemeConfig;
    searchQuery?: string;
}

/** Mínimo de rondas por persona para que un ratio signifique algo. */
const MIN_ROUNDS_FOR_RATIO = 5;

export const StatsSection: React.FC<StatsSectionProps> = ({ gameState, theme, searchQuery = '' }) => {
    // Hooks SIEMPRE antes de cualquier retorno (buscador incluido).
    const [profilePlayer, setProfilePlayer] = useState<string | null>(null);

    // El uid histórico es el nombre normalizado (sin acentos): nunca se
    // muestra crudo. Se resuelve al nombre visible de la mesa si está,
    // y si no, se capitaliza.
    const displayName = useMemo(() => {
        const byKey = new Map(
            gameState.players.map(player => [normalizePlayerName(player.name), player.name])
        );
        return (uid: string): string =>
            byKey.get(uid) ??
            uid.split(' ').filter(Boolean)
                .map(word => word.charAt(0).toUpperCase() + word.slice(1))
                .join(' ');
    }, [gameState.players]);

    const stats = useMemo(() => {
        const vaults = Object.values(gameState.history.playerStats || {});
        // Rondas jugadas = rondas confirmadas, no la suma de sesiones
        // por persona (eso contaba cada ronda una vez por jugador).
        const totalRounds = gameState.history.roundCounter || 0;
        const eligible = vaults.filter(
            vault => (vault.metrics.totalSessions || 0) >= MIN_ROUNDS_FOR_RATIO
        );

        let mostImpostor: typeof eligible[number] | null = null;
        let longestCivilStreak: typeof eligible[number] | null = null;
        for (const vault of eligible) {
            if (!mostImpostor || vault.metrics.impostorRatio > mostImpostor.metrics.impostorRatio) {
                mostImpostor = vault;
            }
            if (!longestCivilStreak || vault.metrics.civilStreak > longestCivilStreak.metrics.civilStreak) {
                longestCivilStreak = vault;
            }
        }

        return { totalRounds, mostImpostor, longestCivilStreak };
    }, [gameState.history.playerStats, gameState.history.roundCounter]);

    // Leaderboard of progressions
    const leaderboard = useMemo(() => {
        const data = loadAllProgressions();
        return Object.values(data).sort((a, b) => b.totalXpAllTime - a.totalXpAllTime);
    }, [gameState.history.playerStats]); // Refresh when stats update

    if (!matchesSearch(searchQuery, SECTION_KEYWORDS.estadisticas)) return null;

    return (
        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-200 fill-mode-both">
            <SectionHeader icon={<BarChart3 size={16} />} title="Estadísticas Infinitum" subtitle="Resumen del historial de juego" theme={theme} />

            <ContentCard theme={theme}>
                <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl border col-span-2 flex justify-between items-center" style={{ backgroundColor: 'rgba(255,255,255,0.02)', borderColor: `${theme.border}40` }}>
                        <span className="text-[10px] font-mono uppercase opacity-70" style={{ color: theme.sub }}>Rondas jugadas</span>
                        <span className="text-xl font-black" style={{ color: theme.text }}>{stats.totalRounds}</span>
                    </div>
                    <div className="p-3 rounded-xl border flex flex-col gap-1" style={{ backgroundColor: 'rgba(255,255,255,0.02)', borderColor: `${theme.border}40` }}>
                        <div className="flex items-center gap-1 opacity-70">
                            <Skull size={10} style={{ color: theme.accent }} />
                            <span className="text-[8px] font-mono uppercase" style={{ color: theme.sub }}>Más veces impostor</span>
                        </div>
                        {stats.mostImpostor ? (
                            <>
                                <span className="text-xs font-bold break-words" style={{ color: theme.text }}>
                                    {displayName(stats.mostImpostor.uid)}
                                </span>
                                <span className="text-[9px] font-mono opacity-60" style={{ color: theme.sub }}>
                                    {Math.round(stats.mostImpostor.metrics.impostorRatio * 100)}% de {stats.mostImpostor.metrics.totalSessions} rondas
                                </span>
                            </>
                        ) : (
                            <span className="text-xs font-bold break-words" style={{ color: theme.sub }}>
                                Aún sin datos (mín. {MIN_ROUNDS_FOR_RATIO} rondas por persona)
                            </span>
                        )}
                    </div>
                    <div className="p-3 rounded-xl border flex flex-col gap-1" style={{ backgroundColor: 'rgba(255,255,255,0.02)', borderColor: `${theme.border}40` }}>
                        <div className="flex items-center gap-1 opacity-70">
                            <Trophy size={10} style={{ color: theme.accent }} />
                            <span className="text-[8px] font-mono uppercase" style={{ color: theme.sub }}>Mayor racha sin ser impostor</span>
                        </div>
                        {stats.longestCivilStreak ? (
                            <>
                                <span className="text-xs font-bold break-words" style={{ color: theme.text }}>
                                    {displayName(stats.longestCivilStreak.uid)}
                                </span>
                                <span className="text-[9px] font-mono opacity-60" style={{ color: theme.sub }}>
                                    {stats.longestCivilStreak.metrics.civilStreak} rondas seguidas
                                </span>
                            </>
                        ) : (
                            <span className="text-xs font-bold break-words" style={{ color: theme.sub }}>
                                Aún sin datos (mín. {MIN_ROUNDS_FOR_RATIO} rondas por persona)
                            </span>
                        )}
                    </div>
                </div>
            </ContentCard>

            {/* Leaderboard Section */}
            {leaderboard.length > 0 && (
                <>
                    <SectionHeader icon={<Medal size={16} />} title="Clasificación de Agentes" subtitle="XP total acumulado" theme={theme} />
                    <ContentCard theme={theme}>
                        <div className="space-y-2">
                            {leaderboard.map((prog, idx) => (
                                <button
                                    key={prog.uid}
                                    type="button"
                                    onClick={() => setProfilePlayer(prog.uid)}
                                    aria-label={`Ver perfil de ${displayName(prog.uid)}`}
                                    className="w-full min-h-[44px] flex items-center justify-between p-3 rounded-xl border transition-all active:scale-[0.99] text-left hover:bg-white/5"
                                    style={{
                                        backgroundColor: 'rgba(255,255,255,0.01)',
                                        borderColor: `${theme.border}30`
                                    }}
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div
                                            className="w-7 h-7 rounded-lg flex items-center justify-center font-black text-xs shrink-0"
                                            style={{
                                                backgroundColor: idx === 0 ? 'gold' : idx === 1 ? 'silver' : idx === 2 ? '#cd7f32' : 'rgba(255,255,255,0.05)',
                                                color: idx <= 2 ? '#000' : theme.text
                                            }}
                                        >
                                            {idx + 1}
                                        </div>
                                        <div className="min-w-0">
                                            <span className="text-xs font-bold block break-words" style={{ color: theme.text }}>
                                                {displayName(prog.uid)}
                                            </span>
                                            <span className="text-[9px] font-mono opacity-50 block" style={{ color: theme.sub }}>
                                                XP: {prog.totalXpAllTime.toLocaleString()}
                                            </span>
                                        </div>
                                    </div>
                                    <ProgressionBadge
                                        progression={prog}
                                        theme={theme}
                                        compact
                                    />
                                </button>
                            ))}
                        </div>
                    </ContentCard>
                </>
            )}

            {/* Player Profile View Overlay */}
            {profilePlayer && (
                <PlayerProfileView
                    playerName={displayName(profilePlayer)}
                    progression={getProgression(profilePlayer)}
                    theme={theme}
                    onClose={() => setProfilePlayer(null)}
                />
            )}
        </SectionContainer>
    );
};
