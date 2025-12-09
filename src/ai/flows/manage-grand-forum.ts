
'use server';

import { collection, doc, deleteDoc, writeBatch, getDocs, runTransaction, increment } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface ActionResponse {
  success: boolean;
  message?: string;
  error?: string;
}

export async function deleteGrandForumTopic(topicId: string): Promise<ActionResponse> {
  if (!topicId) {
    return { success: false, error: 'Topic ID is required.' };
  }
  try {
    const topicRef = doc(db, 'grand_forum_topics', topicId);
    const repliesRef = collection(topicRef, 'replies');
    
    // Delete all replies in a batch
    const repliesSnapshot = await getDocs(repliesRef);
    const batch = writeBatch(db);
    repliesSnapshot.forEach(doc => {
      batch.delete(doc.ref);
    });
    
    // Delete the topic itself
    batch.delete(topicRef);
    
    await batch.commit();
    
    return { success: true, message: 'Topic and all replies have been deleted.' };
  } catch (error: any) {
    console.error("Error deleting grand forum topic:", error);
    return { success: false, error: 'Failed to delete the topic.' };
  }
}

export async function deleteGrandForumReply(topicId: string, replyId: string): Promise<ActionResponse> {
    if (!topicId || !replyId) {
        return { success: false, error: 'Topic ID and Reply ID are required.' };
    }
    try {
        await runTransaction(db, async (transaction) => {
            const topicRef = doc(db, 'grand_forum_topics', topicId);
            const replyRef = doc(db, 'grand_forum_topics', topicId, 'replies', replyId);

            // Decrement reply count on topic
            transaction.update(topicRef, { replyCount: increment(-1) });
            // Delete the reply
            transaction.delete(replyRef);
        });
        return { success: true, message: 'Reply deleted.' };
    } catch (error: any) {
        console.error("Error deleting grand forum reply:", error);
        return { success: false, error: 'Failed to delete reply.' };
    }
}
