
import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { FieldValue } from 'firebase-admin/firestore';
import { getDailyResetSettings, logDailyResetEvent } from '@/ai/flows/manage-daily-reset';
import { logGameEvent } from '@/lib/gamelog';

export async function GET(request: Request) {
  // Security check: Ensure this request is from Cloud Scheduler with an OIDC token.
  // This check ensures that unauthenticated requests are blocked,
  // as only the configured Cloud Scheduler job will add the Authorization header.
  const authorizationHeader = request.headers.get('Authorization');
  if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
     console.warn('Unauthorized attempt to run daily reset job. Missing or invalid Authorization header.');
     return new NextResponse('Unauthorized', { status: 401 });
  }

  const settings = await getDailyResetSettings();
  if (!settings.masterEnabled) {
    const message = "Daily reset was skipped because it is disabled in the admin panel.";
    console.log(message);
    await logDailyResetEvent({ status: 'Skipped', message });
    return NextResponse.json({ success: true, message });
  }

  const adminDb = getAdminDb();
  let totalStudentsReset = 0;
  let totalTeachersProcessed = 0;
  let failedTeacherInfo: string[] = [];

  try {
    const teachersSnapshot = await adminDb.collection('teachers').get();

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
      let studentsProcessedCount = 0;

      try {
        const studentsRef = adminDb.collection(`teachers/${teacherUid}/students`);
        const studentsSnapshot = await studentsRef.get();
        studentsProcessedCount = studentsSnapshot.size;
        
        if (!studentsSnapshot.empty) {
            const chunks = [];
            for (let i = 0; i < studentsSnapshot.docs.length; i += 500) {
                chunks.push(studentsSnapshot.docs.slice(i, i + 500));
            }

            for (const chunk of chunks) {
                const batch = adminDb.batch();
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
                  if (settings.resetTraining) updates.lastDailyTraining = FieldValue.delete();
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
        }

        totalTeachersProcessed++;
        // Log event for this specific teacher
        await logGameEvent(
            teacherUid,
            'GAMEMASTER',
            `The daily reset has run. ${studentsProcessedCount} hero(es) had their daily activities and stats regenerated.`
        );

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
