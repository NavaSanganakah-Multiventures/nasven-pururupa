import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminFirestore } from '@/lib/firebase-admin-server';
import {
  sanitizeConsentEventPayload,
  sanitizeJobPayload,
  sanitizeProjectPayload,
  sanitizeUserProfilePayload,
  toSafeFirestoreId,
} from '@/lib/firebase-validation';
import { isJyotishApprovalStatus, isJyotishTemplateId } from '@/lib/jyotish-templates';
import { SESSION_COOKIE_NAME, getSessionAsync, isAllowedRequestOrigin } from '@/lib/oauth';
import { redactSecrets } from '@/lib/redact';
import { decideWorkspaceProjectWrite } from '@/lib/workspace-project-revision';
import type { ConsentEvent, ProcessingJob, Project, UserPreferences } from '@/lib/types';

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val.length > 0) return val;
  return new Date().toISOString();
}

async function getAuthenticatedOwner(
  request: NextRequest
): Promise<{ ownerId: string; displayName: string } | null> {
  const sessionId = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await getSessionAsync(sessionId);
  if (!session) return null;
  return {
    ownerId: toSafeFirestoreId(session.user.sub, 'nasven_user'),
    displayName: session.user.name,
  };
}

const SyncActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('save_profile'),
    preferences: z.object({
      displayName: z.string().min(1).max(200),
      locale: z.enum(['hi', 'en']),
      theme: z.enum(['light', 'dark']),
      marketingConsent: z.boolean(),
      consentVersion: z.string().min(1).max(64),
      aiRightsConfirmed: z.boolean(),
    }),
    updateConsent: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('record_consent'),
    event: z.object({
      id: z.string().min(1).max(160),
      granted: z.boolean(),
      consentVersion: z.string().min(1).max(64),
      source: z.string().min(1).max(120),
    }),
  }),
  z.object({
    action: z.literal('upsert_project'),
    project: z.record(z.string(), z.unknown()),
  }),
  z.object({
    action: z.literal('delete_project'),
    projectId: z.string().min(1).max(160),
  }),
  z.object({
    action: z.literal('upsert_job'),
    job: z.record(z.string(), z.unknown()),
  }),
  z.object({
    action: z.literal('delete_job'),
    jobId: z.string().min(1).max(160),
  }),
  z.object({
    action: z.literal('push_workspace'),
    preferences: z.object({
      displayName: z.string().min(1).max(200),
      locale: z.enum(['hi', 'en']),
      theme: z.enum(['light', 'dark']),
      marketingConsent: z.boolean(),
      consentVersion: z.string().min(1).max(64),
      aiRightsConfirmed: z.boolean(),
    }),
    projects: z.array(z.record(z.string(), z.unknown())).max(30),
    jobs: z.array(z.record(z.string(), z.unknown())).max(30),
  }),
]);

export async function GET(request: NextRequest) {
  const owner = await getAuthenticatedOwner(request);
  if (!owner) {
    return NextResponse.json(
      { error: 'कृपया पहले NASVEN Account से साइन इन करें।' },
      { status: 401 }
    );
  }

  const admin = getAdminFirestore();
  if (!admin.ok) {
    return NextResponse.json(
      { configured: false, error: admin.status.reason || 'Firestore उपलब्ध नहीं है।' },
      { status: 503 }
    );
  }

  try {
    const userRef = admin.db.collection('users').doc(owner.ownerId);
    const queryNewest = async (
      colRef: FirebaseFirestore.CollectionReference,
      orderField: 'updatedAt' | 'createdAt',
      maxDocs: number
    ) => {
      try {
        return await colRef.orderBy(orderField, 'desc').limit(maxDocs).get();
      } catch (err) {
        const code = (err as { code?: unknown })?.code;
        if (code === 9 || code === 'failed-precondition') {
          return await colRef.limit(maxDocs).get();
        }
        throw err;
      }
    };
    const [profileSnap, projectsSnap, jobsSnap, consentSnap] = await Promise.all([
      userRef.get(),
      queryNewest(userRef.collection('projects'), 'updatedAt', 50),
      queryNewest(userRef.collection('jobs'), 'createdAt', 50),
      queryNewest(userRef.collection('consentHistory'), 'createdAt', 30),
    ]);

    const profileData = profileSnap.exists ? profileSnap.data() : null;
    const preferences: Partial<UserPreferences> | null = profileData
      ? {
          displayName:
            typeof profileData.displayName === 'string'
              ? profileData.displayName
              : owner.displayName,
          locale: profileData.locale === 'en' ? 'en' : 'hi',
          theme: profileData.theme === 'dark' ? 'dark' : 'light',
          marketingConsent: Boolean(profileData.marketingConsent),
          consentVersion:
            typeof profileData.consentVersion === 'string'
              ? profileData.consentVersion
              : '2026-12-v1',
          consentUpdatedAt: profileData.consentUpdatedAt
            ? toIso(profileData.consentUpdatedAt)
            : null,
          aiRightsConfirmed: Boolean(profileData.aiRightsConfirmed),
        }
      : null;

    const projects = projectsSnap.docs
      .map((doc) => {
        const d = doc.data();
        const createdAt = toIso(d.createdAt);
        const updatedAt = toIso(d.updatedAt);
        return {
          id: doc.id,
          title: typeof d.title === 'string' ? d.title : 'प्रोजेक्ट',
          description: typeof d.description === 'string' ? d.description : '',
          aspectRatio: d.aspectRatio || '16:9',
          status: d.status === 'archived' ? 'archived' : 'draft',
          isDemo: Boolean(d.isDemo),
          revision: typeof d.revision === 'number' ? d.revision : 1,
          jyotishTemplateId:
            typeof d.jyotishTemplateId === 'string' && isJyotishTemplateId(d.jyotishTemplateId)
              ? d.jyotishTemplateId
              : undefined,
          jyotishSourceCitation:
            typeof d.jyotishSourceCitation === 'string' && d.jyotishSourceCitation
              ? d.jyotishSourceCitation
              : undefined,
          approvalStatus: isJyotishApprovalStatus(d.approvalStatus) ? d.approvalStatus : undefined,
          approvalNote:
            typeof d.approvalNote === 'string' && d.approvalNote ? d.approvalNote : undefined,
          approvedAt: typeof d.approvedAt === 'string' && d.approvedAt ? d.approvedAt : null,
          media: Array.isArray(d.mediaItems) ? d.mediaItems : [],
          activeMediaId: typeof d.activeMediaId === 'string' && d.activeMediaId ? d.activeMediaId : null,
          activeAudioId: typeof d.activeAudioId === 'string' && d.activeAudioId ? d.activeAudioId : null,
          subtitles: Array.isArray(d.subtitles) ? d.subtitles : [],
          edit: d.edit,
          audio: d.audio,
          createdAt,
          updatedAt,
        };
      })
      .filter((p) => !p.isDemo)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const jobs = jobsSnap.docs
      .map((doc) => {
        const d = doc.data();
        return {
          id: doc.id,
          projectId: typeof d.projectId === 'string' && d.projectId ? d.projectId : 'workspace',
          kind: d.kind,
          label: typeof d.label === 'string' ? d.label : 'प्रोसेसिंग कार्य',
          status: d.status,
          progress: typeof d.progress === 'number' ? d.progress : 0,
          idempotencyKey: typeof d.idempotencyKey === 'string' ? d.idempotencyKey : doc.id,
          provider: typeof d.provider === 'string' ? d.provider : 'browser',
          attempts: typeof d.attempts === 'number' ? d.attempts : 0,
          errorMessage:
            typeof d.errorMessage === 'string' && d.errorMessage ? d.errorMessage : undefined,
          outputPath: typeof d.outputPath === 'string' ? d.outputPath : '',
          heartbeatAt: typeof d.heartbeatAt === 'string' && d.heartbeatAt ? d.heartbeatAt : null,
          costReservationMs: typeof d.costReservationMs === 'number' ? d.costReservationMs : 0,
          createdAt: toIso(d.createdAt),
          updatedAt: toIso(d.updatedAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const consentHistory: ConsentEvent[] = consentSnap.docs
      .map((doc) => {
        const d = doc.data();
        return {
          id: doc.id,
          granted: Boolean(d.granted),
          consentVersion: typeof d.consentVersion === 'string' ? d.consentVersion : '2026-12-v1',
          source: typeof d.source === 'string' ? d.source : 'account_preferences',
          createdAt: toIso(d.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return NextResponse.json({
      ok: true,
      syncedAt: new Date().toISOString(),
      preferences,
      projects,
      jobs,
      consentHistory,
    });
  } catch (err) {
    console.error('Firestore sync GET error:', redactSecrets(String(err)));
    return NextResponse.json(
      { error: 'Firestore से डेटा पढ़ने में त्रुटि हुई।' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!isAllowedRequestOrigin(request.headers.get('origin') ?? undefined)) {
    return NextResponse.json({ error: 'अमान्य अनुरोध स्रोत।' }, { status: 403 });
  }

  const owner = await getAuthenticatedOwner(request);
  if (!owner) {
    return NextResponse.json(
      { error: 'कृपया पहले NASVEN Account से साइन इन करें।' },
      { status: 401 }
    );
  }

  const admin = getAdminFirestore();
  if (!admin.ok) {
    return NextResponse.json(
      { configured: false, error: admin.status.reason || 'Firestore उपलब्ध नहीं है।' },
      { status: 503 }
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = SyncActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'अमान्य डेटा प्रारूप भेजा गया है।' },
      { status: 400 }
    );
  }

  const userRef = admin.db.collection('users').doc(owner.ownerId);

  try {
    const data = parsed.data;

    if (data.action === 'save_profile') {
      const payload = sanitizeUserProfilePayload(owner.ownerId, {
        ...data.preferences,
        authMode: 'official-nasven-oidc',
        consentUpdatedAt: null,
        consentHistory: [],
      });
      const snap = await userRef.get();
      if (!snap.exists) {
        await userRef.set({
          ...payload,
          consentUpdatedAt: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else if (data.updateConsent) {
        await userRef.update({
          marketingConsent: payload.marketingConsent,
          consentVersion: payload.consentVersion,
          consentUpdatedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        await userRef.update({
          displayName: payload.displayName,
          locale: payload.locale,
          theme: payload.theme,
          aiRightsConfirmed: payload.aiRightsConfirmed,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      return NextResponse.json({ ok: true });
    }

    if (data.action === 'record_consent') {
      const safeId = toSafeFirestoreId(data.event.id, 'consent');
      const payload = sanitizeConsentEventPayload(owner.ownerId, data.event);
      // Immutable audit log: atomic create-only, never overwrite existing entry
      const ref = userRef.collection('consentHistory').doc(safeId);
      try {
        await ref.create({
          ...payload,
          createdAt: FieldValue.serverTimestamp(),
        });
      } catch (err) {
        const code = (err as { code?: unknown })?.code;
        if (code !== 6 && code !== 'already-exists') {
          throw err;
        }
      }
      return NextResponse.json({ ok: true, id: safeId });
    }

    if (data.action === 'upsert_project') {
      const rawProj = data.project as unknown as Project;
      const safeId = toSafeFirestoreId(String(rawProj.id || ''), 'proj');
      const payload = sanitizeProjectPayload(owner.ownerId, rawProj);
      const ref = userRef.collection('projects').doc(safeId);
      const outcome = await admin.db.runTransaction(async (tx) => {
        const existing = await tx.get(ref);
        if (!existing.exists) {
          tx.set(ref, {
            ...payload,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
          return { conflict: false as const, currentRevision: payload.revision };
        }
        const rawCurRev = existing.data()?.revision;
        const curRev = typeof rawCurRev === 'number' && Number.isFinite(rawCurRev) ? rawCurRev : 0;
        if (payload.revision <= curRev) {
          return { conflict: true as const, currentRevision: curRev };
        }
        tx.update(ref, {
          ...payload,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return { conflict: false as const, currentRevision: payload.revision };
      });
      if (outcome.conflict) {
        return NextResponse.json(
          {
            code: 'REVISION_CONFLICT',
            error: 'यह प्रोजेक्ट दूसरे टैब या डिवाइस से अपडेट हो चुका है। कृपया रीफ़्रेश करें।',
            currentRevision: outcome.currentRevision,
          },
          { status: 409 }
        );
      }
      return NextResponse.json({ ok: true, id: safeId, revision: outcome.currentRevision });
    }

    if (data.action === 'delete_project') {
      const safeId = toSafeFirestoreId(data.projectId, 'proj');
      const projectRef = userRef.collection('projects').doc(safeId);
      let deletedMediaDocs = 0;
      while (true) {
        const mediaSnap = await projectRef.collection('media').limit(400).get();
        if (mediaSnap.empty) break;
        const batch = admin.db.batch();
        for (const doc of mediaSnap.docs) {
          batch.delete(doc.ref);
        }
        await batch.commit();
        deletedMediaDocs += mediaSnap.size;
        if (mediaSnap.size < 400) break;
      }
      await projectRef.delete();
      return NextResponse.json({ ok: true, id: safeId, deletedMediaDocs });
    }

    if (data.action === 'upsert_job') {
      const rawJob = data.job as unknown as ProcessingJob;
      const safeId = toSafeFirestoreId(String(rawJob.id || ''), 'job');
      const payload = sanitizeJobPayload(owner.ownerId, rawJob);
      const ref = userRef.collection('jobs').doc(safeId);
      const outcome = await admin.db.runTransaction(async (tx) => {
        const existing = await tx.get(ref);
        if (!existing.exists) {
          tx.set(ref, {
            ...payload,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
          return { immutable: false };
        }
        const curStatus = existing.data()?.status;
        if (curStatus === 'completed' || curStatus === 'cancelled') {
          return { immutable: true };
        }
        tx.update(ref, {
          status: payload.status,
          progress: payload.progress,
          attempts: payload.attempts,
          errorMessage: payload.errorMessage,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return { immutable: false };
      });
      return NextResponse.json(
        outcome.immutable ? { ok: true, id: safeId, immutable: true } : { ok: true, id: safeId }
      );
    }

    if (data.action === 'delete_job') {
      const safeId = toSafeFirestoreId(data.jobId, 'job');
      const ref = userRef.collection('jobs').doc(safeId);
      await admin.db.runTransaction(async (tx) => {
        const existing = await tx.get(ref);
        const status = existing.data()?.status;
        if (
          existing.exists &&
          (status === 'completed' || status === 'failed' || status === 'cancelled')
        ) {
          tx.delete(ref);
        }
      });
      return NextResponse.json({ ok: true, id: safeId });
    }

    // push_workspace — transactional sync preserving existing createdAt and terminal job immutability
    const profilePayload = sanitizeUserProfilePayload(owner.ownerId, {
      ...data.preferences,
      authMode: 'official-nasven-oidc',
      consentUpdatedAt: null,
      consentHistory: [],
    });

    const projectMap = new Map<string, ReturnType<typeof sanitizeProjectPayload>>();
    for (const rawProj of data.projects) {
      const proj = rawProj as unknown as Project;
      const safeId = toSafeFirestoreId(String(proj.id || ''), 'proj');
      projectMap.set(safeId, sanitizeProjectPayload(owner.ownerId, proj));
    }

    const jobMap = new Map<string, ReturnType<typeof sanitizeJobPayload>>();
    for (const rawJob of data.jobs) {
      const job = rawJob as unknown as ProcessingJob;
      const safeId = toSafeFirestoreId(String(job.id || ''), 'job');
      jobMap.set(safeId, sanitizeJobPayload(owner.ownerId, job));
    }

    const projectEntries = Array.from(projectMap.entries()).map(([safeId, payload]) => ({
      ref: userRef.collection('projects').doc(safeId),
      payload,
    }));
    const jobEntries = Array.from(jobMap.entries()).map(([safeId, payload]) => ({
      ref: userRef.collection('jobs').doc(safeId),
      payload,
    }));

    const outcome = await admin.db.runTransaction(async (tx) => {
      const [profileSnap, projectSnaps, jobSnaps] = await Promise.all([
        tx.get(userRef),
        Promise.all(projectEntries.map((entry) => tx.get(entry.ref))),
        Promise.all(jobEntries.map((entry) => tx.get(entry.ref))),
      ]);

      // Preflight all projects before any writes: one conflict aborts the entire push.
      const projectDecisions = projectEntries.map((entry, i) => {
        const snap = projectSnaps[i];
        return decideWorkspaceProjectWrite(
          snap.exists ? snap.data() ?? {} : undefined,
          entry.payload
        );
      });
      if (projectDecisions.includes('conflict')) {
        return { conflict: true as const };
      }

      if (!profileSnap.exists) {
        tx.set(userRef, {
          ...profilePayload,
          consentUpdatedAt: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        tx.update(userRef, {
          displayName: profilePayload.displayName,
          locale: profilePayload.locale,
          theme: profilePayload.theme,
          aiRightsConfirmed: profilePayload.aiRightsConfirmed,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      for (let i = 0; i < projectEntries.length; i += 1) {
        const entry = projectEntries[i];
        const decision = projectDecisions[i];
        if (decision === 'unchanged') continue;
        if (decision === 'create') {
          tx.set(entry.ref, {
            ...entry.payload,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          tx.update(entry.ref, {
            ...entry.payload,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }

      let skipped = 0;
      for (let i = 0; i < jobEntries.length; i += 1) {
        const entry = jobEntries[i];
        const snap = jobSnaps[i];
        if (!snap.exists) {
          tx.set(entry.ref, {
            ...entry.payload,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          const curStatus = snap.data()?.status;
          if (curStatus === 'completed' || curStatus === 'cancelled') {
            skipped += 1;
            continue;
          }
          tx.update(entry.ref, {
            status: entry.payload.status,
            progress: entry.payload.progress,
            attempts: entry.payload.attempts,
            errorMessage: entry.payload.errorMessage,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
      return {
        conflict: false as const,
        skippedImmutableJobs: skipped,
        unchangedProjects: projectDecisions.filter((decision) => decision === 'unchanged').length,
        unchangedProjectRevisions: projectEntries.flatMap((entry, i) => {
          const revision = projectSnaps[i].data()?.revision;
          return projectDecisions[i] === 'unchanged' &&
            typeof revision === 'number' && Number.isSafeInteger(revision) &&
            revision > entry.payload.revision
            ? [{ id: entry.ref.id, revision }]
            : [];
        }),
      };
    });

    if (outcome.conflict) {
      return NextResponse.json({
        code: 'REVISION_CONFLICT',
        error: 'एक या अधिक प्रोजेक्ट दूसरे टैब या डिवाइस से अपडेट हो चुके हैं। कार्यक्षेत्र सिंक नहीं हुआ; अपने बदलाव सुरक्षित रखें और क्लाउड प्रोजेक्ट की समीक्षा करें।',
      }, { status: 409 });
    }

    return NextResponse.json({
      ok: true,
      syncedProjects: projectEntries.length - outcome.unchangedProjects,
      unchangedProjects: outcome.unchangedProjects,
      unchangedProjectRevisions: outcome.unchangedProjectRevisions,
      syncedJobs: jobEntries.length - outcome.skippedImmutableJobs,
      skippedImmutableJobs: outcome.skippedImmutableJobs,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Firestore sync POST error:', redactSecrets(String(err)));
    return NextResponse.json(
      { error: 'Firestore में डेटा सहेजने में त्रुटि हुई।' },
      { status: 500 }
    );
  }
}
