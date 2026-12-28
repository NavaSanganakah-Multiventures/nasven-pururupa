import { applicationDefault, cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import appletConfig from '../firebase-applet-config.json';

export type AdminDbMode = 'service_account' | 'adc' | 'unconfigured';

export interface AdminDbStatus {
  configured: boolean;
  mode: AdminDbMode;
  projectId: string | null;
  databaseId: string | null;
  reason: string | null;
}

interface AdminCache {
  app: App;
  db: Firestore;
  mode: AdminDbMode;
  projectId: string;
  databaseId: string;
}

const globalAdmin = globalThis as typeof globalThis & {
  __nasvenPururupaAdminDb?: AdminCache;
};

function resolveProjectId(): string {
  return (
    process.env['FIREBASE_PROJECT_ID']?.trim() ||
    appletConfig?.projectId?.trim() ||
    ''
  );
}

function resolveDatabaseId(): string {
  return (
    process.env['FIRESTORE_DATABASE_ID']?.trim() ||
    appletConfig?.firestoreDatabaseId?.trim() ||
    '(default)'
  );
}

function hasRuntimeAdc(): boolean {
  return Boolean(
    process.env['GOOGLE_APPLICATION_CREDENTIALS']?.trim() ||
      process.env['K_SERVICE']?.trim() ||
      process.env['FIREBASE_CONFIG']?.trim()
  );
}

export function getAdminDbStatus(): AdminDbStatus {
  const projectId = resolveProjectId();
  const databaseId = resolveDatabaseId();
  const rawServiceAccount = process.env['FIREBASE_SERVICE_ACCOUNT_JSON']?.trim();

  if (!projectId) {
    return {
      configured: false,
      mode: 'unconfigured',
      projectId: null,
      databaseId: null,
      reason: 'FIREBASE_PROJECT_ID अभी सेट नहीं है।',
    };
  }

  if (rawServiceAccount) {
    try {
      const parsed = JSON.parse(rawServiceAccount) as {
        client_email?: unknown;
        private_key?: unknown;
      };
      if (typeof parsed.client_email === 'string' && typeof parsed.private_key === 'string') {
        return {
          configured: true,
          mode: 'service_account',
          projectId,
          databaseId,
          reason: null,
        };
      }
      return {
        configured: false,
        mode: 'unconfigured',
        projectId,
        databaseId,
        reason: 'FIREBASE_SERVICE_ACCOUNT_JSON का प्रारूप अमान्य है।',
      };
    } catch {
      return {
        configured: false,
        mode: 'unconfigured',
        projectId,
        databaseId,
        reason: 'FIREBASE_SERVICE_ACCOUNT_JSON वैध JSON नहीं है।',
      };
    }
  }

  if (hasRuntimeAdc()) {
    return {
      configured: true,
      mode: 'adc',
      projectId,
      databaseId,
      reason: null,
    };
  }

  return {
    configured: false,
    mode: 'unconfigured',
    projectId,
    databaseId,
    reason:
      'सर्वर-साइड Firestore कनेक्शन के लिए FIREBASE_SERVICE_ACCOUNT_JSON (या Cloud Run/App Hosting में Application Default Credentials) आवश्यक है। तब तक डेटा ब्राउज़र में सुरक्षित रूप से स्थानीय रहता है।',
  };
}

export function getAdminFirestore(): {
  ok: true;
  db: Firestore;
  status: AdminDbStatus;
} | {
  ok: false;
  status: AdminDbStatus;
} {
  const status = getAdminDbStatus();
  if (!status.configured || !status.projectId || !status.databaseId) {
    return { ok: false, status };
  }

  if (globalAdmin.__nasvenPururupaAdminDb) {
    return { ok: true, db: globalAdmin.__nasvenPururupaAdminDb.db, status };
  }

  const appName = 'pururupa-server-bridge';
  const existing = getApps().find((item) => item.name === appName);
  let app: App;

  if (existing) {
    app = existing;
  } else if (status.mode === 'service_account') {
    const raw = process.env['FIREBASE_SERVICE_ACCOUNT_JSON']!.trim();
    const creds = JSON.parse(raw) as {
      project_id?: string;
      client_email: string;
      private_key: string;
    };
    app = initializeApp(
      {
        credential: cert({
          projectId: creds.project_id || status.projectId,
          clientEmail: creds.client_email,
          privateKey: creds.private_key.replace(/\\n/g, '\n'),
        }),
        projectId: status.projectId,
      },
      appName
    );
  } else {
    app = initializeApp(
      {
        credential: applicationDefault(),
        projectId: status.projectId,
      },
      appName
    );
  }

  const db =
    status.databaseId === '(default)'
      ? getFirestore(app)
      : getFirestore(app, status.databaseId);

  globalAdmin.__nasvenPururupaAdminDb = {
    app,
    db,
    mode: status.mode,
    projectId: status.projectId,
    databaseId: status.databaseId,
  };

  return { ok: true, db, status };
}
