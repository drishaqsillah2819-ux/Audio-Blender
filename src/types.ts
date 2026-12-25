export type TrackKind = 'original' | 'english';

export type StepId = 'upload' | 'edit' | 'blend';

export type LanguageCode = 'zh' | 'ar' | 'fr' | 'es' | 'other';

export const LANGUAGE_OPTIONS: { code: LanguageCode; label: string; whisperCode: string; rtl?: boolean }[] = [
  { code: 'ar', label: 'Arabic', whisperCode: 'arabic', rtl: true },
  { code: 'zh', label: 'Chinese (pinyin only)', whisperCode: 'chinese' },
  { code: 'fr', label: 'French', whisperCode: 'french' },
  { code: 'es', label: 'Spanish', whisperCode: 'spanish' },
  { code: 'other', label: 'Other language', whisperCode: 'auto' },
];

export interface AudioClip {
  id: string;
  startSec: number;
  endSec: number;
  /** Extra silence appended right after this clip in seconds. */
  extraSilenceSec: number;
  /** When true, clip plays/exports at 0.75x speed without changing pitch. */
  slowDown: boolean;
}

export interface PairText {
  original: string;
  english: string;
}

export interface SilenceSettings {
  /** Threshold in dB below peak / RMS (-50 to -10). Higher = more sensitive (splits more). */
  sensitivityDb: number;
  /** Minimum pause length in milliseconds to trigger a split. */
  minPauseMs: number;
  /** Minimum clip duration in milliseconds (shorter blips are merged or ignored). */
  minClipMs: number;
}

export interface BlendSettings {
  englishFirst: boolean;
  /** Pause length in seconds between clips inside a pair, and between pairs. */
  sentencePauseSec: number;
  /** Pause length in seconds between sections (replaces sentencePauseSec there). */
  sectionPauseSec: number;
  /** Interval used when applying automatic section breaks. */
  autoSectionEvery: number;
  /** Global preview playback speed (0.5 - 1.5). */
  playbackSpeed: number;
  /** Repeat current sentence pair when playing. */
  repeatSentence: boolean;
}

export interface TrackMeta {
  name: string;
  durationSec: number;
  sampleRate: number;
  channels: number;
  sizeBytes: number;
  peaks: number[];
}

export interface EditableSnapshot {
  originalClips: AudioClip[];
  englishClips: AudioClip[];
  pairTexts: PairText[];
  sectionEndIndices: number[];
}

export type TimelineSegmentKind = 'clip' | 'pause';

export interface TimelineSegment {
  id: string;
  kind: TimelineSegmentKind;
  pairIndex: number;
  track?: TrackKind;
  clip?: AudioClip;
  startSec: number;
  endSec: number;
  durationSec: number;
  isSectionBreak?: boolean;
}

export interface BlendedPairInfo {
  pairIndex: number;
  startSec: number;
  endSec: number;
  originalStartSec: number | null;
  englishStartSec: number | null;
  originalClip: AudioClip | null;
  englishClip: AudioClip | null;
  isSectionEnd: boolean;
}
