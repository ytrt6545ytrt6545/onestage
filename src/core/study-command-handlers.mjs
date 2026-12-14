/**
 * OneStage (壹舞台) — 0-DOM 大慈恩手抄稿與廣論智慧網址指令處理模組
 * 嚴格遵守 Physical UI/Logic Decoupling Law：零 DOM、零 Electron 依賴。
 */

import crypto from 'node:crypto';
import { buildAmrtfLessonCue } from './amrtf-series-catalog.mjs';
import { parseWebCueInput } from './web-cue-parser.mjs';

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
        zoomFactor: 1.25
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

  return { handled: false };
}
