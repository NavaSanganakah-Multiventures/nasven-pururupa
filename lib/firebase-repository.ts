'use client';

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestore-errors';
import {
  sanitizeConsentEventPayload,
  sanitizeJobPayload,
  sanitizeProjectPayload,
  sanitizeUserProfilePayload,
  toSafeFirestoreId,
} from './firebase-validation';
import { isJyotishApprovalStatus, isJyotishTemplateId } from './jyotish-templates';
import type {
  ConsentEvent,
  MediaAsset,
  ProcessingJob,
  Project,
  SubtitleCue,
  UserPreferences,
} from './types';

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val.length > 0) return val;
  return new Date().toISOString();
}

export async function loadCloudUserProfile(uid: string): Promise<Partial<UserPreferences> | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      displayName: typeof data.displayName === 'string' ? data.displayName : 'पुरुरूपा उपयोगकर्ता',
      locale: data.locale === 'en' ? 'en' : 'hi',
      theme: data.theme === 'dark' ? 'dark' : 'light',
      marketingConsent: Boolean(data.marketingConsent),
      consentVersion: typeof data.consentVersion === 'string' ? data.consentVersion : '2026-12-v1',
      consentUpdatedAt: data.consentUpdatedAt ? toIsoString(data.consentUpdatedAt) : null,
      aiRightsConfirmed: Boolean(data.aiRightsConfirmed),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudUserProfile(
  uid: string,
  prefs: UserPreferences,
  options: { updateConsent?: boolean } = {}
): Promise<void> {
  const path = `users/${uid}`;
  const payload = sanitizeUserProfilePayload(uid, prefs);
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        consentUpdatedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (options.updateConsent) {
      await updateDoc(ref, {
        marketingConsent: payload.marketingConsent,
        consentVersion: payload.consentVersion,
        consentUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: payload.displayName,
        locale: payload.locale,
        theme: payload.theme,
        aiRightsConfirmed: payload.aiRightsConfirmed,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordCloudConsentEvent(
  uid: string,
  event: ConsentEvent
): Promise<void> {
  const safeId = toSafeFirestoreId(event.id, 'consent');
  const path = `users/${uid}/consentHistory/${safeId}`;
  const payload = sanitizeConsentEventPayload(uid, event);
  try {
    await setDoc(doc(db, 'users', uid, 'consentHistory', safeId), {
      ...payload,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadCloudConsentHistory(uid: string): Promise<ConsentEvent[]> {
  const path = `users/${uid}/consentHistory`;
  try {
    const q = query(
      collection(db, 'users', uid, 'consentHistory'),
      where('ownerId', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          granted: Boolean(data.granted),
          consentVersion: typeof data.consentVersion === 'string' ? data.consentVersion : '2026-12-v1',
          source: typeof data.source === 'string' ? data.source : 'account_preferences',
          createdAt: toIsoString(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadCloudProjects(uid: string): Promise<Project[]> {
  const path = `users/${uid}/projects`;
  try {
    const q = query(
      collection(db, 'users', uid, 'projects'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => {
      const data = d.data();
      const createdAt = toIsoString(data.createdAt);
      const updatedAt = toIsoString(data.updatedAt);
      const rawMedia = Array.isArray(data.mediaItems) ? data.mediaItems : [];
      const media: MediaAsset[] = rawMedia.map((m) => ({
        id: typeof m.id === 'string' ? m.id : `asset_${Date.now()}`,
        name: typeof m.name === 'string' ? m.name : 'media-file',
        kind: m.kind === 'video' || m.kind === 'audio' || m.kind === 'subtitle' ? m.kind : 'image',
        mimeType: typeof m.mimeType === 'string' ? m.mimeType : 'image/jpeg',
        sizeBytes: typeof m.sizeBytes === 'number' ? m.sizeBytes : 1024,
        url: typeof m.url === 'string' ? m.url : '',
        localBlobKey: typeof m.localBlobKey === 'string' && m.localBlobKey ? m.localBlobKey : undefined,
        storagePath: typeof m.storagePath === 'string' ? m.storagePath : undefined,
        durationSec: typeof m.durationSec === 'number' ? m.durationSec : 10,
        source:
          m.source === 'user_upload' || m.source === 'ai_generated' ? m.source : 'bundled_sample',
        createdAt,
      }));
      const rawSubs = Array.isArray(data.subtitles) ? data.subtitles : [];
      const subtitles: SubtitleCue[] = rawSubs.map((s) => ({
        id: typeof s.id === 'string' ? s.id : `cue_${Date.now()}`,
        startSec: typeof s.startSec === 'number' ? s.startSec : 0,
        endSec: typeof s.endSec === 'number' ? s.endSec : 3,
        text: typeof s.text === 'string' ? s.text : '',
      }));

      return {
        id: d.id,
        title: typeof data.title === 'string' ? data.title : 'प्रोजेक्ट',
        description: typeof data.description === 'string' ? data.description : '',
        aspectRatio:
          data.aspectRatio === '9:16' || data.aspectRatio === '1:1' || data.aspectRatio === '4:3'
            ? data.aspectRatio
            : '16:9',
        status: data.status === 'archived' ? 'archived' : 'draft',
        isDemo: Boolean(data.isDemo),
        revision: typeof data.revision === 'number' ? data.revision : 1,
        jyotishTemplateId:
          typeof data.jyotishTemplateId === 'string' && isJyotishTemplateId(data.jyotishTemplateId)
            ? data.jyotishTemplateId
            : undefined,
        jyotishSourceCitation:
          typeof data.jyotishSourceCitation === 'string' && data.jyotishSourceCitation
            ? data.jyotishSourceCitation
            : undefined,
        approvalStatus: isJyotishApprovalStatus(data.approvalStatus) ? data.approvalStatus : undefined,
        approvalNote:
          typeof data.approvalNote === 'string' && data.approvalNote ? data.approvalNote : undefined,
        approvedAt: typeof data.approvedAt === 'string' && data.approvedAt ? data.approvedAt : null,
        media,
        activeMediaId: typeof data.activeMediaId === 'string' && data.activeMediaId ? data.activeMediaId : null,
        activeAudioId: typeof data.activeAudioId === 'string' && data.activeAudioId ? data.activeAudioId : null,
        subtitles,
        edit: data.edit ?? {
          aspectRatio: '16:9',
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
        audio: data.audio ?? {
          volume: 100,
          muted: false,
          highPassCleanup: false,
          voiceBoost: false,
        },
        createdAt,
        updatedAt,
      } satisfies Project;
    });
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudProject(uid: string, project: Project): Promise<void> {
  const safeId = toSafeFirestoreId(project.id, 'proj');
  const path = `users/${uid}/projects/${safeId}`;
  const payload = sanitizeProjectPayload(uid, project);
  try {
    const ref = doc(db, 'users', uid, 'projects', safeId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: payload.title,
        description: payload.description,
        aspectRatio: payload.aspectRatio,
        durationSec: payload.durationSec,
        status: payload.status,
        isDemo: payload.isDemo,
        revision: payload.revision,
        jyotishTemplateId: payload.jyotishTemplateId,
        jyotishSourceCitation: payload.jyotishSourceCitation,
        approvalStatus: payload.approvalStatus,
        approvalNote: payload.approvalNote,
        approvedAt: payload.approvedAt,
        activeMediaId: payload.activeMediaId,
        activeAudioId: payload.activeAudioId,
        subtitles: payload.subtitles,
        edit: payload.edit,
        audio: payload.audio,
        mediaItems: payload.mediaItems,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudProject(uid: string, projectId: string): Promise<void> {
  const safeId = toSafeFirestoreId(projectId, 'proj');
  const path = `users/${uid}/projects/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'projects', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadCloudJobs(uid: string): Promise<ProcessingJob[]> {
  const path = `users/${uid}/jobs`;
  try {
    const q = query(
      collection(db, 'users', uid, 'jobs'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          projectId: typeof data.projectId === 'string' ? data.projectId : 'local',
          kind: data.kind as ProcessingJob['kind'],
          label: typeof data.label === 'string' ? data.label : 'प्रोसेसिंग कार्य',
          status: data.status as ProcessingJob['status'],
          progress: typeof data.progress === 'number' ? data.progress : 0,
          idempotencyKey: typeof data.idempotencyKey === 'string' ? data.idempotencyKey : d.id,
          provider: typeof data.provider === 'string' ? data.provider : 'browser',
          attempts: typeof data.attempts === 'number' ? data.attempts : 0,
          errorMessage:
            typeof data.errorMessage === 'string' && data.errorMessage ? data.errorMessage : undefined,
          outputPath: typeof data.outputPath === 'string' ? data.outputPath : '',
          heartbeatAt:
            typeof data.heartbeatAt === 'string' && data.heartbeatAt ? data.heartbeatAt : null,
          costReservationMs: typeof data.costReservationMs === 'number' ? data.costReservationMs : 0,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        } satisfies ProcessingJob;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createOrSyncCloudJob(uid: string, job: ProcessingJob): Promise<void> {
  const safeId = toSafeFirestoreId(job.id, 'job');
  const path = `users/${uid}/jobs/${safeId}`;
  const payload = sanitizeJobPayload(uid, job);
  try {
    const ref = doc(db, 'users', uid, 'jobs', safeId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      // Rules mandate new jobs always start in 'queued' state with 0 progress & 0 attempts.
      await setDoc(ref, {
        ...payload,
        status: 'queued',
        progress: 0,
        attempts: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (payload.status !== 'queued') {
        await updateDoc(ref, {
          status: 'running',
          progress: Math.max(10, Math.min(90, payload.progress || 50)),
          attempts: 1,
          updatedAt: serverTimestamp(),
        });
        if (payload.status === 'completed' || payload.status === 'failed') {
          await updateDoc(ref, {
            status: payload.status,
            progress: payload.status === 'completed' ? 100 : payload.progress,
            errorMessage: payload.errorMessage,
            updatedAt: serverTimestamp(),
          });
        } else if (payload.status === 'cancelled') {
          await updateDoc(ref, {
            status: 'cancelled',
            updatedAt: serverTimestamp(),
          });
        }
      }
    } else {
      const existingStatus = snap.data().status;
      if (existingStatus === 'completed' || existingStatus === 'cancelled') return;
      if (payload.status === 'cancelled' && (existingStatus === 'queued' || existingStatus === 'running')) {
        await updateDoc(ref, {
          status: 'cancelled',
          updatedAt: serverTimestamp(),
        });
      } else if (existingStatus === 'failed' && payload.status === 'queued') {
        await updateDoc(ref, {
          status: 'queued',
          progress: 0,
          errorMessage: '',
          updatedAt: serverTimestamp(),
        });
      } else if (existingStatus === 'queued' && payload.status === 'running') {
        await updateDoc(ref, {
          status: 'running',
          progress: payload.progress,
          attempts: (typeof snap.data().attempts === 'number' ? snap.data().attempts : 0) + 1,
          updatedAt: serverTimestamp(),
        });
      } else if (existingStatus === 'running' && (payload.status === 'completed' || payload.status === 'failed')) {
        await updateDoc(ref, {
          status: payload.status,
          progress: payload.status === 'completed' ? 100 : payload.progress,
          errorMessage: payload.errorMessage,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudJob(uid: string, jobId: string): Promise<void> {
  const safeId = toSafeFirestoreId(jobId, 'job');
  const path = `users/${uid}/jobs/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'jobs', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
