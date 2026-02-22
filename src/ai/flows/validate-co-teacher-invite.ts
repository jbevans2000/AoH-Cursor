'use server';

import { getAdminAuth, FIREBASE_ADMIN_CREDS_MISSING } from '@/lib/firebaseAdmin';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { ActionResponse } from '@/lib/action-response';

export interface ValidateCoTeacherInviteResult {
  isValid: boolean;
  invitationId?: string;
  inviteeName?: string;
  inviteeEmail?: string;
  mainTeacherUid?: string;
  mainTeacherName?: string;
  permissions?: Record<string, unknown>;
  assignedGuildIds?: string[];
  error?: string;
}

/**
 * Validates a co-teacher invite token. Invitations are stored in Firestore
 * at coTeacherInvitations/{token} with mainTeacherUid, mainTeacherName,
 * inviteeName, inviteeEmail, permissions, assignedGuildIds.
 */
export async function validateCoTeacherInvite(token: string): Promise<ValidateCoTeacherInviteResult> {
  if (!token?.trim()) {
    return { isValid: false, error: 'No invitation token provided.' };
  }
  try {
    const inviteRef = doc(db, 'coTeacherInvitations', token.trim());
    const inviteSnap = await getDoc(inviteRef);
    if (!inviteSnap.exists()) {
      return { isValid: false, error: 'This invitation is invalid or has expired.' };
    }
    const data = inviteSnap.data();
    const mainTeacherUid = data?.mainTeacherUid;
    const mainTeacherName = data?.mainTeacherName;
    const inviteeName = data?.inviteeName;
    const inviteeEmail = data?.inviteeEmail;
    if (!mainTeacherUid || !inviteeName || !inviteeEmail) {
      return { isValid: false, error: 'This invitation is missing required information.' };
    }
    return {
      isValid: true,
      invitationId: inviteSnap.id,
      inviteeName,
      inviteeEmail,
      mainTeacherUid,
      mainTeacherName: mainTeacherName ?? '',
      permissions: data?.permissions ?? {},
      assignedGuildIds: Array.isArray(data?.assignedGuildIds) ? data.assignedGuildIds : [],
    };
  } catch (err) {
    console.error('validateCoTeacherInvite error:', err);
    return { isValid: false, error: 'Failed to validate invitation.' };
  }
}

interface CreateCoTeacherInput {
    mainTeacherUid: string;
    mainTeacherName: string;
    inviteeName: string;
    inviteeEmail: string;
    password:  string;
}

export async function createCoTeacherAccount(input: CreateCoTeacherInput): Promise<ActionResponse> {
  const { mainTeacherUid, mainTeacherName, inviteeName, inviteeEmail, password } = input;

  if (!mainTeacherUid || !inviteeName || !inviteeEmail || !password) {
    return { success: false, error: 'Missing required information.' };
  }
   if (password.length < 6) {
    return { success: false, error: 'Password must be at least 6 characters long.' };
  }

  try {
    const adminAuth = getAdminAuth();
    
    // 1. Create the user in Firebase Authentication
    const userRecord = await adminAuth.createUser({
      email: inviteeEmail,
      emailVerified: true, // We can consider them verified as they are invited directly.
      password: password,
      displayName: inviteeName,
    });
    
    // 2. Create the co-teacher document in Firestore, linking it to the main teacher
    const mainTeacherRef = doc(db, 'teachers', mainTeacherUid);
    const mainTeacherSnap = await getDoc(mainTeacherRef);
    const mainTeacherData = mainTeacherSnap.exists() ? mainTeacherSnap.data() : {};
    
    const teacherRef = doc(db, 'teachers', userRecord.uid);
    await setDoc(teacherRef, {
        uid: userRecord.uid,
        name: inviteeName,
        email: inviteeEmail,
        // Copy essential details from main teacher
        schoolName: mainTeacherData.schoolName || '',
        className: mainTeacherData.className || '',
        // Set co-teacher specific fields
        accountType: 'co-teacher',
        mainTeacherUid: mainTeacherUid,
        createdAt: serverTimestamp(),
    });
    
    return { success: true, message: 'Co-teacher account created successfully!' };

  } catch (error: any) {
    console.error('Error creating co-teacher account:', error);
    if (error.message?.includes(FIREBASE_ADMIN_CREDS_MISSING)) {
      return { success: false, error: 'Server configuration is missing. Co-teacher creation is unavailable.' };
    }
    let errorMessage = 'An unexpected error occurred.';
    if (error.code === 'auth/email-already-exists') {
      errorMessage = 'An account with this email address already exists. They cannot be invited as a co-teacher if they already have an account.';
    }
    return { success: false, error: errorMessage };
  }
}