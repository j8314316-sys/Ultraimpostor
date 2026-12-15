/**
 * Recomendación de preset según mesa e historial (2026-12-15).
 *
 * Pura y determinista: la misma mesa con el mismo historial da
 * siempre la misma recomendación, con su porqué en una línea.
 * Recomienda, nunca aplica: entrar en la pantalla de presets no
 * toca ningún ajuste; aplicar sigue siendo un toque explícito.
 *
 * Señales reales disponibles (nada inventado):
 * - jugadores actuales y cuántos aún no han jugado nunca
 *   (`playerStats[].metrics.totalSessions === 0`),
 * - rondas confirmadas en total (`history.roundCounter`),
 * - rondas de esta noche (`history.nightRoundsTotal`),
 * - modo Fiesta encendido y rondas Fiesta de la sesión.
 */
import {
    ExperiencePresetId,
    PresetContext,
    buildPresetSnapshot,
} from './experiencePresets';

export interface PresetTableContext {
    playerCount: number;
    /** Rondas confirmadas en total en este dispositivo. */
    roundsPlayed: number;
    /** Rondas confirmadas esta noche. */
    nightRounds: number;
    /** Jugadores de la mesa actual que nunca han jugado. */
    newPlayerCount: number;
    /** Menor nº de rondas jugadas entre los de la mesa (0 si hay nuevos). */
    minSessions: number;
    /** Modo Fiesta (bebida/castigos) encendido ahora mismo. */
    partyModeOn: boolean;
    /** Rondas Fiesta confirmadas en esta sesión. */
    partySessionRounds: number;
}

export interface PresetRecommendation {
    presetId: ExperiencePresetId | null;
    /** Porqué, en una línea veraz con las cifras de la mesa. */
    reason: string;
}

const plural = (n: number, singular: string, pluralForm: string): string =>
    `${n} ${n === 1 ? singular : pluralForm}`;

/**
 * Reglas, en orden (la primera que encaja manda):
 * 1. Mesa incompleta (<3): no hay recomendación.
 * 2. Mesa nueva (sin rondas, o mayoría sin estrenar): Primera vez.
 * 3. Alguien nuevo en mesa rodada: Clásico (no castigar a los demás
 *    ni abrumar al que llega).
 * 4. Fiesta ya encendida o rondas Fiesta esta sesión: Fiesta.
 * 5. Mesa veterana (≥15 rondas y todos con ≥5, o todos con ≥10)
 *    y tamaño que aguanta protocolos (≥5): Paranoia.
 * 6. Noche ya larga (≥4 rondas esta noche): Fiesta, caos suave.
 * 7. Resto: Clásico.
 */
export const recommendPreset = (ctx: PresetTableContext): PresetRecommendation => {
    const { playerCount, roundsPlayed, nightRounds, newPlayerCount } = ctx;
    if (playerCount < 3) {
        return {
            presetId: null,
            reason: `Añade al menos 3 jugadores y te recomiendo un preset para vuestra mesa.`,
        };
    }
    if (roundsPlayed === 0 || newPlayerCount >= Math.ceil(playerCount / 2)) {
        return {
            presetId: 'primera-vez',
            reason: roundsPlayed === 0
                ? `Recomendado: sois ${playerCount} y aún no habéis jugado ninguna ronda.`
                : `Recomendado: ${plural(newPlayerCount, 'jugador', 'jugadores')} de ${playerCount} aún no ${newPlayerCount === 1 ? 'ha' : 'han'} jugado nunca.`,
        };
    }
    if (newPlayerCount > 0) {
        return {
            presetId: 'clasico',
            reason: `Recomendado: sois ${playerCount}, lleváis ${plural(roundsPlayed, 'ronda', 'rondas')} y hay ${plural(newPlayerCount, 'jugador nuevo', 'jugadores nuevos')} en la mesa.`,
        };
    }
    if (ctx.partyModeOn || ctx.partySessionRounds > 0) {
        return {
            presetId: 'fiesta',
            reason: ctx.partySessionRounds > 0
                ? `Recomendado: ya lleváis ${plural(ctx.partySessionRounds, 'ronda Fiesta', 'rondas Fiesta')} esta sesión.`
                : `Recomendado: tenéis el modo Fiesta encendido y sois ${playerCount}.`,
        };
    }
    const veteranTable =
        (roundsPlayed >= 15 && ctx.minSessions >= 5) || ctx.minSessions >= 10;
    if (veteranTable && playerCount >= 5) {
        return {
            presetId: 'paranoia',
            reason: `Recomendado: sois ${playerCount} y lleváis ${plural(roundsPlayed, 'ronda', 'rondas')}; la mesa ya aguanta protocolos a tope.`,
        };
    }
    if (nightRounds >= 4) {
        return {
            presetId: 'fiesta',
            reason: `Recomendado: lleváis ${plural(nightRounds, 'ronda', 'rondas')} esta noche; toca caos suave.`,
        };
    }
    if (veteranTable) {
        return {
            presetId: 'clasico',
            reason: `Recomendado: mesa veterana pero pequeña (${playerCount}); Paranoia a este tamaño se deduce por eliminación.`,
        };
    }
    return {
        presetId: 'clasico',
        reason: `Recomendado: sois ${playerCount} y lleváis ${plural(roundsPlayed, 'ronda', 'rondas')}; el impostor de siempre, sin florituras.`,
    };
};

export interface PresetAvailability {
    available: boolean;
    /** Por qué no está disponible, o cómo se adapta a esta mesa. */
    notes: string[];
}

/**
 * Disponibilidad y adaptación honesta: ningún preset se aplica
 * recortado en silencio. Si la mesa es pequeña para su forma
 * completa, se dice qué entra y qué no antes de aplicar.
 */
export const presetAvailability = (
    presetId: ExperiencePresetId,
    context: PresetContext
): PresetAvailability => {
    const players = context.playerCount;
    if (players < 3) {
        return {
            available: false,
            notes: [`Necesita al menos 3 jugadores; ahora sois ${players}.`],
        };
    }
    const snapshot = buildPresetSnapshot(presetId, context);
    const notes: string[] = [];
    if (presetId === 'clasico' && players < 8) {
        notes.push(`Con ${players} jugadores entra 1 impostor; el segundo con Nexus llega desde 8.`);
    }
    if (presetId === 'fiesta' && players < 7) {
        notes.push(`Con ${players} jugadores entra 1 impostor; el segundo con Nexus llega desde 7.`);
    }
    if ((presetId === 'fiesta' || presetId === 'paranoia') && !snapshot.protocolMagistrado) {
        notes.push(`Magistrado no entra: pide ${context.magistradoMinPlayers} jugadores y sois ${players}.`);
    }
    if (presetId === 'paranoia' && snapshot.impostorCount < 2) {
        notes.push(`Con ${players} jugadores el dilema es Prisma (1 impostor); Renuncia y Sifón llegan desde 6.`);
    }
    if ((presetId === 'fiesta' || presetId === 'paranoia') && players < 6) {
        notes.push('En mesa pequeña el Oráculo sale menos: necesita ir antes del impostor con margen, y el Arquitecto solo puede ser el primer jugador.');
    }
    if (presetId === 'paranoia' && players < 5) {
        notes.push('Mesa pequeña con varios papeles especiales: por eliminación puede deducirse quién es impostor.');
    }
    return { available: true, notes };
};
