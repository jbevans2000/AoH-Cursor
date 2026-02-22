
'use server';

import { collection, doc, runTransaction, getDoc, serverTimestamp, getDocs, where, query, addDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { QuestHub, Chapter, LibraryHub, PendingLibraryHubSubmission } from '@/lib/quests';
import type { ActionResponse } from '@/lib/action-response';
import { getMasterAdminUid } from '@/lib/master-admin';

interface ApproveSubmissionInput {
  submissionId: string;
}

export async function approveHubSubmission(input: ApproveSubmissionInput): Promise<ActionResponse> {
  const { submissionId } = input;
  if (!submissionId) {
    return { success: false, error: "Submission ID is required." };
  }

  try {
    return await runTransaction(db, async (transaction) => {
      const pendingHubRef = doc(db, 'pending_library_hubs', submissionId);
      const pendingHubSnap = await transaction.get(pendingHubRef);

      if (!pendingHubSnap.exists()) {
        throw new Error("This submission does not exist or has already been processed.");
      }
      
      const submissionData = pendingHubSnap.data() as PendingLibraryHubSubmission;
      
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { chapters, status, submittedAt, ...libraryHubData } = submissionData;

      // 1. Create the final LibraryHub document
      const newLibraryHubRef = doc(collection(db, 'library_hubs'));
      transaction.set(newLibraryHubRef, {
        ...libraryHubData,
        importCount: 0,
        createdAt: serverTimestamp(),
      });
      
      // 2. Create the associated LibraryChapter documents
      for (const chapterData of chapters) {
        const newChapterRef = doc(collection(db, 'library_chapters'));

        // Destructure to remove irrelevant IDs and capture the original ID
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { id, hubId, ...restOfChapterData } = chapterData;

        transaction.set(newChapterRef, {
            ...restOfChapterData,
            libraryHubId: newLibraryHubRef.id,
            originalChapterId: id, // Use the destructured 'id' here
            originalTeacherId: submissionData.originalTeacherId,
            createdAt: serverTimestamp(),
        });
      }
      
      // 3. Delete the original pending submission
      transaction.delete(pendingHubRef);
      
      return { success: true, message: `Hub "${submissionData.name}" has been approved and added to the Royal Library.` };
    });
  } catch (error: any) {
    console.error("Error approving hub submission:", error);
    return { success: false, error: error.message || "An unknown error occurred during approval." };
  }
}

interface RejectSubmissionInput {
    submissionId: string;
    feedbackMessage?: string;
}

export async function rejectHubSubmission(input: RejectSubmissionInput): Promise<ActionResponse> {
    const { submissionId, feedbackMessage } = input;
    if (!submissionId) {
        return { success: false, error: "Submission ID is required." };
    }

    try {
        const pendingHubRef = doc(db, 'pending_library_hubs', submissionId);
        const pendingHubSnap = await getDoc(pendingHubRef);

        if (!pendingHubSnap.exists()) {
            throw new Error("Submission not found.");
        }
        
        const submissionData = pendingHubSnap.data();

        // If there's feedback, send a message to the teacher
        if (feedbackMessage && submissionData.originalTeacherId) {
            const masterAdminUid = getMasterAdminUid();
            const adminMessageRef = doc(collection(db, 'admins', masterAdminUid, 'teacherMessages', submissionData.originalTeacherId, 'conversation'));
            const teacherRef = doc(db, 'teachers', submissionData.originalTeacherId);

            const batch = writeBatch(db);
            batch.set(adminMessageRef, {
                text: `Regarding your Royal Library submission for "${submissionData.name}":\n\n${feedbackMessage}`,
                sender: 'admin',
                timestamp: serverTimestamp(),
                isRead: false,
            });
            batch.update(teacherRef, { hasUnreadAdminMessages: true });
            await batch.commit();
        }

        // Delete the pending submission
        await deleteDoc(pendingHubRef);

        return { success: true, message: 'Submission has been rejected.' };

    } catch (error: any) {
        console.error("Error rejecting submission:", error);
        return { success: false, error: error.message || "An unknown error occurred during rejection." };
    }
}
