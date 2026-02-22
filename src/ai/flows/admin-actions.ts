
/**
 * SACROSANCT: DO NOT TOUCH
 * This file uses the Firebase Admin SDK and its logic has been confirmed to be correct.
 * DO NOT MODIFY this file or any functions within it under any circumstances.
 */

'use server';
/**
 * @fileOverview A secure, server-side flow for admin-only actions like deleting users.
 */
import { doc, writeBatch, updateDoc, collection, getDocs, query, where } from 'firebase/firestore';
import { getAdminAuth, getAdminDb, FIREBASE_ADMIN_CREDS_MISSING } from '@/lib/firebaseAdmin'; // Use lazy getter
import { db } from '@/lib/firebase'; // Client-side for batch writes
import type { ActionResponse } from '@/lib/action-response';

// This function now handles both Firestore data deletion AND Auth account deletion.
export async function deleteStudentData({ teacherUid, studentUid }: { teacherUid: string, studentUid: string }): Promise<ActionResponse> {
    if (!teacherUid || !studentUid) {
        return { success: false, error: "Teacher and Student UIDs are required." };
    }
    
    try {
        // Firestore data deletion
        const batch = writeBatch(db);
        const subcollections = ['messages', 'avatarLog'];
        for (const sub of subcollections) {
            const subRef = collection(db, `teachers/${teacherUid}/students/${studentUid}/${sub}`);
            const snapshot = await getDocs(subRef);
            snapshot.docs.forEach(doc => batch.delete(doc.ref));
        }
        const studentRef = doc(db, 'teachers', teacherUid, 'students', studentUid);
        batch.delete(studentRef);
        const globalStudentRef = doc(db, 'students', studentUid);
        batch.delete(globalStudentRef);
        await batch.commit();
        
        // Firebase Auth user deletion
        const adminAuth = getAdminAuth();
        await adminAuth.deleteUser(studentUid);
        
        return { success: true, message: "Student data and account have been deleted." };

    } catch (error: any) {
        console.error("Error deleting student data and auth user:", error);
        if (error.message?.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
        if (error.code === 'auth/user-not-found') {
            return { success: false, error: 'The student\'s login account was not found, but their game data has been deleted. Please remove them manually from the Firebase Authentication console.' };
        }
        return { success: false, error: error.message || 'An unknown error occurred during the deletion process.' };
    }
}


// This function uses the Admin SDK and is intended for a secure server environment.
// It will attempt to delete the auth user and their firestore data.
export async function deleteTeacher(teacherUid: string): Promise<ActionResponse> {
    if (!teacherUid) {
        return { success: false, error: "Teacher UID is required." };
    }

    try {
        const adminAuth = getAdminAuth();
        
        // --- New Step: Find and delete co-teachers ---
        const coTeachersQuery = query(collection(db, 'teachers'), where('mainTeacherUid', '==', teacherUid));
        const coTeachersSnapshot = await getDocs(coTeachersQuery);

        if (!coTeachersSnapshot.empty) {
            console.log(`Found ${coTeachersSnapshot.size} co-teacher(s) to delete for main teacher ${teacherUid}.`);
            for (const coTeacherDoc of coTeachersSnapshot.docs) {
                // Recursively call this function to delete the co-teacher and their associated data.
                // This is safe because co-teachers cannot have their own co-teachers.
                await deleteTeacher(coTeacherDoc.id);
            }
        }
        // --- End of new step ---

        const batch = writeBatch(db);
        const subcollections = [
            'students', 'pendingStudents', 'questHubs', 'chapters', 'bossBattles',
            'savedBattles', 'groupBattleSummaries', 'boons', 'pendingBoonRequests',
            'boonTransactions', 'gameLog', 'wheelOfFateEvents', 'duelQuestionSections',
            'companies', 'missions', 'guildHallMessages'
        ];
        
        for (const subcollection of subcollections) {
            const subcollectionRef = collection(db, `teachers/${teacherUid}/${subcollection}`);
            const snapshot = await getDocs(subcollectionRef);
            snapshot.docs.forEach(doc => batch.delete(doc.ref));
        }
        
        batch.delete(doc(db, 'teachers', teacherUid));
        
        await batch.commit();
        
        // Delete the authentication user
        try {
            await adminAuth.deleteUser(teacherUid);
        } catch (authError: any) {
            console.warn(`Firestore data for teacher ${teacherUid} deleted, but auth account deletion failed.`, authError);
            if (authError.code === 'auth/user-not-found') {
                return { success: true, message: "Teacher data has been deleted. The login account was not found, so it may have already been removed." };
            }
            // Re-throw if it's not a 'user-not-found' error, as it might be something else to be aware of.
            throw authError;
        }

        return { success: true, message: "Teacher data and account have been deleted." };
    } catch (error: any) {
        console.error("Error deleting teacher data:", error);
        if (error.message?.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
        return { success: false, error: error.message || 'An unknown error occurred while deleting the teacher data.' };
    }
}


interface ArchiveStudentInput {
    teacherUid: string;
    studentUid: string;
}

// This function ARCHIVES the student document, marking it for full deletion
// by the student on their next login. This is a client-side compatible action.
export async function archiveStudentForDeletion({ teacherUid, studentUid }: ArchiveStudentInput): Promise<ActionResponse> {
     if (!teacherUid || !studentUid) {
        return { success: false, error: "Teacher and Student UIDs are required." };
    }
    
    try {
        const studentRef = doc(db, `teachers/${teacherUid}/students/${studentUid}`);
        await updateDoc(studentRef, { isArchived: true });
        
        return { success: true, message: "Student has been archived. Their data and account will be permanently deleted upon their next login attempt." };

    } catch (error: any) {
        console.error("Error archiving student data:", error);
        return { success: false, error: error.message || 'An unknown error occurred while archiving the student data.' };
    }
}


export async function toggleTeacherAccountStatus({ teacherUid, disable }: { teacherUid: string, disable: boolean }): Promise<ActionResponse> {
    if (!teacherUid) {
        return { success: false, error: "Teacher UID is required." };
    }

    try {
        const adminAuth = getAdminAuth();
        const batch = writeBatch(db);

        // 1. Disable/Enable the teacher's auth account
        await adminAuth.updateUser(teacherUid, { disabled: disable });
        
        // 2. Update the teacher's firestore document
        const teacherRef = doc(db, 'teachers', teacherUid);
        batch.update(teacherRef, { isDisabled: disable });

        // 3. Find all students under this teacher
        const studentsQuery = query(collection(db, 'teachers', teacherUid, 'students'));
        const studentsSnapshot = await getDocs(studentsQuery);

        // 4. Update all student accounts
        if (!studentsSnapshot.empty) {
            const studentUpdatePromises = studentsSnapshot.docs.map(async (studentDoc) => {
                const studentUid = studentDoc.id;
                // Update student's auth account
                await adminAuth.updateUser(studentUid, { disabled: disable });
                // Add firestore update to the batch
                batch.update(studentDoc.ref, { isDisabled: disable });
            });
            await Promise.all(studentUpdatePromises);
        }

        // 5. Commit all Firestore writes
        await batch.commit();

        return { success: true, message: `Account and all associated students have been ${disable ? 'deactivated' : 'reactivated'}.` };

    } catch (error: any) {
        console.error("Error toggling account status:", error);
        if (error.message?.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
            return { success: false, error: 'Server configuration is missing. This action is unavailable.' };
        }
        return { success: false, error: error.message || 'An unknown error occurred.' };
    }
}
