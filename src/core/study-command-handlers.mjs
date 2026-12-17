/**
 * OneStage (壹舞台) — 0-DOM 大慈恩手抄稿與廣論智慧網址指令處理模組
 * 嚴格遵守 Physical UI/Logic Decoupling Law：零 DOM、零 Electron 依賴。
 */

import crypto from 'node:crypto';
import { buildAmrtfLessonCue } from './amrtf-series-catalog.mjs';
import { parseWebCueInput } from './web-cue-parser.mjs';
import {
  normalizeAmrtfPrefs,
  mergeAmrtfDefaultStyle,
  nextWebTextPrefs,
  normalizeStudyPrefs
} from './study-prefs-logic.mjs';

function upsertRundownCue(state, cue) {
  const idx = state.rundown.findIndex((c) => c.id === cue.id || (c.type === cue.type && c.source === cue.source));
  if (idx >= 0) {
    const existing = state.rundown[idx];
    cue.meta = { ...existing.meta, ...cue.meta };
    cue.id = existing.id;
    state.rundown[idx] = cue;
  } else {
    state.rundown.push(cue);
  }
  return cue;
}

export async function handleStudyCommand({
  cmd,
  payload,
  state,
  onEffect,
  createEmptySlotState,
  allocatePptDeckKey,
  loadItemIntoSlot
}) {
  if (cmd === 'AMRTF_ADD') {
    const built = buildAmrtfLessonCue({
      seriesId: payload.seriesId || 'ggl',
      lessonInput: payload.lessonInput || '',
      rawUrl: payload.rawUrl || ''
    });
    if (!built.ok) {
      return { handled: true, error: { ok: false, code: 'INVALID_AMRTF_INPUT', error: built.error, stateRev: state.stateRev } };
    }
    const c = built.cue;
    const hash = crypto.createHash('sha1').update(c.url).digest('hex').slice(0, 10);
    const defaults = normalizeStudyPrefs(state.studyPrefs).amrtfDefaultStyle;
    const cue = upsertRundownCue(state, {
      id: `amrtf_${c.seriesId}_${hash}`,
      type: 'web',
      title: c.title,
      source: c.url,
      meta: {
        kind: 'amrtf',
        seriesId: c.seriesId,
        seriesLabel: c.seriesLabel,
        lessonInput: c.lessonInput,
        engineType: c.engineType,
        zoomFactor: 1.0,
        amrtfPrefs: normalizeAmrtfPrefs(defaults)
      }
    });

    if (payload.saveToLibrary && onEffect) {
      const libRes = await onEffect({
        type: 'LIBRARY_PERSIST_ADD',
        item: { id: `lib_${cue.id}`, type: 'web', title: cue.title, source: cue.source, meta: cue.meta }
      });
      if (libRes?.items) state.library = libRes.items;
    }

    if (payload.slot === 'pvw' || payload.slot === 'pgm') {
      await loadItemIntoSlot({ state, slotName: payload.slot, item: cue, createEmptySlotState, allocatePptDeckKey, onEffect });
    }
    return { handled: true, result: { cue: structuredClone(cue) } };
  }

  if (cmd === 'WEB_PARSE_ADD') {
    const parsed = parseWebCueInput(payload.rawText);
    if (!parsed.length) {
      return {
        handled: true,
        error: { ok: false, code: 'NO_VALID_URL', error: '找不到有效的 http(s) 網址', stateRev: state.stateRev }
      };
    }

    const addedCues = [];
    for (const item of parsed) {
      const hash = crypto.createHash('sha1').update(item.originalUrl).digest('hex').slice(0, 10);
      const cue = upsertRundownCue(state, {
        id: `web_${hash}`,
        type: 'web',
        title: item.title,
        source: item.playableUrl,
        meta: {
          kind: item.sourceType,
          originalUrl: item.originalUrl,
          rangeLabel: item.meta.rangeLabel || '',
          zoomFactor: 1.25
        }
      });
      addedCues.push(cue);
      if (payload.saveToLibrary && onEffect) {
        const libRes = await onEffect({
          type: 'LIBRARY_PERSIST_ADD',
          item: { id: `lib_${cue.id}`, type: 'web', title: cue.title, source: cue.source, meta: cue.meta }
        });
        if (libRes?.items) state.library = libRes.items;
      }
    }

    if ((payload.slot === 'pvw' || payload.slot === 'pgm') && addedCues[0]) {
      await loadItemIntoSlot({ state, slotName: payload.slot, item: addedCues[0], createEmptySlotState, allocatePptDeckKey, onEffect });
    }
    return { handled: true, result: { count: addedCues.length, cues: structuredClone(addedCues) } };
  }

  if (cmd === 'AMRTF_SET_PREFS') {
    const target = state[payload.slot];
    if (!target || target.type !== 'web') {
      return { handled: true, error: { ok: false, code: 'SLOT_NOT_WEB', error: `Slot "${payload.slot}" does not hold a web cue`, stateRev: state.stateRev } };
    }
    const basePrefs = normalizeAmrtfPrefs(target.meta?.amrtfPrefs, state.studyPrefs?.amrtfDefaultStyle);
    const patch = { ...payload };
    if (typeof payload.fontDelta === 'number' && payload.fontScale === undefined) {
      patch.fontScale = basePrefs.fontScale + payload.fontDelta;
    }
    const nextPrefs = normalizeAmrtfPrefs(patch, basePrefs);
    target.meta = { ...(target.meta || {}), amrtfPrefs: nextPrefs };
    const cue = target.cueId ? state.rundown.find((c) => c.id === target.cueId) : null;
    if (cue) cue.meta = { ...(cue.meta || {}), amrtfPrefs: structuredClone(nextPrefs) };
    if (onEffect && target.webDeckKey) {
      await onEffect({ type: 'AMRTF_APPLY_PREFS', deckKey: target.webDeckKey, prefs: nextPrefs });
    }
    return { handled: true, result: { slot: payload.slot, amrtfPrefs: structuredClone(nextPrefs) } };
  }

  if (cmd === 'AMRTF_SAVE_DEFAULT') {
    const target = state[payload.slot];
    const current = normalizeAmrtfPrefs(target?.meta?.amrtfPrefs, state.studyPrefs?.amrtfDefaultStyle);
    const engineType = target?.meta?.engineType || state.webDecks?.[target?.webDeckKey]?.engineType || 'audio';
    const nextDefault = mergeAmrtfDefaultStyle(state.studyPrefs?.amrtfDefaultStyle, current, { engineType });
    state.studyPrefs = normalizeStudyPrefs({ ...state.studyPrefs, amrtfDefaultStyle: nextDefault });
    if (onEffect) await onEffect({ type: 'STUDY_PREFS_PERSIST', studyPrefs: structuredClone(state.studyPrefs) });
    return { handled: true, result: { amrtfDefaultStyle: structuredClone(nextDefault) } };
  }

  if (cmd === 'WEB_TEXT_SIZE') {
    const target = state[payload.slot];
    if (!target || target.type !== 'web') {
      return { handled: true, error: { ok: false, code: 'SLOT_NOT_WEB', error: `Slot "${payload.slot}" does not hold a web cue`, stateRev: state.stateRev } };
    }
    const next = nextWebTextPrefs(target.meta?.webTextPrefs, { textSize: payload.textSize, delta: payload.delta });
    target.meta = { ...(target.meta || {}), webTextPrefs: { textSize: next.textSize, textStep: next.textStep } };
    const cue = target.cueId ? state.rundown.find((c) => c.id === target.cueId) : null;
    if (cue) cue.meta = { ...(cue.meta || {}), webTextPrefs: { textSize: next.textSize, textStep: next.textStep } };
    if (onEffect && target.webDeckKey) {
      await onEffect({ type: 'WEB_APPLY_TEXT_SIZE', deckKey: target.webDeckKey, webTextPrefs: next });
    }
    return { handled: true, result: { slot: payload.slot, webTextPrefs: next } };
  }

  if (cmd === 'WEB_SET_AUTOPLAY') {
    state.studyPrefs = normalizeStudyPrefs({ ...state.studyPrefs, webAutoPlayOnCut: Boolean(payload.enabled) });
    if (onEffect) await onEffect({ type: 'STUDY_PREFS_PERSIST', studyPrefs: structuredClone(state.studyPrefs) });
    return { handled: true, result: { webAutoPlayOnCut: state.studyPrefs.webAutoPlayOnCut } };
  }

  if (cmd === 'AMRTF_INTERVAL') {
    const target = state[payload.slot];
    if (!target || target.type !== 'web') {
      return { handled: true, error: { ok: false, code: 'SLOT_NOT_WEB', error: `Slot "${payload.slot}" does not hold a web cue`, stateRev: state.stateRev } };
    }
    const loop = Boolean(payload.loop);
    if (payload.action === 'set_loop') {
      const prev = target.meta?.interval || { active: false, startSec: 0, endSec: 0, loop: false };
      const nextIntv = { ...prev, loop };
      target.meta = { ...(target.meta || {}), interval: nextIntv };
      if (target.webDeckKey && state.webDecks?.[target.webDeckKey]) state.webDecks[target.webDeckKey].interval = structuredClone(nextIntv);
      if (onEffect && target.webDeckKey) await onEffect({ type: 'AMRTF_INTERVAL_APPLY', deckKey: target.webDeckKey, action: 'set_loop', startSec: nextIntv.startSec, endSec: nextIntv.endSec, loop });
      return { handled: true, result: { slot: payload.slot, interval: nextIntv } };
    }
    const startSec = Math.max(0, Number(payload.startSec) || 0);
    const endSec = Math.max(0, Number(payload.endSec) || 0);
    if (payload.action === 'start' && endSec <= startSec) {
      return { handled: true, error: { ok: false, code: 'INVALID_INTERVAL', error: 'endSec must be greater than startSec', stateRev: state.stateRev } };
    }
    const nextIntv = payload.action === 'start'
      ? { active: true, startSec, endSec, loop }
      : { active: false, startSec: 0, endSec: 0, loop: false };
    target.meta = { ...(target.meta || {}), interval: nextIntv };
    if (target.webDeckKey && state.webDecks?.[target.webDeckKey]) {
      state.webDecks[target.webDeckKey].interval = structuredClone(nextIntv);
    }
    if (onEffect && target.webDeckKey) {
      await onEffect({ type: 'AMRTF_INTERVAL_APPLY', deckKey: target.webDeckKey, action: payload.action, startSec, endSec, loop });
    }
    return { handled: true, result: { slot: payload.slot, interval: nextIntv } };
  }

  return { handled: false };
}
