
import { Player } from '../../types';
import { calculateParanoiaScoreFromIndices } from './balance';

export const detectLinearPattern = (pastImpostorIds: string[], currentPlayers: Player[]): boolean => {
    if (pastImpostorIds.length < 4) return false;
    
    const idToIndex = new Map(currentPlayers.map((p, i) => [p.id, i]));
    const indices: number[] = [];
    
    for (let i = 0; i < 4; i++) {
        const idx = idToIndex.get(pastImpostorIds[i]);
        if (idx === undefined) return false; 
        indices.push(idx);
    }
    
    const N = currentPlayers.length;
    const jumps: number[] = [];
    
    for (let i = 0; i < 3; i++) {
        let jump = (indices[i] - indices[i+1]) % N;
        if (jump < 0) jump += N;
        jumps.push(jump);
    }
    
    return jumps[0] === jumps[1] && jumps[1] === jumps[2];
};

export const calculateParanoiaScore = (
    pastImpostorIds: string[],
    currentPlayers: Player[],
    currentRound: number
): number => {
    const idToIndex = new Map(currentPlayers.map((p, i) => [p.id, i]));
    const indices = pastImpostorIds
        .slice(0, 5)
        .map(id => idToIndex.get(id))
        .filter((i): i is number => i !== undefined);
    return calculateParanoiaScoreFromIndices(
        indices,
        currentPlayers.length,
        currentRound,
        pastImpostorIds.length
    );
};
