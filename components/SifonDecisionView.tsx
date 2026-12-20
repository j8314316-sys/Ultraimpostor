import React, { useState } from 'react';
import { GamePlayer, ThemeConfig, SifonDecision } from '../types';
import { Network, Ghost, ShieldCheck } from 'lucide-react';
import { vibrate } from '../utils/haptics';
import { DecisionShell, DecisionOption } from './DecisionShell';

interface Props {
    player: GamePlayer;
    theme: ThemeConfig;
    impostorCount: number;
    hintCount?: number;
    /** ¿Queda otro impostor elegible tras este para la cascada? */
    hasNextCandidate?: boolean;
    discreetMode?: boolean;
    /** Selección conservada al ocultar a la puerta neutra. */
    initialSelected?: SifonDecision | null;
    onSelectionChange?: (selected: SifonDecision | null) => void;
    onDecision: (decision: SifonDecision) => void;
    /** Dentro de la carcasa de la carta (silueta igualada). */
    compact?: boolean;
    onHide?: () => void;
}

export const SifonDecisionView: React.FC<Props> = ({ player, theme, impostorCount, hintCount = 2, hasNextCandidate = false, discreetMode = true, initialSelected = null, onSelectionChange, onDecision, compact = false, onHide }) => {
    const [selected, setSelectedState] = useState<SifonDecision | null>(initialSelected);
    const setSelected = (decision: SifonDecision) => {
        setSelectedState(decision);
        onSelectionChange?.(decision);
    };

    const handleConfirm = () => {
        if (!selected) return;
        // En discreto, silencio: es un toque extra que solo tienen
        // los protocolos y la vibración delataría la decisión.
        if (!discreetMode) vibrate([30, 50]);
        onDecision(selected);
    };

    const isOnlyOneOtherImpostor = impostorCount <= 2;
    const noHints = hintCount <= 0;
    const sifonTitle = noHints
        ? 'Sin pistas que robar'
        : isOnlyOneOtherImpostor ? 'Robar pista al otro impostor' : 'Robar pista a los otros impostores';
    const hintPhrase = hintCount >= 2
        ? '2 pistas'
        : 'la única pista de esta categoría';
    const sifonDesc = noHints
        ? 'Esta categoría no tiene pistas, así que no hay nada que robar.'
        : isOnlyOneOtherImpostor
            ? `Recibes ${hintPhrase}, pero tu compañero impostor se quedará sin ninguna si aún no ha revelado, y lo recibido se filtrará a los civiles que revelen después de ti, salvo al primero de ellos; si solo queda ese, no habrá filtración.`
            : `Recibes ${hintPhrase}, pero tus compañeros impostores que aún no hayan revelado se quedarán sin ninguna, y lo recibido se filtrará a los civiles que revelen después de ti, salvo al primero de ellos; si solo queda ese, no habrá filtración.`;

    // Tras confirmar siempre vuelves a tu carta (también con
    // integridad, que pasa el dilema al siguiente impostor elegible).
    const confirmText = selected === 'sifon' ? 'Confirmar y ver pistas' :
                        'Confirmar y ver tu carta';

    return (
        <DecisionShell
            theme={theme}
            discreetMode={discreetMode}
            compact={compact}
            onHide={onHide}
            playerName={player.name}
            heading="eres impostor y decides qué hacer con las pistas"
            confirmLabel={selected ? confirmText : 'Elige una opción'}
            confirmDisabled={!selected}
            onConfirm={handleConfirm}
            note="Solo tú puedes ver esta pantalla."
        >
            <DecisionOption
                theme={theme}
                discreetMode={discreetMode}
                selected={selected === 'sifon'}
                disabled={noHints}
                onSelect={() => setSelected('sifon')}
                protocolColor="#06b6d4"
                icon={<Network size={18} />}
                title={sifonTitle}
                description={sifonDesc}
            />
            {noHints && (
                <p className="text-xs font-semibold text-center" style={{ color: theme.text }}>
                    Robar no está disponible sin pistas: elige silencio o integridad.
                </p>
            )}
            <DecisionOption
                theme={theme}
                discreetMode={discreetMode}
                selected={selected === 'silence'}
                onSelect={() => setSelected('silence')}
                protocolColor="#9ca3af"
                icon={<Ghost size={18} />}
                title="Silencio"
                description="Juegas sin ninguna pista (modo fantasma). Tus aliados impostores conservan sus pistas y no se ven afectados."
            />
            <DecisionOption
                theme={theme}
                discreetMode={discreetMode}
                selected={selected === 'integrity'}
                onSelect={() => setSelected('integrity')}
                protocolColor={theme.accent}
                icon={<ShieldCheck size={18} />}
                title="Integridad"
                description={hasNextCandidate ? 'Conservas tu pista normal y el dilema se pasa al siguiente impostor elegible.' : 'Conservas tu pista normal, tus compañeros la suya y el dilema se cierra cooperando.'}
            />
        </DecisionShell>
    );
};
