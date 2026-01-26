
import { getFirebaseAdminApp } from '@/lib/firebaseAdmin';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const { teacherUid, studentUid, state, location } = await request.json();

    if (!teacherUid || !studentUid || !state || !location) {
      return new NextResponse('Missing parameters', { status: 400 });
    }

    // Initialize Firebase Admin SDK
    const adminApp = getFirebaseAdminApp();
    const db = getFirestore(adminApp);

    const presenceRef = db.doc(`teachers/${teacherUid}/presence/online`);

    await presenceRef.set({
        onlineStatus: {
            [studentUid]: {
                state,
                location,
                lastSeen: FieldValue.serverTimestamp(),
            }
        }
    }, { merge: true });

    return new NextResponse('Presence updated', { status: 200 });
  } catch (error: any) {
    console.error('Error in presence API:', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
