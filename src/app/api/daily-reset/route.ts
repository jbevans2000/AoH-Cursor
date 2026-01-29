
import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { collection, writeBatch, getDocs, FieldValue } from 'firebase-admin/firestore';

export async function GET(request: Request) {
  // Security check: Only allow requests from the App Hosting scheduler
  if (request.headers.get('X-App-Hosting-Cron') !== 'true') {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  let totalStudentsReset = 0;
  let totalTeachersProcessed = 0;
  let failedTeacherIds: string[] = [];

  try {
    const adminDb = getAdminDb();
    const teachersSnapshot = await getDocs(collection(adminDb, 'teachers'));

    if (teachersSnapshot.empty) {
      console.log("Daily Reset: No teachers found.");
      return NextResponse.json({ success: true, message: 'No teachers found to process.' });
    }

    for (const teacherDoc of teachersSnapshot.docs) {
      const teacherUid = teacherDoc.id;
      try {
        const studentsRef = collection(adminDb, `teachers/${teacherUid}/students`);
        const studentsSnapshot = await getDocs(studentsRef);
        
        if (studentsSnapshot.empty) {
          totalTeachersProcessed++;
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
        totalTeachersProcessed++;
        console.log(`Daily Reset: Processed ${studentsSnapshot.size} students for teacher ${teacherUid}.`);
      } catch (teacherError: any) {
          console.error(`Daily Reset: Failed to process teacher ${teacherUid}. Error: ${teacherError.message}`);
          failedTeacherIds.push(teacherUid);
          // Continue to the next teacher
      }
    }

    const message = `Daily reset completed. Processed ${totalTeachersProcessed} teachers. Reset ${totalStudentsReset} students. Failed to process ${failedTeacherIds.length} teachers.`;
    console.log(message);
    if(failedTeacherIds.length > 0) {
        console.error("Failed teacher IDs:", failedTeacherIds);
    }

    return NextResponse.json({ success: true, message });

  } catch (error: any) {
    console.error("Critical Error during daily reset initialization:", error);
    return new NextResponse('Internal Server Error: ' + error.message, { status: 500 });
  }
}
