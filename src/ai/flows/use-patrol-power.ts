
'use server';

import { doc, runTransaction, increment, updateDoc, getDoc, arrayUnion } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import type { PatrolPower } from '@/lib/patrol-powers';
import { getPatrolPowerSettings } from '@/ai/flows/manage-patrol-powers';
import { logPatrolEvent } from '@/lib/patrol-log';

interface UsePowerInput {
    teacherUid: string;
    studentUid: string;
    powerName: string;
}

interface ActionResponse {
  success: boolean;
  message?: string;
  error?: string;
}

export async function usePatrolPower(input: UsePowerInput): Promise<ActionResponse> {
    const { teacherUid, studentUid, powerName } = input;
    if (!teacherUid || !studentUid || !powerName) {
        return { success: false, error: "Invalid input." };
    }
    
    try {
        const result = await runTransaction(db, async (transaction) => {
            const studentRef = doc(db, 'teachers', teacherUid, 'students', studentUid);
            const patrolRef = doc(studentRef, 'patrols', 'active_patrol');
            const [studentSnap, patrolSnap, allPowerSettings] = await Promise.all([
                transaction.get(studentRef),
                transaction.get(patrolRef),
                getPatrolPowerSettings() // Fetch the settings
            ]);

            if (!studentSnap.exists()) throw new Error("Student not found.");
            if (!patrolSnap.exists()) throw new Error("Not in an active patrol.");

            const student = studentSnap.data() as Student;
            const patrol = patrolSnap.data() as any; // Using any for new property

            if (patrol.powerUsersThisRound && patrol.powerUsersThisRound.includes(student.uid)) {
                throw new Error("You may only use one power per round.");
            }
            
            const allPowers = Object.values(allPowerSettings).flatMap(classPowers => Object.values(classPowers).flat());
            const power = allPowers.find(p => p.name === powerName);
            
            if (!power) throw new Error("Power not found.");
            if (!(student.unlockedPatrolPowers || []).includes(powerName)) throw new Error("You have not learned this power.");
            if (student.mp < power.mpCost) throw new Error("Not enough MP.");

            const studentUpdates: { [key: string]: any } = { mp: increment(-power.mpCost) };
            const patrolUpdates: { [key: string]: any } = {
                powerUsersThisRound: arrayUnion(student.uid)
            };
            let message = `You used ${power.name}!`;

            switch(power.type) {
                case 'heal':
                    studentUpdates.hp = Math.min(student.maxHp, student.hp + (power.healAmount || 0));
                    message += ` You restored ${power.healAmount} HP.`;
                    break;
                case 'attack_buff':
                    patrolUpdates.damageBuff = increment(power.buffAmount || 0);
                    message += ` Your damage is increased by ${power.buffAmount}.`;
                    break;
                case 'defense_buff':
                    patrolUpdates.defenseBuff = increment(power.buffAmount || 0);
                    message += ` Your defense is increased by ${power.buffAmount}.`;
                    break;
                case 'damage':
                    const damageAmount = power.damageAmount || 0;
                    patrolUpdates.monsterCurrentHp = increment(-damageAmount);
                    message += ` You unleash a blast, dealing ${damageAmount} damage.`;
                    break;
                case 'shield':
                    patrolUpdates.shieldAmount = increment(power.shieldAmount || 0);
                    message += ` You gain a shield that will absorb ${power.shieldAmount} damage.`;
                    break;
            }
            
            transaction.update(studentRef, studentUpdates);
            if (Object.keys(patrolUpdates).length > 0) {
                transaction.update(patrolRef, patrolUpdates);
            }
            
            return { success: true, message };
        });

        if (result.success) {
            await logPatrolEvent(teacherUid, studentUid, { message: result.message, isPlayerAction: true });
        }

        return result;

    } catch (error: any) {
        console.error("Error using patrol power:", error);
        return { success: false, error: error.message || 'Failed to use power.' };
    }
}
