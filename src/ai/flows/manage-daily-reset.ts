
'use server';

import { doc, getDoc, setDoc, collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export interface DailyResetSettings {
    masterEnabled: boolean;
    resetDuels: boolean;
    resetPatrols: boolean;
    resetWheel: boolean;
    resetTraining: boolean;
}

export interface DailyResetLogEntry {
    timestamp: any;
    status: 'Success' | 'Failure' | 'Skipped';
    message: string;
}

const settingsRef = doc(db, 'settings', 'dailyReset');
const logCollectionRef = collection(db, 'settings', 'dailyReset', 'log');

export async function getDailyResetSettings(): Promise<DailyResetSettings> {
    try {
        const docSnap = await getDoc(settingsRef);
        if (docSnap.exists()) {
            return docSnap.data() as DailyResetSettings;
        }
        // Return defaults if not found
        return {
            masterEnabled: true,
            resetDuels: true,
            resetPatrols: true,
            resetTraining: true,
            resetWheel: true,
        };
    } catch (error) {
        console.error("Error fetching daily reset settings:", error);
        // Fail-safe defaults
        return { masterEnabled: true, resetDuels: true, resetPatrols: true, resetTraining: true, resetWheel: true };
    }
}

export async function updateDailyResetSettings(newSettings: Partial<DailyResetSettings>): Promise<{success: boolean, error?: string}> {
    try {
        await setDoc(settingsRef, newSettings, { merge: true });
        return { success: true };
    } catch (error: any) {
        console.error("Error updating daily reset settings:", error);
        return { success: false, error: error.message };
    }
}

export async function logDailyResetEvent(entry: Omit<DailyResetLogEntry, 'timestamp'>): Promise<void> {
    try {
        await addDoc(logCollectionRef, {
            ...entry,
            timestamp: serverTimestamp(),
        });
    } catch (error) {
        console.error("Failed to write to daily reset log:", { entry, error });
    }
}
