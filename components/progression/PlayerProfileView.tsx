import React, { useState, useMemo, useRef, useEffect } from 'react';
import { ThemeConfig, PlayerProgression, MedalTier, InfinityVault } from '../../types';
import { ArrowLeft, Trophy, Award, Package, Star, Lock, Eye, Sparkles, History } from 'lucide-react';
import { xpToNextLevel } from '../../utils/progression/xpCurves';
import { MEDALS } from '../../utils/progression/medals';
import { TROPHIES } from '../../utils/progression/trophies';
import { COLLECTIBLES, SETS } from '../../utils/progression/collectibles';
import { useDialogA11y } from '../../hooks/useDialog';
import { readableAccent, readableInkOnCard, withAlpha, cardSurface } from '../../utils/color';
import { ERA_LABELS, TIER_LABELS, cleanRank, nearestMedal } from './progressionView';
import { useTabList } from '../../hooks/useTabList';

interface Props {
    progression: PlayerProgression;
    playerName: string;
    theme: ThemeConfig;
    onClose: () => void;
    /** Historial del jugador: progreso real hacia cada medalla. */
    vault?: InfinityVault;
}

const MEDAL_BLOCK_LABELS: Record<string, string> = {
    A: 'Presencia y participación',
    B: 'Rol de impostor',
    C: 'Rol civil',
    D: 'Categorías y palabras',
    E: 'Eventos especiales y rareza',
};

const TIER_COLORS: Record<MedalTier, string> = {
    locked: '#4b5563',
    bronze: '#cd7f32',
    silver: '#c0c0c0',
    gold: '#ffd700',
};

export const PlayerProfileView: React.FC<Props> = ({ progression, playerName, theme, onClose, vault }) => {
    const dialogRef = useDialogA11y(true, onClose);
    const [activeSection, setActiveSection] = useState<'medals' | 'trophies' | 'collectibles'>('medals');
    const tabs = useTabList(['medals', 'trophies', 'collectibles'] as const, activeSection, setActiveSection);
    const [medalFilter, setMedalFilter] = useState<'all' | 'bronze' | 'silver' | 'gold'>('all');
    const scrollRef = useRef<HTMLDivElement>(null);
    // Cambiar de pestaña o filtro entra por arriba, no a mitad de lista.
    useEffect(() => {
        scrollRef.current?.scrollTo({ top: 0 });
    }, [activeSection, medalFilter]);
    const { current, needed, progress } = xpToNextLevel(progression.xp, progression.era);
    const isSupremo = progression.era === 'supremo';

    const medalStats = useMemo(() => {
        const all = MEDALS.map(m => {
            const tier = progression.medals[m.id] || 'locked' as MedalTier;
            // Progreso real si hay historial; sin vault, solo umbrales.
            let value: number | null = null;
            if (vault) {
                try { value = m.getValue(progression.counters, vault); } catch { value = null; }
            }
            const nextThreshold = tier === 'locked' ? m.bronze
                : tier === 'bronze' ? m.silver
                : tier === 'silver' ? m.gold
                : null;
            return { ...m, tier, value, nextThreshold };
        });
        return {
            all,
            bronze: all.filter(m => m.tier === 'bronze').length,
            silver: all.filter(m => m.tier === 'silver' || m.tier === 'gold').length,
            gold: all.filter(m => m.tier === 'gold').length,
            unlocked: all.filter(m => m.tier !== 'locked').length,
        };
    }, [progression.medals, progression.counters, vault]);

    const trophyList = useMemo(() => {
        return TROPHIES.map(t => ({
            ...t,
            unlocked: progression.trophies.includes(t.id),
        }));
    }, [progression.trophies]);

    const setList = useMemo(() => {
        return SETS.map(set => {
            const items = COLLECTIBLES.filter(c => c.setId === set.id).map(c => ({
                ...c,
                unlocked: progression.collectibles.includes(c.id),
            }));
            const completedCount = items.filter(i => i.unlocked).length;
            return { ...set, items, completedCount, isComplete: completedCount === items.length };
        });
    }, [progression.collectibles]);

    const filteredMedals = useMemo(() => {
        if (medalFilter === 'all') return medalStats.all;
        // Plata cuenta plata+oro (como el contador del botón): el
        // filtro debe enseñar lo mismo que anuncia.
        if (medalFilter === 'silver') {
            return medalStats.all.filter(m => m.tier === 'silver' || m.tier === 'gold');
        }
        return medalStats.all.filter(m => m.tier === medalFilter);
    }, [medalStats, medalFilter]);

    // Agrupadas por bloque con encabezado; dentro de cada bloque,
    // las desbloqueadas primero (la única ganada no queda enterrada
    // en la posición 60 de una rejilla sin orden).
    const medalGroups = useMemo(() => {
        const tierRank: Record<MedalTier, number> = { gold: 0, silver: 1, bronze: 2, locked: 3 };
        return Object.keys(MEDAL_BLOCK_LABELS)
            .map(block => ({
                block,
                label: MEDAL_BLOCK_LABELS[block],
                medals: filteredMedals
                    .filter(m => m.block === block)
                    .sort((a, b) => tierRank[a.tier] - tierRank[b.tier]),
            }))
            .filter(group => group.medals.length > 0);
    }, [filteredMedals]);

    // Trofeos agrupados por serie, desbloqueados primero en cada una.
    const trophyGroups = useMemo(() => {
        const series: string[] = [];
        for (const t of trophyList) if (!series.includes(t.series)) series.push(t.series);
        return series.map(name => ({
            name,
            trophies: trophyList
                .filter(t => t.series === name)
                .sort((a, b) => Number(b.unlocked) - Number(a.unlocked)),
        }));
    }, [trophyList]);

    // Superficie del tema (antes panel casi negro fijo): acento, rango
    // y niveles de medalla se mezclan hacia la tinta hasta AA sobre la
    // tarjeta efectiva, en claro, oscuro y Negro OLED por igual.
    const accentOnDark = readableAccent(theme);
    const rankOnDark = readableInkOnCard(theme, progression.rank.color);
    const { icon: rankIcon, title: rankTitle } = cleanRank(progression);
    const nearest = useMemo(() => nearestMedal(progression, vault), [progression, vault]);
    const recentXp = useMemo(
        () => [...(progression.xpLog || [])].slice(0, 8),
        [progression.xpLog]
    );
    const xpRemaining = isSupremo ? 0 : Math.max(0, needed - current);

    return (
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={`Perfil de ${playerName}`}
            className="md-profile fixed inset-0 z-[250] flex flex-col"
            style={{ background: theme.bg, color: theme.text }}
        >
            {/* Cabecera de ficha: vuelta clara, sin aire de modal */}
            <div className="flex items-center justify-between px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-2">
                <button
                    type="button"
                    aria-label="Volver a la progresión de jugadores"
                    onClick={onClose}
                    className="min-h-[44px] flex items-center gap-1.5 pl-2 pr-3 rounded-full border active:scale-95 transition-transform text-sm font-extrabold"
                    style={{ color: theme.text, borderColor: withAlpha(theme.border, '66'), backgroundColor: cardSurface(theme, 'E6') }}
                >
                    <ArrowLeft size={17} aria-hidden="true" /> Volver
                </button>
                <span className="ev-eyebrow inline-flex items-center gap-1.5" style={{ color: theme.sub }}>
                    <Eye size={13} aria-hidden="true" /> Ficha del agente
                </span>
                <div className="w-[92px]" aria-hidden="true" />
            </div>

            {/* Héroe: identidad, rango y nivel de un vistazo. Con
                texto grande/nombre largo/actividad completa puede
                superar el alto útil: desplaza por dentro para no
                estrangular pestañas y contenido. */}
            <div tabIndex={0} role="region" aria-label="Resumen del agente" className="px-4 pb-3 max-h-[52dvh] overflow-y-auto overscroll-contain no-scrollbar shrink-0">
                <div
                    className="rounded-[28px] border p-5 relative overflow-hidden"
                    style={{
                        backgroundColor: cardSurface(theme, 'F5'),
                        borderColor: withAlpha(progression.rank.color, '59'),
                    }}
                >
                    <div className="absolute -top-10 -right-10 w-44 h-44 pointer-events-none" aria-hidden="true" style={{
                        opacity: 0.18, background: `radial-gradient(circle, ${progression.rank.color}, transparent 70%)`
                    }} />
                    <div className="relative flex items-center gap-4">
                        {/* Anillo de nivel grande */}
                        <div className="relative w-[104px] h-[104px] shrink-0" aria-hidden="true">
                            <svg viewBox="0 0 104 104" className="w-full h-full -rotate-90">
                                <circle cx="52" cy="52" r="45" fill="none" strokeWidth="7" style={{ stroke: withAlpha(theme.border, '66') }} />
                                <circle cx="52" cy="52" r="45" fill="none" strokeWidth="7" strokeLinecap="round"
                                    strokeDasharray={2 * Math.PI * 45}
                                    strokeDashoffset={2 * Math.PI * 45 * (1 - (isSupremo ? 1 : progress))}
                                    style={{ stroke: progression.rank.color }} />
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
                                <span className="text-[28px]" style={{ filter: progression.rank.glow ? `drop-shadow(0 0 10px ${progression.rank.color})` : 'none' }}>{rankIcon}</span>
                                <span className="text-sm font-black mt-1" style={{ color: theme.text }}>{isSupremo ? '∞' : `Nv. ${progression.level}`}</span>
                            </div>
                        </div>
                        <div className="flex-1 min-w-0">
                            <h2 tabIndex={-1} data-dialog-initial className="text-[26px] leading-tight font-black break-words" style={{ color: theme.text }}>
                                {playerName}
                            </h2>
                            <p className="text-xs font-black uppercase tracking-wider break-words mt-1" style={{ color: rankOnDark }}>
                                {rankTitle}
                            </p>
                            <div className="flex flex-wrap gap-1.5 mt-2.5">
                                <span className="ev-chip" style={{ backgroundColor: withAlpha(theme.accent, '26'), color: accentOnDark }}>{ERA_LABELS[progression.era]}</span>
                                {progression.prestigeCount > 0 && (
                                    <span className="ev-chip" style={{ backgroundColor: withAlpha(theme.accent, '26'), color: accentOnDark }}>✦ Prestigio ×{progression.prestigeCount}</span>
                                )}
                                {isSupremo && (
                                    <span className="ev-chip" style={{ backgroundColor: withAlpha(theme.accent, '26'), color: accentOnDark }}>Legado {(progression.legacyPoints || 0).toLocaleString('es-ES')} pts</span>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Progreso al siguiente nivel */}
                    {!isSupremo ? (
                        <div className="relative mt-4">
                            <div className="flex justify-between gap-2 text-[11px] font-semibold" style={{ color: theme.sub }}>
                                <span>Nivel {progression.level} → {progression.level + 1}</span>
                                <span className="font-mono">{current.toLocaleString('es-ES')} / {needed.toLocaleString('es-ES')} XP · faltan {xpRemaining.toLocaleString('es-ES')}</span>
                            </div>
                            <div className="h-2.5 rounded-full overflow-hidden mt-1.5" style={{ backgroundColor: withAlpha(theme.border, '55') }} role="progressbar" aria-valuemin={0} aria-valuemax={needed} aria-valuenow={current} aria-label="XP hacia el siguiente nivel">
                                <div className="h-full rounded-full" style={{ width: `${Math.round(progress * 100)}%`, backgroundColor: progression.rank.color }} />
                            </div>
                        </div>
                    ) : (
                        <p className="relative text-center text-sm font-black mt-4" style={{ color: rankOnDark }}>∞ Estado Supremo alcanzado</p>
                    )}

                    {/* Cifras de trayectoria */}
                    <div className="relative grid grid-cols-4 gap-2 mt-4 pt-4 border-t" style={{ borderColor: withAlpha(theme.border, '40') }}>
                        {[
                            { value: progression.totalXpAllTime.toLocaleString('es-ES'), label: 'XP total' },
                            { value: `${medalStats.unlocked}/${MEDALS.length}`, label: 'Medallas' },
                            { value: `${progression.trophies.length}/${TROPHIES.length}`, label: 'Trofeos' },
                            { value: progression.counters.sessionsPlayed, label: 'Sesiones' },
                        ].map(item => (
                            <div key={item.label} className="text-center min-w-0">
                                <p className="text-base font-black leading-none break-words" style={{ color: theme.text }}>{item.value}</p>
                                <p className="ev-eyebrow mt-1" style={{ color: theme.sub }}>{item.label}</p>
                            </div>
                        ))}
                    </div>

                    {/* Próximo desbloqueo + actividad, solo datos reales */}
                    {(nearest || recentXp.length > 0) && (
                        <div className="relative grid gap-2 mt-4">
                            {nearest && nearest.remaining > 0 && (
                                <div className="rounded-2xl border p-3" style={{ borderColor: withAlpha(theme.accent, '59'), backgroundColor: withAlpha(theme.accent, '12') }}>
                                    <p className="ev-eyebrow inline-flex items-center gap-1.5" style={{ color: accentOnDark }}>
                                        <Sparkles size={12} aria-hidden="true" /> Próximo desbloqueo
                                    </p>
                                    <p className="text-sm font-extrabold mt-1" style={{ color: theme.text }}>
                                        {nearest.name} · {TIER_LABELS[nearest.nextTier]}
                                    </p>
                                    <div className="h-1.5 rounded-full overflow-hidden mt-2" style={{ backgroundColor: withAlpha(theme.border, '55') }} role="progressbar" aria-valuemin={0} aria-valuemax={nearest.threshold} aria-valuenow={Math.min(nearest.value, nearest.threshold)} aria-label={`Progreso de ${nearest.name}`}>
                                        <div className="h-full rounded-full" style={{ width: `${Math.round(nearest.progress * 100)}%`, backgroundColor: theme.accent }} />
                                    </div>
                                    <p className="text-[11px] font-semibold mt-1.5" style={{ color: theme.sub }}>
                                        {nearest.value.toLocaleString('es-ES')} / {nearest.threshold.toLocaleString('es-ES')} · te faltan {nearest.remaining.toLocaleString('es-ES')}
                                    </p>
                                </div>
                            )}
                            {recentXp.length > 0 && (
                                <div className="rounded-2xl border p-3" style={{ borderColor: withAlpha(theme.border, '45') }}>
                                    <p className="ev-eyebrow inline-flex items-center gap-1.5" style={{ color: theme.sub }}>
                                        <History size={12} aria-hidden="true" /> Actividad reciente
                                    </p>
                                    <ul className="mt-2 space-y-1.5">
                                        {recentXp.map((entry, i) => (
                                            <li key={`${entry.timestamp}-${i}`} className="flex items-baseline justify-between gap-3 text-xs">
                                                <span className="min-w-0 break-words" style={{ color: theme.text }}>{entry.reason}</span>
                                                <span className="shrink-0 font-mono font-bold" style={{ color: accentOnDark }}>+{entry.amount.toLocaleString('es-ES')} XP</span>
                                            </li>
                                        ))}
                                    </ul>
                                    <p className="text-[11px] mt-2" style={{ color: theme.sub }}>
                                        {progression.counters.distinctCategoriesPlayed.length} categorías vividas · {progression.counters.protocolsSeenDistinct.length} protocolos conocidos · racha civil récord {progression.counters.civilStreakMax}
                                    </p>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Section tabs */}
            <div {...tabs.tabListProps} aria-label="Secciones del perfil" className="flex gap-1 mx-4 mb-3 p-1 rounded-2xl border" style={{ backgroundColor: cardSurface(theme, 'E6'), borderColor: withAlpha(theme.border, '45') }}>
                {([
                    { id: 'medals' as const, label: 'Medallas', icon: <Award size={13} />, count: `${medalStats.unlocked}/${MEDALS.length}` },
                    { id: 'trophies' as const, label: 'Trofeos', icon: <Trophy size={13} />, count: `${progression.trophies.length}/${TROPHIES.length}` },
                    { id: 'collectibles' as const, label: 'Objetos', icon: <Package size={13} />, count: `${progression.collectibles.length}/${COLLECTIBLES.length}` },
                ]).map(tab => (
                    <button
                        key={tab.id}
                        type="button"
                        {...tabs.tabProps(tab.id)}
                        aria-label={`${tab.label}, ${tab.count}`}
                        onClick={() => setActiveSection(tab.id)}
                        className="flex-1 min-w-0 flex flex-col items-center gap-0.5 py-2 rounded-lg transition-all"
                        style={{
                            backgroundColor: activeSection === tab.id ? withAlpha(theme.accent, '2e') : 'transparent',
                            color: activeSection === tab.id ? accentOnDark : theme.sub,
                        }}
                    >
                        {tab.icon}
                        <span className="text-xs font-extrabold">{tab.label}</span>
                        <span className="text-[11px] font-mono">{tab.count}</span>
                    </button>
                ))}
            </div>

            {/* Content */}
            <div ref={scrollRef} tabIndex={0} role="region" aria-label="Perfil del jugador" data-scroll-region className="flex-1 overflow-y-auto px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] no-scrollbar">
                {/* Medals section */}
                {activeSection === 'medals' && (
                    <div {...tabs.panelProps('medals')} className="space-y-3 animate-in fade-in duration-200">
                        <div role="group" aria-label="Filtrar medallas por nivel" className="flex gap-1 p-0.5 rounded-lg" style={{ backgroundColor: withAlpha(theme.border, '40') }}>
                            {(['all', 'bronze', 'silver', 'gold'] as const).map(f => {
                                const filterColor = f === 'all' ? accentOnDark : readableInkOnCard(theme, TIER_COLORS[f]);
                                return (
                                <button
                                    key={f}
                                    type="button"
                                    aria-pressed={medalFilter === f}
                                    onClick={() => setMedalFilter(f)}
                                    className="flex-1 min-w-0 min-h-[44px] py-1.5 rounded-md text-xs font-extrabold transition-colors"
                                    style={{
                                        backgroundColor: medalFilter === f ? `${filterColor}20` : 'transparent',
                                        color: medalFilter === f ? filterColor : theme.sub,
                                    }}
                                >
                                    {f === 'all' ? `Todas (${medalStats.unlocked}/${MEDALS.length})` : f === 'bronze' ? `Bronce (${medalStats.bronze})` : f === 'silver' ? `Plata (${medalStats.silver})` : `Oro (${medalStats.gold})`}
                                </button>
                                );
                            })}
                        </div>

                        {filteredMedals.length === 0 && (
                            <p className="text-center text-[11px] py-6" style={{ color: theme.sub }}>
                                Sin medallas en este nivel todavía.
                            </p>
                        )}
                        {medalGroups.map(group => (
                            <div key={group.block} className="space-y-2">
                                <h3 className="ev-eyebrow pt-2" style={{ color: theme.sub }}>
                                    {group.label} · {group.medals.filter(m => m.tier !== 'locked').length}/{group.medals.length}
                                </h3>
                                <div className="grid grid-cols-3 gap-2">
                                    {group.medals.map(medal => {
                                        const isLocked = medal.tier === 'locked';
                                        const color = TIER_COLORS[medal.tier];
                                        return (
                                            <div
                                                key={medal.id}
                                                className="p-3 rounded-xl border text-center"
                                                style={{
                                                    backgroundColor: isLocked ? withAlpha(theme.border, '40') : `${color}1f`,
                                                    borderColor: isLocked ? withAlpha(theme.border, '40') : `${color}80`,
                                                }}
                                            >
                                                <div className="text-xl mb-1 flex items-center justify-center" style={{ filter: !isLocked ? `drop-shadow(0 0 4px ${color})` : 'none', color: theme.sub }}>
                                                    {medal.tier === 'gold' ? '🥇' : medal.tier === 'silver' ? '🥈' : medal.tier === 'bronze' ? '🥉' : <Lock size={18} aria-hidden="true" />}
                                                </div>
                                                <p className="text-[11px] font-bold leading-tight break-words" style={{ color: isLocked ? theme.sub : readableInkOnCard(theme, color) }}>
                                                    {medal.name}
                                                </p>
                                                <p className="text-[11px] font-semibold mt-0.5" style={{ color: isLocked ? theme.sub : readableInkOnCard(theme, color) }}>
                                                    {medal.tier === 'gold' ? '🥇 Oro' : medal.tier === 'silver' ? '🥈 Plata' : medal.tier === 'bronze' ? '🥉 Bronce' : 'Sin desbloquear'}
                                                </p>
                                                {medal.value !== null && medal.nextThreshold !== null ? (
                                                    <>
                                                        <div className="h-1.5 rounded-full mt-2 overflow-hidden" style={{ backgroundColor: withAlpha(theme.border, '40') }} role="progressbar" aria-valuemin={0} aria-valuemax={medal.nextThreshold} aria-valuenow={Math.min(medal.value, medal.nextThreshold)} aria-label={`Progreso de ${medal.name}`}>
                                                            <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.round((medal.value / medal.nextThreshold) * 100))}%`, backgroundColor: isLocked ? theme.sub : color }} />
                                                        </div>
                                                        <p className="text-[11px] leading-snug mt-1" style={{ color: theme.sub }}>
                                                            {`${medal.value.toLocaleString('es-ES')} / ${medal.nextThreshold.toLocaleString('es-ES')}`}
                                                        </p>
                                                    </>
                                                ) : (
                                                    <p className="text-[11px] leading-snug mt-1" style={{ color: theme.sub }}>
                                                        {medal.tier === 'gold' || medal.nextThreshold === null
                                                            ? 'Nivel máximo'
                                                            : `Bronce ${medal.bronze} · Plata ${medal.silver}${medal.gold !== null ? ` · Oro ${medal.gold}` : ''}`}
                                                    </p>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* Trophies section */}
                {activeSection === 'trophies' && (
                    <div {...tabs.panelProps('trophies')} className="space-y-2 animate-in fade-in duration-200">
                        {trophyGroups.map(group => (
                            <div key={group.name} className="space-y-2">
                                <h3 className="ev-eyebrow pt-2" style={{ color: theme.sub }}>
                                    {group.name} · {group.trophies.filter(t => t.unlocked).length}/{group.trophies.length}
                                </h3>
                                {group.trophies.map(trophy => (
                                    <div
                                        key={trophy.id}
                                        className="flex items-center gap-3 px-3 py-2.5 rounded-xl border"
                                        style={{
                                            backgroundColor: trophy.unlocked ? `${theme.accent}1a` : withAlpha(theme.border, '40'),
                                            borderColor: trophy.unlocked ? `${theme.accent}66` : withAlpha(theme.border, '40'),
                                        }}
                                    >
                                        <span className="text-lg flex items-center" style={{ color: theme.sub }}>{trophy.unlocked ? '🏆' : <Lock size={16} aria-hidden="true" />}</span>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-[11px] font-black uppercase tracking-wider break-words" style={{ color: trophy.unlocked ? theme.text : theme.sub }}>
                                                {trophy.name}
                                            </p>
                                            <p className="text-[11px] font-mono" style={{ color: theme.sub }}>
                                                {trophy.unlocked ? `Desbloqueado · +${trophy.xpReward} XP` : `Sin desbloquear · +${trophy.xpReward} XP al conseguirlo`}
                                            </p>
                                        </div>
                                        {trophy.unlocked && <Star size={14} className="shrink-0" style={{ color: accentOnDark }} />}
                                    </div>
                                ))}
                            </div>
                        ))}
                    </div>
                )}

                {/* Collectibles section */}
                {activeSection === 'collectibles' && (
                    <div {...tabs.panelProps('collectibles')} className="space-y-4 animate-in fade-in duration-200">
                        <p className="text-xs leading-relaxed flex items-center gap-1.5" style={{ color: theme.sub }}>
                            <Lock size={12} aria-hidden="true" /> Aún por descubrir: se revelan al completar rondas y protocolos. Los conseguidos muestran su icono y nombre.
                        </p>
                        {setList.map(set => (
                            <div key={set.id} className="rounded-2xl border overflow-hidden" style={{ borderColor: set.isComplete ? `${theme.accent}40` : withAlpha(theme.border, '40') }}>
                                <div
                                    className="flex items-center justify-between px-4 py-3"
                                    style={{
                                        backgroundColor: set.isComplete ? `${theme.accent}10` : withAlpha(theme.border, '40'),
                                    }}
                                >
                                    <div>
                                        <p className="text-[10px] font-black uppercase tracking-wider break-words" style={{ color: set.isComplete ? accentOnDark : theme.text }}>
                                            {set.name}
                                        </p>
                                        <p className="text-[11px] font-mono" style={{ color: theme.sub }}>
                                            {set.subtitle} · {set.completedCount}/{set.items.length}
                                        </p>
                                    </div>
                                    {set.isComplete && (
                                        <span className="text-[11px] font-black uppercase px-2 py-0.5 rounded-full shrink-0 ml-2" style={{ backgroundColor: `${theme.accent}20`, color: accentOnDark }}>
                                            ✓ COMPLETO
                                        </span>
                                    )}
                                </div>
                                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 p-3">
                                    {set.items.map(item => (
                                        <div
                                            key={item.id}
                                            className="flex flex-col items-center gap-1 py-3 px-1 rounded-lg"
                                            style={{
                                                backgroundColor: item.unlocked ? withAlpha(theme.border, '40') : 'transparent',
                                            }}
                                        >
                                            <span className="text-2xl flex items-center" style={{ color: theme.sub }} aria-hidden="true">{item.unlocked ? item.icon : <Lock size={20} />}</span>
                                            <span className="text-[11px] font-bold text-center leading-tight break-words w-full px-0.5" style={{ color: item.unlocked ? theme.text : theme.sub }}>
                                                {item.unlocked ? item.name : 'Sin desbloquear'}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};
