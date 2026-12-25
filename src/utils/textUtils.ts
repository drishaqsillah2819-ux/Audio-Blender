import { pinyin } from 'pinyin-pro';
import type { LanguageCode } from '../types';

const HAN_REGEX = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/;
const CJK_CHAR_ONLY = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g;

export function containsChinese(text: string): boolean {
  return HAN_REGEX.test(text);
}

/**
 * Converts Chinese characters into tone-marked pinyin with no Chinese characters remaining.
 * Preserves existing Latin text, digits, and standard ASCII/normalized punctuation.
 */
export function convertChineseToPinyin(input: string): string {
  if (!input) return '';
  if (!containsChinese(input)) {
    return input;
  }

  // Replace full-width Chinese punctuation with clean ASCII equivalents first
  const normalized = input
    .replace(/。/g, '. ')
    .replace(/，/g, ', ')
    .replace(/？/g, '? ')
    .replace(/！/g, '! ')
    .replace(/；/g, '; ')
    .replace(/：/g, ': ')
    .replace(/[“”「」『』]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/、/g, ', ')
    .replace(/…+/g, '...')
    .replace(/　/g, ' ');

  // Process runs so non-Chinese segments stay intact while Hanzi turns into space-separated pinyin
  const tokens: string[] = [];
  const hanRun = /([\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = hanRun.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(normalized.slice(lastIndex, match.index));
    }
    const converted = pinyin(match[1], {
      toneType: 'symbol',
      type: 'string',
      nonZh: 'consecutive',
    });
    tokens.push(converted.trim());
    lastIndex = match.index + match[1].length;
  }

  if (lastIndex < normalized.length) {
    tokens.push(normalized.slice(lastIndex));
  }

  return tokens
    .join(' ')
    .replace(CJK_CHAR_ONLY, '')
    .replace(/\s+([,.?!;:)\]])/g, '$1')
    .replace(/([(\[])\s+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function sanitizeOriginalDisplay(text: string, language: LanguageCode): string {
  if (language === 'zh') {
    return convertChineseToPinyin(text);
  }
  return text;
}
