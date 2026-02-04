
import { doc, updateDoc, getDoc, collection, addDoc, deleteDoc, query, where, writeBatch, getDocs, runTransaction, increment } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { PatrolSettings, PatrolQuestion, PatrolSection } from '@/lib/patrols';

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
    if (!teacherUid || !question.sectionId) return { success: false, error: 'User not authenticated or sectionId missing.' };
    try {
        await runTransaction(db, async (transaction) => {
            const sectionRef = doc(db, 'teachers', teacherUid, 'patrolSections', question.sectionId);
            const questionRef = doc(collection(db, 'teachers', teacherUid, 'patrolQuestions'));

            transaction.set(questionRef, question);
            transaction.update(sectionRef, { questionCount: increment(1) });
        });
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

export async function deletePatrolQuestion(teacherUid: string, questionId: string, sectionId: string): Promise<ActionResponse> {
     if (!teacherUid) return { success: false, error: 'User not authenticated.' };
    try {
        await runTransaction(db, async (transaction) => {
            const sectionRef = doc(db, 'teachers', teacherUid, 'patrolSections', sectionId);
            const questionRef = doc(db, 'teachers', teacherUid, 'patrolQuestions', questionId);

            transaction.delete(questionRef);
            transaction.update(sectionRef, { questionCount: increment(-1) });
        });
        return { success: true, message: "Question deleted." };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
}

// === SECTION MANAGEMENT ===

export async function createPatrolSection(teacherUid: string, name: string, difficulty: PatrolSection['difficulty'], guildId: string): Promise<ActionResponse> {
    if (!teacherUid || !name.trim() || !guildId) {
        return { success: false, error: 'Invalid input.' };
    }
    try {
        await addDoc(collection(db, 'teachers', teacherUid, 'patrolSections'), {
            name,
            difficulty,
            guildId,
            questionCount: 0,
            isActive: false,
        });
        return { success: true };
    } catch (error: any) {
        return { success: false, error: error.message || 'Failed to create section.' };
    }
}

export async function updatePatrolSection(teacherUid: string, sectionId: string, name: string): Promise<ActionResponse> {
    if (!teacherUid || !sectionId || !name.trim()) {
        return { success: false, error: 'Invalid input.' };
    }
    try {
        await updateDoc(doc(db, 'teachers', teacherUid, 'patrolSections', sectionId), { name });
        return { success: true };
    } catch (error: any) {
        return { success: false, error: error.message || 'Failed to update section.' };
    }
}

export async function deletePatrolSection(teacherUid: string, sectionId: string): Promise<ActionResponse> {
    if (!teacherUid || !sectionId) {
        return { success: false, error: 'Invalid input.' };
    }
    try {
        const batch = writeBatch(db);
        const sectionRef = doc(db, 'teachers', teacherUid, 'patrolSections', sectionId);
        
        const questionsQuery = query(collection(db, 'teachers', teacherUid, 'patrolQuestions'), where('sectionId', '==', sectionId));
        const questionsSnapshot = await getDocs(questionsQuery);
        questionsSnapshot.forEach(doc => batch.delete(doc.ref));

        batch.delete(sectionRef);
        await batch.commit();

        return { success: true };
    } catch (error: any) {
        return { success: false, error: error.message || 'Failed to delete section.' };
    }
}


export async function togglePatrolSectionActive(teacherUid: string, sectionId: string, isActive: boolean): Promise<ActionResponse> {
    if (!teacherUid || !sectionId) {
        return { success: false, error: 'Invalid input.' };
    }
    try {
        await updateDoc(doc(db, 'teachers', teacherUid, 'patrolSections', sectionId), { isActive });
        return { success: true };
    } catch (error: any) {
        return { success: false, error: error.message || 'Failed to update section state.' };
    }
}
