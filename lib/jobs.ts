import type { JobKind, JobStatus, ProcessingJob } from './types';

export const MAX_JOB_ATTEMPTS = 5;

const ALLOWED_TRANSITIONS: Record<JobStatus, JobStatus[]> = {
  queued: ['running', 'cancelled'],
  running: ['completed', 'failed', 'cancelled'],
  failed: ['queued'],
  completed: [],
  cancelled: [],
};

export function canTransition(from: JobStatus, to: JobStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function canRetryJob(job: ProcessingJob): boolean {
  return job.status === 'failed' && job.attempts < MAX_JOB_ATTEMPTS;
}

export function generateIdempotencyKey(kind: JobKind, projectId: string, signature: string): string {
  const cleanSig = signature.trim().toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, '-').slice(0, 32);
  let hash = 2166136261;
  const raw = `${kind}:${projectId}:${signature}`;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  return `idem_${kind}_${cleanSig || 'op'}_${hex}`;
}

export function findExistingIdempotentJob(
  jobs: ProcessingJob[],
  idempotencyKey: string
): ProcessingJob | null {
  return (
    jobs.find(
      (j) => j.idempotencyKey === idempotencyKey && (j.status === 'queued' || j.status === 'running')
    ) ?? null
  );
}

export function createJob(params: {
  projectId: string;
  kind: JobKind;
  label: string;
  provider: string;
  idempotencyKey: string;
}): ProcessingJob {
  const now = new Date().toISOString();
  return {
    id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    projectId: params.projectId,
    kind: params.kind,
    label: params.label,
    status: 'queued',
    progress: 0,
    idempotencyKey: params.idempotencyKey,
    provider: params.provider,
    attempts: 0,
    outputPath: '',
    heartbeatAt: null,
    costReservationMs: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function transitionJob(
  job: ProcessingJob,
  nextStatus: JobStatus,
  patch: { progress?: number; errorMessage?: string } = {}
): ProcessingJob {
  if (!canTransition(job.status, nextStatus)) {
    throw new Error(`अमान्य जॉब स्थिति परिवर्तन: ${job.status} -> ${nextStatus}`);
  }
  if (nextStatus === 'queued' && job.status === 'failed' && !canRetryJob(job)) {
    throw new Error(`अधिकतम रीट्राई सीमा (${MAX_JOB_ATTEMPTS}) पूरी हो चुकी है।`);
  }

  const nextAttempts = nextStatus === 'running' ? job.attempts + 1 : job.attempts;
  const clampedProgress =
    nextStatus === 'completed'
      ? 100
      : nextStatus === 'queued'
        ? 0
        : Math.max(0, Math.min(100, patch.progress ?? job.progress));

  return {
    ...job,
    status: nextStatus,
    progress: clampedProgress,
    attempts: nextAttempts,
    errorMessage: nextStatus === 'failed' ? patch.errorMessage ?? 'अज्ञात त्रुटि' : undefined,
    updatedAt: new Date().toISOString(),
  };
}
