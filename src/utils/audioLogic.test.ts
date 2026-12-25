import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBlendTimeline,
  buildDefaultSectionEnds,
  buildTranscriptTxt,
  detectSilenceSegments,
  encodeWavPCM16,
  extractClipSamples,
  formatTimestamp,
  resampleLinear,
  timeStretchWSOLA,
} from './audioLogic';
import { containsChinese, convertChineseToPinyin } from './textUtils';
import type { AudioClip, BlendSettings } from '../types';

function makeToneWithPauses(sampleRate: number, bursts: { start: number; end: number; freq: number }[], totalSec: number): Float32Array {
  const samples = new Float32Array(Math.floor(sampleRate * totalSec));
  for (const b of bursts) {
    const startIdx = Math.floor(b.start * sampleRate);
    const endIdx = Math.floor(b.end * sampleRate);
    for (let i = startIdx; i < endIdx && i < samples.length; i++) {
      samples[i] = 0.6 * Math.sin((2 * Math.PI * b.freq * i) / sampleRate);
    }
  }
  return samples;
}

function estimateZeroCrossingFreq(samples: Float32Array, sampleRate: number): number {
  let crossings = 0;
  // Measure middle 50% to avoid edge artifacts
  const start = Math.floor(samples.length * 0.25);
  const end = Math.floor(samples.length * 0.75);
  for (let i = start + 1; i < end; i++) {
    if (samples[i - 1] <= 0 && samples[i] > 0) crossings++;
  }
  const dur = (end - start) / sampleRate;
  return crossings / dur;
}

test('detectSilenceSegments splits three tone bursts separated by pauses', () => {
  const sr = 16000;
  const audio = makeToneWithPauses(
    sr,
    [
      { start: 0.2, end: 0.9, freq: 300 },
      { start: 1.6, end: 2.3, freq: 350 },
      { start: 3.1, end: 3.8, freq: 400 },
    ],
    4.2
  );
  const clips = detectSilenceSegments(
    audio,
    sr,
    { sensitivityDb: -32, minPauseMs: 350, minClipMs: 150 },
    'orig'
  );
  assert.equal(clips.length, 3);
  assert.ok(clips[0].startSec >= 0.1 && clips[0].endSec <= 1.1);
  assert.ok(clips[1].startSec >= 1.4 && clips[1].endSec <= 2.5);
  assert.ok(clips[2].startSec >= 2.9 && clips[2].endSec <= 4.0);
});

test('timeStretchWSOLA slows audio to 0.75x while preserving pitch', () => {
  const sr = 16000;
  const freq = 440;
  const dur = 0.8;
  const input = new Float32Array(Math.floor(sr * dur));
  for (let i = 0; i < input.length; i++) {
    input[i] = 0.5 * Math.sin((2 * Math.PI * freq * i) / sr);
  }
  const stretched = timeStretchWSOLA(input, sr, 0.75);
  const ratio = stretched.length / input.length;
  assert.ok(ratio > 1.31 && ratio < 1.36, `expected ~1.333x length, got ${ratio}`);
  const outFreq = estimateZeroCrossingFreq(stretched, sr);
  assert.ok(Math.abs(outFreq - freq) < 20, `expected pitch ~${freq}Hz, got ${outFreq.toFixed(1)}Hz`);
});

test('extractClipSamples applies 0.75x slowdown and appends extra silence', () => {
  const sr = 8000;
  const src = new Float32Array(sr * 2);
  for (let i = 0; i < src.length; i++) {
    src[i] = 0.4 * Math.sin((2 * Math.PI * 300 * i) / sr);
  }
  const clip: AudioClip = { id: 'c1', startSec: 0, endSec: 0.6, extraSilenceSec: 0.5, slowDown: true };
  const out = extractClipSamples(src, sr, clip);
  const expectedSec = 0.6 / 0.75 + 0.5;
  assert.ok(Math.abs(out.length / sr - expectedSec) < 0.03);
});

test('buildBlendTimeline orders clips correctly and replaces 2s pause with 5s at section end', () => {
  const orig: AudioClip[] = [
    { id: 'o1', startSec: 0, endSec: 1, extraSilenceSec: 0, slowDown: false },
    { id: 'o2', startSec: 1, endSec: 2, extraSilenceSec: 0, slowDown: false },
  ];
  const eng: AudioClip[] = [
    { id: 'e1', startSec: 0, endSec: 1.5, extraSilenceSec: 0, slowDown: false },
    { id: 'e2', startSec: 1.5, endSec: 2.5, extraSilenceSec: 0, slowDown: false },
  ];
  const settings: BlendSettings = {
    englishFirst: false,
    sentencePauseSec: 2,
    sectionPauseSec: 5,
    autoSectionEvery: 5,
    playbackSpeed: 1,
    repeatSentence: false,
  };

  // Mark pair 0 as section end -> 5s replaces the 2s pause after pair 0
  const tl = buildBlendTimeline(orig, eng, settings, [0]);
  assert.equal(tl.segments.length, 7); // o1, 2s, e1, 5s, o2, 2s, e2
  assert.equal(tl.segments[0].track, 'original');
  assert.equal(tl.segments[1].durationSec, 2);
  assert.equal(tl.segments[2].track, 'english');
  assert.equal(tl.segments[3].durationSec, 5);
  assert.equal(tl.segments[3].isSectionBreak, true);
  assert.equal(tl.segments[4].track, 'original');
  assert.equal(tl.segments[5].durationSec, 2);
  assert.equal(tl.segments[6].track, 'english');
  // Total: 1 + 2 + 1.5 + 5 + 1 + 2 + 1 = 13.5
  assert.ok(Math.abs(tl.totalDurationSec - 13.5) < 1e-6);

  // English first toggle
  const tlEngFirst = buildBlendTimeline(orig, eng, { ...settings, englishFirst: true }, []);
  assert.equal(tlEngFirst.segments[0].track, 'english');
  assert.equal(tlEngFirst.segments[2].track, 'original');
  // Total without section break: 1.5 + 2 + 1 + 2 + 1 + 2 + 1 = 10.5
  assert.ok(Math.abs(tlEngFirst.totalDurationSec - 10.5) < 1e-6);
});

test('buildDefaultSectionEnds marks every 5 pairs excluding the last pair', () => {
  assert.deepEqual(buildDefaultSectionEnds(5, 5), []);
  assert.deepEqual(buildDefaultSectionEnds(6, 5), [4]);
  assert.deepEqual(buildDefaultSectionEnds(12, 5), [4, 9]);
});

test('encodeWavPCM16 produces valid RIFF/WAVE PCM header', () => {
  const sr = 16000;
  const samples = new Float32Array(sr); // 1 second
  const wav = encodeWavPCM16(samples, sr);
  assert.equal(wav.length, 44 + sr * 2);
  const decoder = new TextDecoder();
  assert.equal(decoder.decode(wav.slice(0, 4)), 'RIFF');
  assert.equal(decoder.decode(wav.slice(8, 12)), 'WAVE');
  assert.equal(decoder.decode(wav.slice(12, 16)), 'fmt ');
  assert.equal(decoder.decode(wav.slice(36, 40)), 'data');
  const view = new DataView(wav.buffer);
  assert.equal(view.getUint32(24, true), sr);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getUint32(40, true), sr * 2);
});

test('convertChineseToPinyin outputs pinyin only with no Chinese characters', () => {
  const result = convertChineseToPinyin('你好世界！');
  assert.equal(containsChinese(result), false, `expected no Hanzi in "${result}"`);
  assert.match(result.toLowerCase(), /nǐ/);
  assert.match(result.toLowerCase(), /hǎo/);
  assert.match(result, /!/);
});

test('buildTranscriptTxt shows pinyin only for Chinese and English once per pair', () => {
  const orig: AudioClip[] = [{ id: 'o1', startSec: 0, endSec: 1, extraSilenceSec: 0, slowDown: false }];
  const eng: AudioClip[] = [{ id: 'e1', startSec: 0, endSec: 1, extraSilenceSec: 0, slowDown: false }];
  const settings: BlendSettings = {
    englishFirst: false,
    sentencePauseSec: 2,
    sectionPauseSec: 5,
    autoSectionEvery: 5,
    playbackSpeed: 1,
    repeatSentence: false,
  };
  const tl = buildBlendTimeline(orig, eng, settings, []);
  const txt = buildTranscriptTxt(tl.pairs, [{ original: '谢谢你', english: 'Thank you' }], 'zh', settings);
  assert.equal(containsChinese(txt), false);
  assert.match(txt, /\[00:00\.0\] Pair 1/);
  assert.match(txt, /xiè/i);
  const englishMatches = txt.match(/Thank you/g) ?? [];
  assert.equal(englishMatches.length, 1);
  assert.equal(formatTimestamp(65.4), '01:05.4');
});

test('resampleLinear scales sample count proportionally', () => {
  const input = new Float32Array(44100);
  const out = resampleLinear(input, 44100, 16000);
  assert.equal(out.length, 16000);
});
