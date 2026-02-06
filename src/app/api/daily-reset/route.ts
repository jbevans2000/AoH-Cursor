
import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { collection, writeBatch, getDocs } from 'firebase-admin/firestore';
import { getDailyResetSettings, logDailyResetEvent } from '@/ai/flows/manage-daily-reset';
import { FieldValue } from 'firebase-admin/firestore';


export async function GET(request: Request) {
  // Security check: Only allow requests from the App Hosting scheduler
  if (request.headers.get('X-App-Hosting-Cron') !== 'true') {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const settings = await getDailyResetSettings();
  if (!settings.masterEnabled) {
    const message = "Daily reset was skipped because it is disabled in the admin panel.";
    console.log(message);
    await logDailyResetEvent({ status: 'Skipped', message });
    return NextResponse.json({ success: true, message });
  }

  let totalStudentsReset = 0;
  let totalTeachersProcessed = 0;
  let failedTeacherInfo: string[] = [];

  try {
    const adminDb = getAdminDb();
    const teachersSnapshot = await getDocs(collection(adminDb, 'teachers'));

    if (teachersSnapshot.empty) {
      const message = "Daily Reset: No teachers found.";
      console.log(message);
      await logDailyResetEvent({ status: 'Success', message });
      return NextResponse.json({ success: true, message });
    }

    for (const teacherDoc of teachersSnapshot.docs) {
      const teacherUid = teacherDoc.id;
      const teacherData = teacherDoc.data();
      const teacherName = teacherData.name || teacherUid;
      const regenPercent = teacherData.dailyRegenPercentage;

      try {
        const studentsRef = collection(adminDb, `teachers/${teacherUid}/students`);
        const studentsSnapshot = await getDocs(studentsRef);
        
        if (studentsSnapshot.empty) {
          totalTeachersProcessed++;
          continue;
        }

        const batch = writeBatch(adminDb);

        studentsSnapshot.forEach(studentDoc => {
          const studentRef = studentDoc.ref;
          const studentData = studentDoc.data();
          const updates: { [key: string]: any } = {};

          if (settings.resetDuels) {
            updates.dailyDuelCount = 0;
            updates.inDuel = false;
          }
          if (settings.resetWheel) updates.dailyWheelSpins = 0;
          if (settings.resetPatrols) updates.dailyPatrols = 0;
          if (settings.resetTraining) updates.lastDailyTraining = FieldValue.delete();
          if (settings.resetChapters) updates.dailyChaptersCompleted = 0;
          
          // Daily Regeneration Logic
          if (regenPercent && regenPercent > 0) {
              const hpToRestore = Math.ceil((studentData.maxHp || 0) * (regenPercent / 100));
              if (hpToRestore > 0 && studentData.hp < studentData.maxHp) {
                  const newHp = Math.min(studentData.maxHp, studentData.hp + hpToRestore);
                  updates.hp = newHp;
              }
              
              const mpToRestore = Math.ceil((studentData.maxMp || 0) * (regenPercent / 100));
              if (mpToRestore > 0 && studentData.mp < studentData.maxMp) {
                  const newMp = Math.min(studentData.maxMp, studentData.mp + mpToRestore);
                  updates.mp = newMp;
              }
          }

          if (Object.keys(updates).length > 0) {
            batch.update(studentRef, updates);
          }
        });

        await batch.commit();
        totalStudentsReset += studentsSnapshot.size;
        totalTeachersProcessed++;
      } catch (teacherError: any) {
          console.error(`Daily Reset: Failed to process teacher ${teacherName} (${teacherUid}). Error: ${teacherError.message}`);
          failedTeacherInfo.push(`${teacherName} (${teacherUid})`);
      }
    }

    let message;
    if (failedTeacherInfo.length > 0) {
        message = `Daily reset completed with errors. Processed ${totalTeachersProcessed} teachers. Reset ${totalStudentsReset} students. Failed on ${failedTeacherInfo.length} teachers: ${failedTeacherInfo.join(', ')}.`;
        await logDailyResetEvent({ status: 'Failure', message });
    } else {
        message = `Daily reset completed successfully. Processed ${totalTeachersProcessed} teachers and reset ${totalStudentsReset} students.`;
        await logDailyResetEvent({ status: 'Success', message });
    }
    
    console.log(message);
    return NextResponse.json({ success: true, message });

  } catch (error: any) {
    const errorMessage = `Critical Error during daily reset: ${error.message}`;
    console.error(errorMessage, error);
    await logDailyResetEvent({ status: 'Failure', message: errorMessage });
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
