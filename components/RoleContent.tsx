

import React from 'react';
import { GamePlayer, ThemeConfig } from '../types';
import { Shield, Skull, Eye, Beer, Network, AlertCircle, Check, Crown, Siren, Smile, Gavel, UserMinus, Sparkles, Fingerprint, BookOpen, HeartHandshake } from 'lucide-react';
import { RenunciaResultBadge } from './RenunciaResultBadge';
import { categoryDisplayName } from '../categories';
import { PARTY_ROLE_INFO, partyRolePower } from '../utils/partyLogic';

interface RoleContentProps {
    player: GamePlayer;
    theme: ThemeConfig;
    color: string;
    isParty?: boolean;
    partyAlcoholFree?: boolean;
    isHighIntensity?: boolean;
    isOracleSelectionMade?: boolean;
    oracleOptions?: string[];
    isTransmitting?: boolean;
    onOracleOptionSelect?: (hint: string) => void;
    isHolding?: boolean;
    isArchitectLoading?: boolean;
    specialHoldType?: 'architect' | 'sifon' | 'renuncia' | 'prisma';
    /** Modo discreto: icono/color/animación idénticos para todos los roles. */
    discreetMode?: boolean;
}

export const RoleContent: React.FC<RoleContentProps> = ({
    player,
    theme,
    color,
    isParty,
    partyAlcoholFree = false,
    isHighIntensity,
    isOracleSelectionMade,
    oracleOptions,
    isTransmitting,
    onOracleOptionSelect,
    specialHoldType,
    discreetMode = true
}) => {
    const getFontSize = (text: string) => {
        const len = text.length;
        if (len > 35) return '0.9rem'; 
        if (len > 25) return '1.1rem'; 
        if (len > 18) return '1.3rem';
        if (len > 12) return '1.5rem';
        if (len > 8)  return '1.9rem'; 
        if (len > 5)  return '2.4rem'; 
        return '3.0rem';               
    };

    // La puerta especial solo pertenece a la fase de decisión. En su
    // turno normal (y al revisar rol) el Arquitecto ve su carta.
    if (specialHoldType) {
        // Modo discreto: la puerta especial es idéntica para
        // Arquitecto/Sifón/Renuncia/Prisma (mismo color del jugador,
        // mismo icono, mismo texto neutro). Sin esto, el color/icono
        // de la puerta delataba el protocolo a la mesa.
        if (discreetMode) {
            return (
                <div className="flex-1 flex flex-col items-center justify-center text-center select-none py-10 gap-4">
                    <div className="relative flex items-center justify-center mb-2">
                        <div className="absolute w-28 h-28 rounded-full blur-xl animate-pulse" style={{ backgroundColor: `${color}30` }} />
                        <div className="absolute w-24 h-24 rounded-full border border-dashed opacity-60 animate-[spin_12s_linear_infinite_reverse]" style={{ borderColor: `${color}50` }} />
                        <Fingerprint size={48} className="relative z-10" style={{ color }} />
                    </div>
                    <h3 className="text-xl font-black uppercase tracking-widest text-center animate-pulse" style={{ color: theme.text }}>
                        Suelta la tarjeta
                    </h3>
                </div>
            );
        }
        const type = specialHoldType;
        let colorClass = 'text-green-500';
        let bgGlowClass = 'bg-green-600/30';
        let borderGlowClass = 'border-green-500/30';
        let auraClass = 'bg-green-500/20';
        let dropShadowStyle = 'drop-shadow-[0_0_10px_rgba(34,197,94,0.8)]';
        let Icon = Shield;

        if (type === 'sifon') {
            colorClass = 'text-cyan-400';
            bgGlowClass = 'bg-cyan-600/30';
            borderGlowClass = 'border-cyan-500/30';
            auraClass = 'bg-cyan-500/20';
            dropShadowStyle = 'drop-shadow-[0_0_10px_rgba(6,182,212,0.8)]';
            Icon = Network;
        } else if (type === 'renuncia') {
            colorClass = 'text-amber-500';
            bgGlowClass = 'bg-amber-600/30';
            borderGlowClass = 'border-amber-500/30';
            auraClass = 'bg-amber-500/20';
            dropShadowStyle = 'drop-shadow-[0_0_10px_rgba(245,158,11,0.8)]';
            Icon = UserMinus;
        } else if (type === 'prisma') {
            colorClass = 'text-fuchsia-500';
            bgGlowClass = 'bg-fuchsia-600/30';
            borderGlowClass = 'border-fuchsia-500/30';
            auraClass = 'bg-fuchsia-500/20';
            dropShadowStyle = 'drop-shadow-[0_0_10px_rgba(217,70,239,0.8)]';
            Icon = Sparkles;
        }

        return (
            <div className="flex-1 flex flex-col items-center justify-center text-center select-none py-10 gap-4">
                <div className="relative flex items-center justify-center mb-2">
                    <div className={`absolute w-28 h-28 ${bgGlowClass} rounded-full blur-xl animate-pulse`} />
                    <div className={`absolute w-24 h-24 rounded-full border ${borderGlowClass} border-dashed opacity-60 animate-[spin_12s_linear_infinite_reverse]`} />
                    <div className={`absolute w-16 h-16 ${auraClass} rounded-full blur-md mix-blend-screen animate-imp-aura-pulse`} />
                    <Icon size={48} className={`${colorClass} relative z-10 ${dropShadowStyle} animate-[bounce_2s_infinite]`} />
                </div>
                <h3 className={`text-xl font-black ${colorClass} uppercase tracking-widest text-center animate-pulse`}>
                    Suelta la tarjeta
                </h3>
            </div>
        );
    }

    return (
        <div className="flex flex-col items-center h-full animate-in fade-in duration-200 relative">
            
            {/* Oracle Warning Badge (Top Right of Card Content) */}
            {player.isImp && player.oracleChosen && (
                <div className="absolute -top-2 -right-4 z-30 animate-in slide-in-from-top fade-in duration-500 delay-300">
                    <div
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full backdrop-blur-xl border ${discreetMode ? '' : 'border-violet-500/50 shadow-[0_0_15px_rgba(139,92,246,0.4)] animate-pulse'}`}
                        style={{ backgroundColor: discreetMode ? theme.cardBg : 'rgba(139, 92, 246, 0.15)', borderColor: discreetMode ? theme.border : undefined }}
                    >
                        <Eye size={12} className={discreetMode ? '' : 'text-violet-300'} style={discreetMode ? { color: theme.text } : undefined} />
                        <span className={`text-[8px] font-black uppercase tracking-wider ${discreetMode ? '' : 'text-violet-300'}`} style={discreetMode ? { color: theme.text } : undefined}>
                            FILTRADO
                        </span>
                    </div>
                </div>
            )}

            {/* Renuncia Result Badge */}
            <RenunciaResultBadge 
              isWitness={player.isWitness || false}
              hasRejectedRole={player.hasRejectedImpRole || false}
              wasTransferred={player.wasTransferred || false}
              theme={theme}
              discreetMode={discreetMode}
            />

            {/* ✨ MAGISTRADO BADGE */}
            {player.isAlcalde && !player.isImp && (
                <div className="absolute -top-6 left-1/2 -translate-x-1/2 z-40 w-full animate-in slide-in-from-top duration-700">
                    <div className="flex flex-col items-center">
                        <div 
                            className="flex items-center gap-2 px-4 py-2 rounded-full backdrop-blur-md shadow-lg border-b-2"
                            style={{
                                backgroundColor: discreetMode ? theme.cardBg : 'rgba(255, 215, 0, 0.2)',
                                borderColor: discreetMode ? theme.border : '#FFD700',
                                boxShadow: discreetMode ? 'none' : '0 0 20px rgba(255, 215, 0, 0.3)'
                            }}
                        >
                            <Crown size={16} style={{ color: discreetMode ? theme.text : '#FFD700' }} className={discreetMode ? '' : 'animate-bounce'} />
                            <span className="text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: discreetMode ? theme.text : '#FFD700' }}>
                                ALCALDE
                            </span>
                            <Crown size={16} style={{ color: discreetMode ? theme.text : '#FFD700' }} className={discreetMode ? '' : 'animate-bounce'} />
                        </div>
                    </div>
                </div>
            )}

            {/* TOP SECTION: Role & Icon */}
            <div className="flex-none flex flex-col items-center justify-center gap-2 w-full pt-6">
                {discreetMode ? (
                    <div className="relative flex items-center justify-center mb-1">
                        <div className="absolute w-28 h-28 rounded-full blur-xl animate-pulse" style={{ backgroundColor: `${color}30` }} />
                        <div className="absolute w-24 h-24 rounded-full border border-dashed opacity-60 animate-[spin_12s_linear_infinite_reverse]" style={{ borderColor: `${color}50` }} />
                        <Fingerprint size={48} className="relative z-10" style={{ color }} />
                    </div>
                ) : player.isImp ? (
                    <div className="relative flex items-center justify-center mb-1">
                        <div className="absolute w-28 h-28 bg-red-600/30 rounded-full blur-xl animate-pulse" />
                        <div className="absolute w-24 h-24 rounded-full border border-red-500/30 border-dashed opacity-60 animate-spin-glitch" />
                        <div className="absolute w-16 h-16 bg-red-500/20 rounded-full blur-md mix-blend-screen animate-imp-aura-pulse" />
                        <Skull size={48} className="text-red-500 relative z-10 drop-shadow-[0_0_10px_rgba(220,38,38,0.8)] animate-impostor-shake" />
                    </div>
                ) : player.isOracle ? (
                    <div className="relative flex items-center justify-center mb-1">
                        <div className="absolute w-28 h-28 bg-violet-600/30 rounded-full blur-xl animate-pulse" />
                        <div className="absolute w-24 h-24 rounded-full border border-violet-500/30 border-dashed opacity-60 animate-[spin_10s_linear_infinite]" />
                        <Eye size={48} className="text-violet-400 relative z-10 drop-shadow-[0_0_15px_rgba(139,92,246,0.8)]" />
                    </div>
                ) : player.isAlcalde ? (
                    <div className="relative flex items-center justify-center mb-1">
                        <div className="absolute w-28 h-28 bg-yellow-600/30 rounded-full blur-xl animate-pulse" />
                        <div className="absolute w-24 h-24 rounded-full border border-yellow-500/30 border-dashed opacity-60 animate-[spin_12s_linear_infinite]" />
                        <Gavel size={48} className="relative z-10 drop-shadow-[0_0_15px_rgba(255,215,0,0.8)]" style={{ color: '#FFD700' }} />
                    </div>
                ) : (
                            <div className="relative flex items-center justify-center mb-1">
                                <div className={`absolute w-28 h-28 ${player.isGlitchy ? 'bg-red-600/30' : 'bg-green-600/30'} rounded-full blur-xl animate-pulse`} />
                                <div className={`absolute w-24 h-24 rounded-full border ${player.isGlitchy ? 'border-red-500/30' : 'border-green-500/30'} border-dashed opacity-60 ${player.isGlitchy ? 'animate-spin-glitch' : 'animate-[spin_12s_linear_infinite_reverse]'}`} />
                                <div className={`absolute w-16 h-16 ${player.isGlitchy ? 'bg-red-500/20' : 'bg-green-500/20'} rounded-full blur-md mix-blend-screen animate-imp-aura-pulse`} />
                                <Shield size={48} className={`${player.isGlitchy ? 'text-red-500 animate-impostor-shake' : 'text-green-500'} relative z-10 drop-shadow-[0_0_10px_rgba(34,197,94,0.8)]`} />
                            </div>
                        )}

                {player.isArchitect && (
                    <div className="flex flex-col items-center gap-1 mb-2 mt-1 animate-in fade-in zoom-in duration-300">
                        <span className="text-xs font-black uppercase tracking-widest" style={{ color: discreetMode ? theme.text : '#22c55e' }}>
                            Eres un civil
                        </span>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-center max-w-[200px] leading-snug" style={{ color: theme.sub }}>
                            Te ha tocado elegir la palabra de la ronda
                        </span>
                    </div>
                )}

                <h3 
                    className={`text-xl font-black uppercase tracking-widest ${discreetMode ? '' : (player.isImp ? 'text-red-500 glitch-text-anim' : (player.isOracle ? 'text-violet-400' : (player.isAlcalde ? 'gold-glow' : (player.isArchitect ? 'text-cyan-400 drop-shadow-[0_0_8px_rgba(34,211,238,0.4)]' : (player.isGlitchy ? 'text-green-500 glitch-text-anim' : 'text-green-500')))))}`}
                    data-text={player.isOracle ? 'ORÁCULO' : (player.isArchitect ? 'ARQUITECTO' : player.role)}
                    style={discreetMode ? { color: theme.text } : (player.isAlcalde ? { color: '#FFD700' } : {})}
                >
                    {player.isOracle ? 'ORÁCULO' : (player.isArchitect ? 'ARQUITECTO' : player.role)}
                </h3>

                {player.isVanguardia && (
                    <div className="mt-2 flex flex-col items-center animate-in fade-in zoom-in duration-300">
                        <p className={`text-xs font-black uppercase tracking-wide text-center max-w-[240px] leading-tight p-2 rounded border ${discreetMode ? '' : 'text-white drop-shadow-md bg-red-600/20 border-red-500/50'}`}
                            style={discreetMode ? { color: theme.text, backgroundColor: theme.cardBg, borderColor: theme.border } : undefined}>
                            {player.oracleChosen
                                ? 'Te toca comenzar a hablar. Tu pista la eligió el Oráculo'
                                : 'Te toca comenzar a hablar, tienes una pista adicional'}
                        </p>
                    </div>
                )}

                {/* Mensaje especial para el Alcalde */}
                {player.isAlcalde && (
                    <p className="text-[10px] font-bold text-center opacity-80 uppercase tracking-wider" style={{ color: discreetMode ? theme.sub : '#FFD700' }}>
                        Tu voto cuenta doble en caso de empate
                    </p>
                )}

                {isParty && player.partyRole && player.partyRole !== 'civil' && (
                    <div 
                        className="border px-3 py-1.5 rounded-2xl flex flex-col items-center gap-0.5 mb-1 mt-1 max-w-full"
                        style={{
                            backgroundColor: discreetMode ? theme.cardBg : player.partyRole === 'bartender' ? 'rgba(236, 72, 153, 0.2)' :
                                             player.partyRole === 'vip' ? 'rgba(234, 179, 8, 0.2)' :
                                             player.partyRole === 'alguacil' ? 'rgba(59, 130, 246, 0.2)' :
                                             player.partyRole === 'cronista' ? 'rgba(20, 184, 166, 0.2)' :
                                             player.partyRole === 'anfitrion' ? 'rgba(34, 197, 94, 0.2)' :
                                             'rgba(168, 85, 247, 0.2)',
                            borderColor: discreetMode ? theme.border : player.partyRole === 'bartender' ? 'rgba(236, 72, 153, 0.5)' :
                                         player.partyRole === 'vip' ? 'rgba(234, 179, 8, 0.5)' :
                                         player.partyRole === 'alguacil' ? 'rgba(59, 130, 246, 0.5)' :
                                         player.partyRole === 'cronista' ? 'rgba(20, 184, 166, 0.5)' :
                                         player.partyRole === 'anfitrion' ? 'rgba(34, 197, 94, 0.5)' :
                                         'rgba(168, 85, 247, 0.5)'
                        }}
                    >
                        <span className="flex items-center gap-1.5">
                        {discreetMode ? <Beer size={12} style={{ color: theme.text }} /> :
                         player.partyRole === 'bartender' ? <Beer size={12} className="text-pink-400" /> :
                         player.partyRole === 'vip' ? <Crown size={12} className="text-yellow-400" /> :
                         player.partyRole === 'alguacil' ? <Siren size={12} className="text-blue-400" /> :
                         player.partyRole === 'cronista' ? <BookOpen size={12} className="text-teal-400" /> :
                         player.partyRole === 'anfitrion' ? <HeartHandshake size={12} className="text-green-400" /> :
                         <Smile size={12} className="text-purple-400" />}
                         
                        <span 
                            className="text-[10px] font-black uppercase tracking-widest"
                            style={{
                                color: discreetMode ? theme.text : player.partyRole === 'bartender' ? '#f472b6' :
                                       player.partyRole === 'vip' ? '#facc15' :
                                       player.partyRole === 'alguacil' ? '#60a5fa' :
                                       player.partyRole === 'cronista' ? '#2dd4bf' :
                                       player.partyRole === 'anfitrion' ? '#4ade80' :
                                       '#c084fc'
                            }}
                        >
                            Fiesta: {PARTY_ROLE_INFO[player.partyRole].name}
                        </span>
                        </span>
                        <span className="text-[10px] font-semibold text-center leading-snug" style={{ color: theme.text }}>
                            {partyRolePower(player.partyRole, partyAlcoholFree)}
                        </span>
                    </div>
                )}

                <p
                    style={{ color: theme.sub, visibility: player.isImp ? 'hidden' : 'visible' }}
                    className="text-xs font-black uppercase tracking-[0.2em] text-center break-words px-2 max-w-full"
                    aria-hidden={player.isImp}
                >
                    CATEGORÍA: {player.isImp ? '—' : categoryDisplayName(player.category)}
                </p>

                <div className={`w-2/3 h-px my-2 ${discreetMode ? 'bg-white/20' : (player.isImp ? 'bg-red-500/50 animate-pulse' : (player.isOracle ? 'bg-violet-500/50' : 'bg-white/20'))}`} />
            </div>

            {/* MIDDLE SECTION: Word */}
            <div className="flex-1 flex flex-col items-center justify-center w-full px-4 overflow-visible my-auto mb-8 relative">
                {player.isOracle && !isOracleSelectionMade && !isTransmitting ? (
                    <div className="w-full flex flex-col gap-2 animate-in fade-in zoom-in duration-300">
                        <p className="text-[9px] font-black uppercase tracking-widest text-center mb-1" style={{ color: discreetMode ? theme.text : '#c4b5fd' }}>
                            Elige la pista del Impostor
                        </p>
                        <div className="bg-black/20 p-2 rounded mb-2 border border-white/10">
                            <p className="text-[10px] text-center text-white/50 mb-1">PALABRA CIVIL</p>
                            <p className="text-xl font-black text-center text-white break-words">{player.realWord}</p>
                        </div>
                        <div className="grid gap-2 relative z-50">
                            {oracleOptions?.map((opt, i) => (
                                <button
                                    key={i}
                                    type="button"
                                    aria-label={`Elegir pista: ${opt}`}
                                    onClick={(e) => { e.stopPropagation(); onOracleOptionSelect?.(opt); }}
                                    className={`border py-3 rounded active:scale-95 transition-all text-sm font-bold uppercase tracking-wide cursor-pointer ${discreetMode ? '' : 'bg-violet-500/20 border-violet-500/50 text-violet-100'}`}
                                    style={discreetMode ? { backgroundColor: theme.cardBg, borderColor: theme.border, color: theme.text } : undefined}
                                >
                                    {opt}
                                </button>
                            ))}
                        </div>
                    </div>
                ) : isTransmitting ? (
                    <div className="flex flex-col items-center gap-2">
                        <div className="w-12 h-12 border-4 border-t-transparent rounded-full animate-spin" style={{ borderColor: discreetMode ? theme.border : '#8b5cf6', borderTopColor: 'transparent' }} />
                        <p className="text-xs font-black tracking-widest animate-pulse" style={{ color: discreetMode ? theme.text : '#a78bfa' }}>TRANSMITIENDO...</p>
                    </div>
                ) : (
                    <>
                        <p 
                            style={{ 
                                fontSize: getFontSize(player.word),
                                lineHeight: '1.15',
                                background: discreetMode
                                    ? `linear-gradient(180deg, ${theme.text} 0%, ${color} 100%)`
                                    : (player.isImp
                                        ? 'linear-gradient(180deg, #ffffff 0%, #ff3333 40%, #500000 100%)'
                                        : (player.isOracle
                                            ? 'linear-gradient(180deg, #ffffff 0%, #a78bfa 100%)'
                                            : (player.isAlcalde
                                                ? 'linear-gradient(180deg, #FFFFFF 0%, #FFD700 100%)'
                                                : `linear-gradient(180deg, ${theme.text} 0%, ${color} 100%)`))),
                                WebkitBackgroundClip: 'text',
                                WebkitTextFillColor: 'transparent',
                                backgroundClip: 'text',
                                maxHeight: '100%',
                                width: '100%',
                                maxWidth: '100%',
                                display: '-webkit-box',
                                WebkitLineClamp: 5, 
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                                wordBreak: 'break-word',
                                overflowWrap: 'anywhere',
                                hyphens: 'auto'
                            }}
                            className={`font-black leading-tight text-center uppercase ${!discreetMode && (player.isImp || (isParty && isHighIntensity)) ? 'glitch-text-anim' : ''} ${!discreetMode && player.isAlcalde ? 'gold-glow' : ''}`}
                            data-text={player.word}
                        >
                            {player.word}
                        </p>

                        {player.isImp && player.oracleChosen && (
                             <p className={`mt-2 text-[9px] font-bold uppercase tracking-widest text-center ${discreetMode ? '' : 'text-violet-400 animate-pulse'}`} style={discreetMode ? { color: theme.sub } : undefined}>
                                 Pista elegida por el Oráculo
                             </p>
                        )}

                        {player.isImp && player.nexusPartners && player.nexusPartners.length > 0 && (
                            <div className={`mt-3 w-full bg-black/60 border ${discreetMode ? 'border-white/30' : (player.isImp ? 'border-red-500/60' : 'border-green-500/60')} rounded-xl p-2.5 backdrop-blur-md animate-in fade-in slide-in-from-bottom duration-500 ${discreetMode ? '' : `shadow-[0_0_20px_${player.isImp ? 'rgba(239,68,68,0.35)' : 'rgba(34,197,94,0.35)'}]`}`}>
                                <div className={`flex items-center gap-2 mb-1.5 border-b ${discreetMode ? 'border-white/20' : (player.isImp ? 'border-red-500/30' : 'border-green-500/30')} pb-1.5`}>
                                    <Network size={14} className={`${discreetMode ? 'text-white/80' : (player.isImp ? 'text-red-300' : 'text-green-300')} animate-pulse`} />
                                    <span className={`text-xs font-black ${discreetMode ? 'text-white/80' : (player.isImp ? 'text-red-300' : 'text-green-300')} uppercase tracking-widest ${discreetMode ? '' : `drop-shadow-[0_0_6px_${player.isImp ? 'rgba(239,68,68,0.4)' : 'rgba(34,197,94,0.4)'}]`}`}>
                                        {player.nexusPartners.length === 1 ? (player.isImp ? 'El otro impostor es' : 'El otro infiltrado civil es') : (player.isImp ? 'Los otros impostores son' : 'Los otros infiltrados son')}
                                    </span>
                                </div>
                                <div className="flex flex-wrap justify-center gap-2">
                                    {player.nexusPartners.map((partnerName, idx) => (
                                        <span key={idx} className={`text-sm font-black text-white ${discreetMode ? 'bg-white/20' : (player.isImp ? 'bg-red-600/90' : 'bg-green-600/90')} px-3 py-1 rounded shadow-md uppercase tracking-wider`}>
                                            {partnerName}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                        {player.isImp && player.oracleTriggered && (
                            <div className={`mt-4 flex items-center gap-2 border px-3 py-2 rounded ${discreetMode ? '' : 'bg-amber-500/10 border-amber-500/30 animate-pulse'}`}
                                style={discreetMode ? { backgroundColor: theme.cardBg, borderColor: theme.border } : undefined}>
                                <AlertCircle size={14} className="shrink-0" style={{ color: discreetMode ? theme.text : '#f59e0b' }} />
                                <p className="text-[9px] font-bold leading-tight uppercase" style={{ color: discreetMode ? theme.text : '#f59e0b' }}>PISTA FILTRADA POR EL ORÁCULO</p>
                            </div>
                        )}

                        {player.isOracle && isOracleSelectionMade && (
                            <div className={`mt-2 flex items-center gap-2 border px-3 py-1 rounded ${discreetMode ? '' : 'bg-violet-500/10 border-violet-500/30'}`}
                                style={discreetMode ? { backgroundColor: theme.cardBg, borderColor: theme.border } : undefined}>
                                <Check size={12} style={{ color: discreetMode ? theme.text : '#8b5cf6' }} />
                                <p className="text-[9px] font-bold uppercase" style={{ color: discreetMode ? theme.text : '#a78bfa' }}>Destino Manipulado</p>
                            </div>
                        )}

                        {player.isWitness && (
                          <div className={`mt-6 w-full border rounded-xl p-4 backdrop-blur-md animate-in fade-in slide-in-from-bottom duration-500 ${discreetMode ? '' : 'bg-purple-900/20 border-purple-500/30'}`}
                            style={discreetMode ? { backgroundColor: theme.cardBg, borderColor: theme.border } : undefined}>
                            <div className={`flex items-center gap-2 mb-2 border-b pb-2 ${discreetMode ? '' : 'border-purple-500/20'}`} style={discreetMode ? { borderColor: theme.border } : undefined}>
                              <Eye size={14} className={discreetMode ? '' : 'text-purple-400 animate-pulse'} style={discreetMode ? { color: theme.text } : undefined} />
                              <span className="text-[10px] font-black uppercase tracking-widest" style={{ color: discreetMode ? theme.text : '#c084fc' }}>
                                INFORMACIÓN PRIVILEGIADA
                              </span>
                            </div>
                            
                            <div className="text-center">
                              <p className="text-[9px] uppercase tracking-wide mb-2" style={{ color: discreetMode ? theme.sub : '#d8b4fe' }}>
                                Has transferido tu rol.
                              </p>
                              <span className={`text-base font-black px-4 py-2 rounded-lg shadow-md inline-block uppercase tracking-wider ${discreetMode ? '' : 'text-white bg-purple-600/80'}`}
                                style={discreetMode ? { color: theme.text, backgroundColor: theme.cardBg, border: `1px solid ${theme.border}` } : undefined}>
                                AHORA ERES CIVIL
                              </span>
                            </div>
                            
                            <p className="text-[8px] text-center mt-3 leading-relaxed" style={{ color: discreetMode ? theme.sub : 'rgba(192,132,252,0.7)' }}>
                              Alguien más ha asumido la carga. No sabes quién es.
                            </p>
                          </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
};