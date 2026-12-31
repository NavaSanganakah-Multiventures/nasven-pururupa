export type BillingUpstreamType = 'cloud_run_cpu' | 'cloud_run_gpu' | 'external_api';

export type UsageSessionStatus = 'reserved' | 'settled' | 'refunded';

export type BillingMode = 'shadow' | 'live';

/** Default global minimum billable compute window: 3 seconds (3,000 ms). */
export const DEFAULT_MIN_BILLABLE_MS = 3_000;

export const MS_PER_HOUR = 3_600_000;

export interface LiveFxSnapshot {
  base: 'USD';
  quote: 'INR';
  /** Live USD -> INR exchange rate snapshot locked when the job starts. */
  usdToInr: number;
  source: string;
  fetchedAt: string;
}

export interface AiModelRateCardEntry {
  modelId: string;
  displayNameHi: string;
  displayNameEn: string;
  upstreamType: BillingUpstreamType;
  /** Draft base hourly rate in USD (canonical rate used with live FX for INR display/charging). */
  hourlyRateUsd: number;
  /** Optional reference INR rate when live FX is unavailable during preview/shadow mode. */
  referenceHourlyRateInr: number;
  /** Minimum billable active duration in milliseconds (3,000 ms default). */
  minBillableMs: number;
  /** Maximum billable active duration per job in milliseconds. */
  maxJobMs: number;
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
  rateSnapshotHourlyUsd: number;
  rateSnapshotHourlyInr: number;
  fxSnapshot: LiveFxSnapshot | null;
  reservedAmountUsd: number;
  reservedAmountInr: number;
  startedAt: string;
  endedAt: string | null;
  activeDurationMs: number;
  /** Authoritative billable duration in exact milliseconds (min 3,000 ms, exact ms thereafter). */
  billableMs: number;
  billedAmountUsd: number;
  billedAmountInr: number;
  concurrencyWeight: number;
  status: UsageSessionStatus;
  idempotencyKey: string;
}

/**
 * Draft model-wise time-based (compute-hour / exact millisecond) rate card.
 *
 * IMPORTANT:
 * - Metering unit: exact milliseconds with a 3-second (3,000 ms) minimum charge per completed job.
 * - Dual currency: USD base + live USD->INR exchange-rate snapshot locked per session.
 * - Paid / GPU models remain disabled (`enabled: false`) until explicit Director approval.
 * - Initial rollout runs in `shadow` mode (₹0 / $0 charged; only active compute ms recorded).
 */
export const AI_MODEL_RATE_CARD: readonly AiModelRateCardEntry[] = [
  {
    modelId: 'extract-cpu-v1',
    displayNameHi: 'मीडिया व दस्तावेज़ एक्सट्रैक्शन (CPU)',
    displayNameEn: 'Media & Document Extraction (CPU)',
    upstreamType: 'cloud_run_cpu',
    hourlyRateUsd: 0,
    referenceHourlyRateInr: 0,
    minBillableMs: DEFAULT_MIN_BILLABLE_MS,
    maxJobMs: 300_000, // 5 minutes
    enabled: true,
    requiresConsent: false,
    maxConcurrencyPerUser: 2,
  },
  {
    modelId: 'assist-fast-v1',
    displayNameHi: 'स्क्रिप्ट व सबटाइटल सहायक (Fast API)',
    displayNameEn: 'Script & Subtitle Assistant (Fast API)',
    upstreamType: 'external_api',
    hourlyRateUsd: 0,
    referenceHourlyRateInr: 0,
    minBillableMs: DEFAULT_MIN_BILLABLE_MS,
    maxJobMs: 120_000, // 2 minutes
    enabled: true,
    requiresConsent: false,
    maxConcurrencyPerUser: 2,
  },
  {
    modelId: 'audio-tts-v1',
    displayNameHi: 'AI वॉइसओवर (TTS)',
    displayNameEn: 'AI Voiceover (TTS)',
    upstreamType: 'external_api',
    hourlyRateUsd: 0,
    referenceHourlyRateInr: 0,
    minBillableMs: DEFAULT_MIN_BILLABLE_MS,
    maxJobMs: 180_000, // 3 minutes
    enabled: true,
    requiresConsent: true,
    maxConcurrencyPerUser: 2,
  },
  {
    modelId: 'audio-transcribe-v1',
    displayNameHi: 'ऑडियो ट्रांसक्रिप्शन',
    displayNameEn: 'Audio Transcription',
    upstreamType: 'external_api',
    hourlyRateUsd: 0,
    referenceHourlyRateInr: 0,
    minBillableMs: DEFAULT_MIN_BILLABLE_MS,
    maxJobMs: 600_000, // 10 minutes
    enabled: false,
    requiresConsent: true,
    maxConcurrencyPerUser: 1,
  },
  {
    modelId: 'voice-clone-l4-v1',
    displayNameHi: 'सहमति-आधारित वॉइस क्लोनिंग (L4 GPU)',
    displayNameEn: 'Consent-based Voice Cloning (L4 GPU)',
    upstreamType: 'cloud_run_gpu',
    hourlyRateUsd: 1.4,
    referenceHourlyRateInr: 120,
    minBillableMs: DEFAULT_MIN_BILLABLE_MS,
    maxJobMs: 600_000, // 10 minutes
    enabled: false,
    requiresConsent: true,
    maxConcurrencyPerUser: 1,
  },
  {
    modelId: 'video-gen-l4-v1',
    displayNameHi: 'AI वीडियो जनरेशन (L4 24GB GPU)',
    displayNameEn: 'AI Video Generation (L4 24GB GPU)',
    upstreamType: 'cloud_run_gpu',
    hourlyRateUsd: 1.05,
    referenceHourlyRateInr: 92,
    minBillableMs: DEFAULT_MIN_BILLABLE_MS,
    maxJobMs: 900_000, // 15 minutes
    enabled: false,
    requiresConsent: false,
    maxConcurrencyPerUser: 1,
  },
  {
    modelId: 'video-gen-rtx6000-v1',
    displayNameHi: 'AI वीडियो जनरेशन (RTX PRO 6000 96GB GPU)',
    displayNameEn: 'AI Video Generation (RTX PRO 6000 96GB GPU)',
    upstreamType: 'cloud_run_gpu',
    hourlyRateUsd: 3.19,
    referenceHourlyRateInr: 276,
    minBillableMs: DEFAULT_MIN_BILLABLE_MS,
    maxJobMs: 900_000, // 15 minutes
    enabled: false,
    requiresConsent: false,
    maxConcurrencyPerUser: 1,
  },
] as const;

export function getModelRateCardEntry(modelId: string): AiModelRateCardEntry | null {
  return AI_MODEL_RATE_CARD.find((entry) => entry.modelId === modelId) ?? null;
}

/**
 * Converts a USD hourly rate into INR using a validated live exchange-rate snapshot.
 * Returns null if the FX rate is missing or invalid so callers can handle fallback explicitly.
 */
export function convertHourlyUsdToInr(
  hourlyRateUsd: number,
  fxSnapshot: LiveFxSnapshot | null | undefined
): number | null {
  if (!Number.isFinite(hourlyRateUsd) || hourlyRateUsd < 0) return null;
  if (!fxSnapshot || !Number.isFinite(fxSnapshot.usdToInr) || fxSnapshot.usdToInr <= 0) {
    return null;
  }
  return Math.round(hourlyRateUsd * fxSnapshot.usdToInr * 10_000) / 10_000;
}

/**
 * Converts server-measured active execution duration (never queue wait time) into
 * authoritative billable milliseconds:
 * - 0 ms for invalid/non-positive durations
 * - Minimum 3,000 ms (3 seconds) per completed job by default
 * - Exact millisecond precision after the minimum (no rounding up to whole seconds)
 * - Clamped to `maxJobMs` per unit of concurrency
 */
export function calculateBillableMs(
  activeDurationMs: number,
  minBillableMs: number = DEFAULT_MIN_BILLABLE_MS,
  maxJobMs: number = 600_000,
  concurrencyWeight = 1
): number {
  if (!Number.isFinite(activeDurationMs) || activeDurationMs <= 0) {
    return 0;
  }
  const safeMin = Math.max(0, Math.floor(minBillableMs));
  const safeMax = Math.max(safeMin, Math.floor(maxJobMs));
  const weight =
    Number.isFinite(concurrencyWeight) && concurrencyWeight >= 1
      ? Math.floor(concurrencyWeight)
      : 1;

  const exactMs = Math.floor(activeDurationMs);
  const clampedPerJob = Math.min(safeMax, Math.max(safeMin, exactMs));
  return clampedPerJob * weight;
}

/**
 * Computes exact time-based charge from billable milliseconds and hourly rate.
 * Always returns 0 in `shadow` mode.
 */
export function calculateTimeBasedChargeFromMs(
  billableMs: number,
  hourlyRate: number,
  billingMode: BillingMode = 'shadow'
): number {
  if (billingMode === 'shadow') return 0;
  if (!Number.isFinite(billableMs) || billableMs <= 0) return 0;
  if (!Number.isFinite(hourlyRate) || hourlyRate <= 0) return 0;

  const raw = (billableMs / MS_PER_HOUR) * hourlyRate;
  return Math.round(raw * 1_000_000) / 1_000_000;
}

/**
 * Builds an immutable settled or refunded usage session record with a locked
 * USD/INR rate + live FX snapshot from the moment the job started.
 */
export function settleUsageSessionRecord(params: {
  sessionId: string;
  jobId: string;
  model: AiModelRateCardEntry;
  startedAtMs: number;
  endedAtMs: number;
  outcome: 'completed' | 'failed' | 'cancelled';
  idempotencyKey: string;
  fxSnapshot?: LiveFxSnapshot | null;
  billingMode?: BillingMode;
  concurrencyWeight?: number;
}): UsageSessionRecord {
  const mode = params.billingMode ?? 'shadow';
  const weight =
    params.concurrencyWeight && params.concurrencyWeight >= 1
      ? Math.floor(params.concurrencyWeight)
      : 1;
  const activeDurationMs = Math.max(0, Math.floor(params.endedAtMs - params.startedAtMs));
  const billableMs =
    params.outcome === 'completed'
      ? calculateBillableMs(
          activeDurationMs,
          params.model.minBillableMs,
          params.model.maxJobMs,
          weight
        )
      : 0;

  const fxInrRate = convertHourlyUsdToInr(params.model.hourlyRateUsd, params.fxSnapshot);
  const rateSnapshotHourlyInr = fxInrRate ?? params.model.referenceHourlyRateInr;

  const status: UsageSessionStatus =
    params.outcome === 'completed' ? 'settled' : 'refunded';

  return {
    sessionId: params.sessionId,
    jobId: params.jobId,
    modelId: params.model.modelId,
    billingMode: mode,
    rateSnapshotHourlyUsd: params.model.hourlyRateUsd,
    rateSnapshotHourlyInr,
    fxSnapshot: params.fxSnapshot ?? null,
    reservedAmountUsd: calculateTimeBasedChargeFromMs(
      params.model.maxJobMs * weight,
      params.model.hourlyRateUsd,
      mode
    ),
    reservedAmountInr: calculateTimeBasedChargeFromMs(
      params.model.maxJobMs * weight,
      rateSnapshotHourlyInr,
      mode
    ),
    startedAt: new Date(params.startedAtMs).toISOString(),
    endedAt: new Date(params.endedAtMs).toISOString(),
    activeDurationMs,
    billableMs,
    billedAmountUsd: calculateTimeBasedChargeFromMs(
      billableMs,
      params.model.hourlyRateUsd,
      mode
    ),
    billedAmountInr: calculateTimeBasedChargeFromMs(
      billableMs,
      rateSnapshotHourlyInr,
      mode
    ),
    concurrencyWeight: weight,
    status,
    idempotencyKey: params.idempotencyKey,
  };
}
