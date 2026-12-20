import React, { useState } from 'react';
import { GamePlayer, ThemeConfig, RenunciaDecision } from '../types';
import { Shield, X, Users, AlertTriangle } from 'lucide-react';
import { vibrate } from '../utils/haptics';
import { alertTextColor } from '../utils/color';
import { DecisionShell, DecisionOption } from './DecisionShell';

interface Props {
  candidatePlayer: GamePlayer;
  otherPlayers: GamePlayer[];
  theme: ThemeConfig;
  canTransfer: boolean;
  discreetMode?: boolean;
  /** Selección conservada al ocultar a la puerta neutra. */
  initialSelected?: RenunciaDecision | null;
  onSelectionChange?: (selected: RenunciaDecision | null) => void;
  onDecision: (decision: RenunciaDecision) => void;
  /** Dentro de la carcasa de la carta (silueta igualada). */
  compact?: boolean;
  onHide?: () => void;
}

export const RenunciaDecisionView: React.FC<Props> = ({
  candidatePlayer,
  theme,
  canTransfer,
  discreetMode = true,
  initialSelected = null,
  onSelectionChange,
  onDecision,
  compact = false,
  onHide
}) => {
  const [selected, setSelectedState] = useState<RenunciaDecision | null>(initialSelected);
  const setSelected = (decision: RenunciaDecision) => {
    setSelectedState(decision);
    onSelectionChange?.(decision);
  };

  const handleConfirm = () => {
    if (!selected) return;
    if (!discreetMode) vibrate([30, 50]);
    onDecision(selected);
  };

  return (
    <DecisionShell
      theme={theme}
      discreetMode={discreetMode}
      compact={compact}
      onHide={onHide}
      playerName={candidatePlayer.name}
      heading="eres impostor y decides qué hacer con tu plaza"
      confirmLabel={selected ? 'Confirmar y ver tu carta' : 'Elige una opción'}
      confirmDisabled={!selected}
      onConfirm={handleConfirm}
      note={(
        <span className="flex items-center justify-center gap-1.5 font-semibold" style={{ color: alertTextColor(theme.text, 'warning') }}>
          <AlertTriangle size={14} aria-hidden="true" /> Decisión irreversible. Solo tú puedes ver esto.
        </span>
      )}
    >
      <DecisionOption
        theme={theme}
        discreetMode={discreetMode}
        selected={selected === 'accept'}
        onSelect={() => setSelected('accept')}
        protocolColor="#10b981"
        icon={<Shield size={18} />}
        title="Quedarme de impostor"
        description="Sigues siendo impostor y la ronda continúa como estaba."
      />
      <DecisionOption
        theme={theme}
        discreetMode={discreetMode}
        selected={selected === 'reject'}
        onSelect={() => setSelected('reject')}
        protocolColor="#ef4444"
        icon={<X size={18} />}
        title="Ser civil y que otro ocupe mi plaza sin elegirlo yo"
        description="Pasas a civil y un sustituto forzado, entre quienes aún no han revelado su carta, ocupa tu plaza. No sabrás quién es."
      />
      <DecisionOption
        theme={theme}
        discreetMode={discreetMode}
        selected={selected === 'transfer'}
        disabled={!canTransfer}
        onSelect={() => setSelected('transfer')}
        protocolColor="#8b5cf6"
        icon={<Users size={18} />}
        title="Ser civil y sortear mi plaza entre elegibles"
        description="Pasas a civil y testigo: sabes que hubo cambio, pero no a quién fue tu plaza, que se sortea entre civiles elegibles que aún no han revelado."
      />
      {!canTransfer && (
        <p className="text-xs font-semibold text-center" style={{ color: theme.text }}>
          El sorteo no está disponible: no quedan civiles elegibles sin revelar.
        </p>
      )}
    </DecisionShell>
  );
};
