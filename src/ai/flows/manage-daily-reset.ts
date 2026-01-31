
'use server';

import { doc, getDoc, setDoc, collection, addDoc, serverTimestamp, getDocs, writeBatch, deleteField } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { resetAllDuelStatuses, resetAllDailyTrainings, resetAllWheelSpins, resetAllPatrolCounts } from './manage-duels';


export interface DailyResetSettings {
    masterEnabled: boolean;
    resetDuels: boolean;
    resetPatrols: boolean;
    resetWheel: boolean;
    resetTraining: boolean;
    resetChapters: boolean;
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
            resetChapters: true,
        };
    } catch (error) {
        console.error("Error fetching daily reset settings:", error);
        // Fail-safe defaults
        return { masterEnabled: true, resetDuels: true, resetPatrols: true, resetTraining: true, resetWheel: true, resetChapters: true };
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

export async function superAdminResetAllDailies(): Promise<{ success: boolean; message: string; error?: string; }> {
    await logDailyResetEvent({ status: 'Success', message: 'ADMIN ACTION: Universal daily reset initiated for all teachers.' });

    let failedTeachers: { name: string; error: string }[] = [];
    let totalTeachers = 0;
    
    try {
        // Correctly use the client 'db' instance for Firestore operations, consistent with other server actions in this project.
        const teachersSnapshot = await getDocs(collection(db, 'teachers'));
        totalTeachers = teachersSnapshot.size;

        for (const teacherDoc of teachersSnapshot.docs) {
            const teacherUid = teacherDoc.id;
            const teacherName = teacherDoc.data().name || teacherUid;
            try {
                const studentsRef = collection(db, 'teachers', teacherUid, 'students');
                const studentsSnapshot = await getDocs(studentsRef);

                if (studentsSnapshot.empty) {
                    continue;
                }

                // Batching in chunks of 500 to avoid Firestore limits
                const studentDocs = studentsSnapshot.docs;
                const chunks = [];
                for (let i = 0; i < studentDocs.length; i += 500) {
                    chunks.push(studentDocs.slice(i, i + 500));
                }

                for (const chunk of chunks) {
                    const batch = writeBatch(db);
                    chunk.forEach(studentDoc => {
                        const studentRef = studentDoc.ref;
                        batch.update(studentRef, { 
                            dailyDuelCount: 0,
                            inDuel: false,
                            dailyWheelSpins: 0,
                            dailyPatrols: 0,
                            lastDailyTraining: deleteField(),
                            lastChapterCompletion: deleteField()
                        });
                    });
                    await batch.commit();
                }

            } catch (error: any) {
                console.error(`Failed to reset dailies for teacher ${teacherName} (${teacherUid}):`, error);
                failedTeachers.push({ name: teacherName, error: error.message });
            }
        }
        
        if (failedTeachers.length > 0) {
            const failureDetails = failedTeachers.map(f => `${f.name}: ${f.error}`).join('; ');
            const errorMessage = `Universal reset completed with errors. Failed for ${failedTeachers.length}/${totalTeachers} teachers. Details: ${failureDetails}`;
            await logDailyResetEvent({ status: 'Failure', message: errorMessage });
            return { success: false, message: 'Completed with errors.', error: errorMessage };
        }

        const successMessage = `Universal reset completed successfully for all ${totalTeachers} teachers.`;
        await logDailyResetEvent({ status: 'Success', message: successMessage });
        return { success: true, message: successMessage };

    } catch (error: any) {
        const errorMessage = `CRITICAL FAILURE during universal reset: ${error.message}`;
        await logDailyResetEvent({ status: 'Failure', message: errorMessage });
        return { success: false, message: 'A critical error stopped the process.', error: errorMessage };
    }
}
