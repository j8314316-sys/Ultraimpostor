import React, { useMemo, useState } from 'react';
import { ThemeConfig, GameState, PlayerProgression } from '../../types';
import { BarChart3, Trophy, Skull, Medal, ChevronRight, Sparkles, Eye } from 'lucide-react';
import { SectionContainer, SectionHeader, ContentCard } from './SettingsComponents';
import { createNewProgression } from '../../utils/progression/storage';
import { normalizePlayerName, ownValue } from '../../utils/identity';
import { matchesSearch, SECTION_KEYWORDS } from './settingsUtils';
import { PlayerProfileView } from '../progression/PlayerProfileView';
import { ERA_LABELS, TIER_LABELS, cleanRank, nearestMedal, unlockedMedals } from '../progression/progressionView';
import { xpToNextLevel } from '../../utils/progression/xpCurves';
import { withAlpha, readableAccent } from '../../utils/color';
import { getVault } from '../../utils/core/vault';

type ProgressionSort = 'xp' | 'level' | 'medals' | 'recent';
const SORT_OPTIONS: { id: ProgressionSort; label: string }[] = [
    { id: 'xp', label: 'Trayectoria' },
    { id: 'level', label: 'Nivel' },
    { id: 'medals', label: 'Medallas' },
    { id: 'recent', label: 'Reciente' },
];

interface StatsSectionProps {
    gameState: GameState;
    theme: ThemeConfig;
    searchQuery?: string;
    /** Progresión visible: con ronda sellada, la foto previa. Nunca
     *  se lee de disco aquí o la foto quedaría puenteada. */
    visibleProgressions: Record<string, PlayerProgression>;
}

/** Mínimo de rondas por persona para que un ratio signifique algo. */
const MIN_ROUNDS_FOR_RATIO = 5;
/** Objeto vacío estable: uno nuevo por render invalidaba los memos. */
const EMPTY_PROGRESSIONS: Record<string, PlayerProgression> = {};

export const StatsSection: React.FC<StatsSectionProps> = ({ gameState, theme, searchQuery = '', visibleProgressions }) => {
    // Hooks SIEMPRE antes de cualquier retorno (buscador incluido).
    const [profilePlayer, setProfilePlayer] = useState<string | null>(null);
    const [sort, setSort] = useState<ProgressionSort>('xp');


    const visible = matchesSearch(searchQuery, SECTION_KEYWORDS.estadisticas);
    const progressions = visible ? visibleProgressions : EMPTY_PROGRESSIONS;

    // El uid histórico es el nombre normalizado (sin acentos): nunca se
    // muestra crudo. Se resuelve al nombre visible de la mesa si está,
    // y si no, al guardado en su progresión; en último caso se capitaliza.
    const displayName = useMemo(() => {
        const byKey = new Map(
            gameState.players.map(player => [normalizePlayerName(player.name), player.name])
        );
        return (uid: string): string =>
            byKey.get(uid) ??
            ownValue(progressions, uid)?.displayName ??
            uid.split(' ').filter(Boolean)
                .map(word => word.charAt(0).toUpperCase() + word.slice(1))
                .join(' ');
    }, [gameState.players, progressions]);

    const stats = useMemo(() => {
        const vaults = Object.values(gameState.history.playerStats || {});
        // Rondas repartidas = rondas confirmadas, no la suma de sesiones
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

    // Trayectorias de la mesa. Ordenar por XP/nivel/medallas/reciente
    // es presentación: nadie «gana» partidas aquí, la app no lo sabe.
    const leaderboard = useMemo(() => {
        const all = Object.values(progressions);
        const by: Record<ProgressionSort, (a: typeof all[number], b: typeof all[number]) => number> = {
            xp: (a, b) => b.totalXpAllTime - a.totalXpAllTime,
            level: (a, b) => (b.prestigeCount - a.prestigeCount) || (b.level - a.level) || (b.totalXpAllTime - a.totalXpAllTime),
            medals: (a, b) => (unlockedMedals(b) - unlockedMedals(a)) || (b.totalXpAllTime - a.totalXpAllTime),
            recent: (a, b) => (b.lastSeenAt || 0) - (a.lastSeenAt || 0),
        };
        return all.sort(by[sort]);
    }, [progressions, sort]);

    const mesaSummary = useMemo(() => ({
        agents: leaderboard.length,
        xp: leaderboard.reduce((sum, p) => sum + p.totalXpAllTime, 0),
        medals: leaderboard.reduce((sum, p) => sum + unlockedMedals(p), 0),
        prestiges: leaderboard.reduce((sum, p) => sum + p.prestigeCount, 0),
    }), [leaderboard]);

    // Próxima medalla de cada agente, con su historial real.
    const nearestByUid = useMemo(() => {
        const map = new Map<string, ReturnType<typeof nearestMedal>>();
        for (const prog of leaderboard) {
            map.set(prog.uid, nearestMedal(prog, getVault(prog.uid, gameState.history.playerStats)));
        }
        return map;
    }, [leaderboard, gameState.history.playerStats]);

    if (!visible) return null;

    return (
        <SectionContainer className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-200 fill-mode-both">
            <SectionHeader icon={<BarChart3 size={16} />} title="Estadísticas" subtitle="Resumen del historial de juego" theme={theme} />

            <ContentCard theme={theme}>
                <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl border col-span-2 flex justify-between items-center" style={{ backgroundColor: 'rgba(255,255,255,0.02)', borderColor: withAlpha(theme.border, '40') }}>
                        <span className="text-[11px] " style={{ color: theme.sub }}>Rondas repartidas</span>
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

            {/* Progresión de jugadores */}
            <SectionHeader icon={<Medal size={16} />} title="Progresión de jugadores" subtitle="XP por jugar y vivir protocolos · sin ganadores de partida" theme={theme} />
            {leaderboard.length === 0 ? (
                <ContentCard theme={theme}>
                    <div className="flex flex-col items-center text-center gap-2 py-4">
                        <span className="w-12 h-12 rounded-full flex items-center justify-center border" style={{ borderColor: withAlpha(theme.accent, '55'), color: readableAccent(theme) }}>
                            <Eye size={20} aria-hidden="true" />
                        </span>
                        <p className="text-sm font-extrabold" style={{ color: theme.text }}>El velo aún no guarda trayectorias</p>
                        <p className="text-xs leading-snug max-w-[260px]" style={{ color: theme.sub }}>
                            {stats.totalRounds > 0
                                ? 'Hay rondas en el historial, pero ninguna trayectoria guardada: aparecerán al completar el próximo revelado.'
                                : 'En cuanto se reparta la primera ronda, cada agente aparecerá aquí con su nivel, sus medallas y su próximo desbloqueo.'}
                        </p>
                    </div>
                </ContentCard>
            ) : (
                <ContentCard theme={theme}>
                    {/* Resumen de la mesa */}
                    <div className="grid grid-cols-4 gap-2 mb-4" aria-label="Resumen de progresión de la mesa">
                        {[
                            { value: mesaSummary.agents, label: mesaSummary.agents === 1 ? 'Agente' : 'Agentes' },
                            { value: mesaSummary.xp.toLocaleString('es-ES'), label: 'XP de mesa' },
                            { value: mesaSummary.medals, label: 'Medallas' },
                            { value: mesaSummary.prestiges, label: 'Prestigios' },
                        ].map(item => (
                            <div key={item.label} className="text-center rounded-xl border px-1 py-2" style={{ borderColor: withAlpha(theme.border, '45'), backgroundColor: withAlpha(theme.accent, '0d') }}>
                                <p className="text-base font-black leading-none" style={{ color: theme.text }}>{item.value}</p>
                                <p className="ev-eyebrow mt-1" style={{ color: theme.sub }}>{item.label}</p>
                            </div>
                        ))}
                    </div>

                    {/* Ordenación */}
                    <div role="group" aria-label="Ordenar jugadores" className="flex gap-1 p-1 rounded-xl mb-3" style={{ backgroundColor: withAlpha(theme.border, '2e') }}>
                        {SORT_OPTIONS.map(option => (
                            <button
                                key={option.id}
                                type="button"
                                aria-pressed={sort === option.id}
                                onClick={() => setSort(option.id)}
                                className="flex-1 min-w-0 min-h-[44px] rounded-lg text-xs font-extrabold transition-colors"
                                style={{
                                    backgroundColor: sort === option.id ? withAlpha(theme.accent, '33') : 'transparent',
                                    color: sort === option.id ? readableAccent(theme) : theme.sub,
                                }}
                            >
                                {option.label}
                            </button>
                        ))}
                    </div>

                    <div className="space-y-2.5">
                        {leaderboard.map((prog, idx) => {
                            const rank = cleanRank(prog);
                            const { current, needed, progress } = xpToNextLevel(prog.xp, prog.era);
                            const isSupremo = prog.era === 'supremo';
                            const medals = unlockedMedals(prog);
                            const nearest = nearestByUid.get(prog.uid);
                            const featured = sort === 'xp' && idx === 0 && leaderboard.length > 1;
                            const ring = 2 * Math.PI * 21;
                            return (
                                <button
                                    key={prog.uid}
                                    type="button"
                                    onClick={() => setProfilePlayer(prog.uid)}
                                    aria-label={`Ver perfil completo de ${displayName(prog.uid)}, nivel ${prog.level}, ${prog.totalXpAllTime.toLocaleString('es-ES')} XP`}
                                    className="w-full text-left rounded-2xl border p-3.5 transition-transform active:scale-[0.99]"
                                    style={{
                                        backgroundColor: featured ? withAlpha(theme.accent, '14') : withAlpha(theme.border, '14'),
                                        borderColor: featured ? withAlpha(theme.accent, '88') : withAlpha(theme.border, '45'),
                                    }}
                                >
                                    {featured && (
                                        <span className="inline-flex items-center gap-1 ev-eyebrow mb-2" style={{ color: readableAccent(theme) }}>
                                            <Sparkles size={11} aria-hidden="true" /> Mayor trayectoria de la mesa
                                        </span>
                                    )}
                                    <span className="flex items-center gap-3">
                                        {/* Anillo de nivel */}
                                        <span className="relative w-[52px] h-[52px] shrink-0" aria-hidden="true">
                                            <svg viewBox="0 0 52 52" className="w-full h-full -rotate-90">
                                                <circle cx="26" cy="26" r="21" fill="none" strokeWidth="4" style={{ stroke: withAlpha(theme.border, '66') }} />
                                                <circle cx="26" cy="26" r="21" fill="none" strokeWidth="4" strokeLinecap="round"
                                                    strokeDasharray={ring} strokeDashoffset={ring * (1 - (isSupremo ? 1 : progress))}
                                                    style={{ stroke: prog.rank.color }} />
                                            </svg>
                                            <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
                                                <span className="text-base">{rank.icon}</span>
                                                <span className="text-[10px] font-black mt-0.5" style={{ color: theme.text }}>{isSupremo ? '∞' : `Nv.${prog.level}`}</span>
                                            </span>
                                        </span>
                                        <span className="flex-1 min-w-0">
                                            <span className="flex items-baseline gap-2 min-w-0">
                                                <span className="text-sm font-black break-words" style={{ color: theme.text }}>{displayName(prog.uid)}</span>
                                                <span className="text-[11px] font-mono shrink-0" style={{ color: theme.sub }}>#{idx + 1}</span>
                                            </span>
                                            <span className="block text-[11px] font-bold uppercase tracking-wide break-words" style={{ color: theme.sub }}>
                                                {rank.title} · {ERA_LABELS[prog.era]}{prog.prestigeCount > 0 ? ` · ✦ Prestigio ×${prog.prestigeCount}` : ''}
                                            </span>
                                            {/* Barra XP al siguiente nivel */}
                                            <span className="block h-1.5 rounded-full mt-2 overflow-hidden" style={{ backgroundColor: withAlpha(theme.border, '55') }} role="progressbar" aria-valuemin={0} aria-valuemax={needed || 1} aria-valuenow={current} aria-label={`XP hacia el siguiente nivel de ${displayName(prog.uid)}`}>
                                                <span className="block h-full rounded-full" style={{ width: `${Math.round((isSupremo ? 1 : progress) * 100)}%`, backgroundColor: prog.rank.color }} />
                                            </span>
                                            <span className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1.5 text-[11px] font-semibold" style={{ color: theme.sub }}>
                                                <span>{prog.totalXpAllTime.toLocaleString('es-ES')} XP</span>
                                                <span>{medals} {medals === 1 ? 'medalla' : 'medallas'}</span>
                                                <span>{prog.trophies.length} {prog.trophies.length === 1 ? 'trofeo' : 'trofeos'}</span>
                                                <span>{prog.counters.sessionsPlayed} {prog.counters.sessionsPlayed === 1 ? 'sesión' : 'sesiones'}</span>
                                            </span>
                                            {nearest && nearest.remaining > 0 && (
                                                <span className="block text-[11px] mt-1" style={{ color: theme.sub }}>
                                                    Cerca de <strong style={{ color: theme.text }}>{nearest.name}</strong> ({TIER_LABELS[nearest.nextTier]}): {nearest.value.toLocaleString('es-ES')}/{nearest.threshold.toLocaleString('es-ES')}
                                                </span>
                                            )}
                                        </span>
                                        <ChevronRight size={18} className="shrink-0" style={{ color: theme.sub }} aria-hidden="true" />
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    <p className="text-[11px] leading-snug mt-3" style={{ color: theme.sub }}>
                        Toca un agente para ver su ficha completa. La progresión premia participar y vivir protocolos, nunca ganar: la app no sabe quién ganó.
                    </p>
                </ContentCard>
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
