/**
 * OneStage (壹舞台) — 0-DOM 文字速投字卡指令處理（TEXT_LOAD / TEXT_PAGE / TEXT_STYLE / TEXT_IMPORT / TEXT_SAVE_DEFAULT）
 * 字卡資料存於槽位 textDeck（含 pages），PVW 與 PGM 走同一份投影；CUT 整槽對調，零重算。
 */

import { normalizeTextDeckPayload, normalizeTextDeckDefaultStyle, parseSrtOrLrc } from './text-deck-logic.mjs';
import { normalizeStudyPrefs } from './study-prefs-logic.mjs';
import { fail, clampInt } from './stage-handler-utils.mjs';

const STYLE_KEYS = ['fontSize', 'contentWidthPct', 'lineHeight', 'align', 'theme', 'splitMode', 'displayMode', 'bgImageId', 'bgDim'];

function pickStyle(payload, state) {
  const out = {};
  for (const k of STYLE_KEYS) if (payload[k] !== undefined) out[k] = payload[k];
  if (out.bgImageId !== undefined) {
    const cleanId = String(out.bgImageId || '').trim();
    if (!cleanId || cleanId === 'none') {
      out.bgImageId = null;
      out.bgImagePath = null;
    } else {
      const libImg = (state?.library || []).find((it) => it && it.id === cleanId && it.type === 'image');
      out.bgImageId = cleanId;
      out.bgImagePath = libImg?.source || null;
    }
  }
  return out;
}

/** 由素材庫／流程文字卡建立字卡槽位資料（供 stage-slot-loader 使用） */
export function buildTextDeckForSlot({ item, defaults }) {
  const style = normalizeTextDeckDefaultStyle(item.meta?.textDeck || {}, defaults);
  return normalizeTextDeckPayload({ ...style, text: item.source, title: item.title, id: item.cueId || item.id });
}

function applyDeckToSlot(target, deck) {
  target.type = 'text';
  target.textDeck = deck;
  target.title = deck.title;
  target.source = deck.text;
  target.slideIndex = deck.currentPage + 1;
  target.slideCount = deck.totalPages;
}

function requireTextSlot(state, slot) {
  const target = state[slot];
  if (target?.type !== 'text' || !target.textDeck) {
    return { target, err: fail('SLOT_NOT_TEXT', `Slot "${slot}" does not hold a text card`, state) };
  }
  return { target };
}

export async function handleTextCommand({ cmd, payload, state, onEffect, createEmptySlotState }) {
  switch (cmd) {
    case 'TEXT_LOAD': {
      const defaults = normalizeStudyPrefs(state.studyPrefs).textDefaultStyle;
      const style = { ...normalizeTextDeckDefaultStyle(pickStyle(payload, state), defaults) };
      const bgPicked = pickStyle(payload, state);
      if (bgPicked.bgImageId !== undefined) { style.bgImageId = bgPicked.bgImageId; style.bgImagePath = bgPicked.bgImagePath; }
      if (bgPicked.bgDim !== undefined) style.bgDim = bgPicked.bgDim;
      const deck = normalizeTextDeckPayload({ ...style, text: payload.text, title: payload.title, id: `text-${payload.slot}` });
      const slotObj = createEmptySlotState();
      applyDeckToSlot(slotObj, deck);
      state[payload.slot] = slotObj;
      return { handled: true, result: { totalPages: deck.totalPages, totalSentences: deck.totalSentences } };
    }

    case 'TEXT_PAGE': {
      const { target, err } = requireTextSlot(state, payload.slot);
      if (err) return err;
      const deck = target.textDeck;
      let next = deck.currentPage;
      if (typeof payload.page === 'number') next = clampInt(payload.page, 1, deck.totalPages) - 1;
      else if (payload.dir === 'next') next = Math.min(deck.totalPages - 1, deck.currentPage + 1);
      else if (payload.dir === 'prev') next = Math.max(0, deck.currentPage - 1);
      const nextDeck = normalizeTextDeckPayload({ ...deck, currentPage: next, currentSentence: deck.pageFirstSentence[next] ?? 0 });
      applyDeckToSlot(target, nextDeck);
      return { handled: true, result: { currentPage: nextDeck.currentPage, totalPages: nextDeck.totalPages } };
    }

    case 'TEXT_STYLE': {
      const { target, err } = requireTextSlot(state, payload.slot);
      if (err) return err;
      const deck = target.textDeck;
      // 保持閱讀位置：以目前頁首句為錨點，重新分頁後落在包含該句的頁面
      const anchor = deck.pageFirstSentence[deck.currentPage] ?? 0;
      const relaid = normalizeTextDeckPayload({ ...deck, ...pickStyle(payload, state), currentPage: 0 });
      let page = 0;
      for (let i = 0; i < relaid.pageFirstSentence.length; i++) if (relaid.pageFirstSentence[i] <= anchor) page = i;
      const nextDeck = normalizeTextDeckPayload({ ...relaid, currentPage: page, currentSentence: relaid.pageFirstSentence[page] ?? 0 });
      applyDeckToSlot(target, nextDeck);
      return { handled: true, result: { currentPage: nextDeck.currentPage, totalPages: nextDeck.totalPages, theme: nextDeck.theme } };
    }

    case 'TEXT_IMPORT': {
      const entries = parseSrtOrLrc(payload.content);
      if (entries.length === 0) {
        return fail('TEXT_IMPORT_EMPTY', '找不到可解析的 SRT / LRC 時間軸字幕', state);
      }
      const defaults = normalizeStudyPrefs(state.studyPrefs).textDefaultStyle;
      const style = normalizeTextDeckDefaultStyle({ splitMode: 'newline' }, defaults);
      const deck = normalizeTextDeckPayload({
        ...style,
        splitMode: 'newline',
        text: entries.map((e) => e.text).join('\n'),
        cues: entries.map((e) => e.time),
        title: payload.title,
        id: `text-${payload.slot}`
      });
      const slotObj = createEmptySlotState();
      applyDeckToSlot(slotObj, deck);
      state[payload.slot] = slotObj;
      return { handled: true, result: { sentences: entries.length, totalPages: deck.totalPages, firstCue: entries[0].time } };
    }

    case 'TEXT_SAVE_DEFAULT': {
      const { target, err } = requireTextSlot(state, payload.slot);
      if (err) return err;
      const textDefaultStyle = normalizeTextDeckDefaultStyle(target.textDeck, state.studyPrefs?.textDefaultStyle);
      state.studyPrefs = normalizeStudyPrefs({ ...state.studyPrefs, textDefaultStyle });
      if (onEffect) await onEffect({ type: 'STUDY_PREFS_PERSIST', studyPrefs: structuredClone(state.studyPrefs) });
      return { handled: true, result: { textDefaultStyle: state.studyPrefs.textDefaultStyle } };
    }

    default:
      return { handled: false };
  }
}
