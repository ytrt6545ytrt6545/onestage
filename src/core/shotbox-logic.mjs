/**
 * OneStage (壹舞台) — 0-DOM 永久素材庫篩選與 6-Pad Shotbox 快捷盤狀態機
 * 嚴格遵守 Physical UI/Logic Decoupling Law：零 DOM、零瀏覽器 API 引用
 */

export const SHOTBOX_PAD_IDS = Object.freeze([1, 2, 3, 4, 5, 6]);
// 視覺方位對齊數字鍵盤：上列 4, 5, 6 / 底列 1, 2, 3
export const SHOTBOX_VISUAL_PAD_ORDER = Object.freeze([4, 5, 6, 1, 2, 3]);

export const AUTO_FLOW_TYPES = Object.freeze(['ppt', 'pdf', 'word', 'video', 'image', 'web', 'text']);

export const LIBRARY_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'all', label: '全部' }),
  Object.freeze({ id: 'image', label: '🖼️ 圖卡' }),
  Object.freeze({ id: 'video', label: '🎬 影片' }),
  Object.freeze({ id: 'audio', label: '🎵 音訊' }),
  Object.freeze({ id: 'ppt', label: '📑 文件' }),
  Object.freeze({ id: 'text', label: '📝 文字/網頁' })
]);

export function shouldAutoPushToRundown(item) {
  return Boolean(item && typeof item === 'object' && AUTO_FLOW_TYPES.includes(item.type));
}

function toSafePadId(val) {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  const id = Math.trunc(n);
  return id >= 1 && id <= 6 ? id : null;
}

export function getPadShortcutLabel(padId) {
  const safeId = toSafePadId(padId);
  return safeId ? `Ctrl+${safeId}` : '';
}

export function createDefaultShotboxConfig() {
  return {
    triggerMode: 'pvw',
    pads: { 1: null, 2: null, 3: null, 4: null, 5: null, 6: null }
  };
}

export function normalizeShotboxConfig(raw) {
  const base = createDefaultShotboxConfig();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  base.triggerMode = raw.triggerMode === 'pgm' ? 'pgm' : 'pvw';
  const rawPads = raw.pads && typeof raw.pads === 'object' ? raw.pads : {};
  for (const padId of SHOTBOX_PAD_IDS) {
    const entry = rawPads[padId] || rawPads[String(padId)] || null;
    if (entry && typeof entry === 'object' && typeof entry.libraryId === 'string' && entry.libraryId.trim()) {
      base.pads[padId] = {
        libraryId: entry.libraryId.trim(),
        customLabel: typeof entry.customLabel === 'string' ? entry.customLabel.trim().slice(0, 40) : ''
      };
    } else if (typeof entry === 'string' && entry.trim()) {
      base.pads[padId] = { libraryId: entry.trim(), customLabel: '' };
    } else {
      base.pads[padId] = null;
    }
  }
  return base;
}

export function setShotboxTriggerMode(config, mode) {
  const next = normalizeShotboxConfig(config);
  next.triggerMode = mode === 'pgm' ? 'pgm' : 'pvw';
  return next;
}

export function assignShotboxPad(config, padId, libraryId, customLabel = '') {
  const next = normalizeShotboxConfig(config);
  const safePad = toSafePadId(padId);
  if (!safePad) return next;
  const cleanId = typeof libraryId === 'string' ? libraryId.trim() : '';
  if (!cleanId) {
    next.pads[safePad] = null;
    return next;
  }
  next.pads[safePad] = {
    libraryId: cleanId,
    customLabel: typeof customLabel === 'string' ? customLabel.trim().slice(0, 40) : ''
  };
  return next;
}

export function clearShotboxPad(config, padId) {
  return assignShotboxPad(config, padId, '');
}

export function pruneDeletedLibraryFromShotbox(config, validLibraryIds = []) {
  const next = normalizeShotboxConfig(config);
  const validSet = new Set(Array.isArray(validLibraryIds) ? validLibraryIds : []);
  for (const padId of SHOTBOX_PAD_IDS) {
    const slot = next.pads[padId];
    if (slot && !validSet.has(slot.libraryId)) {
      next.pads[padId] = null;
    }
  }
  return next;
}

/**
 * 解析快捷鍵事件：主鍵 Ctrl+1~6（含九宮格）、備援 Alt+1~6
 */
export function resolvePadShortcutFromKeyEvent(ev) {
  const safeEv = ev && typeof ev === 'object' ? ev : {};
  if (safeEv.shiftKey || safeEv.metaKey) return null;
  const isCtrlOnly = Boolean(safeEv.ctrlKey) && !safeEv.altKey;
  const isAltOnly = Boolean(safeEv.altKey) && !safeEv.ctrlKey;
  if (!isCtrlOnly && !isAltOnly) return null;

  const code = typeof safeEv.code === 'string' ? safeEv.code : '';
  const digitMatch = /^(?:Digit|Numpad)([1-6])$/.exec(code);
  if (digitMatch) return Number(digitMatch[1]);

  const key = typeof safeEv.key === 'string' ? safeEv.key : '';
  if (/^[1-6]$/.test(key)) return Number(key);
  return null;
}

export function filterLibraryItems(items = [], category = 'all', searchQuery = '') {
  const safeList = Array.isArray(items) ? items : [];
  const cat = typeof category === 'string' ? category : 'all';
  const q = typeof searchQuery === 'string' ? searchQuery.trim().toLowerCase() : '';

  return safeList.filter((item) => {
    if (!item || typeof item !== 'object') return false;
    if (cat !== 'all') {
      if (cat === 'ppt') {
        if (item.type !== 'ppt' && item.type !== 'pdf' && item.type !== 'word') return false;
      } else if (cat === 'text') {
        if (item.type !== 'text' && item.type !== 'web') return false;
      } else if (item.type !== cat) {
        return false;
      }
    }
    if (q) {
      const hay = `${item.title || ''} ${item.fileName || ''} ${item.source || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function getLibraryTypeBadge(type) {
  switch (type) {
    case 'image':
      return { icon: '🖼️', short: '圖卡', label: '圖片', tone: 'image' };
    case 'video':
      return { icon: '🎬', short: '影片', label: '影片', tone: 'video' };
    case 'audio':
      return { icon: '🎵', short: '音訊', label: '背景音', tone: 'audio' };
    case 'ppt':
      return { icon: '📑', short: 'PPT', label: '簡報', tone: 'ppt' };
    case 'pdf':
      return { icon: '📕', short: 'PDF', label: 'PDF 文件', tone: 'pdf' };
    case 'word':
      return { icon: '📘', short: 'WORD', label: 'Word 文件', tone: 'word' };
    case 'text':
      return { icon: '📝', short: '字卡', label: '文字速投', tone: 'text' };
    case 'web':
      return { icon: '🌐', short: '網頁', label: '內嵌網頁', tone: 'web' };
    default:
      return { icon: '📦', short: '素材', label: '素材', tone: 'default' };
  }
}

export function resolveShotboxPadAction({ padId, shotboxConfig, libraryItems = [], bgAudio = null } = {}) {
  const safePad = toSafePadId(padId);
  if (!safePad) return { action: 'NOOP', reason: 'INVALID_PAD' };
  const norm = normalizeShotboxConfig(shotboxConfig);
  const slot = norm.pads[safePad];
  if (!slot || !slot.libraryId) {
    return { action: 'NOOP', reason: 'EMPTY_PAD', padId: safePad };
  }
  const list = Array.isArray(libraryItems) ? libraryItems : [];
  const item = list.find((it) => it && it.id === slot.libraryId) || null;
  if (!item) {
    return { action: 'NOOP', reason: 'MISSING_ITEM', padId: safePad };
  }
  if (item.type === 'audio') {
    const isStopping = Boolean(bgAudio && bgAudio.playing && bgAudio.libraryId === item.id);
    return {
      action: 'PURE_AUDIO_TOGGLE',
      padId: safePad,
      isStopping,
      item: structuredClone(item)
    };
  }
  return {
    action: norm.triggerMode === 'pgm' ? 'TRIGGER_PGM' : 'TRIGGER_PVW',
    padId: safePad,
    item: structuredClone(item)
  };
}

export function computeShotboxPadStatus({ item, state } = {}) {
  if (!item || typeof item !== 'object') return 'empty';
  const s = state && typeof state === 'object' ? state : {};
  if (item.type === 'audio') {
    if (s.bgAudio?.playing && s.bgAudio.libraryId === item.id) {
      return 'bg-audio-on';
    }
    return 'ready';
  }
  const matchesSlot = (slotState) => {
    if (!slotState || slotState.type === 'idle') return false;
    if (slotState.libraryId && slotState.libraryId === item.id) return true;
    if (slotState.cueId === `lib_${item.id}`) return true;
    if (slotState.source && item.source && slotState.source === item.source && slotState.type === item.type) return true;
    return false;
  };
  if (matchesSlot(s.pgm)) return 'pgm';
  if (matchesSlot(s.pvw)) return 'pvw';
  return 'ready';
}
