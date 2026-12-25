/**
 * T-06 虛擬螢幕與顯示拓撲 — 0-DOM 單元測試
 * 涵蓋：虛擬螢幕識別、對角安全區、單螢幕 PiP、有效舞台螢幕、四種拓撲推導（實體／虛擬啟用／待命／未安裝）、
 * UI 投影、pnputil 輸出解析、管理器（注入假環境：無管理員友善降級、實體保護、退場自動還原）、CommandBus 契約、零 PowerShell。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  VIRTUAL_DISPLAY_MODES as M,
  isVirtualMonitorIdentifier,
  computeDiagonalSafePosition,
  computeSingleScreenPipBounds,
  resolveEffectiveStageScreen,
  classifyDisplayTopology,
  buildVirtualDisplayUiModel,
  buildStagePipToggleUiModel
} from '../src/core/virtual-display-logic.mjs';
import { createVirtualDisplayManager, parsePnpDisplayDevices, runPnpUtil } from '../src/cartridges/display/virtual-display-manager.mjs';
import { createStageStore } from '../src/core/stage-store.mjs';
import { COMMAND_SPECS } from '../src/core/command-schema.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRIMARY = { deviceName: '\\\\.\\DISPLAY1', primary: true, x: 0, y: 0, width: 1920, height: 1080 };
const SECOND = { deviceName: '\\\\.\\DISPLAY2', primary: false, x: 1920, y: 0, width: 1920, height: 1080 };
const T_INTERNAL = { active: true, available: true, outputTechnology: 2147483648, friendlyName: 'Internal', devicePath: '\\\\?\\DISPLAY#AUO21ED' };
const T_HDMI = { active: true, available: true, outputTechnology: 5, friendlyName: 'HDMI Projector', devicePath: '\\\\?\\DISPLAY#VSC513C' };
const T_VDD_ON = { active: true, available: true, outputTechnology: 0, friendlyName: 'VDD by MTT', devicePath: '\\\\?\\DISPLAY#MTT1337' };
const T_VDD_OFF = { ...T_VDD_ON, active: false };

test('isVirtualMonitorIdentifier：識別 MTT / IddSample / Virtual Display，不誤判實體螢幕', () => {
  for (const s of ['MTT1337', 'VDD by MTT', 'Virtual Display Driver', 'IddSampleDriver Device', 'USBMMIDD']) assert.equal(isVirtualMonitorIdentifier(s), true, s);
  for (const s of ['', null, undefined, 'ViewSonic VA2215-FHD', 'Generic PnP Monitor']) assert.equal(isVirtualMonitorIdentifier(s), false, String(s));
});

test('computeDiagonalSafePosition：右下角對角相接，只保留 overlap 像素；異常輸入走預設', () => {
  const p = computeDiagonalSafePosition(PRIMARY, { width: 1920, height: 1080, diagonalOverlapPx: 32 });
  assert.deepEqual(p, { x: 1920, y: 1048, width: 1920, height: 1080, overlapPx: 32 });
  assert.equal(computeDiagonalSafePosition(PRIMARY, { diagonalOverlapPx: 1 }).overlapPx, 16, 'overlap 下限 16');
  assert.equal(computeDiagonalSafePosition(PRIMARY, { diagonalOverlapPx: 99999 }).overlapPx, 1080, 'overlap 不超過螢幕高');
  const off = computeDiagonalSafePosition({ x: -1920, y: 100, width: 1920, height: 1080 });
  assert.equal(off.x, 0);
  assert.equal(off.y, 100 + 1080 - 32);
  assert.deepEqual(computeDiagonalSafePosition({}), { x: 1920, y: 1048, width: 1920, height: 1080, overlapPx: 32 });
  assert.equal(computeDiagonalSafePosition({ width: 'x' }, { width: -5 }).width, 1920);
});

test('computeSingleScreenPipBounds：右下角 16:9 避開工作列、尺寸夾在 400~640', () => {
  const pip = computeSingleScreenPipBounds({ ...PRIMARY, workX: 0, workY: 0, workWidth: 1920, workHeight: 1040 });
  assert.equal(pip.isPipStage, true);
  assert.equal(pip.width, 560);
  assert.equal(pip.height, 315);
  assert.equal(pip.x, 1920 - 560 - 20);
  assert.equal(pip.y, 1040 - 315 - 16, '貼工作區底而非螢幕底');
  assert.ok(pip.x + pip.width <= 1920 && pip.y + pip.height <= 1040);
  const noWork = computeSingleScreenPipBounds(PRIMARY);
  assert.equal(noWork.workHeight, 1080 - 52, '無工作區時用工作列後備 52px');
  assert.equal(computeSingleScreenPipBounds(PRIMARY, { pipVisible: false }).pipVisible, false);
  const huge = computeSingleScreenPipBounds({ ...PRIMARY, width: 7680, height: 4320 });
  assert.equal(huge.width, 640, '大螢幕上限 640');
  const tiny = computeSingleScreenPipBounds({ x: 0, y: 0, width: 800, height: 600 });
  assert.ok(tiny.width >= 240 && tiny.width <= 640);
});

test('resolveEffectiveStageScreen：副螢幕全螢幕／單螢幕 PiP／已是 PiP 不重算', () => {
  const sec = resolveEffectiveStageScreen(SECOND);
  assert.equal(sec.isPipStage, false);
  assert.equal(sec.primary, false);
  const single = resolveEffectiveStageScreen(PRIMARY);
  assert.equal(single.isPipStage, true);
  assert.equal(single.primary, true);
  const again = resolveEffectiveStageScreen({ ...single, x: 5, y: 6 }, { pipVisible: false });
  assert.equal(again.x, 5, '已是 PiP 保留既有座標');
  assert.equal(again.pipVisible, false);
  assert.equal(resolveEffectiveStageScreen(null).isPipStage, true, 'null 不崩潰');
});

test('classifyDisplayTopology：四種拓撲 ＋ 單螢幕全部推導正確', () => {
  const single = classifyDisplayTopology({ driverInstalled: false, screens: [PRIMARY], targets: [T_INTERNAL] });
  assert.equal(single.mode, M.UNINSTALLED);
  assert.equal(single.needsSetup, true);
  assert.equal(single.hasAnySecondary, false);
  assert.equal(single.targetScreen.deviceName, PRIMARY.deviceName);

  const standby = classifyDisplayTopology({ driverInstalled: true, screens: [PRIMARY], targets: [T_INTERNAL, T_VDD_OFF] });
  assert.equal(standby.mode, M.VIRTUAL_STANDBY);
  assert.equal(standby.canEnable, true);
  assert.equal(standby.canDisable, false);

  const virt = classifyDisplayTopology({ driverInstalled: true, screens: [PRIMARY, SECOND], targets: [T_INTERNAL, T_VDD_ON] });
  assert.equal(virt.mode, M.VIRTUAL_ACTIVE);
  assert.equal(virt.isVirtualActive, true);
  assert.equal(virt.canDisable, true);
  assert.equal(virt.targetScreen.deviceName, SECOND.deviceName, '輸出目標＝第二螢幕');

  const phys = classifyDisplayTopology({ driverInstalled: true, screens: [PRIMARY, SECOND], targets: [T_INTERNAL, T_HDMI] });
  assert.equal(phys.mode, M.PHYSICAL_ACTIVE);
  assert.equal(phys.hasPhysicalSecondary, true);
  assert.equal(phys.canDisable, false, '實體副螢幕時不可停用');

  // 實體 ＋ 虛擬同時存在：實體優先保護（防止誤關現場投影）
  const both = classifyDisplayTopology({ screens: [PRIMARY, SECOND], targets: [T_INTERNAL, T_HDMI, T_VDD_ON] });
  assert.equal(both.mode, M.PHYSICAL_ACTIVE);

  // virtualExtendedHint 後備路徑；空探測不崩潰
  const hint = classifyDisplayTopology({ screens: [PRIMARY, SECOND], targets: [T_INTERNAL], virtualExtendedHint: true });
  assert.equal(hint.mode, M.VIRTUAL_ACTIVE);
  assert.equal(classifyDisplayTopology().mode, M.UNINSTALLED);
  assert.equal(classifyDisplayTopology({ screens: [SECOND] }).primaryScreen.deviceName, SECOND.deviceName, '無 primary 取第一個');
});

test('UI 投影：燈號／按鈕文字／忙碌狀態／單螢幕 PiP 開關', () => {
  assert.equal(buildVirtualDisplayUiModel({ mode: M.PHYSICAL_ACTIVE, secondaryScreen: SECOND }).pillTone, 'ready');
  assert.match(buildVirtualDisplayUiModel({ mode: M.PHYSICAL_ACTIVE, secondaryScreen: SECOND }).pillText, /1920×1080/);
  const act = buildVirtualDisplayUiModel({ mode: M.VIRTUAL_ACTIVE, secondaryScreen: SECOND });
  assert.equal(act.pillTone, 'virtual');
  assert.equal(act.buttonActive, true);
  assert.equal(buildVirtualDisplayUiModel({ mode: M.VIRTUAL_STANDBY }).buttonLabel, '🖥️ 啟用虛擬副螢幕');
  assert.equal(buildVirtualDisplayUiModel({ mode: M.UNINSTALLED }).buttonLabel, '📥 安裝並啟用虛擬螢幕');
  for (const b of ['enabling', 'disabling', 'installing']) {
    const u = buildVirtualDisplayUiModel({ mode: M.VIRTUAL_STANDBY, busyAction: b });
    assert.equal(u.buttonDisabled, true, b);
    assert.equal(u.pillTone, 'standby');
  }
  assert.equal(buildStagePipToggleUiModel({ isSingleScreen: false }).visible, false);
  assert.equal(buildStagePipToggleUiModel({ isSingleScreen: true, pipVisible: true }).label, '🗗 隱藏小舞台');
  assert.equal(buildStagePipToggleUiModel({ isSingleScreen: true, pipVisible: false, busy: true }).disabled, true);
});

test('parsePnpDisplayDevices：不依賴語系標籤，以欄位順序取實例 ID 與描述', () => {
  const en = 'Microsoft PnP Utility\r\n\r\nInstance ID:                ROOT\\DISPLAY\\0000\r\nDevice Description:         Virtual Display Driver\r\nClass Name:                 Display\r\n\r\nInstance ID:                PCI\\VEN_8086&DEV_8A56\\3&1\r\nDevice Description:         Intel(R) UHD Graphics\r\nStatus:                     Started\r\n';
  const zh = '實例識別碼:                ROOT\\DISPLAY\\0001\r\n裝置描述:         Virtual Display Driver\r\n類別名稱:                 Display\r\n';
  const a = parsePnpDisplayDevices(en);
  assert.equal(a.length, 2);
  assert.deepEqual(a[0], { instanceId: 'ROOT\\DISPLAY\\0000', description: 'Virtual Display Driver' });
  assert.equal(parsePnpDisplayDevices(zh)[0].instanceId, 'ROOT\\DISPLAY\\0001');
  assert.deepEqual(parsePnpDisplayDevices(''), []);
});

/** 假環境：模擬 Electron screen、Win32 轉接器列舉與 pnputil（可切換是否有管理員權限） */
function fakeEnv({ physical = false, driver = true, virtualOn = false, admin = true } = {}) {
  const env = { physical, driver, virtualOn, admin, calls: [] };
  const disp = (id, x, y, primary) => ({ id, bounds: { x, y, width: 1920, height: 1080 }, workArea: { x, y, width: 1920, height: 1040 }, scaleFactor: 1, primary });
  env.screen = {
    getPrimaryDisplay: () => disp(1, 0, 0, true),
    getAllDisplays: () => [disp(1, 0, 0, true), ...(env.physical ? [disp(2, 1920, 0)] : []), ...(env.virtualOn && env.driver ? [disp(5, 1920, 1048)] : [])]
  };
  env.enumAdapters = () => [
    { adapterName: '\\\\.\\DISPLAY1', adapterString: 'Intel UHD', attached: true, primary: true, monitors: [{ friendlyName: 'Generic PnP Monitor', deviceId: 'MONITOR\\AUO21ED', devicePath: '\\\\?\\DISPLAY#AUO21ED' }] },
    ...(env.physical ? [{ adapterName: '\\\\.\\DISPLAY2', adapterString: 'Intel UHD', attached: true, primary: false, monitors: [{ friendlyName: 'ViewSonic VA2215-FHD', deviceId: 'MONITOR\\VSC513C', devicePath: '\\\\?\\DISPLAY#VSC513C' }] }] : []),
    ...(env.driver && env.virtualOn ? [{ adapterName: '\\\\.\\DISPLAY4', adapterString: 'Virtual Display Driver', attached: true, primary: false, monitors: [{ friendlyName: 'Generic PnP Monitor', deviceId: 'MONITOR\\MTT1337', devicePath: '\\\\?\\DISPLAY#MTT1337' }] }] : [])
  ];
  env.runPnp = async (args) => {
    env.calls.push(args.join(' '));
    if (args[0] === '/enum-devices') {
      return { code: 0, stderr: '', stdout: env.driver ? 'Instance ID:   ROOT\\DISPLAY\\0000\r\nDevice Description:   Virtual Display Driver\r\n\r\nInstance ID:   PCI\\VEN_8086\\1\r\nDevice Description:   Intel UHD\r\n' : 'Instance ID:   PCI\\VEN_8086\\1\r\nDevice Description:   Intel UHD\r\n' };
    }
    if (!env.admin) return { code: 5, stdout: '', stderr: 'Access is denied.' };
    env.virtualOn = args[0] === '/enable-device';
    return { code: 0, stdout: 'ok', stderr: '' };
  };
  return env;
}
const mkMgr = (env) => createVirtualDisplayManager({ screen: env.screen, enumAdapters: env.enumAdapters, runPnp: env.runPnp, settleMs: 50 });

test('管理器：待命→啟用→停用全流程，退場自動還原只收回本次啟用的虛擬螢幕', async () => {
  const env = fakeEnv();
  const mgr = mkMgr(env);
  const s0 = await mgr.getStatus();
  assert.equal(s0.mode, M.VIRTUAL_STANDBY);
  assert.equal(s0.virtualInstanceId, 'ROOT\\DISPLAY\\0000');
  assert.equal(s0.suggestedVirtualPosition.x, 1920);

  const on = await mgr.enable();
  assert.equal(on.ok, true, JSON.stringify(on));
  assert.equal(on.mode, M.VIRTUAL_ACTIVE);
  assert.ok(env.calls.includes('/enable-device ROOT\\DISPLAY\\0000'));

  const again = await mgr.enable();
  assert.equal(again.noop, true, '已啟用再啟用＝無動作');

  const rest = await mgr.shutdownRestoreIfNeeded();
  assert.equal(rest.ok, true);
  assert.equal(env.virtualOn, false, '退場已收回虛擬螢幕');
  assert.deepEqual(await mgr.shutdownRestoreIfNeeded(), { ok: true, skipped: true });

  // 使用者原本就開著的虛擬螢幕：退場不得擅自關閉
  const env2 = fakeEnv({ virtualOn: true });
  const mgr2 = mkMgr(env2);
  assert.equal((await mgr2.getStatus()).mode, M.VIRTUAL_ACTIVE);
  assert.deepEqual(await mgr2.shutdownRestoreIfNeeded(), { ok: true, skipped: true });
  assert.equal(env2.virtualOn, true);
});

test('管理器：無管理員權限／未裝驅動／實體保護皆友善回報、不崩潰、不誤動作', async () => {
  const noAdmin = mkMgr(fakeEnv({ admin: false }));
  const r = await noAdmin.enable();
  assert.equal(r.ok, false);
  assert.equal(r.code, 'DISPLAY_NEED_ADMIN');
  assert.match(r.error, /系統管理員/);
  assert.equal(r.mode, M.VIRTUAL_STANDBY, '失敗後仍回報真實拓撲');

  const missing = mkMgr(fakeEnv({ driver: false }));
  const m = await missing.enable();
  assert.equal(m.code, 'DISPLAY_DRIVER_MISSING');
  assert.equal((await missing.getStatus()).mode, M.UNINSTALLED);

  const env = fakeEnv({ physical: true, virtualOn: true });
  const phys = mkMgr(env);
  const e = await phys.enable();
  assert.equal(e.ok, true);
  assert.equal(e.alreadyPhysical, true);
  const d = await phys.disable();
  assert.equal(d.ok, false);
  assert.equal(d.code, 'DISPLAY_PHYSICAL_PROTECTED');
  assert.equal(env.virtualOn, true, '實體副螢幕存在時絕不關閉');
  assert.equal(env.calls.some((c) => c.startsWith('/disable-device')), false);

  // pnputil 回報成功但拓撲沒變：誠實回報未生效
  const env3 = fakeEnv();
  env3.runPnp = async (args) => (args[0] === '/enum-devices' ? { code: 0, stderr: '', stdout: 'Instance ID: ROOT\\DISPLAY\\0000\r\nDevice Description: Virtual Display Driver\r\n' } : { code: 0, stdout: '', stderr: '' });
  const nf = await mkMgr(env3).enable();
  assert.equal(nf.code, 'DISPLAY_TOGGLE_FAILED');
});

test('管理器：舞台輸出目標模式 primary 強制 PiP，非法值被拒', async () => {
  const mgr = mkMgr(fakeEnv({ physical: true }));
  const auto = await mgr.getStatus();
  assert.equal(auto.effectiveStage.isPipStage, false);
  const prim = await mgr.setTargetMode('primary');
  assert.equal(prim.effectiveStage.isPipStage, true);
  assert.equal(mgr.getTargetMode(), 'primary');
  const bad = await mgr.setTargetMode('nope');
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'DISPLAY_BAD_TARGET');
  assert.equal((await mgr.run({ op: 'bogus' })).code, 'DISPLAY_BAD_OP');
});

test('runPnpUtil：真實呼叫系統 pnputil.exe 唯讀列舉（無管理員亦可），不經任何腳本', async () => {
  if (process.platform !== 'win32') return;
  const out = await runPnpUtil(['/enum-devices', '/class', 'Display']);
  assert.equal(out.code, 0, out.stderr);
  assert.ok(parsePnpDisplayDevices(out.stdout).length >= 1, '真機應至少有一張顯示卡');
});

test('CommandBus：DISPLAY_* 四指令 ＋ state.displayTopology，非法參數被 Schema 擋下', async () => {
  for (const n of ['DISPLAY_TOPOLOGY', 'DISPLAY_VIRTUAL_ENABLE', 'DISPLAY_VIRTUAL_DISABLE', 'DISPLAY_SET_TARGET']) {
    assert.ok(COMMAND_SPECS[n], n);
    assert.ok(COMMAND_SPECS[n].description.length > 8);
  }
  const env = fakeEnv({ admin: false });
  const mgr = mkMgr(env);
  const store = createStageStore({ onEffect: async (eff) => (eff.type === 'DISPLAY_OP' ? mgr.run(eff) : null) });
  assert.equal(store.getState().displayTopology.mode, M.UNINSTALLED, '冷啟動預設拓撲');

  const t = await store.dispatch({ cmd: 'DISPLAY_TOPOLOGY' });
  assert.equal(t.ok, true, JSON.stringify(t));
  assert.equal(store.getState().displayTopology.mode, M.VIRTUAL_STANDBY);
  assert.equal(store.getState().displayTopology.canEnable, true);

  const en = await store.dispatch({ cmd: 'DISPLAY_VIRTUAL_ENABLE' });
  assert.equal(en.ok, false);
  assert.equal(en.code, 'DISPLAY_NEED_ADMIN');
  assert.equal(store.getState().displayTopology.lastError.code, 'DISPLAY_NEED_ADMIN', '錯誤同步進狀態供 UI/AI 讀取');

  const tg = await store.dispatch({ cmd: 'DISPLAY_SET_TARGET', mode: 'primary' });
  assert.equal(tg.ok, true, JSON.stringify(tg));
  assert.equal(store.getState().displayTopology.targetMode, 'primary');
  assert.equal(store.getState().displayTopology.lastError, null);

  const bad = await store.dispatch({ cmd: 'DISPLAY_SET_TARGET', mode: 'nowhere' });
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'ENUM_MISMATCH');

  const bare = createStageStore({});
  const noEffect = await bare.dispatch({ cmd: 'DISPLAY_TOPOLOGY' });
  assert.equal(noEffect.ok, false);
  assert.equal(noEffect.code, 'DISPLAY_EFFECT_UNAVAILABLE');
});

test('防毒紅線：顯示卡匣與原生層不含任何 PowerShell／腳本呼叫', () => {
  const files = [
    'src/cartridges/display/virtual-display-manager.mjs',
    'src/cartridges/display/virtual-display-installer.mjs',
    'src/native/win32-display.mjs',
    'src/native/win32-uac.mjs',
    'src/core/display-handlers.mjs',
    'src/core/virtual-display-logic.mjs'
  ];
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.equal(/powershell|pwsh|\.ps1|\.vbs|\.bat|cmd\.exe/i.test(src), false, `${f} 不得出現腳本呼叫`);
    assert.ok(src.split('\n').length < 400, `${f} 必須小於 400 行`);
  }
  assert.match(fs.readFileSync(path.join(ROOT, 'src/cartridges/display/virtual-display-manager.mjs'), 'utf8'), /execFile\('pnputil\.exe'/);
});

test('單螢幕舞台為主螢幕右下角可見 PiP（比例縮放），有副螢幕則全螢幕上副螢幕', async () => {
  const { createWindowCoordinator } = await import('../src/electron/window-coordinator.mjs');
  const calls = [];
  class FakeWin {
    constructor(o) { this.o = o; this.visible = !!o.show; this.full = !!o.fullscreen; }
    loadURL() {} maximize() {} on() {} isDestroyed() { return false; }
    isVisible() { return this.visible; } isFullScreen() { return this.full; }
    setFullScreen(v) { this.full = v; } hide() { this.visible = false; }
    setBounds(b) { calls.push(['setBounds', b]); this.b = b; }
    show() { calls.push(['show']); this.visible = true; }
    showInactive() { calls.push(['showInactive']); this.visible = true; }
    moveTop() { calls.push(['moveTop']); }
  }
  const mk = (all) => {
    const screen = { getPrimaryDisplay: () => all[0], getAllDisplays: () => all, on() {}, removeListener() {} };
    const store = { updateStageWindow() {} };
    const ppt = { setParkBoundsProvider() {}, repositionAllDecks() {} };
    return createWindowCoordinator({ BrowserWindow: FakeWin, screen, preloadPath: 'x', aiPort: 1, pptDriver: ppt, store });
  };
  const d1 = { id: 1, bounds: { x: 0, y: 0, width: 1536, height: 864 }, workArea: { x: 0, y: 0, width: 1536, height: 824 }, scaleFactor: 1.25 };
  const single = mk([d1]);
  single.createWindows();
  calls.length = 0;
  single.setStageVisible(true);
  const sb = calls.find((c) => c[0] === 'setBounds')[1];
  assert.ok(sb.width >= 400 && sb.width <= 640, `PiP 寬度應在 400–640，實得 ${sb.width}`);
  assert.equal(sb.height, Math.round((sb.width * 9) / 16), '16:9');
  assert.ok(sb.x >= 0 && sb.y >= 0 && sb.x + sb.width <= 1536 && sb.y + sb.height <= 824, 'PiP 必須完整落在主螢幕工作區內（不再停泊於螢幕外）');
  assert.ok(calls.some((c) => c[0] === 'showInactive') && !calls.some((c) => c[0] === 'moveTop'), '不得搶焦點或置頂蓋住主控台');
  const d2 = { id: 2, bounds: { x: 1536, y: 0, width: 1920, height: 1080 }, workArea: { x: 1536, y: 0, width: 1920, height: 1040 }, scaleFactor: 1 };
  const dual = mk([d1, d2]);
  dual.createWindows();
  calls.length = 0;
  dual.setStageVisible(true);
  assert.deepEqual(calls.find((c) => c[0] === 'setBounds')[1], d2.bounds);
});

test('DISPLAY_EXTEND 管理器：待命時延伸成功、已有副螢幕為 noop、無驅動/失敗/仍單螢幕各回明確錯誤碼', async () => {
  const mk = (env, sw) => createVirtualDisplayManager({ screen: env.screen, enumAdapters: env.enumAdapters, runPnp: env.runPnp, runSwitch: sw, settleMs: 50 });
  // 成功：假 DisplaySwitch 讓虛擬螢幕出現
  const env = fakeEnv({ virtualOn: false });
  const sw = [];
  const ok = await mk(env, async (a) => { sw.push(a.join(' ')); env.virtualOn = true; return { code: 0, stdout: '', stderr: '' }; }).extend();
  assert.equal(ok.ok, true); assert.deepEqual(sw, ['/extend']); assert.equal(ok.hasAnySecondary, true);
  // 已有副螢幕：不得再呼叫
  const env2 = fakeEnv({ physical: true }); let n = 0;
  const noop = await mk(env2, async () => { n++; return { code: 0, stdout: '', stderr: '' }; }).extend();
  assert.equal(noop.noop, true); assert.equal(n, 0);
  // 無驅動
  const r1 = await mk(fakeEnv({ driver: false }), async () => ({ code: 0, stdout: '', stderr: '' })).extend();
  assert.equal(r1.code, 'DISPLAY_DRIVER_MISSING');
  // 指令失敗
  const r2 = await mk(fakeEnv(), async () => ({ code: 1, stdout: '', stderr: 'boom' })).extend();
  assert.equal(r2.code, 'DISPLAY_EXTEND_FAILED');
  // 成功執行但仍單螢幕
  const r3 = await mk(fakeEnv(), async () => ({ code: 0, stdout: '', stderr: '' })).extend();
  assert.equal(r3.code, 'DISPLAY_EXTEND_NO_SCREEN');
});

test('DISPLAY_EXTEND：schema 登記、canExtend/hint 僅待命模式、auto 於演出中或無需延伸時略過', async () => {
  const { handleDisplayCommand } = await import('../src/core/display-handlers.mjs');
  assert.ok(COMMAND_SPECS.DISPLAY_EXTEND, 'schema 須含 DISPLAY_EXTEND');
  const standby = classifyDisplayTopology({ screens: [PRIMARY], driverInstalled: true, targets: [T_INTERNAL] });
  assert.equal(standby.canExtend, true); assert.match(standby.hint, /延伸螢幕/);
  const un = classifyDisplayTopology({ screens: [PRIMARY], driverInstalled: false, targets: [T_INTERNAL] });
  assert.equal(un.canExtend, false); assert.equal(un.hint, '');
  const fx = []; const onEffect = async (e) => { fx.push(e); return { ok: true, mode: 'virtual_active' }; };
  const onAir = await handleDisplayCommand({ cmd: 'DISPLAY_EXTEND', payload: { auto: true }, state: { pgm: { type: 'video' }, displayTopology: { canExtend: true } }, onEffect });
  assert.equal(onAir.result.skipped, true);
  const noNeed = await handleDisplayCommand({ cmd: 'DISPLAY_EXTEND', payload: { auto: true }, state: { pgm: { type: 'idle' }, displayTopology: { canExtend: false } }, onEffect });
  assert.equal(noNeed.result.skipped, true); assert.equal(fx.length, 0);
  await handleDisplayCommand({ cmd: 'DISPLAY_EXTEND', payload: { auto: true }, state: { pgm: { type: 'idle' }, displayTopology: { canExtend: true } }, onEffect });
  assert.equal(fx[0]?.op, 'extend');
});

test('舞台外送螢幕：實體副螢幕優先於虛擬螢幕，無副螢幕回 null，標籤不明時取面積大者', async () => {
  const { pickExternalDisplay } = await import('../src/core/stage-display-picker.mjs');
  const P = { id: 1, label: 'Built-in', bounds: { width: 1536, height: 864 } };
  const V = { id: 4, label: 'Virtual Display Driver', bounds: { width: 800, height: 600 } };
  const H = { id: 2, label: 'DELL U2720Q', bounds: { width: 1920, height: 1080 } };
  assert.equal(pickExternalDisplay([P], P), null);
  assert.equal(pickExternalDisplay([P, V], P).id, 4);
  assert.equal(pickExternalDisplay([P, V, H], P).id, 2, '虛擬在前也要選實體');
  assert.equal(pickExternalDisplay([P, H, V], P).id, 2);
  const unknownSmall = { id: 5, label: '', bounds: { width: 800, height: 600 } };
  assert.equal(pickExternalDisplay([P, unknownSmall, H], P).id, 2, '標籤皆不明時取面積大者');
});

test('DISPLAY_RETRACT：虛擬延伸時切 /internal 收回、單螢幕 noop、實體副螢幕拒絕、失敗/仍延伸回明確錯誤碼、schema 登記', async () => {
  assert.ok(COMMAND_SPECS.DISPLAY_RETRACT, 'schema 須含 DISPLAY_RETRACT');
  const mk = (env, sw) => createVirtualDisplayManager({ screen: env.screen, enumAdapters: env.enumAdapters, runPnp: env.runPnp, runSwitch: sw, settleMs: 50 });
  const env = fakeEnv({ virtualOn: true }); const sw = [];
  const ok = await mk(env, async (a) => { sw.push(a.join(' ')); env.virtualOn = false; return { code: 0, stdout: '', stderr: '' }; }).retract();
  assert.equal(ok.ok, true); assert.deepEqual(sw, ['/internal']); assert.equal(ok.hasAnySecondary, false);
  let n = 0; const spy = async () => { n++; return { code: 0, stdout: '', stderr: '' }; };
  const noop = await mk(fakeEnv({ virtualOn: false }), spy).retract();
  assert.equal(noop.noop, true); assert.equal(n, 0);
  const phys = await mk(fakeEnv({ physical: true }), spy).retract();
  assert.equal(phys.code, 'DISPLAY_PHYSICAL_PROTECTED'); assert.equal(n, 0);
  const bad = await mk(fakeEnv({ virtualOn: true }), async () => ({ code: 1, stdout: '', stderr: 'boom' })).retract();
  assert.equal(bad.code, 'DISPLAY_RETRACT_FAILED');
  const still = await mk(fakeEnv({ virtualOn: true }), async () => ({ code: 0, stdout: '', stderr: '' })).retract();
  assert.equal(still.code, 'DISPLAY_RETRACT_STILL_EXTENDED');
  const { handleDisplayCommand } = await import('../src/core/display-handlers.mjs');
  const fx = []; await handleDisplayCommand({ cmd: 'DISPLAY_RETRACT', payload: {}, state: {}, onEffect: async (e) => { fx.push(e); return { ok: true, mode: 'single_screen' }; } });
  assert.equal(fx[0]?.op, 'retract');
});

test('DISPLAY_VIRTUAL_INSTALL 管理器：未安裝→下載安裝並自動延伸、UAC 取消、已裝直延、有副螢幕 noop、裝完未延伸錯誤碼', async () => {
  assert.ok(COMMAND_SPECS.DISPLAY_VIRTUAL_INSTALL, 'schema 須含 DISPLAY_VIRTUAL_INSTALL');
  const mk = (env, opts = {}) => createVirtualDisplayManager({
    screen: env.screen,
    enumAdapters: env.enumAdapters,
    runPnp: env.runPnp,
    runSwitch: opts.runSwitch,
    installDriver: opts.installDriver,
    settleMs: 50
  });

  // 1) 未安裝 → installDriver 成功 → 自動 /extend → VIRTUAL_ACTIVE
  const env1 = fakeEnv({ driver: false, virtualOn: false });
  const sw1 = [];
  let instCalls1 = 0;
  const okRes = await mk(env1, {
    installDriver: async () => { instCalls1++; env1.driver = true; return { ok: true, error: '' }; },
    runSwitch: async (a) => { sw1.push(a.join(' ')); env1.virtualOn = true; return { code: 0, stdout: '', stderr: '' }; }
  }).install();
  assert.equal(okRes.ok, true, JSON.stringify(okRes));
  assert.equal(okRes.installed, true);
  assert.equal(okRes.mode, M.VIRTUAL_ACTIVE);
  assert.equal(instCalls1, 1);
  assert.deepEqual(sw1, ['/extend']);

  // 2) UAC 取消 → 回傳 DISPLAY_INSTALL_CANCELLED
  const env2 = fakeEnv({ driver: false, virtualOn: false });
  const cancelRes = await mk(env2, {
    installDriver: async () => ({ ok: false, code: 'DISPLAY_INSTALL_CANCELLED', error: '您已取消系統管理員授權，虛擬螢幕驅動尚未安裝' }),
    runSwitch: async () => ({ code: 0, stdout: '', stderr: '' })
  }).install();
  assert.equal(cancelRes.ok, false);
  assert.equal(cancelRes.code, 'DISPLAY_INSTALL_CANCELLED');

  // 3) 驅動已安裝但單螢幕 → 直接 /extend 不重複呼叫 installDriver
  const env3 = fakeEnv({ driver: true, virtualOn: false });
  let instCalls3 = 0;
  const sw3 = [];
  const extOnly = await mk(env3, {
    installDriver: async () => { instCalls3++; return { ok: true }; },
    runSwitch: async (a) => { sw3.push(a.join(' ')); env3.virtualOn = true; return { code: 0, stdout: '', stderr: '' }; }
  }).install();
  assert.equal(extOnly.ok, true);
  assert.equal(instCalls3, 0);
  assert.deepEqual(sw3, ['/extend']);

  // 4) 已有副螢幕 → noop: true
  const env4 = fakeEnv({ physical: true });
  let instCalls4 = 0;
  const noopRes = await mk(env4, {
    installDriver: async () => { instCalls4++; return { ok: true }; },
    runSwitch: async () => ({ code: 0, stdout: '', stderr: '' })
  }).install();
  assert.equal(noopRes.ok, true);
  assert.equal(noopRes.noop, true);
  assert.equal(instCalls4, 0);

  // 5) 驅動裝完但 Windows 未延伸出第二螢幕 → 回傳 DISPLAY_EXTEND_NO_SCREEN 且 installed: true
  const env5 = fakeEnv({ driver: false, virtualOn: false });
  const noExt = await mk(env5, {
    installDriver: async () => { env5.driver = true; return { ok: true }; },
    runSwitch: async () => ({ code: 0, stdout: '', stderr: '' })
  }).install();
  assert.equal(noExt.ok, false);
  assert.equal(noExt.code, 'DISPLAY_EXTEND_NO_SCREEN');
  assert.equal(noExt.installed, true);

  // 6) StageStore 派發 DISPLAY_VIRTUAL_INSTALL 失敗時同步 lastError
  const store = createStageStore({
    onEffect: async (eff) => (eff.type === 'DISPLAY_OP' ? mk(fakeEnv({ driver: false }), {
      installDriver: async () => ({ ok: false, code: 'DISPLAY_INSTALL_CANCELLED', error: '已取消 UAC' })
    }).run(eff) : null)
  });
  const d = await store.dispatch({ cmd: 'DISPLAY_VIRTUAL_INSTALL' });
  assert.equal(d.ok, false);
  assert.equal(d.code, 'DISPLAY_INSTALL_CANCELLED');
  assert.equal(store.getState().displayTopology.lastError.code, 'DISPLAY_INSTALL_CANCELLED');
});

test('runElevatedVddInstallTask：複製 vdd_settings.xml、依序呼叫 nefconw 三指令、寫出 resultPath JSON', async () => {
  const { runElevatedVddInstallTask, VDD_HARDWARE_ID, DISPLAY_CLASS_GUID } = await import('../src/cartridges/display/virtual-display-installer.mjs');
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-vdd-test-'));
  try {
    const configDir = path.join(tmpRoot, 'cfg');
    const xmlSrc = path.join(tmpRoot, 'vdd_settings.xml');
    const infPath = path.join(tmpRoot, 'MttVDD.inf');
    const nefconExe = path.join(tmpRoot, 'nefconw.exe');
    const taskPath = path.join(tmpRoot, 'install-task.json');
    const resultPath = path.join(tmpRoot, 'install-result.json');
    fs.writeFileSync(xmlSrc, '<vdd_settings />', 'utf8');
    fs.writeFileSync(infPath, '; dummy inf', 'utf8');
    fs.writeFileSync(taskPath, JSON.stringify({ infPath, xmlSrc, nefconExe, resultPath }), 'utf8');

    const calls = [];
    const res = runElevatedVddInstallTask(taskPath, {
      vddConfigDir: configDir,
      execFileSyncFn: (exe, args) => {
        calls.push([exe, args]);
        if (args[0] === '--remove-device-node') throw new Error('node not present');
      }
    });

    assert.equal(res.ok, true, JSON.stringify(res));
    assert.equal(fs.readFileSync(path.join(configDir, 'vdd_settings.xml'), 'utf8'), '<vdd_settings />');
    assert.equal(calls.length, 3);
    assert.deepEqual(calls[0], [nefconExe, ['--remove-device-node', '--hardware-id', VDD_HARDWARE_ID, '--class-guid', DISPLAY_CLASS_GUID]]);
    assert.deepEqual(calls[1], [nefconExe, ['--create-device-node', '--class-name', 'Display', '--class-guid', DISPLAY_CLASS_GUID, '--hardware-id', VDD_HARDWARE_ID]]);
    assert.deepEqual(calls[2], [nefconExe, ['--install-driver', '--inf-path', infPath]]);

    const persisted = JSON.parse(fs.readFileSync(resultPath, 'utf8'));
    assert.equal(persisted.ok, true);
    assert.equal(persisted.steps.length, 4);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});