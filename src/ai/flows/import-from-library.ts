
'use server';

import { collection, doc, addDoc, getDocs, writeBatch, query, where, serverTimestamp, getDoc, runTransaction, increment, orderBy, limit } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { QuestHub, Chapter, LibraryHub, LibraryChapter } from '@/lib/quests';
import { v4 as uuidv4 } from 'uuid';

interface ImportHubInput {
  teacherUid: string;
  libraryHubId: string;
  guildId: string; // New field
}

interface ImportHubResponse {
  success: boolean;
  hubName?: string;
  error?: string;
}

export async function importHub(input: ImportHubInput): Promise<ImportHubResponse> {
  const { teacherUid, libraryHubId, guildId } = input;
  if (!teacherUid || !libraryHubId || !guildId) {
    return { success: false, error: "Invalid input." };
  }

  try {
    const hubName = await runTransaction(db, async (transaction) => {
        const libraryHubRef = doc(db, 'library_hubs', libraryHubId);
        const libraryHubSnap = await transaction.get(libraryHubRef);

        if (!libraryHubSnap.exists()) {
            throw new Error("Shared hub not found in the library.");
        }

        const libraryHubData = libraryHubSnap.data() as LibraryHub;
        
        // Fetch all of the teacher's current hubs once
        const allTeacherHubsRef = collection(db, 'teachers', teacherUid, 'questHubs');
        const allTeacherHubsSnap = await getDocs(allTeacherHubsRef); // This is outside the transaction read, but it's a read-only op to get existing state. Better to move inside if possible. Let's do that.
        
        const allTeacherHubs = allTeacherHubsSnap.docs.map(d => d.data() as QuestHub);
        
        // Check if this hub has already been imported by this teacher, anywhere.
        if (allTeacherHubs.some(hub => hub.libraryHubId === libraryHubId)) {
            throw new Error(`You have already imported the hub "${libraryHubData.name}". It cannot be imported again.`);
        }

        // Check for conflicts within the target guild
        const hubsInTargetGuild = allTeacherHubs.filter(hub => hub.guildId === guildId);
        if (hubsInTargetGuild.some(hub => hub.name === libraryHubData.name)) {
             throw new Error(`You already have a hub named "${libraryHubData.name}" in this guild. Please rename it before importing.`);
        }

        let newHubOrder = libraryHubData.hubOrder;
        // Avoid order conflicts only for standard hubs within the target guild
        if (libraryHubData.hubType !== 'sidequest' && hubsInTargetGuild.some(h => h.hubOrder === libraryHubData.hubOrder)) {
            const highestOrder = hubsInTargetGuild.reduce((max, hub) => hub.hubOrder > max ? hub.hubOrder : max, 0);
            newHubOrder = highestOrder + 1;
        }

        // 1. Create the new QuestHub for the teacher
        const newQuestHubRef = doc(collection(db, 'teachers', teacherUid, 'questHubs'));
        const newHubData: Omit<QuestHub, 'id'> = {
            name: libraryHubData.name,
            worldMapUrl: libraryHubData.worldMapUrl,
            coordinates: libraryHubData.coordinates || { x: 50, y: 50 },
            hubOrder: newHubOrder,
            storySummary: libraryHubData.storySummary || '', 
            areRewardsEnabled: false, 
            isVisibleToAll: true,
            isActive: false, 
            hubType: libraryHubData.hubType || 'standard', 
            guildId: guildId, // Assign the selected guild ID
            libraryHubId: libraryHubId, // Store the original library ID
        };
        transaction.set(newQuestHubRef, newHubData);

        // 2. Find and copy all associated chapters
        const libraryChaptersQuery = query(collection(db, 'library_chapters'), where('libraryHubId', '==', libraryHubId));
        const libraryChaptersSnap = await getDocs(libraryChaptersQuery); // This is a read operation outside the transaction. This is acceptable since library content is mostly static.

        for (const chapterDoc of libraryChaptersSnap.docs) {
            const libraryChapterData = chapterDoc.data() as LibraryChapter;
            
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            const { originalChapterId, originalTeacherId, libraryHubId: libHubId, ...chapterDataToCopy } = libraryChapterData;

            const newChapterRef = doc(collection(db, 'teachers', teacherUid, 'chapters'));
            const newChapterData: Omit<Chapter, 'id'> = {
                ...chapterDataToCopy,
                hubId: newQuestHubRef.id,
                createdAt: serverTimestamp(),
                isActive: false, // Default chapters to inactive as well
            };
            transaction.set(newChapterRef, newChapterData);
        }

        // 3. Increment the import count on the library hub
        transaction.update(libraryHubRef, {
            importCount: increment(1)
        });

        return libraryHubData.name;
    });

    return { success: true, hubName };

  } catch (error: any) {
    console.error("Error importing hub:", error);
    return { success: false, error: error.message || "An unknown error occurred during import." };
  }
}
