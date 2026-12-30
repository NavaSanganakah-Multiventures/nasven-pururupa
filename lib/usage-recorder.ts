import { randomUUID } from 'node:crypto';
import {
  getModelRateCardEntry,
  settleUsageSessionRecord,
  type LiveFxSnapshot,
  type UsageSessionRecord,
} from './compute-billing';
import { getAdminFirestore } from './firebase-admin-server';
import { toSafeFirestoreId } from './firebase-validation';
import { fetchLiveUsdToInrSnapshot } from './fx-rate';
import { redactSecrets } from './redact';

export interface ShadowMeteringInput {
  ownerSub: string;
  modelId: string;
  startedAtMs: number;
  endedAtMs: number;
  outcome: 'completed' | 'failed' | 'cancelled';
  jobId?: string;
  idempotencyKey?: string;
  concurrencyWeight?: number;
  fxSnapshot?: LiveFxSnapshot | null;
}

/**
 * Records a best-effort SHADOW usage session (`billingMode: 'shadow'`, ₹0 / $0 charged)
 * in `users/{ownerId}/usage_sessions/{sessionId}`. Never throws so user requests
 * remain resilient even if metering storage is temporarily unavailable.
 */
export async function recordShadowUsageSession(
  input: ShadowMeteringInput
): Promise<UsageSessionRecord | null> {
  const model = getModelRateCardEntry(input.modelId);
  if (!model) return null;

  const sessionId = `sess_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const jobId = input.jobId ?? `job_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const idempotencyKey = input.idempotencyKey ?? sessionId;

  const fxSnapshot =
    input.fxSnapshot !== undefined ? input.fxSnapshot : await fetchLiveUsdToInrSnapshot();

  const record = settleUsageSessionRecord({
    sessionId,
    jobId,
    model,
    startedAtMs: input.startedAtMs,
    endedAtMs: input.endedAtMs,
    outcome: input.outcome,
    idempotencyKey,
    fxSnapshot,
    billingMode: 'shadow',
    concurrencyWeight: input.concurrencyWeight ?? 1,
  });

  try {
    const admin = getAdminFirestore();
    if (!admin.ok) {
      return record;
    }

    const ownerId = toSafeFirestoreId(input.ownerSub, 'nasven_user');
    await admin.db
      .collection('users')
      .doc(ownerId)
      .collection('usage_sessions')
      .doc(record.sessionId)
      .create(record);

    return record;
  } catch (err) {
    console.warn(
      'Shadow usage_session write skipped:',
      redactSecrets(err instanceof Error ? err.message : String(err))
    );
    return null;
  }
}
