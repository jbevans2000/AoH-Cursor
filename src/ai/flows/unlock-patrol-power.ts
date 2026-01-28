
'use server';

import { doc, runTransaction, increment, arrayUnion, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import { getPatrolPowerSettings } from '@/ai/flows/manage-patrol-powers';
import type { PatrolPower } from '@/lib/patrol-powers';

interface UnlockPowerInput {
    teacherUid: string;
    studentUid: string;
    powerName: string;
}

interface ActionResponse {
  success: boolean;
  message?: string;
  error?: string;
}

export async function unlockPatrolPower(input: UnlockPowerInput): Promise<ActionResponse> {
    const { teacherUid, studentUid, powerName } = input;
    if (!teacherUid || !studentUid || !powerName) {
        return { success: false, error: "Invalid input." };
    }

    const studentRef = doc(db, 'teachers', teacherUid, 'students', studentUid);

    try {
        return await runTransaction(db, async (transaction) => {
            const [studentSnap, powerSettings] = await Promise.all([
                transaction.get(studentRef),
                getPatrolPowerSettings()
            ]);

            if (!studentSnap.exists()) {
                throw new Error("Student not found.");
            }
            
            const student = studentSnap.data() as Student;

            if ((student.unspentPatrolPowerPoints || 0) < 1) {
                throw new Error("Not enough Power Points.");
            }

            if ((student.unlockedPatrolPowers || []).includes(powerName)) {
                throw new Error("You have already learned this power.");
            }

            let powerToUnlock: PatrolPower | undefined;
            let foundInClass: keyof typeof powerSettings | undefined;

            for (const charClass of Object.keys(powerSettings)) {
                for (const powerType of Object.keys(powerSettings[charClass as keyof typeof powerSettings])) {
                    const power = powerSettings[charClass as keyof typeof powerSettings][powerType as keyof typeof powerSettings[keyof typeof powerSettings]].find(p => p.name === powerName);
                    if (power) {
                        powerToUnlock = power;
                        foundInClass = charClass as keyof typeof powerSettings;
                        break;
                    }
                }
                if (powerToUnlock) break;
            }

            if (!powerToUnlock || !foundInClass || foundInClass !== student.class) {
                throw new Error("This power is not available for your class.");
            }

            const unlockedPowers = student.unlockedPatrolPowers || [];
            const tier = powerToUnlock.tier;

            if (tier > 1) {
                const previousTier = tier - 1;
                const powersInPreviousTier = Object.values(powerSettings[student.class]).flat().filter(p => p.tier === previousTier);
                const unlockedInPreviousTier = powersInPreviousTier.filter(p => unlockedPowers.includes(p.name));
                
                if (unlockedInPreviousTier.length < powersInPreviousTier.length) {
                    const needed = powersInPreviousTier.length - unlockedInPreviousTier.length;
                    throw new Error(`You must unlock ${needed} more Tier ${previousTier} power(s) before accessing Tier ${tier}.`);
                }
            }

            // All checks passed. Perform the update.
            transaction.update(studentRef, {
                unspentPatrolPowerPoints: increment(-1),
                unlockedPatrolPowers: arrayUnion(powerName)
            });

            return { success: true, message: `You have learned ${powerName}!` };
        });
    } catch (error: any) {
        console.error("Error unlocking patrol power:", error);
        return { success: false, error: error.message || 'An unknown server error occurred.' };
    }
}
