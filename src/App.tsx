/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BlendStep } from './components/BlendStep';
import { EditStep } from './components/EditStep';
import { StepperHeader } from './components/StepperHeader';
import { UploadStep } from './components/UploadStep';
import { ATTACHED_PROJECT } from './data/attachedProject';
import type {
  AudioClip,
  BlendSettings,
  EditableSnapshot,
  LanguageCode,
  PairText,
  SilenceSettings,
  StepId,
  TrackKind,
  TrackMeta,
} from './types';
import {
  decodeAudioFile,
  getAudioContext,
  renderBlendToWav,
  triggerDownload,
  type DecodedTrackAudio,
} from './utils/audioBrowser';
import {
  buildBlendTimeline,
  buildDefaultSectionEnds,
  buildTranscriptTxt,
  computeWaveformPeaks,
  detectSilenceSegments,
  extractClipSamples,
  makeClipId,
} from './utils/audioLogic';
import { sanitizeOriginalDisplay } from './utils/textUtils';
import { transcribeClipsInBrowser, type WhisperProgress } from './utils/whisperService';

const DEFAULT_SILENCE: SilenceSettings = {
  sensitivityDb: -32,
  minPauseMs: 400,
  minClipMs: 180,
};

const DEFAULT_BLEND: BlendSettings = {
  englishFirst: false,
  sentencePauseSec: 2,
  sectionPauseSec: 5,
  autoSectionEvery: 5,
  playbackSpeed: 1,
  repeatSentence: false,
};

function syncPairTexts(prev: PairText[], pairCount: number): PairText[] {
  const next = prev.slice(0, pairCount);
  while (next.length < pairCount) {
    next.push({ original: '', english: '' });
  }
  return next;
}

function cloneSnapshot(
  originalClips: AudioClip[],
  englishClips: AudioClip[],
  pairTexts: PairText[],
  sectionEndIndices: number[]
): EditableSnapshot {
  return {
    originalClips: originalClips.map((c) => ({ ...c })),
    englishClips: englishClips.map((c) => ({ ...c })),
    pairTexts: pairTexts.map((t) => ({ ...t })),
    sectionEndIndices: [...sectionEndIndices],
  };
}

export default function App() {
  const [step, setStep] = useState<StepId>('upload');
  const [language, setLanguage] = useState<LanguageCode>('zh');

  const [originalMeta, setOriginalMeta] = useState<TrackMeta | null>(null);
  const [englishMeta, setEnglishMeta] = useState<TrackMeta | null>(null);
  const [originalError, setOriginalError] = useState<string | null>(null);
  const [englishError, setEnglishError] = useState<string | null>(null);
  const [originalLoading, setOriginalLoading] = useState(false);
  const [englishLoading, setEnglishLoading] = useState(false);
  const [loadingAttached, setLoadingAttached] = useState(false);
  const [attachedError, setAttachedError] = useState<string | null>(null);
  const didAutoLoadRef = useRef(false);

  const originalAudioRef = useRef<DecodedTrackAudio | null>(null);
  const englishAudioRef = useRef<DecodedTrackAudio | null>(null);

  const [silenceSettings, setSilenceSettings] = useState<SilenceSettings>(DEFAULT_SILENCE);
  const [blendSettings, setBlendSettings] = useState<BlendSettings>(DEFAULT_BLEND);

  const [originalClips, setOriginalClips] = useState<AudioClip[]>([]);
  const [englishClips, setEnglishClips] = useState<AudioClip[]>([]);
  const [pairTexts, setPairTexts] = useState<PairText[]>([]);
  const [sectionEndIndices, setSectionEndIndices] = useState<number[]>([]);

  const [undoStack, setUndoStack] = useState<EditableSnapshot[]>([]);
  const [selectedClip, setSelectedClip] = useState<{ track: TrackKind; id: string } | null>(null);

  // Whisper state
  const [transcribeBusy, setTranscribeBusy] = useState(false);
  const [transcribeProgress, setTranscribeProgress] = useState<WhisperProgress | null>(null);
  const [transcribeError, setTranscribeError] = useState<string | null>(null);

  // Playback engine state
  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const pauseTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const playbackRunIdRef = useRef(0);
  const segStartWallRef = useRef(0);
  const segTimelineStartRef = useRef(0);
  const segSpeedRef = useRef(1);

  const [playingClipId, setPlayingClipId] = useState<string | null>(null);
  const [blendPlaying, setBlendPlaying] = useState(false);
  const [blendPaused, setBlendPaused] = useState(false);
  const [activePairIndex, setActivePairIndex] = useState(0);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const resumeSegIdxRef = useRef(0);

  // Keep latest settings accessible inside async playback loops
  const blendSettingsRef = useRef(blendSettings);
  blendSettingsRef.current = blendSettings;

  const timeline = useMemo(
    () => buildBlendTimeline(originalClips, englishClips, blendSettings, sectionEndIndices),
    [originalClips, englishClips, blendSettings, sectionEndIndices]
  );

  const timelineRef = useRef(timeline);
  timelineRef.current = timeline;

  const ensureAudioCtx = useCallback((): AudioContext => {
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = getAudioContext();
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }, []);

  const stopAllAudio = useCallback((resetCursor = false) => {
    playbackRunIdRef.current += 1;
    if (activeSourceRef.current) {
      try {
        activeSourceRef.current.onended = null;
        activeSourceRef.current.stop();
      } catch {
        // Already stopped
      }
      activeSourceRef.current.disconnect();
      activeSourceRef.current = null;
    }
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setPlayingClipId(null);
    setBlendPlaying(false);
    if (resetCursor) {
      setBlendPaused(false);
      setCurrentTimeSec(0);
      setActivePairIndex(0);
      resumeSegIdxRef.current = 0;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopAllAudio(false);
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [stopAllAudio]);

  const pushUndo = useCallback(() => {
    setUndoStack((stack) => [
      ...stack.slice(-39),
      cloneSnapshot(originalClips, englishClips, pairTexts, sectionEndIndices),
    ]);
  }, [originalClips, englishClips, pairTexts, sectionEndIndices]);

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const last = stack[stack.length - 1];
      setOriginalClips(last.originalClips);
      setEnglishClips(last.englishClips);
      setPairTexts(last.pairTexts);
      setSectionEndIndices(last.sectionEndIndices);
      return stack.slice(0, -1);
    });
    stopAllAudio(false);
  }, [stopAllAudio]);

  const handleFileSelected = async (track: TrackKind, file: File) => {
    stopAllAudio(true);
    if (track === 'original') {
      setOriginalError(null);
      setOriginalLoading(true);
    } else {
      setEnglishError(null);
      setEnglishLoading(true);
    }

    try {
      const decoded = await decodeAudioFile(file);
      const peaks = computeWaveformPeaks(decoded.samples, 260);
      const meta: TrackMeta = {
        name: file.name,
        durationSec: decoded.durationSec,
        sampleRate: decoded.sampleRate,
        channels: decoded.channels,
        sizeBytes: file.size,
        peaks,
      };
      const detected = detectSilenceSegments(
        decoded.samples,
        decoded.sampleRate,
        silenceSettings,
        track === 'original' ? 'orig' : 'eng'
      );

      if (track === 'original') {
        originalAudioRef.current = decoded;
        setOriginalMeta(meta);
        setOriginalClips(detected);
        const nextCount = Math.max(detected.length, englishClips.length);
        setPairTexts((prev) => syncPairTexts(prev, nextCount));
        setSectionEndIndices(buildDefaultSectionEnds(nextCount, blendSettings.autoSectionEvery));
      } else {
        englishAudioRef.current = decoded;
        setEnglishMeta(meta);
        setEnglishClips(detected);
        const nextCount = Math.max(originalClips.length, detected.length);
        setPairTexts((prev) => syncPairTexts(prev, nextCount));
        setSectionEndIndices(buildDefaultSectionEnds(nextCount, blendSettings.autoSectionEvery));
      }
      setUndoStack([]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not decode this audio file.';
      if (track === 'original') {
        setOriginalError(msg);
      } else {
        setEnglishError(msg);
      }
    } finally {
      if (track === 'original') setOriginalLoading(false);
      else setEnglishLoading(false);
    }
  };

  const handleLoadAttachedPair = useCallback(async () => {
    stopAllAudio(true);
    setAttachedError(null);
    setOriginalError(null);
    setEnglishError(null);
    setLoadingAttached(true);
    try {
      const [origResp, engResp] = await Promise.all([
        fetch(ATTACHED_PROJECT.originalUrl),
        fetch(ATTACHED_PROJECT.englishUrl),
      ]);
      if (!origResp.ok || !engResp.ok) {
        throw new Error('Could not load the attached audio files.');
      }
      const [origBlob, engBlob] = await Promise.all([origResp.blob(), engResp.blob()]);
      const origFile = new File([origBlob], ATTACHED_PROJECT.originalFilename, { type: 'video/mp4' });
      const engFile = new File([engBlob], ATTACHED_PROJECT.englishFilename, { type: 'video/mp4' });

      const [origDecoded, engDecoded] = await Promise.all([
        decodeAudioFile(origFile),
        decodeAudioFile(engFile),
      ]);

      originalAudioRef.current = origDecoded;
      englishAudioRef.current = engDecoded;

      setLanguage(ATTACHED_PROJECT.language);
      setOriginalMeta({
        name: origFile.name,
        durationSec: origDecoded.durationSec,
        sampleRate: origDecoded.sampleRate,
        channels: origDecoded.channels,
        sizeBytes: origFile.size,
        peaks: computeWaveformPeaks(origDecoded.samples, 260),
      });
      setEnglishMeta({
        name: engFile.name,
        durationSec: engDecoded.durationSec,
        sampleRate: engDecoded.sampleRate,
        channels: engDecoded.channels,
        sizeBytes: engFile.size,
        peaks: computeWaveformPeaks(engDecoded.samples, 260),
      });

      setOriginalClips(ATTACHED_PROJECT.originalClips.map((c) => ({ ...c })));
      setEnglishClips(ATTACHED_PROJECT.englishClips.map((c) => ({ ...c })));
      setPairTexts(ATTACHED_PROJECT.pairTexts.map((t) => ({ ...t })));
      setSectionEndIndices([...ATTACHED_PROJECT.sectionEndIndices]);
      setBlendSettings({ ...ATTACHED_PROJECT.blendSettings });
      setUndoStack([]);
      setStep('blend');
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch (err) {
      setAttachedError(
        err instanceof Error ? err.message : 'Could not decode the attached audio pair in this browser.'
      );
    } finally {
      setLoadingAttached(false);
    }
  }, [stopAllAudio]);

  useEffect(() => {
    if (didAutoLoadRef.current) return;
    didAutoLoadRef.current = true;
    void handleLoadAttachedPair();
  }, [handleLoadAttachedPair]);

  const handleRemoveTrack = (track: TrackKind) => {
    stopAllAudio(true);
    if (track === 'original') {
      originalAudioRef.current = null;
      setOriginalMeta(null);
      setOriginalClips([]);
      setOriginalError(null);
      const count = englishClips.length;
      setPairTexts((prev) => syncPairTexts(prev, count));
      setSectionEndIndices(buildDefaultSectionEnds(count, blendSettings.autoSectionEvery));
    } else {
      englishAudioRef.current = null;
      setEnglishMeta(null);
      setEnglishClips([]);
      setEnglishError(null);
      const count = originalClips.length;
      setPairTexts((prev) => syncPairTexts(prev, count));
      setSectionEndIndices(buildDefaultSectionEnds(count, blendSettings.autoSectionEvery));
    }
    setUndoStack([]);
  };

  const handleLanguageChange = (nextLang: LanguageCode) => {
    setLanguage(nextLang);
    if (nextLang === 'zh') {
      setPairTexts((prev) =>
        prev.map((t) => ({ ...t, original: sanitizeOriginalDisplay(t.original, 'zh') }))
      );
    }
  };

  const handleResplit = () => {
    stopAllAudio(true);
    pushUndo();
    const nextOrig = originalAudioRef.current
      ? detectSilenceSegments(originalAudioRef.current.samples, originalAudioRef.current.sampleRate, silenceSettings, 'orig')
      : [];
    const nextEng = englishAudioRef.current
      ? detectSilenceSegments(englishAudioRef.current.samples, englishAudioRef.current.sampleRate, silenceSettings, 'eng')
      : [];
    setOriginalClips(nextOrig);
    setEnglishClips(nextEng);
    const nextCount = Math.max(nextOrig.length, nextEng.length);
    setPairTexts((prev) => syncPairTexts(prev, nextCount));
    setSectionEndIndices(buildDefaultSectionEnds(nextCount, blendSettings.autoSectionEvery));
  };

  const updateTrackClips = (track: TrackKind, updater: (prev: AudioClip[]) => AudioClip[]) => {
    if (track === 'original') {
      setOriginalClips((prev) => {
        const next = updater(prev);
        const count = Math.max(next.length, englishClips.length);
        setPairTexts((pt) => syncPairTexts(pt, count));
        setSectionEndIndices((se) => se.filter((idx) => idx < count - 1));
        return next;
      });
    } else {
      setEnglishClips((prev) => {
        const next = updater(prev);
        const count = Math.max(originalClips.length, next.length);
        setPairTexts((pt) => syncPairTexts(pt, count));
        setSectionEndIndices((se) => se.filter((idx) => idx < count - 1));
        return next;
      });
    }
  };

  const handleTrimChange = (track: TrackKind, clipId: string, startSec: number, endSec: number) => {
    updateTrackClips(track, (prev) =>
      prev.map((c) => (c.id === clipId ? { ...c, startSec, endSec } : c))
    );
  };

  const handleSplitClip = (track: TrackKind, clipId: string) => {
    stopAllAudio(false);
    pushUndo();
    updateTrackClips(track, (prev) => {
      const idx = prev.findIndex((c) => c.id === clipId);
      if (idx === -1) return prev;
      const clip = prev[idx];
      if (clip.endSec - clip.startSec < 0.2) return prev;
      const mid = Number(((clip.startSec + clip.endSec) / 2).toFixed(3));
      const first: AudioClip = { ...clip, endSec: mid, extraSilenceSec: 0 };
      const second: AudioClip = {
        id: makeClipId(track === 'original' ? 'orig' : 'eng'),
        startSec: mid,
        endSec: clip.endSec,
        extraSilenceSec: clip.extraSilenceSec,
        slowDown: clip.slowDown,
      };
      return [...prev.slice(0, idx), first, second, ...prev.slice(idx + 1)];
    });
  };

  const handleMergeWithNext = (track: TrackKind, clipId: string) => {
    stopAllAudio(false);
    pushUndo();
    updateTrackClips(track, (prev) => {
      const idx = prev.findIndex((c) => c.id === clipId);
      if (idx === -1 || idx >= prev.length - 1) return prev;
      const a = prev[idx];
      const b = prev[idx + 1];
      const merged: AudioClip = {
        id: a.id,
        startSec: Math.min(a.startSec, b.startSec),
        endSec: Math.max(a.endSec, b.endSec),
        extraSilenceSec: a.extraSilenceSec + b.extraSilenceSec,
        slowDown: a.slowDown || b.slowDown,
      };
      return [...prev.slice(0, idx), merged, ...prev.slice(idx + 2)];
    });
  };

  const handleDeleteClip = (track: TrackKind, clipId: string) => {
    stopAllAudio(false);
    pushUndo();
    updateTrackClips(track, (prev) => prev.filter((c) => c.id !== clipId));
    if (selectedClip?.id === clipId) setSelectedClip(null);
  };

  const handleMoveClip = (track: TrackKind, clipId: string, direction: -1 | 1) => {
    stopAllAudio(false);
    pushUndo();
    updateTrackClips(track, (prev) => {
      const idx = prev.findIndex((c) => c.id === clipId);
      const target = idx + direction;
      if (idx === -1 || target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const handleExtendClip = (track: TrackKind, clipId: string, deltaSec: number) => {
    stopAllAudio(false);
    pushUndo();
    const maxDur = (track === 'original' ? originalMeta?.durationSec : englishMeta?.durationSec) ?? 0;
    updateTrackClips(track, (prev) =>
      prev.map((c) => {
        if (c.id !== clipId) return c;
        return {
          ...c,
          startSec: Number(Math.max(0, c.startSec - deltaSec).toFixed(3)),
          endSec: Number(Math.min(maxDur, c.endSec + deltaSec).toFixed(3)),
        };
      })
    );
  };

  const handleAddSilence = (track: TrackKind, clipId: string, addSec: number) => {
    stopAllAudio(false);
    pushUndo();
    updateTrackClips(track, (prev) =>
      prev.map((c) =>
        c.id === clipId
          ? { ...c, extraSilenceSec: Number((c.extraSilenceSec + addSec).toFixed(2)) }
          : c
      )
    );
  };

  const handleResetSilence = (track: TrackKind, clipId: string) => {
    stopAllAudio(false);
    pushUndo();
    updateTrackClips(track, (prev) =>
      prev.map((c) => (c.id === clipId ? { ...c, extraSilenceSec: 0 } : c))
    );
  };

  const handleToggleSlowDown = (track: TrackKind, clipId: string) => {
    stopAllAudio(false);
    pushUndo();
    updateTrackClips(track, (prev) =>
      prev.map((c) => (c.id === clipId ? { ...c, slowDown: !c.slowDown } : c))
    );
  };

  const handleTextChange = (pairIndex: number, field: 'original' | 'english', value: string) => {
    setPairTexts((prev) => {
      const next = syncPairTexts(prev, Math.max(pairIndex + 1, originalClips.length, englishClips.length));
      next[pairIndex] = { ...next[pairIndex], [field]: value };
      return next;
    });
  };

  const handleAutoTranscribe = async () => {
    setTranscribeError(null);
    setTranscribeBusy(true);
    pushUndo();
    try {
      if (originalAudioRef.current && originalClips.length > 0) {
        await transcribeClipsInBrowser(
          originalAudioRef.current,
          originalClips,
          language,
          (idx, text) => {
            setPairTexts((prev) => {
              const next = syncPairTexts(prev, Math.max(idx + 1, originalClips.length, englishClips.length));
              next[idx] = { ...next[idx], original: text };
              return next;
            });
          },
          setTranscribeProgress
        );
      }
      if (englishAudioRef.current && englishClips.length > 0) {
        await transcribeClipsInBrowser(
          englishAudioRef.current,
          englishClips,
          'en',
          (idx, text) => {
            setPairTexts((prev) => {
              const next = syncPairTexts(prev, Math.max(idx + 1, originalClips.length, englishClips.length));
              next[idx] = { ...next[idx], english: text };
              return next;
            });
          },
          setTranscribeProgress
        );
      }
    } catch (err) {
      setTranscribeError(err instanceof Error ? err.message : 'Auto transcription failed.');
    } finally {
      setTranscribeBusy(false);
    }
  };

  // Single-clip preview player (uses exact same extractClipSamples as WAV export)
  const handlePlaySingleClip = (track: TrackKind, clip: AudioClip) => {
    stopAllAudio(false);
    const sourceAudio = track === 'original' ? originalAudioRef.current : englishAudioRef.current;
    if (!sourceAudio) return;

    const ctx = ensureAudioCtx();
    const samples = extractClipSamples(sourceAudio.samples, sourceAudio.sampleRate, clip);
    const buf = ctx.createBuffer(1, samples.length, sourceAudio.sampleRate);
    buf.getChannelData(0).set(samples);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    activeSourceRef.current = src;
    setPlayingClipId(clip.id);

    const runId = playbackRunIdRef.current;
    src.onended = () => {
      if (playbackRunIdRef.current === runId) {
        setPlayingClipId(null);
        activeSourceRef.current = null;
      }
    };
    src.start(0);
  };

  // Full blend sequence player (exact same timeline & clip rendering as WAV export)
  const playFromSegmentIndex = useCallback(
    (startSegIdx: number) => {
      stopAllAudio(false);
      const segs = timelineRef.current.segments;
      if (segs.length === 0) return;
      const safeIdx = Math.max(0, Math.min(segs.length - 1, startSegIdx));

      setBlendPlaying(true);
      setBlendPaused(false);
      const runId = playbackRunIdRef.current;

      const tickClock = () => {
        if (playbackRunIdRef.current !== runId) return;
        const elapsed = (performance.now() - segStartWallRef.current) / 1000;
        setCurrentTimeSec(segTimelineStartRef.current + elapsed * segSpeedRef.current);
        rafRef.current = window.requestAnimationFrame(tickClock);
      };

      const stepSegment = (idx: number) => {
        if (playbackRunIdRef.current !== runId) return;
        const currentSegs = timelineRef.current.segments;

        if (idx >= currentSegs.length) {
          if (blendSettingsRef.current.repeatSentence && currentSegs.length > 0) {
            const lastPair = currentSegs[currentSegs.length - 1].pairIndex;
            const pairStartIdx = currentSegs.findIndex((s) => s.pairIndex === lastPair);
            stepSegment(pairStartIdx >= 0 ? pairStartIdx : 0);
            return;
          }
          stopAllAudio(true);
          return;
        }

        const seg = currentSegs[idx];
        resumeSegIdxRef.current = idx;
        setActivePairIndex(seg.pairIndex);
        segTimelineStartRef.current = seg.startSec;
        segStartWallRef.current = performance.now();
        const speed = Math.max(0.5, Math.min(2, blendSettingsRef.current.playbackSpeed));
        segSpeedRef.current = speed;
        setCurrentTimeSec(seg.startSec);

        const advance = () => {
          if (playbackRunIdRef.current !== runId) return;
          const nextSeg = currentSegs[idx + 1];
          if (
            blendSettingsRef.current.repeatSentence &&
            (!nextSeg || nextSeg.pairIndex !== seg.pairIndex)
          ) {
            const repeatIdx = currentSegs.findIndex((s) => s.pairIndex === seg.pairIndex);
            stepSegment(repeatIdx >= 0 ? repeatIdx : 0);
          } else {
            stepSegment(idx + 1);
          }
        };

        if (seg.kind === 'pause') {
          setPlayingClipId(null);
          const delayMs = Math.max(0, (seg.durationSec / speed) * 1000);
          pauseTimerRef.current = window.setTimeout(advance, delayMs);
          return;
        }

        const srcAudio = seg.track === 'original' ? originalAudioRef.current : englishAudioRef.current;
        if (!srcAudio || !seg.clip) {
          advance();
          return;
        }

        const ctx = ensureAudioCtx();
        const samples = extractClipSamples(srcAudio.samples, srcAudio.sampleRate, seg.clip);
        const buf = ctx.createBuffer(1, samples.length, srcAudio.sampleRate);
        buf.getChannelData(0).set(samples);

        const node = ctx.createBufferSource();
        node.buffer = buf;
        node.playbackRate.value = speed;
        node.connect(ctx.destination);
        activeSourceRef.current = node;
        setPlayingClipId(seg.clip.id);

        node.onended = () => {
          if (activeSourceRef.current === node) {
            activeSourceRef.current = null;
          }
          advance();
        };
        node.start(0);
      };

      rafRef.current = window.requestAnimationFrame(tickClock);
      stepSegment(safeIdx);
    },
    [ensureAudioCtx, stopAllAudio]
  );

  const handleBlendPlay = () => {
    if (blendPaused) {
      playFromSegmentIndex(resumeSegIdxRef.current);
    } else {
      const startIdx = timeline.segments.findIndex((s) => s.pairIndex === activePairIndex);
      playFromSegmentIndex(startIdx >= 0 ? startIdx : 0);
    }
  };

  const handleBlendPause = () => {
    stopAllAudio(false);
    setBlendPaused(true);
  };

  const handleBlendStop = () => {
    stopAllAudio(true);
  };

  const handleJumpToPair = (pairIdx: number) => {
    const safePair = Math.max(0, Math.min(Math.max(0, timeline.pairs.length - 1), pairIdx));
    setActivePairIndex(safePair);
    const segIdx = timeline.segments.findIndex((s) => s.pairIndex === safePair);
    if (segIdx >= 0) {
      resumeSegIdxRef.current = segIdx;
      setCurrentTimeSec(timeline.segments[segIdx].startSec);
    }
    if (blendPlaying) {
      playFromSegmentIndex(segIdx >= 0 ? segIdx : 0);
    }
  };

  const handleToggleSectionEnd = (pairIndex: number) => {
    pushUndo();
    setSectionEndIndices((prev) =>
      prev.includes(pairIndex)
        ? prev.filter((i) => i !== pairIndex)
        : [...prev, pairIndex].sort((a, b) => a - b)
    );
  };

  const handleApplyAutoSections = (everyN: number) => {
    pushUndo();
    const count = Math.max(originalClips.length, englishClips.length);
    setSectionEndIndices(buildDefaultSectionEnds(count, everyN));
  };

  const handleExportWav = async () => {
    const result = renderBlendToWav(
      originalAudioRef.current,
      englishAudioRef.current,
      originalClips,
      englishClips,
      blendSettings,
      sectionEndIndices
    );
    triggerDownload(result.blob, 'audio-blender-output.wav');
    return { sizeBytes: result.blob.size, durationSec: result.durationSec };
  };

  const handleExportTxt = () => {
    const txt = buildTranscriptTxt(timeline.pairs, pairTexts, language, blendSettings);
    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
    triggerDownload(blob, 'audio-blender-transcript.txt');
  };

  const goToStep = useCallback(
    (next: StepId) => {
      stopAllAudio(false);
      setStep(next);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [stopAllAudio]
  );

  const hasAnyAudio = Boolean(originalMeta || englishMeta);

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-[#111827]">
      <StepperHeader
        currentStep={step}
        onStepChange={goToStep}
        hasAnyAudio={hasAnyAudio}
        canUndo={undoStack.length > 0}
        onUndo={handleUndo}
      />

      <main className="flex-1">
        {step === 'upload' && (
          <UploadStep
            language={language}
            onLanguageChange={handleLanguageChange}
            originalMeta={originalMeta}
            englishMeta={englishMeta}
            originalError={originalError}
            englishError={englishError}
            originalLoading={originalLoading}
            englishLoading={englishLoading}
            onFileSelected={handleFileSelected}
            onRemoveTrack={handleRemoveTrack}
            onContinue={() => goToStep('edit')}
            onLoadAttachedPair={() => {
              void handleLoadAttachedPair();
            }}
            loadingAttached={loadingAttached}
            attachedError={attachedError}
          />
        )}

        {step === 'edit' && (
          <EditStep
            language={language}
            onLanguageChange={handleLanguageChange}
            originalMeta={originalMeta}
            englishMeta={englishMeta}
            originalClips={originalClips}
            englishClips={englishClips}
            pairTexts={pairTexts}
            silenceSettings={silenceSettings}
            onSilenceSettingsChange={setSilenceSettings}
            onResplit={handleResplit}
            selectedClip={selectedClip}
            playingClipId={playingClipId}
            onSelectClip={(track, id) => setSelectedClip({ track, id })}
            onPlayClip={handlePlaySingleClip}
            onStopPlayback={() => stopAllAudio(false)}
            onTrimStart={pushUndo}
            onTrimChange={handleTrimChange}
            onSplitClip={handleSplitClip}
            onMergeWithNext={handleMergeWithNext}
            onDeleteClip={handleDeleteClip}
            onMoveClip={handleMoveClip}
            onExtendClip={handleExtendClip}
            onAddSilence={handleAddSilence}
            onResetSilence={handleResetSilence}
            onToggleSlowDown={handleToggleSlowDown}
            onTextChange={handleTextChange}
            onAutoTranscribe={handleAutoTranscribe}
            transcribeBusy={transcribeBusy}
            transcribeProgress={transcribeProgress}
            transcribeError={transcribeError}
            onBack={() => goToStep('upload')}
            onContinue={() => goToStep('blend')}
          />
        )}

        {step === 'blend' && (
          <BlendStep
            language={language}
            originalClips={originalClips}
            englishClips={englishClips}
            pairTexts={pairTexts}
            settings={blendSettings}
            onSettingsChange={setBlendSettings}
            sectionEndIndices={sectionEndIndices}
            onToggleSectionEnd={handleToggleSectionEnd}
            onApplyAutoSections={handleApplyAutoSections}
            pairs={timeline.pairs}
            totalDurationSec={timeline.totalDurationSec}
            isPlaying={blendPlaying}
            isPaused={blendPaused}
            currentTimeSec={currentTimeSec}
            activePairIndex={activePairIndex}
            onPlay={handleBlendPlay}
            onPause={handleBlendPause}
            onStop={handleBlendStop}
            onPrev={() => handleJumpToPair(activePairIndex - 1)}
            onNext={() => handleJumpToPair(activePairIndex + 1)}
            onJumpToPair={handleJumpToPair}
            onExportWav={handleExportWav}
            onExportTxt={handleExportTxt}
            onBack={() => goToStep('edit')}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-500">
          <span>Audio Blender · Local browser audio processing</span>
          <span>No uploads, no API keys, no accounts</span>
        </div>
      </footer>
    </div>
  );
}
