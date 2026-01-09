
'use server';

import { logAvatarEvent } from "@/lib/avatar-log";

interface LogDuelInput {
    teacherUid: string;
    studentUid: string;
    xpGained: number;
    goldGained: number;
    isWinner: boolean;
}

export async function logDuelResult(input: LogDuelInput) {
    const { teacherUid, studentUid, xpGained, goldGained, isWinner } = input;
    
    if (!teacherUid || !studentUid) {
        console.error("Missing UID for duel logging");
        return;
    }
    
    await logAvatarEvent(teacherUid, studentUid, {
        source: isWinner ? 'Duel Victory' : 'Duel Defeat',
        xp: xpGained,
        gold: goldGained,
        reason: isWinner ? 'Emerged victorious from the Training Grounds.' : 'Defeated in a training duel.',
    });
}
