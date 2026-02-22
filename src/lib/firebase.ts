import { initializeApp, getApp, getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

// Require Firebase credentials from env in production and development; optional fallback only for demo/default project.
const fromEnv =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
  process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;

const isProduction = process.env.NODE_ENV === 'production';
const isDevelopment = process.env.NODE_ENV === 'development';
if (!fromEnv && (isProduction || isDevelopment)) {
  throw new Error(
    'Missing Firebase env: set NEXT_PUBLIC_FIREBASE_PROJECT_ID, NEXT_PUBLIC_FIREBASE_API_KEY, and NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN in .env.local (see .env.local.example).'
  );
}

const firebaseConfig = fromEnv
  ? {
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!,
      appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '',
      storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '',
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || '',
      messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '',
    }
  : {
      // Fallback only when NODE_ENV is not production/development (e.g. tests). Do not rely on this in prod.
      projectId: 'academy-heroes-mziuf',
      appId: '1:237944049269:web:b4d65d8ef6e4d2e905323c',
      storageBucket: 'academy-heroes-mziuf.firebasestorage.app',
      apiKey: 'AIzaSyBJx-5YtKH1XgHZoldzeim0gp3UiSlQGlk',
      authDomain: 'academy-heroes-mziuf.firebaseapp.com',
      measurementId: '',
      messagingSenderId: '237944049269',
    };

// This is the robust, standard way to initialize Firebase in a Next.js app.
// It ensures that we don't try to re-initialize the app on every render.
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

const auth = getAuth(app);
const db = getFirestore(app);

export { app, auth, db };
