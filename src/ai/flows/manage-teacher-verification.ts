
'use server';
/**
 * @fileOverview A secure, server-side flow for admin-only actions like verifying a teacher's email.
 * This file uses the Firebase Admin SDK.
 */
import { getAdminAuth } from '@/lib/firebaseAdmin';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface ActionResponse {
  success: boolean;
  message?: string;
  error?: string;
}

export async function manuallyVerifyTeacherEmail(teacherUid: string): Promise<ActionResponse> {
    if (!teacherUid) {
        return { success: false, error: "Teacher UID is required." };
    }

    try {
        const adminAuth = getAdminAuth();
        // Step 1: Update the core Firebase Authentication record.
        await adminAuth.updateUser(teacherUid, {
            emailVerified: true,
        });
        
        // Step 2: Update the corresponding document in Firestore to match.
        const teacherRef = doc(db, 'teachers', teacherUid);
        await updateDoc(teacherRef, { emailVerified: true });
        
        return { success: true, message: "Teacher email has been manually verified." };

    } catch (error: any) {
        console.error("Error verifying teacher email:", error);
        if (error.code === 'auth/user-not-found') {
            return { success: false, error: 'The teacher\'s authentication account was not found.' };
        }
        return { success: false, error: error.message || 'An unknown error occurred during the verification process.' };
    }
}
