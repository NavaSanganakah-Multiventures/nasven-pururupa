'use client';

import { firebaseDatabaseId, firebaseProjectId } from './firebase';
import { redactSecrets } from './redact';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
  };
}

export function isQuotaExceededError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    msg.includes('Quota exceeded') ||
    msg.includes('Free daily read units') ||
    msg.includes('Free daily write units') ||
    msg.includes('resource-exhausted')
  );
}

export function getQuotaUpgradeUrl(): string {
  if (!firebaseProjectId || !firebaseDatabaseId) {
    return 'https://firebase.google.com/pricing#cloud-firestore';
  }
  return `https://console.firebase.google.com/project/${firebaseProjectId}/firestore/databases/${firebaseDatabaseId}/data?openUpgradeDialog=true`;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  userId?: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: redactSecrets(error instanceof Error ? error.message : String(error)),
    authInfo: {
      userId: userId ?? null,
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatFirestoreUserMessage(error: unknown): string {
  if (isQuotaExceededError(error)) {
    return 'दैनिक मुफ़्त Firestore कोटा समाप्त हो गया है। यह अगली सुबह (मध्यरात्रि Pacific समय) रीसेट होगा।';
  }
  const msg = error instanceof Error ? error.message : String(error ?? '');
  if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
    return 'अनुमति अस्वीकृत: कृपया सत्यापित Google खाते से दोबारा साइन इन करें।';
  }
  if (msg.includes('offline') || msg.includes('network')) {
    return 'नेटवर्क उपलब्ध नहीं है — स्थानीय डेटा सुरक्षित है, ऑनलाइन होने पर पुनः प्रयास करें।';
  }
  return 'क्लाउड सिंक में अस्थायी त्रुटि आई। आपका स्थानीय डेटा सुरक्षित है।';
}
