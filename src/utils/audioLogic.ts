import type {
  AudioClip,
  BlendSettings,
  BlendedPairInfo,
  LanguageCode,
  PairText,
  SilenceSettings,
  TimelineSegment,
} from '../types';
import { sanitizeOriginalDisplay } from './textUtils';

export function makeClipId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Computes normalized peak amplitudes in [0, 1] for waveform visualization.
 */
export function computeWaveformPeaks(samples: Float32Array, numBars: number): number[] {
  const safeBars = Math.max(1, Math.floor(numBars));
  if (samples.length === 0) return new Array(safeBars).fill(0);

  const peaks: number[] = new Array(safeBars).fill(0);
  const blockSize = samples.length / safeBars;
  let maxPeak = 0;

  for (let i = 0; i < safeBars; i++) {
    const start = Math.floor(i * blockSize);
    const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * blockSize)));
    let peak = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(samples[j]);
      if (abs > peak) peak = abs;
    }
    peaks[i] = peak;
    if (peak > maxPeak) maxPeak = peak;
  }

  if (maxPeak > 0) {
    for (let i = 0; i < safeBars; i++) {
      peaks[i] = peaks[i] / maxPeak;
    }
  }
  return peaks;
}

/**
 * Detects spoken segments by finding silences below a dB threshold relative to audio peak RMS.
 * Sensitivity ranges from -50 dB (very quiet threshold, splits only deep silence)
 * to -10 dB (higher threshold, splits more aggressively).
 */
export function detectSilenceSegments(
  samples: Float32Array,
  sampleRate: number,
  settings: SilenceSettings,
  prefix = 'clip'
): AudioClip[] {
  const durationSec = samples.length / sampleRate;
  if (samples.length === 0 || durationSec <= 0) return [];

  const windowSec = 0.02; // 20 ms analysis frames
  const windowSize = Math.max(1, Math.floor(sampleRate * windowSec));
  const numFrames = Math.ceil(samples.length / windowSize);
  const frameRms = new Float32Array(numFrames);
  let maxRms = 0;

  for (let f = 0; f < numFrames; f++) {
    const start = f * windowSize;
    const end = Math.min(samples.length, start + windowSize);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const v = samples[i];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    frameRms[f] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  // Completely silent audio
  if (maxRms < 1e-5) {
    return [
      {
        id: makeClipId(prefix),
        startSec: 0,
        endSec: durationSec,
        extraSilenceSec: 0,
        slowDown: false,
      },
    ];
  }

  const threshold = maxRms * Math.pow(10, settings.sensitivityDb / 20);
  const minPauseFrames = Math.max(1, Math.round(settings.minPauseMs / 1000 / windowSec));
  const minClipSec = Math.max(0.08, settings.minClipMs / 1000);
  const padSec = 0.06; // subtle edge cushion so word attacks/tails are never clipped

  const isActive = new Uint8Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    isActive[f] = frameRms[f] >= threshold ? 1 : 0;
  }

  // Bridge short silent gaps (< minPauseFrames)
  let silentRunStart = -1;
  for (let f = 0; f < numFrames; f++) {
    if (isActive[f] === 0) {
      if (silentRunStart === -1) silentRunStart = f;
    } else {
      if (silentRunStart !== -1) {
        const silentLen = f - silentRunStart;
        if (silentLen < minPauseFrames && silentRunStart > 0) {
          for (let k = silentRunStart; k < f; k++) isActive[k] = 1;
        }
        silentRunStart = -1;
      }
    }
  }

  // Extract raw active regions
  const rawSegments: { startSec: number; endSec: number }[] = [];
  let inSpeech = false;
  let segStart = 0;

  for (let f = 0; f < numFrames; f++) {
    if (isActive[f] === 1 && !inSpeech) {
      inSpeech = true;
      segStart = f * windowSec;
    } else if (isActive[f] === 0 && inSpeech) {
      inSpeech = false;
      const segEnd = f * windowSec;
      if (segEnd - segStart >= minClipSec) {
        rawSegments.push({ startSec: segStart, endSec: segEnd });
      }
    }
  }
  if (inSpeech) {
    const segEnd = durationSec;
    if (segEnd - segStart >= minClipSec) {
      rawSegments.push({ startSec: segStart, endSec: segEnd });
    }
  }

  if (rawSegments.length === 0) {
    return [
      {
        id: makeClipId(prefix),
        startSec: 0,
        endSec: durationSec,
        extraSilenceSec: 0,
        slowDown: false,
      },
    ];
  }

  // Apply gentle padding without overlapping adjacent segments
  return rawSegments.map((seg, idx) => {
    const prevMid = idx > 0 ? (rawSegments[idx - 1].endSec + seg.startSec) / 2 : 0;
    const nextMid = idx < rawSegments.length - 1 ? (seg.endSec + rawSegments[idx + 1].startSec) / 2 : durationSec;
    const startSec = Math.max(prevMid, seg.startSec - padSec);
    const endSec = Math.min(nextMid, seg.endSec + padSec);
    return {
      id: makeClipId(prefix),
      startSec: Number(Math.max(0, startSec).toFixed(3)),
      endSec: Number(Math.min(durationSec, endSec).toFixed(3)),
      extraSilenceSec: 0,
      slowDown: false,
    };
  });
}

/**
 * Computes the effective duration of a clip inside the blend timeline (including slowdown & added silence).
 */
export function getClipEffectiveDuration(clip: AudioClip): number {
  const base = Math.max(0.01, clip.endSec - clip.startSec);
  const stretched = clip.slowDown ? base / 0.75 : base;
  return stretched + Math.max(0, clip.extraSilenceSec);
}

/**
 * Builds the default section-end indices (every N pairs, excluding the very last pair).
 */
export function buildDefaultSectionEnds(pairCount: number, everyN: number): number[] {
  const step = Math.max(1, Math.floor(everyN));
  const result: number[] = [];
  for (let i = step - 1; i < pairCount - 1; i += step) {
    result.push(i);
  }
  return result;
}

/**
 * Single source of truth for playback order, pause timings, and WAV/TXT export.
 */
export function buildBlendTimeline(
  originalClips: AudioClip[],
  englishClips: AudioClip[],
  settings: BlendSettings,
  sectionEndIndices: number[]
): { segments: TimelineSegment[]; pairs: BlendedPairInfo[]; totalDurationSec: number } {
  const pairCount = Math.max(originalClips.length, englishClips.length);
  const sectionSet = new Set(sectionEndIndices);
  const segments: TimelineSegment[] = [];
  const pairs: BlendedPairInfo[] = [];

  const sentencePause = Math.max(0, settings.sentencePauseSec);
  const sectionPause = Math.max(0, settings.sectionPauseSec);
  let cursor = 0;

  for (let i = 0; i < pairCount; i++) {
    const orig = originalClips[i] ?? null;
    const eng = englishClips[i] ?? null;
    const ordered: { track: 'original' | 'english'; clip: AudioClip }[] = [];

    if (settings.englishFirst) {
      if (eng) ordered.push({ track: 'english', clip: eng });
      if (orig) ordered.push({ track: 'original', clip: orig });
    } else {
      if (orig) ordered.push({ track: 'original', clip: orig });
      if (eng) ordered.push({ track: 'english', clip: eng });
    }

    const pairStart = cursor;
    let origStart: number | null = null;
    let engStart: number | null = null;

    ordered.forEach((item, orderIdx) => {
      const dur = getClipEffectiveDuration(item.clip);
      if (item.track === 'original') origStart = cursor;
      if (item.track === 'english') engStart = cursor;

      segments.push({
        id: `seg-p${i}-${item.track}-${item.clip.id}`,
        kind: 'clip',
        pairIndex: i,
        track: item.track,
        clip: item.clip,
        startSec: cursor,
        endSec: cursor + dur,
        durationSec: dur,
      });
      cursor += dur;

      // Pause between first and second sentence in this pair
      if (orderIdx < ordered.length - 1 && sentencePause > 0) {
        segments.push({
          id: `pause-p${i}-inner`,
          kind: 'pause',
          pairIndex: i,
          startSec: cursor,
          endSec: cursor + sentencePause,
          durationSec: sentencePause,
          isSectionBreak: false,
        });
        cursor += sentencePause;
      }
    });

    const isLastPair = i === pairCount - 1;
    const isSectionEnd = !isLastPair && sectionSet.has(i);
    const pairEnd = cursor;

    pairs.push({
      pairIndex: i,
      startSec: pairStart,
      endSec: pairEnd,
      originalStartSec: origStart,
      englishStartSec: engStart,
      originalClip: orig,
      englishClip: eng,
      isSectionEnd,
    });

    // Pause after this pair (section pause replaces normal sentence pause there)
    if (!isLastPair) {
      const gap = isSectionEnd ? sectionPause : sentencePause;
      if (gap > 0) {
        segments.push({
          id: `pause-p${i}-after`,
          kind: 'pause',
          pairIndex: i,
          startSec: cursor,
          endSec: cursor + gap,
          durationSec: gap,
          isSectionBreak: isSectionEnd,
        });
        cursor += gap;
      }
    }
  }

  return { segments, pairs, totalDurationSec: cursor };
}

/**
 * Formats seconds as MM:SS.d (or HH:MM:SS.d when >= 1 hour).
 */
export function formatTimestamp(seconds: number, includeTenths = true): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);

  const mm = mins.toString().padStart(2, '0');
  const ss = secs.toString().padStart(2, '0');
  const core = hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
  return includeTenths ? `${core}.${tenths}` : core;
}

/**
 * Builds the exported TXT transcript with timestamps aligned to the exact blended timeline.
 * Chinese displays pinyin only (no Chinese characters). English appears once per pair.
 */
export function buildTranscriptTxt(
  pairs: BlendedPairInfo[],
  pairTexts: PairText[],
  language: LanguageCode,
  settings: BlendSettings
): string {
  const lines: string[] = [];
  const langLabel = language === 'zh' ? 'Chinese (pinyin)' : language === 'ar' ? 'Arabic' : language === 'fr' ? 'French' : language === 'es' ? 'Spanish' : 'Original';

  lines.push('Audio Blender Transcript');
  lines.push(`Order: ${settings.englishFirst ? `English first, then ${langLabel}` : `${langLabel} first, then English`}`);
  lines.push(`Pauses: ${settings.sentencePauseSec}s between sentences, ${settings.sectionPauseSec}s between sections`);
  lines.push('');

  let sectionNum = 1;
  pairs.forEach((pair) => {
    const text = pairTexts[pair.pairIndex] ?? { original: '', english: '' };
    const origText = sanitizeOriginalDisplay(text.original.trim(), language);
    const engText = text.english.trim();

    const firstIsEnglish = settings.englishFirst;
    const origLine = origText ? `${langLabel}: ${origText}` : `${langLabel}: (no text)`;
    const engLine = engText ? `English: ${engText}` : `English: (no text)`;

    lines.push(`[${formatTimestamp(pair.startSec)}] Pair ${pair.pairIndex + 1}`);
    if (firstIsEnglish) {
      if (pair.englishClip || engText) {
        const ts = pair.englishStartSec !== null ? ` (${formatTimestamp(pair.englishStartSec)})` : '';
        lines.push(`  ${engLine}${ts}`);
      }
      if (pair.originalClip || origText) {
        const ts = pair.originalStartSec !== null ? ` (${formatTimestamp(pair.originalStartSec)})` : '';
        lines.push(`  ${origLine}${ts}`);
      }
    } else {
      if (pair.originalClip || origText) {
        const ts = pair.originalStartSec !== null ? ` (${formatTimestamp(pair.originalStartSec)})` : '';
        lines.push(`  ${origLine}${ts}`);
      }
      if (pair.englishClip || engText) {
        const ts = pair.englishStartSec !== null ? ` (${formatTimestamp(pair.englishStartSec)})` : '';
        lines.push(`  ${engLine}${ts}`);
      }
    }

    lines.push('');
    if (pair.isSectionEnd) {
      lines.push(`--- End of section ${sectionNum} (${settings.sectionPauseSec}s pause) ---`);
      lines.push('');
      sectionNum += 1;
    }
  });

  return lines.join('\n').trimEnd() + '\n';
}

/**
 * Simple linear resampler (mono Float32Array).
 */
export function resampleLinear(samples: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate || samples.length === 0) return samples;
  const ratio = fromRate / toRate;
  const outLen = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLen);
  const last = samples.length - 1;

  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = samples[Math.min(last, idx)];
    const b = samples[Math.min(last, idx + 1)];
    out[i] = a + (b - a) * frac;
  }
  return out;
}

/**
 * Pure TypeScript WSOLA (Waveform Similarity Overlap-Add) time-stretcher.
 * Slows down (rate < 1, e.g. 0.75) or speeds up audio WITHOUT changing pitch.
 */
export function timeStretchWSOLA(
  samples: Float32Array,
  sampleRate: number,
  rate: number
): Float32Array {
  if (Math.abs(rate - 1) < 0.005 || samples.length === 0) {
    return new Float32Array(samples);
  }
  const safeRate = Math.max(0.5, Math.min(2.0, rate));
  const winSize = Math.max(256, Math.round(sampleRate * 0.04)); // 40ms grain
  const halfWin = Math.floor(winSize / 2); // 50% overlap synthesis hop
  const searchRadius = Math.max(64, Math.round(sampleRate * 0.015)); // ±15ms alignment search
  const targetLen = Math.max(1, Math.round(samples.length / safeRate));

  if (samples.length < winSize * 2) {
    return resampleLinear(samples, sampleRate * safeRate, sampleRate);
  }

  // Precompute Hann window
  const window = new Float32Array(winSize);
  for (let i = 0; i < winSize; i++) {
    window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (winSize - 1)));
  }

  const out = new Float32Array(targetLen + winSize);
  const norm = new Float32Array(targetLen + winSize);

  // Copy initial grain
  for (let i = 0; i < winSize && i < samples.length; i++) {
    out[i] = samples[i] * window[i];
    norm[i] = window[i];
  }

  let prevInputPos = 0;
  let outPos = halfWin;

  while (outPos < targetLen) {
    const nominalInputPos = Math.round(outPos * safeRate);
    const naturalPos = prevInputPos + halfWin;

    const searchStart = Math.max(0, nominalInputPos - searchRadius);
    const searchEnd = Math.min(samples.length - winSize, nominalInputPos + searchRadius);

    let bestPos = Math.max(0, Math.min(samples.length - winSize, nominalInputPos));
    let bestScore = -Infinity;

    // Step by 2 samples for speed while keeping strong phase correlation
    if (naturalPos + halfWin <= samples.length && searchStart <= searchEnd) {
      for (let cand = searchStart; cand <= searchEnd; cand += 2) {
        let corr = 0;
        let energy = 0;
        for (let k = 0; k < halfWin; k += 2) {
          const ref = samples[naturalPos + k];
          const cur = samples[cand + k];
          corr += ref * cur;
          energy += cur * cur;
        }
        const score = corr / (Math.sqrt(energy) + 1e-6);
        if (score > bestScore) {
          bestScore = score;
          bestPos = cand;
        }
      }
    }

    for (let i = 0; i < winSize; i++) {
      const sIdx = bestPos + i;
      if (sIdx >= samples.length) break;
      const w = window[i];
      out[outPos + i] += samples[sIdx] * w;
      norm[outPos + i] += w;
    }

    prevInputPos = bestPos;
    outPos += halfWin;
  }

  const result = new Float32Array(targetLen);
  for (let i = 0; i < targetLen; i++) {
    const val = norm[i] > 1e-5 ? out[i] / norm[i] : out[i];
    result[i] = Math.max(-1, Math.min(1, val));
  }
  return result;
}

/**
 * Extracts a clip's mono PCM samples, applies a tiny fade-in/out to prevent clicks,
 * optionally stretches to 0.75x (pitch-preserving), and appends extraSilenceSec.
 */
export function extractClipSamples(
  sourceSamples: Float32Array,
  sourceSampleRate: number,
  clip: AudioClip
): Float32Array {
  const startIdx = Math.max(0, Math.floor(clip.startSec * sourceSampleRate));
  const endIdx = Math.min(sourceSamples.length, Math.max(startIdx + 1, Math.floor(clip.endSec * sourceSampleRate)));
  const raw = new Float32Array(endIdx - startIdx);
  raw.set(sourceSamples.subarray(startIdx, endIdx));

  // Gentle 8ms fade at edges to avoid pops/clicks
  const fadeLen = Math.min(Math.floor(raw.length / 4), Math.floor(sourceSampleRate * 0.008));
  for (let i = 0; i < fadeLen; i++) {
    const gain = i / Math.max(1, fadeLen);
    raw[i] *= gain;
    raw[raw.length - 1 - i] *= gain;
  }

  const body = clip.slowDown ? timeStretchWSOLA(raw, sourceSampleRate, 0.75) : raw;
  const extraSamples = Math.max(0, Math.round(clip.extraSilenceSec * sourceSampleRate));
  if (extraSamples === 0) return body;

  const padded = new Float32Array(body.length + extraSamples);
  padded.set(body);
  return padded;
}

/**
 * Encodes mono Float32Array PCM samples into a 16-bit PCM RIFF WAV byte array.
 */
export function encodeWavPCM16(samples: Float32Array, sampleRate: number): Uint8Array {
  const numChannels = 1;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

/**
 * Downmixes an array of channel Float32Arrays to a single mono Float32Array.
 */
export function downmixToMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0);
  if (channels.length === 1) return new Float32Array(channels[0]);
  const len = channels[0].length;
  const out = new Float32Array(len);
  const scale = 1 / channels.length;
  for (let c = 0; c < channels.length; c++) {
    const ch = channels[c];
    for (let i = 0; i < len; i++) {
      out[i] += ch[i] * scale;
    }
  }
  return out;
}
