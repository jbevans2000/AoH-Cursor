
'use server';

import { doc, runTransaction, increment } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import { logAvatarEvent } from '@/lib/avatar-log';
import { handleLevelChange } from '@/lib/game-mechanics';

interface SpinInput {
    teacherUid: string;
    studentUid: string;
    betAmount: number;
}

interface SpinResult {
    outcome: string;
    winnings: {
        gold: number;
        xp: number;
    };
    netGoldChange: number;
    image: string;
}

interface ActionResponse {
  success: boolean;
  data?: SpinResult;
  error?: string;
}

const rewardsTable = [
    { outcome: "Jackpot!", goldMultiplier: 5, xpMultiplier: 5, probability: 0.01, image: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Fortunes%20Wheel%2Fimage-gen%20(26).png?alt=media&token=f97e96f1-d718-4cc3-afcc-ef6c2723e9ed' },
    { outcome: "Major Win", goldMultiplier: 2.5, xpMultiplier: 1.5, probability: 0.04, image: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Fortunes%20Wheel%2Fimage-gen%20(22).png?alt=media&token=e2f5761f-11f4-48c5-9ae0-d424183172f3' },
    { outcome: "Standard Win", goldMultiplier: 1.5, xpMultiplier: 1, probability: 0.15, image: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Fortunes%20Wheel%2Fimage-gen%20(22).png?alt=media&token=e2f5761f-11f4-48c5-9ae0-d424183172f3' },
    { outcome: "Break Even", goldMultiplier: 1, xpMultiplier: 0, probability: 0.30, image: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Fortunes%20Wheel%2Fimage-gen%20(23).png?alt=media&token=22c7eb33-ac64-4a12-8f5c-2b079e1a3bbd' },
    { outcome: "Minor Loss", goldMultiplier: 0.5, xpMultiplier: 0, probability: 0.40, image: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Fortunes%20Wheel%2Fimage-gen%20(25).png?alt=media&token=8207aa22-3e49-42ad-996f-b75394620322' },
    { outcome: "Total Loss", goldMultiplier: 0, xpMultiplier: 0, probability: 0.10, image: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Fortunes%20Wheel%2Fimage-gen%20(24).png?alt=media&token=539e5a19-4dc6-4a30-a853-3cdea7e84c41' },
];

function selectOutcome() {
    const rand = Math.random();
    let cumulativeProbability = 0;
    for (const reward of rewardsTable) {
        cumulativeProbability += reward.probability;
        if (rand < cumulativeProbability) {
            return reward;
        }
    }
    return rewardsTable[rewardsTable.length - 1]; // Fallback
}

export async function spinFortunesWheel(input: SpinInput): Promise<ActionResponse> {
    const { teacherUid, studentUid, betAmount } = input;
    if (!teacherUid || !studentUid || betAmount <= 0) {
        return { success: false, error: 'Invalid input.' };
    }

    const studentRef = doc(db, 'teachers', teacherUid, 'students', studentUid);
    const teacherRef = doc(db, 'teachers', teacherUid);

    try {
        const spinResult = await runTransaction(db, async (transaction) => {
            const [studentSnap, teacherSnap] = await Promise.all([
                transaction.get(studentRef),
                transaction.get(teacherRef)
            ]);

            if (!studentSnap.exists()) {
                throw new Error("Student not found.");
            }
            
            const student = studentSnap.data() as Student;
            
            if ((student.dailyWheelSpins || 0) >= 5) {
                throw new Error("You have reached your daily limit of 5 spins on the Wheel of Fortune.");
            }

            if (student.gold < betAmount) {
                throw new Error("Not enough gold.");
            }
            if (betAmount > 500) {
                throw new Error("Maximum bet is 500 gold.");
            }

            // Deduct bet and increment spin count
            transaction.update(studentRef, { 
                gold: increment(-betAmount),
                dailyWheelSpins: increment(1)
            });

            // Determine outcome
            const outcome = selectOutcome();
            const goldWon = Math.floor(betAmount * outcome.goldMultiplier);
            const xpGained = Math.floor(betAmount * outcome.xpMultiplier);
            
            let updates: Partial<Student> = {};

            if (goldWon > 0) {
                updates.gold = increment(goldWon);
            }
            if (xpGained > 0) {
                const newXp = (student.xp || 0) + xpGained;
                const levelingTable = teacherSnap.exists() ? teacherSnap.data().levelingTable : null;
                const levelUpdates = handleLevelChange(student, newXp, levelingTable);
                updates = { ...updates, ...levelUpdates };
            }
            
            if (Object.keys(updates).length > 0) {
                transaction.update(studentRef, updates);
            }
            
            const netGoldChange = goldWon - betAmount;

            return {
                outcome: outcome.outcome,
                winnings: { gold: goldWon, xp: xpGained },
                netGoldChange: netGoldChange,
                image: outcome.image,
            };
        });

        await logAvatarEvent(teacherUid, studentUid, {
            source: 'Fortune\'s Wheel' as any,
            xp: spinResult.winnings.xp,
            gold: spinResult.netGoldChange,
            reason: `Bet ${betAmount} Gold and the outcome was ${spinResult.outcome}.`
        });

        return { success: true, data: spinResult };
    } catch (error: any) {
        console.error("Error spinning wheel:", error);
        return { success: false, error: error.message || 'An unknown server error occurred.' };
    }
}
