import { useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Download, FileAudio, FileText, Play, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { ATTACHED_PROJECT } from '../data/attachedProject';
import type { LanguageCode, TrackKind, TrackMeta } from '../types';
import { LANGUAGE_OPTIONS } from '../types';
import { formatTimestamp } from '../utils/audioLogic';
import { formatBytes } from '../utils/audioBrowser';

interface UploadStepProps {
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  originalMeta: TrackMeta | null;
  englishMeta: TrackMeta | null;
  originalError: string | null;
  englishError: string | null;
  originalLoading: boolean;
  englishLoading: boolean;
  onFileSelected: (track: TrackKind, file: File) => void;
  onRemoveTrack: (track: TrackKind) => void;
  onContinue: () => void;
  onLoadAttachedPair: () => void;
  loadingAttached: boolean;
  attachedError: string | null;
}

interface DropBoxProps {
  track: TrackKind;
  title: string;
  accentClass: string;
  barColor: string;
  meta: TrackMeta | null;
  error: string | null;
  loading: boolean;
  onFileSelected: (file: File) => void;
  onRemove: () => void;
}

function UploadDropBox({
  track,
  title,
  accentClass,
  barColor,
  meta,
  error,
  loading,
  onFileSelected,
  onRemove,
}: DropBoxProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onFileSelected(files[0]);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <section
      aria-label={title}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
      className={`rounded-xl bg-white border transition-colors p-6 flex flex-col gap-5 ${
        dragging ? 'border-teal-600 bg-teal-50/40' : 'border-slate-200'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-semibold text-slate-900">{title}</h2>
          <p className="text-sm text-slate-600 mt-1">
            MP3, WAV, M4A, MP4, or OGG (where your browser can decode them).
          </p>
        </div>
        <span className={`text-xs font-medium whitespace-nowrap shrink-0 ${accentClass}`}>
          {track === 'original' ? 'Track 1' : 'Track 2'}
        </span>
      </div>

      <input
        ref={inputRef}
        id={`upload-${track}`}
        type="file"
        accept=".mp3,.wav,.m4a,.mp4,.ogg,audio/*,video/mp4"
        aria-label={`Upload ${title} audio file`}
        onChange={(e) => handleFiles(e.target.files)}
        className="sr-only"
      />

      {meta ? (
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
            <FileAudio className={`w-6 h-6 mt-0.5 shrink-0 ${accentClass}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-slate-900 break-all">{meta.name}</p>
              <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                {formatTimestamp(meta.durationSec)} · {(meta.sampleRate / 1000).toFixed(1)} kHz · {meta.channels} ch · {formatBytes(meta.sizeBytes)}
              </p>
            </div>
          </div>

          {/* Mini waveform preview */}
          <div
            className="h-16 w-full flex items-center gap-[2px] overflow-hidden rounded-lg bg-slate-50 px-2"
            aria-hidden="true"
          >
            {meta.peaks.slice(0, 96).map((p, idx) => (
              <div
                key={idx}
                className="flex-1 rounded-full min-w-[2px]"
                style={{
                  height: `${Math.max(8, Math.round(p * 100))}%`,
                  backgroundColor: barColor,
                  opacity: 0.72,
                }}
              />
            ))}
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors"
            >
              <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Replace file</span>
            </button>
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Remove ${title} file`}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg border border-slate-200 bg-white text-red-700 text-sm font-medium hover:bg-red-50 transition-colors"
            >
              <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Remove</span>
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={loading}
          className="w-full min-h-[168px] rounded-lg border border-dashed border-slate-300 bg-slate-50/70 hover:bg-slate-100/80 hover:border-slate-400 transition-colors p-6 flex flex-col items-center justify-center gap-3 text-center disabled:opacity-60"
        >
          <Upload className="w-8 h-8 text-slate-500" aria-hidden="true" />
          <span className="text-base font-medium text-slate-900">
            {loading ? 'Decoding audio in your browser...' : `Choose ${title.toLowerCase()} file`}
          </span>
          <span className="text-sm text-slate-500">or drag and drop it here</span>
        </button>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}
    </section>
  );
}

export function UploadStep({
  language,
  onLanguageChange,
  originalMeta,
  englishMeta,
  originalError,
  englishError,
  originalLoading,
  englishLoading,
  onFileSelected,
  onRemoveTrack,
  onContinue,
  onLoadAttachedPair,
  loadingAttached,
  attachedError,
}: UploadStepProps) {
  const ready = Boolean(originalMeta || englishMeta);
  const bothReady = Boolean(originalMeta && englishMeta);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 flex flex-col gap-8">
      <div className="flex flex-col gap-3 max-w-2xl">
        <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 [text-wrap:balance]">
          Interleave two recordings sentence by sentence
        </h1>
        <p className="text-base text-slate-600 leading-relaxed">
          Upload a recording in another language and its matching English recording. Audio Blender automatically splits both by silence so you can trim, pair, play back, and export one blended WAV file.
        </p>
        <div className="flex items-center gap-2 text-sm text-teal-800 pt-1">
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Runs entirely in your browser. Your audio never leaves this device.</span>
        </div>
      </div>

      {/* Language selector */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <label htmlFor="language-select" className="block text-sm font-semibold text-slate-900">
            Original language
          </label>
          <p className="text-sm text-slate-600 mt-0.5">
            {language === 'zh'
              ? 'Chinese text is displayed and exported as pinyin only (no Chinese characters).'
              : language === 'ar'
              ? 'Arabic text fields automatically use right-to-left typing.'
              : 'Original text and English are kept side by side.'}
          </p>
        </div>
        <select
          id="language-select"
          value={language}
          onChange={(e) => onLanguageChange(e.target.value as LanguageCode)}
          className="min-h-[44px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm font-medium sm:min-w-[240px]"
        >
          {LANGUAGE_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Ready-to-use blend for the user's attached recordings */}
      <section
        aria-label="Your attached recordings"
        className="bg-white border border-teal-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">
            {ATTACHED_PROJECT.title}
          </h2>
          <p className="text-sm text-slate-600 mt-0.5 font-mono tabular-nums">
            8 pairs · Chinese first · 1.5s pause between sentences · Pinyin-only transcript
          </p>
          {attachedError && (
            <p role="alert" className="text-xs text-red-700 mt-2">
              {attachedError}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={loadingAttached}
            onClick={onLoadAttachedPair}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{loadingAttached ? 'Loading...' : 'Open blended preview'}</span>
          </button>
          <a
            href={ATTACHED_PROJECT.blendedWavUrl}
            download="blended-chinese-english-1.5s.wav"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium whitespace-nowrap"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>WAV</span>
          </a>
          <a
            href={ATTACHED_PROJECT.blendedTxtUrl}
            download="blended-chinese-english-1.5s.txt"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium whitespace-nowrap"
          >
            <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>TXT</span>
          </a>
        </div>
      </section>

      {/* Two upload boxes */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
        <UploadDropBox
          track="original"
          title="Original language"
          accentClass="text-teal-700"
          barColor="#0f766e"
          meta={originalMeta}
          error={originalError}
          loading={originalLoading}
          onFileSelected={(file) => onFileSelected('original', file)}
          onRemove={() => onRemoveTrack('original')}
        />
        <UploadDropBox
          track="english"
          title="English"
          accentClass="text-amber-700"
          barColor="#b45309"
          meta={englishMeta}
          error={englishError}
          loading={englishLoading}
          onFileSelected={(file) => onFileSelected('english', file)}
          onRemove={() => onRemoveTrack('english')}
        />
      </div>

      {/* Continue CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-200">
        <p className="text-sm text-slate-600">
          {bothReady
            ? 'Both recordings are loaded and split into sentences.'
            : ready
            ? 'One recording is loaded. You can add the second recording now or continue to inspect it.'
            : 'Upload at least one audio file to continue (both recommended for blending).'}
        </p>
        <button
          type="button"
          disabled={!ready || originalLoading || englishLoading}
          onClick={onContinue}
          className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[48px] rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-base font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
        >
          <span>Continue to Edit</span>
          <ArrowRight className="w-5 h-5 shrink-0" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
