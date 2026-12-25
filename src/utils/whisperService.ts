import type { AudioClip, LanguageCode } from '../types';
import { LANGUAGE_OPTIONS } from '../types';
import { extractClipSamples, resampleLinear } from './audioLogic';
import { sanitizeOriginalDisplay } from './textUtils';
import type { DecodedTrackAudio } from './audioBrowser';

export interface WhisperProgress {
  message: string;
  progress: number | null;
}

type PipelineFn = (input: Float32Array, options?: Record<string, unknown>) => Promise<{ text?: string }>;

let cachedTranscriber: PipelineFn | null = null;
let loadingPromise: Promise<PipelineFn> | null = null;

/**
 * Loads the open-source Whisper-tiny model inside the browser using Transformers.js.
 * Audio never leaves the device. Model weights (~75MB) are fetched once and cached by the browser.
 */
async function getTranscriber(onProgress: (p: WhisperProgress) => void): Promise<PipelineFn> {
  if (cachedTranscriber) return cachedTranscriber;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    onProgress({ message: 'Loading speech recognition library...', progress: null });
    const transformers = await import('@huggingface/transformers');
    if (transformers.env) {
      transformers.env.allowLocalModels = false;
    }

    onProgress({
      message: 'Downloading Whisper-tiny model (first time only, about 40–75 MB)...',
      progress: 0,
    });

    const pipe = await transformers.pipeline(
      'automatic-speech-recognition',
      'Xenova/whisper-tiny',
      {
        progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
          if (info.status === 'progress' && typeof info.progress === 'number') {
            onProgress({
              message: `Downloading model file ${info.file ? `(${info.file})` : ''}...`,
              progress: Math.round(info.progress),
            });
          } else if (info.status === 'ready') {
            onProgress({ message: 'Speech model ready.', progress: 100 });
          }
        },
      }
    );

    const fn = pipe as unknown as PipelineFn;
    cachedTranscriber = fn;
    return fn;
  })();

  try {
    return await loadingPromise;
  } catch (err) {
    loadingPromise = null;
    throw err;
  }
}

export async function transcribeClipsInBrowser(
  audio: DecodedTrackAudio,
  clips: AudioClip[],
  language: LanguageCode | 'en',
  onClipResult: (index: number, text: string) => void,
  onProgress: (p: WhisperProgress) => void
): Promise<void> {
  if (clips.length === 0) return;

  let transcriber: PipelineFn;
  try {
    transcriber = await getTranscriber(onProgress);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Could not load the Whisper model in your browser (${detail}). Check your internet connection or type/paste text manually — the rest of the app still works.`
    );
  }

  const whisperLang =
    language === 'en'
      ? 'english'
      : LANGUAGE_OPTIONS.find((opt) => opt.code === language)?.whisperCode ?? 'auto';

  for (let i = 0; i < clips.length; i++) {
    onProgress({
      message: `Transcribing clip ${i + 1} of ${clips.length} (${language === 'en' ? 'English' : 'Original'})...`,
      progress: Math.round((i / clips.length) * 100),
    });

    const rawClip = extractClipSamples(audio.samples, audio.sampleRate, {
      ...clips[i],
      extraSilenceSec: 0,
      slowDown: false,
    });
    const audio16k = resampleLinear(rawClip, audio.sampleRate, 16000);

    const options: Record<string, unknown> = { task: 'transcribe' };
    if (whisperLang !== 'auto') {
      options.language = whisperLang;
    }

    const result = await transcriber(audio16k, options);
    const rawText = (result?.text ?? '').trim();
    const formatted =
      language === 'en' ? rawText : sanitizeOriginalDisplay(rawText, language);

    onClipResult(i, formatted);
  }

  onProgress({ message: 'Transcription complete. Please double-check the text.', progress: 100 });
}
