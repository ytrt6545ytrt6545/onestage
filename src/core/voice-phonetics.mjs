/**
 * OneStage (壹舞台) — 台灣口音容錯中文拼音引擎 (0-DOM)
 * - 將繁簡漢字轉為無聲調拼音，並進行平翹舌 (zh/ch/sh -> z/c/s) 與前後鼻音 (ing/eng -> in/en) 歸一
 * - 解決短口令因聲調、捲舌或同音異字導致的「發音要很標準才命中」問題
 */

import { pinyin } from 'pinyin-pro';

/**
 * 將任意中文文字轉為標準化音節陣列（供字面與拼音雙軌比對）
 */
export function toTaiwanFuzzySyllables(text) {
  if (!text || typeof text !== 'string') return [];
  const cleaned = text.trim().toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
  if (!cleaned) return [];

  const arr = pinyin(cleaned, {
    toneType: 'none',
    type: 'array',
    nonZh: 'consecutive'
  });

  return arr
    .map((s) => String(s).trim().toLowerCase())
    .filter(Boolean)
    .map((s) => s
      .replace(/^zh/, 'z')
      .replace(/^ch/, 'c')
      .replace(/^sh/, 's')
      .replace(/ing$/, 'in')
      .replace(/eng$/, 'en')
      .replace(/ang$/, 'an')
    );
}

export function toTaiwanFuzzyPinyin(text) {
  return toTaiwanFuzzySyllables(text).join(' ');
}
