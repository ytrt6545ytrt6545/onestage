/**
 * OneStage (壹舞台) — 虛擬螢幕與顯示拓撲管理卡匣（T-06，零腳本原生實作）
 * 移植自舊 virtual-display-manager.mjs（佇列鎖 _enqueue、getStatus/enable/disable、shutdownRestoreIfNeeded 生命週期），
 * 底層由舊版外部腳本改為：
 *   探測 = Electron screen API ＋ Win32 EnumDisplayDevicesW（Koffi）＋ pnputil 唯讀列舉；
 *   啟停 = child_process.execFile 直接呼叫系統原生 pnputil.exe（無管理員權限時友善降級，不崩潰）。
 */

import { execFile } from 'node:child_process';
import {
  VIRTUAL_DISPLAY_MODES,
  DEFAULT_VIRTUAL_RESOLUTION,
  computeDiagonalSafePosition,
  classifyDisplayTopology,
  isVirtualMonitorIdentifier,
  resolveEffectiveStageScreen
} from '../../core/virtual-display-logic.mjs';

export const STAGE_TARGET_MODES = Object.freeze(['auto', 'secondary', 'primary']);
const INTERNAL_OUTPUT_TECH = 2147483648;

/** 直接呼叫系統原生 pnputil.exe（不經 shell、不跑腳本） */
export function runPnpUtil(args, timeoutMs = 15000) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve({ code: -1, stdout: '', stderr: 'unsupported_platform' });
    execFile('pnputil.exe', args, { windowsHide: true, timeout: timeoutMs, encoding: 'utf8' }, (err, stdout, stderr) => {
      const code = err ? (typeof err.code === 'number' ? err.code : -1) : 0;
      resolve({ code, stdout: String(stdout || ''), stderr: String(stderr || err?.message || '') });
    });
  });
}

/** 解析 pnputil /enum-devices 輸出；以欄位順序而非語系標籤判讀（第 1 欄實例 ID、第 2 欄描述） */
export function parsePnpDisplayDevices(text = '') {
  const devices = [];
  for (const block of String(text).split(/\r?\n\s*\r?\n/)) {
    const values = block.split(/\r?\n/)
      .map((l) => l.match(/^[^:：]{1,40}[:：]\s*(.+)$/))
      .filter(Boolean)
      .map((m) => m[1].trim());
    if (values.length < 2 || !/^[A-Za-z0-9_-]+\\/.test(values[0])) continue;
    devices.push({ instanceId: values[0], description: values[1] });
  }
  return devices;
}

function looksLikeAccessDenied(res) {
  const t = `${res.stdout}\n${res.stderr}`.toLowerCase();
  return res.code === 5 || /access is denied|administrator|elevat|拒絕存取|系統管理員|權限/.test(t);
}

export function createVirtualDisplayManager({
  screen,
  enumAdapters = () => [],
  runPnp = runPnpUtil,
  resolution = DEFAULT_VIRTUAL_RESOLUTION,
  settleMs = 4000
} = {}) {
  const res = { ...DEFAULT_VIRTUAL_RESOLUTION, ...(resolution || {}) };
  let opQueue = Promise.resolve();
  let enabledBySession = false;
  let lastTopology = null;
  let targetMode = 'auto';

  function enqueue(fn) {
    const next = opQueue.then(() => fn());
    opQueue = next.catch(() => {});
    return next;
  }

  function buildScreens() {
    const primary = screen.getPrimaryDisplay();
    return screen.getAllDisplays().map((d, i) => ({
      deviceName: `\\\\.\\DISPLAY${i + 1}`,
      displayId: d.id,
      primary: d.id === primary.id,
      x: d.bounds.x,
      y: d.bounds.y,
      width: d.bounds.width,
      height: d.bounds.height,
      workX: d.workArea.x,
      workY: d.workArea.y,
      workWidth: d.workArea.width,
      workHeight: d.workArea.height,
      scaleFactor: d.scaleFactor
    }));
  }

  async function probe() {
    const screens = buildScreens();
    let adapters = [];
    try { adapters = enumAdapters() || []; } catch { adapters = []; }
    const targets = [];
    for (const a of adapters) {
      for (const m of a.monitors || []) {
        const generic = /generic pnp/i.test(m.friendlyName || '');
        targets.push({
          active: Boolean(a.attached),
          available: true,
          adapterName: a.adapterName,
          friendlyName: generic ? (a.adapterString || m.friendlyName) : m.friendlyName,
          devicePath: m.devicePath || m.deviceId,
          // 主轉接器上的監視器視為內建／主面板（等同舊版 CCD outputTechnology 排除主面板）
          outputTechnology: a.primary ? INTERNAL_OUTPUT_TECH : 0
        });
      }
    }
    const pnp = await runPnp(['/enum-devices', '/class', 'Display']);
    const pnpVirtual = pnp.code === 0
      ? parsePnpDisplayDevices(pnp.stdout).filter((d) => isVirtualMonitorIdentifier(d.description) || isVirtualMonitorIdentifier(d.instanceId))
      : [];
    const hasVirtualTarget = targets.some((t) => isVirtualMonitorIdentifier(t.friendlyName) || isVirtualMonitorIdentifier(t.devicePath));
    if (pnpVirtual.length > 0 && !hasVirtualTarget) {
      targets.push({ active: false, available: true, friendlyName: pnpVirtual[0].description, devicePath: pnpVirtual[0].instanceId, outputTechnology: 0 });
    }
    return {
      ok: true,
      driverInstalled: pnpVirtual.length > 0,
      taskRegistered: false,
      virtualInstanceId: pnpVirtual[0]?.instanceId || '',
      screens,
      targets
    };
  }

  function finalize(raw) {
    const topology = classifyDisplayTopology(raw);
    const chosen = targetMode === 'primary' ? topology.primaryScreen : topology.targetScreen;
    const result = {
      ...topology,
      virtualInstanceId: raw.virtualInstanceId || '',
      screens: raw.screens,
      targetMode,
      effectiveStage: resolveEffectiveStageScreen(chosen),
      suggestedVirtualPosition: computeDiagonalSafePosition(topology.primaryScreen, res),
      updatedAt: Date.now()
    };
    lastTopology = result;
    return result;
  }

  const getStatus = () => enqueue(async () => ({ ok: true, ...finalize(await probe()) }));

  async function waitUntil(predicate) {
    const deadline = Date.now() + settleMs;
    let topo = finalize(await probe());
    while (!predicate(topo) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 400));
      topo = finalize(await probe());
    }
    return topo;
  }

  function toggle(want) {
    return enqueue(async () => {
      const raw = await probe();
      const topo = finalize(raw);
      if (topo.hasPhysicalSecondary) {
        return { ok: want === 'enable', alreadyPhysical: true, code: want === 'enable' ? '' : 'DISPLAY_PHYSICAL_PROTECTED',
          error: want === 'enable' ? '' : '偵測到實體外接螢幕／投影機，為避免誤關現場投影，不會停用虛擬螢幕', ...topo };
      }
      if (want === 'enable' && topo.isVirtualActive) return { ok: true, noop: true, ...topo };
      if (want === 'disable' && !topo.isVirtualActive) return { ok: true, noop: true, ...topo };
      if (!raw.virtualInstanceId) {
        return { ok: false, code: 'DISPLAY_DRIVER_MISSING', error: '尚未安裝虛擬螢幕驅動（Virtual Display Driver），請先由系統管理員安裝後再啟用', ...topo };
      }
      const out = await runPnp([want === 'enable' ? '/enable-device' : '/disable-device', raw.virtualInstanceId]);
      const alreadyOk = /already (enabled|disabled)/i.test(`${out.stdout}${out.stderr}`);
      if (out.code !== 0 && !alreadyOk && looksLikeAccessDenied(out)) {
        return { ok: false, code: 'DISPLAY_NEED_ADMIN', error: '切換虛擬螢幕需要系統管理員權限，請以系統管理員身分重新啟動 OneStage', ...topo };
      }
      const after = await waitUntil((t) => (want === 'enable' ? t.isVirtualActive : !t.isVirtualActive));
      const done = want === 'enable' ? after.isVirtualActive : !after.isVirtualActive;
      if (done) {
        enabledBySession = want === 'enable';
        return { ok: true, ...after };
      }
      return { ok: false, code: 'DISPLAY_TOGGLE_FAILED',
        error: `虛擬螢幕${want === 'enable' ? '啟用' : '停用'}未生效（可能缺少系統管理員權限，或目前系統不支援 pnputil 裝置切換）`, ...after };
    });
  }

  return {
    getStatus,
    enable: () => toggle('enable'),
    disable: () => toggle('disable'),
    async setTargetMode(mode) {
      if (!STAGE_TARGET_MODES.includes(mode)) return { ok: false, code: 'DISPLAY_BAD_TARGET', error: `不支援的目標模式：${mode}` };
      targetMode = mode;
      return getStatus();
    },
    getTargetMode: () => targetMode,
    getLastTopology: () => lastTopology,
    /** 退場時只收回「本次 session 由我們啟用」的虛擬螢幕，絕不影響實體投影機或使用者原有設定 */
    async shutdownRestoreIfNeeded() {
      if (!enabledBySession) return { ok: true, skipped: true };
      try { return await toggle('disable'); } catch { return { ok: false }; }
    },
    async run(eff) {
      switch (eff.op) {
        case 'status': return getStatus();
        case 'enable': return toggle('enable');
        case 'disable': return toggle('disable');
        case 'setTarget': return this.setTargetMode(eff.mode);
        default: return { ok: false, code: 'DISPLAY_BAD_OP', error: `未知顯示操作：${eff.op}` };
      }
    }
  };
}

export { VIRTUAL_DISPLAY_MODES };
