'use client';

import { useState } from 'react';
import {
  FileAudio,
  Lock,
  Mic,
  MessageSquareText,
  Upload,
} from 'lucide-react';
import {
  JYOTISH_TEMPLATES,
  getJyotishTemplate,
  hasValidJyotishSource,
  type JyotishTemplateId,
} from '@/lib/jyotish-templates';
import { buildCuesFromTranscript } from '@/lib/subtitles';
import type { MediaAsset, SubtitleCue } from '@/lib/types';

interface AIToolsViewProps {
  projectId: string;
  projectTitle: string;
  rightsConfirmed: boolean;
  onSetRightsConfirmed: (value: boolean) => void;
  onRunTrackedJob: <T>(params: {
    projectId: string;
    kind: 'ai_assist' | 'ai_tts' | 'ai_transcribe';
    label: string;
    provider: string;
    signature: string;
    executor: () => Promise<T>;
  }) => Promise<T | null>;
  onAddAudioAsset: (asset: MediaAsset) => void;
  onAppendSubtitles: (cues: SubtitleCue[]) => void;
}

export function AIToolsView({
  projectId,
  projectTitle,
  rightsConfirmed,
  onSetRightsConfirmed,
  onRunTrackedJob,
  onAddAudioAsset,
  onAppendSubtitles,
}: AIToolsViewProps) {
  const [tab, setTab] = useState<'assist' | 'tts' | 'transcribe'>('assist');

  // Assist state
  const [assistTask, setAssistTask] = useState<'script' | 'titles' | 'subtitle_polish' | 'edit_plan'>('script');
  const [assistPrompt, setAssistPrompt] = useState('');
  const [assistOutput, setAssistOutput] = useState('');
  const [assistError, setAssistError] = useState('');
  const [assistLoading, setAssistLoading] = useState(false);

  // Jyotish script mode (paid-only studio का मुख्य प्रवाह)
  const [assistMode, setAssistMode] = useState<'general' | 'jyotish'>('general');
  const [jyotishTemplateId, setJyotishTemplateId] = useState<JyotishTemplateId>('grah-bhava-shiksha');
  const [jyotishSource, setJyotishSource] = useState('');
  const [assistClaimBoundary, setAssistClaimBoundary] = useState('');
  const selectedJyotishTemplate = getJyotishTemplate(jyotishTemplateId);

  // TTS state
  const [ttsText, setTtsText] = useState('');
  const [ttsVoice, setTtsVoice] = useState<'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr'>('Kore');
  const [ttsLang, setTtsLang] = useState<'hi-IN' | 'en-US'>('hi-IN');
  const [ttsAudioUrl, setTtsAudioUrl] = useState<string | null>(null);
  const [ttsError, setTtsError] = useState('');
  const [ttsLoading, setTtsLoading] = useState(false);

  // Transcribe state
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [transcriptOutput, setTranscriptOutput] = useState('');
  const [transcribeError, setTranscribeError] = useState('');
  const [transcribeLoading, setTranscribeLoading] = useState(false);

  const handleAssist = async (e: React.FormEvent) => {
    e.preventDefault();
    setAssistError('');
    setAssistOutput('');
    setAssistClaimBoundary('');
    if (assistPrompt.trim().length < 5) {
      setAssistError('कृपया कम से कम 5 अक्षरों का स्पष्ट विवरण लिखें।');
      return;
    }
    if (assistMode === 'jyotish' && !hasValidJyotishSource(jyotishSource)) {
      setAssistError(
        `ज्योतिष स्क्रिप्ट के लिए शास्त्रीय स्रोत आवश्यक है। ${
          selectedJyotishTemplate?.sourceRequirementHi ?? 'ग्रंथ/अध्याय/श्लोक या पंचांग स्रोत लिखें।'
        }`
      );
      return;
    }

    setAssistLoading(true);
    try {
      const result = await onRunTrackedJob({
        projectId,
        kind: 'ai_assist',
        label: assistMode === 'jyotish' ? 'ज्योतिष स्क्रिप्ट सहायता' : 'AI संपादन सहायता',
        provider: 'gemini-helium',
        signature:
          assistMode === 'jyotish'
            ? `jyotish:${jyotishTemplateId}:${assistPrompt.slice(0, 40)}`
            : `${assistTask}:${assistPrompt.slice(0, 40)}`,
        executor: async () => {
          const res = await fetch('/api/ai/assist', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(
              assistMode === 'jyotish'
                ? {
                    task: 'script',
                    prompt: assistPrompt.trim(),
                    language: 'hi',
                    jyotishTemplateId,
                    sourceCitation: jyotishSource.trim(),
                  }
                : {
                    task: assistTask,
                    prompt: assistPrompt.trim(),
                    language: 'hi',
                  }
            ),
          });
          const data = (await res.json()) as {
            text?: string;
            error?: string;
            claimBoundaryHi?: string;
          };
          if (!res.ok || !data.text) {
            throw new Error(data.error || 'AI सहायता अनुरोध विफल रहा।');
          }
          return { text: data.text, claimBoundaryHi: data.claimBoundaryHi ?? '' };
        },
      });
      if (result) {
        setAssistOutput(result.text);
        if (result.claimBoundaryHi) setAssistClaimBoundary(result.claimBoundaryHi);
      }
    } catch (err) {
      setAssistError(err instanceof Error ? err.message : 'त्रुटि हुई।');
    } finally {
      setAssistLoading(false);
    }
  };

  const handleTts = async (e: React.FormEvent) => {
    e.preventDefault();
    setTtsError('');
    setTtsAudioUrl(null);
    if (!rightsConfirmed) {
      setTtsError('कृपया नीचे अधिकार और गैर-प्रतिरूपण सहमति की पुष्टि करें।');
      return;
    }
    if (ttsText.trim().length < 2) {
      setTtsError('कृपया वॉइसओवर के लिए पाठ लिखें।');
      return;
    }

    setTtsLoading(true);
    try {
      const result = await onRunTrackedJob({
        projectId,
        kind: 'ai_tts',
        label: `वॉइसओवर (${ttsVoice})`,
        provider: 'gemini-3.8-flash-lite-tts',
        signature: `${ttsVoice}:${ttsText.slice(0, 40)}`,
        executor: async () => {
          const res = await fetch('/api/ai/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: ttsText.trim(),
              voice: ttsVoice,
              language: ttsLang,
              rightsConfirmed: true,
            }),
          });
          const data = (await res.json()) as {
            audioBase64?: string;
            mimeType?: string;
            error?: string;
          };
          if (!res.ok || !data.audioBase64) {
            throw new Error(data.error || 'वॉइसओवर निर्माण विफल रहा।');
          }
          return data;
        },
      });

      if (result?.audioBase64) {
        const mime = result.mimeType || 'audio/wav';
        const dataUrl = `data:${mime};base64,${result.audioBase64}`;
        setTtsAudioUrl(dataUrl);

        const byteLen = Math.round((result.audioBase64.length * 3) / 4);
        onAddAudioAsset({
          id: `tts_${Date.now()}`,
          name: `AI वॉइसओवर (${ttsVoice}).wav`,
          kind: 'audio',
          mimeType: mime,
          sizeBytes: byteLen,
          url: dataUrl,
          durationSec: Math.max(3, Math.round(ttsText.trim().split(/\s+/).length * 0.45)),
          source: 'ai_generated',
          createdAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'त्रुटि हुई।');
    } finally {
      setTtsLoading(false);
    }
  };

  const handleTranscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    setTranscribeError('');
    setTranscriptOutput('');
    if (!rightsConfirmed) {
      setTranscribeError('कृपया पहले ऑडियो अधिकार और सहमति की पुष्टि करें।');
      return;
    }
    if (!audioFile) {
      setTranscribeError('कृपया पहले एक ऑडियो फ़ाइल चुनें (अधिकतम 10 MB)।');
      return;
    }

    setTranscribeLoading(true);
    try {
      const result = await onRunTrackedJob({
        projectId,
        kind: 'ai_transcribe',
        label: `ट्रांसक्रिप्शन: ${audioFile.name}`,
        provider: 'gemini-3.5-transcribe',
        signature: `${audioFile.name}:${audioFile.size}`,
        executor: async () => {
          const form = new FormData();
          form.append('audio', audioFile);
          form.append('rightsConfirmed', 'true');
          const res = await fetch('/api/ai/transcribe', {
            method: 'POST',
            body: form,
          });
          const data = (await res.json()) as {
            transcript?: string;
            error?: string;
          };
          if (!res.ok || !data.transcript) {
            throw new Error(data.error || 'ट्रांसक्रिप्शन विफल रहा।');
          }
          return data.transcript;
        },
      });

      if (result) setTranscriptOutput(result);
    } catch (err) {
      setTranscribeError(err instanceof Error ? err.message : 'त्रुटि हुई।');
    } finally {
      setTranscribeLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-6 space-y-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            सक्रिय प्रोजेक्ट: {projectTitle}
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900 dark:text-slate-50">AI मीडिया टूल्स</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            सभी सक्रिय AI अनुरोध केवल सर्वर-साइड API रूट से चलते हैं; कोई भी API कुंजी ब्राउज़र में नहीं रखी जाती।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setTab('assist')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'assist'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
            संपादन सहायता
          </button>
          <button
            type="button"
            onClick={() => setTab('tts')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'tts'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            वॉइसओवर (TTS)
          </button>
          <button
            type="button"
            onClick={() => setTab('transcribe')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'transcribe'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <FileAudio className="h-3.5 w-3.5" aria-hidden="true" />
            कैप्शन / ट्रांसक्रिप्शन
          </button>
        </div>
      </div>

      {/* Rights & impersonation safeguard confirmation */}
      <label
        htmlFor="ai-rights-confirm"
        className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 cursor-pointer"
      >
        <input
          id="ai-rights-confirm"
          type="checkbox"
          checked={rightsConfirmed}
          onChange={(e) => onSetRightsConfirmed(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[#1e3a5f] dark:accent-sky-500 shrink-0"
        />
        <span className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <strong className="text-slate-900 dark:text-slate-100">अधिकार एवं सहमति पुष्टि:</strong> मैं पुष्टि करता/करती हूँ कि मेरे पास इस सामग्री/ऑडियो के उपयोग का वैध अधिकार है और मैं इसका उपयोग किसी व्यक्ति के अनधिकृत प्रतिरूपण (impersonation) या कॉपीराइट उल्लंघन के लिए नहीं कर रहा/रही हूँ।
        </span>
      </label>

      {tab === 'assist' && (
        <form
          onSubmit={handleAssist}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="assist-mode" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                सहायता प्रकार
              </label>
              <select
                id="assist-mode"
                value={assistMode}
                onChange={(e) => setAssistMode(e.target.value as typeof assistMode)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
              >
                <option value="general">सामान्य संपादन सहायता</option>
                <option value="jyotish">ज्योतिष स्क्रिप्ट (टेम्पलेट)</option>
              </select>
            </div>
            {assistMode === 'general' ? (
              <div>
                <label htmlFor="assist-task" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  कार्य का प्रकार
                </label>
                <select
                  id="assist-task"
                  value={assistTask}
                  onChange={(e) => setAssistTask(e.target.value as typeof assistTask)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
                >
                  <option value="script">लघु वीडियो स्क्रिप्ट बनाएँ</option>
                  <option value="titles">शीर्षक और विवरण सुझाएँ</option>
                  <option value="subtitle_polish">सबटाइटल भाषा सुधारें</option>
                  <option value="edit_plan">संपादन योजना तैयार करें</option>
                </select>
              </div>
            ) : (
              <div>
                <label htmlFor="jyotish-template" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  ज्योतिष टेम्पलेट
                </label>
                <select
                  id="jyotish-template"
                  value={jyotishTemplateId}
                  onChange={(e) => setJyotishTemplateId(e.target.value as JyotishTemplateId)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
                >
                  {JYOTISH_TEMPLATES.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.titleHi} — {template.durationSec.min}–{template.durationSec.max} सेकंड
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {assistMode === 'jyotish' && (
            <div>
              <label htmlFor="jyotish-source" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                शास्त्रीय स्रोत (अनिवार्य)
              </label>
              <input
                id="jyotish-source"
                type="text"
                value={jyotishSource}
                onChange={(e) => setJyotishSource(e.target.value)}
                placeholder="जैसे: बृहत् पाराशर होरा शास्त्र, अध्याय 6, श्लोक 12"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
              />
              {selectedJyotishTemplate && (
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {selectedJyotishTemplate.purposeHi} {selectedJyotishTemplate.sourceRequirementHi}
                </p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="assist-prompt" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              अपना विचार या पाठ लिखें
            </label>
            <textarea
              id="assist-prompt"
              rows={4}
              value={assistPrompt}
              onChange={(e) => setAssistPrompt(e.target.value)}
              placeholder="उदाहरण: हिमालय के गाँवों में सुबह के जीवन पर 30 सेकंड की शांत डॉक्यूमेंट्री स्क्रिप्ट लिखें।"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
            />
          </div>

          {assistError && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {assistError}
            </p>
          )}

          <button
            type="submit"
            disabled={assistLoading}
            className="rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-5 py-2.5 text-sm font-medium text-white dark:text-slate-950 hover:bg-[#162c49] dark:hover:bg-sky-400 disabled:opacity-60 transition-colors"
          >
            {assistLoading ? 'तैयार हो रहा है…' : 'सुझाव प्राप्त करें'}
          </button>

          {assistOutput && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">AI सुझाव</h3>
                <button
                  type="button"
                  onClick={() =>
                    onAppendSubtitles(buildCuesFromTranscript(assistOutput, 12))
                  }
                  className="text-xs font-medium text-[#1e3a5f] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                >
                  + सबटाइटल के रूप में जोड़ें
                </button>
              </div>
              <div className="whitespace-pre-wrap rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                {assistOutput}
              </div>
              {assistClaimBoundary && (
                <div role="status" className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                  <strong>अनुमोदन-स्थिति: ड्राफ़्ट। दावा-सीमा:</strong> {assistClaimBoundary} संस्थापक
                  अनुमोदन के बिना इस ड्राफ़्ट को प्रकाशित न करें।
                </div>
              )}
            </div>
          )}
        </form>
      )}

      {tab === 'tts' && (
        <form
          onSubmit={handleTts}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="tts-voice" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                आवाज़ चुनें
              </label>
              <select
                id="tts-voice"
                value={ttsVoice}
                onChange={(e) => setTtsVoice(e.target.value as typeof ttsVoice)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
              >
                <option value="Kore">Kore (संतुलित स्पष्ट)</option>
                <option value="Puck">Puck (ऊर्जावान)</option>
                <option value="Charon">Charon (गंभीर व शांत)</option>
                <option value="Fenrir">Fenrir (दृढ़)</option>
                <option value="Zephyr">Zephyr (सौम्य)</option>
              </select>
            </div>
            <div>
              <label htmlFor="tts-lang" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                भाषा
              </label>
              <select
                id="tts-lang"
                value={ttsLang}
                onChange={(e) => setTtsLang(e.target.value as typeof ttsLang)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
              >
                <option value="hi-IN">हिंदी (भारत)</option>
                <option value="en-US">English (US)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="tts-text" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              वॉइसओवर पाठ (अधिकतम 1200 अक्षर)
            </label>
            <textarea
              id="tts-text"
              rows={4}
              maxLength={1200}
              value={ttsText}
              onChange={(e) => setTtsText(e.target.value)}
              placeholder="उदाहरण: नमस्ते, नस्वेन पुरुरूपा में आपका स्वागत है।"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
            />
          </div>

          {ttsError && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {ttsError}
            </p>
          )}

          <button
            type="submit"
            disabled={ttsLoading}
            className="rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-5 py-2.5 text-sm font-medium text-white dark:text-slate-950 hover:bg-[#162c49] dark:hover:bg-sky-400 disabled:opacity-60 transition-colors"
          >
            {ttsLoading ? 'वॉइसओवर बन रहा है…' : 'वॉइसओवर बनाएँ व टाइमलाइन में जोड़ें'}
          </button>

          {ttsAudioUrl && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  AI वॉइसओवर तैयार है और सक्रिय प्रोजेक्ट की मीडिया लाइब्रेरी में जोड़ दिया गया है।
                </p>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      if (!ttsAudioUrl.startsWith('data:audio/')) return;
                      const commaIdx = ttsAudioUrl.indexOf(',');
                      if (commaIdx < 0) return;
                      const b64 = ttsAudioUrl.slice(commaIdx + 1);
                      const bin = window.atob(b64);
                      const bytes = new Uint8Array(bin.length);
                      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                      const blob = new Blob([bytes], { type: 'application/octet-stream' });
                      const objUrl = URL.createObjectURL(blob);
                      const parsed = new URL(objUrl);
                      if (parsed.protocol !== 'blob:' || parsed.origin !== window.location.origin) {
                        URL.revokeObjectURL(objUrl);
                        return;
                      }
                      const a = document.createElement('a');
                      a.href = parsed.toString();
                      a.download = `pururupa-voiceover-${Date.now()}.wav`;
                      a.rel = 'noopener noreferrer';
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                      window.setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
                    } catch {
                      setTtsError('वॉइसओवर फ़ाइल डाउनलोड नहीं हो सकी।');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
                >
                  WAV डाउनलोड करें
                </button>
              </div>
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                नोट: सुरक्षा के कारण जेनरेट किया गया ऑडियो अभी क्लाउड Firestore में सहेजा नहीं जाता — स्थायी रूप से रखने के लिए कृपया WAV डाउनलोड कर लें।
              </p>
              <audio controls src={ttsAudioUrl} className="w-full" />
            </div>
          )}
        </form>
      )}

      {tab === 'transcribe' && (
        <form
          onSubmit={handleTranscribe}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
        >
          <div>
            <label
              htmlFor="transcribe-file"
              className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 px-6 py-8 text-center cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-950 transition-colors"
            >
              <Upload className="h-6 w-6 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                {audioFile ? audioFile.name : 'ऑडियो फ़ाइल चुनें (MP3, WAV, WebM, OGG, M4A)'}
              </span>
              <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                अधिकतम आकार सीमा: 10 MB
              </span>
              <input
                id="transcribe-file"
                type="file"
                accept="audio/*"
                className="sr-only"
                onChange={(e) => setAudioFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          {transcribeError && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {transcribeError}
            </p>
          )}

          <button
            type="submit"
            disabled={transcribeLoading}
            className="rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-5 py-2.5 text-sm font-medium text-white dark:text-slate-950 hover:bg-[#162c49] dark:hover:bg-sky-400 disabled:opacity-60 transition-colors"
          >
            {transcribeLoading ? 'ट्रांसक्राइब हो रहा है…' : 'ऑडियो से पाठ निकालें'}
          </button>

          {transcriptOutput && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">प्राप्त ट्रांसक्रिप्ट</h3>
                <button
                  type="button"
                  onClick={() =>
                    onAppendSubtitles(buildCuesFromTranscript(transcriptOutput, 12))
                  }
                  className="text-xs font-medium text-[#1e3a5f] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                >
                  + प्रोजेक्ट सबटाइटल में जोड़ें
                </button>
              </div>
              <div className="whitespace-pre-wrap rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                {transcriptOutput}
              </div>
            </div>
          )}
        </form>
      )}

      {/* Honest Phase 2 gated adapters */}
      <section className="space-y-4 border-t border-slate-200 dark:border-slate-800 pt-8">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Phase 2 में अनुमोदन-आवश्यक सशुल्क एडाप्टर
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 p-5 space-y-2">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-400">
              <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="text-xs font-medium">अनुमोदन आवश्यक (Phase 2)</span>
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">टेक्स्ट-टू-इमेज निर्माण</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              मॉडल: <code className="font-mono text-slate-800 dark:text-slate-200">gemini-3.1-flash-lite-image</code> — सशुल्क API कुंजी और डायरेक्टर अनुमोदन के बिना बंद रखा गया है ताकि अनपेक्षित लागत न आए।
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 p-5 space-y-2">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-400">
              <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="text-xs font-medium">अनुमोदन आवश्यक (Phase 2)</span>
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">मूल AI वीडियो निर्माण</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              मॉडल: <code className="font-mono text-slate-800 dark:text-slate-200">gemini-omni-1.2-flash</code> — Blaze बिलिंग, लागत कैप और प्रतिरूपण रोकथाम सत्यापन के बाद सक्रिय किया जाएगा।
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
