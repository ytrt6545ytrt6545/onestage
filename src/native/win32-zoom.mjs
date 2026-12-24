/**
 * OneStage (壹舞台) — Win32 原生 Zoom 視窗與螢幕拓撲唯讀探測器（Ticket 01）
 * 全程純 Node + koffi 呼叫 user32.dll / kernel32.dll，0 PowerShell、0 .bat、0 寫入操作。
 */

import path from 'node:path';
import koffi from 'koffi';
import { WIN_RECT, SWP_NOSIZE, SWP_NOZORDER, SWP_NOACTIVATE, getForegroundWindow } from './win32.mjs';
import { enumDisplayAdapters } from './win32-display.mjs';
import { isVirtualMonitorIdentifier } from '../core/virtual-display-logic.mjs';
import { filterZoomWins } from '../core/zoom-meeting-logic.mjs';

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');

const MONITORINFOEXW = koffi.struct('ZOOM_MONITORINFOEXW', {
  cbSize: 'uint32',
  rcMonitor: WIN_RECT,
  rcWork: WIN_RECT,
  dwFlags: 'uint32',
  szDevice: koffi.array('char16', 32, 'String')
});

const ZoomEnumWinProc = koffi.proto('bool __stdcall ZoomEnumWinProc(intptr_t hWnd, intptr_t lParam)');
const ZoomEnumMonProc = koffi.proto(
  'bool __stdcall ZoomEnumMonProc(intptr_t hMonitor, intptr_t hdcMonitor, void *lprcMonitor, intptr_t dwData)'
);

const fnEnumWindows = user32.func('bool __stdcall EnumWindows(ZoomEnumWinProc *lpEnumFunc, intptr_t lParam)');
const fnIsWindowVisible = user32.func('bool __stdcall IsWindowVisible(intptr_t hWnd)');
const fnGetWindowThreadProcessId = user32.func(
  'uint32 __stdcall GetWindowThreadProcessId(intptr_t hWnd, _Out_ uint32 *lpdwProcessId)'
);
const fnGetClassNameW = user32.func(
  'int32 __stdcall GetClassNameW(intptr_t hWnd, _Out_ uint16 *lpClassName, int32 nMaxCount)'
);
const fnGetWindowTextW = user32.func(
  'int32 __stdcall GetWindowTextW(intptr_t hWnd, _Out_ uint16 *lpString, int32 nMaxCount)'
);
const fnGetWindowRect = user32.func('bool __stdcall GetWindowRect(intptr_t hWnd, _Out_ WIN_RECT *lpRect)');
const fnGetWindowLongPtrW = user32.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hWnd, int32 nIndex)');
const fnGetWindowDisplayAffinity = user32.func(
  'bool __stdcall GetWindowDisplayAffinity(intptr_t hWnd, _Out_ uint32 *pdwAffinity)'
);
const fnEnumDisplayMonitors = user32.func(
  'bool __stdcall EnumDisplayMonitors(intptr_t hdc, void *lprcClip, ZoomEnumMonProc *lpfnEnum, intptr_t dwData)'
);
const fnGetMonitorInfoW = user32.func(
  'bool __stdcall GetMonitorInfoW(intptr_t hMonitor, _Inout_ ZOOM_MONITORINFOEXW *lpmi)'
);
const fnSetWindowPos = user32.func(
  'bool __stdcall SetWindowPos(intptr_t hWnd, intptr_t hWndInsertAfter, int32 X, int32 Y, int32 cx, int32 cy, uint32 uFlags)'
);
const fnIsIconic = user32.func('bool __stdcall IsIconic(intptr_t hWnd)');
const fnShowWindow = user32.func('bool __stdcall ShowWindow(intptr_t hWnd, int32 nCmdShow)');
const fnBringWindowToTop = user32.func('bool __stdcall BringWindowToTop(intptr_t hWnd)');
const fnSetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(intptr_t hWnd)');
const fnKeybdEvent = user32.func('void __stdcall keybd_event(uint8 bVk, uint8 bScan, uint32 dwFlags, uintptr_t dwExtraInfo)');

const SW_RESTORE = 9;
const VK_MENU = 0x12;
const VK_S = 0x53;
const KEYEVENTF_KEYUP = 0x0002;

const fnOpenProcess = kernel32.func(
  'intptr_t __stdcall OpenProcess(uint32 dwDesiredAccess, bool bInheritHandle, uint32 dwProcessId)'
);
const fnQueryFullProcessImageNameW = kernel32.func(
  'bool __stdcall QueryFullProcessImageNameW(intptr_t hProcess, uint32 dwFlags, _Out_ uint16 *lpExeName, _Inout_ uint32 *lpdwSize)'
);
const fnCloseHandle = kernel32.func('bool __stdcall CloseHandle(intptr_t hObject)');

const MONITORINFOF_PRIMARY = 0x1;
const GWL_STYLE = -16;
const GWL_EXSTYLE = -20;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

function readUtf16Buffer(arr, maxLen) {
  let end = arr.length;
  if (typeof maxLen === 'number' && maxLen >= 0 && maxLen < end) {
    end = maxLen;
  }
  const codes = [];
  for (let i = 0; i < end; i++) {
    const code = arr[i];
    if (code === 0) break;
    codes.push(code);
  }
  return codes.length ? String.fromCharCode(...codes) : '';
}

function queryWinClass(hwnd) {
  const buf = new Uint16Array(256);
  const len = fnGetClassNameW(hwnd, buf, buf.length);
  return len > 0 ? readUtf16Buffer(buf, len) : '';
}

function queryWinTitle(hwnd) {
  const buf = new Uint16Array(512);
  const len = fnGetWindowTextW(hwnd, buf, buf.length);
  return len > 0 ? readUtf16Buffer(buf, len) : '';
}

function queryProcessExePath(pid, cache) {
  if (!pid) return '';
  if (cache.has(pid)) return cache.get(pid);
  let exePath = '';
  const hProc = fnOpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
  if (hProc) {
    try {
      const buf = new Uint16Array(1024);
      const sizeOut = [buf.length];
      if (fnQueryFullProcessImageNameW(hProc, 0, buf, sizeOut)) {
        exePath = readUtf16Buffer(buf, sizeOut[0]);
      }
    } finally {
      fnCloseHandle(hProc);
    }
  }
  cache.set(pid, exePath);
  return exePath;
}

function toRectObj(r) {
  const left = Number(r?.left ?? 0);
  const top = Number(r?.top ?? 0);
  const right = Number(r?.right ?? 0);
  const bottom = Number(r?.bottom ?? 0);
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

/**
 * 列舉目前所有附著於桌面的顯示器矩形，並交叉比對 adapter / monitor 識別虛擬螢幕。
 */
export function listMonitorRects() {
  const adapters = enumDisplayAdapters();
  const adapterByName = new Map();
  for (const a of adapters) {
    if (a?.adapterName) adapterByName.set(String(a.adapterName).toUpperCase(), a);
  }

  const monitors = [];
  const cb = koffi.register((hMonitor) => {
    const info = {
      cbSize: koffi.sizeof(MONITORINFOEXW),
      rcMonitor: { left: 0, top: 0, right: 0, bottom: 0 },
      rcWork: { left: 0, top: 0, right: 0, bottom: 0 },
      dwFlags: 0,
      szDevice: ''
    };
    if (fnGetMonitorInfoW(hMonitor, info)) {
      const deviceName = String(info.szDevice || '');
      const adapter = adapterByName.get(deviceName.toUpperCase()) || null;
      const firstMon = adapter?.monitors?.[0] || null;
      const ids = [
        adapter?.adapterString,
        firstMon?.friendlyName,
        firstMon?.deviceId,
        firstMon?.devicePath
      ].filter(Boolean);
      const isVirtual = ids.some((id) => isVirtualMonitorIdentifier(id));

      monitors.push({
        deviceName,
        isPrimary: Boolean(info.dwFlags & MONITORINFOF_PRIMARY),
        isVirtual,
        adapterString: adapter?.adapterString || '',
        monitorFriendlyName: firstMon?.friendlyName || '',
        rect: toRectObj(info.rcMonitor),
        workRect: toRectObj(info.rcWork)
      });
    }
    return true;
  }, koffi.pointer(ZoomEnumMonProc));

  try {
    fnEnumDisplayMonitors(0, null, cb, 0);
  } finally {
    koffi.unregister(cb);
  }
  return monitors;
}

/**
 * 列舉所有可見頂層視窗之原始 Win32 資訊（唯讀）。
 */
export function listVisibleWinsRaw() {
  const pidExeCache = new Map();
  const results = [];

  const cb = koffi.register((hwnd) => {
    const h = Number(hwnd || 0);
    if (!h || !fnIsWindowVisible(h)) return true;

    const pidOut = [0];
    fnGetWindowThreadProcessId(h, pidOut);
    const pid = Number(pidOut[0] || 0);

    const rectOut = {};
    if (!fnGetWindowRect(h, rectOut)) return true;
    const rect = toRectObj(rectOut);
    if (rect.width <= 0 || rect.height <= 0) return true;

    const affinityOut = [0];
    const hasAffinity = fnGetWindowDisplayAffinity(h, affinityOut);
    const exePath = queryProcessExePath(pid, pidExeCache);
    const exeName = exePath ? path.basename(exePath) : '';

    let style = 0;
    let exStyle = 0;
    try {
      style = Number(fnGetWindowLongPtrW(h, GWL_STYLE) || 0);
      exStyle = Number(fnGetWindowLongPtrW(h, GWL_EXSTYLE) || 0);
    } catch {
      style = 0;
      exStyle = 0;
    }

    results.push({
      hwnd: h,
      hwndHex: `0x${h.toString(16)}`,
      pid,
      exePath,
      exeName,
      className: queryWinClass(h),
      title: queryWinTitle(h),
      rect,
      visible: true,
      style,
      exStyle,
      displayAffinity: hasAffinity ? Number(affinityOut[0] || 0) : 0
    });
    return true;
  }, koffi.pointer(ZoomEnumWinProc));

  try {
    fnEnumWindows(cb, 0);
  } finally {
    koffi.unregister(cb);
  }
  return results;
}

/**
 * 執行一次唯讀 Zoom 視窗與螢幕拓撲探測。
 * @param {{ excludePid?: number }} [options]
 */
export function probeZoomWindows({ excludePid = process.pid } = {}) {
  const monitors = listMonitorRects();
  const virtualMonitors = monitors.filter((m) => m.isVirtual);
  const primaryMonitor = monitors.find((m) => m.isPrimary) || monitors[0] || null;
  const rawWins = listVisibleWinsRaw();
  const wins = filterZoomWins(rawWins, { excludePid, virtualMonitors, primaryMonitor });
  const onVirtualMonitor = wins.filter((w) => w.inVirtualMonitor);

  return {
    timestamp: Date.now(),
    monitors,
    virtualMonitors,
    primaryMonitor,
    zoomRunning: wins.length > 0,
    windows: wins,
    onVirtualMonitor
  };
}

/**
 * 將指定 Zoom 視窗平滑搬回主螢幕安全落點（不搶焦點、不改尺寸與樣式）。
 * @param {number} hwnd
 * @param {{ x: number, y: number }} pos
 * @returns {boolean}
 */
export function moveZoomWindowTo(hwnd, { x, y } = {}) {
  const h = Number(hwnd || 0);
  if (!h || !Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) return false;
  return Boolean(
    fnSetWindowPos(
      h,
      0,
      Math.round(Number(x)),
      Math.round(Number(y)),
      0,
      0,
      SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE
    )
  );
}

/**
 * 將指定 Zoom 視窗還原（若最小化）並帶到前景。
 * @param {number} hwnd
 * @returns {boolean}
 */
export function focusZoomWindow(hwnd) {
  const h = Number(hwnd || 0);
  if (!h) return false;
  if (fnIsIconic(h)) fnShowWindow(h, SW_RESTORE);
  fnBringWindowToTop(h);
  return Boolean(fnSetForegroundWindow(h));
}

/**
 * 合成 Alt+S 全域按鍵以優雅叫出／停止 Zoom 畫面分享（不拔插虛擬螢幕）。
 * @returns {boolean}
 */
export function sendZoomAltS() {
  fnKeybdEvent(VK_MENU, 0, 0, 0);
  fnKeybdEvent(VK_S, 0, 0, 0);
  fnKeybdEvent(VK_S, 0, KEYEVENTF_KEYUP, 0);
  fnKeybdEvent(VK_MENU, 0, KEYEVENTF_KEYUP, 0);
  return true;
}

/**
 * 讀取目前系統前景視窗所屬 PID（供 Zoom ⇄ OneStage 專屬秒切判定）。
 * @returns {number}
 */
export function getForegroundWindowPid() {
  const hwnd = getForegroundWindow();
  if (!hwnd) return 0;
  const pidOut = [0];
  fnGetWindowThreadProcessId(hwnd, pidOut);
  return Number(pidOut[0] || 0);
}
