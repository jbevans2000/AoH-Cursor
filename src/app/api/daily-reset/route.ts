
import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { collection, writeBatch, getDocs, FieldValue } from 'firebase-admin/firestore';

export async function GET(request: Request) {
  // Security check: Only allow requests from the App Hosting scheduler
  if (request.headers.get('X-App-Hosting-Cron') !== 'true') {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  try {
    const adminDb = getAdminDb();
    const teachersSnapshot = await getDocs(collection(adminDb, 'teachers'));

    if (teachersSnapshot.empty) {
      console.log("Daily Reset: No teachers found.");
      return NextResponse.json({ success: true, message: 'No teachers found to process.' });
    }

    let totalStudentsReset = 0;

    for (const teacherDoc of teachersSnapshot.docs) {
      const teacherUid = teacherDoc.id;
      const studentsRef = collection(adminDb, `teachers/${teacherUid}/students`);
      const studentsSnapshot = await getDocs(studentsRef);
      
      if (studentsSnapshot.empty) {
        continue; // Skip teachers with no students
      }

      const batch = writeBatch(adminDb);

      studentsSnapshot.forEach(studentDoc => {
        const studentRef = studentDoc.ref;
        batch.update(studentRef, {
            dailyDuelCount: 0,
            dailyWheelSpins: 0,
            dailyPatrols: 0,
            inDuel: false, // Also reset any lingering inDuel statuses
            lastDailyTraining: FieldValue.delete()
        });
        totalStudentsReset++;
      });

      await batch.commit();
      console.log(`Daily Reset: Processed ${studentsSnapshot.size} students for teacher ${teacherUid}.`);
    }

    const message = `Daily reset completed for ${totalStudentsReset} students across ${teachersSnapshot.size} teachers.`;
    console.log(message);
    return NextResponse.json({ success: true, message });

  } catch (error: any) {
    console.error("Error during daily reset:", error);
    return new NextResponse('Internal Server Error: ' + error.message, { status: 500 });
  }
}
