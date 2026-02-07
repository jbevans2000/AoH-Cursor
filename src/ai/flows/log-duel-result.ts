
'use server';

import { logAvatarEvent } from "@/lib/avatar-log";
import { logGameEvent } from "@/lib/gamelog";

interface DuelParticipant {
    uid: string;
    name: string;
    xpGained: number;
    goldGained: number;
}

interface LogDuelResultInput {
    teacherUid: string;
    winner: DuelParticipant;
    loser: DuelParticipant;
    isDraw: boolean;
}

export async function logDuelResult(input: LogDuelResultInput) {
    const { teacherUid, winner, loser, isDraw } = input;
    
    if (!teacherUid || !winner || !loser) {
        console.error("Missing required data for duel logging");
        return { success: false, error: "Missing required data."};
    }
    
    try {
        // Log winner's rewards
        await logAvatarEvent(teacherUid, winner.uid, {
            source: isDraw ? 'Duel Draw' : 'Duel Victory',
            xp: winner.xpGained,
            gold: winner.goldGained,
            reason: isDraw ? `Fought to a draw against ${loser.name}.` : `Emerged victorious against ${loser.name}.`,
        });

        // Log loser's rewards
        await logAvatarEvent(teacherUid, loser.uid, {
            source: isDraw ? 'Duel Draw' : 'Duel Defeat',
            xp: loser.xpGained,
            gold: loser.goldGained,
            reason: isDraw ? `Fought to a draw against ${winner.name}.` : `Was defeated by ${winner.name} in a duel.`,
        });

        // Log a single, clear summary event to the main teacher game log
        const description = isDraw
            ? `${winner.name} and ${loser.name} fought to a draw in the Training Grounds.`
            : `${winner.name} was victorious against ${loser.name} in a duel.`;
            
        await logGameEvent(teacherUid, 'DUEL', description);

        return { success: true };

    } catch (error: any) {
        console.error("Error logging duel result:", error);
        return { success: false, error: error.message };
    }
}
