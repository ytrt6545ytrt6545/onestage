/**
 * OneStage (壹舞台) — 0-DOM 導播台 4 大區磁吸格線排版邏輯 (AI-Native 同源可控)
 * 4 大區代號：
 * - rundown : 課程流程
 * - shotbox : 6 宮格救場盤
 * - monitors: PVW / CUT / PGM 雙監視器
 * - dock    : 底部多功能塢 (素材庫 / PPT助手 / 手抄廣論 / DSK / AI)
 */

export const LAYOUT_PANELS = Object.freeze(['rundown', 'shotbox', 'monitors', 'dock']);
export const LAYOUT_SLOT_KEYS = Object.freeze(['leftTop', 'leftBottom', 'rightTop', 'rightBottom']);

export const DEFAULT_UI_LAYOUT = Object.freeze({
  slots: Object.freeze({
    leftTop: 'rundown',
    leftBottom: 'shotbox',
    rightTop: 'monitors',
    rightBottom: 'dock'
  }),
  leftWidthPct: 24,
  leftSplitPct: 62,
  rightSplitPct: 62
});

function clampPct(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(min, Math.min(max, n)) * 10) / 10;
}

export function createDefaultUiLayout() {
  return {
    slots: { ...DEFAULT_UI_LAYOUT.slots },
    leftWidthPct: DEFAULT_UI_LAYOUT.leftWidthPct,
    leftSplitPct: DEFAULT_UI_LAYOUT.leftSplitPct,
    rightSplitPct: DEFAULT_UI_LAYOUT.rightSplitPct
  };
}

export function normalizeUiLayout(raw) {
  const base = createDefaultUiLayout();
  if (!raw || typeof raw !== 'object') return base;

  if (raw.slots && typeof raw.slots === 'object') {
    const candidate = {};
    const seen = new Set();
    let valid = true;
    for (const k of LAYOUT_SLOT_KEYS) {
      const p = String(raw.slots[k] || '').trim();
      if (!LAYOUT_PANELS.includes(p) || seen.has(p)) {
        valid = false;
        break;
      }
      seen.add(p);
      candidate[k] = p;
    }
    if (valid && seen.size === LAYOUT_PANELS.length) {
      base.slots = candidate;
    }
  }

  base.leftWidthPct = clampPct(raw.leftWidthPct, 18, 65, base.leftWidthPct);
  base.leftSplitPct = clampPct(raw.leftSplitPct, 20, 80, base.leftSplitPct);
  base.rightSplitPct = clampPct(raw.rightSplitPct, 20, 80, base.rightSplitPct);
  return base;
}

export function swapLayoutPanels(layout, panelA, panelB) {
  const next = normalizeUiLayout(layout);
  if (!LAYOUT_PANELS.includes(panelA) || !LAYOUT_PANELS.includes(panelB) || panelA === panelB) {
    return next;
  }
  const slotA = LAYOUT_SLOT_KEYS.find((k) => next.slots[k] === panelA);
  const slotB = LAYOUT_SLOT_KEYS.find((k) => next.slots[k] === panelB);
  if (slotA && slotB) {
    next.slots[slotA] = panelB;
    next.slots[slotB] = panelA;
  }
  return next;
}

export function applyUiLayoutCommand(currentLayout, payload = {}) {
  if (payload.reset === true) {
    return createDefaultUiLayout();
  }
  let next = normalizeUiLayout(currentLayout);
  if (payload.slots && typeof payload.slots === 'object') {
    next = normalizeUiLayout({ ...next, slots: payload.slots });
  }
  if (payload.swapA && payload.swapB) {
    next = swapLayoutPanels(next, payload.swapA, payload.swapB);
  }
  if (payload.leftWidthPct !== undefined) {
    next.leftWidthPct = clampPct(payload.leftWidthPct, 18, 65, next.leftWidthPct);
  }
  if (payload.leftSplitPct !== undefined) {
    next.leftSplitPct = clampPct(payload.leftSplitPct, 20, 80, next.leftSplitPct);
  }
  if (payload.rightSplitPct !== undefined) {
    next.rightSplitPct = clampPct(payload.rightSplitPct, 20, 80, next.rightSplitPct);
  }
  return next;
}

export const POPOUT_COMMAND_SPECS = Object.freeze({
  PANEL_POPOUT: {
    description: '控制 4 大區塊（課程流程/常用/雙監視器/功能塢）獨立彈出視窗、收合歸位或切換置頂（人類與 AI 同源）',
    params: {
      action: { type: 'string', required: true, enum: ['open', 'close', 'closeAll', 'pin'], desc: 'open 彈出 / close 收回 / closeAll 全部收回 / pin 切換置頂' },
      panelId: { type: 'string', required: false, enum: LAYOUT_PANELS, desc: '區塊代號 (rundown / shotbox / monitors / dock；closeAll 可省略)' },
      pinned: { type: 'boolean', required: false, desc: 'action=pin 時指定是否置頂（省略則自動切換）' }
    }
  }
});

export function createDefaultPopoutsState() {
  return {
    rundown: { open: false, pinned: false },
    shotbox: { open: false, pinned: false },
    monitors: { open: false, pinned: false },
    dock: { open: false, pinned: false }
  };
}

export function normalizePopoutsState(raw) {
  const base = createDefaultPopoutsState();
  if (!raw || typeof raw !== 'object') return base;
  for (const id of LAYOUT_PANELS) {
    const entry = raw[id];
    if (entry && typeof entry === 'object') {
      const open = Boolean(entry.open);
      base[id] = { open, pinned: open && Boolean(entry.pinned) };
    }
  }
  return base;
}

export function applyPopoutCommand(currentPopouts, payload = {}) {
  const next = normalizePopoutsState(currentPopouts);
  const action = payload.action;
  if (action === 'closeAll') {
    return { ok: true, popouts: createDefaultPopoutsState(), pinned: false };
  }
  const panelId = payload.panelId;
  if (!LAYOUT_PANELS.includes(panelId)) {
    return { ok: false, code: 'MISSING_PARAM', error: `PANEL_POPOUT action "${action}" requires valid panelId` };
  }
  if (action === 'open') {
    next[panelId] = { open: true, pinned: Boolean(next[panelId].pinned) };
    return { ok: true, popouts: next, pinned: next[panelId].pinned };
  }
  if (action === 'close') {
    next[panelId] = { open: false, pinned: false };
    return { ok: true, popouts: next, pinned: false };
  }
  if (action === 'pin') {
    if (!next[panelId].open) {
      return { ok: false, code: 'PANEL_NOT_POPPED', error: `Panel "${panelId}" is not popped out` };
    }
    const nextPinned = typeof payload.pinned === 'boolean' ? payload.pinned : !next[panelId].pinned;
    next[panelId] = { open: true, pinned: nextPinned };
    return { ok: true, popouts: next, pinned: nextPinned };
  }
  return { ok: false, code: 'INVALID_ACTION', error: `Unknown PANEL_POPOUT action "${action}"` };
}

export async function handlePopoutCommand({ cmd, payload, state, onEffect }) {
  if (cmd !== 'PANEL_POPOUT') return { handled: false };
  const res = applyPopoutCommand(state.popouts, payload);
  if (!res.ok) {
    return { handled: true, error: { ok: false, code: res.code, error: res.error, stateRev: state.stateRev } };
  }
  state.popouts = res.popouts;
  if (onEffect) {
    const applied = await onEffect({
      type: 'PANEL_POPOUT_APPLY',
      action: payload.action,
      panelId: payload.panelId || '',
      pinned: res.pinned
    });
    if (applied && typeof applied === 'object') {
      state.popouts = normalizePopoutsState(applied);
    }
  }
  return { handled: true, result: { popouts: structuredClone(state.popouts) } };
}
