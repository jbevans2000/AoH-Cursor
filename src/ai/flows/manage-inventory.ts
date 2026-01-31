
'use server';

import { doc, runTransaction, getDoc, updateDoc, deleteField, addDoc, collection, serverTimestamp, increment, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import type { Boon } from '@/lib/boons';
import { logGameEvent } from '@/lib/gamelog';
import { logBoonTransaction } from '@/lib/transactions';
import { handleLevelChange } from '@/lib/game-mechanics';
import { logAvatarEvent, type AvatarLogEntry } from '@/lib/avatar-log';


interface ActionResponse {
  success: boolean;
  message?: string;
  error?: string;
}

interface PurchaseBoonInput {
    teacherUid: string;
    studentUid: string;
    boonId: string;
}

export async function purchaseBoon(input: PurchaseBoonInput): Promise<ActionResponse> {
    const { teacherUid, studentUid, boonId } = input;
    if (!teacherUid || !studentUid || !boonId) return { success: false, error: 'Invalid input.' };

    try {
        const studentRef = doc(db, 'teachers', teacherUid, 'students', studentUid);
        const boonRef = doc(db, 'teachers', teacherUid, 'boons', boonId);

        return await runTransaction(db, async (transaction) => {
            const studentSnap = await transaction.get(studentRef);
            const boonSnap = await transaction.get(boonRef);

            if (!studentSnap.exists()) throw new Error("Student not found.");
            if (!boonSnap.exists()) throw new Error("Reward not found.");

            const student = studentSnap.data() as Student;
            const boon = { id: boonSnap.id, ...boonSnap.data() } as Boon;

            // --- SERVER-SIDE VALIDATION ---
            if (student.gold < boon.cost) {
                return { success: false, error: "You don't have enough gold!" };
            }
            if (boon.levelRequirement && student.level < boon.levelRequirement) {
                return { success: false, error: `You must be level ${boon.levelRequirement} to purchase this item.` };
            }


            if (boon.requiresApproval) {
                // Create a pending request instead of completing the purchase
                const pendingRequestsRef = collection(db, 'teachers', teacherUid, 'pendingBoonRequests');
                transaction.set(doc(pendingRequestsRef), {
                    studentUid,
                    studentName: student.studentName,
                    characterName: student.characterName,
                    boonId: boon.id,
                    boonName: boon.name,
                    cost: boon.cost,
                    requestedAt: serverTimestamp(),
                });
                return { success: true, message: `Your request to purchase "${boon.name}" has been sent to the Guild Leader for approval!` };
            } else {
                // If no approval is needed, process the purchase immediately
                const newGold = student.gold - boon.cost;
                const newQuantity = (student.inventory?.[boonId] || 0) + 1;

                transaction.update(studentRef, { 
                    gold: newGold,
                    [`inventory.${boonId}`]: newQuantity
                });
                
                await logGameEvent(teacherUid, 'GAMEMASTER', `${student.characterName} purchased the reward: ${boon.name}.`);
                await logBoonTransaction(teacherUid, studentUid, student.characterName, boon.name, 'purchase', boon.cost);

                return { success: true, message: `You have successfully purchased ${boon.name}!` };
            }
        });
    } catch (error: any) {
        console.error("Error purchasing boon:", error);
        return { success: false, error: error.message || 'Failed to complete purchase.' };
    }
}

interface SellBoonInput {
    teacherUid: string;
    studentUid: string;
    boonId: string;
}

export async function sellBoon(input: SellBoonInput): Promise<ActionResponse> {
    const { teacherUid, studentUid, boonId } = input;
    if (!teacherUid || !studentUid || !boonId) return { success: false, error: 'Invalid input.' };

    const studentRef = doc(db, 'teachers', teacherUid, 'students', studentUid);
    const boonRef = doc(db, 'teachers', teacherUid, 'boons', boonId);

    try {
        const sellResult = await runTransaction(db, async (transaction) => {
            const [studentSnap, boonSnap] = await Promise.all([
                transaction.get(studentRef),
                transaction.get(boonRef)
            ]);

            if (!studentSnap.exists()) throw new Error("Student not found.");
            if (!boonSnap.exists()) throw new Error("Reward not found.");

            const student = studentSnap.data() as Student;
            const boon = { id: boonSnap.id, ...boonSnap.data() } as Boon;

            const currentQuantity = student.inventory?.[boonId] || 0;
            if (currentQuantity <= 0) {
                return { success: false, error: "You do not own this item to sell." };
            }

            const goldToRefund = Math.ceil(boon.cost * 0.8);
            const newQuantity = currentQuantity - 1;

            const updates: { [key: string]: any } = {
                gold: increment(goldToRefund),
                [`inventory.${boonId}`]: newQuantity > 0 ? newQuantity : deleteField()
            };

            transaction.update(studentRef, updates);
            
            return {
                success: true,
                message: `You sold ${boon.name} for ${goldToRefund} Gold.`,
                goldRefund: goldToRefund,
                boonName: boon.name,
                characterName: student.characterName,
            };
        });

        if (sellResult.success) {
            await logAvatarEvent(teacherUid, studentUid, {
                source: 'Sold Item',
                gold: sellResult.goldRefund,
                reason: `Sold ${sellResult.boonName}.`
            });
            await logBoonTransaction(teacherUid, studentUid, sellResult.characterName!, sellResult.boonName!, 'sell', -sellResult.goldRefund!);
        }

        return { success: sellResult.success, message: sellResult.message, error: (sellResult as any).error };

    } catch (error: any) {
        console.error("Error selling boon:", error);
        return { success: false, error: error.message || 'Failed to sell the reward.' };
    }
}

interface UseBoonInput {
    teacherUid: string;
    studentUid: string;
    boonId: string;
    instructions?: string;
}

type LogEntry = {
    type: 'avatar';
    teacherUid: string;
    studentUid: string;
    entry: Omit<AvatarLogEntry, 'timestamp'>;
};


export async function useBoon(input: UseBoonInput): Promise<ActionResponse> {
    const { teacherUid, studentUid, boonId, instructions } = input;
    if (!teacherUid || !studentUid || !boonId) return { success: false, error: 'Invalid input.' };
    
    const studentRef = doc(db, 'teachers', teacherUid, 'students', studentUid);
    const boonRef = doc(db, 'teachers', teacherUid, 'boons', boonId);
    const teacherRef = doc(db, 'teachers', teacherUid);

    try {
        const result = await runTransaction(db, async (transaction) => {
            const logsToCreate: LogEntry[] = [];
            const studentSnap = await transaction.get(studentRef);
            const boonSnap = await transaction.get(boonRef);
            const teacherSnap = await transaction.get(teacherRef);

            if (!studentSnap.exists()) throw new Error("Student not found.");
            if (!boonSnap.exists()) throw new Error("Reward not found.");
            
            const student = studentSnap.data() as Student;
            const boon = { id: boonSnap.id, ...boonSnap.data() } as Boon;
            const levelingTable = teacherSnap.exists() ? teacherSnap.data()?.levelingTable : null;

            const currentQuantity = student.inventory?.[boonId] || 0;
            if (currentQuantity <= 0) {
                return { success: false, error: "You do not own this reward.", logsToCreate: [] };
            }

            let message = `You have used ${boon.name}.`;
            const updates: { [key: string]: any } = {};
            
            if (boon.isConsumable) {
                const effect = boon.effect;
                
                if (effect.removesShadowMark) {
                    if ((student.shadowMarks || 0) > 0) {
                        updates.shadowMarks = increment(-1);
                        message += ` A Shadow Mark has been removed!`;
                    } else {
                        return { success: false, error: `${boon.name} had no effect, as you have no Shadow Marks. The item was not consumed.`, logsToCreate: [] };
                    }
                }
                
                if (effect.hpPercent && effect.hpPercent > 0) {
                    const hpToRestore = Math.ceil(student.maxHp * (effect.hpPercent / 100));
                    updates.hp = Math.min(student.maxHp, student.hp + hpToRestore);
                    message += ` Restored ${hpToRestore} HP.`;
                }
                if (effect.mpPercent && effect.mpPercent > 0) {
                    const mpToRestore = Math.ceil(student.maxMp * (effect.mpPercent / 100));
                    updates.mp = Math.min(student.maxMp, student.mp + mpToRestore);
                    message += ` Restored ${mpToRestore} MP.`;
                }
                if (effect.xp && effect.xp > 0) {
                    const newXp = (student.xp || 0) + effect.xp;
                    const levelUpdates = handleLevelChange(student, newXp, levelingTable);
                    Object.assign(updates, levelUpdates);
                    message += ` Gained ${effect.xp} XP.`;
                    
                    logsToCreate.push({
                        type: 'avatar',
                        teacherUid: teacherUid,
                        studentUid: student.uid,
                        entry: {
                            source: boon.name as any,
                            xp: effect.xp,
                            reason: 'Used consumable item.'
                        }
                    });
                }
                if (effect.resetsDuelCount) {
                    updates.dailyDuelCount = 0;
                    message += ` Your daily duel limit has been reset!`;
                }
                if (effect.resetsDailyTraining) {
                    updates.lastDailyTraining = deleteField();
                    message += ` You can now complete Daily Training again!`;
                }
                if (effect.resetsWheelSpins) {
                    updates.dailyWheelSpins = 0;
                    message += ` Your daily Fortune's Wheel spins have been reset!`;
                }
                 if (effect.goldBonusMinPercent !== undefined && effect.goldBonusMaxPercent !== undefined) {
                    const min = effect.goldBonusMinPercent;
                    const max = effect.goldBonusMaxPercent;
                    const randomPercent = Math.random() * (max - min) + min;
                    const goldGained = Math.ceil(boon.cost * (randomPercent / 100));
                    updates.gold = increment(goldGained);
                    message += ` You found ${goldGained} Gold!`;
                    
                    logsToCreate.push({
                        type: 'avatar',
                        teacherUid: teacherUid,
                        studentUid: student.uid,
                        entry: {
                            source: boon.name as any,
                            gold: goldGained,
                            reason: 'Used consumable item.'
                        }
                    });
                }
            }
            
            const newQuantity = currentQuantity - 1;
            updates[`inventory.${boonId}`] = newQuantity > 0 ? newQuantity : deleteField();
            
            if (Object.keys(updates).length > 0) {
                transaction.update(studentRef, updates);
            }
        
            return {
                success: true,
                message,
                boonName: boon.name, // Pass these out for other logging
                studentCharacterName: student.characterName,
                logsToCreate,
            };
        });

        if (result.success) {
            // Perform logging outside the transaction
            for (const log of result.logsToCreate || []) {
                if (log.type === 'avatar') {
                    await logAvatarEvent(log.teacherUid, log.studentUid, log.entry);
                }
            }
            
            await logGameEvent(teacherUid, 'GAMEMASTER', `${result.studentCharacterName} used the reward: ${result.boonName}.`);
            await logBoonTransaction(teacherUid, studentUid, result.studentCharacterName!, result.boonName!, 'use', undefined, instructions);
            
            return { success: true, message: result.message };
        } else {
            // If the transaction itself returned a failure (e.g., not enough items), propagate it.
            return { success: false, error: (result as any).error };
        }

    } catch (error: any) {
        console.error("Error using boon:", error);
        return { success: false, error: error.message || "Failed to use the reward." };
    }
}


interface AdjustInventoryInput {
    teacherUid: string;
    studentUid: string;
    boonId: string;
    change: number; // e.g., 1 to add, -1 to remove
}

export async function adjustStudentInventory(input: AdjustInventoryInput): Promise<ActionResponse> {
    const { teacherUid, studentUid, boonId, change } = input;
    if (!teacherUid || !studentUid || !boonId) return { success: false, error: 'Invalid input.' };

    const studentRef = doc(db, 'teachers', teacherUid, 'students', studentUid);
    const boonRef = doc(db, 'teachers', teacherUid, 'boons', boonId);

    try {
        const [studentSnap, boonSnap] = await Promise.all([getDoc(studentRef), getDoc(boonRef)]);
        
        if (!studentSnap.exists()) {
            return { success: false, error: 'Student not found.' };
        }
        if (!boonSnap.exists()) {
             return { success: false, error: 'Reward not found.' };
        }

        const studentData = studentSnap.data();
        const boonData = boonSnap.data();
        const currentQuantity = studentData.inventory?.[boonId] || 0;
        const newQuantity = Math.max(0, currentQuantity + change);

        const updateData: any = {};
        if (newQuantity === 0) {
            updateData[`inventory.${boonId}`] = deleteField();
        } else {
            updateData[`inventory.${boonId}`] = newQuantity;
        }

        await updateDoc(studentRef, updateData);
        
        const action = change > 0 ? 'added' : 'removed';
        await logGameEvent(teacherUid, 'GAMEMASTER', `Manually ${action} "${boonData.name}" ${change > 0 ? 'to' : 'from'} ${studentData.characterName}'s inventory.`);

        return { success: true };

    } catch (error: any) {
        console.error("Error adjusting inventory:", error);
        return { success: false, error: "Failed to update student's inventory." };
    }
}
