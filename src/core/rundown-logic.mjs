/**
 * OneStage (壹舞台) — 0-DOM 課程流程核心邏輯
 * 負責檔案副檔名自動判別、拖曳排序、清空、以及課程流程與背景純放音指令處理。
 */

const PPT_EXT = /\.(pptx?|pptm|ppsx)$/i;
const PDF_EXT = /\.pdf$/i;
const WORD_EXT = /\.docx?$/i;
const IMG_EXT = /\.(png|jpe?g|webp|svg|gif)$/i;
const AUDIO_EXT = /\.(mp3|wav|m4a|ogg|flac|aac)$/i;

export function inferCueTypeFromPath(filePath) {
  const s = String(filePath || '').trim();
  if (PPT_EXT.test(s)) return 'ppt';
  if (PDF_EXT.test(s)) return 'pdf';
  if (WORD_EXT.test(s)) return 'word';
  if (IMG_EXT.test(s)) return 'image';
  if (AUDIO_EXT.test(s)) return 'audio';
  return 'video';
}

export function normalizeRundownList(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((c) => c && typeof c === 'object' && c.id && c.type && c.source)
    .map((c) => ({
      id: String(c.id),
      type: String(c.type),
      title: String(c.title || '未命名素材'),
      source: String(c.source),
      meta: c.meta && typeof c.meta === 'object' ? structuredClone(c.meta) : {}
    }));
}

export function reorderRundownList(list, cueId, toIndex) {
  const fromIdx = list.findIndex((c) => c.id === cueId);
  if (fromIdx < 0) return { ok: false, list };
  const clamped = Math.max(0, Math.min(list.length - 1, Math.round(Number(toIndex) || 0)));
  if (clamped === fromIdx) return { ok: true, list };
  const next = [...list];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(clamped, 0, moved);
  return { ok: true, list: next };
}

export async function handleRundownCommand({ cmd, payload, state, onEffect, nextCueId }) {
  switch (cmd) {
    case 'RUNDOWN_ADD': {
      const id = payload.id || nextCueId();
      const existingIdx = state.rundown.findIndex((c) => c.id === id);
      const item = {
        id,
        type: payload.type,
        title: payload.title,
        source: payload.source,
        meta: payload.meta ? structuredClone(payload.meta) : {}
      };
      if (existingIdx >= 0) state.rundown[existingIdx] = item;
      else state.rundown.push(item);
      if (onEffect) await onEffect({ type: 'RUNDOWN_PERSIST', rundown: state.rundown });
      return { handled: true, result: { cue: structuredClone(item) } };
    }

    case 'RUNDOWN_REMOVE': {
      const beforeLen = state.rundown.length;
      state.rundown = state.rundown.filter((c) => c.id !== payload.cueId);
      if (state.rundown.length === beforeLen) {
        return {
          handled: true,
          error: { ok: false, code: 'CUE_NOT_FOUND', error: `Cue "${payload.cueId}" not found`, stateRev: state.stateRev }
        };
      }
      if (onEffect) await onEffect({ type: 'RUNDOWN_PERSIST', rundown: state.rundown });
      return { handled: true, result: { removed: payload.cueId } };
    }

    case 'RUNDOWN_RENAME': {
      const cleanTitle = String(payload.title || '').trim().slice(0, 80);
      if (!cleanTitle) {
        return {
          handled: true,
          error: { ok: false, code: 'EMPTY_TITLE', error: 'Title cannot be empty', stateRev: state.stateRev }
        };
      }
      const cue = state.rundown.find((c) => c.id === payload.cueId);
      if (!cue) {
        return {
          handled: true,
          error: { ok: false, code: 'CUE_NOT_FOUND', error: `Cue "${payload.cueId}" not found`, stateRev: state.stateRev }
        };
      }
      cue.title = cleanTitle;
      for (const sName of ['pvw', 'pgm']) {
        if (state[sName]?.cueId === payload.cueId) state[sName].title = cleanTitle;
      }
      if (state.bgAudio?.playing && state.bgAudio.source === cue.source) state.bgAudio.title = cleanTitle;
      if (onEffect) await onEffect({ type: 'RUNDOWN_PERSIST', rundown: state.rundown });
      return { handled: true, result: { cueId: payload.cueId, title: cleanTitle } };
    }

    case 'RUNDOWN_REORDER': {
      const res = reorderRundownList(state.rundown, payload.cueId, payload.toIndex);
      if (!res.ok) {
        return {
          handled: true,
          error: { ok: false, code: 'CUE_NOT_FOUND', error: `Cue "${payload.cueId}" not found`, stateRev: state.stateRev }
        };
      }
      state.rundown = res.list;
      if (onEffect) await onEffect({ type: 'RUNDOWN_PERSIST', rundown: state.rundown });
      return { handled: true, result: { order: state.rundown.map((c) => c.id) } };
    }

    case 'RUNDOWN_CLEAR': {
      state.rundown = [];
      if (onEffect) await onEffect({ type: 'RUNDOWN_PERSIST', rundown: state.rundown });
      return { handled: true, result: { cleared: true } };
    }

    case 'BG_AUDIO_PLAY': {
      let item = null;
      if (payload.cueId) {
        item = state.rundown.find((c) => c.id === payload.cueId) || null;
      }
      const source = item ? item.source : String(payload.source || '').trim();
      if (!source) {
        return {
          handled: true,
          error: { ok: false, code: 'AUDIO_SOURCE_REQUIRED', error: '請提供要播放的音訊來源或流程項目', stateRev: state.stateRev }
        };
      }
      const title = item ? item.title : String(payload.title || '背景音訊');
      state.bgAudio = {
        playing: true,
        libraryId: item ? item.id : null,
        title,
        source
      };
      return { handled: true, result: { bgAudio: structuredClone(state.bgAudio) } };
    }

    default:
      return { handled: false };
  }
}
