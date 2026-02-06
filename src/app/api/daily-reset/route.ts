
import { NextResponse } from 'next/server';
import { db } from '@/lib/firebase'; // Use the client-side SDK instance
import { collection, writeBatch, getDocs, doc, deleteField } from 'firebase/firestore'; // Use client-side functions
import { getDailyResetSettings, logDailyResetEvent } from '@/ai/flows/manage-daily-reset';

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
    // Use the client-side `db` instance from '@/lib/firebase'
    const teachersSnapshot = await getDocs(collection(db, 'teachers'));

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
        const studentsRef = collection(db, `teachers/${teacherUid}/students`);
        const studentsSnapshot = await getDocs(studentsRef);
        
        if (studentsSnapshot.empty) {
          totalTeachersProcessed++;
          continue;
        }
        
        // Firestore client SDK batches have a limit of 500 operations.
        // We'll process in chunks if a class is larger than 500.
        const chunks = [];
        for (let i = 0; i < studentsSnapshot.docs.length; i += 500) {
            chunks.push(studentsSnapshot.docs.slice(i, i + 500));
        }

        for (const chunk of chunks) {
            const batch = writeBatch(db);
            chunk.forEach(studentDoc => {
              const studentRef = studentDoc.ref;
              const studentData = studentDoc.data();
              const updates: { [key: string]: any } = {};
    
              if (settings.resetDuels) {
                updates.dailyDuelCount = 0;
                updates.inDuel = false;
              }
              if (settings.resetWheel) updates.dailyWheelSpins = 0;
              if (settings.resetPatrols) updates.dailyPatrols = 0;
              if (settings.resetTraining) updates.lastDailyTraining = deleteField();
              if (settings.resetChapters) updates.dailyChaptersCompleted = 0;
              
              // Daily Regeneration Logic
              if (regenPercent && regenPercent > 0) {
                  const hpToRestore = Math.ceil((studentData.maxHp || 0) * (regenPercent / 100));
                  if (hpToRestore > 0 && studentData.hp < studentData.maxHp) {
                      updates.hp = Math.min(studentData.maxHp, studentData.hp + hpToRestore);
                  }
                  
                  const mpToRestore = Math.ceil((studentData.maxMp || 0) * (regenPercent / 100));
                  if (mpToRestore > 0 && studentData.mp < studentData.maxMp) {
                      updates.mp = Math.min(studentData.maxMp, studentData.mp + mpToRestore);
                  }
              }
    
              if (Object.keys(updates).length > 0) {
                batch.update(studentRef, updates);
              }
            });
            await batch.commit();
        }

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
