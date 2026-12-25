/**
 * OneStage (壹舞台) — Win32 原生 UAC 提權執行模組（零腳本、純 Koffi 實作）
 * 透過 shell32.ShellExecuteExW(lpVerb='runas') 觸發 Windows 原生管理員授權，
 * 並以非同步輪詢 WaitForSingleObject 等待子行程結束，不阻塞 Electron 主執行緒。
 */

import koffi from 'koffi';

const SEE_MASK_NOCLOSEPROCESS = 0x00000040;
const SW_HIDE = 0;
const ERROR_CANCELLED = 1223;
const WAIT_OBJECT_0 = 0x00000000;
const WAIT_TIMEOUT = 0x00000102;
const POLL_INTERVAL_MS = 150;

let cachedApi = null;

function loadWin32UacApi() {
  if (cachedApi) return cachedApi;
  const shell32 = koffi.load('shell32.dll');
  const kernel32 = koffi.load('kernel32.dll');

  const SHELLEXECUTEINFOW = koffi.struct('SHELLEXECUTEINFOW', {
    cbSize: 'uint32',
    fMask: 'uint32',
    hwnd: 'void*',
    lpVerb: 'str16',
    lpFile: 'str16',
    lpParameters: 'str16',
    lpDirectory: 'str16',
    nShow: 'int',
    hInstApp: 'void*',
    lpIDList: 'void*',
    lpClass: 'str16',
    hkeyClass: 'void*',
    dwHotKey: 'uint32',
    hIconOrMonitor: 'void*',
    hProcess: 'void*'
  });

  const ShellExecuteExW = shell32.func('bool __stdcall ShellExecuteExW(_Inout_ SHELLEXECUTEINFOW *pExecInfo)');
  const WaitForSingleObject = kernel32.func('uint32 __stdcall WaitForSingleObject(void *hHandle, uint32 dwMilliseconds)');
  const GetExitCodeProcess = kernel32.func('bool __stdcall GetExitCodeProcess(void *hProcess, _Out_ uint32 *lpExitCode)');
  const CloseHandle = kernel32.func('bool __stdcall CloseHandle(void *hObject)');
  const GetLastError = kernel32.func('uint32 __stdcall GetLastError()');

  cachedApi = {
    structSize: koffi.sizeof(SHELLEXECUTEINFOW),
    ShellExecuteExW,
    WaitForSingleObject,
    GetExitCodeProcess,
    CloseHandle,
    GetLastError
  };
  return cachedApi;
}

/**
 * 查詢 SHELLEXECUTEINFOW 結構大小（供單元測試驗證 64 位元對齊）。
 */
export function getShellExecuteInfoSize() {
  if (process.platform !== 'win32') return 0;
  return loadWin32UacApi().structSize;
}

/**
 * 以 Windows 原生 UAC 提權方式執行可執行檔（非同步等待結束碼）。
 * @param {{ file: string, params?: string, cwd?: string, timeoutMs?: number }} opts
 * @returns {Promise<{ ok: boolean, code: number, cancelled?: boolean, timedOut?: boolean, error: string }>}
 */
export async function runElevatedProcess({ file, params = '', cwd = '', timeoutMs = 90000 } = {}) {
  if (process.platform !== 'win32') {
    return { ok: false, code: -1, error: 'unsupported_platform' };
  }
  if (!file) {
    return { ok: false, code: -1, error: '缺少提權執行檔路徑' };
  }

  let api;
  try {
    api = loadWin32UacApi();
  } catch (err) {
    return { ok: false, code: -1, error: `載入 Windows UAC API 失敗：${err?.message || err}` };
  }

  const info = {
    cbSize: api.structSize,
    fMask: SEE_MASK_NOCLOSEPROCESS,
    hwnd: null,
    lpVerb: 'runas',
    lpFile: file,
    lpParameters: params || null,
    lpDirectory: cwd || null,
    nShow: SW_HIDE,
    hInstApp: null,
    lpIDList: null,
    lpClass: null,
    hkeyClass: null,
    dwHotKey: 0,
    hIconOrMonitor: null,
    hProcess: null
  };

  const started = api.ShellExecuteExW(info);
  if (!started) {
    const errCode = api.GetLastError();
    if (errCode === ERROR_CANCELLED) {
      return { ok: false, cancelled: true, code: ERROR_CANCELLED, error: '已取消系統管理員授權（UAC）' };
    }
    return { ok: false, code: errCode, error: `無法啟動系統管理員安裝程序（錯誤碼 ${errCode}）` };
  }

  const hProcess = info.hProcess;
  if (!hProcess) {
    return { ok: true, code: 0, error: '' };
  }

  try {
    const deadline = Date.now() + Math.max(1000, timeoutMs);
    while (true) {
      const waitRes = api.WaitForSingleObject(hProcess, 0);
      if (waitRes === WAIT_OBJECT_0) break;
      if (waitRes !== WAIT_TIMEOUT) {
        return { ok: false, code: -1, error: `等待安裝程序失敗（狀態碼 ${waitRes}）` };
      }
      if (Date.now() >= deadline) {
        return { ok: false, timedOut: true, code: -1, error: '虛擬螢幕驅動安裝逾時，請確認是否已關閉管理員視窗' };
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    }

    const exitCodeOut = [0];
    const gotCode = api.GetExitCodeProcess(hProcess, exitCodeOut);
    const exitCode = gotCode ? Number(exitCodeOut[0] >>> 0) : -1;
    if (exitCode !== 0) {
      return { ok: false, code: exitCode, error: `驅動安裝程序回傳錯誤碼 ${exitCode}` };
    }
    return { ok: true, code: 0, error: '' };
  } finally {
    try { api.CloseHandle(hProcess); } catch {}
  }
}
