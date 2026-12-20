import React, { useState } from 'react';
import { Player, ThemeConfig, PrismaDecision } from '../types';
import { Moon, Zap } from 'lucide-react';
import { vibrate } from '../utils/haptics';
import { DecisionShell, DecisionOption } from './DecisionShell';

interface Props {
    player: Player;
    theme: ThemeConfig;
    isLite?: boolean;
    /** Pistas reales del par (categorías propias pueden tener 1). */
    hintCount?: number;
    discreetMode?: boolean;
    /** Selección conservada al ocultar a la puerta neutra. */
    initialSelected?: PrismaDecision | null;
    onSelectionChange?: (selected: PrismaDecision | null) => void;
    onDecision: (decision: PrismaDecision) => void;
    /** Dentro de la carcasa de la carta (silueta igualada). */
    compact?: boolean;
    onHide?: () => void;
}

export const PrismaDecisionView: React.FC<Props> = ({ player, theme, isLite, hintCount = 2, discreetMode = true, initialSelected = null, onSelectionChange, onDecision, compact = false, onHide }) => {
    const [selected, setSelectedState] = useState<PrismaDecision | null>(initialSelected);
    const setSelected = (decision: PrismaDecision) => {
        setSelectedState(decision);
        onSelectionChange?.(decision);
    };

    const handleConfirm = () => {
        if (!selected) return;
        // Vibración neutra idéntica sea cual sea la elección: un
        // patrón distinto delataría la decisión a quien note el móvil.
        // En discreto, silencio: es un toque extra que solo tienen
        // los protocolos y la vibración delataría la decisión.
        if (!discreetMode) vibrate([30, 50]);
        onDecision(selected);
    };

    // «Testigo» en Prisma: el civil (Lite) o los civiles que reciben
    // la filtración de tus pistas al revelar después de ti; saben que
    // el impostor tiene esas pistas, pero no quién es.
    const pistaSingular = hintCount === 1;
    const witnessText = isLite
        ? `si queda algún civil posterior no inmediato, uno quedará como testigo: verá ${pistaSingular ? 'esa pista' : 'esas pistas'} y sabrá que ${pistaSingular ? 'la tienes' : 'las tienes'}, sin saber quién eres; si solo queda el inmediato, no habrá filtración`
        : `si queda algún civil posterior no inmediato, los que revelen después de ti —salvo el inmediato— quedarán como testigos: verán ${pistaSingular ? 'esa pista' : 'esas pistas'} y sabrán que ${pistaSingular ? 'la tienes' : 'las tienes'}, sin saber quién eres; si solo queda el inmediato, no habrá filtración`;

    return (
        <DecisionShell
            theme={theme}
            discreetMode={discreetMode}
            compact={compact}
            onHide={onHide}
            playerName={player.name}
            heading="eres impostor y decides qué hacer con las pistas"
            confirmLabel={!selected ? 'Elige una opción' : selected === 'overload' ? 'Confirmar y ver pistas' : 'Confirmar y ver tu carta'}
            confirmDisabled={!selected}
            onConfirm={handleConfirm}
            note="Solo tú puedes ver esta pantalla."
        >
            <DecisionOption
                theme={theme}
                discreetMode={discreetMode}
                selected={selected === 'overload'}
                onSelect={() => setSelected('overload')}
                protocolColor="#06b6d4"
                icon={<Zap size={18} />}
                title={hintCount >= 2 ? 'Doble pista' : hintCount === 1 ? 'Pista única' : 'Sin pista que ganar'}
                description={hintCount >= 2
                    ? `Obtienes dos pistas, pero ${witnessText}.`
                    : hintCount === 1
                        ? `Esta categoría solo tiene una pista: la obtienes, pero ${witnessText}.`
                        : 'Esta categoría no tiene pistas: no ganas ninguna y no se filtra nada a nadie.'}
            />
            <DecisionOption
                theme={theme}
                discreetMode={discreetMode}
                selected={selected === 'eclipse'}
                onSelect={() => setSelected('eclipse')}
                protocolColor="#a855f7"
                icon={<Moon size={18} />}
                title="Sin pistas"
                description="Juegas sin pistas, sin filtración y sin testigo."
            />
        </DecisionShell>
    );
};
