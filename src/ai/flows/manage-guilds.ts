
'use server';

import { collection, addDoc, updateDoc, deleteDoc, doc, serverTimestamp, getDocs, writeBatch, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export interface Guild {
    id: string;
    name: string;
    isPrimary?: boolean;
    createdAt?: any;
}

interface ActionResponse {
  success: boolean;
  error?: string;
}

export async function createGuild(teacherUid: string, name: string): Promise<ActionResponse> {
    if (!teacherUid || !name.trim()) {
        return { success: false, error: 'Invalid input.' };
    }
    try {
        const guildsRef = collection(db, 'teachers', teacherUid, 'guilds');
        await addDoc(guildsRef, {
            name: name,
            createdAt: serverTimestamp(),
        });
        return { success: true };
    } catch (error: any) {
        return { success: false, error: error.message || 'Failed to create guild.' };
    }
}

export async function updateGuild(teacherUid: string, guildId: string, newName: string): Promise<ActionResponse> {
     if (!teacherUid || !guildId || !newName.trim()) {
        return { success: false, error: 'Invalid input.' };
    }
    try {
        const guildRef = doc(db, 'teachers', teacherUid, 'guilds', guildId);
        await updateDoc(guildRef, { name: newName });
        return { success: true };
    } catch (error: any) {
         return { success: false, error: error.message || 'Failed to update guild.' };
    }
}

export async function deleteGuild(teacherUid: string, guildId: string): Promise<ActionResponse> {
    if (!teacherUid || !guildId) {
        return { success: false, error: 'Invalid input.' };
    }
    try {
        const guildRef = doc(db, 'teachers', teacherUid, 'guilds', guildId);
        
        // Find students assigned to this guild and un-assign them
        const studentsQuery = query(collection(db, 'teachers', teacherUid, 'students'), where('guildId', '==', guildId));
        const studentsSnapshot = await getDocs(studentsQuery);
        
        const batch = writeBatch(db);
        studentsSnapshot.forEach(studentDoc => {
            batch.update(studentDoc.ref, { guildId: '' });
        });
        
        batch.delete(guildRef);
        
        await batch.commit();

        return { success: true };
    } catch (error: any) {
         return { success: false, error: error.message || 'Failed to delete guild.' };
    }
}
