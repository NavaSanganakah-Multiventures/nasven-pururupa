'use client';

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowUp,
  AudioLines,
  BookOpen,
  Check,
  Clapperboard,
  Copy,
  Download,
  FileAudio,
  Film,
  Home,
  LayoutGrid,
  ListChecks,
  Loader2,
  Lock,
  Menu,
  MessageSquarePlus,
  Mic,
  Paperclip,
  ScanText,
  Shield,
  Sparkles,
  Subtitles,
  Timer,
  Wand2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BUILTIN_SKILLS,
  getSkillById,
  matchSkillsBySlashQuery,
  parseSceneCards,
  type PururupaSkill,
  type SkillId,
} from '@/lib/skills';
import { getJyotishTemplate, hasValidJyotishSource } from '@/lib/jyotish-templates';
import type { Locale } from '@/lib/types';

type WorkspaceRoute = 'dashboard' | 'extract' | 'studio' | 'ai' | 'jobs' | 'account';

interface RetryPayload {
  skillId: SkillId;
  prompt: string;
  file?: File | null;
  rightsConfirmed: boolean;
  jyotishSource?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  skillId: SkillId;
  text: string;
  fileName?: string;
  modelId?: string;
  activeMs?: number;
  billableMs?: number;
  authoritativeNote?: string;
  audioUrl?: string;
  audioMimeType?: string;
  audioNotice?: string;
  extractJson?: string;
  createdAt: number;
  retryPayload?: RetryPayload;
}

interface ChatWorkspaceProps {
  locale: Locale;
  userName: string;
  hasActiveProject: boolean;
  /** Dashboard ज्योतिष hub से आने पर preselected skill (आमतौर पर ज्योतिष skill)। */
  initialSkillId?: SkillId;
  onNavigate: (view: WorkspaceRoute) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

const MIN_BILLABLE_MS = 3_000;
const MAX_EXTRACT_BYTES = 30 * 1024 * 1024;
const MAX_TRANSCRIBE_BYTES = 10 * 1024 * 1024;
const SLASH_LISTBOX_ID = 'slash-skills-listbox';
const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:focus-visible:outline-cyan-400';

function SkillIcon({ id, className }: { id: SkillId; className?: string }) {
  switch (id) {
    case 'jyotish_grah_bhava':
    case 'jyotish_panchang':
    case 'jyotish_tithi_tyohar':
    case 'jyotish_shlok':
    case 'jyotish_prashn_uttar':
      return <BookOpen className={className} aria-hidden="true" />;
    case 'script':
      return <Clapperboard className={className} aria-hidden="true" />;
    case 'titles':
      return <Sparkles className={className} aria-hidden="true" />;
    case 'subtitles':
      return <Subtitles className={className} aria-hidden="true" />;
    case 'edit_plan':
      return <Wand2 className={className} aria-hidden="true" />;
    case 'extract':
      return <ScanText className={className} aria-hidden="true" />;
    case 'tts':
      return <AudioLines className={className} aria-hidden="true" />;
    case 'transcribe':
      return <Mic className={className} aria-hidden="true" />;
    case 'video_gen':
      return <Film className={className} aria-hidden="true" />;
    case 'voice_clone':
      return <Lock className={className} aria-hidden="true" />;
  }
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || 'audio/wav' });
  return URL.createObjectURL(blob);
}

function mapSkillToAssistTask(
  skillId: SkillId
): 'script' | 'titles' | 'subtitle_polish' | 'edit_plan' {
  if (skillId === 'titles') return 'titles';
  if (skillId === 'subtitles') return 'subtitle_polish';
  if (skillId === 'edit_plan') return 'edit_plan';
  return 'script';
}

function parseLeadingSlashCommand(rawInput: string): {
  matchedSkill: PururupaSkill | null;
  remainder: string;
} {
  const match = rawInput.match(/^\s*(\/[a-z-]+)(?:\s+([\s\S]*))?$/i);
  if (!match) return { matchedSkill: null, remainder: rawInput };
  const token = match[1].toLowerCase();
  const exact = BUILTIN_SKILLS.find((s) => s.slash.toLowerCase() === token) ?? null;
  if (!exact) return { matchedSkill: null, remainder: rawInput };
  return { matchedSkill: exact, remainder: (match[2] ?? '').trim() };
}

function formatMs(ms: number): string {
  return ms.toLocaleString('en-US');
}

function extractSafeErrorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object' && 'error' in payload) {
    const val = (payload as { error?: unknown }).error;
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return fallback;
}

interface AssistantMessageCardProps {
  msg: ChatMessage;
  isHi: boolean;
  copiedId: string | null;
  rawView: boolean;
  jsonExpanded: boolean;
  onToggleRaw: (id: string) => void;
  onToggleJson: (id: string) => void;
  onCopy: (id: string, text: string) => void;
}

const AssistantMessageCard = memo(function AssistantMessageCard({
  msg,
  isHi,
  copiedId,
  rawView,
  jsonExpanded,
  onToggleRaw,
  onToggleJson,
  onCopy,
}: AssistantMessageCardProps) {
  const skill = getSkillById(msg.skillId);
  const sceneCards = useMemo(() => parseSceneCards(msg.text), [msg.text]);
  const showSceneCards = sceneCards.length >= 2 && !rawView;

  return (
    <div className="flex justify-start">
      <div className="w-full max-w-[95%] sm:max-w-[86%] rounded-2xl rounded-bl-sm border border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br text-white ${skill.accentGradient}`}
            >
              <SkillIcon id={skill.id} className="h-3.5 w-3.5" />
            </span>
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {isHi ? skill.labelHi : skill.labelEn}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {sceneCards.length >= 2 && (
              <button
                type="button"
                onClick={() => onToggleRaw(msg.id)}
                className={`rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[10px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 ${FOCUS_RING}`}
              >
                {showSceneCards
                  ? isHi ? 'कच्चा पाठ' : 'Raw text'
                  : isHi ? 'सीन कार्ड' : 'Scene cards'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onCopy(msg.id, msg.text)}
              aria-label={isHi ? 'उत्तर कॉपी करें' : 'Copy reply'}
              className={`inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[10px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 ${FOCUS_RING}`}
            >
              {copiedId === msg.id ? (
                <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              {copiedId === msg.id
                ? isHi ? 'कॉपी हुआ' : 'Copied'
                : isHi ? 'कॉपी' : 'Copy'}
            </button>
          </div>
        </div>

        {showSceneCards ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {sceneCards.map((scene) => (
              <div
                key={scene.index}
                className="rounded-xl border border-indigo-500/20 dark:border-cyan-400/20 bg-gradient-to-br from-indigo-50/80 to-cyan-50/50 dark:from-indigo-950/40 dark:to-cyan-950/25 p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full brand-gradient px-2 py-0.5 text-[10px] font-bold text-white">
                    #{scene.index}
                  </span>
                  <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {scene.title}
                  </span>
                </div>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {scene.content}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            {msg.text}
          </p>
        )}

        {msg.audioUrl && (
          <div className="rounded-xl border border-pink-500/25 bg-pink-500/5 p-3 space-y-2">
            <audio controls src={msg.audioUrl} className="w-full h-9" />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-600 dark:text-slate-400">
                {msg.audioNotice ||
                  (isHi
                    ? 'यह AI-जनित आवाज़ है। कृपया स्पष्ट प्रकटीकरण रखें।'
                    : 'AI-generated voice. Please keep clear disclosure.')}
              </span>
              <a
                href={msg.audioUrl}
                download={`pururupa-voiceover-${msg.id}.wav`}
                className={`inline-flex items-center gap-1 rounded-lg bg-pink-700 px-2.5 py-1 font-semibold text-white hover:bg-pink-800 ${FOCUS_RING}`}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                WAV
              </a>
            </div>
          </div>
        )}

        {msg.extractJson && (
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => onToggleJson(msg.id)}
              className={`text-[11px] font-medium text-indigo-700 dark:text-cyan-300 hover:underline ${FOCUS_RING} rounded`}
            >
              {jsonExpanded
                ? isHi ? 'JSON छिपाएँ' : 'Hide JSON'
                : isHi ? 'संरचित JSON देखें' : 'View structured JSON'}
            </button>
            {jsonExpanded && (
              <pre className="max-h-64 overflow-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-950 p-3 font-mono text-[11px] text-cyan-200">
                {msg.extractJson}
              </pre>
            )}
          </div>
        )}

        {msg.activeMs !== undefined && msg.billableMs !== undefined && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-200/70 dark:border-slate-800/70 pt-2.5 text-[10px] font-mono text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/10 dark:bg-cyan-500/10 px-2 py-0.5 font-semibold text-indigo-700 dark:text-cyan-300">
              <Timer className="h-3 w-3" aria-hidden="true" />
              {msg.modelId}
            </span>
            <span>
              {isHi ? 'सक्रिय' : 'active'}: {formatMs(msg.activeMs)} ms
            </span>
            <span>·</span>
            <span>
              {isHi ? 'बिल योग्य' : 'billable'}: {formatMs(msg.billableMs)} ms
            </span>
            <span>·</span>
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              {isHi ? '₹0 / $0 (Shadow)' : '$0 / ₹0 (Shadow)'}
            </span>
            {msg.authoritativeNote && (
              <span className="font-sans text-[10px] opacity-80">
                · {msg.authoritativeNote}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

export function ChatWorkspace({
  locale,
  userName,
  hasActiveProject,
  initialSkillId,
  onNavigate,
  onNotify,
}: ChatWorkspaceProps) {
  const isHi = locale === 'hi';
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Studio ज्योतिष-प्रथम है: preset न हो तो पहला ज्योतिष skill डिफ़ॉल्ट रहता है।
  const [activeSkillId, setActiveSkillId] = useState<SkillId>(initialSkillId ?? 'jyotish_grah_bhava');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [jyotishSource, setJyotishSource] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [expandedJsonIds, setExpandedJsonIds] = useState<Record<string, boolean>>({});
  const [rawSceneIds, setRawSceneIds] = useState<Record<string, boolean>>({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const drawerCloseRef = useRef<HTMLButtonElement | null>(null);
  const audioUrlsRef = useRef<string[]>([]);

  const activeSkill = useMemo(() => getSkillById(activeSkillId), [activeSkillId]);
  // Composer में दिखाई देने वाला ज्योतिष template slash-command target से भी
  // आ सकता है — ताकि submit gating (canSubmit/handleSubmit) और दृश्यमान
  // स्रोत-इनपुट हमेशा एक ही skill को देखें।
  const slashTargetSkill = parseLeadingSlashCommand(input).matchedSkill;
  const composerTemplateSkill = slashTargetSkill ?? activeSkill;
  const activeJyotishTemplate = composerTemplateSkill.jyotishTemplateId
    ? getJyotishTemplate(composerTemplateSkill.jyotishTemplateId)
    : null;

  const slashMatches = useMemo(() => {
    if (!input.startsWith('/') || /\s/.test(input)) return [];
    return matchSkillsBySlashQuery(input);
  }, [input]);

  const showSlashPopover = !slashDismissed && slashMatches.length > 0;
  const activeOptionId =
    showSlashPopover && slashMatches[slashIndex]
      ? `slash-option-${slashMatches[slashIndex].id}`
      : undefined;

  // Smart reduced-motion aware auto-scroll only when near bottom
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    if (distanceFromBottom > 180 && messages.length > 1) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    endRef.current?.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [messages.length, sending]);

  // Mobile drawer focus & Escape handling
  useEffect(() => {
    if (!sidebarOpen) return;
    const trigger = menuTriggerRef.current;
    drawerCloseRef.current?.focus();
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      trigger?.focus();
    };
  }, [sidebarOpen]);

  useEffect(() => {
    const urls = audioUrlsRef.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const resetChat = useCallback(() => {
    audioUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    audioUrlsRef.current = [];
    setMessages([]);
    setInput('');
    setSelectedFile(null);
    setRightsConfirmed(false);
    setSlashDismissed(false);
    setExpandedJsonIds({});
    setRawSceneIds({});
    if (fileInputRef.current) fileInputRef.current.value = '';
    textareaRef.current?.focus();
  }, []);

  const selectSkill = useCallback(
    (skill: PururupaSkill) => {
      if (!skill.enabled) {
        onNotify(
          isHi
            ? `${skill.labelHi} अभी Phase 2 के लिए लॉक है (डायरेक्टर अनुमोदन आवश्यक)।`
            : `${skill.labelEn} is locked for Phase 2 (requires approval).`,
          'error'
        );
        return;
      }
      setActiveSkillId(skill.id);
      setSelectedFile(null);
      setRightsConfirmed(false);
      setSlashDismissed(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setSidebarOpen(false);
      textareaRef.current?.focus();
    },
    [isHi, onNotify]
  );

  const handleApplySlashSkill = useCallback(
    (skill: PururupaSkill) => {
      if (!skill.enabled) {
        onNotify(
          isHi
            ? `${skill.labelHi} अभी Phase 2 के लिए लॉक है।`
            : `${skill.labelEn} is locked for Phase 2.`,
          'error'
        );
        return;
      }
      setActiveSkillId(skill.id);
      setInput('');
      setSelectedFile(null);
      setRightsConfirmed(false);
      setSlashIndex(0);
      setSlashDismissed(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      textareaRef.current?.focus();
    },
    [isHi, onNotify]
  );

  const handleCopy = useCallback(
    async (id: string, text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedId(id);
        window.setTimeout(() => {
          setCopiedId((curr) => (curr === id ? null : curr));
        }, 1800);
      } catch {
        onNotify(isHi ? 'क्लिपबोर्ड पर कॉपी नहीं हो सका।' : 'Could not copy to clipboard.', 'error');
      }
    },
    [isHi, onNotify]
  );

  const handleToggleRaw = useCallback((id: string) => {
    setRawSceneIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const handleToggleJson = useCallback((id: string) => {
    setExpandedJsonIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const maxBytes = activeSkill.id === 'transcribe' ? MAX_TRANSCRIBE_BYTES : MAX_EXTRACT_BYTES;
    if (file.size > maxBytes) {
      const limitLabel = activeSkill.id === 'transcribe' ? '10 MiB' : '30 MiB';
      onNotify(
        isHi
          ? `फ़ाइल सीमा से बड़ी है। अधिकतम सीमा ${limitLabel} है।`
          : `File exceeds the ${limitLabel} limit.`,
        'error'
      );
      e.target.value = '';
      return;
    }
    setSelectedFile(file);
  };

  const executeSkillRequest = useCallback(
    async (payload: RetryPayload, options?: { replaceErrorId?: string }) => {
      const skill = getSkillById(payload.skillId);
      if (!skill.enabled || !skill.endpoint) return;

      const trimmedPrompt = payload.prompt.trim();

      if (options?.replaceErrorId) {
        setMessages((prev) => prev.filter((m) => m.id !== options.replaceErrorId));
      } else {
        const userMsgId = `u_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        setMessages((prev) => [
          ...prev,
          {
            id: userMsgId,
            role: 'user',
            skillId: skill.id,
            text:
              trimmedPrompt ||
              (payload.file
                ? isHi
                  ? `फ़ाइल प्रोसेस करें: ${payload.file.name}`
                  : `Process file: ${payload.file.name}`
                : ''),
            fileName: payload.file?.name,
            createdAt: Date.now(),
          },
        ]);
      }

      setSending(true);
      const t0 = performance.now();

      try {
        let resp: Response;
        if (skill.id === 'extract') {
          const form = new FormData();
          if (!payload.file) {
            throw new Error(isHi ? 'कृपया पहले एक फ़ाइल अटैच करें।' : 'Please attach a file first.');
          }
          form.append('file', payload.file, payload.file.name);
          resp = await fetch('/api/worker/extract', { method: 'POST', body: form });
        } else if (skill.id === 'transcribe') {
          const form = new FormData();
          if (!payload.file) {
            throw new Error(
              isHi ? 'कृपया पहले एक ऑडियो फ़ाइल अटैच करें।' : 'Please attach an audio file first.'
            );
          }
          form.append('audio', payload.file, payload.file.name);
          form.append('rightsConfirmed', payload.rightsConfirmed ? 'true' : 'false');
          resp = await fetch('/api/ai/transcribe', { method: 'POST', body: form });
        } else if (skill.id === 'tts') {
          resp = await fetch('/api/ai/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: trimmedPrompt,
              voice: 'Kore',
              language: isHi ? 'hi-IN' : 'en-US',
              rightsConfirmed: payload.rightsConfirmed,
            }),
          });
        } else {
          resp = await fetch('/api/ai/assist', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              task: mapSkillToAssistTask(skill.id),
              prompt: trimmedPrompt,
              language: isHi ? 'hi' : 'en',
              ...(skill.jyotishTemplateId
                ? {
                    jyotishTemplateId: skill.jyotishTemplateId,
                    sourceCitation: (payload.jyotishSource ?? '').trim(),
                  }
                : {}),
            }),
          });
        }

        const activeMs = Math.max(1, Math.round(performance.now() - t0));
        const billableMs = Math.max(MIN_BILLABLE_MS, activeMs);
        const data: unknown = await resp.json().catch(() => ({}));

        if (!resp.ok) {
          const errMsg = extractSafeErrorMessage(
            data,
            isHi
              ? `सेवा उपलब्ध नहीं है (HTTP ${resp.status})।`
              : `Service unavailable (HTTP ${resp.status}).`
          );
          setMessages((prev) => [
            ...prev,
            {
              id: `e_${Date.now()}`,
              role: 'error',
              skillId: skill.id,
              text: errMsg,
              modelId: skill.modelId,
              activeMs,
              billableMs,
              createdAt: Date.now(),
              retryPayload: payload,
            },
          ]);
          return;
        }

        if (skill.id === 'tts') {
          const rec = data as {
            audioBase64?: string;
            mimeType?: string;
            model?: string;
            notice?: string;
          };
          if (!rec.audioBase64) {
            throw new Error(isHi ? 'वॉइसओवर ऑडियो प्राप्त नहीं हुआ।' : 'No audio returned.');
          }
          const mime = rec.mimeType || 'audio/wav';
          const url = base64ToBlobUrl(rec.audioBase64, mime);
          audioUrlsRef.current.push(url);
          setMessages((prev) => [
            ...prev,
            {
              id: `a_${Date.now()}`,
              role: 'assistant',
              skillId: skill.id,
              text: isHi
                ? 'आपका AI वॉइसओवर तैयार है। आप इसे सीधे नीचे सुन या WAV में डाउनलोड कर सकते हैं।'
                : 'Your AI voiceover is ready to play or download as WAV below.',
              audioUrl: url,
              audioMimeType: mime,
              audioNotice: rec.notice,
              modelId: rec.model || skill.modelId,
              activeMs,
              billableMs,
              authoritativeNote: isHi ? 'क्लाइंट अनुमान (Shadow)' : 'Client estimate (Shadow)',
              createdAt: Date.now(),
            },
          ]);
        } else if (skill.id === 'transcribe') {
          const rec = data as { transcript?: string; model?: string };
          setMessages((prev) => [
            ...prev,
            {
              id: `a_${Date.now()}`,
              role: 'assistant',
              skillId: skill.id,
              text: rec.transcript || (isHi ? 'कोई पाठ प्राप्त नहीं हुआ।' : 'No transcript returned.'),
              modelId: rec.model || skill.modelId,
              activeMs,
              billableMs,
              authoritativeNote: isHi ? 'क्लाइंट अनुमान (Shadow)' : 'Client estimate (Shadow)',
              createdAt: Date.now(),
            },
          ]);
        } else if (skill.id === 'extract') {
          const rec = data as {
            extracted_text?: string;
            text?: string;
            chunks?: unknown[];
            summary?: string;
            model?: string;
          };
          const previewText =
            (typeof rec.extracted_text === 'string' && rec.extracted_text.trim()) ||
            (typeof rec.text === 'string' && rec.text.trim()) ||
            (typeof rec.summary === 'string' && rec.summary.trim()) ||
            (isHi
              ? `फ़ाइल एक्सट्रैक्ट हो गई (${Array.isArray(rec.chunks) ? rec.chunks.length : 0} चंक्स)।`
              : `File extracted (${Array.isArray(rec.chunks) ? rec.chunks.length : 0} chunks).`);
          setMessages((prev) => [
            ...prev,
            {
              id: `a_${Date.now()}`,
              role: 'assistant',
              skillId: skill.id,
              text: previewText.slice(0, 1600),
              extractJson: JSON.stringify(data, null, 2),
              modelId: rec.model || skill.modelId,
              activeMs,
              billableMs,
              authoritativeNote: isHi
                ? 'सर्वर usage_sessions आधिकारिक (Shadow)'
                : 'Server usage_sessions authoritative (Shadow)',
              createdAt: Date.now(),
            },
          ]);
        } else {
          const rec = data as {
            text?: string;
            model?: string;
            claimBoundaryHi?: string;
            claimBoundaryEn?: string;
          };
          const baseText = rec.text || (isHi ? 'कोई उत्तर प्राप्त नहीं हुआ।' : 'No response text.');
          const boundary = isHi ? rec.claimBoundaryHi : (rec.claimBoundaryEn ?? rec.claimBoundaryHi);
          const text =
            skill.jyotishTemplateId && boundary
              ? `${baseText}\n\n[${isHi ? 'दावा-सीमा (ड्राफ़्ट — संस्थापक अनुमोदन आवश्यक)' : 'Claim boundary (draft — founder approval required)'}] ${boundary}`
              : baseText;
          setMessages((prev) => [
            ...prev,
            {
              id: `a_${Date.now()}`,
              role: 'assistant',
              skillId: skill.id,
              text,
              modelId: rec.model || skill.modelId,
              activeMs,
              billableMs,
              authoritativeNote: isHi ? 'क्लाइंट अनुमान (Shadow)' : 'Client estimate (Shadow)',
              createdAt: Date.now(),
            },
          ]);
        }
      } catch (err) {
        const activeMs = Math.max(1, Math.round(performance.now() - t0));
        const billableMs = Math.max(MIN_BILLABLE_MS, activeMs);
        setMessages((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            role: 'error',
            skillId: skill.id,
            text:
              err instanceof Error
                ? err.message
                : isHi
                  ? 'अनुरोध पूरा नहीं हो सका।'
                  : 'Request failed.',
            modelId: skill.modelId,
            activeMs,
            billableMs,
            createdAt: Date.now(),
            retryPayload: payload,
          },
        ]);
      } finally {
        setSending(false);
      }
    },
    [isHi]
  );

  const canSubmit = useMemo(() => {
    if (sending || !activeSkill.enabled) return false;
    const { matchedSkill, remainder } = parseLeadingSlashCommand(input);
    const target = matchedSkill ?? activeSkill;
    if (!target.enabled) return true; // allow submit to surface clean locked notice
    if (target.requiresConsent && !rightsConfirmed) return false;
    if (target.jyotishTemplateId && !hasValidJyotishSource(jyotishSource)) return false;
    if (target.requiresFile) return Boolean(selectedFile);
    const effectivePrompt = matchedSkill ? remainder : input.trim();
    return effectivePrompt.length >= (target.id === 'tts' ? 2 : 5);
  }, [activeSkill, input, jyotishSource, rightsConfirmed, selectedFile, sending]);

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    if (sending) return;

    const { matchedSkill, remainder } = parseLeadingSlashCommand(input);
    const targetSkill = matchedSkill ?? activeSkill;

    if (!targetSkill.enabled) {
      onNotify(
        isHi
          ? `${targetSkill.labelHi} अभी Phase 2 के लिए लॉक है (डायरेक्टर अनुमोदन आवश्यक)।`
          : `${targetSkill.labelEn} is locked for Phase 2 (requires approval).`,
        'error'
      );
      return;
    }

    if (matchedSkill && matchedSkill.id !== activeSkill.id) {
      setActiveSkillId(matchedSkill.id);
      if (matchedSkill.requiresConsent && !rightsConfirmed) {
        setInput(remainder);
        setSlashDismissed(true);
        onNotify(
          isHi
            ? `${matchedSkill.labelHi} के लिए कृपया नीचे अधिकार सहमति चेकबॉक्स चुनें।`
            : `Please confirm the rights consent checkbox for ${matchedSkill.labelEn}.`,
          'error'
        );
        return;
      }
      if (matchedSkill.requiresFile && !selectedFile) {
        setInput(remainder);
        setSlashDismissed(true);
        onNotify(
          isHi
            ? `${matchedSkill.labelHi} के लिए कृपया एक फ़ाइल अटैच करें।`
            : `Please attach a file for ${matchedSkill.labelEn}.`,
          'error'
        );
        return;
      }
    }

    if (targetSkill.jyotishTemplateId && !hasValidJyotishSource(jyotishSource)) {
      const template = getJyotishTemplate(targetSkill.jyotishTemplateId);
      onNotify(
        isHi
          ? `ज्योतिष स्क्रिप्ट के लिए शास्त्रीय स्रोत आवश्यक है। ${template?.sourceRequirementHi ?? ''}`
          : `A classical source is required for ${targetSkill.labelEn}. ${template?.sourceRequirementHi ?? ''}`,
        'error'
      );
      return;
    }

    if (!canSubmit) return;

    const payload: RetryPayload = {
      skillId: targetSkill.id,
      prompt: matchedSkill ? remainder : input,
      file: selectedFile,
      rightsConfirmed,
      jyotishSource: targetSkill.jyotishTemplateId ? jyotishSource : undefined,
    };
    setInput('');
    setJyotishSource('');
    setSelectedFile(null);
    setSlashDismissed(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    void executeSkillRequest(payload);
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (showSlashPopover) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((prev) => (prev + 1) % slashMatches.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex((prev) => (prev - 1 + slashMatches.length) % slashMatches.length);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const picked = slashMatches[slashIndex];
        if (picked) handleApplySlashSkill(picked);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashDismissed(true);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const renderSidebarContent = (isMobileDrawer: boolean) => (
    <div className="flex h-full flex-col gap-4 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="brand-gradient inline-flex h-8 w-8 items-center justify-center rounded-xl text-xs font-bold text-white shadow-sm">
            पु
          </span>
          <div className="leading-tight">
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {isHi ? 'ज्योतिष स्किल्स स्टूडियो' : 'Jyotish Skills Studio'}
            </p>
            <p className="text-[10px] text-slate-600 dark:text-slate-400">
              {isHi ? 'Shadow मीटरिंग · ₹0' : 'Shadow metering · ₹0'}
            </p>
          </div>
        </div>
        {isMobileDrawer && (
          <button
            ref={drawerCloseRef}
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label={isHi ? 'साइडबार बंद करें' : 'Close sidebar'}
            className={`rounded-lg p-1.5 text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800 ${FOCUS_RING}`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={resetChat}
        className={`brand-gradient inline-flex w-full items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:opacity-95 ${FOCUS_RING}`}
      >
        <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
        {isHi ? 'नई चैट शुरू करें' : 'New Chat'}
      </button>

      <div className="flex-1 overflow-y-auto space-y-4 pr-0.5">
        <div>
          <p className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            {isHi ? 'सक्रिय व आगामी स्किल्स (/)' : 'Skills (/)'}
          </p>
          <div className="space-y-1">
            {BUILTIN_SKILLS.map((skill) => {
              const selected = skill.id === activeSkillId;
              return (
                <button
                  key={skill.id}
                  type="button"
                  onClick={() => selectSkill(skill)}
                  aria-pressed={selected}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition ${FOCUS_RING} ${
                    selected
                      ? 'bg-white dark:bg-slate-800 shadow-sm ring-1 ring-indigo-500/35 dark:ring-cyan-400/35 text-slate-900 dark:text-white'
                      : skill.enabled
                        ? 'text-slate-700 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800/70'
                        : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <span
                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-white shadow-sm ${skill.accentGradient}`}
                  >
                    <SkillIcon id={skill.id} className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-1 font-medium">
                      <span className="truncate">{isHi ? skill.labelHi : skill.labelEn}</span>
                      {!skill.enabled && (
                        <span className="rounded-full bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 text-[9px] font-semibold text-slate-700 dark:text-slate-300">
                          Phase 2
                        </span>
                      )}
                    </span>
                    <span className="block truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {skill.slash}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-slate-200/70 dark:border-slate-800/70 pt-3">
          <p className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            {isHi ? 'वर्कस्पेस टूल्स' : 'Workspace Tools'}
          </p>
          <div className="space-y-0.5">
            {(
              [
                { id: 'dashboard', label: isHi ? 'डैशबोर्ड' : 'Dashboard', icon: Home },
                { id: 'studio', label: isHi ? 'वीडियो स्टूडियो' : 'Video Studio', icon: Film },
                { id: 'extract', label: isHi ? 'एक्सट्रैक्शन हब' : 'Extraction Hub', icon: ScanText },
                { id: 'ai', label: isHi ? 'क्लासिक AI टूल्स' : 'Classic AI Tools', icon: FileAudio },
                { id: 'jobs', label: isHi ? 'कार्य कतार' : 'Jobs Queue', icon: ListChecks },
                { id: 'account', label: isHi ? 'खाता व नियम' : 'Account & Rules', icon: Shield },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSidebarOpen(false);
                    onNavigate(item.id);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800/70 transition ${FOCUS_RING}`}
                >
                  <Icon className="h-3.5 w-3.5 text-indigo-600 dark:text-cyan-400" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="border-t border-slate-200/70 dark:border-slate-800/70 pt-3 flex items-center justify-between px-1 text-[11px] text-slate-600 dark:text-slate-400">
        <Link
          href="/docs"
          className={`inline-flex items-center gap-1 underline underline-offset-2 hover:text-indigo-700 dark:hover:text-cyan-300 rounded ${FOCUS_RING}`}
        >
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          {isHi ? 'डॉक्स' : 'Docs'}
        </Link>
        <Link
          href="/pricing"
          className={`inline-flex items-center gap-1 underline underline-offset-2 hover:text-indigo-700 dark:hover:text-cyan-300 rounded ${FOCUS_RING}`}
        >
          <Timer className="h-3.5 w-3.5" aria-hidden="true" />
          {isHi ? 'कीमतें' : 'Pricing'}
        </Link>
      </div>
    </div>
  );

  return (
    <div className="mx-auto flex h-[calc(100dvh-3.5rem-4rem)] md:h-[calc(100dvh-3.5rem)] max-w-[1440px] relative">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-72 shrink-0 border-r border-slate-200/80 dark:border-slate-800 bg-white/85 dark:bg-[#0f1422]/90">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      <AnimatePresence>
        {sidebarOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
              aria-hidden="true"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label={isHi ? 'स्किल्स व वर्कस्पेस मेनू' : 'Skills and workspace menu'}
              initial={{ x: -290 }}
              animate={{ x: 0 }}
              exit={{ x: -290 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-y-0 left-0 z-50 w-72 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1422] shadow-2xl lg:hidden"
            >
              {renderSidebarContent(true)}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Chat Canvas (inert when mobile drawer dialog is open) */}
      <section
        className="flex min-w-0 flex-1 flex-col"
        inert={sidebarOpen || undefined}
      >
        {/* Compact Canvas Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 bg-white/85 dark:bg-[#0f1422]/85 px-4 py-2.5 backdrop-blur-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              ref={menuTriggerRef}
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label={isHi ? 'स्किल्स मेनू खोलें' : 'Open skills menu'}
              aria-expanded={sidebarOpen}
              className={`rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-slate-700 dark:text-slate-200 lg:hidden ${FOCUS_RING}`}
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${activeSkill.accentSoftBg}`}
            >
              <SkillIcon id={activeSkill.id} className="h-3.5 w-3.5" />
              <span>{isHi ? activeSkill.labelHi : activeSkill.labelEn}</span>
              <span className="font-mono text-[10px] opacity-80">{activeSkill.slash}</span>
            </span>
            <span className="hidden sm:inline truncate text-xs text-slate-600 dark:text-slate-400">
              {isHi ? activeSkill.descriptionHi : activeSkill.descriptionEn}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              title={
                isHi
                  ? 'अभी समय-आधारित बिलिंग केवल Shadow मोड (₹0 / $0) में है।'
                  : 'Time-based billing is currently in Shadow mode (₹0 / $0).'
              }
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-800 dark:text-emerald-300"
            >
              <Timer className="h-3 w-3" aria-hidden="true" />
              {isHi ? '3s न्यूनतम · ms मीटर · ₹0' : '3s min · ms meter · $0'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate(hasActiveProject ? 'studio' : 'dashboard')}
              className={`inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 ${FOCUS_RING}`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{isHi ? 'स्टूडियो' : 'Studio'}</span>
            </button>
          </div>
        </div>

        {/* Messages / Empty Hero */}
        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
          <div className="mx-auto max-w-4xl space-y-5">
            {messages.length === 0 ? (
              <div className="py-6 sm:py-10 space-y-7">
                <div className="text-center space-y-3">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/25 bg-white/90 dark:bg-slate-900/90 px-3.5 py-1 text-xs font-medium text-indigo-700 dark:text-cyan-300 shadow-xs">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    {isHi ? 'रंग-बिरंगा Chat-First AI स्टूडियो' : 'Vibrant Chat-First AI Studio'}
                  </div>
                  <h1 className="text-2xl sm:text-4xl font-bold tracking-tight">
                    <span className="brand-gradient-text">
                      {isHi
                        ? `नमस्ते ${userName || 'निर्माता'}! आज क्या बनाएँ?`
                        : `Welcome ${userName || 'Creator'}! What shall we build?`}
                    </span>
                  </h1>
                  <p className="mx-auto max-w-2xl text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {isHi
                      ? 'कोई भी स्किल चुनें या नीचे चैट बॉक्स में / टाइप करें। सभी कार्य असली API और समय-आधारित Shadow मीटरिंग (₹0 / $0) के साथ चलते हैं — कोई डेमो डेटा नहीं।'
                      : 'Pick a skill card below or type / in the composer. All actions connect to live APIs with ms-accurate Shadow metering ($0 / ₹0) — zero fake data.'}
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {BUILTIN_SKILLS.filter((s) => s.enabled).map((skill) => (
                    <motion.button
                      key={skill.id}
                      type="button"
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.99 }}
                      onClick={() => selectSkill(skill)}
                      className={`group rounded-2xl border p-4 text-left transition shadow-xs hover:shadow-md ${FOCUS_RING} ${
                        activeSkillId === skill.id
                          ? 'border-indigo-500/45 dark:border-cyan-400/45 bg-white dark:bg-slate-900 ring-2 ring-indigo-500/15 dark:ring-cyan-400/15'
                          : 'border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/85 hover:bg-white dark:hover:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md ${skill.accentGradient}`}
                        >
                          <SkillIcon id={skill.id} className="h-5 w-5" />
                        </span>
                        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-700 dark:text-slate-300">
                          {skill.slash}
                        </span>
                      </div>
                      <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {isHi ? skill.labelHi : skill.labelEn}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {isHi ? skill.descriptionHi : skill.descriptionEn}
                      </p>
                    </motion.button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const skill = getSkillById(msg.skillId);
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-br-sm brand-gradient px-4 py-3 text-sm text-white shadow-md shadow-indigo-500/15 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/90">
                          <SkillIcon id={msg.skillId} className="h-3 w-3" />
                          <span>{skill.slash}</span>
                          {msg.fileName && (
                            <span className="truncate rounded-full bg-white/20 px-2 py-0.5 font-mono normal-case">
                              📎 {msg.fileName}
                            </span>
                          )}
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                      </div>
                    </div>
                  );
                }

                if (msg.role === 'error') {
                  return (
                    <div key={msg.id} className="flex justify-start">
                      <div
                        role="alert"
                        className="max-w-[90%] sm:max-w-[80%] rounded-2xl rounded-bl-sm border border-rose-300/80 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/80 p-4 text-xs sm:text-sm text-rose-900 dark:text-rose-200 space-y-2.5"
                      >
                        <div className="flex items-start gap-2">
                          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-700 dark:text-rose-400" aria-hidden="true" />
                          <p className="leading-relaxed">{msg.text}</p>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-rose-200 dark:border-rose-900/60">
                          {msg.activeMs !== undefined && msg.billableMs !== undefined && (
                            <span className="font-mono text-[10px] text-rose-800 dark:text-rose-300">
                              {msg.modelId} · {formatMs(msg.activeMs)} ms · shadow ₹0
                            </span>
                          )}
                          {msg.retryPayload && (
                            <button
                              type="button"
                              disabled={sending}
                              onClick={() => {
                                if (msg.retryPayload) {
                                  void executeSkillRequest(msg.retryPayload, {
                                    replaceErrorId: msg.id,
                                  });
                                }
                              }}
                              className={`rounded-lg bg-rose-700 px-3 py-1 text-[11px] font-semibold text-white hover:bg-rose-800 disabled:opacity-50 ${FOCUS_RING}`}
                            >
                              {isHi ? 'पुनः प्रयास करें' : 'Retry'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <AssistantMessageCard
                    key={msg.id}
                    msg={msg}
                    isHi={isHi}
                    copiedId={copiedId}
                    rawView={Boolean(rawSceneIds[msg.id])}
                    jsonExpanded={Boolean(expandedJsonIds[msg.id])}
                    onToggleRaw={handleToggleRaw}
                    onToggleJson={handleToggleJson}
                    onCopy={(id, text) => {
                      void handleCopy(id, text);
                    }}
                  />
                );
              })
            )}

            {sending && (
              <div className="flex justify-start" role="status" aria-live="polite">
                <div className="inline-flex items-center gap-2.5 rounded-2xl border border-indigo-500/25 bg-white/95 dark:bg-slate-900/95 px-4 py-3 text-xs font-medium text-indigo-700 dark:text-cyan-300 shadow-xs">
                  <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
                  <span>
                    {isHi
                      ? `${activeSkill.labelHi} चल रहा है…`
                      : `Running ${activeSkill.labelEn}…`}
                  </span>
                </div>
              </div>
            )}

            <div ref={endRef} />
          </div>
        </div>

        {/* Floating Bottom Composer */}
        <div className="border-t border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-[#0f1422]/90 px-4 py-3 sm:px-8">
          <form onSubmit={handleSubmit} className="relative mx-auto max-w-4xl space-y-2.5">
            {/* Slash Command Listbox Popover (ARIA combobox pattern) */}
            <AnimatePresence>
              {showSlashPopover && (
                <motion.div
                  id={SLASH_LISTBOX_ID}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.14 }}
                  role="listbox"
                  aria-label={isHi ? 'स्किल चुनें' : 'Choose a skill'}
                  className="absolute bottom-full left-0 right-0 z-30 mb-2 max-h-64 overflow-y-auto rounded-2xl border border-indigo-500/25 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-xl"
                >
                  {slashMatches.map((skill, idx) => (
                    <div
                      key={skill.id}
                      id={`slash-option-${skill.id}`}
                      role="option"
                      tabIndex={-1}
                      aria-selected={idx === slashIndex}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleApplySlashSkill(skill);
                      }}
                      onMouseEnter={() => setSlashIndex(idx)}
                      className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs transition ${
                        idx === slashIndex
                          ? 'bg-indigo-500/10 dark:bg-cyan-500/15 text-slate-900 dark:text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span
                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-white ${skill.accentGradient}`}
                      >
                        <SkillIcon id={skill.id} className="h-3.5 w-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 font-semibold">
                          <span>{skill.slash}</span>
                          <span className="font-normal text-slate-600 dark:text-slate-400">
                            {isHi ? skill.labelHi : skill.labelEn}
                          </span>
                          {!skill.enabled && (
                            <span className="rounded-full bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 text-[9px] font-semibold">
                              Phase 2
                            </span>
                          )}
                        </span>
                        <span className="block truncate text-[11px] text-slate-600 dark:text-slate-400">
                          {isHi ? skill.descriptionHi : skill.descriptionEn}
                        </span>
                      </span>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Consent Checkbox (required & unchecked by default for tts/transcribe) */}
            {activeSkill.requiresConsent && (
              <label className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-950 dark:text-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rightsConfirmed}
                  onChange={(e) => setRightsConfirmed(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 rounded accent-indigo-600"
                />
                <span>
                  {isHi
                    ? 'मैं पुष्टि करता/करती हूँ कि मेरे पास इस पाठ/ऑडियो के उपयोग का वैध अधिकार है और मैं किसी भी भ्रामक प्रतिरूपण के लिए इसका उपयोग नहीं करूँगा/करूँगी।'
                    : 'I confirm I have rights to process this text/audio and will not use it for deceptive impersonation.'}
                </span>
              </label>
            )}

            <div className="rounded-2xl border border-indigo-500/25 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 shadow-md shadow-indigo-500/5 focus-within:ring-2 focus-within:ring-indigo-500/35 dark:focus-within:ring-cyan-400/35 transition">
              {activeJyotishTemplate && (
                <div className="mb-2 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2">
                  <label
                    htmlFor="chat-jyotish-source"
                    className="block text-[11px] font-semibold text-amber-900 dark:text-amber-200"
                  >
                    {isHi ? 'शास्त्रीय स्रोत (अनिवार्य)' : 'Classical source (required)'} —{' '}
                    {isHi ? activeJyotishTemplate.titleHi : activeJyotishTemplate.titleEn}
                  </label>
                  <input
                    id="chat-jyotish-source"
                    type="text"
                    value={jyotishSource}
                    onChange={(e) => setJyotishSource(e.target.value)}
                    maxLength={500}
                    placeholder={
                      isHi
                        ? 'जैसे: बृहत् पाराशर होरा शास्त्र, अध्याय 6, श्लोक 12'
                        : 'e.g. Brihat Parashara Hora Shastra, ch. 6, verse 12'
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
                  />
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {isHi
                      ? `${activeJyotishTemplate.sourceRequirementHi} दावा-सीमा: ${activeJyotishTemplate.claimBoundaryHi}`
                      : `${activeJyotishTemplate.sourceRequirementEn} Claim boundary: ${activeJyotishTemplate.claimBoundaryEn}`}
                  </p>
                </div>
              )}
              {selectedFile && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-indigo-500/10 dark:bg-cyan-500/10 px-3 py-1.5 text-xs text-indigo-800 dark:text-cyan-200">
                  <span className="truncate font-mono">
                    📎 {selectedFile.name} ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MiB)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    aria-label={isHi ? 'फ़ाइल हटाएँ' : 'Remove file'}
                    className={`rounded p-0.5 hover:bg-white/60 dark:hover:bg-slate-800 ${FOCUS_RING}`}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              <div className="flex items-end gap-2">
                {activeSkill.requiresFile && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept={activeSkill.acceptMime}
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      aria-label={isHi ? 'फ़ाइल अटैच करें' : 'Attach file'}
                      title={isHi ? 'फ़ाइल अटैच करें' : 'Attach file'}
                      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-slate-700 transition ${FOCUS_RING}`}
                    >
                      <Paperclip className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </>
                )}

                <textarea
                  ref={textareaRef}
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={showSlashPopover}
                  aria-controls={showSlashPopover ? SLASH_LISTBOX_ID : undefined}
                  aria-activedescendant={activeOptionId}
                  rows={1}
                  value={input}
                  maxLength={activeSkill.id === 'tts' ? 1200 : 2000}
                  onChange={(e) => {
                    setInput(e.target.value);
                    setSlashIndex(0);
                    setSlashDismissed(false);
                  }}
                  onKeyDown={handleComposerKeyDown}
                  placeholder={isHi ? activeSkill.placeholderHi : activeSkill.placeholderEn}
                  aria-label={isHi ? 'AI संदेश लिखें' : 'Write AI message'}
                  className="max-h-36 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none"
                />

                <button
                  type="submit"
                  disabled={!canSubmit}
                  aria-label={isHi ? 'भेजें' : 'Send'}
                  className={`brand-gradient inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-md shadow-indigo-500/25 transition hover:opacity-95 disabled:opacity-40 disabled:cursor-not-allowed ${FOCUS_RING}`}
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
                  ) : (
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <p className="text-center text-[10px] text-slate-600 dark:text-slate-400">
              {isHi
                ? 'स्किल बदलने के लिए / टाइप करें · Shadow मोड में सभी कॉल ₹0 हैं (कोई वास्तविक बिलिंग नहीं)।'
                : 'Type / to switch skills · Shadow mode logs ms usage at $0 (no real billing yet).'}
            </p>
          </form>
        </div>
      </section>
    </div>
  );
}
