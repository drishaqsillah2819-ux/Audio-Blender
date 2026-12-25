import type { AudioClip, BlendSettings, TimelineSegment } from '../types';
import {
  buildBlendTimeline,
  downmixToMono,
  encodeWavPCM16,
  extractClipSamples,
  resampleLinear,
} from './audioLogic';

export interface DecodedTrackAudio {
  samples: Float32Array;
  sampleRate: number;
  durationSec: number;
  channels: number;
}

const SUPPORTED_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.mp4', '.ogg'];

export function isSupportedAudioFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  if (SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext))) return true;
  if (file.type.startsWith('audio/') || file.type === 'video/mp4') return true;
  return false;
}

export function getAudioContext(): AudioContext {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Your browser does not support Web Audio decoding.');
  }
  return new AudioCtx();
}

export async function decodeAudioFile(file: File): Promise<DecodedTrackAudio> {
  if (!file || file.size === 0) {
    throw new Error('This file is empty. Please choose a valid audio file.');
  }

  let arrayBuffer: ArrayBuffer;
  try {
    arrayBuffer = await file.arrayBuffer();
  } catch {
    throw new Error(`Could not read "${file.name}". Please try selecting it again.`);
  }

  let ctx: AudioContext | null = null;
  try {
    ctx = getAudioContext();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channelArrays: Float32Array[] = [];
    for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
      channelArrays.push(audioBuffer.getChannelData(c));
    }
    const mono = downmixToMono(channelArrays);
    if (mono.length === 0 || audioBuffer.duration <= 0) {
      throw new Error(`"${file.name}" contains no audio data.`);
    }
    return {
      samples: mono,
      sampleRate: audioBuffer.sampleRate,
      durationSec: audioBuffer.duration,
      channels: audioBuffer.numberOfChannels,
    };
  } catch (err) {
    const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : 'unknown';
    if (err instanceof Error && err.message.includes('contains no audio data')) {
      throw err;
    }
    const suggestion =
      ext === '.mp3'
        ? 'Make sure the file is not damaged, or try converting it to WAV.'
        : 'Try converting it to WAV or MP3, or use a different browser.';
    throw new Error(
      `Your browser could not decode "${file.name}" (${ext}). ${suggestion}`
    );
  } finally {
    if (ctx) {
      await ctx.close().catch(() => {});
    }
  }
}

/**
 * Renders the full blended timeline into a single mono 16-bit PCM WAV Blob,
 * using the exact same timeline order, clip edits, slowdown (0.75x pitch-preserving),
 * extra silence, and section pauses as live playback.
 */
export function renderBlendToWav(
  originalAudio: DecodedTrackAudio | null,
  englishAudio: DecodedTrackAudio | null,
  originalClips: AudioClip[],
  englishClips: AudioClip[],
  settings: BlendSettings,
  sectionEndIndices: number[]
): { blob: Blob; durationSec: number; sampleRate: number } {
  const targetSampleRate = originalAudio?.sampleRate || englishAudio?.sampleRate || 44100;
  const { segments } = buildBlendTimeline(originalClips, englishClips, settings, sectionEndIndices);

  const chunks: Float32Array[] = [];
  let totalSamples = 0;

  for (const seg of segments as TimelineSegment[]) {
    if (seg.kind === 'pause') {
      const pauseSamples = Math.max(0, Math.round(seg.durationSec * targetSampleRate));
      if (pauseSamples > 0) {
        chunks.push(new Float32Array(pauseSamples));
        totalSamples += pauseSamples;
      }
      continue;
    }

    const source = seg.track === 'original' ? originalAudio : englishAudio;
    if (!source || !seg.clip) continue;

    const extracted = extractClipSamples(source.samples, source.sampleRate, seg.clip);
    const resampled =
      source.sampleRate === targetSampleRate
        ? extracted
        : resampleLinear(extracted, source.sampleRate, targetSampleRate);
    chunks.push(resampled);
    totalSamples += resampled.length;
  }

  const merged = new Float32Array(totalSamples);
  let cursor = 0;
  for (const chunk of chunks) {
    merged.set(chunk, cursor);
    cursor += chunk.length;
  }

  const wavBytes = encodeWavPCM16(merged, targetSampleRate);
  const blob = new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
  return {
    blob,
    durationSec: totalSamples / targetSampleRate,
    sampleRate: targetSampleRate,
  };
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
