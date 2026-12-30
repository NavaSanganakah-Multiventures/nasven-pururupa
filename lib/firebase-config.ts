export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId: string;
}

export interface FirebaseEnvVars {
  NEXT_PUBLIC_FIREBASE_API_KEY?: string;
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?: string;
  NEXT_PUBLIC_FIREBASE_PROJECT_ID?: string;
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?: string;
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?: string;
  NEXT_PUBLIC_FIREBASE_APP_ID?: string;
  NEXT_PUBLIC_FIREBASE_DATABASE_ID?: string;
}

const REQUIRED_ENV_KEYS: Array<keyof FirebaseEnvVars> = [
  'NEXT_PUBLIC_FIREBASE_API_KEY',
  'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
  'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
  'NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET',
  'NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
  'NEXT_PUBLIC_FIREBASE_APP_ID',
  'NEXT_PUBLIC_FIREBASE_DATABASE_ID',
];

/**
 * Resolves the browser Firebase config using an all-or-none contract so
 * environment overrides can never silently mix fields from two different
 * Firebase projects.
 */
export function resolveFirebaseClientConfig(
  env: FirebaseEnvVars,
  fallback: Partial<FirebaseClientConfig>
): FirebaseClientConfig {
  const presentKeys = REQUIRED_ENV_KEYS.filter((key) => Boolean(env[key]?.trim()));

  if (presentKeys.length === REQUIRED_ENV_KEYS.length) {
    return {
      apiKey: env.NEXT_PUBLIC_FIREBASE_API_KEY!.trim(),
      authDomain: env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN!.trim(),
      projectId: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!.trim(),
      storageBucket: env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET!.trim(),
      messagingSenderId: env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID!.trim(),
      appId: env.NEXT_PUBLIC_FIREBASE_APP_ID!.trim(),
      firestoreDatabaseId: env.NEXT_PUBLIC_FIREBASE_DATABASE_ID!.trim(),
    };
  }

  if (presentKeys.length > 0) {
    const missingKeys = REQUIRED_ENV_KEYS.filter((key) => !env[key]?.trim());
    throw new Error(
      `Incomplete NEXT_PUBLIC_FIREBASE_* configuration; missing: ${missingKeys.join(', ')}`
    );
  }

  return {
    apiKey: fallback.apiKey || '',
    authDomain: fallback.authDomain || '',
    projectId: fallback.projectId || '',
    storageBucket: fallback.storageBucket || '',
    messagingSenderId: fallback.messagingSenderId || '',
    appId: fallback.appId || '',
    firestoreDatabaseId: fallback.firestoreDatabaseId || '',
  };
}
