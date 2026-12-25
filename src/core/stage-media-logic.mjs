/**
 * OneStage (壹舞台) — 0-DOM 舞台影片結尾行為與主視覺純邏輯
 * 預設影片播完停在最後一格（hold），不再強制重播；可切換黑畫面（black）、
 * 顯現主視覺（keyvisual）或循環（loop）。
 */

export const VIDEO_END_ACTIONS = Object.freeze(['hold', 'black', 'keyvisual', 'loop']);

export const DEFAULT_STAGE_MEDIA = Object.freeze({
  videoEndAction: 'hold',
  keyVisualSource: '',
  keyVisualTitle: ''
});

/**
 * 正規化舞台媒體設定（非法值自動退回預設 hold）。
 */
export function normalizeStageMedia(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const action = VIDEO_END_ACTIONS.includes(src.videoEndAction) ? src.videoEndAction : 'hold';
  const keyVisualSource = typeof src.keyVisualSource === 'string' ? src.keyVisualSource.trim() : '';
  const keyVisualTitle = typeof src.keyVisualTitle === 'string' ? src.keyVisualTitle.trim() : '';
  return {
    videoEndAction: action,
    keyVisualSource,
    keyVisualTitle
  };
}

/**
 * 依據影片結束設定回傳舞台應該派發的指令描述；loop 模式回傳 null（交給 HTML5 loop）。
 */
export function resolveVideoEndedDispatch(stageMedia) {
  const norm = normalizeStageMedia(stageMedia);
  switch (norm.videoEndAction) {
    case 'loop':
      return null;
    case 'black':
      return { cmd: 'DECK_BLACKOUT', active: true };
    case 'keyvisual':
      return { cmd: 'MEDIA_CONTROL', slot: 'pgm', action: 'ended_to_idle' };
    case 'hold':
    default:
      return { cmd: 'MEDIA_CONTROL', slot: 'pgm', action: 'pause' };
  }
}
