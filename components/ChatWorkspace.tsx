'use client';

import {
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
import type { Locale } from '@/lib/types';

type WorkspaceRoute = 'dashboard' | 'extract' | 'studio' | 'ai' | 'jobs' | 'account';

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
  retryPayload?: {
    skillId: SkillId;
    prompt: string;
    file?: File | null;
    rightsConfirmed: boolean;
  };
}

interface ChatWorkspaceProps {
  locale: Locale;
  userName: string;
  hasActiveProject: boolean;
  onNavigate: (view: WorkspaceRoute) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

const MIN_BILLABLE_MS = 3_000;
const MAX_EXTRACT_BYTES = 30 * 1024 * 1024;
const MAX_TRANSCRIBE_BYTES = 10 * 1024 * 1024;

function SkillIcon({ id, className }: { id: SkillId; className?: string }) {
  switch (id) {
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

export function ChatWorkspace({
  locale,
  userName,
  hasActiveProject,
  onNavigate,
  onNotify,
}: ChatWorkspaceProps) {
  const isHi = locale === 'hi';
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeSkillId, setActiveSkillId] = useState<SkillId>('script');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [expandedJsonIds, setExpandedJsonIds] = useState<Record<string, boolean>>({});
  const [rawSceneIds, setRawSceneIds] = useState<Record<string, boolean>>({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const audioUrlsRef = useRef<string[]>([]);

  const activeSkill = useMemo(() => getSkillById(activeSkillId), [activeSkillId]);

  const slashMatches = useMemo(() => {
    if (!input.startsWith('/')) return [];
    // Hide popover once user has typed a space after the command
    if (/\s/.test(input)) return [];
    return matchSkillsBySlashQuery(input);
  }, [input]);

  const showSlashPopover = slashMatches.length > 0;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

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
    async (payload: {
      skillId: SkillId;
      prompt: string;
      file?: File | null;
      rightsConfirmed: boolean;
    }) => {
      const skill = getSkillById(payload.skillId);
      if (!skill.enabled || !skill.endpoint) return;

      const userMsgId = `u_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const trimmedPrompt = payload.prompt.trim();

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
              modelId: skill.modelId,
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
              modelId: skill.modelId,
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
            file_type?: string;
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
              modelId: skill.modelId,
              activeMs,
              billableMs,
              authoritativeNote: isHi
                ? 'सर्वर usage_sessions आधिकारिक (Shadow)'
                : 'Server usage_sessions authoritative (Shadow)',
              createdAt: Date.now(),
            },
          ]);
        } else {
          const rec = data as { text?: string; model?: string };
          setMessages((prev) => [
            ...prev,
            {
              id: `a_${Date.now()}`,
              role: 'assistant',
              skillId: skill.id,
              text: rec.text || (isHi ? 'कोई उत्तर प्राप्त नहीं हुआ।' : 'No response text.'),
              modelId: skill.modelId,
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
    if (activeSkill.requiresConsent && !rightsConfirmed) return false;
    if (activeSkill.requiresFile) return Boolean(selectedFile);
    return input.trim().length >= (activeSkill.id === 'tts' ? 2 : 5);
  }, [activeSkill, input, rightsConfirmed, selectedFile, sending]);

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!canSubmit) return;

    const payload = {
      skillId: activeSkill.id,
      prompt: input,
      file: selectedFile,
      rightsConfirmed,
    };
    setInput('');
    setSelectedFile(null);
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
        setInput('');
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col gap-4 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="brand-gradient inline-flex h-8 w-8 items-center justify-center rounded-xl text-xs font-bold text-white shadow-sm">
            पु
          </span>
          <div className="leading-tight">
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {isHi ? 'AI स्किल्स स्टूडियो' : 'AI Skills Studio'}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              {isHi ? 'Shadow मीटरिंग · ₹0' : 'Shadow metering · ₹0'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label={isHi ? 'साइडबार बंद करें' : 'Close sidebar'}
          className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 lg:hidden"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <button
        type="button"
        onClick={resetChat}
        className="brand-gradient inline-flex w-full items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:opacity-95"
      >
        <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
        {isHi ? 'नई चैट शुरू करें' : 'New Chat'}
      </button>

      <div className="flex-1 overflow-y-auto space-y-4 pr-0.5">
        <div>
          <p className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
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
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                    selected
                      ? 'bg-white/95 dark:bg-slate-800/95 shadow-sm ring-1 ring-indigo-500/30 dark:ring-cyan-400/30 text-slate-900 dark:text-white'
                      : skill.enabled
                        ? 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60'
                        : 'text-slate-400 dark:text-slate-500 hover:bg-slate-200/40 dark:hover:bg-slate-800/40'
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
                        <span className="rounded-full bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 text-[9px] font-semibold text-slate-600 dark:text-slate-300">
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
          <p className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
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
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/70 transition"
                >
                  <Icon className="h-3.5 w-3.5 text-indigo-500 dark:text-cyan-400" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="border-t border-slate-200/70 dark:border-slate-800/70 pt-3 flex items-center justify-between px-1 text-[11px] text-slate-600 dark:text-slate-400">
        <Link href="/docs" className="inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-cyan-300 hover:underline">
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          {isHi ? 'डॉक्स' : 'Docs'}
        </Link>
        <Link href="/pricing" className="inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-cyan-300 hover:underline">
          <Timer className="h-3.5 w-3.5" aria-hidden="true" />
          {isHi ? 'कीमतें' : 'Pricing'}
        </Link>
      </div>
    </div>
  );

  return (
    <div className="mx-auto flex h-[calc(100vh-3.5rem-4rem)] md:h-[calc(100vh-3.5rem)] max-w-[1440px] relative">
      {/* Desktop Frosted Sidebar */}
      <aside className="hidden lg:block w-72 shrink-0 border-r border-white/60 dark:border-slate-800/80 bg-white/55 dark:bg-[#0f1422]/65 backdrop-blur-xl">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      <AnimatePresence>
        {sidebarOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 z-40 bg-slate-950/45 backdrop-blur-xs lg:hidden"
            />
            <motion.aside
              initial={{ x: -290 }}
              animate={{ x: 0 }}
              exit={{ x: -290 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-y-0 left-0 z-50 w-72 border-r border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0f1422]/95 backdrop-blur-xl shadow-2xl lg:hidden"
            >
              {sidebarContent}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Chat Canvas */}
      <section className="flex min-w-0 flex-1 flex-col">
        {/* Compact Canvas Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/60 dark:border-slate-800/80 bg-white/40 dark:bg-[#0f1422]/40 px-4 py-2.5 backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label={isHi ? 'स्किल्स मेनू खोलें' : 'Open skills menu'}
              className="rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 p-1.5 text-slate-700 dark:text-slate-200 lg:hidden"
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
            <span className="hidden sm:inline truncate text-xs text-slate-500 dark:text-slate-400">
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
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
            >
              <Timer className="h-3 w-3" aria-hidden="true" />
              {isHi ? '3s न्यूनतम · ms मीटर · ₹0' : '3s min · ms meter · $0'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate(hasActiveProject ? 'studio' : 'dashboard')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white/75 dark:bg-slate-800/75 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{isHi ? 'स्टूडियो' : 'Studio'}</span>
            </button>
          </div>
        </div>

        {/* Messages / Empty Hero */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
          <div className="mx-auto max-w-4xl space-y-5">
            {messages.length === 0 ? (
              <div className="py-6 sm:py-10 space-y-7">
                <div className="text-center space-y-3">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/20 bg-white/75 dark:bg-slate-900/70 px-3.5 py-1 text-xs font-medium text-indigo-700 dark:text-cyan-300 shadow-xs backdrop-blur-md">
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
                      className={`group rounded-2xl border p-4 text-left backdrop-blur-xl transition shadow-xs hover:shadow-md ${
                        activeSkillId === skill.id
                          ? 'border-indigo-500/40 dark:border-cyan-400/40 bg-white/95 dark:bg-slate-900/90 ring-2 ring-indigo-500/15 dark:ring-cyan-400/15'
                          : 'border-white/70 dark:border-slate-800/80 bg-white/65 dark:bg-slate-900/55 hover:bg-white/90 dark:hover:bg-slate-900/80'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md ${skill.accentGradient}`}
                        >
                          <SkillIcon id={skill.id} className="h-5 w-5" />
                        </span>
                        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-600 dark:text-slate-300">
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
                        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/80">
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
                        className="max-w-[90%] sm:max-w-[80%] rounded-2xl rounded-bl-sm border border-rose-300/70 dark:border-rose-900/70 bg-rose-50/90 dark:bg-rose-950/60 p-4 text-xs sm:text-sm text-rose-900 dark:text-rose-200 backdrop-blur-md space-y-2.5"
                      >
                        <div className="flex items-start gap-2">
                          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                          <p className="leading-relaxed">{msg.text}</p>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-rose-200/70 dark:border-rose-900/50">
                          {msg.activeMs !== undefined && msg.billableMs !== undefined && (
                            <span className="font-mono text-[10px] text-rose-700/80 dark:text-rose-300/80">
                              {msg.modelId} · {formatMs(msg.activeMs)} ms · shadow ₹0
                            </span>
                          )}
                          {msg.retryPayload && (
                            <button
                              type="button"
                              disabled={sending}
                              onClick={() => {
                                if (msg.retryPayload) void executeSkillRequest(msg.retryPayload);
                              }}
                              className="rounded-lg bg-rose-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                            >
                              {isHi ? 'पुनः प्रयास करें' : 'Retry'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }

                const sceneCards = parseSceneCards(msg.text);
                const showSceneCards = sceneCards.length >= 2 && !rawSceneIds[msg.id];

                return (
                  <div key={msg.id} className="flex justify-start">
                    <div className="w-full max-w-[95%] sm:max-w-[86%] rounded-2xl rounded-bl-sm border border-white/80 dark:border-slate-800/90 bg-white/80 dark:bg-slate-900/75 p-4 sm:p-5 shadow-sm backdrop-blur-xl space-y-3">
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
                              onClick={() =>
                                setRawSceneIds((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                              }
                              className="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[10px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {showSceneCards
                                ? isHi ? 'कच्चा पाठ' : 'Raw text'
                                : isHi ? 'सीन कार्ड' : 'Scene cards'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              void handleCopy(msg.id, msg.text);
                            }}
                            aria-label={isHi ? 'उत्तर कॉपी करें' : 'Copy reply'}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[10px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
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
                              className="rounded-xl border border-indigo-500/20 dark:border-cyan-400/20 bg-gradient-to-br from-indigo-50/70 to-cyan-50/40 dark:from-indigo-950/35 dark:to-cyan-950/20 p-3 space-y-1.5"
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
                              className="inline-flex items-center gap-1 rounded-lg bg-pink-600 px-2.5 py-1 font-semibold text-white hover:bg-pink-700"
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
                            onClick={() =>
                              setExpandedJsonIds((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                            }
                            className="text-[11px] font-medium text-indigo-600 dark:text-cyan-400 hover:underline"
                          >
                            {expandedJsonIds[msg.id]
                              ? isHi ? 'JSON छिपाएँ' : 'Hide JSON'
                              : isHi ? 'संरचित JSON देखें' : 'View structured JSON'}
                          </button>
                          {expandedJsonIds[msg.id] && (
                            <pre className="max-h-64 overflow-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-950 p-3 font-mono text-[11px] text-cyan-200">
                              {msg.extractJson}
                            </pre>
                          )}
                        </div>
                      )}

                      {/* Shadow ms meter badge */}
                      {msg.activeMs !== undefined && msg.billableMs !== undefined && (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-200/70 dark:border-slate-800/70 pt-2.5 text-[10px] font-mono text-slate-500 dark:text-slate-400">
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
              })
            )}

            {sending && (
              <div className="flex justify-start" role="status" aria-live="polite">
                <div className="inline-flex items-center gap-2.5 rounded-2xl border border-indigo-500/20 bg-white/80 dark:bg-slate-900/80 px-4 py-3 text-xs font-medium text-indigo-700 dark:text-cyan-300 shadow-xs backdrop-blur-md">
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
        <div className="border-t border-white/60 dark:border-slate-800/80 bg-white/50 dark:bg-[#0f1422]/60 px-4 py-3 backdrop-blur-xl sm:px-8">
          <form onSubmit={handleSubmit} className="relative mx-auto max-w-4xl space-y-2.5">
            {/* Slash Command Popover */}
            <AnimatePresence>
              {showSlashPopover && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.14 }}
                  role="listbox"
                  aria-label={isHi ? 'स्किल चुनें' : 'Choose a skill'}
                  className="absolute bottom-full left-0 right-0 z-30 mb-2 max-h-64 overflow-y-auto rounded-2xl border border-indigo-500/20 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-1.5 shadow-xl backdrop-blur-xl"
                >
                  {slashMatches.map((skill, idx) => (
                    <button
                      key={skill.id}
                      type="button"
                      role="option"
                      aria-selected={idx === slashIndex}
                      onClick={() => handleApplySlashSkill(skill)}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs transition ${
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
                          <span className="font-normal text-slate-500 dark:text-slate-400">
                            {isHi ? skill.labelHi : skill.labelEn}
                          </span>
                          {!skill.enabled && (
                            <span className="rounded-full bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 text-[9px] font-semibold">
                              Phase 2
                            </span>
                          )}
                        </span>
                        <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {isHi ? skill.descriptionHi : skill.descriptionEn}
                        </span>
                      </span>
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Consent Checkbox (required & unchecked by default for tts/transcribe) */}
            {activeSkill.requiresConsent && (
              <label className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 cursor-pointer">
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

            <div className="rounded-2xl border border-indigo-500/20 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 p-2.5 shadow-lg shadow-indigo-500/5 focus-within:ring-2 focus-within:ring-indigo-500/35 dark:focus-within:ring-cyan-400/35 transition">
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
                    className="rounded p-0.5 hover:bg-white/60 dark:hover:bg-slate-800"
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
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-slate-700 transition"
                    >
                      <Paperclip className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </>
                )}

                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={input}
                  maxLength={activeSkill.id === 'tts' ? 1200 : 2000}
                  onChange={(e) => {
                    setInput(e.target.value);
                    setSlashIndex(0);
                  }}
                  onKeyDown={handleComposerKeyDown}
                  placeholder={isHi ? activeSkill.placeholderHi : activeSkill.placeholderEn}
                  aria-label={isHi ? 'AI संदेश लिखें' : 'Write AI message'}
                  className="max-h-36 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />

                <button
                  type="submit"
                  disabled={!canSubmit}
                  aria-label={isHi ? 'भेजें' : 'Send'}
                  className="brand-gradient inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-md shadow-indigo-500/25 transition hover:opacity-95 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
                  ) : (
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <p className="text-center text-[10px] text-slate-500 dark:text-slate-400">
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
