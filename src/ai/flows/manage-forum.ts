
'use server';

import { collection, getDocs, writeBatch } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface ActionResponse {
    success: boolean;
    error?: string;
}

export async function clearAllForumTopics({ teacherUid }: { teacherUid: string }): Promise<ActionResponse> {
    if (!teacherUid) {
        return { success: false, error: 'Teacher UID is required.' };
    }

    try {
        const batch = writeBatch(db);
        const topicsRef = collection(db, 'teachers', teacherUid, 'forumTopics');
        const topicsSnapshot = await getDocs(topicsRef);

        if (topicsSnapshot.empty) {
            return { success: true };
        }

        // Delete all topics and their replies subcollections
        for (const topicDoc of topicsSnapshot.docs) {
            const repliesRef = collection(topicDoc.ref, 'replies');
            const repliesSnapshot = await getDocs(repliesRef);
            repliesSnapshot.forEach(replyDoc => batch.delete(replyDoc.ref));
            batch.delete(topicDoc.ref);
        }

        await batch.commit();
        return { success: true };

    } catch (error: any) {
        console.error("Error clearing all forum topics:", error);
        return { success: false, error: error.message || 'An unexpected error occurred while clearing the forum.' };
    }
}
