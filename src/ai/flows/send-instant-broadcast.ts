
'use server';

import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface BroadcastInput {
    teacherUid: string;
    message: string;
    targetCompanyIds: string[]; // Can contain 'all' or specific company IDs
    guildId: string;
}

interface ActionResponse {
    success: boolean;
    error?: string;
}

export async function sendInstantBroadcast(input: BroadcastInput): Promise<ActionResponse> {
    const { teacherUid, message, targetCompanyIds, guildId } = input;

    if (!teacherUid || !message.trim() || !targetCompanyIds.length || !guildId) {
        return { success: false, error: 'Invalid input data.' };
    }

    try {
        const broadcastRef = collection(db, 'teachers', teacherUid, 'instantBroadcasts');

        await addDoc(broadcastRef, {
            message,
            targetCompanyIds,
            guildId,
            sentAt: serverTimestamp(),
            seenBy: [], // This can be used later to track who has seen it
        });
        
        return { success: true };
    } catch (error: any) {
        console.error("Error sending instant broadcast: ", error);
        return { success: false, error: error.message || 'Failed to send broadcast.' };
    }
}
