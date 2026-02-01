
'use server';

import { collection, doc, addDoc, getDocs, writeBatch, query, where, serverTimestamp, getDoc, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { QuestHub, Chapter, LibraryHub, LibraryChapter, PendingLibraryHubSubmission } from '@/lib/quests';
import { v4 as uuidv4 } from 'uuid';

interface ShareHubsInput {
    teacherUid: string;
    hubIds: string[];
    subject: string;
    gradeLevels: string[];
    tags: string[];
    sagaType: 'standalone' | 'ongoing';
    description: string;
    sagaName?: string;
    contentToShare: 'both' | 'story' | 'lesson';
}

interface ShareHubsResponse {
    success: boolean;
    sharedCount?: number;
    error?: string;
}

export async function shareHubsToLibrary(input: ShareHubsInput): Promise<ShareHubsResponse> {
    const { teacherUid, hubIds, subject, gradeLevels, tags, sagaType, description, sagaName, contentToShare } = input;
    if (!teacherUid || hubIds.length === 0) {
        return { success: false, error: "Invalid input." };
    }
    
    let sharedCount = 0;

    try {
        const batch = writeBatch(db);
        const teacherRef = doc(db, 'teachers', teacherUid);
        const teacherSnap = await getDoc(teacherRef);
        const teacherData = teacherSnap.exists() ? teacherSnap.data() : null;
        const teacherName = teacherData?.name || 'Anonymous Teacher';
        const teacherAvatar = teacherData?.avatarUrl || '';

        for (const hubId of hubIds) {
            const hubRef = doc(db, 'teachers', teacherUid, 'questHubs', hubId);
            const hubSnap = await getDoc(hubRef);
            if (!hubSnap.exists()) continue;

            const hubData = hubSnap.data() as QuestHub;

            // 1. Create Pending Library Hub document
            const newLibraryHubRef = doc(collection(db, 'pending_library_hubs'));
            const pendingHubData: Omit<PendingLibraryHubSubmission, 'id'> = {
                originalHubId: hubId,
                originalTeacherId: teacherUid,
                originalTeacherName: teacherName,
                originalTeacherAvatarUrl: teacherAvatar,
                name: hubData.name,
                worldMapUrl: hubData.worldMapUrl,
                coordinates: hubData.coordinates,
                hubOrder: hubData.hubOrder,
                hubType: hubData.hubType || 'standard',
                storySummary: hubData.storySummary || '',
                subject,
                gradeLevels,
                tags,
                sagaType,
                sagaName: sagaType === 'ongoing' ? sagaName : '',
                description,
                status: 'pending',
                submittedAt: serverTimestamp(),
                // Store chapter content within the pending hub doc
                chapters: [] as any[],
            };

            // 2. Find and copy all chapters for this hub
            const chaptersQuery = query(collection(db, 'teachers', teacherUid, 'chapters'), where('hubId', '==', hubId));
            const chaptersSnapshot = await getDocs(chaptersQuery);

            const chapters = chaptersSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Chapter));
            // Sort chapters by chapterNumber before adding them
            chapters.sort((a, b) => a.chapterNumber - b.chapterNumber);

            for (const chapterData of chapters) {
                let contentToSave = { ...chapterData };

                if (contentToShare === 'story') {
                    contentToSave.lessonParts = [{ id: uuidv4(), content: '<p><em>Lesson Not Shared by Creator.</em></p>' }];
                } else if (contentToShare === 'lesson') {
                    contentToSave.storyContent = '<p><em>Story Not Shared by Creator.</em></p>';
                    contentToSave.storyAdditionalContent = '';
                    contentToSave.videoUrl = '';
                }

                pendingHubData.chapters.push(contentToSave);
            }
            
            batch.set(newLibraryHubRef, pendingHubData);
            sharedCount++;
        }
        
        await batch.commit();

        return { success: true, sharedCount };

    } catch (error: any) {
        console.error("Error submitting hubs for review:", error);
        return { success: false, error: error.message || "An unknown error occurred while sharing." };
    }
}


interface UnshareHubInput {
    teacherUid: string;
    hubId: string; // This is the ID of the document in `library_hubs`
}

interface UnshareHubResponse {
    success: boolean;
    error?: string;
}

export async function unshareHubFromLibrary(input: UnshareHubInput): Promise<UnshareHubResponse> {
    const { teacherUid, hubId } = input;
    if (!teacherUid || !hubId) {
        return { success: false, error: "Invalid input provided." };
    }
    
    try {
        const hubRef = doc(db, 'library_hubs', hubId);
        const hubSnap = await getDoc(hubRef);

        if (!hubSnap.exists()) {
            return { success: false, error: "The shared hub could not be found." };
        }

        const hubData = hubSnap.data() as LibraryHub;
        if (hubData.originalTeacherId !== teacherUid) {
            // Admins should be able to delete too, add that logic if needed
            return { success: false, error: "You are not authorized to delete this hub." };
        }

        await deleteDoc(hubRef);

        return { success: true };

    } catch (error: any) {
        console.error("Error unsharing hub from library:", error);
        return { success: false, error: error.message || "Could not remove the hub from the library." };
    }
}
