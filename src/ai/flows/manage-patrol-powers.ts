
'use server';

import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { defaultPatrolPowers, type ClassPatrolPowers } from '@/lib/patrol-powers';

const settingsRef = doc(db, 'settings', 'patrolPowers');

export async function getPatrolPowerSettings(): Promise<ClassPatrolPowers> {
    try {
        const docSnap = await getDoc(settingsRef);
        if (docSnap.exists()) {
            return docSnap.data() as ClassPatrolPowers;
        } else {
            // Document doesn't exist, so create it with defaults
            await setDoc(settingsRef, defaultPatrolPowers);
            return defaultPatrolPowers;
        }
    } catch (error) {
        console.error("Error fetching or creating patrol power settings:", error);
        // Return defaults as a fallback on error
        return defaultPatrolPowers;
    }
}

interface UpdateSettingsResponse {
  success: boolean;
  error?: string;
}

export async function updatePatrolPowerSettings(newSettings: ClassPatrolPowers): Promise<UpdateSettingsResponse> {
    try {
        await setDoc(settingsRef, newSettings, { merge: true }); // Use merge to be safe
        return { success: true };
    } catch (error: any) {
        console.error("Error updating patrol power settings:", error);
        return { success: false, error: error.message || "Failed to update settings." };
    }
}
