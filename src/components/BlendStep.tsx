import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  FileText,
  Flag,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Square,
} from 'lucide-react';
import type {
  AudioClip,
  BlendSettings,
  BlendedPairInfo,
  LanguageCode,
  PairText,
} from '../types';
import { formatTimestamp, getClipEffectiveDuration } from '../utils/audioLogic';
import { sanitizeOriginalDisplay } from '../utils/textUtils';
import { formatBytes } from '../utils/audioBrowser';

interface BlendStepProps {
  language: LanguageCode;
  originalClips: AudioClip[];
  englishClips: AudioClip[];
  pairTexts: PairText[];
  settings: BlendSettings;
  onSettingsChange: (next: BlendSettings) => void;
  sectionEndIndices: number[];
  onToggleSectionEnd: (pairIndex: number) => void;
  onApplyAutoSections: (everyN: number) => void;
  pairs: BlendedPairInfo[];
  totalDurationSec: number;
  isPlaying: boolean;
  isPaused: boolean;
  currentTimeSec: number;
  activePairIndex: number;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onPrev: () => void;
  onNext: () => void;
  onJumpToPair: (pairIndex: number) => void;
  onExportWav: () => Promise<{ sizeBytes: number; durationSec: number } | null>;
  onExportTxt: () => void;
  onBack: () => void;
}

const SPEED_OPTIONS = [0.75, 0.9, 1, 1.25, 1.5];

export function BlendStep({
  language,
  originalClips,
  englishClips,
  pairTexts,
  settings,
  onSettingsChange,
  sectionEndIndices,
  onToggleSectionEnd,
  onApplyAutoSections,
  pairs,
  totalDurationSec,
  isPlaying,
  isPaused,
  currentTimeSec,
  activePairIndex,
  onPlay,
  onPause,
  onStop,
  onPrev,
  onNext,
  onJumpToPair,
  onExportWav,
  onExportTxt,
  onBack,
}: BlendStepProps) {
  const [exportingWav, setExportingWav] = useState(false);
  const [lastExportInfo, setLastExportInfo] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const hasMismatch = originalClips.length !== englishClips.length && originalClips.length > 0 && englishClips.length > 0;
  const isChinese = language === 'zh';

  const handleWavClick = async () => {
    setExportError(null);
    setExportingWav(true);
    try {
      const info = await onExportWav();
      if (info) {
        setLastExportInfo(`Saved WAV (${formatTimestamp(info.durationSec)} · ${formatBytes(info.sizeBytes)})`);
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Could not export WAV file.');
    } finally {
      setExportingWav(false);
    }
  };

  const progressPct = totalDurationSec > 0 ? Math.min(100, (currentTimeSec / totalDurationSec) * 100) : 0;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900">
            Blend and download
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Preview the exact interleaved sequence, adjust pauses and section breaks, then export WAV and TXT.
          </p>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 self-start sm:self-auto"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Back to Edit</span>
        </button>
      </div>

      {hasMismatch && (
        <div role="alert" className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex items-start gap-3 text-amber-950 text-sm">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            <strong>Note:</strong> Original has {originalClips.length} clips and English has {englishClips.length}. Unpaired clips will play on their own.
          </p>
        </div>
      )}

      {/* Blend Settings */}
      <section
        aria-label="Blend settings"
        className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 items-end"
      >
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium text-slate-900">Sentence order</span>
          <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg gap-1" role="group" aria-label="Sentence order">
            <button
              type="button"
              aria-pressed={!settings.englishFirst}
              onClick={() => onSettingsChange({ ...settings, englishFirst: false })}
              className={`min-h-[40px] px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                !settings.englishFirst ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Original first
            </button>
            <button
              type="button"
              aria-pressed={settings.englishFirst}
              onClick={() => onSettingsChange({ ...settings, englishFirst: true })}
              className={`min-h-[40px] px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                settings.englishFirst ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              English first
            </button>
          </div>
        </div>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-slate-900">Pause between sentences (s)</span>
          <input
            type="number"
            min="0"
            max="30"
            step="0.5"
            value={settings.sentencePauseSec}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              onSettingsChange({ ...settings, sentencePauseSec: Number.isFinite(val) ? Math.max(0, Math.min(30, val)) : 0 });
            }}
            className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono tabular-nums text-sm"
          />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-slate-900">Pause between sections (s)</span>
          <input
            type="number"
            min="0"
            max="60"
            step="0.5"
            value={settings.sectionPauseSec}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              onSettingsChange({ ...settings, sectionPauseSec: Number.isFinite(val) ? Math.max(0, Math.min(60, val)) : 0 });
            }}
            className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono tabular-nums text-sm"
          />
        </label>

        <div className="flex flex-col gap-2">
          <label htmlFor="auto-section-every" className="text-sm font-medium text-slate-900">
            Section end every N pairs
          </label>
          <div className="flex gap-2">
            <input
              id="auto-section-every"
              type="number"
              min="1"
              max="50"
              value={settings.autoSectionEvery}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                onSettingsChange({ ...settings, autoSectionEvery: Number.isFinite(val) ? Math.max(1, Math.min(50, val)) : 5 });
              }}
              className="w-20 min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono tabular-nums text-sm"
            />
            <button
              type="button"
              onClick={() => onApplyAutoSections(settings.autoSectionEvery)}
              className="flex-1 min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium whitespace-nowrap"
            >
              Apply
            </button>
          </div>
        </div>
      </section>

      {/* Playback Deck + Download */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <section
          aria-label="Playback controls"
          className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-5"
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {pairs.length > 0 ? `Pair ${Math.min(activePairIndex + 1, pairs.length)} of ${pairs.length}` : 'Nothing to play'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="whitespace-nowrap">
                  {formatTimestamp(currentTimeSec)} / {formatTimestamp(totalDurationSec)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">
                  {settings.englishFirst ? 'English → Original' : 'Original → English'}
                </span>
                {isPaused && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">Paused</span>
                  </>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="speed-select" className="text-xs font-medium text-slate-600 whitespace-nowrap">
                Speed
              </label>
              <select
                id="speed-select"
                value={settings.playbackSpeed}
                onChange={(e) => onSettingsChange({ ...settings, playbackSpeed: Number(e.target.value) })}
                className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm font-mono tabular-nums"
              >
                {SPEED_OPTIONS.map((spd) => (
                  <option key={spd} value={spd}>
                    {spd}x
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Visual progress bar */}
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden" aria-hidden="true">
            <div
              className={`h-full bg-teal-700 ${isPlaying ? 'transition-[width] duration-75' : ''}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Transport buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={pairs.length === 0}
              onClick={onPrev}
              aria-label="Previous pair"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[48px] rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 disabled:opacity-40"
            >
              <SkipBack className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Previous</span>
            </button>

            <button
              type="button"
              disabled={pairs.length === 0}
              onClick={isPlaying ? onPause : onPlay}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 min-h-[48px] rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-base font-medium disabled:opacity-40 min-w-[126px]"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>{isPaused ? 'Resume' : 'Play'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!isPlaying && !isPaused && currentTimeSec === 0}
              onClick={onStop}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[48px] rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 disabled:opacity-40"
            >
              <Square className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Stop</span>
            </button>

            <button
              type="button"
              disabled={pairs.length === 0}
              onClick={onNext}
              aria-label="Next pair"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[48px] rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 disabled:opacity-40"
            >
              <span>Next</span>
              <SkipForward className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-pressed={settings.repeatSentence}
              onClick={() => onSettingsChange({ ...settings, repeatSentence: !settings.repeatSentence })}
              className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[48px] rounded-lg border text-sm font-medium transition-colors sm:ml-auto ${
                settings.repeatSentence
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Repeat className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Repeat</span>
            </button>
          </div>
        </section>

        {/* Export panel */}
        <section
          aria-label="Download files"
          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">Export</h2>
            <p className="text-sm text-slate-600 mt-1">
              Total length:{' '}
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {formatTimestamp(totalDurationSec)}
              </span>
            </p>
            <p className="text-xs text-slate-500 mt-1">
              WAV export uses the exact same order, 0.75x stretches, extra silence, and section pauses as playback.
            </p>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              disabled={pairs.length === 0 || exportingWav}
              onClick={handleWavClick}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[48px] rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium disabled:opacity-40"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{exportingWav ? 'Rendering WAV...' : 'Download WAV'}</span>
            </button>

            <button
              type="button"
              disabled={pairs.length === 0}
              onClick={onExportTxt}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[48px] rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium disabled:opacity-40"
            >
              <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Download TXT transcript</span>
            </button>

            {lastExportInfo && (
              <p className="text-xs text-teal-800 font-medium">{lastExportInfo}</p>
            )}
            {exportError && (
              <p role="alert" className="text-xs text-red-700 font-medium">{exportError}</p>
            )}
          </div>
        </section>
      </div>

      {/* Interactive blended sequence list */}
      <section aria-label="Blended sentence sequence" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-display font-semibold text-slate-900">
            Sequence ({pairs.length} {pairs.length === 1 ? 'pair' : 'pairs'})
          </h2>
          <span className="text-xs text-slate-500">
            {sectionEndIndices.length} section {sectionEndIndices.length === 1 ? 'break' : 'breaks'} ({settings.sectionPauseSec}s pause)
          </span>
        </div>

        <div className="flex flex-col gap-2.5">
          {pairs.map((pair) => {
            const isActive = pair.pairIndex === activePairIndex;
            const isLast = pair.pairIndex === pairs.length - 1;
            const text = pairTexts[pair.pairIndex] ?? { original: '', english: '' };
            const origText = sanitizeOriginalDisplay(text.original.trim(), language);
            const engText = text.english.trim();
            const firstLabel = settings.englishFirst ? 'English' : isChinese ? 'Chinese (pinyin)' : 'Original';
            const secondLabel = settings.englishFirst ? (isChinese ? 'Chinese (pinyin)' : 'Original') : 'English';
            const firstClip = settings.englishFirst ? pair.englishClip : pair.originalClip;
            const secondClip = settings.englishFirst ? pair.originalClip : pair.englishClip;

            return (
              <div key={`blend-pair-${pair.pairIndex}`} className="flex flex-col gap-2">
                <div
                  data-testid={`blend-row-${pair.pairIndex}`}
                  data-active={isActive ? 'true' : 'false'}
                  className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isActive
                      ? 'border-teal-700 bg-teal-50/70'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onJumpToPair(pair.pairIndex)}
                    className="text-left flex-1 min-w-0 flex flex-col gap-1.5"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className={`font-mono font-semibold tabular-nums ${isActive ? 'text-teal-800' : 'text-slate-900'}`}>
                        [{formatTimestamp(pair.startSec)}] Pair {pair.pairIndex + 1}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-slate-600 font-mono tabular-nums">
                        {firstClip ? `${firstLabel} ${getClipEffectiveDuration(firstClip).toFixed(1)}s` : `${firstLabel} missing`}
                        {firstClip && secondClip ? ` → ${settings.sentencePauseSec}s pause → ` : ' '}
                        {secondClip ? `${secondLabel} ${getClipEffectiveDuration(secondClip).toFixed(1)}s` : `${secondLabel} missing`}
                      </span>
                    </div>

                    {(origText || engText) && (
                      <div className="text-sm text-slate-800 flex flex-col gap-0.5">
                        {settings.englishFirst ? (
                          <>
                            {engText && <p><span className="text-amber-800 font-medium">English:</span> {engText}</p>}
                            {origText && <p><span className="text-teal-800 font-medium">{isChinese ? 'Pinyin:' : 'Original:'}</span> {origText}</p>}
                          </>
                        ) : (
                          <>
                            {origText && <p><span className="text-teal-800 font-medium">{isChinese ? 'Pinyin:' : 'Original:'}</span> {origText}</p>}
                            {engText && <p><span className="text-amber-800 font-medium">English:</span> {engText}</p>}
                          </>
                        )}
                      </div>
                    )}
                  </button>

                  {!isLast && (
                    <button
                      type="button"
                      aria-pressed={pair.isSectionEnd}
                      onClick={() => onToggleSectionEnd(pair.pairIndex)}
                      className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        pair.isSectionEnd
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Flag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{pair.isSectionEnd ? `Section end (${settings.sectionPauseSec}s)` : 'Mark section end'}</span>
                    </button>
                  )}
                </div>

                {!isLast && (
                  <p className={`text-xs font-mono tabular-nums px-2 ${pair.isSectionEnd ? 'text-slate-900 font-semibold' : 'text-slate-400'}`}>
                    {pair.isSectionEnd
                      ? `— Section break: ${settings.sectionPauseSec}s silence (replaces ${settings.sentencePauseSec}s pause) —`
                      : `${settings.sentencePauseSec}s silence`}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
