/**
 * OneStage (壹舞台) — Zoom 會議模式 0-DOM 純邏輯核心（Ticket 01）
 * 嚴格遵守 Physical UI/Logic Decoupling Law：零 DOM、零 Electron 依賴。
 */

export const ZOOM_PROCESS_NAMES = Object.freeze(['zoom.exe', 'cpthost.exe']);

export const WDA_NONE = 0x00;
export const WDA_MONITOR = 0x01;
export const WDA_EXCLUDEFROMCAPTURE = 0x11;

export {
  ZOOM_SHADOW_CLASSES,
  ZOOM_SHARE_TOOLBAR_CLASSES,
  isZoomShadowWin,
  detectZoomSharing,
  computeEvictionTargetRect,
  planVirtualMonitorEvictions,
  buildZoomUiProjection,
  createEmptyZoomState,
  pickBestZoomFocusTarget,
  resolveAutoFlipTarget,
  resolveFocusSwitchTarget,
  computeTopPillBounds
} from './zoom-quarantine-logic.mjs';

/**
 * 從完整路徑或檔名抽取小寫 basename，判斷是否屬於 Zoom / CptHost 相關進程。
 * @param {string} exePathOrName
 * @returns {boolean}
 */
export function isZoomProcessName(exePathOrName = '') {
  const raw = String(exePathOrName || '').trim();
  if (!raw) return false;
  const parts = raw.split(/[\\/]/);
  const base = parts[parts.length - 1].toLowerCase();
  return ZOOM_PROCESS_NAMES.includes(base);
}

/**
 * 正規化矩形物件為 { left, top, right, bottom, width, height }。
 * @param {{ left?: number, top?: number, right?: number, bottom?: number, x?: number, y?: number, width?: number, height?: number } | null} rect
 */
function normalizeRect(rect) {
  if (!rect || typeof rect !== 'object') {
    return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }
  const hasEdges = Number.isFinite(Number(rect.right)) && Number.isFinite(Number(rect.bottom));
  const left = Number.isFinite(Number(rect.left))
    ? Number(rect.left)
    : (Number.isFinite(Number(rect.x)) ? Number(rect.x) : 0);
  const top = Number.isFinite(Number(rect.top))
    ? Number(rect.top)
    : (Number.isFinite(Number(rect.y)) ? Number(rect.y) : 0);
  const right = hasEdges
    ? Number(rect.right)
    : left + (Number.isFinite(Number(rect.width)) ? Number(rect.width) : 0);
  const bottom = hasEdges
    ? Number(rect.bottom)
    : top + (Number.isFinite(Number(rect.height)) ? Number(rect.height) : 0);
  return {
    left,
    top,
    right,
    bottom,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top)
  };
}

/**
 * 計算兩個螢幕矩形的交集寬、高與面積。
 * @param {object} a
 * @param {object} b
 * @returns {{ width: number, height: number, area: number }}
 */
export function computeRectIntersection(a, b) {
  const ra = normalizeRect(a);
  const rb = normalizeRect(b);
  const x1 = Math.max(ra.left, rb.left);
  const y1 = Math.max(ra.top, rb.top);
  const x2 = Math.min(ra.right, rb.right);
  const y2 = Math.min(ra.bottom, rb.bottom);
  const width = Math.max(0, x2 - x1);
  const height = Math.max(0, y2 - y1);
  if (width <= 0 || height <= 0) {
    return { width: 0, height: 0, area: 0 };
  }
  return {
    width,
    height,
    area: width * height
  };
}

/**
 * 判斷目標視窗矩形是否落入指定螢幕矩形內（中心點命中，或重疊面積比例達門檻）。
 * @param {object} winRect
 * @param {object} monRect
 * @param {number} [minOverlapRatio=0.2]
 * @returns {boolean}
 */
export function isRectInMonitor(winRect, monRect, minOverlapRatio = 0.2) {
  const wr = normalizeRect(winRect);
  const mr = normalizeRect(monRect);
  if (wr.width <= 0 || wr.height <= 0 || mr.width <= 0 || mr.height <= 0) {
    return false;
  }
  const cx = wr.left + wr.width / 2;
  const cy = wr.top + wr.height / 2;
  const centerInside = cx >= mr.left && cx < mr.right && cy >= mr.top && cy < mr.bottom;
  if (centerInside) return true;

  const inter = computeRectIntersection(wr, mr);
  if (inter.area <= 0) return false;
  const winArea = wr.width * wr.height;
  return inter.area / winArea >= minOverlapRatio;
}

/**
 * 依進程名、類別、標題、防擷取旗標與尺寸推斷 Zoom 視窗角色提示。
 * @param {object} info
 * @param {boolean} hasExcludeFromCapture
 * @returns {string}
 */
function inferZoomRoleHint(info, hasExcludeFromCapture) {
  const cls = String(info.className || '').toLowerCase();
  const title = String(info.title || '').toLowerCase();
  const exe = String(info.exeName || '').toLowerCase();
  const width = Number(info.rect?.width ?? info.width ?? 0);
  const height = Number(info.rect?.height ?? info.height ?? 0);

  if (
    title.includes('toolbar') ||
    title.includes('工具列') ||
    cls.includes('toolbar') ||
    cls.includes('cptool') ||
    cls.includes('astoolbar') ||
    (exe === 'cpthost.exe' && width >= 180 && height > 0 && height <= 110)
  ) {
    return 'share-toolbar';
  }
  if (
    cls.includes('float') ||
    cls.includes('videoview') ||
    cls.includes('zpfloat') ||
    (width >= 120 && width <= 560 && height >= 80 && height <= 420 && title === '')
  ) {
    return 'float-video';
  }
  if (hasExcludeFromCapture) {
    return 'capture-excluded-overlay';
  }
  if (
    cls.includes('zpmain') ||
    cls.includes('confmulti') ||
    title.includes('zoom meeting') ||
    title.includes('zoom 會議') ||
    (exe === 'zoom.exe' && width >= 640 && height >= 420)
  ) {
    return 'main-meeting';
  }
  return 'other';
}

/**
 * 對單一 Zoom 視窗資訊進行虛擬螢幕與防擷取遮罩分類（不突變原物件）。
 * @param {object} winInfo
 * @param {{ virtualMonitors?: Array<object>, primaryMonitor?: object | null }} [context]
 */
export function classifyZoomWin(winInfo, { virtualMonitors = [], primaryMonitor = null } = {}) {
  const rect = normalizeRect(winInfo.rect || winInfo);
  const displayAffinity = Number(winInfo.displayAffinity ?? 0);
  const hasExcludeFromCapture =
    displayAffinity === WDA_EXCLUDEFROMCAPTURE || displayAffinity === WDA_MONITOR;

  let matchedVirtualMonitor = null;
  for (const mon of virtualMonitors) {
    const monRect = mon?.rect || mon;
    if (isRectInMonitor(rect, monRect)) {
      matchedVirtualMonitor = mon?.deviceName || 'VIRTUAL';
      break;
    }
  }
  const inVirtualMonitor = matchedVirtualMonitor !== null;
  const inPrimaryMonitor = primaryMonitor
    ? isRectInMonitor(rect, primaryMonitor.rect || primaryMonitor)
    : false;

  const baseName = (() => {
    if (winInfo.exeName) return String(winInfo.exeName);
    const parts = String(winInfo.exePath || '').split(/[\\/]/);
    return parts[parts.length - 1] || '';
  })();

  const roleHint = inferZoomRoleHint(
    { ...winInfo, exeName: baseName, rect },
    hasExcludeFromCapture
  );

  return {
    ...winInfo,
    exeName: baseName,
    rect,
    area: rect.width * rect.height,
    displayAffinity,
    hasExcludeFromCapture,
    inVirtualMonitor,
    matchedVirtualMonitor,
    inPrimaryMonitor,
    roleHint
  };
}

/**
 * 過濾並分類所有原始頂層視窗清單，只保留可見、非本進程且屬於 Zoom / CptHost 的項目。
 * 排序規則：落入虛擬螢幕者優先，其次依面積由大到小。
 * @param {Array<object>} rawWins
 * @param {{ excludePid?: number, virtualMonitors?: Array<object>, primaryMonitor?: object | null }} [options]
 */
export function filterZoomWins(
  rawWins = [],
  { excludePid = 0, virtualMonitors = [], primaryMonitor = null } = {}
) {
  const out = [];
  for (const item of rawWins) {
    if (!item || item.visible !== true) continue;
    if (excludePid && Number(item.pid) === Number(excludePid)) continue;
    const rect = normalizeRect(item.rect || item);
    if (rect.width <= 0 || rect.height <= 0) continue;
    if (!isZoomProcessName(item.exePath || item.exeName)) continue;
    out.push(classifyZoomWin({ ...item, rect }, { virtualMonitors, primaryMonitor }));
  }

  out.sort((a, b) => {
    if (a.inVirtualMonitor !== b.inVirtualMonitor) {
      return a.inVirtualMonitor ? -1 : 1;
    }
    return b.area - a.area;
  });
  return out;
}
