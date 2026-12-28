'use client';

import { useState } from 'react';
import { RotateCcw, Trash2, XCircle } from 'lucide-react';
import { canRetryJob, MAX_JOB_ATTEMPTS } from '@/lib/jobs';
import type { JobStatus, ProcessingJob } from '@/lib/types';

interface JobsViewProps {
  jobs: ProcessingJob[];
  onRetryJob: (jobId: string) => void;
  onCancelJob: (jobId: string) => void;
  onClearFinished: () => void;
}

const STATUS_LABELS: Record<JobStatus, string> = {
  queued: 'कतार में',
  running: 'चल रहा है',
  completed: 'पूर्ण',
  failed: 'विफल',
  cancelled: 'रद्द',
};

const STATUS_TEXT_CLASS: Record<JobStatus, string> = {
  queued: 'text-amber-800 dark:text-amber-400',
  running: 'text-[#1e3a5f] dark:text-sky-400',
  completed: 'text-emerald-700 dark:text-emerald-400',
  failed: 'text-red-700 dark:text-red-400',
  cancelled: 'text-slate-500 dark:text-slate-400',
};

export function JobsView({
  jobs,
  onRetryJob,
  onCancelJob,
  onClearFinished,
}: JobsViewProps) {
  const [filter, setFilter] = useState<'all' | JobStatus>('all');

  const filtered =
    filter === 'all' ? jobs : jobs.filter((j) => j.status === filter);

  const tabs: Array<{ id: 'all' | JobStatus; label: string }> = [
    { id: 'all', label: `सभी (${jobs.length})` },
    { id: 'running', label: 'सक्रिय' },
    { id: 'queued', label: 'कतार में' },
    { id: 'completed', label: 'पूर्ण' },
    { id: 'failed', label: 'विफल' },
    { id: 'cancelled', label: 'रद्द' },
  ];

  const hasFinished = jobs.some(
    (j) =>
      j.status === 'completed' ||
      j.status === 'failed' ||
      j.status === 'cancelled'
  );

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-50">प्रोसेसिंग कतार</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            सभी निर्यात व AI कार्य idempotency कुंजी, प्रगति प्रतिशत और सुरक्षित रीट्राई सीमा (अधिकतम {MAX_JOB_ATTEMPTS}) के साथ ट्रैक होते हैं।
          </p>
        </div>

        {hasFinished && (
          <button
            type="button"
            onClick={onClearFinished}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            पूर्ण कार्य हटाएँ
          </button>
        )}
      </div>

      {/* Interactive segmented filter */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg w-fit">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              filter === tab.id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">इस श्रेणी में कोई कार्य नहीं है</p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            स्टूडियो से PNG/SRT निर्यात करें या AI टूल्स से वॉइसओवर/ट्रांसक्रिप्शन चलाएँ।
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs font-medium text-slate-600 dark:text-slate-400">
                <th className="py-3 px-4">कार्य</th>
                <th className="py-3 px-4">स्थिति</th>
                <th className="py-3 px-4">प्रगति</th>
                <th className="py-3 px-4">प्रयास</th>
                <th className="py-3 px-4">Idempotency कुंजी</th>
                <th className="py-3 px-4 text-right">कार्रवाई</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((job) => (
                <tr key={job.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-3.5 px-4">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{job.label}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {job.provider}
                      {job.errorMessage ? ` · ${job.errorMessage}` : ''}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span className={`text-xs font-medium ${STATUS_TEXT_CLASS[job.status]}`}>
                      {STATUS_LABELS[job.status]}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-20 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div
                          className="h-full bg-[#1e3a5f] dark:bg-sky-500 transition-all"
                          style={{ width: `${job.progress}%` }}
                        />
                      </div>
                      <span className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        {job.progress}%
                      </span>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                    {job.attempts}/{MAX_JOB_ATTEMPTS}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-500 dark:text-slate-400 max-w-[180px] truncate">
                    {job.idempotencyKey}
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      {(job.status === 'queued' || job.status === 'running') && (
                        <button
                          type="button"
                          onClick={() => onCancelJob(job.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          रद्द करें
                        </button>
                      )}
                      {canRetryJob(job) && (
                        <button
                          type="button"
                          onClick={() => onRetryJob(job.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#1e3a5f]/30 dark:border-sky-500/40 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-[#1e3a5f] dark:text-sky-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          पुनः प्रयास
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
