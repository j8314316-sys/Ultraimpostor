import React from 'react';
import { Eye, Shield } from 'lucide-react';
import { ThemeConfig } from '../types';
import { alertTextColor } from '../utils/color';

interface Props {
  isWitness: boolean;
  hasRejectedRole: boolean;
  wasTransferred: boolean;
  theme: ThemeConfig;
  discreetMode?: boolean;
}

export const RenunciaResultBadge: React.FC<Props> = ({
  isWitness,
  hasRejectedRole,
  wasTransferred,
  theme,
  discreetMode = true
}) => {
  
  // TESTIGO (Transfirió el rol)
  if (isWitness) {
    return (
      <div className="absolute top-4 right-4 z-30 animate-in slide-in-from-right fade-in duration-500">
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full backdrop-blur-xl border-2 shadow-lg"
          style={{
            backgroundColor: discreetMode ? theme.cardBg : 'rgba(139, 92, 246, 0.15)',
            borderColor: discreetMode ? theme.border : 'rgba(139, 92, 246, 0.5)'
          }}>
          <Eye size={12} style={{ color: discreetMode ? theme.text : alertTextColor(theme.text, 'party') }} />
          <span className="text-[11px] font-black uppercase tracking-widest" style={{ color: discreetMode ? theme.text : alertTextColor(theme.text, 'party') }}>
            TESTIGO
          </span>
        </div>
        
        <p className="text-[11px] text-center mt-2 font-bold" style={{ color: discreetMode ? theme.sub : alertTextColor(theme.text, 'party') }}>
          Transferencia realizada
        </p>
      </div>
    );
  }
  
  // RECHAZADO (Solo para información interna, no mostrar visualmente)
  if (hasRejectedRole) {
    // No mostrar badge público, es información privada del jugador
    return null;
  }
  
  // TRANSFERIDO (Recibió el rol sin saberlo)
  if (wasTransferred) {
    return (
      <div className="absolute top-4 left-4 z-30 animate-in slide-in-from-left fade-in duration-500 delay-200">
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full backdrop-blur-xl border"
          style={{
            backgroundColor: discreetMode ? theme.cardBg : 'rgba(245, 158, 11, 0.15)',
            borderColor: discreetMode ? theme.border : 'rgba(245, 158, 11, 0.3)'
          }}>
          <Shield size={10} style={{ color: discreetMode ? theme.text : alertTextColor(theme.text, 'warning') }} />
          <span className="text-[11px] font-black uppercase tracking-widest" style={{ color: discreetMode ? theme.text : alertTextColor(theme.text, 'warning') }}>
            ROL TRANSFERIDO
          </span>
        </div>
      </div>
    );
  }
  
  return null;
};