/**
 * OneStage (壹舞台) — Windows 原生 Win32 & 登錄檔 C-ABI 橋接器 (koffi)
 * 0 PowerShell、0 .bat、0 外部子進程，直接呼叫 user32 / gdi32 / advapi32。
 */

import koffi from 'koffi';

const user32 = koffi.load('user32.dll');
const gdi32 = koffi.load('gdi32.dll');
const advapi32 = koffi.load('advapi32.dll');

export const WIN_RECT = koffi.struct('WIN_RECT', {
  left: 'int32',
  top: 'int32',
  right: 'int32',
  bottom: 'int32'
});

export const WIN_POINT = koffi.struct('WIN_POINT', {
  x: 'int32',
  y: 'int32'
});

const fnSetProcessDpiAwarenessContext = user32.func('bool __stdcall SetProcessDpiAwarenessContext(intptr_t value)');
const fnIsWindow = user32.func('bool __stdcall IsWindow(intptr_t hWnd)');
const fnShowWindow = user32.func('bool __stdcall ShowWindow(intptr_t hWnd, int32 nCmdShow)');
const fnSetWindowPos = user32.func(
  'bool __stdcall SetWindowPos(intptr_t hWnd, intptr_t hWndInsertAfter, int32 X, int32 Y, int32 cx, int32 cy, uint32 uFlags)'
);
const fnGetWindowRect = user32.func('bool __stdcall GetWindowRect(intptr_t hWnd, _Out_ WIN_RECT *lpRect)');
const fnGetClientRect = user32.func('bool __stdcall GetClientRect(intptr_t hWnd, _Out_ WIN_RECT *lpRect)');
const fnPostMessageW = user32.func('bool __stdcall PostMessageW(intptr_t hWnd, uint32 Msg, uintptr_t wParam, intptr_t lParam)');
const fnGetForegroundWindow = user32.func('intptr_t __stdcall GetForegroundWindow()');
const fnSetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(intptr_t hWnd)');
const fnFindWindowExW = user32.func(
  'intptr_t __stdcall FindWindowExW(intptr_t hWndParent, intptr_t hWndChildAfter, str16 lpszClass, str16 lpszWindow)'
);
const fnGetWindowTextW = user32.func('int32 __stdcall GetWindowTextW(intptr_t hWnd, _Out_ uint16 *lpString, int32 nMaxCount)');
const fnWindowFromPoint = user32.func('intptr_t __stdcall WindowFromPoint(WIN_POINT Point)');
const fnChildWindowFromPointEx = user32.func('intptr_t __stdcall ChildWindowFromPointEx(intptr_t hwnd, WIN_POINT pt, uint32 flags)');
const fnInvalidateRect = user32.func('bool __stdcall InvalidateRect(intptr_t hWnd, void *lpRect, bool bErase)');
const fnGetAncestor = user32.func('intptr_t __stdcall GetAncestor(intptr_t hwnd, uint32 gaFlags)');
const fnGetDC = user32.func('intptr_t __stdcall GetDC(intptr_t hWnd)');
const fnReleaseDC = user32.func('int32 __stdcall ReleaseDC(intptr_t hWnd, intptr_t hDC)');
const fnPrintWindow = user32.func('bool __stdcall PrintWindow(intptr_t hwnd, intptr_t hdcBlt, uint32 nFlags)');

const fnCreateCompatibleDC = gdi32.func('intptr_t __stdcall CreateCompatibleDC(intptr_t hdc)');
const fnCreateCompatibleBitmap = gdi32.func('intptr_t __stdcall CreateCompatibleBitmap(intptr_t hdc, int32 cx, int32 cy)');
const fnSelectObject = gdi32.func('intptr_t __stdcall SelectObject(intptr_t hdc, intptr_t h)');
const fnGetPixel = gdi32.func('uint32 __stdcall GetPixel(intptr_t hdc, int32 x, int32 y)');
const fnDeleteObject = gdi32.func('bool __stdcall DeleteObject(intptr_t ho)');
const fnDeleteDC = gdi32.func('bool __stdcall DeleteDC(intptr_t hdc)');

const fnRegOpenKeyExW = advapi32.func(
  'int32 __stdcall RegOpenKeyExW(uintptr_t hKey, str16 lpSubKey, uint32 ulOptions, uint32 samDesired, _Out_ uintptr_t *phkResult)'
);
const fnRegQueryValueExW = advapi32.func(
  'int32 __stdcall RegQueryValueExW(uintptr_t hKey, str16 lpValueName, void *lpReserved, _Out_ uint32 *lpType, _Out_ uint8 *lpData, _Inout_ uint32 *lpcbData)'
);
const fnRegSetValueExW = advapi32.func(
  'int32 __stdcall RegSetValueExW(uintptr_t hKey, str16 lpValueName, uint32 Reserved, uint32 dwType, const uint8 *lpData, uint32 cbData)'
);
const fnRegCloseKey = advapi32.func('int32 __stdcall RegCloseKey(uintptr_t hKey)');

export const SW_HIDE = 0;
export const SW_SHOWNOACTIVATE = 4;
export const SW_SHOW = 5;
export const SW_SHOWNA = 8;

export const HWND_TOP = 0;
export const HWND_BOTTOM = 1;
export const HWND_TOPMOST = -1;
export const HWND_NOTOPMOST = -2;

export const SWP_NOSIZE = 0x0001;
export const SWP_NOMOVE = 0x0002;
export const SWP_NOZORDER = 0x0004;
export const SWP_NOACTIVATE = 0x0010;
export const SWP_SHOWWINDOW = 0x0040;

const HKEY_CURRENT_USER = 0x80000001;
const KEY_READ = 0x20019;
const KEY_SET_VALUE = 0x0002;
const REG_DWORD = 4;

export function enablePerMonitorDpiV2() {
  try {
    return fnSetProcessDpiAwarenessContext(-4);
  } catch {
    return false;
  }
}

export function isWindow(hwnd) {
  return Boolean(hwnd && fnIsWindow(Number(hwnd)));
}

export function getWindowRect(hwnd) {
  const rect = {};
  if (!hwnd || !fnGetWindowRect(Number(hwnd), rect)) return null;
  return {
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.right - rect.left,
    height: rect.bottom - rect.top
  };
}

/**
 * 將 PowerPoint 放映視窗定位至指定座標（保留所有原生視窗樣式如 WS_CLIPCHILDREN，絕不變白屏）
 */
export function positionSlideShowWindow(hwnd, { x = 40, y = 40, width = 1280, height = 720, bottom = true } = {}) {
  const h = Number(hwnd);
  if (!isWindow(h)) return false;
  fnShowWindow(h, SW_SHOWNOACTIVATE);
  const zTarget = bottom ? HWND_BOTTOM : HWND_NOTOPMOST;
  return fnSetWindowPos(h, zTarget, x, y, width, height, SWP_NOACTIVATE | SWP_SHOWWINDOW);
}

/**
 * 當背景 PowerPoint 推進頁內動畫時，若 Windows DWM 因失焦延遲重繪，可進行毫秒級微喚醒並立即歸還原前景焦點
 */
export function pulseWindowForAnimation(pptHwnd) {
  const h = Number(pptHwnd);
  if (!isWindow(h)) return;
  const prevFg = fnGetForegroundWindow();
  if (prevFg && prevFg !== h) {
    fnSetForegroundWindow(h);
    fnSetForegroundWindow(prevFg);
  }
}

export function getForegroundWindow() {
  return Number(fnGetForegroundWindow() || 0);
}

/**
 * 依歸一化比例座標 (0~1, 0~1) 對背景視窗發送原生左鍵點擊，支援簡報長寬比黑邊換算與子視窗穿透
 */
export function clickWindowAtNormalized(hwnd, normX, normY, slideW = 16, slideH = 9) {
  const h = Number(hwnd);
  if (!isWindow(h)) return false;
  const rect = {};
  if (!fnGetClientRect(h, rect)) return false;
  const w = Math.max(1, rect.right - rect.left);
  const ht = Math.max(1, rect.bottom - rect.top);
  const nx = Math.max(0, Math.min(1, Number(normX) || 0));
  const ny = Math.max(0, Math.min(1, Number(normY) || 0));

  const winAspect = w / ht;
  const slideAspect = slideH > 0 && slideW > 0 ? slideW / slideH : 16 / 9;
  let renderW = w;
  let renderH = ht;
  let offX = 0;
  let offY = 0;
  if (slideAspect > winAspect) {
    renderH = w / slideAspect;
    offY = (ht - renderH) / 2;
  } else if (slideAspect < winAspect) {
    renderW = ht * slideAspect;
    offX = (w - renderW) / 2;
  }

  const cx = Math.min(w - 1, Math.max(0, Math.round(offX + nx * renderW)));
  const cy = Math.min(ht - 1, Math.max(0, Math.round(offY + ny * renderH)));
  const child = Number(fnChildWindowFromPointEx(h, { x: cx, y: cy }, 0) || 0);
  const target = child && isWindow(child) ? child : h;
  const lParam = ((cy & 0xffff) << 16) | (cx & 0xffff);
  fnPostMessageW(target, 0x0200, 0, lParam); // WM_MOUSEMOVE
  fnPostMessageW(target, 0x0201, 1, lParam); // WM_LBUTTONDOWN (MK_LBUTTON = 1)
  fnPostMessageW(target, 0x0202, 0, lParam); // WM_LBUTTONUP
  return true;
}

export function invalidateWindow(hwnd) {
  const h = Number(hwnd);
  if (!isWindow(h)) return false;
  return Boolean(fnInvalidateRect(h, null, false));
}

export function setForegroundWindow(hwnd) {
  if (!isWindow(hwnd)) return false;
  return fnSetForegroundWindow(Number(hwnd));
}

export function getWindowTitle(hwnd) {
  if (!isWindow(hwnd)) return '';
  const buf = new Uint16Array(512);
  const len = fnGetWindowTextW(Number(hwnd), buf, 512);
  if (len <= 0) return '';
  return Buffer.from(buf.subarray(0, len).buffer).toString('utf16le');
}

/**
 * 列出系統目前所有 PowerPoint 放映視窗 (Class = "screenClass") 之 HWND 與標題
 */
export function listSlideShowWindows() {
  const list = [];
  let cur = 0;
  for (let guard = 0; guard < 32; guard++) {
    cur = Number(fnFindWindowExW(0, cur, 'screenClass', null) || 0);
    if (!cur) break;
    list.push({ hwnd: cur, title: getWindowTitle(cur) });
  }
  return list;
}

export function getRootWindowAtPoint(x, y) {
  const h = fnWindowFromPoint({ x: Math.round(x), y: Math.round(y) });
  if (!h) return 0;
  return Number(fnGetAncestor(h, 2) || h);
}

/**
 * 使用 Win32 PrintWindow 取樣視窗像素網格，供真機 E2E 驗證畫面非空白與頁內動畫像素變化 (Δ > 0)
 */
export function sampleWindowPixels(hwnd, grid = 8) {
  const h = Number(hwnd);
  const rect = getWindowRect(h);
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return { ok: false, nonBlackCount: 0, hash: 'empty', samples: [] };
  }
  const screenDc = fnGetDC(0);
  const memDc = fnCreateCompatibleDC(screenDc);
  const bmp = fnCreateCompatibleBitmap(screenDc, rect.width, rect.height);
  const oldObj = fnSelectObject(memDc, bmp);

  const ok = fnPrintWindow(h, memDc, 2); // PW_RENDERFULLCONTENT = 2
  const samples = [];
  let nonBlackCount = 0;

  if (ok) {
    for (let gy = 1; gy <= grid; gy++) {
      for (let gx = 1; gx <= grid; gx++) {
        const px = Math.floor((rect.width * gx) / (grid + 1));
        const py = Math.floor((rect.height * gy) / (grid + 1));
        const color = fnGetPixel(memDc, px, py);
        if (color !== 0 && color !== 0xffffffff) nonBlackCount++;
        samples.push(color);
      }
    }
  }

  fnSelectObject(memDc, oldObj);
  fnDeleteObject(bmp);
  fnDeleteDC(memDc);
  fnReleaseDC(0, screenDc);

  return {
    ok,
    width: rect.width,
    height: rect.height,
    nonBlackCount,
    samples,
    signature: samples.join(',')
  };
}

/**
 * 壓制 PowerPoint「簡報者檢視畫面」避免干擾多螢幕，並回傳還原函式（退場時 100% 恢復使用者原設定）
 */
export function suppressPowerPointPresenterView() {
  const versions = ['16.0', '15.0'];
  const backups = [];

  for (const ver of versions) {
    const subKey = `Software\\Microsoft\\Office\\${ver}\\PowerPoint\\Options`;
    const hkOut = [0];
    if (fnRegOpenKeyExW(HKEY_CURRENT_USER, subKey, 0, KEY_READ | KEY_SET_VALUE, hkOut) === 0 && hkOut[0]) {
      const hKey = hkOut[0];
      for (const name of ['ShowPresenterView', 'UseMonMgr']) {
        const typeOut = [0];
        const dataBuf = Buffer.alloc(4);
        const sizeInOut = [4];
        const qRes = fnRegQueryValueExW(hKey, name, null, typeOut, dataBuf, sizeInOut);
        if (qRes === 0) {
          backups.push({ subKey, name, existed: true, oldVal: dataBuf.readUInt32LE(0) });
        } else {
          backups.push({ subKey, name, existed: false, oldVal: 1 });
        }
        const zeroBuf = Buffer.alloc(4);
        zeroBuf.writeUInt32LE(0, 0);
        fnRegSetValueExW(hKey, name, 0, REG_DWORD, zeroBuf, 4);
      }
      fnRegCloseKey(hKey);
    }
  }

  return function restorePresenterView() {
    for (const item of backups) {
      const hkOut = [0];
      if (fnRegOpenKeyExW(HKEY_CURRENT_USER, item.subKey, 0, KEY_SET_VALUE, hkOut) === 0 && hkOut[0]) {
        const valBuf = Buffer.alloc(4);
        valBuf.writeUInt32LE(item.oldVal, 0);
        fnRegSetValueExW(hkOut[0], item.name, 0, REG_DWORD, valBuf, 4);
        fnRegCloseKey(hkOut[0]);
      }
    }
  };
}
