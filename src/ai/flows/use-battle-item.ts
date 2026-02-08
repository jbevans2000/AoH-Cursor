
'use server';

import { doc, runTransaction, increment, getDoc, updateDoc, deleteField, addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import type { Boon } from '@/lib/boons';
import { logAvatarEvent } from '@/lib/avatar-log';

async function logBattleEvent(
  teacherUid: string,
  entry: { casterName: string, powerName: string, description: string, isPlayerAction?: boolean }
) {
    if (!teacherUid) return;
    try {
        const logRef = collection(db, 'teachers', teacherUid, 'liveBattles', 'active-battle', 'battleLog');
        await addDoc(logRef, { ...entry, timestamp: serverTimestamp() });
    } catch (error) {
        console.error("Failed to write to battle log:", { error });
    }
}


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

export async function useBattleItem(input: UseItemInput): Promise<ActionResponse> {
    const { teacherUid, studentUid, boonId } = input;
    if (!teacherUid || !studentUid || !boonId) return { success: false, error: 'Invalid input.' };
    
    try {
        const result = await runTransaction(db, async (transaction) => {
            const studentRef = doc(db, 'teachers', teacherUid, 'students', studentUid);
            const boonRef = doc(db, 'teachers', teacherUid, 'boons', boonId);
            
            const [studentSnap, boonSnap] = await Promise.all([
                transaction.get(studentRef),
                transaction.get(boonRef),
            ]);

            if (!studentSnap.exists()) throw new Error("Student not found.");
            if (!boonSnap.exists()) throw new Error("Item not found.");

            const student = studentSnap.data() as Student;
            const boon = { id: boonSnap.id, ...boonSnap.data() } as Boon;
            
            const currentQuantity = student.inventory?.[boonId] || 0;
            if (currentQuantity <= 0) {
                return { success: false, error: `You do not have any ${boon.name}.` };
            }

            let message = `You used ${boon.name}.`;
            const studentUpdates: { [key: string]: any } = {};
            const logEntry: any = { source: 'Battle Item' as const, reason: `Used ${boon.name}.` };
            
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

                // Consume the item
                const newQuantity = currentQuantity - 1;
                studentUpdates[`inventory.${boonId}`] = newQuantity > 0 ? newQuantity : deleteField();
                
                if (Object.keys(studentUpdates).length > 0) {
                    transaction.update(studentRef, studentUpdates);
                }
            } else {
                return { success: false, error: 'This item cannot be used in combat.' };
            }

            return { success: true, message, logEntry, studentCharacterName: student.characterName, boonName: boon.name };
        });

        if (result.success) {
            // Perform logging outside the transaction
            await logAvatarEvent(teacherUid, studentUid, result.logEntry);
            
            // Construct a message without "You used..."
            const effectMessage = result.message.replace(`You used ${result.boonName}.`, '').trim();

            await logBattleEvent(teacherUid, { 
                casterName: result.studentCharacterName,
                powerName: result.boonName,
                description: effectMessage,
                isPlayerAction: true 
            });
        }
        
        return { success: result.success, message: result.message, error: (result as any).error };

    } catch (error: any) {
        console.error("Error using item:", error);
        return { success: false, error: error.message || "Failed to use the item." };
    }
}
