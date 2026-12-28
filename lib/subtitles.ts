import type { SubtitleCue } from './types';

function pad(n: number, len = 2): string {
  return String(Math.floor(Math.max(0, n))).padStart(len, '0');
}

export function formatTimecode(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const hundredths = Math.floor((safe - Math.floor(safe)) * 100);
  return `${pad(mins)}:${pad(secs)}.${pad(hundredths)}`;
}

export function formatSrtTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  const clampedMs = ms >= 1000 ? 999 : ms;
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)},${pad(clampedMs, 3)}`;
}

export function formatVttTime(seconds: number): string {
  return formatSrtTime(seconds).replace(',', '.');
}

export function exportSrt(cues: SubtitleCue[]): string {
  const sorted = [...cues].sort((a, b) => a.startSec - b.startSec);
  return sorted
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatSrtTime(cue.startSec)} --> ${formatSrtTime(cue.endSec)}\n${cue.text.trim()}`
    )
    .join('\n\n')
    .trim();
}

export function exportVtt(cues: SubtitleCue[]): string {
  const sorted = [...cues].sort((a, b) => a.startSec - b.startSec);
  const body = sorted
    .map(
      (cue) =>
        `${formatVttTime(cue.startSec)} --> ${formatVttTime(cue.endSec)}\n${cue.text.trim()}`
    )
    .join('\n\n');
  return `WEBVTT\n\n${body}`.trim();
}

function parseTimestamp(raw: string): number | null {
  const match = raw.trim().match(/^(?:(\d{1,2}):)?(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (!match) return null;
  const hrs = match[1] ? Number(match[1]) : 0;
  const mins = Number(match[2]);
  const secs = Number(match[3]);
  const ms = Number(match[4].padEnd(3, '0'));
  return hrs * 3600 + mins * 60 + secs + ms / 1000;
}

export function parseSubtitles(content: string): SubtitleCue[] {
  const cleaned = content.replace(/^\uFEFF/, '').replace(/^WEBVTT[^\n]*\n+/i, '').trim();
  if (!cleaned) return [];

  const blocks = cleaned.split(/\r?\n\r?\n+/);
  const cues: SubtitleCue[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const lines = blocks[i].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) continue;

    const timingIndex = lines.findIndex((l) => l.includes('-->'));
    if (timingIndex === -1) continue;

    const [rawStart, rawEnd] = lines[timingIndex].split('-->').map((s) => s.trim().split(' ')[0]);
    const startSec = parseTimestamp(rawStart ?? '');
    const endSec = parseTimestamp(rawEnd ?? '');
    const text = lines.slice(timingIndex + 1).join(' ').trim();

    if (startSec === null || endSec === null || endSec <= startSec || !text) continue;

    cues.push({
      id: `cue_${Date.now()}_${i}`,
      startSec: Number(startSec.toFixed(2)),
      endSec: Number(endSec.toFixed(2)),
      text,
    });
  }

  return cues.sort((a, b) => a.startSec - b.startSec);
}

export function findActiveCue(cues: SubtitleCue[], currentTimeSec: number): SubtitleCue | null {
  return cues.find((c) => currentTimeSec >= c.startSec && currentTimeSec <= c.endSec) ?? null;
}

export function buildCuesFromTranscript(transcript: string, totalDurationSec: number): SubtitleCue[] {
  const sentences = transcript
    .split(/(?<=[।.?!])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length === 0) return [];
  const safeDuration = Math.max(totalDurationSec, sentences.length * 2.5);
  const slice = safeDuration / sentences.length;

  return sentences.map((text, idx) => ({
    id: `tr_${Date.now()}_${idx}`,
    startSec: Number((idx * slice).toFixed(2)),
    endSec: Number(Math.min(safeDuration, (idx + 1) * slice).toFixed(2)),
    text,
  }));
}
