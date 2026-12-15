import React, { useMemo, useState } from 'react';
import { ThemeConfig, GameState } from '../../types';
import { BarChart3, Trophy, Skull, Medal } from 'lucide-react';
import { SectionContainer, SectionHeader, ContentCard } from './SettingsComponents';
import { loadAllProgressions, createNewProgression } from '../../utils/progression/storage';
import { normalizePlayerName, ownValue } from '../../utils/identity';
import { matchesSearch, SECTION_KEYWORDS } from './settingsUtils';
import { ProgressionBadge } from '../progression/ProgressionBadge';
import { PlayerProfileView } from '../progression/PlayerProfileView';
import { withAlpha, readableAccent } from '../../utils/color';
import { getVault } from '../../utils/core/vault';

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

    const visible = matchesSearch(searchQuery, SECTION_KEYWORDS.estadisticas);
    const progressions = useMemo(
        // Oculta por el buscador: ni leer disco.
        () => (visible ? loadAllProgressions() : {}),
        [gameState.history.playerStats, visible]
    );

    const stats = useMemo(() => {
        const vaults = Object.values(gameState.history.playerStats || {});
        // Rondas jugadas = rondas confirmadas, no la suma de sesiones
        // por persona (eso contaba cada ronda una vez por jugador).
        const totalRounds = gameState.history.roundCounter || 0;
        const eligible = vaults.filter(
            vault => (vault.metrics.totalSessions || 0) >= MIN_ROUNDS_FOR_RATIO
        );

        const impostorTimes = (vault: typeof eligible[number]) =>
            Math.round(vault.metrics.impostorRatio * vault.metrics.totalSessions);
        const civilStreakRecord = (vault: typeof eligible[number]) => Math.max(
            vault.metrics.civilStreak || 0,
            ownValue(progressions, vault.uid)?.counters.civilStreakMax || 0
        );
        let mostImpostor: typeof eligible[number] | null = null;
        let longestCivilStreak: typeof eligible[number] | null = null;
        for (const vault of eligible) {
            // «Más veces» ordena por veces, no por proporción: 40/100
            // gana a 5/5. La proporción solo desempata.
            if (!mostImpostor ||
                impostorTimes(vault) > impostorTimes(mostImpostor) ||
                (impostorTimes(vault) === impostorTimes(mostImpostor) &&
                    vault.metrics.impostorRatio > mostImpostor.metrics.impostorRatio)) {
                mostImpostor = vault;
            }
            // Récord histórico, no racha actual (que se resetea al
            // salir impostor).
            if (!longestCivilStreak ||
                civilStreakRecord(vault) > civilStreakRecord(longestCivilStreak)) {
                longestCivilStreak = vault;
            }
        }

        return {
            totalRounds,
            mostImpostor,
            mostImpostorTimes: mostImpostor ? impostorTimes(mostImpostor) : 0,
            longestCivilStreak,
            longestCivilStreakRecord: longestCivilStreak
                ? civilStreakRecord(longestCivilStreak)
                : 0,
        };
    }, [gameState.history.playerStats, gameState.history.roundCounter, progressions]);

    // Leaderboard of progressions
    const leaderboard = useMemo(
        () => Object.values(progressions).sort((a, b) => b.totalXpAllTime - a.totalXpAllTime),
        [progressions]
    );

    if (!visible) return null;

    return (
        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-200 fill-mode-both">
            <SectionHeader icon={<BarChart3 size={16} />} title="Estadísticas" subtitle="Resumen del historial de juego" theme={theme} />

            <ContentCard theme={theme}>
                <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl border col-span-2 flex justify-between items-center" style={{ backgroundColor: 'rgba(255,255,255,0.02)', borderColor: withAlpha(theme.border, '40') }}>
                        <span className="text-[11px] " style={{ color: theme.sub }}>Rondas jugadas</span>
                        <span className="text-xl font-black" style={{ color: theme.text }}>{stats.totalRounds}</span>
                    </div>
                    <div className="p-3 rounded-xl border flex flex-col gap-1" style={{ backgroundColor: 'rgba(255,255,255,0.02)', borderColor: withAlpha(theme.border, '40') }}>
                        <div className="flex items-center gap-1">
                            <Skull size={10} style={{ color: readableAccent(theme) }} />
                            <span className="text-[11px] " style={{ color: theme.sub }}>Más veces impostor</span>
                        </div>
                        {stats.mostImpostor ? (
                            <>
                                <span className="text-xs font-bold break-words" style={{ color: theme.text }}>
                                    {displayName(stats.mostImpostor.uid)}
                                </span>
                                <span className="text-[11px] font-mono" style={{ color: theme.sub }}>
                                    {`${stats.mostImpostorTimes} ${stats.mostImpostorTimes === 1 ? 'vez' : 'veces'} · ${Math.round(stats.mostImpostor.metrics.impostorRatio * 100)} % de ${stats.mostImpostor.metrics.totalSessions} ronda${stats.mostImpostor.metrics.totalSessions === 1 ? '' : 's'}`}
                                </span>
                            </>
                        ) : (
                            <span className="text-xs font-bold break-words" style={{ color: theme.sub }}>
                                {`Aún sin datos (mín. ${MIN_ROUNDS_FOR_RATIO} rondas por persona)`}
                            </span>
                        )}
                    </div>
                    <div className="p-3 rounded-xl border flex flex-col gap-1" style={{ backgroundColor: 'rgba(255,255,255,0.02)', borderColor: withAlpha(theme.border, '40') }}>
                        <div className="flex items-center gap-1">
                            <Trophy size={10} style={{ color: readableAccent(theme) }} />
                            <span className="text-[11px] " style={{ color: theme.sub }}>Mayor racha sin ser impostor</span>
                        </div>
                        {stats.longestCivilStreak ? (
                            <>
                                <span className="text-xs font-bold break-words" style={{ color: theme.text }}>
                                    {displayName(stats.longestCivilStreak.uid)}
                                </span>
                                <span className="text-[11px] font-mono" style={{ color: theme.sub }}>
                                    {`${stats.longestCivilStreakRecord} ronda${stats.longestCivilStreakRecord === 1 ? '' : 's'} seguida${stats.longestCivilStreakRecord === 1 ? '' : 's'} (récord)`}
                                </span>
                            </>
                        ) : (
                            <span className="text-xs font-bold break-words" style={{ color: theme.sub }}>
                                {`Aún sin datos (mín. ${MIN_ROUNDS_FOR_RATIO} rondas por persona)`}
                            </span>
                        )}
                    </div>
                </div>
            </ContentCard>

            {/* Leaderboard Section */}
            {leaderboard.length === 0 && (
                <>
                    <SectionHeader icon={<Medal size={16} />} title="Progresión acumulada" subtitle="XP por jugar · sin ganadores de partida" theme={theme} />
                    <ContentCard theme={theme}>
                        <p className="text-xs leading-snug" style={{ color: theme.sub }}>
                            Todavía no hay agentes con progresión. En cuanto se reparta la primera ronda, aparecerán aquí.
                        </p>
                    </ContentCard>
                </>
            )}
            {leaderboard.length > 0 && (
                <>
                    <SectionHeader icon={<Medal size={16} />} title="Progresión acumulada" subtitle="XP por jugar · sin ganadores de partida" theme={theme} />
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
                                        borderColor: withAlpha(theme.border, '30')
                                    }}
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div
                                            className="w-7 h-7 rounded-lg flex items-center justify-center font-black text-xs shrink-0"
                                            style={{
                                                backgroundColor: idx === 0 ? 'gold' : idx === 1 ? 'silver' : idx === 2 ? '#cd7f32' : withAlpha(theme.sub, '40'),
                                                color: idx <= 2 ? '#000' : theme.text
                                            }}
                                        >
                                            {idx + 1}
                                        </div>
                                        <div className="min-w-0">
                                            <span className="text-xs font-bold block break-words" style={{ color: theme.text }}>
                                                {displayName(prog.uid)}
                                            </span>
                                            <span className="text-[11px] font-mono block" style={{ color: theme.sub }}>
                                                XP: {prog.totalXpAllTime.toLocaleString('es-ES')}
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
                    progression={ownValue(progressions, profilePlayer) || createNewProgression(profilePlayer)}
                    vault={getVault(profilePlayer, gameState.history.playerStats)}
                    theme={theme}
                    onClose={() => setProfilePlayer(null)}
                />
            )}
        </SectionContainer>
    );
};
