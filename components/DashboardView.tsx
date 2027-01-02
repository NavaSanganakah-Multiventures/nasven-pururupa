'use client';

import { useState } from 'react';
import Image from 'next/image';
import {
  ArrowRight,
  BookOpen,
  Database,
  FileAudio,
  Film,
  FolderOpen,
  Lock,
  Plus,
  RefreshCw,
  ScanText,
  Search,
  Sparkles,
  Subtitles,
  Trash2,
} from 'lucide-react';
import { AI_CAPABILITIES } from '@/lib/ai-providers';
import { t } from '@/lib/i18n';
import {
  JYOTISH_TEMPLATES,
  getJyotishTemplate,
  hasValidJyotishSource,
  type JyotishApprovalStatus,
  type JyotishTemplateId,
} from '@/lib/jyotish-templates';
import { getJyotishSkillIdForTemplate, type SkillId } from '@/lib/skills';
import type { AspectRatio, Locale, ProcessingJob, Project } from '@/lib/types';
import { formatTimecode } from '@/lib/subtitles';
import { PWAInstallButton } from './PWAInstallButton';

interface DashboardViewProps {
  projects: Project[];
  jobs: ProcessingJob[];
  activeProjectId: string;
  locale: Locale;
  dbStatus: {
    configured: boolean;
    mode: 'service_account' | 'adc' | 'unconfigured';
    databaseId: string | null;
    reason: string | null;
    syncReady: boolean;
  } | null;
  dbLoading: boolean;
  dbSyncing: boolean;
  dbError: string | null;
  lastDbSyncAt: string | null;
  onOpenProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onNewProject: (presetRatio?: AspectRatio, presetTitle?: string, presetJyotishTemplateId?: JyotishTemplateId) => void;
  onRefreshFromCloud: () => void;
  onGoToExtract: () => void;
  onGoToAI: () => void;
  onGoToDocs: () => void;
  /** ज्योतिष hub कार्ड से Chat studio में संबंधित ज्योतिष skill खोलें। */
  onOpenJyotishSkill?: (skillId: SkillId) => void;
  /** अनुमोदन कतार से ज्योतिष project की अनुमोदन स्थिति बदलें। */
  onSetProjectApproval?: (projectId: string, status: JyotishApprovalStatus) => void;
}

const TEMPLATES: Array<{ ratio: AspectRatio; hi: string; en: string; descHi: string; descEn: string }> = [
  {
    ratio: '16:9',
    hi: 'डॉक्यूमेंट्री व यूट्यूब',
    en: 'Documentary & Video',
    descHi: 'वाइडस्क्रीन 1280px फ़ॉर्मेट',
    descEn: 'Widescreen 1280px frame',
  },
  {
    ratio: '9:16',
    hi: 'शॉर्ट रील व मोबाइल',
    en: 'Vertical Short Reel',
    descHi: 'पोर्ट्रेट 1080px स्टोरी',
    descEn: 'Portrait 1080px story',
  },
  {
    ratio: '1:1',
    hi: 'सोशल वर्ग पोस्ट',
    en: 'Square Social Post',
    descHi: 'संतुलित 1080×1080 फ़्रेम',
    descEn: 'Balanced 1080×1080 frame',
  },
  {
    ratio: '4:3',
    hi: 'प्रस्तुति व कक्षा स्लाइड',
    en: 'Presentation Slide',
    descHi: 'स्पष्ट शैक्षिक अनुपात',
    descEn: 'Clear educational ratio',
  },
];

export function DashboardView({
  projects,
  jobs,
  activeProjectId,
  locale,
  dbStatus,
  dbLoading,
  dbSyncing,
  dbError,
  lastDbSyncAt,
  onOpenProject,
  onDeleteProject,
  onNewProject,
  onRefreshFromCloud,
  onGoToExtract,
  onGoToAI,
  onGoToDocs,
  onOpenJyotishSkill,
  onSetProjectApproval,
}: DashboardViewProps) {
  const [query, setQuery] = useState('');

  const filtered = query.trim()
    ? projects.filter((p) => {
        const q = query.trim().toLowerCase();
        return (
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.aspectRatio.includes(q)
        );
      })
    : projects;

  // अनुमोदन कतार: ज्योतिष projects — लंबित पहले, फिर draft/rejected, अंत में approved।
  const approvalRank: Record<string, number> = {
    pending_approval: 0,
    draft: 1,
    rejected: 2,
    approved: 3,
  };
  const jyotishApprovalQueue = projects
    .filter((p) => Boolean(p.jyotishTemplateId))
    .sort(
      (a, b) =>
        (approvalRank[a.approvalStatus ?? 'draft'] ?? 1) - (approvalRank[b.approvalStatus ?? 'draft'] ?? 1)
    );
  const approvalStatusMeta: Record<JyotishApprovalStatus, { hi: string; en: string; className: string }> = {
    draft: { hi: 'ड्राफ़्ट', en: 'Draft', className: 'border-slate-400/40 bg-slate-500/10 text-slate-700 dark:text-slate-200' },
    pending_approval: { hi: 'अनुमोदन हेतु लंबित', en: 'Pending approval', className: 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300' },
    approved: { hi: 'स्वीकृत', en: 'Approved', className: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' },
    rejected: { hi: 'सुधार हेतु लौटाया', en: 'Returned for fixes', className: 'border-red-500/40 bg-red-500/10 text-red-800 dark:text-red-300' },
  };

  const totalMedia = projects.reduce((sum, p) => sum + p.media.length, 0);
  const totalSubtitles = projects.reduce((sum, p) => sum + p.subtitles.length, 0);
  const activeJobs = jobs.filter((j) => j.status === 'queued' || j.status === 'running').length;
  const completedJobs = jobs.filter((j) => j.status === 'completed').length;

  const dbLabel = dbError
    ? t(locale, 'dbError')
    : dbLoading || dbSyncing
      ? t(locale, 'dbSyncing')
      : dbStatus?.syncReady
        ? t(locale, 'dbLive')
        : t(locale, 'dbOffline');

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 space-y-12">
      {/* Hero section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch border-b border-slate-200 dark:border-slate-800 pb-10">
        <div className="lg:col-span-7 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(locale, 'heroKicker')}
            </p>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 leading-tight max-w-xl">
              {t(locale, 'heroTitle')}
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              {t(locale, 'heroSubtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onOpenProject(activeProjectId || projects[0]?.id || '')}
              disabled={projects.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-5 py-2.5 text-sm font-medium text-white dark:text-slate-950 hover:bg-[#162c49] dark:hover:bg-sky-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {t(locale, 'openStudio')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNewProject()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t(locale, 'createProject')}
            </button>
            <PWAInstallButton />
          </div>
        </div>

        {/* Live Firestore & Real Workspace Card (Zero demo imagery or mock stats) */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                  dbError
                    ? 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-400'
                    : dbStatus?.syncReady
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <Database className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {dbLabel}
                </p>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  {dbStatus?.databaseId
                    ? `${dbStatus.mode.toUpperCase()} · ${dbStatus.databaseId.slice(0, 22)}…`
                    : locale === 'hi'
                      ? 'डेटाबेस स्थिति जाँची जा रही है'
                      : 'Checking database status'}
                </p>
              </div>
            </div>
            {dbStatus?.syncReady && (
              <button
                type="button"
                onClick={onRefreshFromCloud}
                disabled={dbLoading || dbSyncing}
                aria-label={locale === 'hi' ? 'Firestore से ताज़ा डेटा लाएँ' : 'Refresh from Firestore'}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${dbLoading || dbSyncing ? 'motion-safe:animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 tabular-nums">
            <div className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {locale === 'hi' ? 'वास्तविक प्रोजेक्ट' : 'Real projects'}
              </p>
              <p className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-50">
                {dbLoading ? '—' : projects.length}
              </p>
            </div>
            <div className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {locale === 'hi' ? 'मीडिया फ़ाइलें' : 'Media items'}
              </p>
              <p className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-50">
                {dbLoading ? '—' : totalMedia}
              </p>
            </div>
            <div className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {locale === 'hi' ? 'सबटाइटल पंक्तियाँ' : 'Subtitle cues'}
              </p>
              <p className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-50">
                {dbLoading ? '—' : totalSubtitles}
              </p>
            </div>
            <div className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {locale === 'hi' ? 'कार्य (सक्रिय / पूर्ण)' : 'Jobs (active / done)'}
              </p>
              <p className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-50">
                {dbLoading ? '—' : `${activeJobs} / ${completedJobs}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-3 text-xs">
            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
              {dbError
                ? dbError
                : lastDbSyncAt
                  ? `${locale === 'hi' ? 'अंतिम सिंक:' : 'Last sync:'} ${new Date(lastDbSyncAt).toLocaleTimeString(locale === 'hi' ? 'hi-IN' : 'en-IN')}`
                  : dbStatus?.syncReady
                    ? locale === 'hi' ? 'प्रत्येक बदलाव स्वतः Firestore में सहेजा जाता है' : 'Every change autosaves to Firestore'
                    : locale === 'hi' ? 'केवल वास्तविक उपयोगकर्ता डेटा दिखाया जाता है' : 'Only real user data is displayed'}
            </span>
            <button
              type="button"
              onClick={onGoToExtract}
              className="inline-flex items-center gap-1 font-medium text-[#1e3a5f] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
            >
              {t(locale, 'extractSource')}
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Universal Morph Pipeline ("एक स्रोत → अनेक रूप") */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {t(locale, 'morphStudioTitle')}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            {t(locale, 'morphStudioSubtitle')}
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={onGoToExtract}
            className="flex flex-col items-start justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left hover:border-[#1e3a5f] dark:hover:border-sky-400 transition-colors"
          >
            <span className="block space-y-2">
              <span className="flex items-center gap-2 text-[#1e3a5f] dark:text-sky-400">
                <ScanText className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="font-mono text-[11px] font-medium">01</span>
              </span>
              <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t(locale, 'morphStepExtractTitle')}
              </span>
              <span className="block text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {t(locale, 'morphStepExtractDesc')}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              {locale === 'hi' ? 'प्रीव्यू / वर्कर रूट' : 'Preview / worker route'}
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenProject(activeProjectId || projects[0]?.id || '')}
            disabled={projects.length === 0}
            className="flex flex-col items-start justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left hover:border-[#1e3a5f] dark:hover:border-sky-400 disabled:opacity-50 transition-colors"
          >
            <span className="block space-y-2">
              <span className="flex items-center gap-2 text-[#1e3a5f] dark:text-sky-400">
                <Film className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="font-mono text-[11px] font-medium">02</span>
              </span>
              <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t(locale, 'morphStepStudioTitle')}
              </span>
              <span className="block text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {t(locale, 'morphStepStudioDesc')}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              {locale === 'hi' ? 'स्थानीय रूप से उपलब्ध' : 'Available locally'}
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            onClick={onGoToAI}
            className="flex flex-col items-start justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left hover:border-[#1e3a5f] dark:hover:border-sky-400 transition-colors"
          >
            <span className="block space-y-2">
              <span className="flex items-center gap-2 text-[#1e3a5f] dark:text-sky-400">
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="font-mono text-[11px] font-medium">03</span>
              </span>
              <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t(locale, 'morphStepAITitle')}
              </span>
              <span className="block text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {t(locale, 'morphStepAIDesc')}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              {locale === 'hi' ? 'सर्वर रूट तैयार' : 'Server route ready'}
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            onClick={onGoToDocs}
            className="flex flex-col items-start justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/40 dark:bg-amber-950/20 p-4 text-left hover:border-amber-400 dark:hover:border-amber-700 transition-colors"
          >
            <span className="block space-y-2">
              <span className="flex items-center gap-2 text-amber-800 dark:text-amber-400">
                <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="font-mono text-[11px] font-medium">04</span>
              </span>
              <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t(locale, 'morphStepPhase2Title')}
              </span>
              <span className="block text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {t(locale, 'morphStepPhase2Desc')}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 dark:text-amber-400">
              {t(locale, 'phase2ApprovalLabel')}
            </span>
          </button>
        </div>
      </section>

      {/* वैदिक ज्योतिष Studio Hub — studio की मुख्य पहचान (paid-only) */}
      <section className="space-y-4 rounded-2xl border border-amber-500/25 bg-gradient-to-br from-amber-50 via-white to-orange-50 dark:from-amber-950/30 dark:via-slate-900 dark:to-slate-900 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-slate-100">
              <BookOpen className="h-5 w-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              {locale === 'hi' ? 'वैदिक ज्योतिष स्टूडियो' : 'Vedic Jyotish Studio'}
            </h2>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {locale === 'hi'
                ? 'ज्योतिष व वैदिक विज्ञान सामग्री के लिए टेम्पलेट चुनें — हर स्क्रिप्ट शास्त्रीय स्रोत के साथ बनेगी, दावा-सीमा सहित ड्राफ़्ट रहेगी, और संस्थापक अनुमोदन के बिना प्रकाशित नहीं होगी।'
                : 'Pick a template for Jyotish and Vedic-science content — every script is built on a classical source, stays a draft within its claim boundary, and is never published without founder approval.'}
            </p>
          </div>
          <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
            {locale === 'hi' ? 'केवल सशुल्क योजना' : 'Paid plan only'}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {JYOTISH_TEMPLATES.map((template) => (
            <div
              key={template.id}
              className="flex flex-col gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900 p-4 hover:border-amber-500 dark:hover:border-amber-400 transition-colors"
            >
              <button
                type="button"
                onClick={() =>
                  onOpenJyotishSkill
                    ? onOpenJyotishSkill(getJyotishSkillIdForTemplate(template.id))
                    : onGoToAI()
                }
                className="flex flex-col items-start gap-1.5 text-left"
              >
                <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <BookOpen className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                  {locale === 'hi' ? template.titleHi : template.titleEn}
                </span>
                <span className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {template.purposeHi}
                </span>
                <span className="font-mono text-[11px] font-medium text-[#1e3a5f] dark:text-sky-400">
                  {template.durationSec.min}–{template.durationSec.max} {locale === 'hi' ? 'सेकंड · 9:16 reel प्रारूप' : 'seconds · 9:16 reel format'}
                </span>
              </button>
              <div className="mt-auto flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onOpenJyotishSkill
                      ? onOpenJyotishSkill(getJyotishSkillIdForTemplate(template.id))
                      : onGoToAI()
                  }
                  className="inline-flex items-center gap-1 rounded-md bg-[#1e3a5f] dark:bg-sky-500 px-2.5 py-1.5 text-[11px] font-medium text-white dark:text-slate-950"
                >
                  {locale === 'hi' ? 'स्क्रिप्ट बनाएँ' : 'Create script'}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onNewProject('9:16', locale === 'hi' ? template.titleHi : template.titleEn, template.id)
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-amber-500/50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300"
                >
                  {locale === 'hi' ? 'प्रोजेक्ट बनाएँ' : 'Create project'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Templates & Quick Tools */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8 space-y-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {t(locale, 'templatesTitle')}
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {TEMPLATES.map((tpl) => (
              <button
                key={tpl.ratio}
                type="button"
                onClick={() => onNewProject(tpl.ratio, locale === 'hi' ? tpl.hi : tpl.en)}
                className="flex flex-col items-start gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left hover:border-[#1e3a5f] dark:hover:border-sky-400 transition-colors"
              >
                <span className="font-mono text-xs font-medium text-[#1e3a5f] dark:text-sky-400">
                  {tpl.ratio}
                </span>
                <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {locale === 'hi' ? tpl.hi : tpl.en}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {locale === 'hi' ? tpl.descHi : tpl.descEn}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 space-y-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {t(locale, 'quickToolsTitle')}
          </h2>
          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              onClick={() => onOpenProject(activeProjectId || projects[0]?.id || '')}
              disabled={projects.length === 0}
              className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-left text-sm text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <Film className="h-4 w-4 text-[#1e3a5f] dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span>{locale === 'hi' ? 'क्रॉप, फ़िल्टर व PNG निर्यात' : 'Crop, Filters & PNG Export'}</span>
            </button>
            <button
              type="button"
              onClick={onGoToAI}
              className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-left text-sm text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <FileAudio className="h-4 w-4 text-[#1e3a5f] dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span>{locale === 'hi' ? 'वॉइसओवर (TTS) व ट्रांसक्रिप्शन' : 'Voiceover (TTS) & Transcribe'}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenProject(activeProjectId || projects[0]?.id || '')}
              disabled={projects.length === 0}
              className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-left text-sm text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <Subtitles className="h-4 w-4 text-[#1e3a5f] dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span>{locale === 'hi' ? 'SRT / VTT सबटाइटल एडिटर' : 'SRT / VTT Subtitle Editor'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* अनुमोदन कतार — ज्योतिष projects (slice-3) */}
      {jyotishApprovalQueue.length > 0 && (
        <section className="space-y-4 rounded-2xl border border-amber-500/25 bg-white dark:bg-slate-900 p-5">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-slate-100">
              <BookOpen className="h-5 w-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              {locale === 'hi' ? 'अनुमोदन कतार' : 'Approval Queue'}
            </h2>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {locale === 'hi'
                ? 'केवल ज्योतिष प्रोजेक्ट · लंबित पहले दिखते हैं · स्वीकृति के बिना export/publish package नहीं बनेगा।'
                : 'Jyotish projects only · pending first · no export/publish package without approval.'}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {jyotishApprovalQueue.map((project) => {
              const status: JyotishApprovalStatus = project.approvalStatus ?? 'draft';
              const meta = approvalStatusMeta[status];
              const template = project.jyotishTemplateId ? getJyotishTemplate(project.jyotishTemplateId) : null;
              const sourceValid = hasValidJyotishSource(project.jyotishSourceCitation);
              return (
                <div
                  key={project.id}
                  className="flex flex-col gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40 p-4"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProject(project.id)}
                    className="text-left text-sm font-semibold text-slate-900 dark:text-slate-100 hover:underline"
                  >
                    {project.title}
                  </button>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.className}`}>
                      {locale === 'hi' ? meta.hi : meta.en}
                    </span>
                    {template && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {locale === 'hi' ? template.titleHi : template.titleEn}
                      </span>
                    )}
                  </div>
                  {project.jyotishSourceCitation && (
                    <p className="line-clamp-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {locale === 'hi' ? 'स्रोत: ' : 'Source: '}
                      {project.jyotishSourceCitation}
                    </p>
                  )}
                  {status === 'approved' && project.approvedAt && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {locale === 'hi' ? 'स्वीकृत:' : 'Approved:'} {project.approvedAt.slice(0, 10)}
                    </p>
                  )}
                  {project.approvalNote && (
                    <p className="line-clamp-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {locale === 'hi' ? 'टिप्पणी: ' : 'Note: '}
                      {project.approvalNote}
                    </p>
                  )}
                  {!sourceValid && (
                    <p role="alert" className="text-[11px] leading-relaxed text-red-700 dark:text-red-400">
                      {locale === 'hi'
                        ? 'शास्त्रीय स्रोत आवश्यक है (कम से कम 12 अक्षर) — Studio के ज्योतिष tab में दें।'
                        : 'A classical source (12+ characters) is required — add it in the Studio Jyotish tab.'}
                    </p>
                  )}
                  <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenProject(project.id)}
                      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-800 dark:text-slate-200"
                    >
                      {locale === 'hi' ? 'खोलें' : 'Open'}
                    </button>
                    {onSetProjectApproval && (status === 'draft' || status === 'rejected') && (
                      <button
                        type="button"
                        disabled={!sourceValid}
                        onClick={() => onSetProjectApproval(project.id, 'pending_approval')}
                        className="rounded-md bg-amber-700 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-amber-800 disabled:opacity-50"
                      >
                        {locale === 'hi' ? 'अनुमोदन हेतु भेजें' : 'Send for approval'}
                      </button>
                    )}
                    {onSetProjectApproval && status === 'pending_approval' && (
                      <>
                        <button
                          type="button"
                          disabled={!sourceValid}
                          onClick={() => onSetProjectApproval(project.id, 'approved')}
                          className="rounded-md bg-emerald-700 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                        >
                          {locale === 'hi' ? 'स्वीकृत करें' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onSetProjectApproval(project.id, 'rejected')}
                          className="rounded-md border border-red-500/50 px-2.5 py-1.5 text-[11px] font-medium text-red-700 dark:text-red-300"
                        >
                          {locale === 'hi' ? 'लौटाएँ' : 'Return'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Projects library with search */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              {t(locale, 'yourProjects')}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 tabular-nums">
              {dbLoading
                ? locale === 'hi' ? 'Firestore से वास्तविक प्रोजेक्ट लोड हो रहे हैं…' : 'Loading real projects from Firestore…'
                : locale === 'hi'
                  ? `कुल ${projects.length} वास्तविक प्रोजेक्ट · ${dbStatus?.syncReady ? 'Firestore लाइव' : 'स्थानीय कैश'}`
                  : `${projects.length} real projects · ${dbStatus?.syncReady ? 'Firestore live' : 'Local cache'}`}
            </p>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label={t(locale, 'searchPlaceholder')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t(locale, 'searchPlaceholder')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
              />
            </div>
          </div>
        </div>

        {dbLoading ? (
          <div
            role="status"
            aria-busy="true"
            aria-label={locale === 'hi' ? 'प्रोजेक्ट लोड हो रहे हैं' : 'Loading projects'}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden motion-safe:animate-pulse"
              >
                <div className="aspect-video w-full bg-slate-200 dark:bg-slate-800" />
                <div className="p-5 space-y-3">
                  <div className="h-3 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-4 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3 w-full rounded bg-slate-200 dark:bg-slate-800" />
                </div>
              </div>
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-6 py-12 text-center">
            <FolderOpen className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
              {t(locale, 'emptyProjectsTitle')}
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
              {t(locale, 'emptyProjectsHint')}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onNewProject()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-4 py-2 text-sm font-medium text-white dark:text-slate-950 hover:bg-[#162c49] dark:hover:bg-sky-400 transition-colors"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t(locale, 'createProject')}
              </button>
              <button
                type="button"
                onClick={onGoToExtract}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ScanText className="h-4 w-4" aria-hidden="true" />
                {t(locale, 'extractSource')}
              </button>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-10 text-center text-sm text-slate-600 dark:text-slate-400">
            {locale === 'hi'
              ? `"${query}" से मेल खाने वाला कोई प्रोजेक्ट नहीं मिला।`
              : `No projects matched "${query}".`}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((project) => {
              const cover =
                project.media.find((m) => m.id === project.activeMediaId && m.kind === 'image') ??
                project.media.find((m) => m.kind === 'image');
              const isCurrent = project.id === activeProjectId;
              return (
                <article
                  key={project.id}
                  className={`flex flex-col rounded-xl border bg-white dark:bg-slate-900 overflow-hidden transition-colors ${
                    isCurrent
                      ? 'border-[#1e3a5f] dark:border-sky-400'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="relative aspect-video w-full bg-slate-900 overflow-hidden">
                    {cover && cover.url ? (
                      <Image
                        src={cover.url}
                        alt={project.title}
                        fill
                        sizes="(max-width: 768px) 100vw, 33vw"
                        className="object-cover"
                        referrerPolicy="no-referrer"
                        unoptimized={cover.url.startsWith('blob:')}
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
                        {locale === 'hi' ? 'कोई इमेज प्रीव्यू नहीं' : 'No image preview'}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-5 gap-4">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {project.isDemo ? `${t(locale, 'demoLabel')} · ` : ''}
                        {project.aspectRatio} · {project.media.length}{' '}
                        {locale === 'hi' ? 'मीडिया' : 'media'} ·{' '}
                        {formatTimecode(project.edit.trimEndSec - project.edit.trimStartSec)}
                      </p>
                      <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                        {project.title}
                      </h3>
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 line-clamp-2">
                        {project.description || (locale === 'hi' ? 'स्थानीय मीडिया प्रोजेक्ट' : 'Local media project')}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id)}
                        className="text-sm font-medium text-[#1e3a5f] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                      >
                        {locale === 'hi' ? 'स्टूडियो में खोलें' : 'Open in Studio'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteProject(project.id)}
                        aria-label={`${project.title} ${locale === 'hi' ? 'प्रोजेक्ट हटाएँ' : 'delete project'}`}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-700 dark:hover:text-red-400 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Honest Capability Matrix */}
      <section className="space-y-5 border-t border-slate-200 dark:border-slate-800 pt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              {locale === 'hi' ? 'AI सुविधाओं की वास्तविक स्थिति' : 'Verified AI Capability Status'}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {locale === 'hi'
                ? 'जो सेवा तैयार है वही सक्रिय दिखाई जाती है; सशुल्क सेवाएँ डायरेक्टर अनुमोदन के बिना बंद रखी गई हैं।'
                : 'Only real server-backed adapters are marked live; paid-tier models stay gated pending Director approval.'}
            </p>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <button
              type="button"
              onClick={onGoToAI}
              className="font-medium text-[#1e3a5f] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
            >
              {locale === 'hi' ? 'AI टूल्स खोलें' : 'Open AI Tools'}
            </button>
            <button
              type="button"
              onClick={onGoToDocs}
              className="font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:underline whitespace-nowrap shrink-0"
            >
              {locale === 'hi' ? 'लागत व नियम देखें' : 'Costs & Rules'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs font-medium text-slate-600 dark:text-slate-400">
                <th className="py-3 px-4">{locale === 'hi' ? 'सुविधा' : 'Capability'}</th>
                <th className="py-3 px-4">{locale === 'hi' ? 'मॉडल' : 'Model'}</th>
                <th className="py-3 px-4">{locale === 'hi' ? 'स्थिति' : 'Status'}</th>
                <th className="py-3 px-4">{locale === 'hi' ? 'सुरक्षा व लागत टिप्पणी' : 'Safety & Cost Note'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {AI_CAPABILITIES.map((cap) => (
                <tr key={cap.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {cap.title}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {cap.modelId}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span
                      className={
                        cap.status === 'live'
                          ? 'text-xs font-medium text-emerald-700 dark:text-emerald-400'
                          : 'text-xs font-medium text-amber-800 dark:text-amber-400'
                      }
                    >
                      {cap.status === 'live'
                        ? locale === 'hi' ? 'उपलब्ध (सर्वर रूट तैयार)' : 'Available (server route)'
                        : locale === 'hi' ? 'अनुमोदन आवश्यक (Phase 2)' : 'Approval required (Phase 2)'}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400 max-w-md">
                    {cap.costNote}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
