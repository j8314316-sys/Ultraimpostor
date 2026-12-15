import React, { useState } from 'react';
import { Eye } from 'lucide-react';
import { GamePlayer, ThemeConfig } from '../types';
import { DecisionShell, DecisionOption } from './DecisionShell';

interface Props {
    player: GamePlayer;
    /** Pistas reales candidatas (0 si la categoría no tiene). */
    availableHints: string[];
    theme: ThemeConfig;
    discreetMode?: boolean;
    /** Dentro de la carcasa Memoria (silueta igualada). */
    compact?: boolean;
    onHide?: () => void;
    /** Selección conservada al ocultar a la puerta neutra. */
    initialSelected?: number | null;
    onSelectionChange?: (selected: number | null) => void;
    onConfirm: (hint: string) => void;
}

/**
 * Decisión del Oráculo dentro de la carcasa Memoria: en hold/swipe
 * la elección vive en la propia carta (RoleContent); en Memoria la
 * carta son palabras fugaces, así que la decisión va antes de
 * memorizar, en el mismo marco y sin cuenta atrás, como el resto
 * de decisiones especiales. Al confirmar empieza la memorización.
 */
export const OracleDecisionView: React.FC<Props> = ({
    player,
    availableHints,
    theme,
    discreetMode = true,
    compact = false,
    onHide,
    initialSelected = null,
    onSelectionChange,
    onConfirm,
}) => {
    const [selectedIndex, setSelectedIndexState] = useState<number | null>(initialSelected);
    const setSelectedIndex = (idx: number | null) => {
        setSelectedIndexState(idx);
        onSelectionChange?.(idx);
    };
    const selectedHint = selectedIndex === null ? null : availableHints[selectedIndex];

    return (
        <DecisionShell
            theme={theme}
            discreetMode={discreetMode}
            compact={compact}
            onHide={onHide}
            playerName={player.name}
            heading="eres el Oráculo y eliges la pista del impostor"
            confirmLabel={availableHints.length === 0
                ? 'Continuar sin pista'
                : selectedHint ? 'Confirmar pista' : 'Elige una pista'}
            confirmDisabled={availableHints.length > 0 && !selectedHint}
            onConfirm={() => onConfirm(selectedHint ?? 'Sin pista en esta categoría')}
            note={availableHints.length > 0
                ? 'Los impostores sabrán que su pista fue elegida manualmente. Qué pista elegiste no se anuncia.'
                : 'Esta categoría no tiene pistas: los impostores jugarán sin pista.'}
        >
            <div
                className="ev-inner w-full p-3 border text-center"
                style={{ backgroundColor: theme.cardBg, borderColor: theme.border }}
            >
                <p className="ev-eyebrow mb-1" style={{ color: theme.sub }}>La palabra civil es</p>
                <p className="text-xl font-extrabold break-words" style={{ color: theme.text }}>
                    {player.realWord}
                </p>
            </div>
            {availableHints.map((hint, idx) => (
                <DecisionOption
                    key={`${hint}-${idx}`}
                    theme={theme}
                    discreetMode={discreetMode}
                    selected={selectedIndex === idx}
                    onSelect={() => setSelectedIndex(idx)}
                    protocolColor="#8b5cf6"
                    icon={<Eye size={18} aria-hidden="true" />}
                    eyebrow="Pista candidata"
                    title={hint}
                    description="Esta será la pista que reciban los impostores."
                />
            ))}
        </DecisionShell>
    );
};
