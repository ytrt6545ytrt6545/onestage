/**
 * T-04 字卡進階排版與字幕分頁引擎 — 0-DOM 單元測試（分頁、SRT/LRC、翻頁邊界、指令管線、預設樣式持久化）
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  splitTextIntoSentences,
  chunkSubtitle,
  estimateWrappedLineCount,
  paginateTextDeck,
  parseSrtOrLrc,
  findSentenceIndexByTime,
  normalizeTextDeckPayload,
  DEFAULT_TEXT_DECK_CONFIG,
  TEXT_THEMES
} from '../src/core/text-deck-logic.mjs';
import { createStageStore } from '../src/core/stage-store.mjs';
import { COMMAND_SPECS } from '../src/core/command-schema.mjs';
import { normalizeStudyPrefs } from '../src/core/study-prefs-logic.mjs';

const LONG = Array.from({ length: 80 }, (_, i) => `第${i + 1}句，這是一段很長的測試文字內容，用來驗證自動分頁。`).join('');

function makeStore() {
  const effects = [];
  const store = createStageStore({ onEffect: async (e) => { effects.push(e); return null; } });
  const d = (cmd, p) => store.dispatch({ cmd, ...p });
  return { store, effects, d };
}

test('斷句：標點模式切成多句，換行模式逐行成句', () => {
  const punct = splitTextIntoSentences('你好。世界！Hello world? 再見', 'punctuation');
  assert.ok(punct.length >= 3);
  const lines = splitTextIntoSentences('甲\n乙\n\n丙', 'newline');
  assert.deepEqual(lines, ['甲', '乙', '丙']);
  assert.ok(chunkSubtitle('一二三四五六七八九十'.repeat(8)).length >= 1);
});

test('寬度估算：中文寬於英文，折行數隨字級增加', () => {
  const zh = estimateWrappedLineCount('中'.repeat(40), 1000, 56);
  const en = estimateWrappedLineCount('a'.repeat(40), 1000, 56);
  assert.ok(zh > en, `中文 ${zh} 行應多於英文 ${en} 行`);
  assert.ok(estimateWrappedLineCount('中'.repeat(40), 1000, 100) > zh);
});

test('長文自動分頁：多頁、句子不遺失、每頁高度不超出 1080 可用高度', () => {
  const cfg = { ...DEFAULT_TEXT_DECK_CONFIG };
  const r = paginateTextDeck({ ...cfg, text: LONG });
  assert.ok(r.totalPages > 3, `長文應分成多頁，實得 ${r.totalPages}`);
  assert.equal(r.pages.flatMap((p) => p.sentences).length, r.sentences.length, '分頁後句數必須守恆');
  assert.equal(r.sentenceToPage.length, r.sentences.length);
  const usableWidth = Math.max(360, (1920 * cfg.contentWidthPct / 100 - 120) * 0.92);
  for (const page of r.pages) {
    if (page.sentences.length < 2) continue;
    const h = page.sentences.reduce((s, t) => s + estimateWrappedLineCount(t, usableWidth, cfg.fontSize) * cfg.fontSize * cfg.lineHeight, 0)
      + (page.sentences.length - 1) * Math.round(cfg.fontSize * 0.42);
    assert.ok(h <= 1080 - 200 + 1, `單頁高度 ${h} 超出可用高度`);
  }
  assert.equal(paginateTextDeck({ text: '' }).totalPages, 1, '空文字仍保有 1 頁');
});
test('SRT / LRC 解析與依時間找句', () => {
  const srt = '1\n00:00:01,000 --> 00:00:03,500\n第一句\n\n2\n00:00:04,000 --> 00:00:06,000\n第二句\n第二行';
  const s = parseSrtOrLrc(srt);
  assert.equal(s.length, 2);
  assert.equal(s[0].time, 1);
  const lrc = parseSrtOrLrc('[00:02.50]甲\n[00:05.00]乙');
  assert.equal(lrc.length, 2);
  assert.equal(lrc[0].time, 2.5);
  assert.equal(findSentenceIndexByTime([1, 4, 9], 5), 1);
  assert.equal(findSentenceIndexByTime([1, 4, 9], 0), -1, '尚無打點 <= 當下時間');
  assert.equal(findSentenceIndexByTime([], 3), -1);
  assert.equal(findSentenceIndexByTime([1, 4, 9], 99), 2);
  assert.deepEqual(parseSrtOrLrc('完全不是字幕'), []);
});

test('normalizeTextDeckPayload：夾限樣式、未知主題退回預設、翻頁索引不越界', () => {
  const p = normalizeTextDeckPayload({ text: LONG, fontSize: 9999, theme: 'nope', currentPage: 999 });
  assert.equal(p.fontSize, 120);
  assert.equal(p.theme, 'dark');
  assert.equal(p.currentPage, p.totalPages - 1);
  assert.equal(p.pages.length, p.totalPages);
  assert.ok(Object.keys(TEXT_THEMES).length >= 4);
});

test('指令契約：TEXT_* 全數出現在 AI Schema', () => {
  for (const c of ['TEXT_LOAD', 'TEXT_PAGE', 'TEXT_STYLE', 'TEXT_IMPORT', 'TEXT_SAVE_DEFAULT']) assert.ok(COMMAND_SPECS[c], c);
});

test('CommandBus：載入 → 翻頁邊界夾限 → 跳頁 → 改樣式保持位置 → CUT 同源搬運', async () => {
  const { store, d } = makeStore();
  const r = await d('TEXT_LOAD', { slot: 'pvw', text: LONG, title: '長文' });
  assert.equal(r.ok, true);
  const total = r.result.totalPages;
  assert.ok(total > 3);

  const prev = await d('TEXT_PAGE', { slot: 'pvw', dir: 'prev' });
  assert.equal(prev.result.currentPage, 0, '第一頁再上一頁不循環');
  const jump = await d('TEXT_PAGE', { slot: 'pvw', page: 999 });
  assert.equal(jump.result.currentPage, total - 1, '跳頁夾限至末頁');
  const next = await d('TEXT_PAGE', { slot: 'pvw', dir: 'next' });
  assert.equal(next.result.currentPage, total - 1, '末頁再下一頁不循環');

  await d('TEXT_PAGE', { slot: 'pvw', page: 3 });
  const anchor = store.getState().pvw.textDeck.pageFirstSentence[2];
  const st = await d('TEXT_STYLE', { slot: 'pvw', theme: 'paper', fontSize: 80 });
  assert.equal(st.ok, true);
  const deck = store.getState().pvw.textDeck;
  assert.equal(deck.theme, 'paper');
  assert.ok(deck.totalPages > total, '放大字級後頁數增加');
  assert.ok(deck.pageFirstSentence[deck.currentPage] <= anchor, '重新分頁後仍落在同一段閱讀位置');

  await d('DECK_CUT', { transitionMs: 0 });
  const pgm = store.getState().pgm;
  assert.equal(pgm.type, 'text');
  assert.equal(pgm.textDeck.theme, 'paper');
  assert.equal(pgm.slideCount, deck.totalPages);
});

test('錯誤路徑：非字卡槽位翻頁／樣式回傳 SLOT_NOT_TEXT；空字幕匯入被拒', async () => {
  const { d } = makeStore();
  assert.equal((await d('TEXT_PAGE', { slot: 'pvw', dir: 'next' })).code, 'SLOT_NOT_TEXT');
  assert.equal((await d('TEXT_STYLE', { slot: 'pgm', theme: 'warm' })).code, 'SLOT_NOT_TEXT');
  assert.equal((await d('TEXT_IMPORT', { slot: 'pvw', content: '沒有時間軸' })).code, 'TEXT_IMPORT_EMPTY');
});

test('TEXT_IMPORT 建立逐條字幕字卡並記錄打點；TEXT_SAVE_DEFAULT 持久化並影響新字卡', async () => {
  const { store, effects, d } = makeStore();
  const imp = await d('TEXT_IMPORT', { slot: 'pgm', content: '[00:01.00]你好\n[00:03.00]世界' });
  assert.equal(imp.ok, true);
  assert.equal(imp.result.sentences, 2);
  assert.deepEqual(store.getState().pgm.textDeck.cues, [1, 3]);
  assert.equal(store.getState().pgm.textDeck.splitMode, 'newline');

  await d('TEXT_LOAD', { slot: 'pvw', text: LONG, theme: 'warm', fontSize: 72, align: 'center' });
  const save = await d('TEXT_SAVE_DEFAULT', { slot: 'pvw' });
  assert.equal(save.ok, true);
  const persisted = effects.find((e) => e.type === 'STUDY_PREFS_PERSIST');
  assert.ok(persisted, '必須觸發 STUDY_PREFS_PERSIST 副作用');
  assert.equal(persisted.studyPrefs.textDefaultStyle.theme, 'warm');
  assert.equal(normalizeStudyPrefs(persisted.studyPrefs).textDefaultStyle.fontSize, 72);

  await d('TEXT_LOAD', { slot: 'pgm', text: '新卡' });
  const fresh = store.getState().pgm.textDeck;
  assert.equal(fresh.theme, 'warm');
  assert.equal(fresh.fontSize, 72);
  assert.equal(fresh.align, 'center');
});
