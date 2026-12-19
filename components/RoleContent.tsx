

import React from 'react';
import { GamePlayer, ThemeConfig } from '../types';
import { Shield, Skull, Eye, Beer, Network, AlertCircle, Check, Crown, Siren, Smile, Gavel, UserMinus, Sparkles, Fingerprint, BookOpen, HeartHandshake } from 'lucide-react';
import { RenunciaResultBadge } from './RenunciaResultBadge';
import { categoryDisplayName } from '../categories';
import { PARTY_ROLE_INFO, partyRolePower } from '../utils/partyLogic';
import { alertTextColor, readableAccent } from '../utils/color';

interface RoleContentProps {
    player: GamePlayer;
    theme: ThemeConfig;
    color: string;
    isParty?: boolean;
    partyAlcoholFree?: boolean;
    isOracleSelectionMade?: boolean;
    oracleOptions?: string[];
    isTransmitting?: boolean;
    onOracleOptionSelect?: (hint: string) => void;
    specialHoldType?: 'architect' | 'sifon' | 'renuncia' | 'prisma';
    /** Modo discreto: icono/color/animación idénticos para todos los roles. */
    discreetMode?: boolean;
    /** Hoja de revisión: cabecera e icono compactos para que la
        palabra y los bloques extra (otro impostor, pista) quepan
        sin quedar bajo el pliegue manteniendo pulsado. */
    compact?: boolean;
}

export const RoleContent: React.FC<RoleContentProps> = ({
    player,
    theme,
    color,
    isParty,
    partyAlcoholFree = false,
    isOracleSelectionMade,
    oracleOptions,
    isTransmitting,
    onOracleOptionSelect,
    specialHoldType,
    discreetMode = true,
    compact = false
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
                        <div className={`absolute ${compact ? 'w-20 h-20' : 'w-28 h-28'} rounded-full blur-xl`} style={{ backgroundColor: `${color}30` }} />
                        <div className={`absolute ${compact ? 'w-16 h-16' : 'w-24 h-24'} rounded-full border border-dashed opacity-60 animate-[spin_12s_linear_infinite_reverse]`} style={{ borderColor: `${color}50` }} />
                        <Fingerprint size={compact ? 36 : 48} className="relative z-10" style={{ color }} />
                    </div>
                    <h3 className="text-xl font-black uppercase tracking-widest text-center" style={{ color: theme.text }}>
                        Suelta la carta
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
                    <div className={`absolute w-28 h-28 ${bgGlowClass} rounded-full blur-xl`} />
                    <div className={`absolute ${compact ? 'w-16 h-16' : 'w-24 h-24'} rounded-full border ${borderGlowClass} border-dashed opacity-60 animate-[spin_12s_linear_infinite_reverse]`} />
                    <div className={`absolute w-16 h-16 ${auraClass} rounded-full blur-md mix-blend-screen`} />
                    <Icon size={compact ? 36 : 48} className={`${colorClass} relative z-10 ${dropShadowStyle} animate-[bounce_2s_infinite]`} />
                </div>
                <h3 className={`text-xl font-black ${colorClass} uppercase tracking-widest text-center`}>
                    Suelta la carta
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
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border ${discreetMode ? '' : 'border-violet-500/50 shadow-[0_0_15px_rgba(139,92,246,0.4)]'}`}
                        style={{ backgroundColor: discreetMode ? theme.cardBg : 'rgba(139, 92, 246, 0.15)', borderColor: discreetMode ? theme.border : undefined }}
                    >
                        <Eye size={12} className={discreetMode ? '' : 'text-violet-300'} style={{ color: theme.text }} />
                        <span className={`text-[11px] font-black uppercase tracking-wider ''`} style={{ color: theme.text }}>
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
                            className="md-alcalde-badge flex items-center gap-2 px-4 py-2 rounded-full shadow-lg border-b-2"
                            style={{
                                backgroundColor: discreetMode ? theme.cardBg : 'rgba(255, 215, 0, 0.2)',
                                borderColor: discreetMode ? theme.border : '#FFD700',
                                boxShadow: discreetMode ? 'none' : '0 0 20px rgba(255, 215, 0, 0.3)'
                            }}
                        >
                            <Crown size={16} style={{ color: discreetMode ? theme.text : alertTextColor(theme.text, 'warning') }} className={discreetMode ? '' : ''} />
                            <span className="text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: discreetMode ? theme.text : alertTextColor(theme.text, 'warning') }}>
                                ALCALDE
                            </span>
                            <Crown size={16} style={{ color: discreetMode ? theme.text : alertTextColor(theme.text, 'warning') }} className={discreetMode ? '' : ''} />
                        </div>
                    </div>
                </div>
            )}

            {/* TOP SECTION: Role & Icon */}
            <div className={`flex-none flex flex-col items-center justify-center gap-2 w-full ${compact ? 'pt-2' : 'pt-6'}`}>
                {discreetMode ? (
                    <div className="relative flex items-center justify-center mb-1">
                        <div className={`absolute ${compact ? 'w-20 h-20' : 'w-28 h-28'} rounded-full blur-xl`} style={{ backgroundColor: `${color}30` }} />
                        <div className={`absolute ${compact ? 'w-16 h-16' : 'w-24 h-24'} rounded-full border border-dashed opacity-60 animate-[spin_12s_linear_infinite_reverse]`} style={{ borderColor: `${color}50` }} />
                        <Fingerprint size={compact ? 36 : 48} className="relative z-10" style={{ color }} />
                    </div>
                ) : player.isImp ? (
                    <div className="relative flex items-center justify-center mb-1">
                        <div className={`absolute ${compact ? 'w-20 h-20' : 'w-28 h-28'} bg-red-600/30 rounded-full blur-xl`} />
                        <div className={`absolute ${compact ? 'w-16 h-16' : 'w-24 h-24'} rounded-full border border-red-500/30 border-dashed opacity-60`} />
                        <div className="absolute w-16 h-16 bg-red-500/20 rounded-full blur-md mix-blend-screen" />
                        <Skull size={compact ? 36 : 48} className="text-red-500 relative z-10 drop-shadow-[0_0_10px_rgba(220,38,38,0.8)] animate-impostor-shake" />
                    </div>
                ) : player.isOracle ? (
                    <div className="relative flex items-center justify-center mb-1">
                        <div className={`absolute ${compact ? 'w-20 h-20' : 'w-28 h-28'} bg-violet-600/30 rounded-full blur-xl`} />
                        <div className={`absolute ${compact ? 'w-16 h-16' : 'w-24 h-24'} rounded-full border border-violet-500/30 border-dashed opacity-60 animate-[spin_10s_linear_infinite]`} />
                        <Eye size={compact ? 36 : 48} className="text-violet-400 relative z-10 drop-shadow-[0_0_15px_rgba(139,92,246,0.8)]" />
                    </div>
                ) : player.isAlcalde ? (
                    <div className="relative flex items-center justify-center mb-1">
                        <div className={`absolute ${compact ? 'w-20 h-20' : 'w-28 h-28'} bg-yellow-600/30 rounded-full blur-xl`} />
                        <div className={`absolute ${compact ? 'w-16 h-16' : 'w-24 h-24'} rounded-full border border-yellow-500/30 border-dashed opacity-60 animate-[spin_12s_linear_infinite]`} />
                        <Gavel size={compact ? 36 : 48} className="relative z-10 drop-shadow-[0_0_15px_rgba(255,215,0,0.8)]" style={{ color: '#FFD700' }} />
                    </div>
                ) : (
                            <div className="relative flex items-center justify-center mb-1">
                                <div className={`absolute ${compact ? 'w-20 h-20' : 'w-28 h-28'} ${player.isGlitchy ? 'bg-red-600/30' : 'bg-green-600/30'} rounded-full blur-xl`} />
                                <div className={`absolute ${compact ? 'w-16 h-16' : 'w-24 h-24'} rounded-full border ${player.isGlitchy ? 'border-red-500/30' : 'border-green-500/30'} border-dashed opacity-60 ${player.isGlitchy ? '' : 'animate-[spin_12s_linear_infinite_reverse]'}`} />
                                <div className={`absolute w-16 h-16 ${player.isGlitchy ? 'bg-red-500/20' : 'bg-green-500/20'} rounded-full blur-md mix-blend-screen`} />
                                <Shield size={compact ? 36 : 48} className={`${player.isGlitchy ? 'text-red-500 animate-impostor-shake' : 'text-green-500'} relative z-10 drop-shadow-[0_0_10px_rgba(34,197,94,0.8)]`} />
                            </div>
                        )}

                {player.isArchitect && (
                    <div className="flex flex-col items-center gap-1 mb-2 mt-1 animate-in fade-in zoom-in duration-300">
                        <span className="text-xs font-black uppercase tracking-widest" style={{ color: discreetMode ? theme.text : alertTextColor(theme.text, 'success') }}>
                            Eres un civil
                        </span>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-center max-w-[200px] leading-snug" style={{ color: theme.sub }}>
                            Te ha tocado elegir la palabra de la ronda
                        </span>
                    </div>
                )}

                <h3 
                    className="text-xl font-black uppercase tracking-widest"
                    style={{ color: discreetMode ? theme.text
                        : player.isImp ? alertTextColor(theme.text, 'error')
                        : player.isOracle ? alertTextColor(theme.text, 'party')
                        : player.isAlcalde ? alertTextColor(theme.text, 'warning')
                        : player.isArchitect ? readableAccent(theme)
                        : alertTextColor(theme.text, 'success') }}
                >
                    {player.isOracle ? 'ORÁCULO' : (player.isArchitect ? 'ARQUITECTO' : player.role)}
                </h3>

                {player.isVanguardia && (
                    <div className="mt-2 flex flex-col items-center animate-in fade-in zoom-in duration-300">
                        <p className="text-xs font-black uppercase tracking-wide text-center max-w-[240px] leading-tight p-2 rounded border"
                            style={{ color: theme.text, backgroundColor: theme.cardBg, borderColor: discreetMode ? theme.border : 'rgba(239,68,68,0.5)' }}>
                            {player.word.includes('Sin pista')
                                ? 'Te toca comenzar a hablar. Esta categoría no tiene pistas'
                                : player.oracleChosen
                                    ? 'Te toca comenzar a hablar. Tu pista la eligió el Oráculo'
                                    : 'Te toca comenzar a hablar: tienes una pista adicional.'}
                        </p>
                    </div>
                )}

                {/* Mensaje especial para el Alcalde */}
                {player.isAlcalde && (
                    <p className="text-xs font-semibold text-center leading-snug max-w-[260px]" style={{ color: discreetMode ? theme.sub : alertTextColor(theme.text, 'warning') }}>
                        Si la mesa empata al votar en persona, tu voto desempata: cuenta doble solo en ese empate. La app no vota ni adjudica.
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
                                color: theme.text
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

                <div className={`w-2/3 h-px my-2 ${discreetMode ? '' : (player.isImp ? 'bg-red-500/50' : (player.isOracle ? 'bg-violet-500/50' : ''))}`}
                    style={discreetMode || (!player.isImp && !player.isOracle) ? { backgroundColor: theme.border } : undefined} />
            </div>

            {/* MIDDLE SECTION: Word. Con texto grande el bloque
                Oráculo (palabra civil + 3 pistas) desborda la carta
                de alto fijo y la última opción quedaba recortada
                por overflow-hidden (23 px en el mejor caso a
                412×915). La sección se encoge (min-h-0) y desplaza
                por dentro sin tocar el tamaño de la carta ni crear
                scroll de página; touch-pan-y deja pasar el gesto
                pese al touch-none de la carta hold, y el centrado
                va con my-auto en el hijo (justify-center recortaría
                la parte superior al desbordar). Clases siempre, no
                solo en Oráculo: la silueta discreta no cambia. */}
            <div className={`flex-1 min-h-0 flex flex-col w-full px-4 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain no-scrollbar ${compact ? 'mb-6' : 'mb-8'} relative`}>
              <div className="my-auto w-full flex flex-col items-center">
                {player.isOracle && !isOracleSelectionMade && !isTransmitting ? (
                    <div className="w-full flex flex-col gap-2 animate-in fade-in zoom-in duration-300">
                        <p className="text-[11px] font-black uppercase tracking-widest text-center mb-1" style={{ color: theme.text }}>
                            Elige la pista de los impostores
                        </p>
                        {/* Colores de tema como los botones vecinos: el
                            blanco fijo sobre black/20 era ilegible en
                            temas claros (1,7:1 en Luminous). */}
                        <div className="p-2 rounded mb-2 border" style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}>
                            <p className="text-[10px] text-center mb-1" style={{ color: theme.sub }}>PALABRA CIVIL</p>
                            <p className="text-xl font-black text-center break-words" style={{ color: theme.text }}>{player.realWord}</p>
                        </div>
                        {(!oracleOptions || oracleOptions.length === 0) && (
                            <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); onOracleOptionSelect?.('Sin pista en esta categoría'); }}
                                className="border py-3 rounded active:scale-95 transition-all text-sm font-bold cursor-pointer"
                                style={{ backgroundColor: theme.cardBg, borderColor: theme.border, color: theme.text }}
                            >
                                Continuar sin pista
                            </button>
                        )}
                        <div className="grid gap-2 relative z-50">
                            {oracleOptions?.map((opt, i) => (
                                <button
                                    key={i}
                                    type="button"
                                    aria-label={`Elegir pista: ${opt}`}
                                    onClick={(e) => { e.stopPropagation(); onOracleOptionSelect?.(opt); }}
                                    className="border py-3 rounded active:scale-95 transition-all text-sm font-bold uppercase tracking-wide cursor-pointer"
                                    style={{ backgroundColor: theme.cardBg, borderColor: discreetMode ? theme.border : 'rgba(139,92,246,0.5)', color: theme.text }}
                                >
                                    {opt}
                                </button>
                            ))}
                        </div>
                    </div>
                ) : isTransmitting ? (
                    <div className="flex flex-col items-center gap-2">
                        <div className="w-12 h-12 border-4 border-t-transparent rounded-full animate-spin" style={{ borderColor: discreetMode ? theme.border : '#8b5cf6', borderTopColor: 'transparent' }} />
                        <p className="text-xs font-bold" style={{ color: theme.text }}>Un momento…</p>
                    </div>
                ) : (
                    <>
                        <p 
                            style={{ 
                                fontSize: getFontSize(player.word),
                                lineHeight: '1.15',
                                // En discreto la palabra va sólida en color de
                                // texto: el degradado a color de jugador caía
                                // bajo AA en temas claros.
                                background: discreetMode
                                    ? theme.text
                                    : (player.isImp
                                        // Rojo de alerta del tema, sin degradar
                                        // a casi negro: el extremo oscuro daba
                                        // ~1,3:1 sobre carta oscura (Jose,
                                        // 2026-12-19). En claro, rojo oscuro
                                        // AA; en oscuro, rojo claro AA.
                                        ? `linear-gradient(180deg, ${alertTextColor(theme.text, 'error')} 0%, ${alertTextColor(theme.text, 'error')} 100%)`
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
                            className={`font-black leading-tight text-center uppercase ${!discreetMode && player.isAlcalde ? 'gold-glow' : ''}`}
                        >
                            {player.word}
                        </p>

                        {player.isImp && player.oracleChosen && (
                             <p className="mt-2 text-[11px] font-bold uppercase tracking-widest text-center" style={{ color: theme.sub }}>
                                 Pista elegida por el Oráculo
                             </p>
                        )}

                        {/* Filtración Sifón/Prisma dentro de la carta: solo
                            existe montada mientras la carta está visible y
                            no cambia la silueta externa al soltar. */}
                        {!player.isImp && ((player.leakedSifonHints?.length ?? 0) > 0 || (player.leakedPrismaHints?.length ?? 0) > 0) && (
                            <div
                                className="mt-3 w-full border rounded-xl p-3 text-center"
                                style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
                            >
                                <p className="text-xs leading-relaxed" style={{ color: theme.text }}>
                                    {(player.leakedSifonHints?.length ?? 0) > 0
                                        ? <>Filtración: uno de los impostores tiene estas pistas: <strong>{player.leakedSifonHints!.join(' • ')}</strong></>
                                        : <>Filtración: el impostor tiene estas pistas: <strong>{player.leakedPrismaHints!.join(' • ')}</strong></>}
                                </p>
                            </div>
                        )}

                        {player.isImp && player.nexusPartners && player.nexusPartners.length > 0 && (
                            <div className={`mt-3 w-full border ${discreetMode ? '' : `bg-black/60 ${player.isImp ? 'border-red-500/60' : 'border-green-500/60'} shadow-[0_0_20px_${player.isImp ? 'rgba(239,68,68,0.35)' : 'rgba(34,197,94,0.35)'}]`} rounded-xl p-2.5 animate-in fade-in slide-in-from-bottom duration-500`} style={discreetMode ? { backgroundColor: theme.cardBg, borderColor: theme.border } : undefined}>
                                <div className={`flex items-center gap-2 mb-1.5 border-b ${discreetMode ? '' : (player.isImp ? 'border-red-500/30' : 'border-green-500/30')} pb-1.5`} style={discreetMode ? { borderColor: theme.border } : undefined}>
                                    <Network size={14} className={`${discreetMode ? '' : (player.isImp ? 'text-red-300' : 'text-green-300')}`} style={discreetMode ? { color: theme.text } : undefined} />
                                    <span className={`text-xs font-black ${discreetMode ? '' : (player.isImp ? 'text-red-300' : 'text-green-300')} uppercase tracking-widest ${discreetMode ? '' : `drop-shadow-[0_0_6px_${player.isImp ? 'rgba(239,68,68,0.4)' : 'rgba(34,197,94,0.4)'}]`}`} style={discreetMode ? { color: theme.text } : undefined}>
                                        {player.nexusPartners.length === 1 ? (player.isImp ? 'El otro impostor es' : 'El otro infiltrado civil es') : (player.isImp ? 'Los otros impostores son' : 'Los otros infiltrados son')}
                                    </span>
                                </div>
                                <div className="flex flex-wrap justify-center gap-2">
                                    {player.nexusPartners.map((partnerName, idx) => (
                                        <span key={idx} className={`text-sm font-black ${discreetMode ? 'border' : `text-white ${player.isImp ? 'bg-red-600/90' : 'bg-green-600/90'}`} px-3 py-1 rounded shadow-md uppercase tracking-wider`} style={discreetMode ? { color: theme.text, borderColor: theme.border, backgroundColor: theme.cardBg } : undefined}>
                                            {partnerName}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                        {player.isImp && player.oracleTriggered && (
                            <div className={`mt-4 flex items-center gap-2 border px-3 py-2 rounded ${discreetMode ? '' : 'bg-amber-500/10 border-amber-500/30'}`}
                                style={discreetMode ? { backgroundColor: theme.cardBg, borderColor: theme.border } : undefined}>
                                <AlertCircle size={14} className="shrink-0" style={{ color: discreetMode ? theme.text : '#f59e0b' }} />
                                <p className="text-[11px] font-bold leading-tight uppercase" style={{ color: discreetMode ? theme.text : '#f59e0b' }}>PISTA FILTRADA POR EL ORÁCULO</p>
                            </div>
                        )}

                        {player.isOracle && isOracleSelectionMade && (
                            <div className={`mt-2 flex items-center gap-2 border px-3 py-1 rounded ${discreetMode ? '' : 'bg-violet-500/10 border-violet-500/30'}`}
                                style={discreetMode ? { backgroundColor: theme.cardBg, borderColor: theme.border } : undefined}>
                                <Check size={12} style={{ color: readableAccent(theme) }} />
                                <p className="text-[11px] font-bold uppercase" style={{ color: theme.text }}>Destino manipulado</p>
                            </div>
                        )}

                        {player.isWitness && (
                          <div className={`mt-6 w-full border rounded-xl p-4 animate-in fade-in slide-in-from-bottom duration-500 ${discreetMode ? '' : 'bg-purple-900/20 border-purple-500/30'}`}
                            style={discreetMode ? { backgroundColor: theme.cardBg, borderColor: theme.border } : undefined}>
                            <div className={`flex items-center gap-2 mb-2 border-b pb-2 ${discreetMode ? '' : 'border-purple-500/20'}`} style={discreetMode ? { borderColor: theme.border } : undefined}>
                              <Eye size={14} className={discreetMode ? '' : 'text-purple-400'} style={{ color: theme.text }} />
                              <span className="text-[10px] font-black uppercase tracking-widest" style={{ color: theme.text }}>
                                INFORMACIÓN PRIVILEGIADA
                              </span>
                            </div>
                            
                            <div className="text-center">
                              <p className="text-[11px] uppercase tracking-wide mb-2" style={{ color: theme.sub }}>
                                Has transferido tu rol.
                              </p>
                              <span className={`text-base font-black px-4 py-2 rounded-lg shadow-md inline-block uppercase tracking-wider ${discreetMode ? '' : 'text-white bg-purple-600/80'}`}
                                style={discreetMode ? { color: theme.text, backgroundColor: theme.cardBg, border: `1px solid ${theme.border}` } : undefined}>
                                AHORA ERES CIVIL
                              </span>
                            </div>
                            
                            <p className="text-[11px] text-center mt-3 leading-relaxed" style={{ color: theme.sub }}>
                              Alguien más ha asumido la carga. No sabes quién es.
                            </p>
                          </div>
                        )}
                    </>
                )}
              </div>
            </div>
        </div>
    );
};