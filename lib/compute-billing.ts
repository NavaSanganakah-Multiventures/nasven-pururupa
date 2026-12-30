export type BillingUpstreamType = 'cloud_run_cpu' | 'cloud_run_gpu' | 'external_api';

export type UsageSessionStatus = 'reserved' | 'settled' | 'refunded';

export type BillingMode = 'shadow' | 'live';

export interface AiModelRateCardEntry {
  modelId: string;
  displayNameHi: string;
  displayNameEn: string;
  upstreamType: BillingUpstreamType;
  /** Draft hourly rate in INR (0 during shadow metering for free/CPU tiers). */
  hourlyRateInr: number;
  /** Draft hourly rate in USD (0 during shadow metering for free/CPU tiers). */
  hourlyRateUsd: number;
  minBillableSeconds: number;
  maxJobSeconds: number;
  enabled: boolean;
  requiresConsent: boolean;
  /** Internal fair-use ceiling (prevents runaway upstream API costs). */
  maxConcurrencyPerUser: number;
}

export interface UsageSessionRecord {
  sessionId: string;
  jobId: string;
  modelId: string;
  billingMode: BillingMode;
  rateSnapshotHourlyInr: number;
  rateSnapshotHourlyUsd: number;
  reservedAmountInr: number;
  reservedAmountUsd: number;
  startedAt: string;
  endedAt: string | null;
  activeDurationMs: number;
  billableSeconds: number;
  billedAmountInr: number;
  billedAmountUsd: number;
  concurrencyWeight: number;
  status: UsageSessionStatus;
  idempotencyKey: string;
}

/**
 * Draft model-wise time-based (compute-hour) rate card.
 *
 * IMPORTANT:
 * - Paid / GPU models remain disabled (`enabled: false`) until explicit Director approval.
 * - Initial rollout runs in `shadow` mode (₹0 / $0 charged; only active compute seconds recorded).
 */
export const AI_MODEL_RATE_CARD: readonly AiModelRateCardEntry[] = [
  {
    modelId: 'extract-cpu-v1',
    displayNameHi: 'मीडिया व दस्तावेज़ एक्सट्रैक्शन (CPU)',
    displayNameEn: 'Media & Document Extraction (CPU)',
    upstreamType: 'cloud_run_cpu',
    hourlyRateInr: 0,
    hourlyRateUsd: 0,
    minBillableSeconds: 5,
    maxJobSeconds: 300,
    enabled: true,
    requiresConsent: false,
    maxConcurrencyPerUser: 2,
  },
  {
    modelId: 'assist-fast-v1',
    displayNameHi: 'स्क्रिप्ट व सबटाइटल सहायक (Fast API)',
    displayNameEn: 'Script & Subtitle Assistant (Fast API)',
    upstreamType: 'external_api',
    hourlyRateInr: 0,
    hourlyRateUsd: 0,
    minBillableSeconds: 10,
    maxJobSeconds: 120,
    enabled: true,
    requiresConsent: false,
    maxConcurrencyPerUser: 2,
  },
  {
    modelId: 'audio-transcribe-v1',
    displayNameHi: 'ऑडियो ट्रांसक्रिप्शन',
    displayNameEn: 'Audio Transcription',
    upstreamType: 'external_api',
    hourlyRateInr: 0,
    hourlyRateUsd: 0,
    minBillableSeconds: 15,
    maxJobSeconds: 600,
    enabled: false,
    requiresConsent: true,
    maxConcurrencyPerUser: 1,
  },
  {
    modelId: 'voice-clone-l4-v1',
    displayNameHi: 'सहमति-आधारित वॉइस क्लोनिंग (L4 GPU)',
    displayNameEn: 'Consent-based Voice Cloning (L4 GPU)',
    upstreamType: 'cloud_run_gpu',
    hourlyRateInr: 120,
    hourlyRateUsd: 1.4,
    minBillableSeconds: 30,
    maxJobSeconds: 600,
    enabled: false,
    requiresConsent: true,
    maxConcurrencyPerUser: 1,
  },
  {
    modelId: 'video-gen-gpu-v1',
    displayNameHi: 'AI वीडियो जनरेशन (GPU)',
    displayNameEn: 'AI Video Generation (GPU)',
    upstreamType: 'cloud_run_gpu',
    hourlyRateInr: 150,
    hourlyRateUsd: 1.75,
    minBillableSeconds: 30,
    maxJobSeconds: 900,
    enabled: false,
    requiresConsent: false,
    maxConcurrencyPerUser: 1,
  },
] as const;

export function getModelRateCardEntry(modelId: string): AiModelRateCardEntry | null {
  return AI_MODEL_RATE_CARD.find((entry) => entry.modelId === modelId) ?? null;
}

/**
 * Converts server-measured active execution duration (never queue wait time) into
 * weighted billable seconds, rounded up to the nearest whole second (`ceil`) and
 * clamped to `[minBillableSeconds, maxJobSeconds]` per unit of concurrency.
 */
export function calculateBillableSeconds(
  activeDurationMs: number,
  minBillableSeconds: number,
  maxJobSeconds: number,
  concurrencyWeight = 1
): number {
  if (!Number.isFinite(activeDurationMs) || activeDurationMs <= 0) {
    return 0;
  }
  const safeMin = Math.max(0, Math.floor(minBillableSeconds));
  const safeMax = Math.max(safeMin, Math.floor(maxJobSeconds));
  const weight =
    Number.isFinite(concurrencyWeight) && concurrencyWeight >= 1
      ? Math.floor(concurrencyWeight)
      : 1;

  const rawSeconds = Math.ceil(activeDurationMs / 1000);
  const clampedPerJob = Math.min(safeMax, Math.max(safeMin, rawSeconds));
  return clampedPerJob * weight;
}

/**
 * Computes exact time-based charge from billable seconds and hourly rate.
 * Always returns 0 in `shadow` mode.
 */
export function calculateTimeBasedCharge(
  billableSeconds: number,
  hourlyRate: number,
  billingMode: BillingMode = 'shadow'
): number {
  if (billingMode === 'shadow') return 0;
  if (!Number.isFinite(billableSeconds) || billableSeconds <= 0) return 0;
  if (!Number.isFinite(hourlyRate) || hourlyRate <= 0) return 0;

  const raw = (billableSeconds / 3600) * hourlyRate;
  return Math.round(raw * 10_000) / 10_000;
}

/**
 * Builds an immutable settled or refunded usage session record with a locked
 * rate snapshot from the moment the job started.
 */
export function settleUsageSessionRecord(params: {
  sessionId: string;
  jobId: string;
  model: AiModelRateCardEntry;
  startedAtMs: number;
  endedAtMs: number;
  outcome: 'completed' | 'failed' | 'cancelled';
  idempotencyKey: string;
  billingMode?: BillingMode;
  concurrencyWeight?: number;
}): UsageSessionRecord {
  const mode = params.billingMode ?? 'shadow';
  const weight =
    params.concurrencyWeight && params.concurrencyWeight >= 1
      ? Math.floor(params.concurrencyWeight)
      : 1;
  const activeDurationMs = Math.max(0, Math.floor(params.endedAtMs - params.startedAtMs));
  const billableSeconds =
    params.outcome === 'completed'
      ? calculateBillableSeconds(
          activeDurationMs,
          params.model.minBillableSeconds,
          params.model.maxJobSeconds,
          weight
        )
      : 0;

  const status: UsageSessionStatus =
    params.outcome === 'completed' ? 'settled' : 'refunded';

  return {
    sessionId: params.sessionId,
    jobId: params.jobId,
    modelId: params.model.modelId,
    billingMode: mode,
    rateSnapshotHourlyInr: params.model.hourlyRateInr,
    rateSnapshotHourlyUsd: params.model.hourlyRateUsd,
    reservedAmountInr: calculateTimeBasedCharge(
      params.model.maxJobSeconds * weight,
      params.model.hourlyRateInr,
      mode
    ),
    reservedAmountUsd: calculateTimeBasedCharge(
      params.model.maxJobSeconds * weight,
      params.model.hourlyRateUsd,
      mode
    ),
    startedAt: new Date(params.startedAtMs).toISOString(),
    endedAt: new Date(params.endedAtMs).toISOString(),
    activeDurationMs,
    billableSeconds,
    billedAmountInr: calculateTimeBasedCharge(
      billableSeconds,
      params.model.hourlyRateInr,
      mode
    ),
    billedAmountUsd: calculateTimeBasedCharge(
      billableSeconds,
      params.model.hourlyRateUsd,
      mode
    ),
    concurrencyWeight: weight,
    status,
    idempotencyKey: params.idempotencyKey,
  };
}
