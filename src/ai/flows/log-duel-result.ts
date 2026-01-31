
'use server';

import { logAvatarEvent } from "@/lib/avatar-log";
import { logGameEvent } from "@/lib/gamelog";

interface LogDuelInput {
    teacherUid: string;
    studentUid: string;
    characterName: string;
    xpGained: number;
    goldGained: number;
    isWinner: boolean;
}

export async function logDuelResult(input: LogDuelInput) {
    const { teacherUid, studentUid, characterName, xpGained, goldGained, isWinner } = input;
    
    if (!teacherUid || !studentUid) {
        console.error("Missing UID for duel logging");
        return;
    }
    
    // Log the detailed result to the student's personal avatar log
    await logAvatarEvent(teacherUid, studentUid, {
        source: isWinner ? 'Duel Victory' : 'Duel Defeat',
        xp: xpGained,
        gold: goldGained,
        reason: isWinner ? 'Emerged victorious from the Training Grounds.' : 'Defeated in a training duel.',
    });

    // Also log a summary event to the main teacher game log
    const description = isWinner 
        ? `${characterName} was victorious in a duel.`
        : `${characterName} was defeated in a duel.`;
    await logGameEvent(teacherUid, 'DUEL', description);
}
