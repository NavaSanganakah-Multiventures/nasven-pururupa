'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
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
  Sun,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { createRepository, createStarterProjects } from '@/lib/adapters/storage-adapter';
import {
  createDefaultPreferences,
  exportAccountDataJson,
  updateMarketingConsent,
} from '@/lib/consent';
import { t } from '@/lib/i18n';
import {
  createJob,
  findExistingIdempotentJob,
  generateIdempotencyKey,
  transitionJob,
} from '@/lib/jobs';
import type {
  AspectRatio,
  MediaAsset,
  ProcessingJob,
  Project,
  SubtitleCue,
  UserPreferences,
} from '@/lib/types';
import { AccountDocsView } from './AccountDocsView';
import { AIToolsView } from './AIToolsView';
import { CommandPalette, type CommandPaletteAction } from './CommandPalette';
import { DashboardView } from './DashboardView';
import { ExtractionView } from './ExtractionView';
import { FirestoreErrorBoundary } from './FirestoreErrorBoundary';
import { JobsView } from './JobsView';
import { LoginGateView } from './LoginGateView';
import { NasvenAuthProvider, useNasvenAuth } from './NasvenAuthProvider';
import { OfflineIndicator } from './OfflineIndicator';
import { StudioView } from './StudioView';

type ViewId = 'dashboard' | 'extract' | 'studio' | 'ai' | 'jobs' | 'account';
const emptySubscribe = () => () => {};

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
  const [view, setView] = useState<ViewId>('dashboard');
  const [projects, setProjects] = useState<Project[]>(() => repo.loadProjects());
  const [activeProjectId, setActiveProjectId] = useState<string>(
    () => repo.loadProjects()[0]?.id ?? ''
  );
  const [jobs, setJobs] = useState<ProcessingJob[]>(() => repo.loadJobs());
  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    repo.loadPreferences()
  );
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('saved');

  // Track created object URLs for clean lifecycle revocation on unmount only
  const createdUrlsRef = useRef<string[]>([]);
  const mediaHydratedRef = useRef(false);
  const initialProjectsRef = useRef(projects);

  // New project dialog
  const [showNewDialog, setShowNewDialog] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newRatio, setNewRatio] = useState<AspectRatio>('16:9');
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
  const [dbSyncing, setDbSyncing] = useState(false);
  const [lastDbSyncAt, setLastDbSyncAt] = useState<string | null>(null);

  const locale = preferences.locale;
  const theme = preferences.theme;

  const notify = useCallback((msg: string, tone: 'info' | 'error' = 'info') => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 3600);
  }, []);

  // Apply light/dark class on <html>
  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.lang = locale;
  }, [hydrated, theme, locale]);

  // Restore IndexedDB blobs once on client boot
  useEffect(() => {
    if (!hydrated || mediaHydratedRef.current) return;
    mediaHydratedRef.current = true;
    let cancelled = false;

    const snapshot = initialProjectsRef.current;
    const needsHydration = snapshot.some((p) =>
      p.media.some((m) => m.localBlobKey && !m.url)
    );
    if (needsHydration) {
      repo.hydrateProjectMedia(snapshot).then(({ projects: restored, createdObjectUrls }) => {
        if (cancelled) {
          createdObjectUrls.forEach((u) => URL.revokeObjectURL(u));
          return;
        }
        createdUrlsRef.current.push(...createdObjectUrls);
        setProjects(restored);
      });
    }

    return () => {
      cancelled = true;
    };
  }, [hydrated, repo]);

  // Release all created object URLs when the root app unmounts
  useEffect(() => {
    return () => {
      createdUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      createdUrlsRef.current = [];
    };
  }, []);

  // Debounced autosave for projects
  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      repo.saveProjects(projects);
      setSaveState('saved');
    }, 350);
    return () => window.clearTimeout(timer);
  }, [hydrated, projects, repo]);

  useEffect(() => {
    if (hydrated) repo.saveJobs(jobs);
  }, [hydrated, jobs, repo]);

  useEffect(() => {
    if (hydrated) repo.savePreferences(preferences);
  }, [hydrated, preferences, repo]);

  const nasvenSub = nasvenUser?.sub ?? '';
  useEffect(() => {
    if (!nasvenSub) return;
    let cancelled = false;
    async function checkDbStatus() {
      try {
        const res = await fetch('/api/db/status', { credentials: 'include' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          configured: boolean;
          mode: 'service_account' | 'adc' | 'unconfigured';
          databaseId: string | null;
          reason: string | null;
          syncReady: boolean;
        };
        if (!cancelled) setDbStatus(data);
      } catch {
        // Leave dbStatus null on transient network errors
      }
    }
    void checkDbStatus();
    return () => {
      cancelled = true;
    };
  }, [nasvenSub]);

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
          projects: projects.slice(0, 30),
          jobs: jobs.slice(0, 30),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; syncedAt?: string };
      if (!res.ok) {
        notify(data.error || 'Firestore में डेटा सहेजा नहीं जा सका।', 'error');
        return;
      }
      setLastDbSyncAt(data.syncedAt || new Date().toISOString());
      notify('आपका कार्यक्षेत्र सुरक्षित रूप से Firestore में सहेजा गया।');
    } catch {
      notify('Firestore सर्वर से संपर्क नहीं हो सका।', 'error');
    } finally {
      setDbSyncing(false);
    }
  }, [jobs, notify, preferences, projects]);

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
      };
      if (!res.ok) {
        notify(data.error || 'Firestore से डेटा लोड नहीं हो सका।', 'error');
        return;
      }
      if (data.preferences) {
        setPreferences((prev) => ({
          ...prev,
          displayName: data.preferences?.displayName ?? prev.displayName,
          locale: data.preferences?.locale ?? prev.locale,
          theme: data.preferences?.theme ?? prev.theme,
          marketingConsent: data.preferences?.marketingConsent ?? prev.marketingConsent,
          consentVersion: data.preferences?.consentVersion ?? prev.consentVersion,
          consentUpdatedAt: data.preferences?.consentUpdatedAt ?? prev.consentUpdatedAt,
          aiRightsConfirmed: data.preferences?.aiRightsConfirmed ?? prev.aiRightsConfirmed,
        }));
      }
      if (Array.isArray(data.projects) && data.projects.length > 0) {
        setProjects(data.projects);
        setActiveProjectId(data.projects[0].id);
      }
      if (Array.isArray(data.jobs)) {
        setJobs(data.jobs);
      }
      setLastDbSyncAt(data.syncedAt || new Date().toISOString());
      notify('Firestore से ताज़ा डेटा सफलतापूर्वक लोड हो गया।');
    } catch {
      notify('Firestore सर्वर से संपर्क नहीं हो सका।', 'error');
    } finally {
      setDbSyncing(false);
    }
  }, [notify]);

  const activeProject =
    projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null;

  const handleUpdateProject = useCallback((updated: Project) => {
    setSaveState('saving');
    setProjects((prev) =>
      prev.map((p) =>
        p.id === updated.id
          ? { ...updated, revision: (p.revision ?? 0) + 1 }
          : p
      )
    );
  }, []);

  const openNewProjectDialog = (presetRatio?: AspectRatio, presetTitle?: string) => {
    if (presetRatio) setNewRatio(presetRatio);
    if (presetTitle) setNewTitle(presetTitle);
    setNewError('');
    setShowNewDialog(true);
  };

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
    const sampleId = `sample_${Date.now()}`;
    const created: Project = {
      id,
      title,
      description:
        newDesc.trim() ||
        (locale === 'hi' ? 'नया स्थानीय मीडिया प्रोजेक्ट' : 'New local media project'),
      aspectRatio: newRatio,
      status: 'draft',
      isDemo: false,
      revision: 1,
      media: [
        {
          id: sampleId,
          name: 'सितार व तबला मंच (सैंपल).jpg',
          kind: 'image',
          mimeType: 'image/jpeg',
          sizeBytes: 690000,
          url: '/assets/music-stage.jpg',
          durationSec: 10,
          width: 1920,
          height: 1080,
          source: 'bundled_sample',
          createdAt: now,
        },
      ],
      activeMediaId: sampleId,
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

    setProjects((prev) => [created, ...prev]);
    setActiveProjectId(created.id);
    setNewTitle('');
    setNewDesc('');
    setNewError('');
    setShowNewDialog(false);
    setView('studio');
    notify(
      locale === 'hi' ? `"${title}" प्रोजेक्ट बनाया गया।` : `Created project "${title}".`
    );
  };

  const handleDeleteProject = async (projectId: string) => {
    const target = projects.find((p) => p.id === projectId);
    if (target) {
      for (const m of target.media) {
        if (m.url.startsWith('blob:')) URL.revokeObjectURL(m.url);
        if (m.localBlobKey) await repo.removeMediaBlob(m.localBlobKey);
      }
    }
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== projectId);
      if (activeProjectId === projectId) {
        setActiveProjectId(next[0]?.id ?? '');
      }
      return next;
    });
    notify(locale === 'hi' ? 'प्रोजेक्ट हटा दिया गया।' : 'Project deleted.');
  };

  const handleLoadDemoProjects = () => {
    const starters = createStarterProjects();
    setProjects((prev) => [...starters, ...prev]);
    setActiveProjectId(starters[0].id);
    notify(
      locale === 'hi' ? 'डेमो सैंपल प्रोजेक्ट लोड किए गए।' : 'Demo sample projects loaded.'
    );
  };

  const handleRecordExportJob = useCallback(
    (label: string, kind: 'export_image' | 'export_subtitles' | 'export_project') => {
      const projId = activeProject?.id ?? 'local';
      const idemKey = generateIdempotencyKey(kind, projId, `${label}:${Date.now()}`);
      const queued = createJob({
        projectId: projId,
        kind,
        label,
        provider: locale === 'hi' ? 'ब्राउज़र (लोकल)' : 'Browser (Local)',
        idempotencyKey: idemKey,
      });
      const completed = transitionJob(transitionJob(queued, 'running', { progress: 60 }), 'completed');
      setJobs((prev) => [completed, ...prev]);
    },
    [activeProject?.id, locale]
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
      const duplicate = findExistingIdempotentJob(jobs, idemKey);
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
      setJobs((prev) => [running, ...prev]);

      try {
        const result = await params.executor();
        const done = transitionJob(running, 'completed');
        setJobs((prev) => prev.map((j) => (j.id === running.id ? done : j)));
        notify(`${params.label} ${locale === 'hi' ? 'पूर्ण हुआ।' : 'completed.'}`);
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error';
        const failed = transitionJob(running, 'failed', { errorMessage: msg });
        setJobs((prev) => prev.map((j) => (j.id === running.id ? failed : j)));
        throw err;
      }
    },
    [jobs, locale, notify]
  );

  const handleRetryJob = (jobId: string) => {
    setJobs((prev) =>
      prev.map((j) => {
        if (j.id !== jobId) return j;
        try {
          return transitionJob(j, 'queued');
        } catch {
          return j;
        }
      })
    );
    notify(
      locale === 'hi'
        ? 'कार्य पुनः कतार में रखा गया। कृपया AI टूल्स से दोबारा चलाएँ।'
        : 'Job re-queued. Please re-run from AI Tools.'
    );
  };

  const handleCancelJob = (jobId: string) => {
    setJobs((prev) =>
      prev.map((j) => {
        if (j.id !== jobId) return j;
        try {
          return transitionJob(j, 'cancelled');
        } catch {
          return j;
        }
      })
    );
    notify(locale === 'hi' ? 'कार्य रद्द कर दिया गया।' : 'Job cancelled.');
  };

  const handleClearFinishedJobs = () => {
    setJobs((prev) =>
      prev.filter((j) => j.status === 'queued' || j.status === 'running')
    );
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
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nasven-pururupa-export-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(locale === 'hi' ? 'डेटा JSON में डाउनलोड हो गया।' : 'Account data exported as JSON.');
  };

  const handleResetWorkspace = async () => {
    createdUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    createdUrlsRef.current = [];
    await repo.clearAll();
    setProjects([]);
    setActiveProjectId('');
    setJobs([]);
    setPreferences(createDefaultPreferences());
    notify(
      locale === 'hi'
        ? 'स्थानीय डेटा और IndexedDB मीडिया साफ़ कर दिए गए।'
        : 'Local data and IndexedDB media cleared.'
    );
  };

  const navItems: Array<{ id: ViewId; label: string; icon: typeof Home }> = [
    { id: 'dashboard', label: t(locale, 'navDashboard'), icon: Home },
    { id: 'extract', label: t(locale, 'navExtract'), icon: ScanText },
    { id: 'studio', label: t(locale, 'navStudio'), icon: Film },
    { id: 'ai', label: t(locale, 'navAI'), icon: FileAudio },
    { id: 'jobs', label: t(locale, 'navJobs'), icon: ListChecks },
    { id: 'account', label: t(locale, 'navAccount'), icon: Shield },
  ];

  const commandActions: CommandPaletteAction[] = [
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
      onSelect: () =>
        setPreferences((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' })),
    },
    {
      id: 'act-toggle-locale',
      group: 'action',
      labelHi: 'भाषा English में बदलें',
      labelEn: 'Switch language to Hindi (हिंदी)',
      keywords: ['language', 'locale', 'hindi', 'english', 'भाषा', 'हिंदी'],
      icon: Languages,
      onSelect: () =>
        setPreferences((p) => ({ ...p, locale: p.locale === 'hi' ? 'en' : 'hi' })),
    },
    {
      id: 'act-signout',
      group: 'action',
      labelHi: 'साइन आउट करें',
      labelEn: 'Sign Out',
      keywords: ['sign out', 'logout', 'exit', 'साइन आउट', 'लॉग आउट'],
      icon: LogOut,
      onSelect: () => {
        void signOutNasven().then(() => {
          setPreferences((p) => ({ ...p, authMode: 'local' }));
          notify(locale === 'hi' ? 'साइन आउट हो गए।' : 'Signed out.');
        });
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
    <div className="min-h-screen flex flex-col bg-[#f6f7f9] dark:bg-[#0f1218] text-slate-900 dark:text-slate-100 pb-16 md:pb-0 transition-colors">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#131720]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-2 sm:gap-6 px-3 sm:px-6">
          <button
            type="button"
            onClick={() => setView('dashboard')}
            className="inline-flex items-center gap-2 text-base font-semibold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" width={26} height={26} className="rounded-md shrink-0" />
            {t(locale, 'brand')}
          </button>

          <nav
            aria-label={locale === 'hi' ? 'मुख्य नेविगेशन' : 'Main navigation'}
            className="hidden md:flex items-center gap-3.5 lg:gap-6 text-xs lg:text-sm font-medium text-slate-600 dark:text-slate-400"
          >
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? 'border-[#1e3a5f] dark:border-sky-400 text-slate-900 dark:text-slate-50'
                      : 'border-transparent hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label={t(locale, 'commandPaletteHint')}
              title={`${t(locale, 'commandPaletteHint')} (Ctrl/Cmd + K)`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden xl:inline font-mono text-[10px] text-slate-500 dark:text-slate-400">
                Ctrl K
              </span>
            </button>
            <button
              type="button"
              onClick={() => openNewProjectDialog()}
              className="inline-flex items-center gap-1 sm:gap-1.5 rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-2.5 sm:px-3.5 py-2 text-[11px] sm:text-xs font-medium text-white dark:text-slate-950 hover:bg-[#162c49] dark:hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t(locale, 'newProject')}
            </button>
            <button
              type="button"
              onClick={() => {
                void signOutNasven().then(() => {
                  setPreferences((p) => ({ ...p, authMode: 'local' }));
                  notify(locale === 'hi' ? 'साइन आउट हो गए।' : 'Signed out.');
                });
              }}
              aria-label={locale === 'hi' ? 'साइन आउट' : 'Sign out'}
              title={nasvenUser.name}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-2 sm:px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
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
              {view === 'dashboard' && (
                <DashboardView
                  projects={projects}
                  activeProjectId={activeProjectId}
                  locale={locale}
                  onOpenProject={(id) => {
                    if (!id) return;
                    setActiveProjectId(id);
                    setView('studio');
                  }}
                  onDeleteProject={handleDeleteProject}
                  onNewProject={openNewProjectDialog}
                  onLoadDemoProjects={handleLoadDemoProjects}
                  onGoToExtract={() => setView('extract')}
                  onGoToAI={() => setView('ai')}
                  onGoToDocs={() => setView('account')}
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
                  onUpdateProject={handleUpdateProject}
                  onPersistBlob={(id, file) => repo.persistMediaBlob(id, file)}
                  onDeleteBlob={(blobKey) => repo.removeMediaBlob(blobKey)}
                  onRegisterObjectUrl={(u) => createdUrlsRef.current.push(u)}
                  onNotify={notify}
                  onRecordExportJob={handleRecordExportJob}
                />
              )}

              {view === 'studio' && !activeProject && (
                <div className="mx-auto max-w-xl px-6 py-20 text-center space-y-4">
                  <p className="text-base font-medium text-slate-900 dark:text-slate-100">
                    {t(locale, 'emptyProjectsTitle')}
                  </p>
                  <div className="flex justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => openNewProjectDialog()}
                      className="rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-4 py-2 text-sm font-medium text-white dark:text-slate-950"
                    >
                      {t(locale, 'createProject')}
                    </button>
                    <button
                      type="button"
                      onClick={handleLoadDemoProjects}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium"
                    >
                      {t(locale, 'loadDemoProjects')}
                    </button>
                  </div>
                </div>
              )}

              {view === 'ai' && activeProject && (
                <AIToolsView
                  projectId={activeProject.id}
                  projectTitle={activeProject.title}
                  rightsConfirmed={preferences.aiRightsConfirmed}
                  onSetRightsConfirmed={(val) =>
                    setPreferences((p) => ({ ...p, aiRightsConfirmed: val }))
                  }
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
                  <div className="flex justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => openNewProjectDialog()}
                      className="rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-4 py-2 text-sm font-medium text-white dark:text-slate-950"
                    >
                      {t(locale, 'createProject')}
                    </button>
                    <button
                      type="button"
                      onClick={handleLoadDemoProjects}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium"
                    >
                      {t(locale, 'loadDemoProjects')}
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
                    void signOutNasven().then(() => {
                      setPreferences((p) => ({ ...p, authMode: 'local' }));
                      notify('NASVEN Account से साइन आउट हो गए। स्थानीय डेटा सुरक्षित है।');
                    });
                  }}
                  onUpdateDisplayName={(name) => {
                    setPreferences((p) => ({ ...p, displayName: name }));
                    notify(locale === 'hi' ? 'प्रदर्शन नाम सहेजा गया।' : 'Display name saved.');
                  }}
                  onToggleLocale={(nextLocale) =>
                    setPreferences((p) => ({ ...p, locale: nextLocale }))
                  }
                  onToggleTheme={(nextTheme) =>
                    setPreferences((p) => ({ ...p, theme: nextTheme }))
                  }
                  onToggleMarketingConsent={(granted, source) => {
                    setPreferences((p) => updateMarketingConsent(p, granted, source));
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

      {/* Quiet Footer with Language & Theme switches */}
      <footer className="hidden md:block border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] mt-12">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 py-3.5 text-xs text-slate-600 dark:text-slate-400">
          <span>{t(locale, 'footerLeft')}</span>
          <div className="flex items-center gap-4">
            <span>{t(locale, 'footerRight')}</span>
            <button
              type="button"
              onClick={() =>
                setPreferences((p) => ({ ...p, locale: p.locale === 'hi' ? 'en' : 'hi' }))
              }
              aria-label="Toggle language"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Languages className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === 'hi' ? 'English' : 'हिंदी'}
            </button>
            <button
              type="button"
              onClick={() =>
                setPreferences((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' }))
              }
              aria-label="Toggle light or dark theme"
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

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label={locale === 'hi' ? 'मोबाइल नेविगेशन' : 'Mobile navigation'}
        className="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720]"
      >
        <div className="grid grid-cols-6 min-h-14 py-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`flex min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[10px] leading-tight font-medium ${
                  active ? 'text-[#1e3a5f] dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="w-full text-center break-words line-clamp-2">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* New Project Modal */}
      {showNewDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'createProject')}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <form
            onSubmit={handleCreateProject}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {t(locale, 'createProject')}
              </h2>
              <button
                type="button"
                onClick={() => setShowNewDialog(false)}
                aria-label="बंद करें"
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
                maxLength={120}
                value={newTitle}
                onChange={(e) => {
                  setNewTitle(e.target.value);
                  setNewError('');
                }}
                placeholder={locale === 'hi' ? 'उदाहरण: मेरी यात्रा कहानी' : 'e.g. My travel story'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#1e3a5f] focus:outline-none"
              />
            </div>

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
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#1e3a5f] focus:outline-none"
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
                        ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            {newError && (
              <p role="alert" className="text-xs text-red-700 dark:text-red-400">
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
                className="rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 hover:bg-[#162c49]"
              >
                {t(locale, 'createProject')}
              </button>
            </div>
          </form>
        </div>
      )}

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
    <FirestoreErrorBoundary>
      <NasvenAuthProvider>
        <PururupaAppInner />
      </NasvenAuthProvider>
    </FirestoreErrorBoundary>
  );
}
