
'use server';

import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';

/**
 * Updates a user's online status and location.
 * For 'offline' status, it uses `navigator.sendBeacon` if available to ensure the
 * request is sent even if the page is unloading. For 'online', it uses a standard
 * Firestore set operation.
 *
 * @param teacherUid The UID of the teacher for the class.
 * @param studentUid The UID of the student whose status is being updated.
 * @param location The student's current location or 'offline'.
 */
export async function updatePresence(
    teacherUid: string, 
    studentUid: string,
    location: string // e.g., 'Dashboard', 'In the Guild Hall', 'offline'
): Promise<void> {
    if (!teacherUid || !studentUid) {
        console.error("Failed to update presence: teacherUid or studentUid is missing.");
        return;
    }

    const isOffline = location === 'offline';
    
    const payload = {
        state: isOffline ? 'offline' : 'online',
        location: isOffline ? 'Offline' : location,
    };

    // For 'offline' on page unload, beacon is more reliable.
    if (isOffline && typeof navigator !== 'undefined' && navigator.sendBeacon) {
        const url = '/api/presence';
        // The beacon needs the full payload including identifiers
        const data = JSON.stringify({ teacherUid, studentUid, ...payload });
        const blob = new Blob([data], { type: 'application/json' });
        navigator.sendBeacon(url, blob);
        return;
    }

    // For 'online' or environments without beacon, use standard Firestore SDK.
    try {
        const presenceRef = doc(db, 'teachers', teacherUid, 'presence', 'online');
        await setDoc(presenceRef, {
            onlineStatus: {
                [studentUid]: {
                    ...payload,
                    lastSeen: serverTimestamp(),
                }
            }
        }, { merge: true });
    } catch (error) {
        console.error("Failed to update presence via Firestore SDK:", {
            teacherUid,
            studentUid,
            location,
            error,
        });
    }
}
