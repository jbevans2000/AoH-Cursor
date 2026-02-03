
      'use server';

import { doc, runTransaction, increment, getDoc, updateDoc, deleteField } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import type { Boon } from '@/lib/boons';
import { logAvatarEvent } from '@/lib/avatar-log';
import { logPatrolEvent } from '@/lib/patrol-log';

interface UseItemInput {
    teacherUid: string;
    studentUid: string;
    boonId: string;
}

interface ActionResponse {
    success: boolean;
    message?: string;
    error?: string;
}

export async function usePatrolItem(input: UseItemInput): Promise<ActionResponse> {
    const { teacherUid, studentUid, boonId } = input;
    if (!teacherUid || !studentUid || !boonId) return { success: false, error: 'Invalid input.' };
    
    try {
        const result = await runTransaction(db, async (transaction) => {
            const studentRef = doc(db, 'teachers', teacherUid, 'students', studentUid);
            const patrolRef = doc(studentRef, 'patrols', 'active_patrol');
            const boonRef = doc(db, 'teachers', teacherUid, 'boons', boonId);
            
            const [studentSnap, boonSnap, patrolSnap] = await Promise.all([
                transaction.get(studentRef),
                transaction.get(boonRef),
                transaction.get(patrolRef),
            ]);

            if (!studentSnap.exists()) throw new Error("Student not found.");
            if (!boonSnap.exists()) throw new Error("Item not found.");
            if (!patrolSnap.exists()) throw new Error("You are not in an active patrol.");

            const student = studentSnap.data() as Student;
            const boon = { id: boonSnap.id, ...boonSnap.data() } as Boon;
            
            const currentQuantity = student.inventory?.[boonId] || 0;
            if (currentQuantity <= 0) {
                return { success: false, error: `You do not have any ${boon.name}.` };
            }

            let message = `You used ${boon.name}.`;
            const studentUpdates: { [key: string]: any } = {};
            const patrolUpdates: { [key: string]: any } = {};
            const logEntry: any = { source: 'Patrol Item' as const, reason: `Used ${boon.name}.` };
            
            if (boon.isConsumable) {
                const effect = boon.effect;
                
                if (effect.hpPercent && effect.hpPercent > 0) {
                    const hpToRestore = Math.ceil(student.maxHp * (effect.hpPercent / 100));
                    studentUpdates.hp = Math.min(student.maxHp, student.hp + hpToRestore);
                    message += ` Restored ${hpToRestore} HP.`;
                }
                if (effect.mpPercent && effect.mpPercent > 0) {
                    const mpToRestore = Math.ceil(student.maxMp * (effect.mpPercent / 100));
                    studentUpdates.mp = Math.min(student.maxMp, student.mp + mpToRestore);
                    message += ` Restored ${mpToRestore} MP.`;
                }
                if (effect.patrolDamageBonus && effect.patrolDamageBonus > 0) {
                    patrolUpdates.damageBuff = increment(effect.patrolDamageBonus);
                    message += ` Your damage is increased by ${effect.patrolDamageBonus}.`;
                }
                 if (effect.patrolDefenseBonus && effect.patrolDefenseBonus > 0) {
                    patrolUpdates.defenseBuff = increment(effect.patrolDefenseBonus);
                    message += ` Your defense is increased by ${effect.patrolDefenseBonus}.`;
                }

                const newQuantity = currentQuantity - 1;
                studentUpdates[`inventory.${boonId}`] = newQuantity > 0 ? newQuantity : deleteField();
                
                if (Object.keys(studentUpdates).length > 0) transaction.update(studentRef, studentUpdates);
                if (Object.keys(patrolUpdates).length > 0) transaction.update(patrolRef, patrolUpdates);
            } else {
                return { success: false, error: 'This item cannot be used in combat.' };
            }

            return { success: true, message, logEntry };
        });

        if (result.success) {
            await logAvatarEvent(teacherUid, studentUid, result.logEntry);
            await logPatrolEvent(teacherUid, studentUid, { message: result.message, isPlayerAction: true });
        }
        
        return { success: result.success, message: result.message, error: result.error };

    } catch (error: any) {
        console.error("Error using item:", error);
        return { success: false, error: error.message || "Failed to use the item." };
    }
}
