import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Captions,
  Combine,
  Gauge,
  Languages,
  Play,
  Scissors,
  SlidersHorizontal,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import type {
  AudioClip,
  LanguageCode,
  PairText,
  SilenceSettings,
  TrackKind,
  TrackMeta,
} from '../types';
import { LANGUAGE_OPTIONS } from '../types';
import { formatTimestamp, getClipEffectiveDuration } from '../utils/audioLogic';
import { containsChinese, convertChineseToPinyin } from '../utils/textUtils';
import type { WhisperProgress } from '../utils/whisperService';
import { WaveformEditor } from './WaveformEditor';

interface EditStepProps {
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  originalMeta: TrackMeta | null;
  englishMeta: TrackMeta | null;
  originalClips: AudioClip[];
  englishClips: AudioClip[];
  pairTexts: PairText[];
  silenceSettings: SilenceSettings;
  onSilenceSettingsChange: (next: SilenceSettings) => void;
  onResplit: () => void;
  selectedClip: { track: TrackKind; id: string } | null;
  playingClipId: string | null;
  onSelectClip: (track: TrackKind, id: string) => void;
  onPlayClip: (track: TrackKind, clip: AudioClip) => void;
  onStopPlayback: () => void;
  onTrimStart: () => void;
  onTrimChange: (track: TrackKind, clipId: string, startSec: number, endSec: number) => void;
  onSplitClip: (track: TrackKind, clipId: string) => void;
  onMergeWithNext: (track: TrackKind, clipId: string) => void;
  onDeleteClip: (track: TrackKind, clipId: string) => void;
  onMoveClip: (track: TrackKind, clipId: string, direction: -1 | 1) => void;
  onExtendClip: (track: TrackKind, clipId: string, deltaSec: number) => void;
  onAddSilence: (track: TrackKind, clipId: string, addSec: number) => void;
  onResetSilence: (track: TrackKind, clipId: string) => void;
  onToggleSlowDown: (track: TrackKind, clipId: string) => void;
  onTextChange: (pairIndex: number, field: 'original' | 'english', value: string) => void;
  onAutoTranscribe: () => void;
  transcribeBusy: boolean;
  transcribeProgress: WhisperProgress | null;
  transcribeError: string | null;
  onBack: () => void;
  onContinue: () => void;
}

interface ClipCardProps {
  track: TrackKind;
  clip: AudioClip;
  index: number;
  total: number;
  maxDurationSec: number;
  isSelected: boolean;
  isPlaying: boolean;
  onSelect: () => void;
  onPlay: () => void;
  onStop: () => void;
  onSplit: () => void;
  onMerge: () => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onExtend: (deltaSec: number) => void;
  onAddSilence: (addSec: number) => void;
  onResetSilence: () => void;
  onToggleSlowDown: () => void;
  onTrimStart: () => void;
  onTrimChange: (startSec: number, endSec: number) => void;
}

function ClipCard({
  track,
  clip,
  index,
  total,
  maxDurationSec,
  isSelected,
  isPlaying,
  onSelect,
  onPlay,
  onStop,
  onSplit,
  onMerge,
  onDelete,
  onMoveUp,
  onMoveDown,
  onExtend,
  onAddSilence,
  onResetSilence,
  onToggleSlowDown,
  onTrimStart,
  onTrimChange,
}: ClipCardProps) {
  const [showLengthen, setShowLengthen] = useState(false);
  const label = track === 'original' ? 'Original' : 'English';
  const accentText = track === 'original' ? 'text-teal-800' : 'text-amber-800';
  const activeRing = isSelected
    ? track === 'original'
      ? 'border-teal-600 bg-teal-50/30'
      : 'border-amber-600 bg-amber-50/30'
    : 'border-slate-200 bg-white';
  const rawDur = Math.max(0, clip.endSec - clip.startSec);
  const effectiveDur = getClipEffectiveDuration(clip);

  return (
    <div
      onClick={onSelect}
      className={`rounded-lg border p-3.5 flex flex-col gap-3 transition-colors ${activeRing}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span className={`font-semibold ${accentText}`}>
              {label} #{index + 1}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {formatTimestamp(clip.startSec)} – {formatTimestamp(clip.endSec)}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
            Length: {effectiveDur.toFixed(2)}s
            {clip.slowDown ? ` (0.75x from ${rawDur.toFixed(2)}s)` : ''}
            {clip.extraSilenceSec > 0 ? ` (+${clip.extraSilenceSec.toFixed(1)}s silence)` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (isPlaying) onStop();
            else onPlay();
          }}
          aria-label={isPlaying ? `Stop ${label} clip ${index + 1}` : `Play ${label} clip ${index + 1}`}
          className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg text-sm font-medium transition-colors shrink-0 ${
            isPlaying
              ? 'bg-slate-900 text-white'
              : track === 'original'
              ? 'bg-teal-700 hover:bg-teal-800 text-white'
              : 'bg-amber-700 hover:bg-amber-800 text-white'
          }`}
        >
          {isPlaying ? (
            <>
              <Square className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Stop</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Play</span>
            </>
          )}
        </button>
      </div>

      {/* Primary clip edit actions */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSplit();
          }}
          aria-label={`Split ${label} clip ${index + 1}`}
          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50"
        >
          <Scissors className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Split</span>
        </button>

        <button
          type="button"
          disabled={index >= total - 1}
          onClick={(e) => {
            e.stopPropagation();
            onMerge();
          }}
          aria-label={`Merge ${label} clip ${index + 1} with next`}
          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Combine className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Merge next</span>
        </button>

        <button
          type="button"
          aria-expanded={showLengthen}
          onClick={(e) => {
            e.stopPropagation();
            setShowLengthen((v) => !v);
          }}
          aria-label={`Lengthen or trim ${label} clip ${index + 1}`}
          className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border text-xs font-medium transition-colors ${
            showLengthen || clip.slowDown || clip.extraSilenceSec > 0
              ? 'border-slate-900 bg-slate-900 text-white'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Lengthen / Trim</span>
        </button>

        <button
          type="button"
          disabled={index === 0}
          onClick={(e) => {
            e.stopPropagation();
            onMoveUp();
          }}
          aria-label={`Move ${label} clip ${index + 1} up`}
          className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <ArrowUp className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          disabled={index >= total - 1}
          onClick={(e) => {
            e.stopPropagation();
            onMoveDown();
          }}
          aria-label={`Move ${label} clip ${index + 1} down`}
          className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <ArrowDown className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          aria-label={`Delete ${label} clip ${index + 1}`}
          className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 bg-white text-red-700 hover:bg-red-50 ml-auto"
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Lengthen & fine trim options */}
      {showLengthen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="pt-3 border-t border-slate-200 flex flex-col gap-3 text-xs"
        >
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onExtend(0.25)}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-slate-800 font-medium hover:bg-slate-50 whitespace-nowrap"
            >
              <span>Extend ±0.25s</span>
            </button>

            <button
              type="button"
              onClick={() => onAddSilence(0.5)}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-slate-800 font-medium hover:bg-slate-50 whitespace-nowrap"
            >
              <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>+0.5s silence</span>
            </button>

            <button
              type="button"
              aria-pressed={clip.slowDown}
              onClick={onToggleSlowDown}
              className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border font-medium transition-colors whitespace-nowrap ${
                clip.slowDown
                  ? 'border-teal-700 bg-teal-700 text-white'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              <Gauge className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{clip.slowDown ? '0.75x (On)' : 'Slow down 0.75x'}</span>
            </button>

            {clip.extraSilenceSec > 0 && (
              <button
                type="button"
                onClick={onResetSilence}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border border-slate-200 bg-slate-100 text-slate-700 font-medium hover:bg-slate-200 whitespace-nowrap"
              >
                <span>Clear silence</span>
              </button>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            Slow down 0.75x keeps pitch unchanged in both preview playback and WAV export.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-slate-600">
              <span>Start time (sec)</span>
              <input
                type="number"
                step="0.05"
                min="0"
                max={Math.max(0, clip.endSec - 0.08)}
                value={Number(clip.startSec.toFixed(2))}
                onFocus={onTrimStart}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!Number.isFinite(val)) return;
                  const next = Math.max(0, Math.min(clip.endSec - 0.08, val));
                  onTrimChange(Number(next.toFixed(3)), clip.endSec);
                }}
                className="min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1 text-slate-600">
              <span>End time (sec)</span>
              <input
                type="number"
                step="0.05"
                min={clip.startSec + 0.08}
                max={maxDurationSec}
                value={Number(clip.endSec.toFixed(2))}
                onFocus={onTrimStart}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!Number.isFinite(val)) return;
                  const next = Math.min(maxDurationSec, Math.max(clip.startSec + 0.08, val));
                  onTrimChange(clip.startSec, Number(next.toFixed(3)));
                }}
                className="min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono tabular-nums"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}

export function EditStep({
  language,
  onLanguageChange,
  originalMeta,
  englishMeta,
  originalClips,
  englishClips,
  pairTexts,
  silenceSettings,
  onSilenceSettingsChange,
  onResplit,
  selectedClip,
  playingClipId,
  onSelectClip,
  onPlayClip,
  onStopPlayback,
  onTrimStart,
  onTrimChange,
  onSplitClip,
  onMergeWithNext,
  onDeleteClip,
  onMoveClip,
  onExtendClip,
  onAddSilence,
  onResetSilence,
  onToggleSlowDown,
  onTextChange,
  onAutoTranscribe,
  transcribeBusy,
  transcribeProgress,
  transcribeError,
  onBack,
  onContinue,
}: EditStepProps) {
  const [showTranscribeNotice, setShowTranscribeNotice] = useState(false);
  const [composingPairs, setComposingPairs] = useState<Record<number, boolean>>({});
  const pairCount = Math.max(originalClips.length, englishClips.length);
  const hasMismatch = originalMeta && englishMeta && originalClips.length !== englishClips.length;
  const langOption = LANGUAGE_OPTIONS.find((l) => l.code === language);
  const isChinese = language === 'zh';
  const isRtl = Boolean(langOption?.rtl);

  const handleOriginalTextBlurOrConvert = (pairIdx: number, raw: string) => {
    if (isChinese && containsChinese(raw)) {
      onTextChange(pairIdx, 'original', convertChineseToPinyin(raw));
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6">
      {/* Top toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900">
            Edit and pair sentences
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Adjust silence splitting, trim clips on the waveforms, reorder or merge sentences, and add optional text.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Upload</span>
          </button>
          <button
            type="button"
            onClick={onContinue}
            disabled={pairCount === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium disabled:opacity-40"
          >
            <span>Continue to Blend</span>
            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Silence splitting & language controls */}
      <section
        aria-label="Silence detection settings"
        className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 items-end"
      >
        <div className="flex flex-col gap-2">
          <div className="flex justify-between text-sm">
            <label htmlFor="sensitivity-slider" className="font-medium text-slate-900">
              Silence sensitivity
            </label>
            <span className="font-mono tabular-nums text-slate-600">
              {silenceSettings.sensitivityDb} dB
            </span>
          </div>
          <input
            id="sensitivity-slider"
            type="range"
            min={-50}
            max={-10}
            step={1}
            value={silenceSettings.sensitivityDb}
            onChange={(e) =>
              onSilenceSettingsChange({ ...silenceSettings, sensitivityDb: Number(e.target.value) })
            }
            className="w-full min-h-[32px]"
          />
          <p className="text-xs text-slate-500">Lower catches quieter speech; higher splits more.</p>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex justify-between text-sm">
            <label htmlFor="pause-slider" className="font-medium text-slate-900">
              Minimum pause length
            </label>
            <span className="font-mono tabular-nums text-slate-600">
              {(silenceSettings.minPauseMs / 1000).toFixed(2)}s
            </span>
          </div>
          <input
            id="pause-slider"
            type="range"
            min={150}
            max={1500}
            step={50}
            value={silenceSettings.minPauseMs}
            onChange={(e) =>
              onSilenceSettingsChange({ ...silenceSettings, minPauseMs: Number(e.target.value) })
            }
            className="w-full min-h-[32px]"
          />
          <p className="text-xs text-slate-500">Shortest pause treated as a sentence break.</p>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="edit-language-select" className="text-sm font-medium text-slate-900">
            Original language
          </label>
          <select
            id="edit-language-select"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value as LanguageCode)}
            className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onResplit}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium whitespace-nowrap"
          >
            <Scissors className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Re-split both</span>
          </button>
          <button
            type="button"
            disabled={transcribeBusy || pairCount === 0}
            onClick={() => setShowTranscribeNotice((v) => !v)}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 min-h-[44px] rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <Captions className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Auto transcribe</span>
          </button>
        </div>
      </section>

      {/* Optional Whisper notice & action */}
      {(showTranscribeNotice || transcribeBusy || transcribeProgress || transcribeError) && (
        <section
          aria-label="Auto transcribe options"
          className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col gap-3 text-sm text-amber-950"
        >
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex items-start gap-2.5 max-w-3xl">
              <Languages className="w-5 h-5 shrink-0 mt-0.5 text-amber-800" aria-hidden="true" />
              <p>
                <strong>Optional browser transcription (Whisper-tiny):</strong> First use downloads an open-source speech model (about 40–75 MB) into your browser. Audio never leaves your device. Automatically generated text often needs checking and manual fixes{isChinese ? ' (Chinese is converted to pinyin only via pinyin-pro)' : ''}. If this fails, the rest of the app still works normally.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={transcribeBusy}
                onClick={onAutoTranscribe}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] rounded-lg bg-amber-800 hover:bg-amber-900 text-white font-medium disabled:opacity-50 whitespace-nowrap"
              >
                <span>{transcribeBusy ? 'Transcribing...' : 'Start Auto transcribe'}</span>
              </button>
              {!transcribeBusy && (
                <button
                  type="button"
                  onClick={() => setShowTranscribeNotice(false)}
                  className="px-3 py-2 min-h-[44px] rounded-lg border border-amber-300 bg-white text-amber-900 font-medium hover:bg-amber-100"
                >
                  Hide
                </button>
              )}
            </div>
          </div>

          {transcribeProgress && (
            <div className="flex flex-col gap-1.5">
              <p className="text-xs font-medium text-amber-900">{transcribeProgress.message}</p>
              {typeof transcribeProgress.progress === 'number' && (
                <div className="w-full h-2 bg-amber-200/80 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-700 transition-all"
                    style={{ width: `${Math.max(4, transcribeProgress.progress)}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {transcribeError && (
            <p role="alert" className="text-sm font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg p-3">
              {transcribeError}
            </p>
          )}
        </section>
      )}

      {/* Mismatch warning */}
      {hasMismatch && (
        <div
          role="alert"
          data-testid="mismatch-warning"
          className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex items-start gap-3 text-amber-950"
        >
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-sm">
            <p className="font-semibold">
              Different number of sentences: {originalClips.length} original vs {englishClips.length} English
            </p>
            <p className="text-amber-900 mt-0.5">
              Adjust sensitivity or minimum pause length above, or split, merge, or delete clips below until both sides match.
            </p>
          </div>
        </div>
      )}

      {/* Side-by-side waveforms */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {originalMeta ? (
          <WaveformEditor
            track="original"
            title={`Original language (${originalMeta.name})`}
            peaks={originalMeta.peaks}
            durationSec={originalMeta.durationSec}
            clips={originalClips}
            selectedClipId={selectedClip?.track === 'original' ? selectedClip.id : null}
            activeClipId={playingClipId}
            onSelectClip={(id) => onSelectClip('original', id)}
            onTrimStart={onTrimStart}
            onTrimChange={(id, s, e) => onTrimChange('original', id, s, e)}
            onPlayClip={(clip) => onPlayClip('original', clip)}
          />
        ) : (
          <div className="bg-white border border-dashed border-slate-300 rounded-xl p-6 flex items-center justify-center text-sm text-slate-500">
            No Original language audio uploaded yet.
          </div>
        )}

        {englishMeta ? (
          <WaveformEditor
            track="english"
            title={`English (${englishMeta.name})`}
            peaks={englishMeta.peaks}
            durationSec={englishMeta.durationSec}
            clips={englishClips}
            selectedClipId={selectedClip?.track === 'english' ? selectedClip.id : null}
            activeClipId={playingClipId}
            onSelectClip={(id) => onSelectClip('english', id)}
            onTrimStart={onTrimStart}
            onTrimChange={(id, s, e) => onTrimChange('english', id, s, e)}
            onPlayClip={(clip) => onPlayClip('english', clip)}
          />
        ) : (
          <div className="bg-white border border-dashed border-slate-300 rounded-xl p-6 flex items-center justify-center text-sm text-slate-500">
            No English audio uploaded yet.
          </div>
        )}
      </div>

      {/* Paired sentence lists */}
      <section aria-label="Paired sentences" className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-display font-semibold text-slate-900">
            Sentence pairs ({pairCount})
          </h2>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            Original: {originalClips.length} · English: {englishClips.length}
          </p>
        </div>

        {pairCount === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-600 text-sm">
            No sentence clips yet. Upload audio files or adjust silence settings and click Re-split both.
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {Array.from({ length: pairCount }).map((_, idx) => {
              const origClip = originalClips[idx] ?? null;
              const engClip = englishClips[idx] ?? null;
              const text = pairTexts[idx] ?? { original: '', english: '' };
              const hasRawChinese = isChinese && containsChinese(text.original);

              return (
                <article
                  key={`pair-${idx}`}
                  data-testid={`pair-row-${idx}`}
                  className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col gap-4"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <h3 className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
                      Pair {idx + 1}
                    </h3>
                    {(!origClip || !engClip) && (
                      <span className="text-xs font-medium text-amber-800">
                        {!origClip ? 'Missing Original clip' : 'Missing English clip'}
                      </span>
                    )}
                  </div>

                  {/* Two side-by-side clip controls */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div>
                      {origClip ? (
                        <ClipCard
                          track="original"
                          clip={origClip}
                          index={idx}
                          total={originalClips.length}
                          maxDurationSec={originalMeta?.durationSec ?? origClip.endSec}
                          isSelected={selectedClip?.track === 'original' && selectedClip.id === origClip.id}
                          isPlaying={playingClipId === origClip.id}
                          onSelect={() => onSelectClip('original', origClip.id)}
                          onPlay={() => onPlayClip('original', origClip)}
                          onStop={onStopPlayback}
                          onSplit={() => onSplitClip('original', origClip.id)}
                          onMerge={() => onMergeWithNext('original', origClip.id)}
                          onDelete={() => onDeleteClip('original', origClip.id)}
                          onMoveUp={() => onMoveClip('original', origClip.id, -1)}
                          onMoveDown={() => onMoveClip('original', origClip.id, 1)}
                          onExtend={(d) => onExtendClip('original', origClip.id, d)}
                          onAddSilence={(s) => onAddSilence('original', origClip.id, s)}
                          onResetSilence={() => onResetSilence('original', origClip.id)}
                          onToggleSlowDown={() => onToggleSlowDown('original', origClip.id)}
                          onTrimStart={onTrimStart}
                          onTrimChange={(s, e) => onTrimChange('original', origClip.id, s, e)}
                        />
                      ) : (
                        <div className="h-full min-h-[100px] rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 flex items-center justify-center text-xs text-slate-500">
                          No matching Original clip at position {idx + 1}.
                        </div>
                      )}
                    </div>

                    <div>
                      {engClip ? (
                        <ClipCard
                          track="english"
                          clip={engClip}
                          index={idx}
                          total={englishClips.length}
                          maxDurationSec={englishMeta?.durationSec ?? engClip.endSec}
                          isSelected={selectedClip?.track === 'english' && selectedClip.id === engClip.id}
                          isPlaying={playingClipId === engClip.id}
                          onSelect={() => onSelectClip('english', engClip.id)}
                          onPlay={() => onPlayClip('english', engClip)}
                          onStop={onStopPlayback}
                          onSplit={() => onSplitClip('english', engClip.id)}
                          onMerge={() => onMergeWithNext('english', engClip.id)}
                          onDelete={() => onDeleteClip('english', engClip.id)}
                          onMoveUp={() => onMoveClip('english', engClip.id, -1)}
                          onMoveDown={() => onMoveClip('english', engClip.id, 1)}
                          onExtend={(d) => onExtendClip('english', engClip.id, d)}
                          onAddSilence={(s) => onAddSilence('english', engClip.id, s)}
                          onResetSilence={() => onResetSilence('english', engClip.id)}
                          onToggleSlowDown={() => onToggleSlowDown('english', engClip.id)}
                          onTrimStart={onTrimStart}
                          onTrimChange={(s, e) => onTrimChange('english', engClip.id, s, e)}
                        />
                      ) : (
                        <div className="h-full min-h-[100px] rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 flex items-center justify-center text-xs text-slate-500">
                          No matching English clip at position {idx + 1}.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Editable text fields (English appears once) */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`pair-orig-text-${idx}`}
                          className="text-xs font-medium text-teal-800"
                        >
                          {isChinese ? 'Chinese (pinyin only)' : `${langOption?.label ?? 'Original'} text`}
                        </label>
                        {hasRawChinese && !composingPairs[idx] && (
                          <button
                            type="button"
                            onClick={() => handleOriginalTextBlurOrConvert(idx, text.original)}
                            className="text-xs font-medium text-teal-700 hover:underline"
                          >
                            Convert to pinyin
                          </button>
                        )}
                      </div>
                      <input
                        id={`pair-orig-text-${idx}`}
                        type="text"
                        dir={isRtl ? 'rtl' : 'ltr'}
                        value={isChinese && !composingPairs[idx] && containsChinese(text.original) ? convertChineseToPinyin(text.original) : text.original}
                        placeholder={
                          isChinese
                            ? 'Type pinyin or paste Chinese characters (auto-converts)'
                            : `Type or paste ${langOption?.label ?? 'original'} sentence...`
                        }
                        onCompositionStart={() =>
                          setComposingPairs((prev) => ({ ...prev, [idx]: true }))
                        }
                        onCompositionEnd={(e) => {
                          setComposingPairs((prev) => ({ ...prev, [idx]: false }));
                          const val = e.currentTarget.value;
                          onTextChange(idx, 'original', isChinese ? convertChineseToPinyin(val) : val);
                        }}
                        onPaste={(e) => {
                          if (!isChinese) return;
                          const pasted = e.clipboardData.getData('text');
                          if (containsChinese(pasted)) {
                            e.preventDefault();
                            onTextChange(idx, 'original', convertChineseToPinyin(pasted));
                          }
                        }}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (isChinese && !composingPairs[idx] && containsChinese(val)) {
                            onTextChange(idx, 'original', convertChineseToPinyin(val));
                          } else {
                            onTextChange(idx, 'original', val);
                          }
                        }}
                        onBlur={(e) => handleOriginalTextBlurOrConvert(idx, e.target.value)}
                        className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm focus:border-teal-600"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor={`pair-eng-text-${idx}`}
                        className="text-xs font-medium text-amber-800"
                      >
                        English text
                      </label>
                      <input
                        id={`pair-eng-text-${idx}`}
                        type="text"
                        value={text.english}
                        placeholder="Type or paste English sentence..."
                        onChange={(e) => onTextChange(idx, 'english', e.target.value)}
                        className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm focus:border-amber-600"
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <div className="flex flex-wrap justify-between items-center gap-4 pt-4 border-t border-slate-200">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-5 py-3 min-h-[48px] rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Back to Upload</span>
        </button>
        <button
          type="button"
          disabled={pairCount === 0}
          onClick={onContinue}
          className="inline-flex items-center gap-2 px-6 py-3 min-h-[48px] rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-base font-medium disabled:opacity-40"
        >
          <span>Continue to Blend and Download</span>
          <ArrowRight className="w-5 h-5 shrink-0" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
