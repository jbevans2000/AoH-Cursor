
'use server';
/**
 * @fileOverview A secure, server-side flow for admin-only actions like verifying a teacher's email.
 * This file uses the Firebase Admin SDK.
 */
import { getAdminAuth } from '@/lib/firebaseAdmin';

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
        await adminAuth.updateUser(teacherUid, {
            emailVerified: true,
        });
        
        return { success: true, message: "Teacher email has been manually verified." };

    } catch (error: any) {
        console.error("Error verifying teacher email:", error);
        if (error.code === 'auth/user-not-found') {
            return { success: false, error: 'The teacher\'s authentication account was not found.' };
        }
        return { success: false, error: error.message || 'An unknown error occurred during the verification process.' };
    }
}
