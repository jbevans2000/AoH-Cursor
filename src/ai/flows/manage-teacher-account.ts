
'use server';
/**
 * @fileOverview A secure, server-side flow for admin-only actions on teacher accounts.
 */
import { getAdminAuth, FIREBASE_ADMIN_CREDS_MISSING } from '@/lib/firebaseAdmin';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { ActionResponse } from '@/lib/action-response';

export async function updateTeacherEmail({ teacherUid, newEmail }: { teacherUid: string; newEmail: string }): Promise<ActionResponse> {
    if (!teacherUid || !newEmail) {
        return { success: false, error: 'Teacher UID and new email are required.' };
    }
    try {
        const adminAuth = getAdminAuth();
        // 1. Update Firebase Auth email
        await adminAuth.updateUser(teacherUid, { email: newEmail });

        // 2. Update Firestore email
        const teacherRef = doc(db, 'teachers', teacherUid);
        await updateDoc(teacherRef, { email: newEmail });

        return { success: true, message: 'Teacher email has been updated successfully.' };
    } catch (error: any) {
        console.error("Error updating teacher email:", error);
        if (error.message?.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
        if (error.code === 'auth/email-already-exists') {
            return { success: false, error: 'This email address is already in use by another account.' };
        }
        if (error.code === 'auth/invalid-email') {
            return { success: false, error: 'The new email address is not valid.' };
        }
        return { success: false, error: error.message || 'An unknown server error occurred.' };
    }
}

export async function updateTeacherPassword({ teacherUid, newPassword }: { teacherUid: string; newPassword: string }): Promise<ActionResponse> {
    if (!teacherUid || !newPassword) {
        return { success: false, error: 'Teacher UID and new password are required.' };
    }
    if (newPassword.length < 6) {
        return { success: false, error: 'Password must be at least 6 characters long.' };
    }
    try {
        const adminAuth = getAdminAuth();
        await adminAuth.updateUser(teacherUid, { password: newPassword });
        return { success: true, message: 'Teacher password has been updated successfully.' };
    } catch (error: any) {
        console.error("Error updating teacher password:", error);
        if (error.message?.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
        return { success: false, error: error.message || 'An unknown server error occurred.' };
    }
}
