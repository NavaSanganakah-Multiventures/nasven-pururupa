'use client';

import { useId, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Info,
  Sparkles,
  Subtitles,
  Upload,
  X,
} from 'lucide-react';
import { t } from '@/lib/i18n';
import { buildCuesFromTranscript, parseSubtitles } from '@/lib/subtitles';
import type { Locale, SubtitleCue } from '@/lib/types';

interface ExtractionViewProps {
  locale: Locale;
  hasActiveProject: boolean;
  onAppendSubtitles: (cues: SubtitleCue[]) => void;
  onGoToAI: () => void;
}

interface ExtractionChunk {
  index: number;
  start_char: number;
  end_char: number;
  text: string;
}

interface ExtractionResult {
  ok: boolean;
  kind: string;
  metadata: Record<string, unknown>;
  text: string;
  chunks: ExtractionChunk[];
  chunk_count: number;
  ready_for_agent: boolean;
  source: 'worker' | 'local_preview';
}

const MAX_DIRECT_UPLOAD_BYTES = 30 * 1024 * 1024; // 30 MiB (safe under Cloud Run 32 MiB HTTP/1 cap)
const MAX_PREVIEW_TEXT_CHARS = 100_000;
const CHUNK_SIZE_CHARS = 1_200;
const CHUNK_OVERLAP_CHARS = 150;
const MAX_CHUNKS = 200;

const ACCEPTED_EXTENSIONS = [
  '.pdf',
  '.docx',
  '.txt',
  '.md',
  '.csv',
  '.json',
  '.srt',
  '.vtt',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.mp3',
  '.wav',
  '.m4a',
  '.mp4',
  '.mov',
  '.webm',
] as const;

const ACCEPTED_ATTR = ACCEPTED_EXTENSIONS.join(',');
const TEXT_EXTENSIONS = new Set(['.txt', '.md', '.csv', '.json', '.srt', '.vtt']);
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const WORKER_ONLY_EXTENSIONS = new Set(['.pdf', '.docx', '.mp3', '.wav', '.m4a', '.mp4', '.mov', '.webm']);

function getExtension(filename: string): string {
  const dot = filename.lastIndexOf('.');
  if (dot < 0) return '';
  return filename.slice(dot).toLowerCase();
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function chunkTextLocal(text: string): ExtractionChunk[] {
  const cleaned = text.trim();
  if (!cleaned) return [];

  const safeOverlap = Math.min(Math.max(CHUNK_OVERLAP_CHARS, 0), Math.floor(CHUNK_SIZE_CHARS / 2));
  const step = Math.max(CHUNK_SIZE_CHARS - safeOverlap, 1);
  const chunks: ExtractionChunk[] = [];
  let start = 0;
  let idx = 0;

  while (start < cleaned.length && idx < MAX_CHUNKS) {
    const end = Math.min(start + CHUNK_SIZE_CHARS, cleaned.length);
    chunks.push({
      index: idx,
      start_char: start,
      end_char: end,
      text: cleaned.slice(start, end),
    });
    if (end >= cleaned.length) break;
    start += step;
    idx += 1;
  }

  return chunks;
}

async function readImageDimensions(file: File): Promise<{ width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    try {
      return { width: bitmap.width, height: bitmap.height };
    } finally {
      bitmap.close();
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const img = new window.Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => reject(new Error('Image dimensions could not be read.'));
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function buildLocalPreview(file: File, ext: string): Promise<ExtractionResult | null> {
  if (TEXT_EXTENSIONS.has(ext)) {
    const raw = await file.text();
    const truncated = raw.length > MAX_PREVIEW_TEXT_CHARS;
    const text = truncated ? raw.slice(0, MAX_PREVIEW_TEXT_CHARS) : raw;
    const metadata: Record<string, unknown> = {
      filename: file.name,
      size_bytes: file.size,
      content_type: file.type || 'text/plain',
      line_count: text ? text.split('\n').length : 0,
      char_count: text.length,
      text_truncated: truncated,
    };

    if (ext === '.json') {
      try {
        const parsed: unknown = JSON.parse(text);
        metadata.json_valid = true;
        metadata.json_root_type = Array.isArray(parsed) ? 'array' : typeof parsed;
      } catch {
        metadata.json_valid = false;
      }
    }

    const chunks = chunkTextLocal(text);
    return {
      ok: true,
      kind: 'document',
      metadata,
      text,
      chunks,
      chunk_count: chunks.length,
      ready_for_agent: false,
      source: 'local_preview',
    };
  }

  if (IMAGE_EXTENSIONS.has(ext)) {
    const dims = await readImageDimensions(file);
    return {
      ok: true,
      kind: 'image',
      metadata: {
        filename: file.name,
        size_bytes: file.size,
        content_type: file.type || 'image/*',
        width: dims.width,
        height: dims.height,
        char_count: 0,
        text_truncated: false,
      },
      text: '',
      chunks: [],
      chunk_count: 0,
      ready_for_agent: false,
      source: 'local_preview',
    };
  }

  return null;
}

function formatMetadataValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number' || typeof value === 'string') return String(value);
  return JSON.stringify(value);
}

export function ExtractionView({
  locale,
  hasActiveProject,
  onAppendSubtitles,
  onGoToAI,
}: ExtractionViewProps) {
  const inputId = useId();
  const limitHintId = useId();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [workerPendingBinaryMsg, setWorkerPendingBinaryMsg] = useState('');
  const [result, setResult] = useState<ExtractionResult | null>(null);
  const [copied, setCopied] = useState(false);

  const validateAndSelect = (file: File | null) => {
    setError('');
    setWorkerPendingBinaryMsg('');
    setResult(null);
    setCopied(false);

    if (!file) {
      setSelectedFile(null);
      return;
    }

    const ext = getExtension(file.name);
    if (!ACCEPTED_EXTENSIONS.includes(ext as (typeof ACCEPTED_EXTENSIONS)[number])) {
      setSelectedFile(null);
      setError(
        locale === 'hi'
          ? `असमर्थित फ़ाइल प्रारूप (${ext || 'अज्ञात'})। कृपया अनुमत प्रारूप चुनें।`
          : `Unsupported file format (${ext || 'unknown'}). Please select an accepted format.`
      );
      return;
    }

    if (file.size <= 0) {
      setSelectedFile(null);
      setError(locale === 'hi' ? 'चयनित फ़ाइल खाली है।' : 'The selected file is empty.');
      return;
    }

    if (file.size > MAX_DIRECT_UPLOAD_BYTES) {
      setSelectedFile(null);
      setError(
        locale === 'hi'
          ? `सीधा HTTP/1 अपलोड 30 MiB (${formatBytes(MAX_DIRECT_UPLOAD_BYTES)}) तक सीमित है ताकि Cloud Run की 32 MiB सीमा पार न हो। 30–50 MiB फ़ाइलों के लिए Phase 2 में Firebase Storage पथ जोड़ा जाएगा।`
          : `Direct HTTP/1 upload is capped at 30 MiB (${formatBytes(MAX_DIRECT_UPLOAD_BYTES)}) to stay safely under Cloud Run's 32 MiB request limit. Files from 30–50 MiB will use Firebase Storage in Phase 2.`
      );
      return;
    }

    setSelectedFile(file);
  };

  const handleExtract = async () => {
    if (!selectedFile) return;

    setLoading(true);
    setError('');
    setWorkerPendingBinaryMsg('');
    setResult(null);
    setCopied(false);

    const ext = getExtension(selectedFile.name);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile, selectedFile.name);

      const res = await fetch('/api/worker/extract', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });

      const data = (await res.json().catch(() => ({}))) as {
        code?: string;
        error?: string;
        ok?: boolean;
        kind?: string;
        metadata?: Record<string, unknown>;
        text?: string;
        chunks?: ExtractionChunk[];
        chunk_count?: number;
        ready_for_agent?: boolean;
      };

      if (res.ok && data.ok) {
        setResult({
          ok: true,
          kind: typeof data.kind === 'string' ? data.kind : 'document',
          metadata: data.metadata && typeof data.metadata === 'object' ? data.metadata : {},
          text: typeof data.text === 'string' ? data.text : '',
          chunks: Array.isArray(data.chunks) ? data.chunks : [],
          chunk_count: typeof data.chunk_count === 'number' ? data.chunk_count : 0,
          ready_for_agent: Boolean(data.ready_for_agent),
          source: 'worker',
        });
        return;
      }

      if (res.status === 503 && data.code === 'WORKER_NOT_CONFIGURED') {
        if (TEXT_EXTENSIONS.has(ext) || IMAGE_EXTENSIONS.has(ext)) {
          try {
            const preview = await buildLocalPreview(selectedFile, ext);
            if (preview) {
              setResult(preview);
              return;
            }
          } catch {
            setError(
              locale === 'hi'
                ? 'स्थानीय ब्राउज़र प्रीव्यू तैयार नहीं हो सका। चयनित छवि या टेक्स्ट फ़ाइल क्षतिग्रस्त हो सकती है।'
                : 'Could not generate a local browser preview. The selected image or text file may be corrupt.'
            );
            return;
          }
        }

        if (WORKER_ONLY_EXTENSIONS.has(ext)) {
          setWorkerPendingBinaryMsg(
            locale === 'hi'
              ? `HTTP 503 (WORKER_NOT_CONFIGURED): ${ext.toUpperCase()} फ़ाइल से वास्तविक पाठ या मीडिया मेटाडेटा निकालने के लिए Python Cloud Run वर्कर (PURURUPA_WORKER_URL) आवश्यक है। बिना वर्कर के नकली आउटपुट नहीं दिखाया जाता।`
              : `HTTP 503 (WORKER_NOT_CONFIGURED): Extracting real text or stream metadata from ${ext.toUpperCase()} requires the Python Cloud Run worker (PURURUPA_WORKER_URL). No simulated output is shown.`
          );
          return;
        }
      }

      if (res.status === 401) {
        setError(
          data.error ||
            (locale === 'hi'
              ? 'कृपया पहले NASVEN Account से साइन इन करें।'
              : 'Please sign in with your NASVEN Account first.')
        );
        return;
      }

      setError(
        data.error ||
          (locale === 'hi'
            ? `एक्सट्रैक्शन विफल रहा (HTTP ${res.status})।`
            : `Extraction failed (HTTP ${res.status}).`)
      );
    } catch {
      setError(
        locale === 'hi'
          ? 'एक्सट्रैक्शन API (/api/worker/extract) से संपर्क नहीं हो सका।'
          : 'Could not reach the extraction API (/api/worker/extract).'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSendToSubtitles = () => {
    if (!result?.text.trim() || !hasActiveProject) return;
    const ext = selectedFile ? getExtension(selectedFile.name) : '';
    const parsed = ext === '.srt' || ext === '.vtt' ? parseSubtitles(result.text) : [];
    const cues =
      parsed.length > 0
        ? parsed
        : buildCuesFromTranscript(result.text, Math.max(10, Math.ceil(result.text.length / 18)));
    if (cues.length === 0) return;
    onAppendSubtitles(cues);
  };

  const handleCopyText = async () => {
    if (!result?.text) return;
    try {
      await navigator.clipboard.writeText(result.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(
        locale === 'hi'
          ? 'ब्राउज़र क्लिपबोर्ड में कॉपी नहीं हो सका।'
          : 'Could not copy to the browser clipboard.'
      );
    }
  };

  const handleClear = () => {
    setSelectedFile(null);
    setError('');
    setWorkerPendingBinaryMsg('');
    setResult(null);
    setCopied(false);
  };

  const metadataEntries = result ? Object.entries(result.metadata) : [];

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <section className="space-y-3 border-b border-slate-200 dark:border-slate-800 pb-6">
        <p className="text-xs font-medium text-[#1e3a5f] dark:text-sky-400">
          {t(locale, 'morphStudioTitle')}
        </p>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
          {t(locale, 'morphStepExtractTitle')}
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
          {t(locale, 'morphStudioSubtitle')}
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1">
            <Info className="h-3.5 w-3.5 text-[#1e3a5f] dark:text-sky-400 shrink-0" aria-hidden="true" />
            <span id={limitHintId}>{t(locale, 'extractLimitNotice')}</span>
          </span>
        </div>
      </section>

      {/* Supported Format Summary */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label={locale === 'hi' ? 'समर्थित फ़ॉर्मेट' : 'Supported formats'}>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-slate-100">
            <FileText className="h-4 w-4 text-[#1e3a5f] dark:text-sky-400 shrink-0" aria-hidden="true" />
            <span>{locale === 'hi' ? 'पाठ व सबटाइटल' : 'Text & Subtitles'}</span>
          </div>
          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-words">
            .txt .md .csv .json .srt .vtt
          </p>
          <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
            {locale === 'hi' ? 'वर्कर / स्थानीय UTF-8 प्रीव्यू' : 'Worker / local UTF-8 preview'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-slate-100">
            <FileImage className="h-4 w-4 text-[#1e3a5f] dark:text-sky-400 shrink-0" aria-hidden="true" />
            <span>{locale === 'hi' ? 'छवियाँ' : 'Images'}</span>
          </div>
          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-words">
            .png .jpg .jpeg .webp
          </p>
          <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
            {locale === 'hi' ? 'वर्कर / स्थानीय आयाम जाँच' : 'Worker / local dimensions'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-slate-100">
            <FileText className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <span>{locale === 'hi' ? 'ऑफ़िस दस्तावेज़' : 'Documents'}</span>
          </div>
          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-words">
            .pdf .docx
          </p>
          <p className="text-[11px] text-amber-800 dark:text-amber-400">
            {locale === 'hi' ? 'Python वर्कर आवश्यक' : 'Python worker required'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-slate-100">
            <span className="inline-flex items-center gap-1 shrink-0">
              <FileAudio className="h-4 w-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              <FileVideo className="h-4 w-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
            </span>
            <span>{locale === 'hi' ? 'ऑडियो व वीडियो' : 'Audio & Video'}</span>
          </div>
          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-words">
            .mp3 .wav .m4a .mp4 .mov .webm
          </p>
          <p className="text-[11px] text-amber-800 dark:text-amber-400">
            {locale === 'hi' ? 'Python वर्कर आवश्यक' : 'Python worker required'}
          </p>
        </div>
      </section>

      {/* Upload Dropzone */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const dropped = e.dataTransfer.files?.[0] ?? null;
            validateAndSelect(dropped);
          }}
          className="relative"
        >
          <input
            id={inputId}
            type="file"
            accept={ACCEPTED_ATTR}
            aria-describedby={limitHintId}
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              validateAndSelect(file);
              e.target.value = '';
            }}
            className="peer sr-only"
          />
          <label
            htmlFor={inputId}
            className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-10 text-center cursor-pointer transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#1e3a5f] dark:peer-focus-visible:outline-sky-400 ${
              dragging
                ? 'border-[#1e3a5f] dark:border-sky-400 bg-slate-50 dark:bg-slate-800/70'
                : 'border-slate-300 dark:border-slate-700 hover:border-[#1e3a5f] dark:hover:border-sky-400'
            }`}
          >
            <Upload className="h-7 w-7 text-[#1e3a5f] dark:text-sky-400" aria-hidden="true" />
            <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {locale === 'hi'
                ? 'फ़ाइल चुनें या यहाँ ड्रैग-व-ड्रॉप करें'
                : 'Choose a file or drag and drop it here'}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 max-w-lg break-words">
              {locale === 'hi'
                ? 'अधिकतम 30 MiB सीधा अपलोड · वास्तविक POST /api/worker/extract अनुरोध भेजा जाएगा।'
                : 'Max 30 MiB direct upload · sends a real POST /api/worker/extract request.'}
            </span>
          </label>
        </div>

        {selectedFile && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                {selectedFile.name}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {formatBytes(selectedFile.size)} · {selectedFile.type || getExtension(selectedFile.name)}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void handleExtract();
                }}
                disabled={loading}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 hover:bg-[#162c49] dark:hover:bg-sky-400 disabled:opacity-50 transition-colors"
              >
                {loading
                  ? locale === 'hi' ? 'प्रक्रिया जारी…' : 'Extracting…'
                  : locale === 'hi' ? 'सामग्री निकालें' : 'Extract Content'}
              </button>
              <button
                type="button"
                onClick={handleClear}
                aria-label={locale === 'hi' ? 'चयन हटाएँ' : 'Clear selected file'}
                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {loading && (
          <div className="space-y-1.5">
            <progress
              aria-label={locale === 'hi' ? 'फ़ाइल एक्सट्रैक्शन प्रगति' : 'File extraction progress'}
              className="w-full h-1.5 accent-[#1e3a5f] dark:accent-sky-400"
            />
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-xs sm:text-sm text-red-800 dark:text-red-200"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="min-w-0 break-words">{error}</p>
          </div>
        )}

        {workerPendingBinaryMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 min-w-0">
              <p className="font-semibold">
                {locale === 'hi'
                  ? 'Python Cloud Run वर्कर आवश्यक (HTTP 503)'
                  : 'Python Cloud Run Worker Required (HTTP 503)'}
              </p>
              <p className="break-words">{workerPendingBinaryMsg}</p>
            </div>
          </div>
        )}
      </section>

      {/* Extraction Result */}
      {result && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {locale === 'hi' ? 'एक्सट्रैक्शन परिणाम' : 'Extraction Result'}
                </h2>
                <span
                  className={
                    result.source === 'worker'
                      ? 'rounded-full border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:text-emerald-300'
                      : 'rounded-full border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-2.5 py-0.5 text-[11px] font-medium text-amber-900 dark:text-amber-200'
                  }
                >
                  {result.source === 'worker'
                    ? t(locale, 'extractWorkerActiveBadge')
                    : t(locale, 'extractLocalPreviewBadge')}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {locale === 'hi'
                  ? `प्रकार: ${result.kind} · खंड (chunks): ${result.chunk_count}`
                  : `Kind: ${result.kind} · Chunks: ${result.chunk_count}`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {result.text.trim().length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleSendToSubtitles}
                    disabled={!hasActiveProject}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-3.5 py-2 text-xs font-medium text-white dark:text-slate-950 hover:bg-[#162c49] dark:hover:bg-sky-400 disabled:opacity-50 transition-colors"
                  >
                    <Subtitles className="h-3.5 w-3.5" aria-hidden="true" />
                    {t(locale, 'extractSendSubtitles')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyText();
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {copied
                      ? locale === 'hi' ? 'कॉपी हुआ' : 'Copied'
                      : locale === 'hi' ? 'पाठ कॉपी करें' : 'Copy text'}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onGoToAI}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#1e3a5f] dark:text-sky-400" aria-hidden="true" />
                {t(locale, 'extractOpenAI')}
              </button>
            </div>
          </div>

          {!hasActiveProject && result.text.trim().length > 0 && (
            <p className="text-xs text-amber-800 dark:text-amber-300">
              {locale === 'hi'
                ? 'सबटाइटल में जोड़ने के लिए पहले डैशबोर्ड से एक प्रोजेक्ट बनाएँ या चुनें।'
                : 'Create or select a project from Dashboard before sending text to subtitles.'}
            </p>
          )}

          {/* Metadata grid */}
          {metadataEntries.length > 0 && (
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {metadataEntries.map(([key, value]) => (
                <div
                  key={key}
                  className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2.5 min-w-0"
                >
                  <dt className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {key}
                  </dt>
                  <dd className="mt-0.5 text-xs font-medium text-slate-900 dark:text-slate-100 break-words tabular-nums">
                    {formatMetadataValue(value)}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          {/* Extracted Text */}
          {result.text.length > 0 ? (
            <div className="space-y-2">
              <label
                htmlFor={`${inputId}-output`}
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {locale === 'hi' ? 'निकाला गया पाठ' : 'Extracted text'}
              </label>
              <textarea
                id={`${inputId}-output`}
                readOnly
                value={result.text}
                rows={8}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs text-slate-900 dark:text-slate-100 leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
              />
            </div>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {locale === 'hi'
                ? 'इस फ़ाइल प्रकार से केवल संरचनात्मक मेटाडेटा निकाला गया है (कोई टेक्स्ट परत उपलब्ध नहीं)।'
                : 'Only structural metadata was extracted for this file type (no text layer available).'}
            </p>
          )}

          {/* Chunks Preview */}
          {result.chunks.length > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                {locale === 'hi'
                  ? `तैयार टेक्स्ट खंड (${result.chunks.length})`
                  : `Chunked segments (${result.chunks.length})`}
              </h3>
              <ul className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {result.chunks.slice(0, 12).map((chunk) => (
                  <li
                    key={chunk.index}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-3 space-y-1"
                  >
                    <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      #{chunk.index + 1} · {chunk.start_char}–{chunk.end_char}
                    </p>
                    <p className="text-xs text-slate-800 dark:text-slate-200 line-clamp-3 whitespace-pre-wrap break-words">
                      {chunk.text}
                    </p>
                  </li>
                ))}
              </ul>
              {result.chunks.length > 12 && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {locale === 'hi'
                    ? `पहले 12 खंड दिखाए गए हैं (कुल ${result.chunks.length})।`
                    : `Showing first 12 of ${result.chunks.length} chunks.`}
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
