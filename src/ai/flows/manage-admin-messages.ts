
'use server';

import { collection, addDoc, writeBatch, serverTimestamp, doc, updateDoc, getDocs, query, where, setDoc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { ActionResponse } from '@/lib/action-response';

interface SendMessageToTeacherInput {
  adminUid: string;
  teacherUid: string;
  message: string;
  imageUrl?: string;
}

export async function sendMessageToTeacherFromAdmin(input: SendMessageToTeacherInput): Promise<ActionResponse> {
  const { adminUid, teacherUid, message, imageUrl } = input;
  if (!adminUid || !teacherUid || (!message.trim() && !imageUrl)) {
    return { success: false, error: 'Invalid input.' };
  }

  try {
    const batch = writeBatch(db);
    const messageData = {
      text: message,
      imageUrl: imageUrl || null,
      sender: 'admin' as const,
      timestamp: serverTimestamp(),
      isRead: false,
    };

    // Fetch teacher data to get name and class name
    const teacherRef = doc(db, 'teachers', teacherUid);
    const teacherSnap = await getDoc(teacherRef);
    const teacherData = teacherSnap.exists() ? teacherSnap.data() : null;

    // Write to the admin's conversation thread for this teacher
    const adminMessageRef = doc(collection(db, 'admins', adminUid, 'teacherMessages', teacherUid, 'conversation'));
    batch.set(adminMessageRef, messageData);
    
    // Also update the teacher's document to show a notification flag for the admin's UI
    batch.update(teacherRef, { hasUnreadAdminMessages: true });
    
    // Set a document with metadata for the teacher in the admin's collection for easy querying
    const adminTeacherConvoRef = doc(db, 'admins', adminUid, 'teacherMessages', teacherUid);
    batch.set(adminTeacherConvoRef, { 
        lastMessageAt: serverTimestamp(),
        teacherName: teacherData?.name || 'Unknown Teacher',
        className: teacherData?.className || 'Unknown Class',
    }, { merge: true });

    await batch.commit();
    return { success: true };
  } catch (error: any) {
    console.error('Error sending message to teacher:', error);
    return { success: false, error: error.message || 'Failed to send message.' };
  }
}


interface SendMessageToAdminInput {
    teacherUid: string;
    teacherName: string;
    message: string;
    imageUrl?: string;
    adminUid: string; // The specific admin to message, for future-proofing
}

export async function sendMessageToAdmin(input: SendMessageToAdminInput): Promise<ActionResponse> {
    const { teacherUid, teacherName, message, imageUrl, adminUid } = input;
    if (!teacherUid || (!message.trim() && !imageUrl) || !adminUid) {
        return { success: false, error: 'Invalid input.' };
    }

    try {
        const batch = writeBatch(db);
        
        const messageData = {
            text: message,
            imageUrl: imageUrl || null,
            sender: 'teacher' as const,
            senderName: teacherName,
            timestamp: serverTimestamp(),
            isRead: false,
        };

        // Write to the admin's conversation thread for this teacher
        const adminMessageRef = doc(collection(db, 'admins', adminUid, 'teacherMessages', teacherUid, 'conversation'));
        batch.set(adminMessageRef, messageData);

        // Set the global unread flag on the teacher document for the admin's query
        const teacherRef = doc(db, 'teachers', teacherUid);
        batch.update(teacherRef, { hasUnreadAdminMessages: true });
        
        // Update metadata for the conversation
        const adminTeacherConvoRef = doc(db, 'admins', adminUid, 'teacherMessages', teacherUid);
        batch.set(adminTeacherConvoRef, { lastMessageAt: serverTimestamp(), teacherName: teacherName }, { merge: true });

        await batch.commit();

        return { success: true, message: 'Message sent to the Admin!' };
    } catch (error: any) {
        console.error('Error sending message to admin:', error);
        return { success: false, error: error.message || 'Failed to send message.' };
    }
}

interface MarkMessagesAsReadInput {
    adminUid: string;
    teacherId: string;
}

export async function markAdminMessagesAsRead(input: MarkMessagesAsReadInput): Promise<ActionResponse> {
    const { adminUid, teacherId } = input;
    if (!adminUid || !teacherId) return { success: false, error: 'Invalid input.' };

    try {
        const teacherRef = doc(db, 'teachers', teacherId);
        await updateDoc(teacherRef, { hasUnreadAdminMessages: false });
        
        // Mark messages within the admin's subcollection as read
        const messagesRef = collection(db, 'admins', adminUid, 'teacherMessages', teacherId, 'conversation');
        const q = query(messagesRef, where('isRead', '==', false));
        
        const unreadSnapshot = await getDocs(q);
        if (!unreadSnapshot.empty) {
            const batch = writeBatch(db);
            unreadSnapshot.docs.forEach(doc => {
                batch.update(doc.ref, { isRead: true });
            });
            await batch.commit();
        }
        return { success: true };
    } catch (error: any) {
        console.error('Error marking admin messages as read:', error);
        return { success: false, error: error.message || 'Failed to update message status.' };
    }
}

interface MarkAllAdminMessagesInput {
    adminUid: string;
}
export async function markAllAdminMessagesAsRead(input: MarkAllAdminMessagesInput): Promise<ActionResponse> {
    try {
        const teachersRef = collection(db, 'teachers');
        const q = query(teachersRef, where('hasUnreadAdminMessages', '==', true));
        const unreadTeachersSnapshot = await getDocs(q);

        if (unreadTeachersSnapshot.empty) {
            return { success: true, message: "No new messages to mark as read." };
        }

        const batch = writeBatch(db);

        for (const teacherDoc of unreadTeachersSnapshot.docs) {
            // Clear the unread flag on the teacher document
            batch.update(teacherDoc.ref, { hasUnreadAdminMessages: false });

            // Mark all underlying messages from the teacher as read in the admin's collection
            const messagesRef = collection(db, 'admins', input.adminUid, 'teacherMessages', teacherDoc.id, 'conversation');
            const messagesQuery = query(messagesRef, where('isRead', '==', false));
            const messagesSnapshot = await getDocs(messagesQuery);
            messagesSnapshot.forEach(msgDoc => {
                batch.update(msgDoc.ref, { isRead: true });
            });
        }

        await batch.commit();
        return { success: true, message: "All messages marked as read." };
    } catch (error: any) {
        console.error("Error marking all admin messages as read:", error);
        return { success: false, error: error.message || "Failed to update all messages." };
    }
}


interface ClearHistoryInput {
  adminUid: string;
  teacherId: string;
}

export async function clearAdminMessageHistory(input: ClearHistoryInput): Promise<ActionResponse> {
  const { adminUid, teacherId } = input;
  if (!adminUid || !teacherId) {
    return { success: false, error: 'Invalid input provided.' };
  }

  try {
    const messagesRef = collection(db, 'admins', adminUid, 'teacherMessages', teacherId, 'conversation');
    const messagesSnapshot = await getDocs(messagesRef);

    if (messagesSnapshot.empty) {
      return { success: true, message: 'No messages to clear.' };
    }

    const batch = writeBatch(db);
    messagesSnapshot.forEach(doc => {
      batch.delete(doc.ref);
    });

    await batch.commit();
    return { success: true, message: 'Message history cleared.' };
  } catch (error: any) {
    console.error('Error clearing message history:', error);
    return { success: false, error: 'An unexpected error occurred while clearing the history.' };
  }
}
