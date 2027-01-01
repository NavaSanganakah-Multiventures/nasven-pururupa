import { JYOTISH_TEMPLATES, type JyotishTemplateId } from './jyotish-templates';

export type SkillId =
  | 'jyotish_grah_bhava'
  | 'jyotish_panchang'
  | 'jyotish_tithi_tyohar'
  | 'jyotish_shlok'
  | 'jyotish_prashn_uttar'
  | 'script'
  | 'titles'
  | 'subtitles'
  | 'edit_plan'
  | 'extract'
  | 'tts'
  | 'transcribe'
  | 'video_gen'
  | 'voice_clone';

export type SkillCategory = 'jyotish' | 'create' | 'extract' | 'audio' | 'future';

export interface PururupaSkill {
  id: SkillId;
  slash: string;
  labelHi: string;
  labelEn: string;
  descriptionHi: string;
  descriptionEn: string;
  placeholderHi: string;
  placeholderEn: string;
  category: SkillCategory;
  /** Tailwind gradient classes for vibrant color-coded skill badges. */
  accentGradient: string;
  accentSoftBg: string;
  endpoint: string | null;
  modelId: string;
  requiresFile: boolean;
  requiresConsent: boolean;
  enabled: boolean;
  acceptMime?: string;
  /** ज्योतिष skill हो तो संबंधित Jyotish template id (स्रोत + दावा-सीमा प्रवाह)। */
  jyotishTemplateId?: JyotishTemplateId;
  /** ज्योतिष skill पर शास्त्रीय स्रोत अनिवार्य है। */
  requiresShastriyaSource?: boolean;
}

export interface SceneCard {
  index: number;
  title: string;
  content: string;
}

const JYOTISH_SKILL_IDS: Record<JyotishTemplateId, SkillId> = {
  'grah-bhava-shiksha': 'jyotish_grah_bhava',
  'dainik-panchang': 'jyotish_panchang',
  'tithi-tyohar': 'jyotish_tithi_tyohar',
  'granth-shlok-vyakhya': 'jyotish_shlok',
  'prashn-uttar-reel': 'jyotish_prashn_uttar',
};

const JYOTISH_SKILL_SLASH: Record<JyotishTemplateId, string> = {
  'grah-bhava-shiksha': '/jyotish-grah',
  'dainik-panchang': '/jyotish-panchang',
  'tithi-tyohar': '/jyotish-tithi',
  'granth-shlok-vyakhya': '/jyotish-shlok',
  'prashn-uttar-reel': '/jyotish-prashn',
};

const JYOTISH_SKILL_ACCENTS: ReadonlyArray<{ gradient: string; softBg: string }> = [
  { gradient: 'from-amber-500 via-orange-600 to-red-500', softBg: 'bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/20' },
  { gradient: 'from-yellow-400 via-amber-500 to-orange-500', softBg: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20' },
  { gradient: 'from-rose-500 via-red-500 to-amber-600', softBg: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20' },
  { gradient: 'from-violet-600 via-purple-600 to-amber-600', softBg: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/20' },
  { gradient: 'from-orange-500 via-amber-600 to-yellow-500', softBg: 'bg-yellow-500/10 text-yellow-700 dark:text-yellow-300 border-yellow-500/20' },
];

export function getJyotishSkillIdForTemplate(templateId: JyotishTemplateId): SkillId {
  return JYOTISH_SKILL_IDS[templateId];
}

export function isJyotishSkill(skill: PururupaSkill): boolean {
  return Boolean(skill.jyotishTemplateId);
}

/**
 * ज्योतिष skills registry से स्वतः बनती हैं ताकि हर Jyotish template
 * के लिए Chat में skill उपलब्ध हो — templates और skills कभी out of sync नहीं होंगे।
 */
const JYOTISH_BUILTIN_SKILLS: readonly PururupaSkill[] = JYOTISH_TEMPLATES.map((template, index) => {
  const accent = JYOTISH_SKILL_ACCENTS[index % JYOTISH_SKILL_ACCENTS.length];
  return {
    id: JYOTISH_SKILL_IDS[template.id],
    slash: JYOTISH_SKILL_SLASH[template.id],
    labelHi: template.titleHi,
    labelEn: template.titleEn,
    descriptionHi: template.purposeHi,
    descriptionEn: `${template.titleEn} — ${template.durationSec.min}–${template.durationSec.max}s educational script draft (classical source required).`,
    placeholderHi: `विषय लिखें (${template.durationSec.min}–${template.durationSec.max} सेकंड ${template.titleHi} स्क्रिप्ट) — शास्त्रीय स्रोत नीचे अनिवार्य है…`,
    placeholderEn: `Describe your topic for a ${template.durationSec.min}–${template.durationSec.max}s ${template.titleEn} script — classical source is required below…`,
    category: 'jyotish',
    accentGradient: accent.gradient,
    accentSoftBg: accent.softBg,
    endpoint: '/api/ai/assist',
    modelId: 'assist-fast-v1',
    requiresFile: false,
    requiresConsent: false,
    enabled: true,
    jyotishTemplateId: template.id,
    requiresShastriyaSource: true,
  };
});

/**
 * Modular built-in Skill Registry for NASVEN Pururupa's Chat + Skills Studio.
 * Paid / GPU skills (`video_gen`, `voice_clone`) remain locked (`enabled: false`)
 * until explicit Director approval.
 */
const GENERAL_BUILTIN_SKILLS: readonly PururupaSkill[] = [
  {
    id: 'script',
    slash: '/script',
    labelHi: 'स्क्रिप्ट लेखक',
    labelEn: 'Script Writer',
    descriptionHi: 'वीडियो या रील के लिए सीन-दर-सीन रोचक स्क्रिप्ट तैयार करें।',
    descriptionEn: 'Generate engaging scene-by-scene scripts for videos or reels.',
    placeholderHi: 'जैसे: 60 सेकंड की हिंदी रील स्क्रिप्ट — विषय: AI से समय कैसे बचाएँ',
    placeholderEn: 'e.g., 60-second video script about saving time with AI',
    category: 'create',
    accentGradient: 'from-indigo-500 via-violet-500 to-fuchsia-500',
    accentSoftBg: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/20',
    endpoint: '/api/ai/assist',
    modelId: 'assist-fast-v1',
    requiresFile: false,
    requiresConsent: false,
    enabled: true,
  },
  {
    id: 'titles',
    slash: '/titles',
    labelHi: 'टाइटल व हुक',
    labelEn: 'Titles & Hooks',
    descriptionHi: 'YouTube, Reels और Shorts के लिए आकर्षक शीर्षक व विवरण सुझाएँ।',
    descriptionEn: 'Generate catchy titles, hooks, and descriptions.',
    placeholderHi: 'अपने वीडियो का विषय लिखें जिसके 5 आकर्षक शीर्षक चाहिए…',
    placeholderEn: 'Describe your video topic for 5 catchy titles…',
    category: 'create',
    accentGradient: 'from-amber-400 via-orange-500 to-pink-500',
    accentSoftBg: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20',
    endpoint: '/api/ai/assist',
    modelId: 'assist-fast-v1',
    requiresFile: false,
    requiresConsent: false,
    enabled: true,
  },
  {
    id: 'subtitles',
    slash: '/subtitles',
    labelHi: 'सबटाइटल पॉलिश',
    labelEn: 'Subtitle Polish',
    descriptionHi: 'कच्चे सबटाइटल पाठ को साफ़, संक्षिप्त और पढ़ने योग्य बनाएँ।',
    descriptionEn: 'Clean up raw captions for readability and pacing.',
    placeholderHi: 'अपना कच्चा सबटाइटल पाठ यहाँ पेस्ट करें…',
    placeholderEn: 'Paste your raw subtitle text here…',
    category: 'create',
    accentGradient: 'from-cyan-500 to-blue-500',
    accentSoftBg: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/20',
    endpoint: '/api/ai/assist',
    modelId: 'assist-fast-v1',
    requiresFile: false,
    requiresConsent: false,
    enabled: true,
  },
  {
    id: 'edit_plan',
    slash: '/edit-plan',
    labelHi: 'एडिट प्लान',
    labelEn: 'Edit Plan',
    descriptionHi: 'क्रॉप, ट्रिम, ऑडियो और सबटाइटल की चरण-दर-चरण संपादन योजना।',
    descriptionEn: 'Step-by-step crop, trim, audio, and subtitle editing plan.',
    placeholderHi: 'वीडियो की लंबाई और लक्ष्य बताएँ (जैसे: 3 मिनट का ट्यूटोरियल)…',
    placeholderEn: 'Share video length and goal (e.g., 3-minute tutorial)…',
    category: 'create',
    accentGradient: 'from-emerald-500 to-teal-500',
    accentSoftBg: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
    endpoint: '/api/ai/assist',
    modelId: 'assist-fast-v1',
    requiresFile: false,
    requiresConsent: false,
    enabled: true,
  },
  {
    id: 'extract',
    slash: '/extract',
    labelHi: 'फ़ाइल एक्सट्रैक्ट',
    labelEn: 'File Extractor',
    descriptionHi: 'वीडियो, ऑडियो, इमेज, PDF या DOCX को AI-तैयार JSON चंक्स में बदलें।',
    descriptionEn: 'Extract AI-ready text & JSON chunks from media or documents.',
    placeholderHi: '📎 फ़ाइल अटैच करें (अधिकतम 30 MiB) — Cloud Run वर्कर से एक्सट्रैक्ट होगा',
    placeholderEn: '📎 Attach a file (max 30 MiB) to extract via Cloud Run worker',
    category: 'extract',
    accentGradient: 'from-sky-500 to-indigo-500',
    accentSoftBg: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20',
    endpoint: '/api/worker/extract',
    modelId: 'extract-cpu-v1',
    requiresFile: true,
    requiresConsent: false,
    enabled: true,
    acceptMime: 'video/*,audio/*,image/*,.pdf,.docx,.txt,.md,.csv,.json,.srt,.vtt',
  },
  {
    id: 'tts',
    slash: '/tts',
    labelHi: 'AI वॉइसओवर',
    labelEn: 'AI Voiceover',
    descriptionHi: 'सहमति के साथ हिंदी/English पाठ से साफ़ WAV वॉइसओवर बनाएँ।',
    descriptionEn: 'Generate clear WAV voiceover from Hindi/English text with consent.',
    placeholderHi: 'वॉइसओवर के लिए पाठ लिखें और नीचे अधिकार पुष्टि चुनें…',
    placeholderEn: 'Enter text to synthesize and confirm rights below…',
    category: 'audio',
    accentGradient: 'from-pink-500 to-rose-500',
    accentSoftBg: 'bg-pink-500/10 text-pink-700 dark:text-pink-300 border-pink-500/20',
    endpoint: '/api/ai/tts',
    modelId: 'audio-tts-v1',
    requiresFile: false,
    requiresConsent: true,
    enabled: true,
  },
  {
    id: 'transcribe',
    slash: '/transcribe',
    labelHi: 'ऑडियो ट्रांसक्राइब',
    labelEn: 'Audio Transcribe',
    descriptionHi: 'अपलोड किए गए ऑडियो से सटीक हिंदी/English पाठ व कैप्शन निकालें।',
    descriptionEn: 'Transcribe uploaded audio into clean Hindi/English text.',
    placeholderHi: '📎 ऑडियो फ़ाइल (≤ 10 MiB) अटैच करें और सहमति की पुष्टि करें…',
    placeholderEn: '📎 Attach an audio file (≤ 10 MiB) and confirm rights…',
    category: 'audio',
    accentGradient: 'from-purple-500 to-pink-500',
    accentSoftBg: 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/20',
    endpoint: '/api/ai/transcribe',
    modelId: 'audio-transcribe-v1',
    requiresFile: true,
    requiresConsent: true,
    enabled: true,
    acceptMime: 'audio/*',
  },
  {
    id: 'video_gen',
    slash: '/video',
    labelHi: 'AI वीडियो (Wan 2.2)',
    labelEn: 'AI Video (Wan 2.2)',
    descriptionHi: 'Phase 2: Apache 2.0 ओपन-वेट्स GPU वर्कर (डायरेक्टर अनुमोदन आवश्यक)।',
    descriptionEn: 'Phase 2: Apache 2.0 open-weights GPU worker (approval required).',
    placeholderHi: 'अनुमोदन आवश्यक (Phase 2)',
    placeholderEn: 'Approval required (Phase 2)',
    category: 'future',
    accentGradient: 'from-slate-500 to-slate-700',
    accentSoftBg: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
    endpoint: null,
    modelId: 'video-gen-gpu-v1',
    requiresFile: false,
    requiresConsent: false,
    enabled: false,
  },
  {
    id: 'voice_clone',
    slash: '/voice-clone',
    labelHi: 'वॉइस क्लोनिंग',
    labelEn: 'Voice Cloning',
    descriptionHi: 'Phase 2: स्पष्ट वक्ता सहमति व प्रतिरूपण-रोकथाम सत्यापन अनिवार्य।',
    descriptionEn: 'Phase 2: Requires explicit speaker consent & anti-impersonation check.',
    placeholderHi: 'अनुमोदन आवश्यक (Phase 2)',
    placeholderEn: 'Approval required (Phase 2)',
    category: 'future',
    accentGradient: 'from-slate-500 to-slate-700',
    accentSoftBg: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
    endpoint: null,
    modelId: 'voice-clone-l4-v1',
    requiresFile: true,
    requiresConsent: true,
    enabled: false,
  },
] as const;

/**
 * Studio ज्योतिष-प्रथम है: ज्योतिष skills सूची में सबसे पहले आती हैं,
 * सामान्य संपादन/उपकरण skills उनके बाद सहायक भूमिका में रहती हैं।
 */
export const BUILTIN_SKILLS: readonly PururupaSkill[] = [
  ...JYOTISH_BUILTIN_SKILLS,
  ...GENERAL_BUILTIN_SKILLS,
];

export function getSkillById(id: SkillId): PururupaSkill {
  return BUILTIN_SKILLS.find((skill) => skill.id === id) ?? BUILTIN_SKILLS[0];
}

export function matchSkillsBySlashQuery(input: string): PururupaSkill[] {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed.startsWith('/')) return [];
  const token = trimmed.split(/\s+/)[0] ?? '/';
  if (token === '/') return [...BUILTIN_SKILLS];
  return BUILTIN_SKILLS.filter(
    (skill) =>
      skill.slash.toLowerCase().includes(token) ||
      skill.id.toLowerCase().includes(token.slice(1)) ||
      skill.labelEn.toLowerCase().includes(token.slice(1)) ||
      skill.labelHi.toLowerCase().includes(token.slice(1))
  );
}

/**
 * Extracts structured Timeline-in-Chat scene cards from AI script responses
 * when headings such as `सीन 1:` or `Scene 1:` are present.
 */
export function parseSceneCards(text: string): SceneCard[] {
  const lines = text.split(/\r?\n/);
  const cards: SceneCard[] = [];
  let current: SceneCard | null = null;
  const headingRegex = /^(?:\*{0,2}|#{1,4}\s*)(?:सीन|दृश्य|scene|shot)\s*(\d+)\s*[:\-–—.]?\s*(.*?)\*{0,2}$/i;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const match = line.match(headingRegex);
    if (match) {
      if (current && current.content.trim()) {
        cards.push({ ...current, content: current.content.trim() });
      }
      const num = Number.parseInt(match[1] ?? String(cards.length + 1), 10);
      const title = (match[2] ?? '').replace(/\*+$/g, '').trim() || `सीन ${num}`;
      current = { index: num, title, content: '' };
    } else if (current && line) {
      current.content = current.content ? `${current.content}\n${line}` : line;
    }
  }

  if (current && current.content.trim()) {
    cards.push({ ...current, content: current.content.trim() });
  }

  return cards.length >= 2 ? cards : [];
}
