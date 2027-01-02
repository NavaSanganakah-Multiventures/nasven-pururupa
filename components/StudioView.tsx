'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Crop,
  Download,
  FileAudio,
  Image as ImageIcon,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Subtitles,
  Trash2,
  Undo2,
  Upload,
  Video as VideoIcon,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from '@/lib/history';
import { t } from '@/lib/i18n';
import {
  JYOTISH_APPROVAL_LABELS_EN,
  JYOTISH_APPROVAL_LABELS_HI,
  JYOTISH_TEMPLATES,
  getJyotishTemplate,
  hasValidJyotishSource,
  type JyotishApprovalStatus,
} from '@/lib/jyotish-templates';
import {
  clampTrimRange,
  computeCropRect,
  getAspectDimensions,
  validateUploadFile,
} from '@/lib/media-validation';
import {
  exportSrt,
  exportVtt,
  findActiveCue,
  formatTimecode,
  parseSubtitles,
} from '@/lib/subtitles';
import type {
  AspectRatio,
  AudioSettings,
  EditSettings,
  Locale,
  MediaAsset,
  Project,
  SubtitleCue,
} from '@/lib/types';

interface StudioViewProps {
  project: Project;
  locale: Locale;
  saveState: 'idle' | 'saving' | 'saved';
  dbError?: string | null;
  onUpdateProject: (updated: Project) => void;
  onPersistBlob: (assetId: string, file: Blob) => Promise<string | null>;
  onDeleteBlob: (blobKey: string) => Promise<void>;
  onRegisterObjectUrl: (url: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
  onRecordExportJob: (label: string, kind: 'export_image' | 'export_subtitles' | 'export_project') => void;
  /** 9:16 MP4 render (server worker) — handler PururupaApp में है (blob सहेजना/asset जोड़ना वहीं)। */
  onRenderMp4?: (projectId: string, mediaAsset: MediaAsset, audioAsset: MediaAsset | null) => Promise<boolean>;
}

function downloadBlob(content: string | Blob, fileName: string, mimeType: string) {
  const isPng = mimeType === 'image/png' && content instanceof Blob && content.type === 'image/png';
  const payload: BlobPart =
    typeof content === 'string' ? new TextEncoder().encode(content) : content;
  const blob = isPng ? content : new Blob([payload], { type: 'application/octet-stream' });
  const objectUrl = URL.createObjectURL(blob);
  let verifiedUrl = '';
  try {
    const parsed = new URL(objectUrl);
    if (parsed.protocol === 'blob:' && parsed.origin === window.location.origin) {
      verifiedUrl = parsed.toString();
    }
  } catch {
    verifiedUrl = '';
  }
  if (!verifiedUrl) {
    URL.revokeObjectURL(objectUrl);
    return;
  }
  const safeName = fileName.replace(/[\r\n<>:"/\\|?*]+/g, '_').slice(0, 120) || 'pururupa-export';
  const a = document.createElement('a');
  a.href = verifiedUrl;
  a.download = safeName;
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export function StudioView({
  project,
  locale,
  saveState,
  dbError,
  onUpdateProject,
  onPersistBlob,
  onDeleteBlob,
  onRegisterObjectUrl,
  onNotify,
  onRecordExportJob,
  onRenderMp4,
}: StudioViewProps) {
  const [inspectorTab, setInspectorTab] = useState<'frame' | 'audio' | 'subtitles' | 'jyotish' | 'export'>('frame');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(project.edit.trimStartSec);
  const [newCueText, setNewCueText] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [renderingMp4, setRenderingMp4] = useState(false);

  // ज्योतिष panel स्थानीय ड्राफ़्ट (सहेजने पर project update होगा)
  const [jyotishTemplateDraft, setJyotishTemplateDraft] = useState(project.jyotishTemplateId ?? '');
  const [jyotishSourceDraft, setJyotishSourceDraft] = useState(project.jyotishSourceCitation ?? '');
  const [jyotishNoteDraft, setJyotishNoteDraft] = useState(project.approvalNote ?? '');
  const selectedJyotishTemplate = jyotishTemplateDraft ? getJyotishTemplate(jyotishTemplateDraft) : null;
  const currentApprovalStatus: JyotishApprovalStatus = project.approvalStatus ?? 'draft';
  // सहेजे हुए विवरण से स्थानीय ड्राफ़्ट अलग हो तो अनुमोदन क्रियाएँ रोकें —
  // पहले "सहेजें" दबाकर स्रोत/टिप्पणी स्थायी करें, फिर स्थिति बदलें।
  const jyotishDetailsDirty =
    jyotishTemplateDraft !== (project.jyotishTemplateId ?? '') ||
    jyotishSourceDraft.trim() !== (project.jyotishSourceCitation ?? '') ||
    jyotishNoteDraft.trim() !== (project.approvalNote ?? '');
  // ज्योतिष project का निर्यात केवल स्वीकृत स्थिति में (design §4.4/4.5)।
  const jyotishExportBlocked = Boolean(project.jyotishTemplateId) && currentApprovalStatus !== 'approved';

  const handleSaveJyotishDetails = () => {
    const template = jyotishTemplateDraft ? getJyotishTemplate(jyotishTemplateDraft) : null;
    const templateChanged = (template?.id ?? '') !== (project.jyotishTemplateId ?? '');
    const sourceChanged = jyotishSourceDraft.trim() !== (project.jyotishSourceCitation ?? '');
    // Template या स्रोत बदलने पर पुरानी स्वीकृति मान्य नहीं रहती — draft पर लौटें।
    const approvalReset = templateChanged || sourceChanged;
    onUpdateProject({
      ...project,
      jyotishTemplateId: template ? template.id : undefined,
      jyotishSourceCitation: jyotishSourceDraft.trim() ? jyotishSourceDraft.trim() : undefined,
      approvalNote: jyotishNoteDraft.trim() ? jyotishNoteDraft.trim() : undefined,
      approvalStatus: template
        ? approvalReset
          ? 'draft'
          : (project.approvalStatus ?? 'draft')
        : undefined,
      approvedAt:
        template && !approvalReset && project.approvalStatus === 'approved'
          ? (project.approvedAt ?? null)
          : null,
    });
    onNotify(locale === 'hi' ? 'ज्योतिष विवरण सहेजा गया।' : 'Jyotish details saved.');
  };

  const handleSetApproval = (status: JyotishApprovalStatus) => {
    onUpdateProject({
      ...project,
      approvalStatus: status,
      approvalNote: jyotishNoteDraft.trim() ? jyotishNoteDraft.trim() : undefined,
      approvedAt: status === 'approved' ? new Date().toISOString() : null,
    });
    onNotify(
      locale === 'hi'
        ? `अनुमोदन स्थिति: ${JYOTISH_APPROVAL_LABELS_HI[status]}`
        : `Approval status: ${JYOTISH_APPROVAL_LABELS_EN[status]}`
    );
  };

  // Undo/Redo history for edit/audio/subtitles snapshots
  const [history, setHistory] = useState(() =>
    createHistory({
      edit: project.edit,
      audio: project.audio,
      subtitles: project.subtitles,
    })
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageElRef = useRef<HTMLImageElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const highPassRef = useRef<BiquadFilterNode | null>(null);
  const boostRef = useRef<BiquadFilterNode | null>(null);
  const sourceConnectedForRef = useRef<string | null>(null);

  const activeMedia =
    project.media.find((m) => m.id === project.activeMediaId) ??
    project.media.find((m) => m.kind === 'image' || m.kind === 'video') ??
    null;

  const activeAudio =
    project.media.find((m) => m.id === project.activeAudioId && m.kind === 'audio') ??
    project.media.find((m) => m.kind === 'audio') ??
    null;

  const clipDuration = Math.max(
    activeMedia?.durationSec ?? 12,
    activeAudio?.durationSec ?? 0,
    project.edit.trimEndSec,
    5
  );

  const commitChange = useCallback(
    (next: { edit?: EditSettings; audio?: AudioSettings; subtitles?: SubtitleCue[] }) => {
      const merged = {
        edit: next.edit ?? project.edit,
        audio: next.audio ?? project.audio,
        subtitles: next.subtitles ?? project.subtitles,
      };
      setHistory((prev) => pushHistory(prev, merged));
      onUpdateProject({
        ...project,
        aspectRatio: merged.edit.aspectRatio,
        edit: merged.edit,
        audio: merged.audio,
        subtitles: merged.subtitles,
        updatedAt: new Date().toISOString(),
      });
    },
    [onUpdateProject, project]
  );

  const handleUndo = useCallback(() => {
    if (!canUndo(history)) return;
    const nextState = undoHistory(history);
    setHistory(nextState);
    onUpdateProject({
      ...project,
      aspectRatio: nextState.present.edit.aspectRatio,
      edit: nextState.present.edit,
      audio: nextState.present.audio,
      subtitles: nextState.present.subtitles,
      updatedAt: new Date().toISOString(),
    });
  }, [history, onUpdateProject, project]);

  const handleRedo = useCallback(() => {
    if (!canRedo(history)) return;
    const nextState = redoHistory(history);
    setHistory(nextState);
    onUpdateProject({
      ...project,
      aspectRatio: nextState.present.edit.aspectRatio,
      edit: nextState.present.edit,
      audio: nextState.present.audio,
      subtitles: nextState.present.subtitles,
      updatedAt: new Date().toISOString(),
    });
  }, [history, onUpdateProject, project]);

  // Keyboard shortcuts: Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRedo, handleUndo]);

  const renderFrame = useCallback(
    (targetCanvas: HTMLCanvasElement, forExport = false) => {
      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return;

      const dims = getAspectDimensions(
        project.edit.aspectRatio,
        forExport ? project.edit.outputWidth : 960
      );
      if (targetCanvas.width !== dims.width || targetCanvas.height !== dims.height) {
        targetCanvas.width = dims.width;
        targetCanvas.height = dims.height;
      }

      ctx.clearRect(0, 0, dims.width, dims.height);
      ctx.fillStyle = '#0f1115';
      ctx.fillRect(0, 0, dims.width, dims.height);

      ctx.save();
      ctx.filter = `brightness(${project.edit.brightness}%) contrast(${project.edit.contrast}%) saturate(${project.edit.saturation}%)`;

      const sourceEl =
        activeMedia?.kind === 'video' ? videoElRef.current : imageElRef.current;

      if (sourceEl) {
        const swRaw =
          sourceEl instanceof HTMLVideoElement
            ? sourceEl.videoWidth
            : sourceEl.naturalWidth;
        const shRaw =
          sourceEl instanceof HTMLVideoElement
            ? sourceEl.videoHeight
            : sourceEl.naturalHeight;

        if (swRaw > 0 && shRaw > 0) {
          const crop = computeCropRect({
            sourceWidth: swRaw,
            sourceHeight: shRaw,
            targetRatio: project.edit.aspectRatio,
            zoom: project.edit.zoom,
            panX: project.edit.panX,
            panY: project.edit.panY,
          });
          ctx.drawImage(
            sourceEl,
            crop.sx,
            crop.sy,
            crop.sw,
            crop.sh,
            0,
            0,
            dims.width,
            dims.height
          );
        }
      } else {
        ctx.filter = 'none';
        ctx.fillStyle = '#1e293b';
        ctx.font = '500 22px "Noto Sans Devanagari", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          locale === 'hi'
            ? 'प्रीव्यू के लिए कोई इमेज या वीडियो चुनें / अपलोड करें'
            : 'Select or upload an image or video to preview',
          dims.width / 2,
          dims.height / 2
        );
      }

      ctx.restore();

      const activeCue = findActiveCue(project.subtitles, currentTime);
      if (activeCue) {
        const fontSize = Math.round(dims.height * 0.044);
        ctx.save();
        ctx.font = `600 ${Math.max(16, fontSize)}px "Noto Sans Devanagari", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';

        const maxTextW = dims.width * 0.84;
        const words = activeCue.text.split(' ');
        const lines: string[] = [];
        let line = '';
        for (const w of words) {
          const test = line ? `${line} ${w}` : w;
          if (ctx.measureText(test).width > maxTextW && line) {
            lines.push(line);
            line = w;
          } else {
            line = test;
          }
        }
        if (line) lines.push(line);

        const lineHeight = Math.round(Math.max(16, fontSize) * 1.38);
        const totalH = lines.length * lineHeight;
        const baseY = dims.height - Math.round(dims.height * 0.07);
        const maxMeasured = Math.max(...lines.map((l) => ctx.measureText(l).width), 80);

        ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
        const padX = 22;
        const padY = 10;
        const rx = (dims.width - maxMeasured) / 2 - padX;
        const ry = baseY - totalH - padY;
        const rw = maxMeasured + padX * 2;
        const rh = totalH + padY * 1.65;
        if (typeof ctx.roundRect === 'function') {
          ctx.beginPath();
          ctx.roundRect(rx, ry, rw, rh, 10);
          ctx.fill();
        } else {
          ctx.fillRect(rx, ry, rw, rh);
        }

        ctx.fillStyle = '#f8fafc';
        lines.forEach((l, i) => {
          ctx.fillText(
            l,
            dims.width / 2,
            baseY - (lines.length - 1 - i) * lineHeight
          );
        });
        ctx.restore();
      }
    },
    [activeMedia?.kind, currentTime, locale, project.edit, project.subtitles]
  );

  useEffect(() => {
    if (!activeMedia || activeMedia.kind !== 'image' || !activeMedia.url) {
      imageElRef.current = null;
      if (canvasRef.current) renderFrame(canvasRef.current);
      return;
    }

    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageElRef.current = img;
      if (canvasRef.current) renderFrame(canvasRef.current);
    };
    img.src = activeMedia.url;
  }, [activeMedia, renderFrame]);

  useEffect(() => {
    if (canvasRef.current) {
      renderFrame(canvasRef.current);
    }
  }, [renderFrame]);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (ts: number) => {
      const dt = (ts - lastTs) / 1000;
      lastTs = ts;
      setCurrentTime((prev) => {
        const next = prev + dt;
        if (next >= project.edit.trimEndSec) {
          setIsPlaying(false);
          if (videoElRef.current) videoElRef.current.pause();
          if (audioElRef.current) audioElRef.current.pause();
          return project.edit.trimStartSec;
        }
        return next;
      });
      if (activeMedia?.kind === 'video' && canvasRef.current) {
        renderFrame(canvasRef.current);
      }
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeMedia?.kind, isPlaying, project.edit.trimEndSec, project.edit.trimStartSec, renderFrame]);

  const ensureAudioGraph = useCallback(() => {
    const audioEl = audioElRef.current;
    if (!audioEl || !activeAudio) return;

    if (!audioCtxRef.current) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      audioCtxRef.current = new Ctx();
    }

    const ctx = audioCtxRef.current;
    if (sourceConnectedForRef.current !== activeAudio.id) {
      try {
        const src = ctx.createMediaElementSource(audioEl);
        const highPass = ctx.createBiquadFilter();
        highPass.type = 'highpass';
        highPass.frequency.value = 90;

        const boost = ctx.createBiquadFilter();
        boost.type = 'peaking';
        boost.frequency.value = 2500;
        boost.Q.value = 1.0;

        const gain = ctx.createGain();
        src.connect(highPass);
        highPass.connect(boost);
        boost.connect(gain);
        gain.connect(ctx.destination);

        highPassRef.current = highPass;
        boostRef.current = boost;
        gainNodeRef.current = gain;
        sourceConnectedForRef.current = activeAudio.id;
      } catch {
        // Already connected
      }
    }

    if (gainNodeRef.current) {
      gainNodeRef.current.gain.value = project.audio.muted
        ? 0
        : Math.max(0, Math.min(2, project.audio.volume / 100));
    }
    if (highPassRef.current) {
      highPassRef.current.frequency.value = project.audio.highPassCleanup ? 110 : 10;
    }
    if (boostRef.current) {
      boostRef.current.gain.value = project.audio.voiceBoost ? 5 : 0;
    }
  }, [activeAudio, project.audio]);

  useEffect(() => {
    ensureAudioGraph();
  }, [ensureAudioGraph, project.audio]);

  const togglePlay = async () => {
    const next = !isPlaying;
    setIsPlaying(next);

    if (audioElRef.current && activeAudio) {
      ensureAudioGraph();
      if (audioCtxRef.current?.state === 'suspended') {
        await audioCtxRef.current.resume().catch(() => {});
      }
      if (next) {
        audioElRef.current.currentTime = Math.max(0, currentTime - project.edit.trimStartSec);
        await audioElRef.current.play().catch(() => {});
      } else {
        audioElRef.current.pause();
      }
    }

    if (videoElRef.current && activeMedia?.kind === 'video') {
      if (next) {
        videoElRef.current.currentTime = currentTime;
        videoElRef.current.volume = project.audio.muted ? 0 : Math.min(1, project.audio.volume / 100);
        await videoElRef.current.play().catch(() => {});
      } else {
        videoElRef.current.pause();
      }
    }
  };

  const updateEdit = (patch: Partial<EditSettings>) => {
    commitChange({ edit: { ...project.edit, ...patch } });
  };

  const updateAudio = (patch: Partial<AudioSettings>) => {
    commitChange({ audio: { ...project.audio, ...patch } });
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError('');

    const file = files[0];
    const check = validateUploadFile({ name: file.name, size: file.size, type: file.type });
    if (!check.ok) {
      setUploadError(check.error);
      onNotify(check.error, 'error');
      return;
    }

    if (check.kind === 'subtitle') {
      const text = await file.text();
      const parsed = parseSubtitles(text);
      if (parsed.length === 0) {
        setUploadError('सबटाइटल फ़ाइल में कोई मान्य समयबद्ध पंक्ति नहीं मिली।');
        return;
      }
      commitChange({ subtitles: parsed });
      onNotify(`${parsed.length} सबटाइटल पंक्तियाँ आयात की गईं।`);
      return;
    }

    const assetId = `upload_${Date.now()}`;
    const url = URL.createObjectURL(file);
    onRegisterObjectUrl(url);

    // Persist actual binary blob inside browser IndexedDB so it survives page reloads
    const localBlobKey = (await onPersistBlob(assetId, file)) ?? undefined;

    let durationSec = 10;
    if (check.kind === 'audio' || check.kind === 'video') {
      durationSec = await new Promise<number>((resolve) => {
        const probe = document.createElement(check.kind === 'video' ? 'video' : 'audio');
        probe.preload = 'metadata';
        probe.onloadedmetadata = () =>
          resolve(Number.isFinite(probe.duration) ? probe.duration : 10);
        probe.onerror = () => resolve(10);
        try {
          const parsedUrl = new URL(url);
          if (parsedUrl.protocol === 'blob:' && parsedUrl.origin === window.location.origin) {
            probe.src = parsedUrl.toString();
          } else {
            resolve(10);
          }
        } catch {
          resolve(10);
        }
      });
    }

    const asset: MediaAsset = {
      id: assetId,
      name: file.name,
      kind: check.kind,
      mimeType: check.normalizedMime,
      sizeBytes: file.size,
      url,
      localBlobKey,
      durationSec: Number(durationSec.toFixed(1)),
      source: 'user_upload',
      createdAt: new Date().toISOString(),
    };

    const nextTrim = clampTrimRange(0, Math.min(durationSec, 30), Math.max(durationSec, 1));
    onUpdateProject({
      ...project,
      media: [asset, ...project.media],
      activeMediaId: asset.kind === 'audio' ? project.activeMediaId : asset.id,
      activeAudioId: asset.kind === 'audio' ? asset.id : project.activeAudioId,
      edit: asset.kind === 'audio' ? project.edit : { ...project.edit, ...nextTrim },
      updatedAt: new Date().toISOString(),
    });
    onNotify(
      localBlobKey
        ? `"${file.name}" IndexedDB में स्थायी रूप से सहेजा गया।`
        : `"${file.name}" इस सत्र में जोड़ा गया।`
    );
  };

  const handleRenderClick = async () => {
    if (!onRenderMp4 || renderingMp4) return;
    const mediaAsset =
      project.media.find((m) => m.id === project.activeMediaId && (m.kind === 'image' || m.kind === 'video')) ??
      project.media.find((m) => m.kind === 'image' || m.kind === 'video');
    if (!mediaAsset) {
      onNotify(
        locale === 'hi'
          ? 'रेंडर के लिए पहले कोई image/video मीडिया जोड़ें और सक्रिय करें।'
          : 'Add and activate an image/video media first for rendering.',
        'error'
      );
      return;
    }
    const audioAsset =
      project.media.find((m) => m.id === project.activeAudioId && m.kind === 'audio') ?? null;
    setRenderingMp4(true);
    try {
      await onRenderMp4(project.id, mediaAsset, audioAsset);
    } finally {
      setRenderingMp4(false);
    }
  };

  const handleRemoveMedia = async (asset: MediaAsset) => {
    if (asset.url.startsWith('blob:')) URL.revokeObjectURL(asset.url);
    if (asset.localBlobKey) await onDeleteBlob(asset.localBlobKey);
    const remaining = project.media.filter((m) => m.id !== asset.id);
    onUpdateProject({
      ...project,
      media: remaining,
      activeMediaId:
        project.activeMediaId === asset.id
          ? remaining.find((m) => m.kind !== 'audio')?.id ?? null
          : project.activeMediaId,
      activeAudioId:
        project.activeAudioId === asset.id
          ? remaining.find((m) => m.kind === 'audio')?.id ?? null
          : project.activeAudioId,
      updatedAt: new Date().toISOString(),
    });
    onNotify(`"${asset.name}" हटाया गया।`);
  };

  const handleAddCue = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCueText.trim();
    if (!trimmed) return;
    const startSec = Number(currentTime.toFixed(2));
    const endSec = Number(Math.min(clipDuration, startSec + 3.5).toFixed(2));
    const cue: SubtitleCue = {
      id: `cue_${Date.now()}`,
      startSec,
      endSec: endSec <= startSec ? startSec + 2 : endSec,
      text: trimmed,
    };
    commitChange({
      subtitles: [...project.subtitles, cue].sort((a, b) => a.startSec - b.startSec),
    });
    setNewCueText('');
    onNotify('नया सबटाइटल जोड़ा गया।');
  };

  const handleUpdateCue = (id: string, patch: Partial<SubtitleCue>) => {
    commitChange({
      subtitles: project.subtitles
        .map((c) => (c.id === id ? { ...c, ...patch } : c))
        .sort((a, b) => a.startSec - b.startSec),
    });
  };

  const handleDeleteCue = (id: string) => {
    commitChange({ subtitles: project.subtitles.filter((c) => c.id !== id) });
  };

  const handleExportPng = () => {
    const offscreen = document.createElement('canvas');
    renderFrame(offscreen, true);
    offscreen.toBlob((blob) => {
      if (!blob) {
        onNotify('इमेज निर्यात विफल रहा।', 'error');
        return;
      }
      const slug = project.title.replace(/\s+/g, '-').slice(0, 40) || 'pururupa-frame';
      downloadBlob(blob, `${slug}-${project.edit.aspectRatio.replace(':', 'x')}.png`, 'image/png');
      onRecordExportJob(`PNG निर्यात (${project.edit.aspectRatio})`, 'export_image');
      onNotify('उच्च-गुणवत्ता PNG फ़ाइल डाउनलोड हो गई।');
    }, 'image/png');
  };

  const handleExportSubtitle = (format: 'srt' | 'vtt') => {
    const content = format === 'srt' ? exportSrt(project.subtitles) : exportVtt(project.subtitles);
    downloadBlob(
      content,
      `pururupa-subtitles.${format}`,
      format === 'srt' ? 'text/plain;charset=utf-8' : 'text/vtt;charset=utf-8'
    );
    onRecordExportJob(`${format.toUpperCase()} सबटाइटल निर्यात`, 'export_subtitles');
    onNotify(`${format.toUpperCase()} सबटाइटल फ़ाइल डाउनलोड हो गई।`);
  };

  const handleExportProjectJson = () => {
    downloadBlob(
      JSON.stringify(project, null, 2),
      `pururupa-project-${project.id}.json`,
      'application/json'
    );
    onRecordExportJob('प्रोजेक्ट JSON निर्यात', 'export_project');
    onNotify('प्रोजेक्ट JSON फ़ाइल डाउनलोड हो गई।');
  };

  const ratios: AspectRatio[] = ['16:9', '9:16', '1:1', '4:3'];
  const trimPctStart = (project.edit.trimStartSec / Math.max(0.5, clipDuration)) * 100;
  const trimPctEnd = (project.edit.trimEndSec / Math.max(0.5, clipDuration)) * 100;
  const playheadPct = (currentTime / Math.max(0.5, clipDuration)) * 100;

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-5 space-y-5">
      {/* Studio contextual toolbar with Undo/Redo & Autosave */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="min-w-0">
          <input
            aria-label={locale === 'hi' ? 'प्रोजेक्ट शीर्षक' : 'Project title'}
            type="text"
            maxLength={120}
            value={project.title}
            onChange={(e) =>
              onUpdateProject({
                ...project,
                title: e.target.value,
                updatedAt: new Date().toISOString(),
              })
            }
            className="bg-transparent text-lg font-semibold text-slate-900 dark:text-slate-100 rounded px-1 -ml-1 max-w-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
          />
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5 flex flex-wrap items-center gap-2">
            <span>
              {project.edit.aspectRatio} · {project.edit.outputWidth}px · {project.subtitles.length}{' '}
              {locale === 'hi' ? 'सबटाइटल क्यू' : 'cues'}
            </span>
            <span aria-hidden="true">·</span>
            {dbError ? (
              <span
                title={dbError}
                className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 font-medium"
              >
                <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                {t(locale, 'dbError')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                {saveState === 'saving' ? t(locale, 'saving') : t(locale, 'savedLocal')}
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo(history)}
            aria-label={t(locale, 'undo')}
            title={`${t(locale, 'undo')} (Ctrl+Z)`}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo(history)}
            aria-label={t(locale, 'redo')}
            title={`${t(locale, 'redo')} (Ctrl+Shift+Z)`}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 hover:bg-[#162c49] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {locale === 'hi' ? 'फ़्रेम निर्यात करें (PNG)' : 'Export Frame (PNG)'}
          </button>
        </div>
      </div>

      {/* Main 3-column studio grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <aside className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {locale === 'hi' ? 'मीडिया लाइब्रेरी' : 'Media Library'}
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {project.media.length}
            </span>
          </div>

          <label
            htmlFor="studio-media-upload"
            className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 px-3 py-4 text-center cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 focus-within:ring-2 focus-within:ring-[#1e3a5f] dark:focus-within:ring-sky-400 transition-colors"
          >
            <Upload className="h-5 w-5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            <span className="mt-1.5 text-xs font-medium text-slate-800 dark:text-slate-200">
              {locale === 'hi' ? 'फ़ाइल अपलोड करें' : 'Upload File'}
            </span>
            <span className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {locale === 'hi' ? 'इमेज, वीडियो, ऑडियो, SRT/VTT (≤50 MB)' : 'Image, Video, Audio, SRT/VTT (≤50 MB)'}
            </span>
            <input
              ref={fileInputRef}
              id="studio-media-upload"
              type="file"
              accept="image/*,video/*,audio/*,.srt,.vtt"
              className="sr-only"
              onChange={(e) => {
                void handleFileUpload(e.target.files);
                e.target.value = '';
              }}
            />
          </label>

          {uploadError && (
            <p role="alert" className="text-xs text-red-700 dark:text-red-400 leading-snug">
              {uploadError}
            </p>
          )}

          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-0.5">
            {project.media.map((asset) => {
              const isSelected = asset.id === activeMedia?.id || asset.id === activeAudio?.id;
              return (
                <div
                  key={asset.id}
                  className={`flex items-center gap-2 rounded-lg border p-2 transition-colors ${
                    isSelected
                      ? 'border-[#1e3a5f] dark:border-sky-400 bg-slate-50 dark:bg-slate-800/60'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateProject({
                        ...project,
                        activeMediaId: asset.kind === 'audio' ? project.activeMediaId : asset.id,
                        activeAudioId: asset.kind === 'audio' ? asset.id : project.activeAudioId,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <div className="h-10 w-12 rounded bg-slate-900 overflow-hidden shrink-0 flex items-center justify-center">
                      {asset.kind === 'image' && asset.url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={asset.url}
                          alt={asset.name}
                          className="h-full w-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : asset.kind === 'video' ? (
                        <VideoIcon className="h-4 w-4 text-slate-300" aria-hidden="true" />
                      ) : (
                        <FileAudio className="h-4 w-4 text-slate-300" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {asset.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {asset.localBlobKey ? 'IndexedDB · ' : ''}
                        {formatTimecode(asset.durationSec)}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveMedia(asset)}
                    aria-label={`${asset.name} हटाएँ`}
                    className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Center Preview Canvas & Timeline */}
        <section className="lg:col-span-6 space-y-4">
          <div className="relative rounded-xl border border-slate-200 dark:border-slate-800 bg-[#13161c] p-4 flex flex-col items-center justify-center min-h-[320px] sm:min-h-[380px]">
            <canvas
              ref={canvasRef}
              data-testid="studio-preview-canvas"
              className={`max-h-[400px] max-w-full rounded bg-black object-contain ${!activeMedia ? 'hidden' : ''}`}
            />
            {!activeMedia && (
              <div className="text-center max-w-sm space-y-4 py-10 px-4">
                <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl bg-slate-800 text-slate-300">
                  <Upload className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="text-sm font-medium text-slate-100">
                  {t(locale, 'emptyStudioHint')}
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-medium text-slate-950 hover:bg-sky-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 transition-colors"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  {locale === 'hi' ? 'मीडिया अपलोड करें' : 'Upload Media'}
                </button>
              </div>
            )}
            {activeMedia?.kind === 'video' && activeMedia.url && (
              <video
                ref={videoElRef}
                src={activeMedia.url}
                className="hidden"
                playsInline
                crossOrigin="anonymous"
              />
            )}
            {activeAudio && activeAudio.url && (
              <audio
                ref={audioElRef}
                src={activeAudio.url}
                className="hidden"
                crossOrigin="anonymous"
              />
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? 'रोकें' : 'चलाएँ'}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-3.5 py-2 text-xs font-medium text-white dark:text-slate-950 hover:bg-[#162c49]"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
                  {isPlaying ? (locale === 'hi' ? 'रोकें' : 'Pause') : (locale === 'hi' ? 'चलाएँ' : 'Play')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setCurrentTime(project.edit.trimStartSec);
                  }}
                  aria-label={locale === 'hi' ? 'शुरुआत पर लौटें' : 'Jump to start'}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                {formatTimecode(currentTime)} / {formatTimecode(clipDuration)}
              </div>
            </div>

            <div className="space-y-2">
              <div className="relative h-10 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div
                  className="absolute top-0 bottom-0 bg-[#1e3a5f]/15 dark:bg-sky-400/20 border-x-2 border-[#1e3a5f] dark:border-sky-400"
                  style={{
                    left: `${Math.max(0, Math.min(100, trimPctStart))}%`,
                    width: `${Math.max(2, Math.min(100, trimPctEnd - trimPctStart))}%`,
                  }}
                />
                {project.subtitles.map((cue) => (
                  <div
                    key={cue.id}
                    title={cue.text}
                    className="absolute bottom-1 h-2 rounded-sm bg-emerald-600/80"
                    style={{
                      left: `${(cue.startSec / clipDuration) * 100}%`,
                      width: `${Math.max(1.5, ((cue.endSec - cue.startSec) / clipDuration) * 100)}%`,
                    }}
                  />
                ))}
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-slate-900 dark:bg-white"
                  style={{ left: `${Math.max(0, Math.min(100, playheadPct))}%` }}
                />
              </div>

              <input
                aria-label="टाइमलाइन स्क्रबर"
                type="range"
                min={0}
                max={clipDuration}
                step={0.1}
                value={currentTime}
                onChange={(e) => setCurrentTime(Number(e.target.value))}
                className="studio-slider w-full"
              />

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label htmlFor="trim-start" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1 tabular-nums">
                    {locale === 'hi' ? 'ट्रिम प्रारंभ' : 'Trim start'}: {formatTimecode(project.edit.trimStartSec)}
                  </label>
                  <input
                    id="trim-start"
                    type="range"
                    min={0}
                    max={Math.max(0.5, clipDuration - 0.5)}
                    step={0.1}
                    value={project.edit.trimStartSec}
                    onChange={(e) => {
                      const next = clampTrimRange(Number(e.target.value), project.edit.trimEndSec, clipDuration);
                      updateEdit(next);
                      setCurrentTime(next.trimStartSec);
                    }}
                    className="studio-slider w-full"
                  />
                </div>
                <div>
                  <label htmlFor="trim-end" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1 tabular-nums">
                    {locale === 'hi' ? 'ट्रिम अंत' : 'Trim end'}: {formatTimecode(project.edit.trimEndSec)}
                  </label>
                  <input
                    id="trim-end"
                    type="range"
                    min={0.5}
                    max={clipDuration}
                    step={0.1}
                    value={project.edit.trimEndSec}
                    onChange={(e) => {
                      const next = clampTrimRange(project.edit.trimStartSec, Number(e.target.value), clipDuration);
                      updateEdit(next);
                    }}
                    className="studio-slider w-full"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Right Inspector Panel */}
        <aside className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
          <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
            {[
              { id: 'frame', label: locale === 'hi' ? 'रूप' : 'Frame', icon: Crop },
              { id: 'audio', label: locale === 'hi' ? 'ऑडियो' : 'Audio', icon: Volume2 },
              { id: 'subtitles', label: locale === 'hi' ? 'कैप्शन' : 'Text', icon: Subtitles },
              { id: 'jyotish', label: locale === 'hi' ? 'ज्योतिष' : 'Jyotish', icon: BookOpen },
              { id: 'export', label: locale === 'hi' ? 'निर्यात' : 'Export', icon: Download },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setInspectorTab(item.id as typeof inspectorTab)}
                  className={`flex flex-col items-center gap-0.5 rounded-md py-1.5 text-[11px] font-medium transition-colors ${
                    inspectorTab === item.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {inspectorTab === 'frame' && (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                  {locale === 'hi' ? 'आस्पेक्ट अनुपात (Crop)' : 'Aspect Ratio (Crop)'}
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {ratios.map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => updateEdit({ aspectRatio: ratio })}
                      className={`rounded-md border py-1.5 text-xs font-mono transition-colors ${
                        project.edit.aspectRatio === ratio
                          ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="zoom-range" className="flex justify-between text-xs text-slate-700 dark:text-slate-300 mb-1 tabular-nums">
                  <span>{locale === 'hi' ? 'ज़ूम' : 'Zoom'}</span>
                  <span>{project.edit.zoom.toFixed(2)}×</span>
                </label>
                <input id="zoom-range" type="range" min={1} max={2.5} step={0.05} value={project.edit.zoom} onChange={(e) => updateEdit({ zoom: Number(e.target.value) })} className="studio-slider w-full" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="panx-range" className="flex justify-between text-xs text-slate-700 dark:text-slate-300 mb-1 tabular-nums">
                    <span>{locale === 'hi' ? 'क्षैतिज' : 'Pan X'}</span>
                    <span>{project.edit.panX}%</span>
                  </label>
                  <input id="panx-range" type="range" min={-50} max={50} value={project.edit.panX} onChange={(e) => updateEdit({ panX: Number(e.target.value) })} className="studio-slider w-full" />
                </div>
                <div>
                  <label htmlFor="pany-range" className="flex justify-between text-xs text-slate-700 dark:text-slate-300 mb-1 tabular-nums">
                    <span>{locale === 'hi' ? 'ऊर्ध्वाधर' : 'Pan Y'}</span>
                    <span>{project.edit.panY}%</span>
                  </label>
                  <input id="pany-range" type="range" min={-50} max={50} value={project.edit.panY} onChange={(e) => updateEdit({ panY: Number(e.target.value) })} className="studio-slider w-full" />
                </div>
              </div>

              <div>
                <label htmlFor="bright-range" className="flex justify-between text-xs text-slate-700 dark:text-slate-300 mb-1 tabular-nums">
                  <span>{locale === 'hi' ? 'चमक' : 'Brightness'}</span>
                  <span>{project.edit.brightness}%</span>
                </label>
                <input id="bright-range" type="range" min={50} max={150} value={project.edit.brightness} onChange={(e) => updateEdit({ brightness: Number(e.target.value) })} className="studio-slider w-full" />
              </div>

              <div>
                <label htmlFor="contrast-range" className="flex justify-between text-xs text-slate-700 dark:text-slate-300 mb-1 tabular-nums">
                  <span>{locale === 'hi' ? 'कंट्रास्ट' : 'Contrast'}</span>
                  <span>{project.edit.contrast}%</span>
                </label>
                <input id="contrast-range" type="range" min={50} max={150} value={project.edit.contrast} onChange={(e) => updateEdit({ contrast: Number(e.target.value) })} className="studio-slider w-full" />
              </div>

              <div>
                <label htmlFor="sat-range" className="flex justify-between text-xs text-slate-700 dark:text-slate-300 mb-1 tabular-nums">
                  <span>{locale === 'hi' ? 'सैचुरेशन' : 'Saturation'}</span>
                  <span>{project.edit.saturation}%</span>
                </label>
                <input id="sat-range" type="range" min={0} max={200} value={project.edit.saturation} onChange={(e) => updateEdit({ saturation: Number(e.target.value) })} className="studio-slider w-full" />
              </div>

              <div>
                <label htmlFor="resize-width" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {locale === 'hi' ? 'निर्यात चौड़ाई (Resize)' : 'Output Width (Resize)'}
                </label>
                <select
                  id="resize-width"
                  value={project.edit.outputWidth}
                  onChange={(e) => updateEdit({ outputWidth: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
                >
                  <option value={720}>720 px</option>
                  <option value={1080}>1080 px</option>
                  <option value={1280}>1280 px (HD)</option>
                  <option value={1920}>1920 px (Full HD)</option>
                </select>
              </div>
            </div>
          )}

          {inspectorTab === 'audio' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {activeAudio
                  ? `${locale === 'hi' ? 'सक्रिय ऑडियो' : 'Active audio'}: ${activeAudio.name}`
                  : locale === 'hi'
                    ? 'कोई ऑडियो ट्रैक नहीं। ऑडियो अपलोड करें या AI वॉइसओवर बनाएँ।'
                    : 'No audio track yet. Upload audio or generate AI voiceover.'}
              </p>

              <div className="flex items-center justify-between gap-2">
                <label htmlFor="audio-vol" className="text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                  {locale === 'hi' ? 'वॉल्यूम' : 'Volume'}: {project.audio.muted ? (locale === 'hi' ? 'म्यूट' : 'Muted') : `${project.audio.volume}%`}
                </label>
                <button
                  type="button"
                  onClick={() => updateAudio({ muted: !project.audio.muted })}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200"
                >
                  {project.audio.muted ? <VolumeX className="h-3.5 w-3.5" aria-hidden="true" /> : <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  {project.audio.muted ? (locale === 'hi' ? 'अनम्यूट' : 'Unmute') : (locale === 'hi' ? 'म्यूट' : 'Mute')}
                </button>
              </div>

              <input id="audio-vol" type="range" min={0} max={200} value={project.audio.volume} onChange={(e) => updateAudio({ volume: Number(e.target.value), muted: false })} className="studio-slider w-full" />

              <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {locale === 'hi' ? 'बेसिक ऑडियो क्लीनअप (Web Audio API)' : 'Basic Audio Cleanup (Web Audio API)'}
                </p>
                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={project.audio.highPassCleanup} onChange={(e) => updateAudio({ highPassCleanup: e.target.checked })} className="mt-0.5 accent-[#1e3a5f]" />
                  <span>{locale === 'hi' ? 'लो-फ़्रीक्वेंसी शोर कट (~110Hz)' : 'Low-rumble high-pass (~110Hz)'}</span>
                </label>
                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={project.audio.voiceBoost} onChange={(e) => updateAudio({ voiceBoost: e.target.checked })} className="mt-0.5 accent-[#1e3a5f]" />
                  <span>{locale === 'hi' ? 'आवाज़ स्पष्टता बूस्ट (+5dB @ 2.5kHz)' : 'Voice presence boost (+5dB @ 2.5kHz)'}</span>
                </label>
              </div>
            </div>
          )}

          {inspectorTab === 'subtitles' && (
            <div className="space-y-3">
              <form onSubmit={handleAddCue} className="space-y-2">
                <label htmlFor="new-cue-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                  {formatTimecode(currentTime)} — {locale === 'hi' ? 'नया सबटाइटल जोड़ें' : 'Add subtitle cue'}
                </label>
                <div className="flex gap-2">
                  <input
                    id="new-cue-input"
                    type="text"
                    value={newCueText}
                    onChange={(e) => setNewCueText(e.target.value)}
                    placeholder={locale === 'hi' ? 'सबटाइटल पंक्ति लिखें…' : 'Write caption line…'}
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
                  />
                  <button type="submit" aria-label="Add subtitle" className="rounded-lg bg-[#1e3a5f] dark:bg-sky-500 p-2 text-white dark:text-slate-950 shrink-0">
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </form>

              <div className="space-y-2 max-h-[300px] overflow-y-auto pr-0.5">
                {project.subtitles.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                    {locale === 'hi' ? 'अभी कोई सबटाइटल पंक्ति नहीं है।' : 'No subtitle cues yet.'}
                  </p>
                ) : (
                  project.subtitles.map((cue) => (
                    <div key={cue.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        <button type="button" onClick={() => setCurrentTime(cue.startSec)} className="hover:text-[#1e3a5f] dark:hover:text-sky-400">
                          {formatTimecode(cue.startSec)} → {formatTimecode(cue.endSec)}
                        </button>
                        <button type="button" onClick={() => handleDeleteCue(cue.id)} aria-label="Delete subtitle" className="text-slate-400 hover:text-red-700">
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        aria-label="Edit subtitle text"
                        value={cue.text}
                        onChange={(e) => handleUpdateCue(cue.id, { text: e.target.value })}
                        className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs text-slate-800 dark:text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
                      />
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {inspectorTab === 'export' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {locale === 'hi'
                  ? 'PNG, SRT, WebVTT और प्रोजेक्ट JSON निर्यात सत्यापित हैं। पूर्ण मल्टी-ट्रैक MP4 सर्वर रेंडरिंग Phase 3 के लिए स्वीकृति-आधीन है।'
                  : 'PNG, SRT, WebVTT, and project JSON exports are verified locally. Multi-track MP4 rendering requires Phase 3 worker approval.'}
              </p>
              {jyotishExportBlocked && (
                <p role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-900 dark:text-amber-200">
                  {locale === 'hi'
                    ? 'ज्योतिष प्रोजेक्ट का निर्यात केवल स्वीकृत स्थिति में होगा — ज्योतिष tab में अनुमोदन पूरा करें।'
                    : 'Jyotish project export requires approved status — complete approval in the Jyotish tab.'}
                </p>
              )}
              {onRenderMp4 && (
                <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/50 p-3">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {locale === 'hi' ? '9:16 MP4 रेंडर' : '9:16 MP4 Render'}
                  </p>
                  <button
                    type="button"
                    disabled={jyotishExportBlocked || renderingMp4}
                    onClick={handleRenderClick}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-3.5 py-2.5 text-xs font-medium text-white dark:text-slate-950 hover:bg-[#162c49] dark:hover:bg-sky-400 disabled:opacity-50"
                  >
                    <VideoIcon className="h-4 w-4" aria-hidden="true" />
                    {renderingMp4
                      ? locale === 'hi'
                        ? 'रेंडर हो रहा है…'
                        : 'Rendering…'
                      : locale === 'hi'
                        ? 'MP4 रेंडर करें (1080×1920)'
                        : 'Render MP4 (1080×1920)'}
                  </button>
                  <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {locale === 'hi'
                      ? 'सक्रिय image/video + सक्रिय audio + subtitles से MP4 बनेगा और project media में जुड़ेगा। ज्योतिष प्रोजेक्ट में केवल स्वीकृत स्थिति में।'
                      : 'MP4 is composed from the active image/video + active audio + subtitles and added to project media. Jyotish projects require approved status.'}
                  </p>
                </div>
              )}
              <button type="button" disabled={jyotishExportBlocked} onClick={handleExportPng} className="w-full inline-flex items-center justify-between rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-3.5 py-2.5 text-xs font-medium text-white dark:text-slate-950 disabled:opacity-50">
                <span className="inline-flex items-center gap-2">
                  <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  {locale === 'hi' ? 'फ़्रेम डाउनलोड करें (PNG)' : 'Download Frame (PNG)'}
                </span>
                <span className="font-mono text-[11px] opacity-80">{project.edit.outputWidth}px</span>
              </button>
              <button type="button" disabled={jyotishExportBlocked} onClick={() => handleExportSubtitle('srt')} className="w-full inline-flex items-center justify-between rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 disabled:opacity-50">
                <span>{locale === 'hi' ? 'सबटाइटल डाउनलोड (SRT)' : 'Download Subtitles (SRT)'}</span>
                <span className="font-mono text-[11px] text-slate-500">{project.subtitles.length}</span>
              </button>
              <button type="button" disabled={jyotishExportBlocked} onClick={() => handleExportSubtitle('vtt')} className="w-full inline-flex items-center justify-between rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 disabled:opacity-50">
                <span>{locale === 'hi' ? 'सबटाइटल डाउनलोड (WebVTT)' : 'Download Subtitles (WebVTT)'}</span>
                <span className="font-mono text-[11px] text-slate-500">.vtt</span>
              </button>
              <button type="button" disabled={jyotishExportBlocked} onClick={handleExportProjectJson} className="w-full inline-flex items-center justify-between rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 disabled:opacity-50">
                <span>{locale === 'hi' ? 'प्रोजेक्ट बैकअप (JSON)' : 'Project Backup (JSON)'}</span>
                <span className="font-mono text-[11px] text-slate-500">.json</span>
              </button>
            </div>
          )}

          {inspectorTab === 'jyotish' && (
            <div className="space-y-4">
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {locale === 'hi'
                  ? 'इस प्रोजेक्ट को ज्योतिष टेम्पलेट से जोड़ें, शास्त्रीय स्रोत दें और अनुमोदन प्रक्रिया आगे बढ़ाएँ। स्वीकृत स्थिति के बिना export/publish package तैयार नहीं होगा (render अगले चरण में)।'
                  : 'Attach a Jyotish template to this project, cite the classical source, and move the approval workflow forward. No export/publish package without approved status (render comes in a later phase).'}
              </p>

              <div>
                <label htmlFor="studio-jyotish-template" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {locale === 'hi' ? 'ज्योतिष टेम्पलेट' : 'Jyotish template'}
                </label>
                <select
                  id="studio-jyotish-template"
                  value={jyotishTemplateDraft}
                  onChange={(e) => setJyotishTemplateDraft(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
                >
                  <option value="">{locale === 'hi' ? 'कोई टेम्पलेट नहीं (सामान्य प्रोजेक्ट)' : 'No template (generic project)'}</option>
                  {JYOTISH_TEMPLATES.map((template) => (
                    <option key={template.id} value={template.id}>
                      {locale === 'hi' ? template.titleHi : template.titleEn} — {template.durationSec.min}–{template.durationSec.max}s
                    </option>
                  ))}
                </select>
                {selectedJyotishTemplate && (
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {selectedJyotishTemplate.purposeHi}{' '}
                    {locale === 'hi'
                      ? selectedJyotishTemplate.sourceRequirementHi
                      : selectedJyotishTemplate.sourceRequirementEn}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="studio-jyotish-source" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {locale === 'hi' ? 'शास्त्रीय स्रोत' : 'Classical source'}
                </label>
                <input
                  id="studio-jyotish-source"
                  type="text"
                  value={jyotishSourceDraft}
                  onChange={(e) => setJyotishSourceDraft(e.target.value)}
                  maxLength={500}
                  placeholder={locale === 'hi' ? 'जैसे: बृहत् पाराशर होरा शास्त्र, अध्याय 6, श्लोक 12' : 'e.g. Brihat Parashara Hora Shastra, ch. 6, verse 12'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
                />
              </div>

              <div
                role="status"
                className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300"
              >
                <p>
                  <strong>{locale === 'hi' ? 'वर्तमान स्थिति:' : 'Current status:'}</strong>{' '}
                  {project.jyotishTemplateId
                    ? (locale === 'hi'
                        ? JYOTISH_APPROVAL_LABELS_HI[currentApprovalStatus]
                        : JYOTISH_APPROVAL_LABELS_EN[currentApprovalStatus])
                    : locale === 'hi'
                      ? 'टेम्पलेट सहेजने पर ड्राफ़्ट बनेगा'
                      : 'Saving a template creates a draft'}
                </p>
                {project.jyotishTemplateId && currentApprovalStatus === 'approved' && project.approvedAt && (
                  <p>{locale === 'hi' ? 'स्वीकृत:' : 'Approved:'} {project.approvedAt.slice(0, 10)}</p>
                )}
                {selectedJyotishTemplate && (
                  <p className="mt-1">
                    {locale === 'hi' ? 'दावा-सीमा:' : 'Claim boundary:'}{' '}
                    {locale === 'hi' ? selectedJyotishTemplate.claimBoundaryHi : selectedJyotishTemplate.claimBoundaryEn}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="studio-jyotish-note" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {locale === 'hi' ? 'अनुमोदन टिप्पणी' : 'Approval note'}
                </label>
                <textarea
                  id="studio-jyotish-note"
                  rows={2}
                  value={jyotishNoteDraft}
                  onChange={(e) => setJyotishNoteDraft(e.target.value)}
                  maxLength={500}
                  placeholder={locale === 'hi' ? 'निर्णय का कारण या सुधार निर्देश…' : 'Reason or fix notes…'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
                />
              </div>

              <button
                type="button"
                onClick={handleSaveJyotishDetails}
                className="w-full rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-3.5 py-2.5 text-xs font-medium text-white dark:text-slate-950 hover:bg-[#162c49] dark:hover:bg-sky-400"
              >
                {locale === 'hi' ? 'टेम्पलेट व विवरण सहेजें' : 'Save template & details'}
              </button>

              {selectedJyotishTemplate && (
                <div className="space-y-2">
                  {jyotishDetailsDirty && (
                    <p role="alert" className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-300">
                      {locale === 'hi'
                        ? 'बदलाव सहेजे नहीं गए हैं — पहले "टेम्पलेट व विवरण सहेजें" दबाएँ, फिर अनुमोदन आगे बढ़ाएँ।'
                        : 'Unsaved changes — save template & details first, then move approval forward.'}
                    </p>
                  )}
                  {(currentApprovalStatus === 'draft' || currentApprovalStatus === 'rejected') && (
                    <>
                      {!hasValidJyotishSource(jyotishSourceDraft) && (
                        <p role="alert" className="text-[11px] leading-relaxed text-red-700 dark:text-red-400">
                          {locale === 'hi'
                            ? 'अनुमोदन हेतु भेजने से पहले कम से कम 12 अक्षरों का शास्त्रीय स्रोत दें और विवरण सहेजें।'
                            : 'Add a classical source of at least 12 characters and save details before sending for approval.'}
                        </p>
                      )}
                      <button
                        type="button"
                        disabled={!hasValidJyotishSource(jyotishSourceDraft) || jyotishDetailsDirty}
                        onClick={() => handleSetApproval('pending_approval')}
                        className="w-full rounded-lg bg-amber-700 px-3.5 py-2.5 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-50"
                      >
                        {locale === 'hi' ? 'अनुमोदन हेतु भेजें' : 'Send for approval'}
                      </button>
                    </>
                  )}
                  {currentApprovalStatus === 'pending_approval' && (
                    <>
                      {!hasValidJyotishSource(project.jyotishSourceCitation) && (
                        <p role="alert" className="text-[11px] leading-relaxed text-red-700 dark:text-red-400">
                          {locale === 'hi'
                            ? 'सहेजा गया शास्त्रीय स्रोत अपर्याप्त है — स्वीकृति से पहले स्रोत सुधारकर सहेजें।'
                            : 'The saved classical source is insufficient — fix and save it before approving.'}
                        </p>
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={jyotishDetailsDirty || !hasValidJyotishSource(project.jyotishSourceCitation)}
                          onClick={() => handleSetApproval('approved')}
                          className="rounded-lg bg-emerald-700 px-3 py-2.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                        >
                          {locale === 'hi' ? 'स्वीकृत करें' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          disabled={jyotishDetailsDirty}
                          onClick={() => handleSetApproval('rejected')}
                          className="rounded-lg border border-red-500/50 px-3 py-2.5 text-xs font-medium text-red-700 dark:text-red-300 disabled:opacity-50"
                        >
                          {locale === 'hi' ? 'सुधार हेतु लौटाएँ' : 'Return for fixes'}
                        </button>
                      </div>
                    </>
                  )}
                  {currentApprovalStatus === 'approved' && (
                    <button
                      type="button"
                      disabled={jyotishDetailsDirty}
                      onClick={() => handleSetApproval('draft')}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 disabled:opacity-50"
                    >
                      {locale === 'hi' ? 'ड्राफ़्ट पर लौटाएँ (सुधार हेतु)' : 'Back to draft (for fixes)'}
                    </button>
                  )}
                  <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {locale === 'hi'
                      ? 'वर्तमान में अनुमोदन प्रोजेक्ट-स्वामी स्वयं देता है; भूमिका-आधारित अनुमोदन (RBAC) अगले चरण में आएगा।'
                      : 'Approval is currently given by the project owner; role-based approval (RBAC) comes in a later phase.'}
                  </p>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
