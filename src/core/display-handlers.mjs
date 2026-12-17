/**
 * OneStage (壹舞台) — 0-DOM 顯示拓撲指令處理器（T-06）
 * 真正探測／啟停由主進程 display 卡匣負責，這裡只透過 DISPLAY_OP effect 呼叫並維護 state.displayTopology。
 */

import { classifyDisplayTopology } from './virtual-display-logic.mjs';
import { fail } from './stage-handler-utils.mjs';

export function emptyDisplayTopology() {
  return {
    ...classifyDisplayTopology({}),
    screens: [],
    targetMode: 'auto',
    effectiveStage: null,
    virtualInstanceId: '',
    updatedAt: 0,
    lastError: null
  };
}

const OP_BY_CMD = {
  DISPLAY_TOPOLOGY: 'status',
  DISPLAY_VIRTUAL_ENABLE: 'enable',
  DISPLAY_VIRTUAL_DISABLE: 'disable',
  DISPLAY_SET_TARGET: 'setTarget'
};

export async function handleDisplayCommand({ cmd, payload, state, onEffect }) {
  if (!OP_BY_CMD[cmd]) return { handled: false };
  if (!onEffect) return fail('DISPLAY_EFFECT_UNAVAILABLE', '目前環境沒有顯示管理卡匣（非主進程）', state);
  const out = await onEffect({ type: 'DISPLAY_OP', op: OP_BY_CMD[cmd], mode: payload.mode });
  if (!out) return fail('DISPLAY_OP_FAILED', '顯示管理操作無回應', state);
  const { ok, code, error, alreadyPhysical, noop, ...topology } = out;
  if (topology.mode) {
    state.displayTopology = { ...topology, lastError: ok ? null : { code, error }, updatedAt: topology.updatedAt || Date.now() };
  }
  if (!ok) return fail(code || 'DISPLAY_OP_FAILED', error || '顯示管理操作失敗', state);
  return {
    handled: true,
    result: { mode: state.displayTopology?.mode, isVirtualActive: state.displayTopology?.isVirtualActive, alreadyPhysical: Boolean(alreadyPhysical), noop: Boolean(noop) }
  };
}
