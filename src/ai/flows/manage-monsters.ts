

'use server';

import { collection, addDoc, updateDoc, deleteDoc, doc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Monster } from '@/lib/forge';

type CreateMonsterInput = Omit<Monster, 'id' | 'createdAt'>;
type UpdateMonsterInput = Partial<Omit<Monster, 'id' | 'createdAt'>> & { id: string };

interface ActionResponse {
  success: boolean;
  message?: string;
  error?: string;
}

export async function addMonster(monsterData: CreateMonsterInput): Promise<ActionResponse> {
  const { name, description, imageUrl, difficulty, baseDamage, maxHp, vulnerability } = monsterData;
  if (!name || !description || !imageUrl || !difficulty || baseDamage === undefined || maxHp === undefined || vulnerability === undefined) {
    return { success: false, error: 'Missing required monster data.' };
  }

  try {
    const monsterRef = collection(db, 'monsters');
    await addDoc(monsterRef, {
        ...monsterData,
        createdAt: serverTimestamp(),
    });
    return { success: true, message: 'Monster created successfully.' };
  } catch (error: any) {
    console.error('Error adding monster: ', error);
    return { success: false, error: error.message || 'Failed to create monster.' };
  }
}

export async function updateMonster(monsterData: UpdateMonsterInput): Promise<ActionResponse> {
  if (!monsterData.id) {
    return { success: false, error: 'Monster ID is required for an update.' };
  }
  try {
    const monsterRef = doc(db, 'monsters', monsterData.id);
    const { id, ...dataToUpdate } = monsterData;
    await updateDoc(monsterRef, dataToUpdate);
    return { success: true, message: 'Monster updated successfully.' };
  } catch (error: any) {
    console.error('Error updating monster: ', error);
    return { success: false, error: error.message || 'Failed to update monster.' };
  }
}

export async function deleteMonster(monsterId: string): Promise<ActionResponse> {
    if (!monsterId) {
        return { success: false, error: 'Monster ID is required.' };
    }
    
    try {
        const monsterRef = doc(db, 'monsters', monsterId);
        await deleteDoc(monsterRef);
        return { success: true, message: 'Monster deleted.' };
    } catch (error: any) {
        console.error("Error deleting monster:", error);
        return { success: false, error: 'Failed to delete monster. ' + error.message };
    }
}
