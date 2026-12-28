'use client';

import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getFirestore, type Firestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const isFirebaseConfigured = Boolean(
  firebaseConfig &&
    firebaseConfig.projectId &&
    firebaseConfig.apiKey &&
    firebaseConfig.firestoreDatabaseId
);

export const firebaseProjectId = firebaseConfig.projectId || '';
export const firebaseDatabaseId = firebaseConfig.firestoreDatabaseId || '';

const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

// Google Sign-In has been intentionally removed per Director instruction.
// Authentication uses NASVEN Account OIDC (NavaSanganakah-Multiventures/nasven-system) exclusively.
export const db: Firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);
