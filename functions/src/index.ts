/**
 * NASVEN Pururupa — Reference Async Job Orchestrator (Firebase Cloud Functions v2)
 *
 * NOTE: Deploying Cloud Functions requires Firebase Blaze billing and explicit
 * Director approval. This file is provided as a self-hosting blueprint with
 * strict cost/concurrency guardrails and idempotency checks.
 */

import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions/v2';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

initializeApp();

export const onPururupaJobCreated = onDocumentCreated(
  {
    document: 'users/{userId}/jobs/{jobId}',
    region: 'asia-south1',
    maxInstances: 5,
    concurrency: 10,
    timeoutSeconds: 60,
    memory: '256MiB',
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const job = snap.data();
    const { userId, jobId } = event.params;

    if (job.status !== 'queued') {
      logger.info('Skipping non-queued job', { userId, jobId, status: job.status });
      return;
    }

    const db = getFirestore();
    const jobRef = db.doc(`users/${userId}/jobs/${jobId}`);

    // Idempotency lock via transaction
    const locked = await db.runTransaction(async (tx) => {
      const current = await tx.get(jobRef);
      const data = current.data();
      if (!data || data.status !== 'queued') return false;
      tx.update(jobRef, {
        status: 'running',
        progress: 10,
        attempts: (data.attempts ?? 0) + 1,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return true;
    });

    if (!locked) return;

    // Reference orchestrator marks cloud worker handoff requirement clearly.
    // Wire provider-specific execution here only after Director approval and quota verification.
    logger.info('Job claimed by Pururupa reference orchestrator', {
      userId,
      jobId,
      kind: job.kind,
      idempotencyKey: job.idempotencyKey,
    });

    await jobRef.update({
      status: 'failed',
      progress: 0,
      errorMessage: 'क्लाउड वर्कर अभी कॉन्फ़िगर नहीं है — Phase 1 में लोकल/Next.js API मार्ग का उपयोग करें।',
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
);
