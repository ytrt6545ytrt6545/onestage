/**
 * OneStage (壹舞台) — 0-DOM 指令處理共用小工具（失敗回應、整數夾持、文件縮放復位、背景音切換）
 */

export function fail(code, error, state) {
  return { handled: true, error: { ok: false, code, error, stateRev: state.stateRev } };
}

export function clampInt(val, min, max) {
  return Math.max(min, Math.min(max, Math.trunc(val)));
}

export function resetSlotDocZoom(slot) {
  slot.zoom = 1;
  slot.panX = 0;
  slot.panY = 0;
}

export function toggleBgAudio(state, item) {
  const isSamePlaying = Boolean(
    state.bgAudio.playing &&
      (state.bgAudio.libraryId === item.id || (state.bgAudio.source && state.bgAudio.source === item.source))
  );
  if (isSamePlaying) {
    state.bgAudio = { playing: false, libraryId: null, title: '', source: '' };
  } else {
    state.bgAudio = {
      playing: true,
      libraryId: item.id,
      title: item.title,
      source: item.source
    };
  }
  return { bgAudio: structuredClone(state.bgAudio) };
}
