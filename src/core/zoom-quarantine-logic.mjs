/**
 * OneStage (壹舞台) — Zoom 虛擬螢幕淨空結界與狀態投影 0-DOM 核心（Ticket 02）
 * 嚴格遵守 Physical UI/Logic Decoupling Law：零 DOM、零 Electron 依賴。
 */

export const ZOOM_SHADOW_CLASSES = Object.freeze(['zoomshadowframeclass']);
export const ZOOM_SHARE_TOOLBAR_CLASSES = Object.freeze(['zpfloattoolbarclass']);

const EVICT_MARGIN_RIGHT = 16;
const EVICT_MARGIN_TOP = 40;
const EVICT_MARGIN_BOTTOM = 16;
const EVICT_STAGGER_PX = 28;
const COOLDOWN_WINDOW_MS = 10000;
const COOLDOWN_PAUSE_MS = 15000;

function toRect(rect) {
  if (!rect || typeof rect !== 'object') {
    return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }
  const hasEdges = Number.isFinite(Number(rect.right)) && Number.isFinite(Number(rect.bottom));
  const left = Number.isFinite(Number(rect.left)) ? Number(rect.left) : (Number.isFinite(Number(rect.x)) ? Number(rect.x) : 0);
  const top = Number.isFinite(Number(rect.top)) ? Number(rect.top) : (Number.isFinite(Number(rect.y)) ? Number(rect.y) : 0);
  const right = hasEdges ? Number(rect.right) : left + (Number.isFinite(Number(rect.width)) ? Number(rect.width) : 0);
  const bottom = hasEdges ? Number(rect.bottom) : top + (Number.isFinite(Number(rect.height)) ? Number(rect.height) : 0);
  return { left, top, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

/**
 * 判斷是否為純陰影附著層（ZoomShadowFrameClass），驅離時略過讓本體帶動即可。
 */
export function isZoomShadowWin(winInfo) {
  const cls = String(winInfo?.className || '').toLowerCase();
  return ZOOM_SHADOW_CLASSES.includes(cls);
}

/**
 * 判斷 Zoom 目前是否處於畫面分享狀態（Ticket 01 實機鐵證：ZPFloatToolbarClass）。
 */
export function detectZoomSharing(zoomWins = []) {
  for (const w of zoomWins) {
    if (!w) continue;
    const cls = String(w.className || '').toLowerCase();
    const title = String(w.title || '').toLowerCase();
    if (ZOOM_SHARE_TOOLBAR_CLASSES.includes(cls)) return true;
    if (
      title.includes('畫面分享會議控制項') ||
      title.includes('screen sharing meeting controls') ||
      title.includes('you are screen sharing')
    ) {
      return true;
    }
    if (w.roleHint === 'share-toolbar') return true;
  }
  return false;
}

/**
 * 計算被驅離視窗在主螢幕工作區的安全落點（右上角、避開頂邊藥丸預留區、多筆階梯錯開）。
 */
export function computeEvictionTargetRect(winRect, primaryWorkRect, slotIndex = 0) {
  const wr = toRect(winRect);
  const work = toRect(primaryWorkRect);
  const maxW = Math.max(120, work.width - EVICT_MARGIN_RIGHT * 2);
  const maxH = Math.max(80, work.height - EVICT_MARGIN_TOP - EVICT_MARGIN_BOTTOM);
  const width = Math.min(wr.width || 320, maxW);
  const height = Math.min(wr.height || 180, maxH);

  const offset = Math.max(0, Number(slotIndex) || 0) * EVICT_STAGGER_PX;
  const rawX = work.right - EVICT_MARGIN_RIGHT - width - offset;
  const rawY = work.top + EVICT_MARGIN_TOP + offset;

  const minX = work.left + EVICT_MARGIN_RIGHT;
  const maxX = Math.max(minX, work.right - width - EVICT_MARGIN_RIGHT);
  const minY = work.top + EVICT_MARGIN_TOP;
  const maxY = Math.max(minY, work.bottom - height - EVICT_MARGIN_BOTTOM);

  return {
    x: Math.round(Math.max(minX, Math.min(maxX, rawX))),
    y: Math.round(Math.max(minY, Math.min(maxY, rawY))),
    width: Math.round(width),
    height: Math.round(height)
  };
}

/**
 * 規劃虛擬螢幕淨空結界的驅離動作（含陰影層略過、實體副螢幕保護與防 Ping-Pong 冷卻）。
 */
export function planVirtualMonitorEvictions(
  zoomWins = [],
  {
    primaryMonitor = null,
    virtualMonitors = [],
    excludePid = 0,
    cooldownMap = new Map(),
    nowMs = Date.now(),
    cooldownMs = 2000,
    maxAttempts = 3
  } = {}
) {
  if (!primaryMonitor || !Array.isArray(virtualMonitors) || virtualMonitors.length === 0) {
    return { actions: [], skippedCooldown: 0, skippedShadow: 0 };
  }
  const primaryWork = primaryMonitor.workRect || primaryMonitor.rect || primaryMonitor;
  const actions = [];
  let skippedCooldown = 0;
  let skippedShadow = 0;

  for (const w of zoomWins) {
    if (!w || !w.inVirtualMonitor) continue;
    if (excludePid && Number(w.pid) === Number(excludePid)) continue;
    if (isZoomShadowWin(w)) {
      skippedShadow += 1;
      continue;
    }

    const rec = cooldownMap.get(w.hwnd);
    if (rec) {
      if (rec.pausedUntil && nowMs < rec.pausedUntil) {
        skippedCooldown += 1;
        continue;
      }
      if (nowMs - rec.lastMovedAt < cooldownMs) {
        skippedCooldown += 1;
        continue;
      }
      const recent = (rec.attempts || []).filter((t) => nowMs - t < COOLDOWN_WINDOW_MS);
      if (recent.length >= maxAttempts) {
        cooldownMap.set(w.hwnd, { ...rec, attempts: recent, pausedUntil: nowMs + COOLDOWN_PAUSE_MS });
        skippedCooldown += 1;
        continue;
      }
    }

    const target = computeEvictionTargetRect(w.rect, primaryWork, actions.length);
    actions.push({
      hwnd: w.hwnd,
      hwndHex: w.hwndHex || `0x${Number(w.hwnd).toString(16)}`,
      className: w.className || '',
      title: w.title || '',
      fromRect: toRect(w.rect),
      targetX: target.x,
      targetY: target.y,
      width: target.width,
      height: target.height
    });
  }

  return { actions, skippedCooldown, skippedShadow };
}

/**
 * 推導頂列 Zoom 狀態膠囊顯示文字與色調。
 */
export function buildZoomUiProjection(zoomState = {}) {
  const enabled = Boolean(zoomState.enabled);
  const zoomRunning = Boolean(zoomState.zoomRunning);
  const sharing = Boolean(zoomState.sharing);

  if (!enabled) {
    if (zoomRunning && sharing) return { pillText: '🔴 Zoom 分享中', pillTone: 'sharing' };
    if (zoomRunning) return { pillText: 'Zoom 運作中', pillTone: 'idle' };
    return { pillText: 'Zoom 模式', pillTone: 'idle' };
  }
  if (sharing) return { pillText: '🔴 Zoom 分享中', pillTone: 'sharing' };
  if (zoomRunning) return { pillText: '⚪ Zoom 人臉中', pillTone: 'meeting' };
  return { pillText: '🎥 Zoom 待命', pillTone: 'standby' };
}

export function createEmptyZoomState() {
  return {
    enabled: false,
    zoomRunning: false,
    sharing: false,
    activeApp: 'onestage',
    pillVisible: false,
    altSHint: '',
    quarantineEnabled: true,
    autoFlip: true,
    autoPauseOnStopShare: true,
    onVirtualCount: 0,
    lastEvictedCount: 0,
    totalEvictedCount: 0,
    skippedCooldown: 0,
    detectedCount: 0,
    lastFlipTarget: null,
    lastFlipAt: 0,
    pillText: 'Zoom 模式',
    pillTone: 'idle',
    updatedAt: 0,
    lastError: null
  };
}

/**
 * 從多個 Zoom 可見視窗中選出最適合作為前景焦點的目標（會議主窗 > 大廳 > 其他非輔助視窗）。
 * allowLobby=false 時排除 Zoom Workplace 登入大廳，避免誤彈未登入頁。
 */
export function pickBestZoomFocusTarget(zoomWins = [], { allowLobby = true } = {}) {
  const candidates = [];
  const fallback = [];
  for (const w of zoomWins) {
    if (!w || !w.hwnd) continue;
    if (isZoomShadowWin(w)) continue;
    const cls = String(w.className || '').toLowerCase();
    const title = String(w.title || '').toLowerCase();
    const isLobby = cls.includes('zpptenhance') || title.includes('zoom workplace');
    if (!allowLobby && isLobby) continue;
    const height = Number(w.rect?.height ?? w.height ?? 0);
    if (cls.includes('zpsetting')) continue;
    if (cls.includes('zmeetingnotification')) continue;
    if (ZOOM_SHARE_TOOLBAR_CLASSES.includes(cls) || (height > 0 && height <= 40)) continue;
    fallback.push(w);

    let rank = 3;
    if (
      cls.includes('zpmain') ||
      cls.includes('confmulti') ||
      cls.includes('zpcontentview') ||
      title.includes('zoom meeting') ||
      title.includes('zoom 會議')
    ) {
      rank = 1;
    } else if (isLobby) {
      rank = 2;
    }
    const area = Number(w.area ?? ((w.rect?.width || 0) * height));
    candidates.push({ win: w, rank, area });
  }
  if (candidates.length > 0) {
    candidates.sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : b.area - a.area));
    return candidates[0].win;
  }
  return fallback[0] || null;
}

/**
 * 依分享狀態邊緣變化決定是否執行自動翻轉。
 * 僅在剛進入分享（false -> true）時把 OneStage 帶上前景；
 * Zoom 浮動工具列會自動收合隱藏，因此背景輪詢絕不在 true -> false 時自動彈出 Zoom 或停音。
 * @returns {'onestage' | null}
 */
export function resolveAutoFlipTarget({ prevSharing, nextSharing, enabled = false, autoFlip = true } = {}) {
  if (!enabled || !autoFlip) return null;
  if (Boolean(prevSharing) === Boolean(nextSharing)) return null;
  return nextSharing ? 'onestage' : null;
}

/**
 * 決定 Zoom ⇄ OneStage 專屬秒切目標（完全跳過其他無關程式）。
 * @returns {'zoom' | 'onestage'}
 */
export function resolveFocusSwitchTarget({
  requestedTarget = 'toggle',
  foregroundPid = 0,
  selfPid = 0,
  activeApp = 'onestage'
} = {}) {
  if (requestedTarget === 'zoom') return 'zoom';
  if (requestedTarget === 'onestage') return 'onestage';
  if (foregroundPid && selfPid) {
    return Number(foregroundPid) === Number(selfPid) ? 'zoom' : 'onestage';
  }
  return activeApp === 'onestage' ? 'zoom' : 'onestage';
}

/**
 * 計算主螢幕頂邊正中央極小懸浮藥丸的幾何座標，確保不溢出工作區。
 */
export function computeTopPillBounds(primaryWorkRect, pillWidth = 256, pillHeight = 32) {
  const work = toRect(primaryWorkRect);
  const w = Math.min(Math.max(160, Math.round(pillWidth)), Math.max(160, Math.round(work.width - 16)));
  const h = Math.max(24, Math.round(pillHeight));
  const rawX = work.left + (work.width - w) / 2;
  const x = Math.round(Math.max(work.left, Math.min(work.right - w, rawX)));
  const y = Math.round(work.top + 4);
  return { x, y, width: w, height: h };
}
