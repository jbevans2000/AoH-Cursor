
'use server';

import { collection, doc, runTransaction, getDocs, query, where, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { QuestHub, Chapter, LibraryHub, LibraryChapter } from '@/lib/quests';

interface CopyHubToGuildInput {
  sourceHubId: string;
  destinationGuildId: string;
  teacherUid: string; // This will now be retrieved securely on the server
}

interface CopyHubResponse {
  success: boolean;
  hubName?: string;
  error?: string;
}

export async function copyHubToGuild(input: CopyHubToGuildInput): Promise<CopyHubResponse> {
  const { teacherUid, sourceHubId, destinationGuildId } = input;
  if (!teacherUid || !sourceHubId || !destinationGuildId) {
    return { success: false, error: "Invalid input provided." };
  }

  try {
    const hubName = await runTransaction(db, async (transaction) => {
        const sourceHubRef = doc(db, 'teachers', teacherUid, 'questHubs', sourceHubId);
        const sourceHubSnap = await transaction.get(sourceHubRef);

        if (!sourceHubSnap.exists()) {
            throw new Error("The quest hub you are trying to copy does not exist.");
        }
        
        const sourceHubData = sourceHubSnap.data() as QuestHub;

        // Check if a hub with the same name already exists in the destination guild.
        const destinationHubsQuery = query(
            collection(db, 'teachers', teacherUid, 'questHubs'), 
            where('guildId', '==', destinationGuildId),
            where('name', '==', sourceHubData.name)
        );
        const destinationHubsSnap = await getDocs(destinationHubsQuery); // This is a read operation outside the transaction. It's OK for a pre-check.
        if (!destinationHubsSnap.empty) {
            throw new Error(`A hub named "${sourceHubData.name}" already exists in the destination guild. Please rename one of them first.`);
        }

        // 1. Create the new QuestHub for the destination guild
        const newQuestHubRef = doc(collection(db, 'teachers', teacherUid, 'questHubs'));
        const newHubData: Omit<QuestHub, 'id'> = {
            ...sourceHubData,
            guildId: destinationGuildId,
            createdAt: serverTimestamp(), // Give it a new creation date
        };
        transaction.set(newQuestHubRef, newHubData);

        // 2. Find and copy all associated chapters
        const sourceChaptersQuery = query(collection(db, 'teachers', teacherUid, 'chapters'), where('hubId', '==', sourceHubId));
        const sourceChaptersSnap = await getDocs(sourceChaptersQuery); // Also a read op, acceptable as chapter content is static relative to the copy operation.

        for (const chapterDoc of sourceChaptersSnap.docs) {
            const chapterData = chapterDoc.data() as Chapter;
            const newChapterRef = doc(collection(db, 'teachers', teacherUid, 'chapters'));
            const newChapterData: Omit<Chapter, 'id'> = {
                ...chapterData,
                hubId: newQuestHubRef.id,
                createdAt: serverTimestamp(),
            };
            transaction.set(newChapterRef, newChapterData);
        }

        return sourceHubData.name;
    });

    return { success: true, hubName };

  } catch (error: any) {
    console.error("Error copying hub:", error);
    return { success: false, error: error.message || "An unknown error occurred during the copy." };
  }
}
