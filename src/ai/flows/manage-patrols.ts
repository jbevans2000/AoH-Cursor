
import { doc, updateDoc, getDoc, collection, addDoc, deleteDoc, query, where, writeBatch, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { PatrolSettings, PatrolQuestion } from '@/lib/patrols';

interface ActionResponse {
  success: boolean;
  message?: string;
  error?: string;
}

export async function getPatrolSettings(teacherUid: string): Promise<PatrolSettings> {
    const teacherRef = doc(db, 'teachers', teacherUid);
    const teacherSnap = await getDoc(teacherRef);
    if (teacherSnap.exists()) {
        const data = teacherSnap.data();
        // Provide default values for all nested properties to avoid runtime errors
        const settings = data.patrolSettings || {};
        return {
            isPatrolsEnabled: settings.isPatrolsEnabled ?? true,
            dailyPatrolLimit: settings.dailyPatrolLimit ?? 5,
            rewards: {
                meadows: { xp: settings.rewards?.meadows?.xp ?? 10, gold: settings.rewards?.meadows?.gold ?? 5 },
                badlands: { xp: settings.rewards?.badlands?.xp ?? 25, gold: settings.rewards?.badlands?.gold ?? 15 },
                mountains: { xp: settings.rewards?.mountains?.xp ?? 50, gold: settings.rewards?.mountains?.gold ?? 25 },
            },
            music: {
                meadows: settings.music?.meadows || '',
                badlands: settings.music?.badlands || '',
                mountains: settings.music?.mountains || '',
            },
            aiGradingSensitivity: settings.aiGradingSensitivity ?? 'Standard',
            loot: {
                dropChance: settings.loot?.dropChance ?? 10,
                goldBonusMin: settings.loot?.goldBonusMin ?? 5,
                goldBonusMax: settings.loot?.goldBonusMax ?? 20,
                xpBonusMin: settings.loot?.xpBonusMin ?? 5,
                xpBonusMax: settings.loot?.xpBonusMax ?? 20,
            },
            scoreBonuses: {
                isEnabled: settings.scoreBonuses?.isEnabled ?? false,
                bonus60to70: settings.scoreBonuses?.bonus60to70 ?? 0,
                bonus70to80: settings.scoreBonuses?.bonus70to80 ?? 0,
                bonus80to90: settings.scoreBonuses?.bonus80to90 ?? 0,
                bonus90to99: settings.scoreBonuses?.bonus90to99 ?? 0,
                bonus100: settings.scoreBonuses?.bonus100 ?? 0,
            }
        };
    }
    // Return a full default object if the teacher doc doesn't exist
    return { 
        isPatrolsEnabled: true,
        dailyPatrolLimit: 5,
        rewards: { meadows: { xp: 10, gold: 5 }, badlands: { xp: 25, gold: 15 }, mountains: { xp: 50, gold: 25 } },
        music: {
            meadows: '',
            badlands: '',
            mountains: '',
        },
        aiGradingSensitivity: 'Standard',
        loot: { dropChance: 10, goldBonusMin: 5, goldBonusMax: 20, xpBonusMin: 5, xpBonusMax: 20 },
        scoreBonuses: { isEnabled: false, bonus60to70: 0, bonus70to80: 0, bonus80to90: 0, bonus90to99: 0, bonus100: 0 },
    };
}

export async function updatePatrolSettings(teacherUid: string, settings: Partial<PatrolSettings>): Promise<ActionResponse> {
    if (!teacherUid) return { success: false, error: 'User not authenticated.' };
    
    try {
        const teacherRef = doc(db, 'teachers', teacherUid);
        // Use dot notation to safely update nested properties
        const updates: { [key: string]: any } = {};
        for (const [key, value] of Object.entries(settings)) {
            updates[`patrolSettings.${key}`] = value;
        }
        await updateDoc(teacherRef, updates);
        return { success: true, message: 'Patrol settings updated.' };
    } catch (error: any) {
        return { success: false, error: error.message || 'Failed to update settings.' };
    }
}

export async function addPatrolQuestion(teacherUid: string, question: Omit<PatrolQuestion, 'id'>): Promise<ActionResponse> {
    if (!teacherUid) return { success: false, error: 'User not authenticated.' };
    try {
        await addDoc(collection(db, 'teachers', teacherUid, 'patrolQuestions'), question);
        return { success: true, message: "Question added." };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}

export async function updatePatrolQuestion(teacherUid: string, question: PatrolQuestion): Promise<ActionResponse> {
    if (!teacherUid) return { success: false, error: 'User not authenticated.' };
    try {
        const { id, ...data } = question;
        await updateDoc(doc(db, 'teachers', teacherUid, 'patrolQuestions', id), data);
        return { success: true, message: "Question updated." };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}

export async function deletePatrolQuestion(teacherUid: string, questionId: string): Promise<ActionResponse> {
     if (!teacherUid) return { success: false, error: 'User not authenticated.' };
    try {
        await deleteDoc(doc(db, 'teachers', teacherUid, 'patrolQuestions', questionId));
        return { success: true, message: "Question deleted." };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}

export async function deleteAllPatrolQuestions(teacherUid: string): Promise<ActionResponse> {
    if (!teacherUid) return { success: false, error: 'User not authenticated.' };
    try {
        const questionsRef = collection(db, 'teachers', teacherUid, 'patrolQuestions');
        const snapshot = await getDocs(questionsRef);
        if (snapshot.empty) return { success: true, message: 'Question bank is already empty.' };
        
        const batch = writeBatch(db);
        snapshot.docs.forEach(doc => batch.delete(doc.ref));
        await batch.commit();

        return { success: true, message: 'All patrol questions have been deleted.' };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}

export async function deletePatrolQuestionsByDifficulty(teacherUid: string, difficulty: 'Meadows' | 'Badlands' | 'Mountains'): Promise<ActionResponse> {
    if (!teacherUid) return { success: false, error: 'User not authenticated.' };
    try {
        const questionsRef = collection(db, 'teachers', teacherUid, 'patrolQuestions');
        const q = query(questionsRef, where('difficulty', '==', difficulty));
        const snapshot = await getDocs(q);
        
        if (snapshot.empty) return { success: true, message: `No questions to delete for ${difficulty}.` };

        const batch = writeBatch(db);
        snapshot.docs.forEach(doc => batch.delete(doc.ref));
        await batch.commit();

        return { success: true, message: `All ${difficulty} questions have been deleted.` };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}

    
