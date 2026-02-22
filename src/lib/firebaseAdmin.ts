/**
 * Firebase Admin SDK initialization. Requires src/lib/firebase-admin-creds.json for server features.
 * When creds are missing, getServiceAccount() returns null and getFirebaseAdminApp() throws if used.
 */
import type { App } from 'firebase-admin/app';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import path from 'path';
import fs from 'fs';

const globalForAdmin = globalThis as unknown as { __ADMIN_APP__?: App };

/** Error message when Admin creds file is missing. Use in catch blocks to degrade gracefully. */
export const FIREBASE_ADMIN_CREDS_MISSING =
    'Firebase Admin credentials not found. Add src/lib/firebase-admin-creds.json from Firebase Console > Project settings > Service accounts > Generate new private key.';

const CREDS_PATH = path.join(process.cwd(), 'src', 'lib', 'firebase-admin-creds.json');

export type ServiceAccountShape = { project_id: string; client_email: string; private_key: string };

/** Load service account from JSON at runtime. Returns null if file is missing (gitignored). */
export function getServiceAccount(): ServiceAccountShape | null {
    if (!fs.existsSync(CREDS_PATH)) {
        return null;
    }
    return JSON.parse(fs.readFileSync(CREDS_PATH, 'utf8')) as ServiceAccountShape;
}

/** Returns true if Admin SDK can be used (creds file present). */
export function hasFirebaseAdminCreds(): boolean {
    return getServiceAccount() !== null;
}

function getFirebaseAdminApp(): App {
    if (globalForAdmin.__ADMIN_APP__) {
        return globalForAdmin.__ADMIN_APP__;
    }

    const existingApps = getApps();
    if (existingApps.length > 0) {
        const existingApp = existingApps.find(app => app.name === '[DEFAULT]');
        if (existingApp) {
            globalForAdmin.__ADMIN_APP__ = existingApp;
            return existingApp;
        }
    }

    const serviceAccount = getServiceAccount();
    if (!serviceAccount) {
        throw new Error(FIREBASE_ADMIN_CREDS_MISSING);
    }
    const newApp = initializeApp({
        credential: cert(serviceAccount),
    });
    globalForAdmin.__ADMIN_APP__ = newApp;
    return newApp;
}

function getAdminAuth(): Auth {
    return getAuth(getFirebaseAdminApp());
}

function getAdminDb(): Firestore {
    return getFirestore(getFirebaseAdminApp());
}

export { getFirebaseAdminApp, getAdminAuth, getAdminDb };
