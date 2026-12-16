import React, { useState, useMemo, useRef, useEffect } from 'react';
import { ThemeConfig, PlayerProgression, MedalTier, InfinityVault } from '../../types';
import { X, Trophy, Award, Package, Star, Lock } from 'lucide-react';
import { xpToNextLevel } from '../../utils/progression/xpCurves';
import { MEDALS } from '../../utils/progression/medals';
import { TROPHIES } from '../../utils/progression/trophies';
import { COLLECTIBLES, SETS } from '../../utils/progression/collectibles';
import { useDialogA11y } from '../../hooks/useDialog';
import { readableOnDark } from '../../utils/color';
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

const ERA_LABELS: Record<string, string> = {
    base: 'Era Base',
    prestidigitacion: 'Prestidigitación',
    prestidigitacion_elite: 'Prestidigitación Élite',
    supremo: 'Estado Supremo',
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

    // Superficie fija casi negra: acento y rango se aclaran hasta
    // leerse (los acentos de temas claros caían a ~3:1 como texto).
    const accentOnDark = readableOnDark(theme.accent);
    const rankOnDark = readableOnDark(progression.rank.color);
    // Perfiles guardados con el placeholder antiguo ⬜.
    const rankIcon = progression.rank.icon === '⬜' ? '🌱' : progression.rank.icon;
    const rankTitle = progression.rank.title.replace(/^⬜\s*/, '');

    return (
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={`Perfil de ${playerName}`}
            className="md-profile fixed inset-0 z-[250] flex flex-col"
            style={{ backgroundColor: '#0a0a0c' }}
        >
            {/* Header */}
            <div className="flex items-center justify-between px-5 pt-[calc(1rem+env(safe-area-inset-top))] pb-3">
                <button
                    type="button"
                    aria-label="Cerrar perfil"
                    onClick={onClose}
                    className="w-11 h-11 rounded-full flex items-center justify-center bg-white/10 active:scale-90 transition-transform"
                    style={{ color: '#cbd5e1' }}
                >
                    <X size={18} />
                </button>
                <span className="ev-eyebrow" style={{ color: '#cbd5e1' }}>
                    Perfil de jugador
                </span>
                <div className="w-11" />
            </div>

            {/* Profile card */}
            <div className="px-5 py-4">
                <div
                    className="rounded-3xl border p-5 relative overflow-hidden"
                    style={{
                        backgroundColor: `${progression.rank.color}08`,
                        borderColor: `${progression.rank.color}30`,
                    }}
                >
                    <div className="absolute top-0 right-0 w-32 h-32 opacity-5 pointer-events-none" style={{
                        background: `radial-gradient(circle, ${progression.rank.color}, transparent 70%)`
                    }} />

                    <div className="flex items-center gap-4 mb-4 relative z-10">
                        <div
                            className="text-4xl"
                            style={{
                                filter: progression.rank.glow ? `drop-shadow(0 0 12px ${progression.rank.color})` : 'none'
                            }}
                        >
                            {rankIcon}
                        </div>
                        <div className="flex-1 min-w-0">
                            <h2 tabIndex={-1} data-dialog-initial className="text-lg font-black tracking-wider break-words" style={{ color: '#fff' }}>
                                {playerName}
                            </h2>
                            <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: rankOnDark }}>
                                {ERA_LABELS[progression.era]}
                            </p>
                        </div>
                    </div>

                    {/* Rank title */}
                    <div className="mb-3">
                        <p className="text-xs font-black uppercase tracking-wider break-words" style={{ color: rankOnDark }}>
                            {rankTitle}
                        </p>
                    </div>

                    {/* XP bar */}
                    {!isSupremo ? (
                        <div>
                            <div className="flex justify-between mb-1">
                                <span className="text-[11px] font-mono" style={{ color: '#cbd5e1' }}>
                                    Nivel {progression.level}
                                </span>
                                <span className="text-[11px] font-mono" style={{ color: '#cbd5e1' }}>
                                    {current} / {needed} XP
                                </span>
                            </div>
                            <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: `${progression.rank.color}15` }}>
                                <div
                                    className="h-full rounded-full transition-all duration-700"
                                    style={{
                                        width: `${Math.round(progress * 100)}%`,
                                        background: `linear-gradient(90deg, ${progression.rank.color}80, ${progression.rank.color})`
                                    }}
                                />
                            </div>
                            <div className="flex justify-between mt-1.5">
                                <span className="text-[11px] font-mono" style={{ color: '#fff' }}>
                                    XP total: {progression.totalXpAllTime.toLocaleString('es-ES')}
                                </span>
                                {progression.prestigeCount > 0 && (
                                    <span className="text-[11px] font-black uppercase" style={{ color: rankOnDark }}>
                                        ✦ Prestigio ×{progression.prestigeCount}
                                    </span>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="text-center py-2">
                            <span className="text-xl font-black" style={{ color: rankOnDark }}>
                                ∞ SUPREMO
                            </span>
                            <p className="text-[11px] font-mono mt-1" style={{ color: '#fff' }}>
                                Legado: {(progression.legacyPoints || 0).toLocaleString('es-ES')} pts
                            </p>
                        </div>
                    )}

                    {/* Quick stats row */}
                    <div className="grid grid-cols-4 gap-2 mt-4 pt-3 border-t" style={{ borderColor: `${progression.rank.color}15` }}>
                        <div className="text-center">
                            <p className="text-sm font-black" style={{ color: '#fff' }}>{medalStats.unlocked}</p>
                            <p className="ev-eyebrow" style={{ color: '#fff' }}>Medallas</p>
                        </div>
                        <div className="text-center">
                            <p className="text-sm font-black" style={{ color: '#fff' }}>{progression.trophies.length}</p>
                            <p className="ev-eyebrow" style={{ color: '#fff' }}>Trofeos</p>
                        </div>
                        <div className="text-center">
                            <p className="text-sm font-black" style={{ color: '#fff' }}>{progression.collectibles.length}</p>
                            <p className="ev-eyebrow" style={{ color: '#fff' }}>Objetos</p>
                        </div>
                        <div className="text-center">
                            <p className="text-sm font-black" style={{ color: '#fff' }}>{progression.counters.sessionsPlayed}</p>
                            <p className="ev-eyebrow" style={{ color: '#fff' }}>Sesiones</p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Section tabs */}
            <div {...tabs.tabListProps} aria-label="Secciones del perfil" className="flex gap-1 mx-5 mb-3 p-1 rounded-xl" style={{ backgroundColor: 'rgba(255,255,255,0.05)' }}>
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
                            backgroundColor: activeSection === tab.id ? `${theme.accent}20` : 'transparent',
                            color: activeSection === tab.id ? accentOnDark : '#cbd5e1',
                        }}
                    >
                        {tab.icon}
                        <span className="text-xs font-extrabold">{tab.label}</span>
                        <span className="text-[11px] font-mono">{tab.count}</span>
                    </button>
                ))}
            </div>

            {/* Content */}
            <div ref={scrollRef} tabIndex={0} role="region" aria-label="Perfil del jugador" data-scroll-region className="flex-1 overflow-y-auto px-5 pb-[calc(2rem+env(safe-area-inset-bottom))] no-scrollbar">
                {/* Medals section */}
                {activeSection === 'medals' && (
                    <div {...tabs.panelProps('medals')} className="space-y-3 animate-in fade-in duration-200">
                        <div role="group" aria-label="Filtrar medallas por nivel" className="flex gap-1 p-0.5 rounded-lg" style={{ backgroundColor: 'rgba(255,255,255,0.03)' }}>
                            {(['all', 'bronze', 'silver', 'gold'] as const).map(f => {
                                const filterColor = f === 'all' ? accentOnDark : readableOnDark(TIER_COLORS[f]);
                                return (
                                <button
                                    key={f}
                                    type="button"
                                    aria-pressed={medalFilter === f}
                                    onClick={() => setMedalFilter(f)}
                                    className="flex-1 min-w-0 min-h-[44px] py-1.5 rounded-md text-xs font-extrabold transition-colors"
                                    style={{
                                        backgroundColor: medalFilter === f ? `${filterColor}20` : 'transparent',
                                        color: medalFilter === f ? filterColor : '#cbd5e1',
                                    }}
                                >
                                    {f === 'all' ? `Todas (${medalStats.unlocked}/${MEDALS.length})` : f === 'bronze' ? `Bronce (${medalStats.bronze})` : f === 'silver' ? `Plata (${medalStats.silver})` : `Oro (${medalStats.gold})`}
                                </button>
                                );
                            })}
                        </div>

                        {filteredMedals.length === 0 && (
                            <p className="text-center text-[11px] py-6" style={{ color: '#cbd5e1' }}>
                                Sin medallas en este nivel todavía.
                            </p>
                        )}
                        {medalGroups.map(group => (
                            <div key={group.block} className="space-y-2">
                                <h3 className="ev-eyebrow pt-2" style={{ color: '#cbd5e1' }}>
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
                                                    backgroundColor: isLocked ? 'rgba(255,255,255,0.02)' : `${color}1f`,
                                                    borderColor: isLocked ? 'rgba(255,255,255,0.08)' : `${color}80`,
                                                    opacity: isLocked ? 0.75 : 1,
                                                }}
                                            >
                                                <div className="text-xl mb-1 flex items-center justify-center" style={{ filter: !isLocked ? `drop-shadow(0 0 4px ${color})` : 'none', color: '#94a3b8' }}>
                                                    {medal.tier === 'gold' ? '🥇' : medal.tier === 'silver' ? '🥈' : medal.tier === 'bronze' ? '🥉' : <Lock size={18} aria-hidden="true" />}
                                                </div>
                                                <p className="text-[11px] font-bold leading-tight break-words" style={{ color: isLocked ? '#cbd5e1' : readableOnDark(color) }}>
                                                    {medal.name}
                                                </p>
                                                <p className="text-[11px] font-semibold mt-0.5" style={{ color: isLocked ? '#94a3b8' : readableOnDark(color) }}>
                                                    {medal.tier === 'gold' ? '🥇 Oro' : medal.tier === 'silver' ? '🥈 Plata' : medal.tier === 'bronze' ? '🥉 Bronce' : 'Sin desbloquear'}
                                                </p>
                                                {medal.value !== null && medal.nextThreshold !== null ? (
                                                    <>
                                                        <div className="h-1.5 rounded-full mt-2 overflow-hidden" style={{ backgroundColor: 'rgba(255,255,255,0.12)' }} role="progressbar" aria-valuemin={0} aria-valuemax={medal.nextThreshold} aria-valuenow={Math.min(medal.value, medal.nextThreshold)} aria-label={`Progreso de ${medal.name}`}>
                                                            <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.round((medal.value / medal.nextThreshold) * 100))}%`, backgroundColor: isLocked ? '#94a3b8' : color }} />
                                                        </div>
                                                        <p className="text-[11px] leading-snug mt-1" style={{ color: '#cbd5e1' }}>
                                                            {`${medal.value.toLocaleString('es-ES')} / ${medal.nextThreshold.toLocaleString('es-ES')}`}
                                                        </p>
                                                    </>
                                                ) : (
                                                    <p className="text-[11px] leading-snug mt-1" style={{ color: '#cbd5e1' }}>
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
                                <h3 className="ev-eyebrow pt-2" style={{ color: '#cbd5e1' }}>
                                    {group.name} · {group.trophies.filter(t => t.unlocked).length}/{group.trophies.length}
                                </h3>
                                {group.trophies.map(trophy => (
                                    <div
                                        key={trophy.id}
                                        className="flex items-center gap-3 px-3 py-2.5 rounded-xl border"
                                        style={{
                                            backgroundColor: trophy.unlocked ? `${theme.accent}1a` : 'rgba(255,255,255,0.02)',
                                            borderColor: trophy.unlocked ? `${theme.accent}66` : 'rgba(255,255,255,0.08)',
                                            opacity: trophy.unlocked ? 1 : 0.75,
                                        }}
                                    >
                                        <span className="text-lg flex items-center" style={{ color: '#94a3b8' }}>{trophy.unlocked ? '🏆' : <Lock size={16} aria-hidden="true" />}</span>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-[11px] font-black uppercase tracking-wider break-words" style={{ color: trophy.unlocked ? '#fff' : '#cbd5e1' }}>
                                                {trophy.name}
                                            </p>
                                            <p className="text-[11px] font-mono" style={{ color: '#cbd5e1' }}>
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
                        <p className="text-xs leading-relaxed flex items-center gap-1.5" style={{ color: '#cbd5e1' }}>
                            <Lock size={12} aria-hidden="true" /> Aún por descubrir: se revelan al completar rondas y protocolos. Los conseguidos muestran su icono y nombre.
                        </p>
                        {setList.map(set => (
                            <div key={set.id} className="rounded-2xl border overflow-hidden" style={{ borderColor: set.isComplete ? `${theme.accent}40` : 'rgba(255,255,255,0.05)' }}>
                                <div
                                    className="flex items-center justify-between px-4 py-3"
                                    style={{
                                        backgroundColor: set.isComplete ? `${theme.accent}10` : 'rgba(255,255,255,0.03)',
                                    }}
                                >
                                    <div>
                                        <p className="text-[10px] font-black uppercase tracking-wider break-words" style={{ color: set.isComplete ? accentOnDark : '#fff' }}>
                                            {set.name}
                                        </p>
                                        <p className="text-[11px] font-mono" style={{ color: '#cbd5e1' }}>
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
                                                backgroundColor: item.unlocked ? 'rgba(255,255,255,0.05)' : 'transparent',
                                            }}
                                        >
                                            <span className="text-2xl flex items-center" style={{ color: '#94a3b8' }} aria-hidden="true">{item.unlocked ? item.icon : <Lock size={20} />}</span>
                                            <span className="text-[11px] font-bold text-center leading-tight break-words w-full px-0.5" style={{ color: item.unlocked ? '#fff' : '#cbd5e1' }}>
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
