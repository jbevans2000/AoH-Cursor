
'use server';

import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';

export type PatrolLogEntry = {
    timestamp: any;
    message: string;
    isPlayerAction?: boolean; // To color code later
};

/**
 * Records an event to the active patrol's log subcollection.
 * @param teacherUid The UID of the teacher.
 * @param studentUid The UID of the student.
 * @param entry The log entry data.
 */
export async function logPatrolEvent(
  teacherUid: string,
  studentUid: string,
  entry: Omit<PatrolLogEntry, 'timestamp'>
): Promise<void> {
  if (!teacherUid || !studentUid) {
    console.error("Failed to log patrol event: IDs missing.");
    return;
  }
  try {
    const logRef = collection(db, 'teachers', teacherUid, 'students', studentUid, 'patrols', 'active_patrol', 'log');
    await addDoc(logRef, {
      ...entry,
      timestamp: serverTimestamp(),
    });
  } catch (error) {
    console.error("Failed to write to patrol log:", { error });
  }
}
