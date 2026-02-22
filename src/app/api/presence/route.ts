import { getFirebaseAdminApp, FIREBASE_ADMIN_CREDS_MISSING } from '@/lib/firebaseAdmin';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const { teacherUid, studentUid, state, location } = await request.json();

    if (!teacherUid || !studentUid || !state || !location) {
      return new NextResponse('Missing parameters', { status: 400 });
    }

    let adminApp;
    try {
      adminApp = getFirebaseAdminApp();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
        return new NextResponse('Presence unavailable (missing server credentials)', { status: 503 });
      }
      throw err;
    }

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
  } catch (error: unknown) {
    console.error('Error in presence API:', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
