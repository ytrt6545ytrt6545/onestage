/**
 * OneStage (壹舞台) — 舞台外送螢幕挑選（0-DOM 純函式）
 * 多個副螢幕並存時（例如：實體投影機 ＋ 虛擬螢幕驅動），舞台應優先全螢幕到「實體」螢幕；
 * 只有在沒有實體副螢幕時才退而使用虛擬螢幕。
 */

import { isVirtualMonitorIdentifier } from './virtual-display-logic.mjs';

/**
 * @param {Array<{id:number,label?:string,bounds:{width:number,height:number}}>} all Electron displays
 * @param {{id:number}} primary 主螢幕
 * @returns {object|null} 要放舞台的副螢幕；沒有副螢幕回 null
 */
export function pickExternalDisplay(all = [], primary = null) {
  const secondaries = (all || []).filter((d) => d && d.id !== primary?.id);
  if (secondaries.length === 0) return null;
  const area = (d) => Number(d.bounds?.width || 0) * Number(d.bounds?.height || 0);
  const isVirtual = (d) => isVirtualMonitorIdentifier(d.label);
  // 排序：實體優先 ➔ 面積大者優先 ➔ 原順序（穩定）
  return [...secondaries]
    .map((d, i) => ({ d, i }))
    .sort((a, b) => (isVirtual(a.d) - isVirtual(b.d)) || (area(b.d) - area(a.d)) || (a.i - b.i))[0].d;
}
