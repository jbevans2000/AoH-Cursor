
'use server';

import { collection, writeBatch, getDocs, doc, deleteField } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic'; // Ensures the route is not statically cached

export async function GET(request: Request) {
  // Optional: Add a secret key check for security if this endpoint is public
  // const { searchParams } = new URL(request.url);
  // const secret = searchParams.get('secret');
  // if (secret !== process.env.CRON_SECRET) {
  //   return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  // }

  try {
    const teachersSnapshot = await getDocs(collection(db, 'teachers'));
    let totalStudentsReset = 0;
    
    for (const teacherDoc of teachersSnapshot.docs) {
        const teacherUid = teacherDoc.id;
        const studentsRef = collection(db, 'teachers', teacherUid, 'students');
        const studentsSnapshot = await getDocs(studentsRef);

        if (studentsSnapshot.empty) {
            continue;
        }

        const batch = writeBatch(db);
        
        studentsSnapshot.forEach(studentDoc => {
            const studentRef = doc(db, 'teachers', teacherUid, 'students', studentDoc.id);
            batch.update(studentRef, {
                dailyDuelCount: 0,
                lastDailyTraining: deleteField(),
                lastChapterCompletion: deleteField(),
            });
            totalStudentsReset++;
        });

        await batch.commit();
    }

    return NextResponse.json({ success: true, message: `Successfully reset daily limits for ${totalStudentsReset} students.` });

  } catch (error: any) {
    console.error('Error during daily reset:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
