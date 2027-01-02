'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Database,
  FileAudio,
  Film,
  Home,
  Languages,
  ListChecks,
  LogOut,
  Moon,
  Plus,
  ScanText,
  Search,
  Shield,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { getMediaBlob } from '@/lib/adapters/indexeddb-store';
import { createRepository } from '@/lib/adapters/storage-adapter';
import {
  createDefaultPreferences,
  exportAccountDataJson,
  updateMarketingConsent,
} from '@/lib/consent';
import { t } from '@/lib/i18n';
import {
  getJyotishTemplate,
  type JyotishApprovalStatus,
  type JyotishTemplateId,
} from '@/lib/jyotish-templates';
import type { SkillId } from '@/lib/skills';
import { reconcileUnchangedProjectRevisions } from '@/lib/workspace-project-reconcile';
import {
  createJob,
  findExistingIdempotentJob,
  generateIdempotencyKey,
  transitionJob,
} from '@/lib/jobs';
import type {
  AspectRatio,
  ConsentEvent,
  MediaAsset,
  ProcessingJob,
  Project,
  SubtitleCue,
  UserPreferences,
} from '@/lib/types';
import { AccountDocsView } from './AccountDocsView';
import { AIToolsView } from './AIToolsView';
import { ChatWorkspace } from './ChatWorkspace';
import { CommandPalette, type CommandPaletteAction } from './CommandPalette';
import { DashboardView } from './DashboardView';
import { ExtractionView } from './ExtractionView';
import { FirestoreErrorBoundary } from './FirestoreErrorBoundary';
import { JobsView } from './JobsView';
import { LoginGateView } from './LoginGateView';
import { NasvenAuthProvider, useNasvenAuth } from './NasvenAuthProvider';
import { OfflineIndicator } from './OfflineIndicator';
import { StudioView } from './StudioView';

type ViewId = 'chat' | 'dashboard' | 'extract' | 'studio' | 'ai' | 'jobs' | 'account';
const emptySubscribe = () => () => {};

function toSafeBlobNamespace(sub: string): string {
  return sub.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'anon';
}

function PururupaAppInner() {
  const {
    user: nasvenUser,
    authReady: nasvenAuthReady,
    configured: nasvenConfigured,
    configError: nasvenConfigError,
    issuerHost: nasvenIssuerHost,
    redirectUri: nasvenRedirectUri,
    authError: nasvenAuthError,
    signingIn: nasvenSigningIn,
    signInWithNasven,
    signOutNasven,
  } = useNasvenAuth();
  const repo = useMemo(() => createRepository(), []);
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [view, setView] = useState<ViewId>('chat');
  // Dashboard ज्योतिष hub से चुनी गई skill — Chat studio उसी के साथ खुलता है।
  const [chatSkillPreset, setChatSkillPreset] = useState<SkillId | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [jobs, setJobs] = useState<ProcessingJob[]>([]);
  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    createDefaultPreferences()
  );
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('saved');

  // Track created object URLs, timers, and latest state refs for deterministic sync
  const createdUrlsRef = useRef<string[]>([]);
  const mediaHydratedRef = useRef(false);
  const projectSyncTimersRef = useRef<Map<string, number>>(new Map());
  const newDialogRef = useRef<HTMLDialogElement | null>(null);
  const inFlightSyncsRef = useRef(0);
  const projectsRef = useRef<Project[]>(projects);
  const jobsRef = useRef<ProcessingJob[]>(jobs);

  // New project dialog
  const [showNewDialog, setShowNewDialog] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newRatio, setNewRatio] = useState<AspectRatio>('16:9');
  const [newJyotishTemplateId, setNewJyotishTemplateId] = useState<JyotishTemplateId | ''>('');
  const [newError, setNewError] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' } | null>(null);

  // Server-side Firestore Admin bridge status (gated by NASVEN Account OIDC session)
  const [dbStatus, setDbStatus] = useState<{
    configured: boolean;
    mode: 'service_account' | 'adc' | 'unconfigured';
    databaseId: string | null;
    reason: string | null;
    syncReady: boolean;
  } | null>(null);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [dbLoading, setDbLoading] = useState(false);
  const [dbSyncing, setDbSyncing] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [lastDbSyncAt, setLastDbSyncAt] = useState<string | null>(null);

  const isDbSyncReady = Boolean(dbStatus?.syncReady);
  const nasvenSub = nasvenUser?.sub ?? '';
  const userBlobPrefix = nasvenSub ? `media_blob_${toSafeBlobNamespace(nasvenSub)}_` : '';
  const locale = preferences.locale;
  const theme = preferences.theme;

  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);

  useEffect(() => {
    jobsRef.current = jobs;
  }, [jobs]);

  const notify = useCallback((msg: string, tone: 'info' | 'error' = 'info') => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 3600);
  }, []);

  const cancelPendingProjectSyncs = useCallback(() => {
    projectSyncTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    projectSyncTimersRef.current.clear();
  }, []);

  // Apply light/dark class on <html>
  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.lang = locale;
  }, [hydrated, theme, locale]);

  // Release all created object URLs and pending timers when the root app unmounts
  useEffect(() => {
    const timers = projectSyncTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
      createdUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      createdUrlsRef.current = [];
    };
  }, []);

  // Keep native <dialog> synchronized with showNewDialog state
  useEffect(() => {
    const dialog = newDialogRef.current;
    if (!dialog) return;
    if (showNewDialog && !dialog.open) {
      dialog.showModal();
    } else if (!showNewDialog && dialog.open) {
      dialog.close();
    }
  }, [showNewDialog]);

  // Fallback light-dismiss for browsers without native <dialog closedby="any">
  useEffect(() => {
    const dialog = newDialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  // Helper: persist a single action to real Firestore via Admin SDK bridge (safe under concurrency)
  const postDbSync = useCallback(
    async (payload: Record<string, unknown>, options?: { silent?: boolean }): Promise<boolean> => {
      if (!isDbSyncReady) return false;
      inFlightSyncsRef.current += 1;
      setSaveState('saving');
      setDbSyncing(true);
      try {
        const res = await fetch('/api/db/sync', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string; syncedAt?: string };
        if (!res.ok) {
          const errText =
            res.status === 403
              ? locale === 'hi'
                ? 'सहेजा नहीं जा सका (HTTP 403: APP_URL डोमेन मिलान आवश्यक)।'
                : 'Save blocked (HTTP 403: APP_URL origin mismatch).'
              : data.error ||
                (locale === 'hi' ? 'Firestore में डेटा सहेजा नहीं जा सका।' : 'Could not save to Firestore.');
          setDbError(errText);
          if (!options?.silent) notify(errText, 'error');
          return false;
        }
        setLastDbSyncAt(data.syncedAt || new Date().toISOString());
        if (inFlightSyncsRef.current <= 1) {
          setDbError(null);
          setSaveState('saved');
        }
        return true;
      } catch {
        const errText =
          locale === 'hi'
            ? 'Firestore सर्वर से संपर्क नहीं हो सका।'
            : 'Could not reach the Firestore sync API.';
        setDbError(errText);
        if (!options?.silent) notify(errText, 'error');
        return false;
      } finally {
        inFlightSyncsRef.current = Math.max(0, inFlightSyncsRef.current - 1);
        setDbSyncing(inFlightSyncsRef.current > 0);
      }
    },
    [isDbSyncReady, locale, notify]
  );

  const saveProfilePreferences = useCallback(
    (
      nextPrefs: UserPreferences,
      options?: { silent?: boolean; updateConsent?: boolean }
    ) => {
      if (!isDbSyncReady) return;
      void postDbSync(
        {
          action: 'save_profile',
          ...(options?.updateConsent ? { updateConsent: true } : {}),
          preferences: {
            displayName: nextPrefs.displayName,
            locale: nextPrefs.locale,
            theme: nextPrefs.theme,
            marketingConsent: nextPrefs.marketingConsent,
            consentVersion: nextPrefs.consentVersion,
            aiRightsConfirmed: nextPrefs.aiRightsConfirmed,
          },
        },
        options?.silent ? { silent: true } : undefined
      );
    },
    [isDbSyncReady, postDbSync]
  );

  // Only hydrate IndexedDB blobs belonging to the signed-in user's namespace (legacy un-namespaced keys skipped for shared-browser isolation)
  const hydrateProjectsWithLocalBlobs = useCallback(
    async (incoming: Project[]) => {
      if (!userBlobPrefix) return incoming;
      const canHydrateKey = (key?: string) => Boolean(key && key.startsWith(userBlobPrefix));
      const needsHydration = incoming.some((p) =>
        p.media.some((m) => canHydrateKey(m.localBlobKey) && !m.url)
      );
      if (!needsHydration) return incoming;

      const scopedInput: Project[] = incoming.map((p) => ({
        ...p,
        media: p.media.map((m) =>
          canHydrateKey(m.localBlobKey) ? m : { ...m, localBlobKey: undefined }
        ),
      }));
      const { projects: restored, createdObjectUrls } = await repo.hydrateProjectMedia(scopedInput);
      createdUrlsRef.current.push(...createdObjectUrls);
      return restored.map((proj, pIdx) => ({
        ...proj,
        media: proj.media.map((asset, mIdx) => {
          const origKey = incoming[pIdx]?.media[mIdx]?.localBlobKey;
          return origKey && !asset.localBlobKey ? { ...asset, localBlobKey: origKey } : asset;
        }),
      }));
    },
    [repo, userBlobPrefix]
  );

  const applyCloudSnapshot = useCallback(
    async (data: {
      syncedAt?: string;
      preferences?: Partial<UserPreferences> | null;
      projects?: Project[];
      jobs?: ProcessingJob[];
      consentHistory?: ConsentEvent[];
    }) => {
      if (data.preferences || Array.isArray(data.consentHistory)) {
        setPreferences((prev) => ({
          ...prev,
          displayName: data.preferences?.displayName ?? prev.displayName,
          locale: data.preferences?.locale ?? prev.locale,
          theme: data.preferences?.theme ?? prev.theme,
          marketingConsent: data.preferences?.marketingConsent ?? prev.marketingConsent,
          consentVersion: data.preferences?.consentVersion ?? prev.consentVersion,
          consentUpdatedAt: data.preferences?.consentUpdatedAt ?? prev.consentUpdatedAt,
          aiRightsConfirmed: data.preferences?.aiRightsConfirmed ?? prev.aiRightsConfirmed,
          authMode: 'official-nasven-oidc',
          consentHistory: Array.isArray(data.consentHistory)
            ? data.consentHistory
            : prev.consentHistory,
        }));
      }
      if (Array.isArray(data.projects)) {
        const realProjects = data.projects.filter((p) => !p?.isDemo);
        const restored = await hydrateProjectsWithLocalBlobs(realProjects);
        projectsRef.current = restored;
        setProjects(restored);
        setActiveProjectId((curr) =>
          restored.some((p) => p.id === curr) ? curr : (restored[0]?.id ?? '')
        );
      }
      if (Array.isArray(data.jobs)) {
        jobsRef.current = data.jobs;
        setJobs(data.jobs);
      }
      setLastDbSyncAt(data.syncedAt || new Date().toISOString());
      setDbError(null);
    },
    [hydrateProjectsWithLocalBlobs]
  );

  // Debounced local cache mirror — gated behind workspaceReady so initial empty state never overwrites saved data
  useEffect(() => {
    if (!hydrated || !workspaceReady) return;
    const timer = window.setTimeout(() => {
      repo.saveProjects(projects);
      if (!isDbSyncReady) setSaveState('saved');
    }, 350);
    return () => window.clearTimeout(timer);
  }, [isDbSyncReady, hydrated, workspaceReady, projects, repo]);

  useEffect(() => {
    if (hydrated && workspaceReady) repo.saveJobs(jobs);
  }, [hydrated, workspaceReady, jobs, repo]);

  useEffect(() => {
    if (hydrated && workspaceReady) repo.savePreferences(preferences);
  }, [hydrated, workspaceReady, preferences, repo]);

  // Automatic real Firestore connection & pull on login (no demo data fallback)
  useEffect(() => {
    if (!hydrated || !nasvenSub) return;
    let cancelled = false;
    async function connectAndPullFirestore() {
      setDbLoading(true);
      setDbError(null);
      const restoreLocalCache = async (prefs: UserPreferences) => {
        if (mediaHydratedRef.current) return;
        mediaHydratedRef.current = true;
        const cachedProjects = repo.loadProjects();
        const restored = await hydrateProjectsWithLocalBlobs(cachedProjects);
        const cachedJobs = repo.loadJobs();
        if (!cancelled) {
          projectsRef.current = restored;
          jobsRef.current = cachedJobs;
          setPreferences(prefs);
          setProjects(restored);
          setActiveProjectId(restored[0]?.id ?? '');
          setJobs(cachedJobs);
        }
      };
      try {
        const savedPrefs = repo.loadPreferences();
        const statusRes = await fetch('/api/db/status', { credentials: 'include' });
        if (!statusRes.ok) {
          await restoreLocalCache(savedPrefs);
          if (!cancelled) {
            setDbError(
              locale === 'hi'
                ? 'डेटाबेस स्थिति प्राप्त नहीं हो सकी।'
                : 'Could not read database status.'
            );
          }
          return;
        }
        const statusData = (await statusRes.json()) as {
          configured: boolean;
          mode: 'service_account' | 'adc' | 'unconfigured';
          databaseId: string | null;
          reason: string | null;
          syncReady: boolean;
        };
        if (cancelled) return;
        setDbStatus(statusData);

        if (statusData.syncReady) {
          const syncRes = await fetch('/api/db/sync', { credentials: 'include' });
          const syncData = (await syncRes.json().catch(() => ({}))) as {
            error?: string;
            syncedAt?: string;
            preferences?: Partial<UserPreferences> | null;
            projects?: Project[];
            jobs?: ProcessingJob[];
            consentHistory?: ConsentEvent[];
          };
          if (cancelled) return;
          if (!syncRes.ok) {
            await restoreLocalCache(savedPrefs);
            if (!cancelled) {
              setDbError(
                syncData.error ||
                  (locale === 'hi' ? 'Firestore से डेटा लोड नहीं हो सका।' : 'Failed to load data from Firestore.')
              );
            }
            return;
          }
          if (!syncData.preferences) {
            setPreferences(savedPrefs);
          }
          await applyCloudSnapshot(syncData);
        } else {
          await restoreLocalCache(savedPrefs);
        }
      } catch {
        await restoreLocalCache(repo.loadPreferences());
        if (!cancelled) {
          setDbError(
            locale === 'hi'
              ? 'Firestore सर्वर से संपर्क नहीं हो सका।'
              : 'Could not connect to Firestore sync server.'
          );
        }
      } finally {
        if (!cancelled) {
          setDbLoading(false);
          setWorkspaceReady(true);
        }
      }
    }
    void connectAndPullFirestore();
    return () => {
      cancelled = true;
    };
    // Intentionally keyed on hydrated + nasvenSub so locale toggles do not re-fetch the full database.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, nasvenSub]);

  // Global Ctrl/Cmd + K shortcut for the Command Palette (authenticated only)
  useEffect(() => {
    if (!nasvenSub) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.isComposing) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [nasvenSub]);

  const handlePushToCloud = useCallback(async () => {
    const submittedProjects = projects.slice(0, 30);
    setDbSyncing(true);
    try {
      const res = await fetch('/api/db/sync', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'push_workspace',
          preferences: {
            displayName: preferences.displayName,
            locale: preferences.locale,
            theme: preferences.theme,
            marketingConsent: preferences.marketingConsent,
            consentVersion: preferences.consentVersion,
            aiRightsConfirmed: preferences.aiRightsConfirmed,
          },
          projects: submittedProjects,
          jobs: jobs.slice(0, 30),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { code?: string; error?: string; syncedAt?: string; unchangedProjectRevisions?: unknown };
      if (!res.ok) {
        const msg =
          data.code === 'REVISION_CONFLICT'
            ? locale === 'hi'
              ? 'एक या अधिक प्रोजेक्ट दूसरे टैब या डिवाइस से अपडेट हो चुके हैं। अपना काम सुरक्षित रखें और क्लाउड प्रोजेक्ट की समीक्षा करें।'
              : 'One or more projects changed in another tab or device. Keep your local edits safe and review the cloud projects before syncing.'
            : data.error ||
              (locale === 'hi'
                ? 'Firestore में डेटा सहेजा नहीं जा सका।'
                : 'Could not save data to Firestore.');
        setDbError(msg);
        notify(msg, 'error');
        return;
      }
      const previous = projectsRef.current;
      const reconciled = reconcileUnchangedProjectRevisions(
        previous, submittedProjects, data.unchangedProjectRevisions
      );
      if (reconciled !== previous) {
        reconciled.forEach((project, i) => {
          if (project === previous[i]) return;
          // The server has already acknowledged this exact content. Do not
          // send a pending autosave with its superseded revision.
          const timer = projectSyncTimersRef.current.get(project.id);
          if (timer !== undefined) window.clearTimeout(timer);
          projectSyncTimersRef.current.delete(project.id);
        });
        projectsRef.current = reconciled;
        setProjects(reconciled);
      }
      setDbError(null);
      setLastDbSyncAt(data.syncedAt || new Date().toISOString());
      notify(
        locale === 'hi'
          ? 'आपका वास्तविक कार्यक्षेत्र Firestore में सिंक हो गया।'
          : 'Your workspace has been synced to Firestore.'
      );
    } catch {
      const msg =
        locale === 'hi'
          ? 'Firestore सर्वर से संपर्क नहीं हो सका।'
          : 'Could not reach the Firestore server.';
      setDbError(msg);
      notify(msg, 'error');
    } finally {
      setDbSyncing(false);
    }
  }, [jobs, locale, notify, preferences, projects]);

  const handlePullFromCloud = useCallback(async () => {
    setDbSyncing(true);
    try {
      const res = await fetch('/api/db/sync', { credentials: 'include' });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        syncedAt?: string;
        preferences?: Partial<UserPreferences> | null;
        projects?: Project[];
        jobs?: ProcessingJob[];
        consentHistory?: ConsentEvent[];
      };
      if (!res.ok) {
        const msg =
          data.error ||
          (locale === 'hi'
            ? 'Firestore से डेटा लोड नहीं हो सका।'
            : 'Could not load data from Firestore.');
        setDbError(msg);
        notify(msg, 'error');
        return;
      }
      await applyCloudSnapshot(data);
      notify(
        locale === 'hi'
          ? 'Firestore से ताज़ा वास्तविक डेटा लोड हो गया।'
          : 'Loaded latest workspace data from Firestore.'
      );
    } catch {
      const msg =
        locale === 'hi'
          ? 'Firestore सर्वर से संपर्क नहीं हो सका।'
          : 'Could not reach the Firestore server.';
      setDbError(msg);
      notify(msg, 'error');
    } finally {
      setDbSyncing(false);
    }
  }, [applyCloudSnapshot, locale, notify]);

  const activeProject =
    projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null;

  const scheduleProjectSync = useCallback(
    (projectToSave: Project) => {
      if (!isDbSyncReady) return;
      const existing = projectSyncTimersRef.current.get(projectToSave.id);
      if (existing) window.clearTimeout(existing);
      const timerId = window.setTimeout(() => {
        projectSyncTimersRef.current.delete(projectToSave.id);
        void postDbSync({ action: 'upsert_project', project: projectToSave }, { silent: true });
      }, 650);
      projectSyncTimersRef.current.set(projectToSave.id, timerId);
    },
    [isDbSyncReady, postDbSync]
  );

  const handleUpdateProject = useCallback(
    (updated: Project) => {
      setSaveState('saving');
      const existing = projectsRef.current.find((p) => p.id === updated.id);
      if (!existing) return;
      const nextProject: Project = {
        ...updated,
        isDemo: false,
        revision: (existing.revision ?? 0) + 1,
      };
      const nextProjects = projectsRef.current.map((p) =>
        p.id === updated.id ? nextProject : p
      );
      projectsRef.current = nextProjects;
      setProjects(nextProjects);
      scheduleProjectSync(nextProject);
    },
    [scheduleProjectSync]
  );

  const openNewProjectDialog = (
    presetRatio?: AspectRatio,
    presetTitle?: string,
    presetJyotishTemplateId?: JyotishTemplateId
  ) => {
    if (presetRatio) setNewRatio(presetRatio);
    if (presetTitle) setNewTitle(presetTitle);
    setNewJyotishTemplateId(presetJyotishTemplateId ?? '');
    setNewError('');
    setShowNewDialog(true);
  };

  /** अनुमोदन स्थिति बदलना (revision bump handleUpdateProject करता है)। */
  const handleSetProjectApproval = useCallback(
    (projectId: string, status: JyotishApprovalStatus) => {
      const existing = projectsRef.current.find((p) => p.id === projectId);
      if (!existing?.jyotishTemplateId) return;
      handleUpdateProject({
        ...existing,
        approvalStatus: status,
        approvedAt: status === 'approved' ? new Date().toISOString() : null,
      });
    },
    [handleUpdateProject]
  );

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) {
      setNewError(
        locale === 'hi' ? 'कृपया प्रोजेक्ट का नाम दर्ज करें।' : 'Please enter a project name.'
      );
      return;
    }

    const now = new Date().toISOString();
    const id = `proj_${Date.now()}`;
    const created: Project = {
      id,
      title,
      description:
        newDesc.trim() ||
        (locale === 'hi' ? 'नया वास्तविक मीडिया प्रोजेक्ट' : 'New media project'),
      aspectRatio: newRatio,
      status: 'draft',
      isDemo: false,
      revision: 1,
      jyotishTemplateId: newJyotishTemplateId ? newJyotishTemplateId : undefined,
      jyotishSourceCitation: undefined,
      approvalStatus: newJyotishTemplateId ? 'draft' : undefined,
      approvalNote: undefined,
      approvedAt: null,
      media: [],
      activeMediaId: null,
      activeAudioId: null,
      subtitles: [],
      edit: {
        aspectRatio: newRatio,
        zoom: 1,
        panX: 0,
        panY: 0,
        brightness: 100,
        contrast: 100,
        saturation: 100,
        trimStartSec: 0,
        trimEndSec: 10,
        outputWidth: 1280,
      },
      audio: {
        volume: 100,
        muted: false,
        highPassCleanup: false,
        voiceBoost: false,
      },
      createdAt: now,
      updatedAt: now,
    };

    const nextCreated = [created, ...projectsRef.current];
    projectsRef.current = nextCreated;
    setWorkspaceReady(true);
    setProjects(nextCreated);
    setActiveProjectId(created.id);
    setNewTitle('');
    setNewDesc('');
    setNewJyotishTemplateId('');
    setNewError('');
    setShowNewDialog(false);
    setView('studio');
    notify(
      locale === 'hi' ? `"${title}" प्रोजेक्ट बनाया गया।` : `Created project "${title}".`
    );
    if (isDbSyncReady) {
      void postDbSync({ action: 'upsert_project', project: created });
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    const pendingTimer = projectSyncTimersRef.current.get(projectId);
    if (pendingTimer) {
      window.clearTimeout(pendingTimer);
      projectSyncTimersRef.current.delete(projectId);
    }
    const target = projectsRef.current.find((p) => p.id === projectId);
    if (target) {
      for (const m of target.media) {
        if (m.url.startsWith('blob:')) URL.revokeObjectURL(m.url);
        if (m.localBlobKey && userBlobPrefix && m.localBlobKey.startsWith(userBlobPrefix)) {
          await repo.removeMediaBlob(m.localBlobKey);
        }
      }
    }
    const nextProjects = projectsRef.current.filter((p) => p.id !== projectId);
    projectsRef.current = nextProjects;
    setProjects(nextProjects);
    if (activeProjectId === projectId) {
      setActiveProjectId(nextProjects[0]?.id ?? '');
    }
    notify(locale === 'hi' ? 'प्रोजेक्ट हटा दिया गया।' : 'Project deleted.');
    if (isDbSyncReady) {
      void postDbSync({ action: 'delete_project', projectId });
    }
  };

  const handleRecordExportJob = useCallback(
    (label: string, kind: 'export_image' | 'export_subtitles' | 'export_project') => {
      const projId = activeProject?.id ?? 'workspace';
      const idemKey = generateIdempotencyKey(kind, projId, `${label}:${Date.now()}`);
      const queued = createJob({
        projectId: projId,
        kind,
        label,
        provider: locale === 'hi' ? 'ब्राउज़र (लोकल)' : 'Browser (Local)',
        idempotencyKey: idemKey,
      });
      const completed = transitionJob(transitionJob(queued, 'running', { progress: 60 }), 'completed');
      const nextJobs = [completed, ...jobsRef.current];
      jobsRef.current = nextJobs;
      setJobs(nextJobs);
      if (isDbSyncReady) {
        void postDbSync({ action: 'upsert_job', job: completed }, { silent: true });
      }
    },
    [activeProject?.id, isDbSyncReady, locale, postDbSync]
  );

  /**
   * 9:16 MP4 render (slice-4 v1): server job रिकॉर्ड + Python FFmpeg worker।
   * सफलता पर MP4 blob स्थानीय रूप से सहेजकर project media में (सक्रिय) जुड़ता है;
   * server job cloud sync से Jobs सूची में आएगा। Durable queue/GCS अगले चरण में।
   */
  const handleRenderMp4 = useCallback(
    async (projectId: string, mediaAsset: MediaAsset, audioAsset: MediaAsset | null): Promise<boolean> => {
      const proj = projectsRef.current.find((p) => p.id === projectId);
      if (!proj) return false;
      if (proj.jyotishTemplateId && proj.approvalStatus !== 'approved') {
        notify(
          locale === 'hi'
            ? 'ज्योतिष प्रोजेक्ट का रेंडर केवल स्वीकृत स्थिति में होगा।'
            : 'Jyotish projects can be rendered only in approved status.',
          'error'
        );
        return false;
      }

      const loadBlob = async (asset: MediaAsset): Promise<Blob | null> => {
        if (asset.localBlobKey) {
          const local = await getMediaBlob(asset.localBlobKey).catch(() => null);
          if (local) return local;
        }
        if (/^https:\/\//i.test(asset.url)) {
          try {
            const resp = await fetch(asset.url);
            if (resp.ok) return await resp.blob();
          } catch {
            return null;
          }
        }
        return null;
      };

      const mediaBlob = await loadBlob(mediaAsset);
      if (!mediaBlob) {
        notify(
          locale === 'hi'
            ? 'मीडिया इस डिवाइस पर उपलब्ध नहीं है — उसे पुनः जोड़ें या सहेजें।'
            : 'Media is not available on this device — add or save it again.',
          'error'
        );
        return false;
      }
      const audioBlob = audioAsset ? await loadBlob(audioAsset) : null;
      if (audioAsset && !audioBlob) {
        notify(
          locale === 'hi'
            ? 'सक्रिय ऑडियो इस डिवाइस पर उपलब्ध नहीं है — उसे पुनः जोड़ें या सहेजें।'
            : 'Active audio is not available on this device — add or save it again.',
          'error'
        );
        return false;
      }

      const idemKey = generateIdempotencyKey(
        'render_mp4',
        proj.id,
        `${proj.revision ?? 1}:${mediaAsset.id}:${audioAsset?.id ?? 'noaudio'}`
      );
      const form = new FormData();
      form.append(
        'media',
        new File([mediaBlob], mediaAsset.name || 'media', { type: mediaBlob.type || mediaAsset.mimeType }),
        mediaAsset.name || 'media'
      );
      if (audioBlob && audioAsset) {
        form.append(
          'audio',
          new File([audioBlob], audioAsset.name || 'audio', {
            type: audioBlob.type || audioAsset.mimeType || 'audio/wav',
          }),
          audioAsset.name || 'audio'
        );
      }
      form.append('projectId', proj.id);
      form.append('idempotencyKey', idemKey);
      form.append('title', proj.title);
      form.append('brandingText', 'NASVEN Pururupa');
      form.append('subtitlesJson', JSON.stringify(proj.subtitles ?? []));

      notify(locale === 'hi' ? 'MP4 रेंडर शुरू हो रहा है…' : 'Starting MP4 render…');
      try {
        const res = await fetch('/api/render/mp4', {
          method: 'POST',
          body: form,
          credentials: 'include',
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(
            typeof data.error === 'string' && data.error
              ? data.error
              : locale === 'hi'
                ? 'रेंडर अनुरोध विफल रहा।'
                : 'Render request failed.'
          );
        }
        const blob = await res.blob();
        if (!blob.size) {
          throw new Error(locale === 'hi' ? 'रेंडर आउटपुट खाली है।' : 'Render output is empty.');
        }

        const assetId = `render_${Date.now()}`;
        const url = URL.createObjectURL(blob);
        createdUrlsRef.current.push(url);
        const localBlobKey =
          (await repo.persistMediaBlob(
            nasvenSub ? `${toSafeBlobNamespace(nasvenSub)}_${assetId}` : assetId,
            blob
          )) ?? undefined;
        const asset: MediaAsset = {
          id: assetId,
          name: `${proj.title.slice(0, 60)}-render.mp4`,
          kind: 'video',
          mimeType: 'video/mp4',
          sizeBytes: blob.size,
          url,
          localBlobKey,
          durationSec: mediaAsset.durationSec,
          source: 'ai_generated',
          createdAt: new Date().toISOString(),
        };
        const latest = projectsRef.current.find((p) => p.id === projectId) ?? proj;
        handleUpdateProject({
          ...latest,
          media: [asset, ...latest.media],
          activeMediaId: asset.id,
          updatedAt: new Date().toISOString(),
        });
        notify(
          locale === 'hi'
            ? 'MP4 रेंडर तैयार है — project media में जुड़ गया।'
            : 'MP4 render ready — added to project media.'
        );
        return true;
      } catch (err) {
        notify(
          err instanceof Error
            ? err.message
            : locale === 'hi'
              ? 'रेंडर अनुरोध विफल रहा।'
              : 'Render request failed.',
          'error'
        );
        return false;
      }
    },
    [handleUpdateProject, locale, nasvenSub, notify, repo]
  );

  const handleRunTrackedJob = useCallback(
    async <T,>(params: {
      projectId: string;
      kind: 'ai_assist' | 'ai_tts' | 'ai_transcribe';
      label: string;
      provider: string;
      signature: string;
      executor: () => Promise<T>;
    }): Promise<T | null> => {
      const idemKey = generateIdempotencyKey(params.kind, params.projectId, params.signature);
      const duplicate = findExistingIdempotentJob(jobsRef.current, idemKey);
      if (duplicate) {
        notify(
          locale === 'hi'
            ? 'यह कार्य पहले से कतार में चल रहा है (Idempotency सुरक्षा)।'
            : 'This job is already active (idempotency guard).',
          'error'
        );
        return null;
      }

      const queued = createJob({
        projectId: params.projectId,
        kind: params.kind,
        label: params.label,
        provider: params.provider,
        idempotencyKey: idemKey,
      });
      const running = transitionJob(queued, 'running', { progress: 25 });
      const startedJobs = [running, ...jobsRef.current];
      jobsRef.current = startedJobs;
      setJobs(startedJobs);
      if (isDbSyncReady) {
        void postDbSync({ action: 'upsert_job', job: running }, { silent: true });
      }

      try {
        const result = await params.executor();
        const done = transitionJob(running, 'completed');
        const doneJobs = jobsRef.current.map((j) => (j.id === running.id ? done : j));
        jobsRef.current = doneJobs;
        setJobs(doneJobs);
        if (isDbSyncReady) {
          void postDbSync({ action: 'upsert_job', job: done }, { silent: true });
        }
        notify(`${params.label} ${locale === 'hi' ? 'पूर्ण हुआ।' : 'completed.'}`);
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error';
        const failed = transitionJob(running, 'failed', { errorMessage: msg });
        const failedJobs = jobsRef.current.map((j) => (j.id === running.id ? failed : j));
        jobsRef.current = failedJobs;
        setJobs(failedJobs);
        if (isDbSyncReady) {
          void postDbSync({ action: 'upsert_job', job: failed }, { silent: true });
        }
        throw err;
      }
    },
    [isDbSyncReady, locale, notify, postDbSync]
  );

  const handleRetryJob = (jobId: string) => {
    const existing = jobsRef.current.find((j) => j.id === jobId);
    if (!existing) return;
    let updatedJob: ProcessingJob | null = null;
    try {
      updatedJob = transitionJob(existing, 'queued');
    } catch {
      return;
    }
    const nextJobs = jobsRef.current.map((j) => (j.id === jobId ? updatedJob! : j));
    jobsRef.current = nextJobs;
    setJobs(nextJobs);
    if (isDbSyncReady) {
      void postDbSync({ action: 'upsert_job', job: updatedJob }, { silent: true });
    }
    notify(
      locale === 'hi'
        ? 'कार्य पुनः कतार में रखा गया। कृपया AI टूल्स से दोबारा चलाएँ।'
        : 'Job re-queued. Please re-run from AI Tools.'
    );
  };

  const handleCancelJob = (jobId: string) => {
    const existing = jobsRef.current.find((j) => j.id === jobId);
    if (!existing) return;
    let updatedJob: ProcessingJob | null = null;
    try {
      updatedJob = transitionJob(existing, 'cancelled');
    } catch {
      return;
    }
    const nextJobs = jobsRef.current.map((j) => (j.id === jobId ? updatedJob! : j));
    jobsRef.current = nextJobs;
    setJobs(nextJobs);
    if (isDbSyncReady) {
      void postDbSync({ action: 'upsert_job', job: updatedJob }, { silent: true });
    }
    notify(locale === 'hi' ? 'कार्य रद्द कर दिया गया।' : 'Job cancelled.');
  };

  const handleClearFinishedJobs = () => {
    const toRemove = jobsRef.current.filter(
      (j) => j.status === 'completed' || j.status === 'failed' || j.status === 'cancelled'
    );
    const remaining = jobsRef.current.filter(
      (j) => j.status === 'queued' || j.status === 'running'
    );
    jobsRef.current = remaining;
    setJobs(remaining);
    if (isDbSyncReady && toRemove.length > 0) {
      void (async () => {
        const batchSize = 10;
        for (let i = 0; i < toRemove.length; i += batchSize) {
          const chunk = toRemove.slice(i, i + batchSize);
          await Promise.all(
            chunk.map((job) =>
              postDbSync({ action: 'delete_job', jobId: job.id }, { silent: true })
            )
          );
        }
      })();
    }
    notify(locale === 'hi' ? 'पूर्ण व रद्द कार्य हटा दिए गए।' : 'Cleared finished jobs.');
  };

  const handleAddAudioAsset = (asset: MediaAsset) => {
    if (!activeProject) return;
    handleUpdateProject({
      ...activeProject,
      media: [asset, ...activeProject.media],
      activeAudioId: asset.id,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAppendSubtitles = (cues: SubtitleCue[]) => {
    if (!activeProject) return;
    handleUpdateProject({
      ...activeProject,
      subtitles: [...activeProject.subtitles, ...cues].sort((a, b) => a.startSec - b.startSec),
      updatedAt: new Date().toISOString(),
    });
    notify(
      locale === 'hi'
        ? `${cues.length} सबटाइटल पंक्तियाँ जोड़ी गईं।`
        : `Added ${cues.length} subtitle cues.`
    );
    setView('studio');
  };

  const handleExportAccountData = () => {
    const json = exportAccountDataJson({ preferences, projects, jobs });
    const bytes = new TextEncoder().encode(json);
    const blob = new Blob([bytes], { type: 'application/octet-stream' });
    const objectUrl = URL.createObjectURL(blob);
    let verifiedUrl = '';
    try {
      const parsed = new URL(objectUrl);
      if (parsed.protocol === 'blob:' && parsed.origin === window.location.origin) {
        verifiedUrl = parsed.toString();
      }
    } catch {
      verifiedUrl = '';
    }
    if (!verifiedUrl) {
      URL.revokeObjectURL(objectUrl);
      notify(
        locale === 'hi' ? 'सुरक्षित डाउनलोड URL सत्यापित नहीं हो सका।' : 'Could not verify safe download URL.',
        'error'
      );
      return;
    }
    const safeName = `nasven-pururupa-export-${new Date().toISOString().slice(0, 10)}.json`
      .replace(/[\r\n<>:"/\\|?*]+/g, '_');
    const a = document.createElement('a');
    a.href = verifiedUrl;
    a.download = safeName;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    notify(locale === 'hi' ? 'डेटा JSON में डाउनलोड हो गया।' : 'Account data exported as JSON.');
  };

  const handleResetWorkspace = async () => {
    cancelPendingProjectSyncs();
    setWorkspaceReady(false);
    mediaHydratedRef.current = false;
    createdUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    createdUrlsRef.current = [];
    await repo.clearAll();
    projectsRef.current = [];
    jobsRef.current = [];
    setProjects([]);
    setActiveProjectId('');
    setJobs([]);
    setPreferences(createDefaultPreferences());
    notify(
      locale === 'hi'
        ? 'स्थानीय डेटा और IndexedDB मीडिया साफ़ कर दिए गए (Firestore क्लाउड डेटा सुरक्षित है)।'
        : 'Local data and IndexedDB media cleared (Firestore cloud data remains intact).'
    );
  };

  const handleSignOut = useCallback(async () => {
    cancelPendingProjectSyncs();
    setWorkspaceReady(false);
    mediaHydratedRef.current = false;
    setPaletteOpen(false);
    let serverSignedOut = false;
    try {
      serverSignedOut = await signOutNasven();
    } finally {
      createdUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      createdUrlsRef.current = [];
      await repo.clearAll();
      projectsRef.current = [];
      jobsRef.current = [];
      setProjects([]);
      setJobs([]);
      setActiveProjectId('');
      setDbStatus(null);
      setDbError(null);
      setLastDbSyncAt(null);
      setPreferences(createDefaultPreferences());
      if (serverSignedOut) {
        notify(locale === 'hi' ? 'साइन आउट हो गए।' : 'Signed out.');
      } else {
        notify(
          locale === 'hi'
            ? 'सर्वर सत्र समाप्त नहीं हो सका। स्थानीय डेटा साफ़ कर दिया गया है; कृपया फिर प्रयास करें या ब्राउज़र बंद कर दें।'
            : 'Server session could not be ended. Local data was cleared; please retry or close the browser.',
          'error'
        );
      }
    }
  }, [cancelPendingProjectSyncs, locale, notify, repo, signOutNasven]);

  const navItems: Array<{ id: ViewId; label: string; icon: typeof Home }> = [
    { id: 'chat', label: locale === 'hi' ? 'AI चैट' : 'AI Chat', icon: Sparkles },
    { id: 'dashboard', label: t(locale, 'navDashboard'), icon: Home },
    { id: 'extract', label: t(locale, 'navExtract'), icon: ScanText },
    { id: 'studio', label: t(locale, 'navStudio'), icon: Film },
    { id: 'ai', label: t(locale, 'navAI'), icon: FileAudio },
    { id: 'jobs', label: t(locale, 'navJobs'), icon: ListChecks },
    { id: 'account', label: t(locale, 'navAccount'), icon: Shield },
  ];

  const commandActions: CommandPaletteAction[] = [
    {
      id: 'nav-chat',
      group: 'navigate',
      labelHi: 'AI चैट व स्किल्स स्टूडियो खोलें',
      labelEn: 'Open AI Chat & Skills Studio',
      hintHi: 'स्लैश कमांड (/) और ms मीटरिंग',
      hintEn: 'Slash commands (/) & ms metering',
      keywords: ['chat', 'ai', 'skills', 'script', 'tts', 'चैट', 'स्किल', 'स्क्रिप्ट'],
      icon: Sparkles,
      onSelect: () => setView('chat'),
    },
    {
      id: 'nav-dashboard',
      group: 'navigate',
      labelHi: 'डैशबोर्ड खोलें',
      labelEn: 'Open Dashboard',
      hintHi: 'होम व प्रोजेक्ट लाइब्रेरी',
      hintEn: 'Home & project library',
      keywords: ['home', 'dashboard', 'होम', 'डैशबोर्ड', 'projects', 'प्रोजेक्ट'],
      icon: Home,
      onSelect: () => setView('dashboard'),
    },
    {
      id: 'nav-extract',
      group: 'navigate',
      labelHi: 'मल्टी-फ़ॉर्मेट एक्सट्रैक्शन हब',
      labelEn: 'Multi-Format Extraction Hub',
      hintHi: 'PDF, DOCX, TXT, छवि, ऑडियो व वीडियो',
      hintEn: 'PDF, DOCX, TXT, image, audio & video',
      keywords: ['extract', 'pdf', 'docx', 'csv', 'json', 'srt', 'vtt', 'एक्सट्रैक्ट', 'निकालें', 'एक स्रोत'],
      icon: ScanText,
      onSelect: () => setView('extract'),
    },
    {
      id: 'nav-studio',
      group: 'navigate',
      labelHi: 'संपादन स्टूडियो खोलें',
      labelEn: 'Open Studio',
      hintHi: 'क्रॉप, फ़िल्टर, ट्रिम व सबटाइटल',
      hintEn: 'Crop, filters, trim & subtitles',
      keywords: ['studio', 'edit', 'video', 'subtitle', 'स्टूडियो', 'संपादन', 'सबटाइटल', 'वीडियो'],
      icon: Film,
      onSelect: () => setView('studio'),
    },
    {
      id: 'nav-ai',
      group: 'navigate',
      labelHi: 'AI टूल्स व वॉइसओवर',
      labelEn: 'AI Tools & Voiceover',
      hintHi: 'स्क्रिप्ट, TTS व ट्रांसक्रिप्शन',
      hintEn: 'Script assist, TTS & transcription',
      keywords: ['ai', 'tts', 'voice', 'transcribe', 'वॉइसओवर', 'स्क्रिप्ट', 'ट्रांसक्रिप्शन'],
      icon: FileAudio,
      onSelect: () => setView('ai'),
    },
    {
      id: 'nav-jobs',
      group: 'navigate',
      labelHi: 'कार्य कतार देखें',
      labelEn: 'Open Processing Queue',
      hintHi: 'प्रोसेसिंग व निर्यात इतिहास',
      hintEn: 'Processing & export history',
      keywords: ['jobs', 'queue', 'history', 'कतार', 'जॉब्स', 'निर्यात'],
      icon: ListChecks,
      onSelect: () => setView('jobs'),
    },
    {
      id: 'nav-account',
      group: 'navigate',
      labelHi: 'खाता, सहमति व नियम',
      labelEn: 'Account, Consent & Docs',
      hintHi: 'सुरक्षा, लागत व लाइसेंस',
      hintEn: 'Security, costs & license',
      keywords: ['account', 'docs', 'rules', 'privacy', 'खाता', 'नियम', 'लाइसेंस', 'सहमति'],
      icon: Shield,
      onSelect: () => setView('account'),
    },
    {
      id: 'act-new-project',
      group: 'action',
      labelHi: 'नया प्रोजेक्ट बनाएँ',
      labelEn: 'Create New Project',
      keywords: ['new', 'create', 'project', 'नया', 'प्रोजेक्ट', 'बनाएँ'],
      icon: Plus,
      onSelect: () => openNewProjectDialog(),
    },
    {
      id: 'act-toggle-theme',
      group: 'action',
      labelHi: theme === 'dark' ? 'लाइट थीम चालू करें' : 'डार्क थीम चालू करें',
      labelEn: theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme',
      keywords: ['theme', 'dark', 'light', 'mode', 'थीम', 'डार्क', 'लाइट'],
      icon: theme === 'dark' ? Sun : Moon,
      onSelect: () => {
        const nextPrefs: UserPreferences = {
          ...preferences,
          theme: preferences.theme === 'dark' ? 'light' : 'dark',
        };
        setPreferences(nextPrefs);
        saveProfilePreferences(nextPrefs, { silent: true });
      },
    },
    {
      id: 'act-toggle-locale',
      group: 'action',
      labelHi: 'भाषा English में बदलें',
      labelEn: 'Switch language to Hindi (हिंदी)',
      keywords: ['language', 'locale', 'hindi', 'english', 'भाषा', 'हिंदी'],
      icon: Languages,
      onSelect: () => {
        const nextPrefs: UserPreferences = {
          ...preferences,
          locale: preferences.locale === 'hi' ? 'en' : 'hi',
        };
        setPreferences(nextPrefs);
        saveProfilePreferences(nextPrefs, { silent: true });
      },
    },
    {
      id: 'act-signout',
      group: 'action',
      labelHi: 'साइन आउट करें',
      labelEn: 'Sign Out',
      keywords: ['sign out', 'logout', 'exit', 'साइन आउट', 'लॉग आउट'],
      icon: LogOut,
      onSelect: () => {
        void handleSignOut();
      },
    },
  ];

  if (!hydrated || !nasvenAuthReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f6f7f9] dark:bg-[#0f1218] px-4 text-sm text-slate-600 dark:text-slate-400">
        {locale === 'hi' ? 'सत्र सत्यापित किया जा रहा है…' : 'Verifying session…'}
      </div>
    );
  }

  if (!nasvenUser) {
    return (
      <LoginGateView
        locale={locale}
        theme={theme}
        configured={nasvenConfigured}
        configError={nasvenConfigError}
        issuerHost={nasvenIssuerHost}
        authError={nasvenAuthError}
        signingIn={nasvenSigningIn}
        onSignIn={() => {
          void signInWithNasven();
        }}
        onToggleLocale={() =>
          setPreferences((p) => ({ ...p, locale: p.locale === 'hi' ? 'en' : 'hi' }))
        }
        onToggleTheme={() =>
          setPreferences((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' }))
        }
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col text-slate-900 dark:text-slate-100 pb-16 md:pb-0 transition-colors">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-white/60 dark:border-slate-800/80 bg-white/75 dark:bg-[#0f1422]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-2 sm:gap-6 px-3 sm:px-6">
          <button
            type="button"
            onClick={() => setView('chat')}
            className="inline-flex items-center gap-2 text-base font-bold tracking-tight whitespace-nowrap shrink-0"
          >
            <span className="brand-gradient inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold text-white shadow-sm">
              पु
            </span>
            <span className="brand-gradient-text">{t(locale, 'brand')}</span>
          </button>

          <nav
            aria-label={locale === 'hi' ? 'मुख्य नेविगेशन' : 'Main navigation'}
            className="hidden md:flex items-center gap-3.5 lg:gap-5 text-xs lg:text-sm font-medium text-slate-600 dark:text-slate-400"
          >
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? 'border-indigo-600 dark:border-cyan-400 text-slate-900 dark:text-slate-50 font-semibold'
                      : 'border-transparent hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span
              title={
                dbError
                  ? dbError
                  : isDbSyncReady
                    ? `Firestore: ${dbStatus?.databaseId || 'live'}`
                    : t(locale, 'dbOffline')
              }
              className={`hidden xl:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                dbError
                  ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
                  : isDbSyncReady
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <Database className="h-3 w-3" aria-hidden="true" />
              {dbError
                ? locale === 'hi' ? 'DB त्रुटि' : 'DB error'
                : dbLoading || dbSyncing
                  ? locale === 'hi' ? 'सिंक…' : 'Sync…'
                  : isDbSyncReady
                    ? 'Firestore'
                    : locale === 'hi' ? 'कैश' : 'Cache'}
            </span>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label={t(locale, 'commandPaletteHint')}
              title={`${t(locale, 'commandPaletteHint')} (Ctrl/Cmd + K)`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white/75 dark:bg-slate-800/75 px-2 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden xl:inline font-mono text-[10px] text-slate-500 dark:text-slate-400">
                Ctrl K
              </span>
            </button>
            <button
              type="button"
              onClick={() => openNewProjectDialog()}
              className="brand-gradient inline-flex items-center gap-1 sm:gap-1.5 rounded-lg px-2.5 sm:px-3.5 py-2 text-[11px] sm:text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 hover:opacity-95 transition whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t(locale, 'newProject')}
            </button>
            <button
              type="button"
              onClick={() => {
                void handleSignOut();
              }}
              aria-label={locale === 'hi' ? 'साइन आउट' : 'Sign out'}
              title={nasvenUser.name}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white/75 dark:bg-slate-800/75 px-2 sm:px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">
                {locale === 'hi' ? 'साइन आउट' : 'Sign out'}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {!hydrated ? (
          <div className="mx-auto max-w-6xl px-6 py-16 text-sm text-slate-500 dark:text-slate-400">
            {locale === 'hi' ? 'पुरुरूपा लोड हो रहा है…' : 'Loading Pururupa…'}
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={view}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {view === 'chat' && (
                <ChatWorkspace
                  locale={locale}
                  userName={preferences.displayName || nasvenUser.name}
                  hasActiveProject={Boolean(activeProject)}
                  initialSkillId={chatSkillPreset ?? undefined}
                  onNavigate={(next) => setView(next)}
                  onNotify={notify}
                />
              )}

              {view === 'dashboard' && (
                <DashboardView
                  projects={projects}
                  jobs={jobs}
                  activeProjectId={activeProjectId}
                  locale={locale}
                  dbStatus={dbStatus}
                  dbLoading={dbLoading}
                  dbSyncing={dbSyncing}
                  dbError={dbError}
                  lastDbSyncAt={lastDbSyncAt}
                  onOpenProject={(id) => {
                    if (!id) return;
                    setActiveProjectId(id);
                    setView('studio');
                  }}
                  onDeleteProject={handleDeleteProject}
                  onNewProject={openNewProjectDialog}
                  onRefreshFromCloud={() => {
                    void handlePullFromCloud();
                  }}
                  onGoToExtract={() => setView('extract')}
                  onGoToAI={() => setView('ai')}
                  onGoToDocs={() => setView('account')}
                  onOpenJyotishSkill={(skillId) => {
                    setChatSkillPreset(skillId);
                    setView('chat');
                  }}
                  onSetProjectApproval={handleSetProjectApproval}
                />
              )}

              {view === 'extract' && (
                <ExtractionView
                  locale={locale}
                  hasActiveProject={Boolean(activeProject)}
                  onAppendSubtitles={handleAppendSubtitles}
                  onGoToAI={() => setView('ai')}
                />
              )}

              {view === 'studio' && activeProject && (
                <StudioView
                  key={activeProject.id}
                  project={activeProject}
                  locale={locale}
                  saveState={saveState}
                  dbError={dbError}
                  onUpdateProject={handleUpdateProject}
                  onPersistBlob={(id, file) =>
                    repo.persistMediaBlob(
                      nasvenSub ? `${toSafeBlobNamespace(nasvenSub)}_${id}` : id,
                      file
                    )
                  }
                  onDeleteBlob={(blobKey) =>
                    userBlobPrefix && blobKey.startsWith(userBlobPrefix)
                      ? repo.removeMediaBlob(blobKey)
                      : Promise.resolve()
                  }
                  onRegisterObjectUrl={(u) => createdUrlsRef.current.push(u)}
                  onNotify={notify}
                  onRecordExportJob={handleRecordExportJob}
                  onRenderMp4={handleRenderMp4}
                />
              )}

              {view === 'studio' && !activeProject && (
                <div className="mx-auto max-w-xl px-6 py-20 text-center space-y-4">
                  <p className="text-base font-medium text-slate-900 dark:text-slate-100">
                    {t(locale, 'emptyProjectsTitle')}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {t(locale, 'emptyProjectsHint')}
                  </p>
                  <div className="flex flex-wrap justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => openNewProjectDialog()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-4 py-2 text-sm font-medium text-white dark:text-slate-950"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      {t(locale, 'createProject')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setView('extract')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium"
                    >
                      <ScanText className="h-4 w-4" aria-hidden="true" />
                      {t(locale, 'extractSource')}
                    </button>
                  </div>
                </div>
              )}

              {view === 'ai' && activeProject && (
                <AIToolsView
                  projectId={activeProject.id}
                  projectTitle={activeProject.title}
                  rightsConfirmed={preferences.aiRightsConfirmed}
                  onSetRightsConfirmed={(val) => {
                    const nextPrefs = { ...preferences, aiRightsConfirmed: val };
                    setPreferences(nextPrefs);
                    saveProfilePreferences(nextPrefs, { silent: true });
                  }}
                  onRunTrackedJob={handleRunTrackedJob}
                  onAddAudioAsset={handleAddAudioAsset}
                  onAppendSubtitles={handleAppendSubtitles}
                />
              )}

              {view === 'ai' && !activeProject && (
                <div className="mx-auto max-w-xl px-6 py-20 text-center space-y-4">
                  <p className="text-base font-medium text-slate-900 dark:text-slate-100">
                    {t(locale, 'emptyProjectsTitle')}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {t(locale, 'emptyProjectsHint')}
                  </p>
                  <div className="flex flex-wrap justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => openNewProjectDialog()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-4 py-2 text-sm font-medium text-white dark:text-slate-950"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      {t(locale, 'createProject')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setView('extract')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium"
                    >
                      <ScanText className="h-4 w-4" aria-hidden="true" />
                      {t(locale, 'extractSource')}
                    </button>
                  </div>
                </div>
              )}

              {view === 'jobs' && (
                <JobsView
                  jobs={jobs}
                  onRetryJob={handleRetryJob}
                  onCancelJob={handleCancelJob}
                  onClearFinished={handleClearFinishedJobs}
                />
              )}

              {view === 'account' && (
                <AccountDocsView
                  key={`${nasvenUser.sub}:${preferences.displayName}`}
                  preferences={preferences}
                  nasvenUser={nasvenUser}
                  nasvenAuthReady={nasvenAuthReady}
                  nasvenConfigured={nasvenConfigured}
                  nasvenConfigError={nasvenConfigError}
                  nasvenIssuerHost={nasvenIssuerHost}
                  nasvenRedirectUri={nasvenRedirectUri}
                  nasvenAuthError={nasvenAuthError}
                  nasvenSigningIn={nasvenSigningIn}
                  onSignInNasven={() => {
                    void signInWithNasven();
                  }}
                  onSignOutNasven={() => {
                    void handleSignOut();
                  }}
                  onUpdateDisplayName={(name) => {
                    const nextPrefs = { ...preferences, displayName: name };
                    setPreferences(nextPrefs);
                    notify(locale === 'hi' ? 'प्रदर्शन नाम सहेजा गया।' : 'Display name saved.');
                    saveProfilePreferences(nextPrefs);
                  }}
                  onToggleLocale={(nextLocale) => {
                    const nextPrefs = { ...preferences, locale: nextLocale };
                    setPreferences(nextPrefs);
                    saveProfilePreferences(nextPrefs, { silent: true });
                  }}
                  onToggleTheme={(nextTheme) => {
                    const nextPrefs = { ...preferences, theme: nextTheme };
                    setPreferences(nextPrefs);
                    saveProfilePreferences(nextPrefs, { silent: true });
                  }}
                  onToggleMarketingConsent={(granted, source) => {
                    const nextPrefs = updateMarketingConsent(preferences, granted, source);
                    setPreferences(nextPrefs);
                    const latestEvent = nextPrefs.consentHistory[0];
                    if (isDbSyncReady) {
                      saveProfilePreferences(nextPrefs, { updateConsent: true });
                      if (latestEvent) {
                        void postDbSync(
                          {
                            action: 'record_consent',
                            event: {
                              id: latestEvent.id,
                              granted: latestEvent.granted,
                              consentVersion: latestEvent.consentVersion,
                              source: latestEvent.source,
                            },
                          },
                          { silent: true }
                        );
                      }
                    }
                    notify(
                      granted
                        ? locale === 'hi' ? 'मार्केटिंग ईमेल सहमति दर्ज की गई।' : 'Marketing email consent recorded.'
                        : locale === 'hi' ? 'मार्केटिंग ईमेल सहमति वापस ले ली गई।' : 'Marketing email consent withdrawn.'
                    );
                  }}
                  onExportAccountData={handleExportAccountData}
                  onResetWorkspace={handleResetWorkspace}
                  dbStatus={dbStatus}
                  dbSyncing={dbSyncing}
                  dbError={dbError}
                  lastDbSyncAt={lastDbSyncAt}
                  onPushToCloud={() => {
                    void handlePushToCloud();
                  }}
                  onPullFromCloud={() => {
                    void handlePullFromCloud();
                  }}
                />
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      {/* Quiet Footer with Language & Theme switches (hidden on full-viewport chat view) */}
      {view !== 'chat' && (
      <footer className="hidden md:block border-t border-white/60 dark:border-slate-800/80 bg-white/70 dark:bg-[#0f1422]/75 backdrop-blur-xl mt-12">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 py-3.5 text-xs text-slate-600 dark:text-slate-400">
          <span>{t(locale, 'footerLeft')}</span>
          <div className="flex items-center gap-4">
            <span>{t(locale, 'footerRight')}</span>
            <button
              type="button"
              onClick={() => {
                const nextPrefs: UserPreferences = {
                  ...preferences,
                  locale: preferences.locale === 'hi' ? 'en' : 'hi',
                };
                setPreferences(nextPrefs);
                saveProfilePreferences(nextPrefs, { silent: true });
              }}
              aria-label={locale === 'hi' ? 'भाषा बदलें' : 'Toggle language'}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Languages className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === 'hi' ? 'English' : 'हिंदी'}
            </button>
            <button
              type="button"
              onClick={() => {
                const nextPrefs: UserPreferences = {
                  ...preferences,
                  theme: preferences.theme === 'dark' ? 'light' : 'dark',
                };
                setPreferences(nextPrefs);
                saveProfilePreferences(nextPrefs, { silent: true });
              }}
              aria-label={locale === 'hi' ? 'लाइट या डार्क थीम बदलें' : 'Toggle light or dark theme'}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                  {t(locale, 'lightMode')}
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  {t(locale, 'darkMode')}
                </>
              )}
            </button>
          </div>
        </div>
      </footer>
      )}

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label={locale === 'hi' ? 'मोबाइल नेविगेशन' : 'Mobile navigation'}
        className="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-white/60 dark:border-slate-800/80 bg-white/85 dark:bg-[#0f1422]/90 backdrop-blur-xl"
      >
        <div className="grid grid-cols-7 min-h-14 py-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[10px] leading-tight font-medium ${
                  active ? 'text-indigo-600 dark:text-cyan-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="w-full text-center break-words line-clamp-2">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Native Modal Dialog for New Project (Esc, focus containment & top layer built in) */}
      <dialog
        ref={newDialogRef}
        aria-labelledby="new-proj-dialog-title"
        onClose={() => {
          setShowNewDialog(false);
          setNewTitle('');
          setNewDesc('');
          setNewError('');
        }}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0 text-slate-900 dark:text-slate-100 shadow-xl"
      >
        <form onSubmit={handleCreateProject} className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <h1
              id="new-proj-dialog-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              {t(locale, 'createProject')}
            </h1>
            <button
              type="button"
              onClick={() => setShowNewDialog(false)}
              aria-label={locale === 'hi' ? 'बंद करें' : 'Close'}
              className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div>
            <label htmlFor="new-proj-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {locale === 'hi' ? 'प्रोजेक्ट का नाम' : 'Project name'}
            </label>
            <input
              id="new-proj-title"
              type="text"
              autoFocus
              maxLength={120}
              aria-invalid={Boolean(newError)}
              aria-describedby={newError ? 'new-proj-error' : undefined}
              value={newTitle}
              onChange={(e) => {
                setNewTitle(e.target.value);
                setNewError('');
              }}
              placeholder={locale === 'hi' ? 'उदाहरण: मेरी यात्रा कहानी' : 'e.g. My travel story'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
            />
          </div>

          {newJyotishTemplateId && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
              {locale === 'hi' ? 'ज्योतिष टेम्पलेट संलग्न होगा' : 'Jyotish template will be attached'}:{' '}
              <strong>{getJyotishTemplate(newJyotishTemplateId)?.titleHi}</strong> ·{' '}
              {locale === 'hi' ? 'अनुमोदन स्थिति: ड्राफ़्ट' : 'Approval status: Draft'}
            </div>
          )}

          <div>
            <label htmlFor="new-proj-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {locale === 'hi' ? 'संक्षिप्त विवरण (वैकल्पिक)' : 'Short description (optional)'}
            </label>
            <input
              id="new-proj-desc"
              type="text"
              maxLength={500}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder={locale === 'hi' ? 'प्रोजेक्ट का उद्देश्य…' : 'Project purpose…'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
            />
          </div>

          <div>
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {locale === 'hi' ? 'आस्पेक्ट अनुपात' : 'Aspect ratio'}
            </p>
            <div className="grid grid-cols-4 gap-2">
              {(['16:9', '9:16', '1:1', '4:3'] as AspectRatio[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setNewRatio(r)}
                  className={`rounded-md border py-1.5 text-xs font-mono ${
                    newRatio === r
                      ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {newError && (
            <p id="new-proj-error" role="alert" className="text-xs text-red-700 dark:text-red-400">
              {newError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowNewDialog(false)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {locale === 'hi' ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 hover:bg-[#162c49] dark:hover:bg-sky-400"
            >
              {t(locale, 'createProject')}
            </button>
          </div>
        </form>
      </dialog>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 md:bottom-6 right-4 z-50 rounded-lg border px-4 py-2.5 text-xs font-medium shadow-md ${
            toast.tone === 'error'
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200'
              : 'border-slate-200 bg-slate-900 text-white dark:border-slate-700 dark:bg-slate-100 dark:text-slate-900'
          }`}
        >
          {toast.msg}
        </div>
      )}

      <CommandPalette
        open={paletteOpen}
        locale={locale}
        actions={commandActions}
        onClose={() => setPaletteOpen(false)}
      />

      <OfflineIndicator />
    </div>
  );
}

export default function PururupaApp() {
  return (
    <MotionConfig reducedMotion="user">
      <FirestoreErrorBoundary>
        <NasvenAuthProvider>
          <PururupaAppInner />
        </NasvenAuthProvider>
      </FirestoreErrorBoundary>
    </MotionConfig>
  );
}
