
'use server';

import { collection, getDocs, writeBatch, doc, deleteDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface ActionResponse {
    success: boolean;
    error?: string;
    message?: string;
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
            return { success: true, message: 'Forum is already empty.' };
        }

        // Delete all topics and their replies subcollections
        for (const topicDoc of topicsSnapshot.docs) {
            const repliesRef = collection(topicDoc.ref, 'replies');
            const repliesSnapshot = await getDocs(repliesRef);
            repliesSnapshot.forEach(replyDoc => batch.delete(replyDoc.ref));
            batch.delete(topicDoc.ref);
        }

        await batch.commit();
        return { success: true, message: 'All forum topics and replies have been cleared.' };

    } catch (error: any) {
        console.error("Error clearing all forum topics:", error);
        return { success: false, error: error.message || 'An unexpected error occurred while clearing the forum.' };
    }
}

export async function deleteForumTopic({ teacherUid, topicId }: { teacherUid: string, topicId: string }): Promise<ActionResponse> {
    if (!teacherUid || !topicId) {
        return { success: false, error: 'Teacher and Topic IDs are required.' };
    }

    try {
        const batch = writeBatch(db);
        const topicRef = doc(db, 'teachers', teacherUid, 'forumTopics', topicId);
        
        const repliesRef = collection(topicRef, 'replies');
        const repliesSnapshot = await getDocs(repliesRef);
        repliesSnapshot.forEach(replyDoc => batch.delete(replyDoc.ref));
        
        batch.delete(topicRef);

        await batch.commit();
        return { success: true };
    } catch (error: any) {
        console.error("Error deleting forum topic:", error);
        return { success: false, error: 'Failed to delete the topic.' };
    }
}


export async function updateForumTopic({ teacherUid, topicId, title, content }: { teacherUid: string, topicId: string, title: string, content: string }): Promise<ActionResponse> {
    if (!teacherUid || !topicId || !title.trim()) {
        return { success: false, error: 'Missing required information.' };
    }

    try {
        const topicRef = doc(db, 'teachers', teacherUid, 'forumTopics', topicId);
        await updateDoc(topicRef, {
            title,
            content,
        });
        return { success: true, message: 'Topic updated successfully.' };
    } catch (error: any) {
        console.error("Error updating topic:", error);
        return { success: false, error: error.message || 'Could not update the topic.' };
    }
}
