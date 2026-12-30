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

function pick(envValue: string | undefined, fallback: string): string {
  const trimmed = envValue?.trim();
  return trimmed ? trimmed : fallback;
}

/**
 * Resolves the browser Firebase config, preferring explicit
 * `NEXT_PUBLIC_FIREBASE_*` environment variables for self-hosted/multi-env
 * deployments and falling back to the bundled applet config when unset.
 */
export function resolveFirebaseClientConfig(
  env: FirebaseEnvVars,
  fallback: Partial<FirebaseClientConfig>
): FirebaseClientConfig {
  return {
    apiKey: pick(env.NEXT_PUBLIC_FIREBASE_API_KEY, fallback.apiKey || ''),
    authDomain: pick(env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN, fallback.authDomain || ''),
    projectId: pick(env.NEXT_PUBLIC_FIREBASE_PROJECT_ID, fallback.projectId || ''),
    storageBucket: pick(env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET, fallback.storageBucket || ''),
    messagingSenderId: pick(
      env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      fallback.messagingSenderId || ''
    ),
    appId: pick(env.NEXT_PUBLIC_FIREBASE_APP_ID, fallback.appId || ''),
    firestoreDatabaseId: pick(
      env.NEXT_PUBLIC_FIREBASE_DATABASE_ID,
      fallback.firestoreDatabaseId || ''
    ),
  };
}
