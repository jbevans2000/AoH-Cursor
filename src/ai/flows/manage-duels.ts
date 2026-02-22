
'use server';
/**
 * @fileOverview Server-side functions for managing duel question sections, using the Firebase Admin SDK for reliability.
 */
import { getAdminDb, FIREBASE_ADMIN_CREDS_MISSING } from '@/lib/firebaseAdmin';
import { FieldValue } from 'firebase-admin/firestore';
import type { DuelSettings, DuelQuestionSection, DuelQuestion } from '@/lib/duels';
import { logDailyResetEvent } from './manage-daily-reset';
import type { ActionResponse } from '@/lib/action-response';

// === SECTION MANAGEMENT ===

interface CreateSectionInput {
    teacherUid: string;
    name: string;
    guildId: string;
}

export async function createDuelSection(input: CreateSectionInput): Promise<ActionResponse> {
    if (!input.teacherUid || !input.name.trim() || !input.guildId) {
        return { success: false, error: 'Invalid input.' };
    }
    try {
        const db = getAdminDb();
        const sectionsRef = db.collection(`teachers/${input.teacherUid}/duelQuestionSections`);
        await sectionsRef.add({
            name: input.name,
            guildId: input.guildId,
            questionCount: 0,
            isActive: false, // Default to inactive
            createdAt: FieldValue.serverTimestamp(),
        });
        return { success: true };
    } catch (error: any) {
        console.error('Error creating duel section:', error);
        if (error.message?.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
        return { success: false, error: error.message || 'Failed to create section.' };
    }
}

interface UpdateSectionInput {
    teacherUid: string;
    sectionId: string;
    name: string;
}

export async function updateDuelSection(input: UpdateSectionInput): Promise<ActionResponse> {
    if (!input.teacherUid || !input.sectionId || !input.name.trim()) {
        return { success: false, error: 'Invalid input.' };
    }
    try {
        const db = getAdminDb();
        const sectionRef = db.doc(`teachers/${input.teacherUid}/duelQuestionSections/${input.sectionId}`);
        await sectionRef.update({ name: input.name });
        return { success: true };
    } catch (error: any) {
        console.error('Error updating duel section:', error);
        if (error.message?.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
        return { success: false, error: error.message || 'Failed to update section.' };
    }
}

interface DeleteSectionInput {
    teacherUid: string;
    sectionId: string;
}

export async function deleteDuelSection(input: DeleteSectionInput): Promise<ActionResponse> {
    if (!input.teacherUid || !input.sectionId) {
        return { success: false, error: 'Invalid input.' };
    }
    try {
        const db = getAdminDb();
        const batch = db.batch();
        const sectionRef = db.doc(`teachers/${input.teacherUid}/duelQuestionSections/${input.sectionId}`);
        
        // Also delete all questions within this section
        const questionsRef = sectionRef.collection('questions');
        const questionsSnapshot = await questionsRef.get();
        questionsSnapshot.forEach(doc => batch.delete(doc.ref));

        batch.delete(sectionRef);
        await batch.commit();

        return { success: true };
    } catch (error: any) {
        console.error('Error deleting duel section:', error);
        return { success: false, error: error.message || 'Failed to delete section.' };
    }
}


interface ToggleSectionActiveInput {
    teacherUid: string;
    sectionId: string;
    isActive: boolean;
}

export async function toggleDuelSectionActive(input: ToggleSectionActiveInput): Promise<ActionResponse> {
    if (!input.teacherUid || !input.sectionId) {
        return { success: false, error: 'Invalid input.' };
    }
    try {
        const db = getAdminDb();
        const sectionRef = db.doc(`teachers/${input.teacherUid}/duelQuestionSections/${input.sectionId}`);
        await sectionRef.update({ isActive: input.isActive });
        return { success: true };
    } catch (error: any) {
        console.error('Error toggling section active state:', error);
        if (error.message?.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
        return { success: false, error: error.message || 'Failed to update section state.' };
    }
}

// === SETTINGS MANAGEMENT ===

const DEFAULT_DUEL_SETTINGS: DuelSettings = {
    rewardXp: 25,
    rewardGold: 10,
    isDuelsEnabled: true,
    dailyDuelLimit: 5,
    isDailyLimitEnabled: true,
    includeDuelsInDailyTraining: true,
    numNormalQuestions: 10,
    numSuddenDeathQuestions: 10,
    dailyTrainingXpReward: 50,
    dailyTrainingGoldReward: 25,
    isDailyTrainingEnabled: true,
    isFortunesWheelEnabled: true,
};

export async function getDuelSettings(teacherUid: string): Promise<DuelSettings> {
    try {
        const db = getAdminDb();
        const teacherRef = db.doc(`teachers/${teacherUid}`);
        const teacherSnap = await teacherRef.get();

        if (teacherSnap.exists) {
            const data = teacherSnap.data();
            return {
                rewardXp: data?.duelSettings?.rewardXp ?? 25,
                rewardGold: data?.duelSettings?.rewardGold ?? 10,
                isDuelsEnabled: data?.duelSettings?.isDuelsEnabled ?? true,
                dailyDuelLimit: data?.duelSettings?.dailyDuelLimit ?? 5,
                isDailyLimitEnabled: data?.duelSettings?.isDailyLimitEnabled ?? true,
                includeDuelsInDailyTraining: data?.duelSettings?.includeDuelsInDailyTraining ?? true,
                numNormalQuestions: data?.duelSettings?.numNormalQuestions ?? 10,
                numSuddenDeathQuestions: data?.duelSettings?.numSuddenDeathQuestions ?? 10,
                dailyTrainingXpReward: data?.duelSettings?.dailyTrainingXpReward ?? 50,
                dailyTrainingGoldReward: data?.duelSettings?.dailyTrainingGoldReward ?? 25,
                isDailyTrainingEnabled: data?.duelSettings?.isDailyTrainingEnabled ?? true,
                isFortunesWheelEnabled: data?.duelSettings?.isFortunesWheelEnabled ?? true,
            };
        }
        return { ...DEFAULT_DUEL_SETTINGS };
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { ...DEFAULT_DUEL_SETTINGS };
        }
        throw err;
    }
}

interface UpdateDuelSettingsInput {
    teacherUid: string;
    settings: Partial<DuelSettings>; // Allow partial updates
}

export async function updateDuelSettings(input: UpdateDuelSettingsInput): Promise<ActionResponse> {
    if (!input.teacherUid) return { success: false, error: 'User not authenticated.' };
    
    try {
        const db = getAdminDb();
        const teacherRef = db.doc(`teachers/${input.teacherUid}`);
        // Use dot notation to update nested fields
        const updates: { [key: string]: any } = {};
        for (const [key, value] of Object.entries(input.settings)) {
            updates[`duelSettings.${key}`] = value;
        }
        await teacherRef.update(updates);
        return { success: true, message: 'Duel settings updated.' };
    } catch (error: any) {
        console.error("Error updating duel settings:", error);
        if (error.message?.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
        return { success: false, error: error.message || 'Failed to update settings.' };
    }
}

// === STATUS MANAGEMENT ===

export async function resetAllDuelStatuses(teacherUid: string, initiatedBy: 'teacher' | 'cron' = 'teacher'): Promise<ActionResponse> {
    if (!teacherUid) {
        return { success: false, error: 'Teacher UID is required.' };
    }
    
    const db = getAdminDb();
    let teacherName = teacherUid;
    try {
        const teacherRef = db.doc(`teachers/${teacherUid}`);
        const teacherSnap = await teacherRef.get();
        if (teacherSnap.exists) {
            teacherName = teacherSnap.data()?.name || teacherUid;
        }

        const studentsRef = db.collection(`teachers/${teacherUid}/students`);
        const studentsSnapshot = await studentsRef.get();
        
        if (studentsSnapshot.empty) {
            if (initiatedBy !== 'cron') { // Avoid logging for cron job on empty classes
                await logDailyResetEvent({ status: 'Success', message: `Manual Reset (Duels) by ${teacherName}: No students found to reset.` });
            }
            return { success: true, message: 'No students found to reset.' };
        }

        const batch = db.batch();
        studentsSnapshot.forEach(studentDoc => {
            batch.update(studentDoc.ref, { 
                inDuel: false,
                dailyDuelCount: 0
            });
        });
        
        await batch.commit();

        if (initiatedBy !== 'cron') {
            await logDailyResetEvent({ status: 'Success', message: `Manual Reset (Duels) by ${teacherName}: Successfully reset for ${studentsSnapshot.size} students.` });
        }
        return { success: true, message: 'All student duel statuses and counts have been reset.' };
    } catch (error: any) {
        console.error("Error resetting duel statuses:", error);
        if (error.message?.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
         if (initiatedBy !== 'cron') {
            await logDailyResetEvent({ status: 'Failure', message: `Manual Reset (Duels) by ${teacherName} failed: ${error.message}` });
        }
        return { success: false, error: error.message || 'Failed to reset duel statuses.' };
    }
}

export async function resetAllDailyTrainings(teacherUid: string, initiatedBy: 'teacher' | 'cron' = 'teacher'): Promise<ActionResponse> {
    if (!teacherUid) {
        return { success: false, error: 'Teacher UID is required.' };
    }

    const db = getAdminDb();
    let teacherName = teacherUid;
    try {
        const teacherRef = db.doc(`teachers/${teacherUid}`);
        const teacherSnap = await teacherRef.get();
        if (teacherSnap.exists) {
            teacherName = teacherSnap.data()?.name || teacherUid;
        }

        const studentsRef = db.collection(`teachers/${teacherUid}/students`);
        const studentsSnapshot = await studentsRef.get();

        if (studentsSnapshot.empty) {
             if (initiatedBy !== 'cron') {
                await logDailyResetEvent({ status: 'Success', message: `Manual Reset (Training) by ${teacherName}: No students found to reset.` });
            }
            return { success: true, message: 'No students found to reset.' };
        }

        const batch = db.batch();
        studentsSnapshot.forEach(studentDoc => {
            batch.update(studentDoc.ref, { 
                lastDailyTraining: FieldValue.delete()
            });
        });

        await batch.commit();

        if (initiatedBy !== 'cron') {
            await logDailyResetEvent({ status: 'Success', message: `Manual Reset (Training) by ${teacherName}: Successfully reset for ${studentsSnapshot.size} students.` });
        }
        return { success: true, message: 'All student Daily Training sessions have been reset.' };
    } catch (error: any) {
        console.error("Error resetting daily trainings:", error);
        if (error.message?.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
        if (initiatedBy !== 'cron') {
            await logDailyResetEvent({ status: 'Failure', message: `Manual Reset (Training) by ${teacherName} failed: ${error.message}` });
        }
        return { success: false, error: error.message || 'Failed to reset daily trainings.' };
    }
}

export async function resetAllWheelSpins(teacherUid: string, initiatedBy: 'teacher' | 'cron' = 'teacher'): Promise<ActionResponse> {
    if (!teacherUid) {
        return { success: false, error: 'Teacher UID is required.' };
    }
    let db;
    try {
        db = getAdminDb();
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
        throw err;
    }
    let teacherName = teacherUid;
    try {
        const teacherRef = db.doc(`teachers/${teacherUid}`);
        const teacherSnap = await teacherRef.get();
        if (teacherSnap.exists) {
            teacherName = teacherSnap.data()?.name || teacherUid;
        }

        const studentsRef = db.collection(`teachers/${teacherUid}/students`);
        const studentsSnapshot = await studentsRef.get();

        if (studentsSnapshot.empty) {
            if (initiatedBy !== 'cron') {
                await logDailyResetEvent({ status: 'Success', message: `Manual Reset (Wheel) by ${teacherName}: No students found to reset.` });
            }
            return { success: true, message: 'No students found to reset.' };
        }

        const batch = db.batch();
        studentsSnapshot.forEach(studentDoc => {
            batch.update(studentDoc.ref, {
                dailyWheelSpins: 0
            });
        });

        await batch.commit();
        
        if (initiatedBy !== 'cron') {
            await logDailyResetEvent({ status: 'Success', message: `Manual Reset (Wheel) by ${teacherName}: Successfully reset for ${studentsSnapshot.size} students.` });
        }
        return { success: true, message: 'All student Fortune\'s Wheel spins have been reset.' };
    } catch (error: any) {
        console.error("Error resetting wheel spins:", error);
        if (error.message?.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
         if (initiatedBy !== 'cron') {
            await logDailyResetEvent({ status: 'Failure', message: `Manual Reset (Wheel) by ${teacherName} failed: ${error.message}` });
        }
        return { success: false, error: error.message || 'Failed to reset wheel spins.' };
    }
}


export async function resetAllPatrolCounts(teacherUid: string, initiatedBy: 'teacher' | 'cron' = 'teacher'): Promise<ActionResponse> {
    if (!teacherUid) {
        return { success: false, error: 'Teacher UID is required.' };
    }
    let db;
    try {
        db = getAdminDb();
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
        throw err;
    }
    let teacherName = teacherUid;
    try {
         const teacherRef = db.doc(`teachers/${teacherUid}`);
        const teacherSnap = await teacherRef.get();
        if (teacherSnap.exists) {
            teacherName = teacherSnap.data()?.name || teacherUid;
        }

        const studentsRef = db.collection(`teachers/${teacherUid}/students`);
        const studentsSnapshot = await studentsRef.get();

        if (studentsSnapshot.empty) {
            if (initiatedBy !== 'cron') {
                await logDailyResetEvent({ status: 'Success', message: `Manual Reset (Patrols) by ${teacherName}: No students found to reset.` });
            }
            return { success: true, message: 'No students found to reset.' };
        }

        const batch = db.batch();
        studentsSnapshot.forEach(studentDoc => {
            batch.update(studentDoc.ref, { 
                dailyPatrols: 0
            });
        });
        
        await batch.commit();

        if (initiatedBy !== 'cron') {
            await logDailyResetEvent({ status: 'Success', message: `Manual Reset (Patrols) by ${teacherName}: Successfully reset for ${studentsSnapshot.size} students.` });
        }
        return { success: true, message: 'All student Daily Patrol counts have been reset.' };
    } catch (error: any) {
        console.error("Error resetting patrol counts:", error);
        if (error.message?.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
        if (initiatedBy !== 'cron') {
            await logDailyResetEvent({ status: 'Failure', message: `Manual Reset (Patrols) by ${teacherName} failed: ${error.message}` });
        }
        return { success: false, error: error.message || 'Failed to reset patrol counts.' };
    }
}

export async function resetAllChapterCompletions(teacherUid: string, initiatedBy: 'teacher' | 'cron' = 'teacher'): Promise<ActionResponse> {
    if (!teacherUid) {
        return { success: false, error: 'Teacher UID is required.' };
    }
    let db;
    try {
        db = getAdminDb();
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
        throw err;
    }
    let teacherName = teacherUid;
    try {
        const teacherRef = db.doc(`teachers/${teacherUid}`);
        const teacherSnap = await teacherRef.get();
        if (teacherSnap.exists) {
            teacherName = teacherSnap.data()?.name || teacherUid;
        }

        const studentsRef = db.collection(`teachers/${teacherUid}/students`);
        const studentsSnapshot = await studentsRef.get();

        if (studentsSnapshot.empty) {
            if (initiatedBy !== 'cron') {
                await logDailyResetEvent({ status: 'Success', message: `Manual Reset (Chapters) by ${teacherName}: No students found to reset.` });
            }
            return { success: true, message: 'No students found to reset.' };
        }

        const batch = db.batch();
        studentsSnapshot.forEach(studentDoc => {
            batch.update(studentDoc.ref, { 
                dailyChaptersCompleted: 0
            });
        });
        
        await batch.commit();

        if (initiatedBy !== 'cron') {
            await logDailyResetEvent({ status: 'Success', message: `Manual Reset (Chapters) by ${teacherName}: Successfully reset for ${studentsSnapshot.size} students.` });
        }
        return { success: true, message: 'All student chapter completion daily counts have been reset.' };
    } catch (error: any) {
        console.error("Error resetting chapter completions:", error);
        if (error.message?.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
         if (initiatedBy !== 'cron') {
            await logDailyResetEvent({ status: 'Failure', message: `Manual Reset (Chapters) by ${teacherName} failed: ${error.message}` });
        }
        return { success: false, error: error.message || 'Failed to reset chapter completions.' };
    }
}


export async function resetAllDailies(teacherUid: string): Promise<ActionResponse> {
    if (!teacherUid) {
        return { success: false, error: 'Teacher UID is required.' };
    }
    let db;
    try {
        db = getAdminDb();
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
        throw err;
    }
    let teacherName = teacherUid;
    try {
        const teacherRef = db.doc(`teachers/${teacherUid}`);
        const teacherSnap = await teacherRef.get();
        if (teacherSnap.exists) {
            teacherName = teacherSnap.data()?.name || teacherUid;
        }
    } catch(e) {
        // Ignore, just use UID if name fetch fails
    }

    // Log the manual initiation
    await logDailyResetEvent({ status: 'Success', message: `Manual "Reset All Dailies" initiated by ${teacherName}.` });

    try {
        const results = await Promise.all([
            resetAllDuelStatuses(teacherUid, 'teacher'),
            resetAllDailyTrainings(teacherUid, 'teacher'),
            resetAllWheelSpins(teacherUid, 'teacher'),
            resetAllPatrolCounts(teacherUid, 'teacher'),
            resetAllChapterCompletions(teacherUid, 'teacher'),
        ]);

        const failedResult = results.find(r => !r.success);
        if (failedResult) {
            throw new Error(failedResult.error || 'One or more reset operations failed.');
        }
        
        return { success: true, message: 'All daily activities have been successfully reset for all students.' };

    } catch (error: any) {
        console.error("Error resetting all dailies:", error);
        if (error.message?.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
        await logDailyResetEvent({ status: 'Failure', message: `Manual "Reset All Dailies" for ${teacherName} failed: ${error.message}` });
        return { success: false, error: error.message || 'An unexpected error occurred while resetting activities.' };
    }
}

    