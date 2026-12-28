import { createDefaultPreferences } from '../consent';
import {
  clearAllMediaBlobs,
  deleteMediaBlob,
  getMediaBlob,
  saveMediaBlob,
} from './indexeddb-store';
import type { MediaAsset, ProcessingJob, Project, UserPreferences } from '../types';

export const STORAGE_KEYS = {
  projects: 'pururupa.v1.projects',
  jobs: 'pururupa.v1.jobs',
  preferences: 'pururupa.v1.preferences',
  initialized: 'pururupa.v1.initialized',
};

export interface RepositoryError {
  code: 'ADAPTER_NOT_CONFIGURED' | 'CONFLICT' | 'STORAGE_ERROR';
  message: string;
}

export interface PururupaRepository {
  readonly mode: 'local' | 'self-hosted-firebase' | 'official-nasven-oidc';
  loadProjects(): Project[];
  saveProjects(projects: Project[]): void;
  loadJobs(): ProcessingJob[];
  saveJobs(jobs: ProcessingJob[]): void;
  loadPreferences(): UserPreferences;
  savePreferences(prefs: UserPreferences): void;
  hydrateProjectMedia(projects: Project[]): Promise<{
    projects: Project[];
    createdObjectUrls: string[];
  }>;
  persistMediaBlob(assetId: string, file: Blob): Promise<string | null>;
  removeMediaBlob(blobKey: string): Promise<void>;
  clearAll(): Promise<void>;
}

export function createStarterProjects(): Project[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'proj_himalayan_doc',
      title: 'हिमालयी प्रातः डॉक्यूमेंट्री',
      description: 'डेमो सैंपल प्रोजेक्ट — क्रॉप, फ़िल्टर, सबटाइटल और वॉइसओवर अभ्यास के लिए।',
      aspectRatio: '16:9',
      status: 'draft',
      isDemo: true,
      revision: 1,
      media: [
        {
          id: 'sample_dawn',
          name: 'हिमालयी सूर्योदय (सैंपल).jpg',
          kind: 'image',
          mimeType: 'image/jpeg',
          sizeBytes: 690000,
          url: '/assets/himalayan-dawn.jpg',
          durationSec: 12,
          width: 1920,
          height: 1080,
          source: 'bundled_sample',
          createdAt: now,
        },
        {
          id: 'sample_artisan',
          name: 'कुम्हार शिल्पशाला (सैंपल).jpg',
          kind: 'image',
          mimeType: 'image/jpeg',
          sizeBytes: 772000,
          url: '/assets/artisan-studio.jpg',
          durationSec: 8,
          width: 1600,
          height: 1200,
          source: 'bundled_sample',
          createdAt: now,
        },
        {
          id: 'sample_stage',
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
      activeMediaId: 'sample_dawn',
      activeAudioId: null,
      subtitles: [
        {
          id: 'cue_init_1',
          startSec: 0,
          endSec: 4,
          text: 'हिमालय की घाटियों में सुबह की पहली किरण शांत संगीत की तरह उतरती है।',
        },
        {
          id: 'cue_init_2',
          startSec: 4,
          endSec: 8.5,
          text: 'नस्वेन पुरुरूपा के साथ अपनी कहानियों को सरल और सुंदर रूप दें।',
        },
        {
          id: 'cue_init_3',
          startSec: 8.5,
          endSec: 12,
          text: 'यह एक डेमो सैंपल है — आप अपनी फ़ाइलें अपलोड कर सकते हैं।',
        },
      ],
      edit: {
        aspectRatio: '16:9',
        zoom: 1,
        panX: 0,
        panY: 0,
        brightness: 100,
        contrast: 104,
        saturation: 102,
        trimStartSec: 0,
        trimEndSec: 12,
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
    },
    {
      id: 'proj_artisan_reel',
      title: 'मिट्टी की कला — शॉर्ट रील',
      description: 'पोर्ट्रेट (9:16) डेमो रील लेआउट के साथ स्थानीय शिल्पकला परिचय।',
      aspectRatio: '9:16',
      status: 'draft',
      isDemo: true,
      revision: 1,
      media: [
        {
          id: 'sample_artisan_2',
          name: 'कुम्हार शिल्पशाला (सैंपल).jpg',
          kind: 'image',
          mimeType: 'image/jpeg',
          sizeBytes: 772000,
          url: '/assets/artisan-studio.jpg',
          durationSec: 10,
          width: 1600,
          height: 1200,
          source: 'bundled_sample',
          createdAt: now,
        },
      ],
      activeMediaId: 'sample_artisan_2',
      activeAudioId: null,
      subtitles: [
        {
          id: 'cue_art_1',
          startSec: 0,
          endSec: 5,
          text: 'हर मिट्टी के बर्तन में हाथों की लगन और परंपरा की झलक होती है।',
        },
      ],
      edit: {
        aspectRatio: '9:16',
        zoom: 1,
        panX: 0,
        panY: 0,
        brightness: 102,
        contrast: 105,
        saturation: 100,
        trimStartSec: 0,
        trimEndSec: 10,
        outputWidth: 1080,
      },
      audio: {
        volume: 100,
        muted: false,
        highPassCleanup: true,
        voiceBoost: false,
      },
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export class LocalBrowserAdapter implements PururupaRepository {
  readonly mode = 'local' as const;

  loadProjects(): Project[] {
    if (typeof window === 'undefined') return createStarterProjects();
    try {
      const initialized = window.localStorage.getItem(STORAGE_KEYS.initialized);
      const raw = window.localStorage.getItem(STORAGE_KEYS.projects);

      // Only seed demo projects on genuine first run before any save occurred.
      if (!initialized && raw === null) {
        return createStarterProjects();
      }

      if (raw === null) return [];
      const parsed = JSON.parse(raw) as Project[];
      // CRITICAL: Never auto-replace an intentionally empty project list with demo projects.
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  saveProjects(projects: Project[]): void {
    if (typeof window === 'undefined') return;
    try {
      // Preserve metadata for IndexedDB-backed uploads (replacing transient blob: URL with '').
      // On reload, hydrateProjectMedia() restores fresh object URLs from IndexedDB via localBlobKey.
      const serializable: Project[] = projects.map((p) => ({
        ...p,
        media: p.media
          .filter((m) => !m.url.startsWith('blob:') || Boolean(m.localBlobKey))
          .map((m): MediaAsset => ({
            ...m,
            url: m.url.startsWith('blob:') ? '' : m.url,
          })),
      }));

      window.localStorage.setItem(STORAGE_KEYS.initialized, '1');
      window.localStorage.setItem(STORAGE_KEYS.projects, JSON.stringify(serializable));
    } catch {
      // Ignore quota errors gracefully; IndexedDB keeps heavy binaries out of localStorage
    }
  }

  async hydrateProjectMedia(projects: Project[]): Promise<{
    projects: Project[];
    createdObjectUrls: string[];
  }> {
    const createdObjectUrls: string[] = [];
    const hydrated = await Promise.all(
      projects.map(async (project) => {
        const media = await Promise.all(
          project.media.map(async (asset) => {
            if (asset.localBlobKey && (!asset.url || asset.url === '')) {
              const blob = await getMediaBlob(asset.localBlobKey);
              if (blob) {
                const url = URL.createObjectURL(blob);
                createdObjectUrls.push(url);
                return { ...asset, url };
              }
            }
            return asset;
          })
        );
        return { ...project, media };
      })
    );
    return { projects: hydrated, createdObjectUrls };
  }

  async persistMediaBlob(assetId: string, file: Blob): Promise<string | null> {
    const key = `media_blob_${assetId}`;
    const saved = await saveMediaBlob(key, file);
    return saved ? key : null;
  }

  async removeMediaBlob(blobKey: string): Promise<void> {
    await deleteMediaBlob(blobKey);
  }

  loadJobs(): ProcessingJob[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(STORAGE_KEYS.jobs);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as ProcessingJob[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  saveJobs(jobs: ProcessingJob[]): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.jobs, JSON.stringify(jobs.slice(0, 100)));
    } catch {
      // Ignore quota errors gracefully
    }
  }

  loadPreferences(): UserPreferences {
    if (typeof window === 'undefined') return createDefaultPreferences();
    try {
      const raw = window.localStorage.getItem(STORAGE_KEYS.preferences);
      if (!raw) return createDefaultPreferences();
      const parsed = JSON.parse(raw) as Partial<UserPreferences>;
      return {
        ...createDefaultPreferences(),
        ...parsed,
        consentHistory: Array.isArray(parsed.consentHistory) ? parsed.consentHistory : [],
      };
    } catch {
      return createDefaultPreferences();
    }
  }

  savePreferences(prefs: UserPreferences): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(prefs));
    } catch {
      // Ignore quota errors gracefully
    }
  }

  async clearAll(): Promise<void> {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(STORAGE_KEYS.projects);
    window.localStorage.removeItem(STORAGE_KEYS.jobs);
    window.localStorage.removeItem(STORAGE_KEYS.preferences);
    window.localStorage.setItem(STORAGE_KEYS.initialized, '1');
    await clearAllMediaBlobs();
  }
}

/**
 * Env-driven adapter factory.
 * Zero Firebase project IDs or credentials are hardcoded here.
 * Phase 2 will switch cleanly to FirebaseCloudAdapter once emulator/live auth is approved.
 */
export function createRepository(): PururupaRepository {
  return new LocalBrowserAdapter();
}
