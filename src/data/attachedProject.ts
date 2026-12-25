import type { AudioClip, BlendSettings, PairText } from '../types';

export const ATTACHED_PROJECT = {
  title: 'Chinese & English Ballet Dialogue',
  originalUrl: '/assets/aistudio/WhatsApp_Audio_2026-12-25_at_01.56.30_7f5ca90c.mp4',
  originalFilename: 'WhatsApp_Audio_2026-12-25_at_01.56.30_7f5ca90c.mp4',
  englishUrl: '/assets/aistudio/WhatsApp_Audio_2026-12-25_at_01.56.25_3f29f926.mp4',
  englishFilename: 'WhatsApp_Audio_2026-12-25_at_01.56.25_3f29f926.mp4',
  blendedWavUrl: '/assets/aistudio/blended-zh-en-1.5s.wav',
  blendedTxtUrl: '/assets/aistudio/blended-zh-en-1.5s.txt',
  language: 'zh' as const,
  blendSettings: {
    englishFirst: false,
    sentencePauseSec: 1.5,
    sectionPauseSec: 5,
    autoSectionEvery: 5,
    playbackSpeed: 1,
    repeatSentence: false,
  } satisfies BlendSettings,
  originalClips: [
    { id: 'zh-1', startSec: 0.0, endSec: 2.7, extraSilenceSec: 0, slowDown: false },
    { id: 'zh-2', startSec: 3.96, endSec: 13.82, extraSilenceSec: 0, slowDown: false },
    { id: 'zh-3', startSec: 15.0, endSec: 19.0, extraSilenceSec: 0, slowDown: false },
    { id: 'zh-4', startSec: 19.75, endSec: 24.48, extraSilenceSec: 0, slowDown: false },
    { id: 'zh-5', startSec: 25.18, endSec: 28.52, extraSilenceSec: 0, slowDown: false },
    { id: 'zh-6', startSec: 29.46, endSec: 31.02, extraSilenceSec: 0, slowDown: false },
    { id: 'zh-7', startSec: 32.14, endSec: 37.96, extraSilenceSec: 0, slowDown: false },
    { id: 'zh-8', startSec: 44.72, endSec: 50.47, extraSilenceSec: 0, slowDown: false },
  ] satisfies AudioClip[],
  englishClips: [
    { id: 'en-1', startSec: 0.0, endSec: 3.06, extraSilenceSec: 0, slowDown: false },
    { id: 'en-2', startSec: 4.15, endSec: 9.66, extraSilenceSec: 0, slowDown: false },
    { id: 'en-3', startSec: 10.7, endSec: 13.82, extraSilenceSec: 0, slowDown: false },
    { id: 'en-4', startSec: 14.12, endSec: 17.82, extraSilenceSec: 0, slowDown: false },
    { id: 'en-5', startSec: 18.45, endSec: 22.06, extraSilenceSec: 0, slowDown: false },
    { id: 'en-6', startSec: 22.85, endSec: 24.32, extraSilenceSec: 0, slowDown: false },
    { id: 'en-7', startSec: 24.8, endSec: 29.76, extraSilenceSec: 0, slowDown: false },
    { id: 'en-8', startSec: 30.58, endSec: 34.77, extraSilenceSec: 0, slowDown: false },
  ] satisfies AudioClip[],
  pairTexts: [
    {
      original: 'Nǐ men dōu děi zhào wǒ de dòng zuò lái zuò.',
      english: 'You all have to do the moves just like me.',
    },
    {
      original:
        'Líng yáng fū rén yòng le yí gè hǎo xiào de cí, dàn shì qí shí zhǐ shì wān qǐ nǐ de xī gài, rán hòu tiào qǐ lái! Hēi xiū!',
      english:
        'Madame Gazelle used a funny word, but really you just bend your knees and jump!',
    },
    {
      original: 'Ó? Zhè ge jiào jiāo zhǐ shì tiào yuè.',
      english: 'Oh. This is called a glissade.',
    },
    {
      original: 'Bà ba, nǐ jū rán zhī dào zhè ge hǎo xiào de cí a?',
      english: 'Daddy, you actually know that funny word?',
    },
    {
      original: 'Mā ma hé wǒ yǐ qián bā lěi tiào de hěn hǎo de.',
      english: 'Mummy and I used to be very good at ballet.',
    },
    {
      original: 'Xiǎo xīn yì diǎn, Zhū bà ba.',
      english: 'Be careful, Daddy Pig.',
    },
    {
      original: 'Wǒ men zuì xǐ huan de wǔ shì shuāng rén wǔ. Pāo qǐ!',
      english: 'Our favorite dance is the pas de deux. Lift!',
    },
    {
      original: 'Ó, āi yō, a, wǒ jì de...',
      english: "Oh. Um, I don't think it's supposed...",
    },
  ] satisfies PairText[],
  sectionEndIndices: [] as number[],
};
