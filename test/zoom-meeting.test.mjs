/**
 * OneStage (壹舞台) — Zoom 會議模式 Ticket 01 單元與原生煙霧測試
 * 覆蓋：0-DOM 進程名比對、矩形重疊判定、視窗過濾/分類/排序，與本機只讀 Win32 探針煙霧驗證。
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  WDA_EXCLUDEFROMCAPTURE,
  WDA_NONE,
  isZoomProcessName,
  computeRectIntersection,
  isRectInMonitor,
  filterZoomWins,
  detectZoomSharing,
  computeEvictionTargetRect,
  planVirtualMonitorEvictions,
  buildZoomUiProjection,
  pickBestZoomFocusTarget,
  resolveAutoFlipTarget,
  resolveFocusSwitchTarget,
  computeTopPillBounds
} from '../src/core/zoom-meeting-logic.mjs';
import { createStageStore } from '../src/core/stage-store.mjs';
import { computeEffectiveStageGain, applyStageAudioPatch } from '../src/core/stage-audio-logic.mjs';
import { createZoomMeetingController } from '../src/cartridges/zoom/zoom-meeting-controller.mjs';
import { probeZoomWindows } from '../src/native/win32-zoom.mjs';

describe('Zoom 會議模式 Ticket 01 — 0-DOM 純邏輯與篩選分類', () => {
  test('isZoomProcessName：僅識別 Zoom.exe 與 CptHost.exe（不分大小寫、支援完整路徑）', () => {
    assert.equal(isZoomProcessName('Zoom.exe'), true);
    assert.equal(isZoomProcessName('C:\\Users\\demo\\AppData\\Roaming\\Zoom\\bin\\Zoom.exe'), true);
    assert.equal(isZoomProcessName('CptHost.exe'), true);
    assert.equal(isZoomProcessName('C:/Program Files/Zoom/bin/CPTHOST.EXE'), true);

    assert.equal(isZoomProcessName('electron.exe'), false);
    assert.equal(isZoomProcessName('chrome.exe'), false);
    assert.equal(isZoomProcessName('zoom-helper.exe'), false);
    assert.equal(isZoomProcessName(''), false);
  });

  test('computeRectIntersection & isRectInMonitor：涵蓋全內、跨界、邊緣接觸、全外四態', () => {
    const virtualMon = { left: 1920, top: 0, right: 3840, bottom: 1080, width: 1920, height: 1080 };

    // 完全在虛擬螢幕內
    const inside = { left: 2100, top: 100, right: 2500, bottom: 300 };
    assert.deepEqual(computeRectIntersection(inside, virtualMon), {
      width: 400,
      height: 200,
      area: 80000
    });
    assert.equal(isRectInMonitor(inside, virtualMon), true);

    // 跨邊界超過 20%（左 1720~2020，重疊 100px / 300px = 33.3%）
    const crossOver = { left: 1720, top: 100, right: 2020, bottom: 200 };
    assert.deepEqual(computeRectIntersection(crossOver, virtualMon), {
      width: 100,
      height: 100,
      area: 10000
    });
    assert.equal(isRectInMonitor(crossOver, virtualMon, 0.2), true);

    // 僅邊緣接觸 0px
    const touchOnly = { left: 1720, top: 100, right: 1920, bottom: 200 };
    assert.deepEqual(computeRectIntersection(touchOnly, virtualMon), {
      width: 0,
      height: 0,
      area: 0
    });
    assert.equal(isRectInMonitor(touchOnly, virtualMon), false);

    // 完全在主螢幕內
    const onPrimary = { left: 100, top: 100, right: 1200, bottom: 800 };
    assert.deepEqual(computeRectIntersection(onPrimary, virtualMon), {
      width: 0,
      height: 0,
      area: 0
    });
    assert.equal(isRectInMonitor(onPrimary, virtualMon), false);
  });

  test('filterZoomWins：正確過濾雜訊並將虛擬螢幕視窗與防擷取遮罩排序置前', () => {
    const primaryMon = {
      deviceName: '\\\\.\\DISPLAY1',
      isPrimary: true,
      isVirtual: false,
      rect: { left: 0, top: 0, right: 1920, bottom: 1080, width: 1920, height: 1080 }
    };
    const virtualMon = {
      deviceName: '\\\\.\\DISPLAY2',
      isPrimary: false,
      isVirtual: true,
      rect: { left: 1920, top: 0, right: 3840, bottom: 1080, width: 1920, height: 1080 }
    };

    const raw = [
      // 不可見 -> 應過濾
      { hwnd: 1, pid: 100, exeName: 'Zoom.exe', className: 'ZPContentViewWndClass', title: 'Hidden', visible: false, rect: { left: 2000, top: 50, right: 2400, bottom: 250 } },
      // 寬高為 0 -> 應過濾
      { hwnd: 2, pid: 100, exeName: 'Zoom.exe', className: 'Zero', title: 'Zero', visible: true, rect: { left: 2000, top: 50, right: 2000, bottom: 50 } },
      // 本進程 excludePid -> 應過濾
      { hwnd: 3, pid: 9999, exeName: 'Zoom.exe', className: 'Self', title: 'Self', visible: true, rect: { left: 2000, top: 50, right: 2200, bottom: 150 } },
      // 非 Zoom 進程 -> 應過濾
      { hwnd: 4, pid: 200, exeName: 'chrome.exe', className: 'Chrome_WidgetWin_1', title: 'Web', visible: true, rect: { left: 100, top: 100, right: 900, bottom: 700 } },
      // 主螢幕 Zoom 主視窗（面積大但不在虛擬螢幕）
      { hwnd: 5, pid: 100, exePath: 'C:\\Zoom\\Zoom.exe', className: 'ZPMainFrmWndClassEx', title: 'Zoom Meeting', visible: true, displayAffinity: WDA_NONE, rect: { left: 100, top: 80, right: 1380, bottom: 800 } },
      // 虛擬螢幕浮動視訊窗
      { hwnd: 6, pid: 100, exeName: 'Zoom.exe', className: 'ZPFloatVideoWndClass', title: '', visible: true, displayAffinity: WDA_NONE, rect: { left: 3400, top: 50, right: 3680, bottom: 210 } },
      // 虛擬螢幕 CptHost 防擷取黑塊（面積大於浮動視訊窗）
      { hwnd: 7, pid: 300, exeName: 'CptHost.exe', className: 'CptBlackOverlay', title: '', visible: true, displayAffinity: WDA_EXCLUDEFROMCAPTURE, rect: { left: 2100, top: 10, right: 2740, bottom: 410 } }
    ];

    const filtered = filterZoomWins(raw, {
      excludePid: 9999,
      virtualMonitors: [virtualMon],
      primaryMonitor: primaryMon
    });

    assert.equal(filtered.length, 3);
    // 排序：虛擬螢幕優先，其次面積由大到小
    assert.deepEqual(
      filtered.map((w) => w.hwnd),
      [7, 6, 5]
    );
    assert.equal(filtered[0].inVirtualMonitor, true);
    assert.equal(filtered[0].matchedVirtualMonitor, '\\\\.\\DISPLAY2');
    assert.equal(filtered[0].hasExcludeFromCapture, true);
    assert.equal(filtered[0].roleHint, 'capture-excluded-overlay');

    assert.equal(filtered[1].inVirtualMonitor, true);
    assert.equal(filtered[1].hasExcludeFromCapture, false);
    assert.equal(filtered[1].roleHint, 'float-video');

    assert.equal(filtered[2].inVirtualMonitor, false);
    assert.equal(filtered[2].inPrimaryMonitor, true);
    assert.equal(filtered[2].roleHint, 'main-meeting');
  });
});

describe('Zoom 會議模式 Ticket 01 — Win32 原生唯讀探針煙霧測試', () => {
  test('probeZoomWindows() 正常回傳螢幕拓撲與視窗陣列且不拋錯', () => {
    const res = probeZoomWindows();
    assert.equal(typeof res.timestamp, 'number');
    assert.equal(Array.isArray(res.monitors), true);
    assert.ok(res.monitors.length >= 1, '至少應偵測到 1 顆螢幕');
    assert.equal(Array.isArray(res.virtualMonitors), true);
    assert.equal(Array.isArray(res.windows), true);
    assert.equal(Array.isArray(res.onVirtualMonitor), true);
    assert.equal(typeof res.zoomRunning, 'boolean');
  });
});

describe('Zoom 會議模式 Ticket 02 — 分享狀態燈、淨空結界與防震盪冷卻', () => {
  const primaryMon = {
    deviceName: '\\\\.\\DISPLAY1',
    isPrimary: true,
    isVirtual: false,
    rect: { left: 0, top: 0, right: 1920, bottom: 1080, width: 1920, height: 1080 },
    workRect: { left: 0, top: 0, right: 1920, bottom: 1032, width: 1920, height: 1032 }
  };
  const virtualMon = {
    deviceName: '\\\\.\\DISPLAY4',
    isPrimary: false,
    isVirtual: true,
    rect: { left: 1920, top: 1048, right: 3840, bottom: 2128, width: 1920, height: 1080 }
  };

  test('detectZoomSharing：以 Ticket 01 實機鐵證 ZPFloatToolbarClass / 中文標題準確判定分享中', () => {
    assert.equal(detectZoomSharing([]), false);
    assert.equal(detectZoomSharing([{ className: 'ZPSettingWndClass', title: '設定', roleHint: 'main-meeting' }]), false);
    assert.equal(detectZoomSharing([{ className: 'ZPFloatToolbarClass', title: '', roleHint: 'other' }]), true);
    assert.equal(detectZoomSharing([{ className: 'Other', title: '畫面分享會議控制項', roleHint: 'other' }]), true);
  });

  test('computeEvictionTargetRect：落於主螢幕右上角、多窗錯開、超大視窗夾持不溢出', () => {
    const first = computeEvictionTargetRect({ width: 816, height: 705 }, primaryMon.workRect, 0);
    const second = computeEvictionTargetRect({ width: 800, height: 23 }, primaryMon.workRect, 1);
    assert.equal(first.x, 1920 - 16 - 816);
    assert.equal(first.y, 40);
    assert.equal(second.x, 1920 - 16 - 800 - 28);
    assert.equal(second.y, 40 + 28);

    const huge = computeEvictionTargetRect({ width: 3000, height: 2000 }, primaryMon.workRect, 0);
    assert.ok(huge.x >= primaryMon.workRect.left + 16);
    assert.ok(huge.y >= primaryMon.workRect.top + 40);
    assert.ok(huge.x + huge.width <= primaryMon.workRect.right - 16);
    assert.ok(huge.y + huge.height <= primaryMon.workRect.bottom - 16);
  });

  test('planVirtualMonitorEvictions：略過陰影層、不搬實體副螢幕與自身 PID、嚴格執行防 Ping-Pong 冷卻', () => {
    const wins = [
      { hwnd: 101, pid: 3624, className: 'ZPSettingWndClass', title: '設定', inVirtualMonitor: true, rect: { left: 2472, top: 1235, width: 816, height: 705 } },
      { hwnd: 102, pid: 3624, className: 'ZoomShadowFrameClass', title: 'ZoomPTUIShadow', inVirtualMonitor: true, rect: { left: 2716, top: 1118, width: 328, height: 88 } },
      { hwnd: 103, pid: 9999, className: 'SelfWin', title: 'OneStage', inVirtualMonitor: true, rect: { left: 2000, top: 1100, width: 500, height: 400 } },
      { hwnd: 104, pid: 3624, className: 'ZPMainFrmWndClassEx', title: '實體副螢幕主窗', inVirtualMonitor: false, rect: { left: -1200, top: 100, width: 900, height: 600 } }
    ];

    const cooldownMap = new Map();
    const p1 = planVirtualMonitorEvictions(wins, {
      primaryMonitor: primaryMon,
      virtualMonitors: [virtualMon],
      excludePid: 9999,
      cooldownMap,
      nowMs: 1000
    });
    assert.equal(p1.actions.length, 1);
    assert.equal(p1.actions[0].hwnd, 101);
    assert.equal(p1.skippedShadow, 1);

    // 模擬剛搬移 500ms 後再掃描 -> 應被冷卻跳過
    cooldownMap.set(101, { lastMovedAt: 1000, attempts: [1000], pausedUntil: 0 });
    const p2 = planVirtualMonitorEvictions(wins, {
      primaryMonitor: primaryMon,
      virtualMonitors: [virtualMon],
      excludePid: 9999,
      cooldownMap,
      nowMs: 1500
    });
    assert.equal(p2.actions.length, 0);
    assert.equal(p2.skippedCooldown, 1);

    // 10 秒內連續被搶回 3 次 -> 觸發 15 秒暫停保護
    cooldownMap.set(101, { lastMovedAt: 1000, attempts: [1000, 3500, 6000], pausedUntil: 0 });
    const p3 = planVirtualMonitorEvictions(wins, {
      primaryMonitor: primaryMon,
      virtualMonitors: [virtualMon],
      excludePid: 9999,
      cooldownMap,
      nowMs: 8500
    });
    assert.equal(p3.actions.length, 0);
    assert.equal(p3.skippedCooldown, 1);
    assert.ok(cooldownMap.get(101).pausedUntil > 8500);
  });

  test('Controller 依賴注入：setMode 開啟驅離、狀態燈投影、變更才通知', async () => {
    const moved = [];
    const notified = [];
    let currentWins = [
      { hwnd: 201, hwndHex: '0xc9', pid: 3624, className: 'ZPSettingWndClass', title: '設定', inVirtualMonitor: true, rect: { left: 2472, top: 1235, width: 816, height: 705 } },
      { hwnd: 202, hwndHex: '0xca', pid: 3624, className: 'ZPFloatToolbarClass', title: '畫面分享會議控制項', inVirtualMonitor: true, rect: { left: 2494, top: 1048, width: 800, height: 23 } }
    ];
    const ctrl = createZoomMeetingController({
      probe: () => ({
        monitors: [primaryMon, virtualMon],
        virtualMonitors: [virtualMon],
        primaryMonitor: primaryMon,
        zoomRunning: currentWins.length > 0,
        windows: currentWins,
        onVirtualMonitor: currentWins.filter((w) => w.inVirtualMonitor)
      }),
      moveWin: (hwnd, pos) => {
        moved.push({ hwnd, ...pos });
        return true;
      },
      onStateSnapshot: (snap) => notified.push(snap),
      pollIntervalMs: 5000
    });

    try {
      const res = await ctrl.run({ op: 'setMode', enabled: true, quarantineEnabled: true });
      assert.equal(res.ok, true);
      assert.equal(res.sharing, true);
      assert.equal(res.pillTone, 'sharing');
      assert.equal(res.lastEvictedCount, 2);
      assert.equal(moved.length, 2);
      assert.equal(ctrl.isPolling(), true);

      // 關閉模式 -> 停止輪詢
      const offRes = await ctrl.run({ op: 'setMode', enabled: false });
      assert.equal(offRes.enabled, false);
      assert.equal(ctrl.isPolling(), false);
      assert.equal(buildZoomUiProjection({ enabled: true, zoomRunning: true, sharing: false }).pillText, '⚪ Zoom 人臉中');
    } finally {
      ctrl.stop();
    }
  });

  test('StageStore CommandBus：ZOOM_MODE_SET / ZOOM_PROBE / ZOOM_EVICT_VIRTUAL 全鏈路與參數驗證', async () => {
    const store = createStageStore({
      onEffect: async (eff) => {
        if (eff.type !== 'ZOOM_OP') return null;
        return {
          ok: true,
          zoomRunning: true,
          sharing: eff.op === 'evict',
          detectedCount: 2,
          onVirtualCount: eff.op === 'evict' ? 0 : 1,
          lastEvictedCount: eff.op === 'evict' ? 1 : 0,
          totalEvictedCount: eff.op === 'evict' ? 1 : 0,
          skippedCooldown: 0
        };
      }
    });

    const bad = await store.dispatch({ cmd: 'ZOOM_MODE_SET', enabled: 'yes' });
    assert.equal(bad.ok, false);
    assert.equal(bad.code, 'TYPE_MISMATCH');

    const r1 = await store.dispatch({ cmd: 'ZOOM_MODE_SET', enabled: true });
    assert.equal(r1.ok, true);
    assert.equal(r1.state.zoom.enabled, true);
    assert.equal(r1.state.zoom.onVirtualCount, 1);

    const r2 = await store.dispatch({ cmd: 'ZOOM_EVICT_VIRTUAL' });
    assert.equal(r2.ok, true);
    assert.equal(r2.state.zoom.sharing, true);
    assert.equal(r2.state.zoom.pillText, '🔴 Zoom 分享中');
    assert.equal(r2.state.zoom.onVirtualCount, 0);
    assert.equal(r2.state.zoom.totalEvictedCount, 1);
  });
});

describe('Zoom 會議模式 Ticket 03 — 主從自動翻轉與優雅人臉⇄簡報切', () => {
  const primaryMon = {
    deviceName: '\\\\.\\DISPLAY1',
    isPrimary: true,
    isVirtual: false,
    rect: { left: 0, top: 0, right: 1920, bottom: 1080, width: 1920, height: 1080 },
    workRect: { left: 0, top: 0, right: 1920, bottom: 1032, width: 1920, height: 1032 }
  };

  test('pickBestZoomFocusTarget：會議主窗優先，略過陰影／設定／通知／工具列', () => {
    const wins = [
      { hwnd: 1, className: 'ZoomShadowFrameClass', title: 'ZoomPTUIShadow', rect: { width: 328, height: 88 } },
      { hwnd: 2, className: 'ZPSettingWndClass', title: '設定', rect: { width: 816, height: 705 } },
      { hwnd: 3, className: 'zMeetingNotificationWndClass', title: '', rect: { width: 288, height: 48 } },
      { hwnd: 4, className: 'ZPFloatToolbarClass', title: '畫面分享會議控制項', rect: { width: 800, height: 23 } },
      { hwnd: 5, className: 'ZPPTEnhanceLoginMainWindowClassEx', title: 'Zoom Workplace', rect: { width: 1640, height: 900 } },
      { hwnd: 6, className: 'ZPMainFrmWndClassEx', title: 'Zoom Meeting', rect: { width: 1280, height: 720 } }
    ];
    assert.equal(pickBestZoomFocusTarget(wins)?.hwnd, 6);
    assert.equal(pickBestZoomFocusTarget(wins.slice(0, 5))?.hwnd, 5);
    assert.equal(pickBestZoomFocusTarget(wins.slice(0, 5), { allowLobby: false }), null);
    assert.equal(pickBestZoomFocusTarget([]), null);
  });

  test('resolveAutoFlipTarget：僅於進入分享翻轉 OneStage；工具列自動隱藏絕不誤翻轉或誤停音', () => {
    assert.equal(resolveAutoFlipTarget({ prevSharing: false, nextSharing: true, enabled: true, autoFlip: true }), 'onestage');
    assert.equal(resolveAutoFlipTarget({ prevSharing: true, nextSharing: false, enabled: true, autoFlip: true }), null);
    assert.equal(resolveAutoFlipTarget({ prevSharing: true, nextSharing: true, enabled: true, autoFlip: true }), null);
    assert.equal(resolveAutoFlipTarget({ prevSharing: false, nextSharing: true, enabled: false, autoFlip: true }), null);
    assert.equal(resolveAutoFlipTarget({ prevSharing: true, nextSharing: false, enabled: true, autoFlip: false }), null);
  });

  test('Controller：Zoom 未啟動不亂送 Alt+S；停分享送鍵＋音訊回呼＋翻轉；輪詢邊緣自動翻轉', async () => {
    let altSCount = 0;
    let stopCbCount = 0;
    let consoleFocusCount = 0;
    const focusedHwnds = [];
    let currentWins = [];

    const ctrl = createZoomMeetingController({
      probe: () => ({
        monitors: [primaryMon],
        virtualMonitors: [],
        primaryMonitor: primaryMon,
        zoomRunning: currentWins.length > 0,
        windows: currentWins,
        onVirtualMonitor: []
      }),
      focusZoom: (h) => { focusedHwnds.push(h); return true; },
      sendAltS: () => { altSCount += 1; return true; },
      focusConsole: () => { consoleFocusCount += 1; },
      onShareStop: () => { stopCbCount += 1; },
      pollIntervalMs: 5000
    });

    try {
      // 未啟動容錯
      const noRun1 = await ctrl.run({ op: 'shareTrigger' });
      const noRun2 = await ctrl.run({ op: 'shareStop' });
      assert.equal(noRun1.code, 'ZOOM_NOT_RUNNING');
      assert.equal(noRun2.code, 'ZOOM_NOT_RUNNING');
      assert.equal(altSCount, 0);

      // 開啟模式，目前人臉中
      currentWins = [{ hwnd: 50, className: 'ZPMainFrmWndClassEx', title: 'Zoom Meeting', rect: { width: 1280, height: 720 } }];
      await ctrl.run({ op: 'setMode', enabled: true, autoFlip: true, autoPauseOnStopShare: true });

      // 模擬使用者點了螢幕 2 -> 開始分享（工具列出現）
      currentWins = [
        { hwnd: 50, className: 'ZPMainFrmWndClassEx', title: 'Zoom Meeting', rect: { width: 1280, height: 720 } },
        { hwnd: 51, className: 'ZPFloatToolbarClass', title: '畫面分享會議控制項', rect: { width: 800, height: 23 } }
      ];
      ctrl.runProbe({ evict: false, checkFlip: true });
      assert.equal(consoleFocusCount, 1);

      // 優雅停止分享
      const stopRes = await ctrl.run({ op: 'shareStop' });
      assert.equal(stopRes.ok, true);
      assert.equal(stopRes.wasSharing, true);
      assert.equal(stopRes.sentAltS, true);
      assert.equal(altSCount, 1);
      assert.equal(stopCbCount, 1);
      assert.equal(stopRes.flippedToZoom, true);
      assert.equal(focusedHwnds.at(-1), 50);

      // 再分享觸發
      const trigRes = await ctrl.run({ op: 'shareTrigger' });
      assert.equal(trigRes.ok, true);
      assert.equal(trigRes.triggered, true);
      assert.equal(altSCount, 2);
    } finally {
      ctrl.stop();
    }
  });

  test('StageStore CommandBus：ZOOM_SHARE_TRIGGER / ZOOM_SHARE_STOP 全鏈路契約', async () => {
    const store = createStageStore({
      onEffect: async (eff) => {
        if (eff.type !== 'ZOOM_OP') return null;
        if (eff.op === 'shareTrigger') return { ok: true, triggered: true, zoomRunning: true, sharing: false };
        if (eff.op === 'shareStop') return { ok: true, wasSharing: true, sentAltS: true, flippedToZoom: true, zoomRunning: true, sharing: false, lastFlipTarget: 'zoom' };
        return { ok: true };
      }
    });
    const t = await store.dispatch({ cmd: 'ZOOM_SHARE_TRIGGER' });
    assert.equal(t.ok, true);
    assert.equal(t.result.triggered, true);

    const s = await store.dispatch({ cmd: 'ZOOM_SHARE_STOP' });
    assert.equal(s.ok, true);
    assert.equal(s.result.sentAltS, true);
    assert.equal(s.result.flippedToZoom, true);
    assert.equal(s.state.zoom.lastFlipTarget, 'zoom');
  });
});

describe('Zoom 會議模式 Ticket 04 — 專屬秒切、頂邊懸浮藥丸與智慧 Alt+S 提醒', () => {
  const primaryMon = {
    deviceName: '\\\\.\\DISPLAY1',
    isPrimary: true,
    isVirtual: false,
    rect: { left: 0, top: 0, right: 1920, bottom: 1080, width: 1920, height: 1080 },
    workRect: { left: 0, top: 0, right: 1920, bottom: 1032, width: 1920, height: 1032 }
  };

  test('resolveFocusSwitchTarget：僅在 100% Zoom ⇄ 100% OneStage 間精準切換', () => {
    assert.equal(resolveFocusSwitchTarget({ requestedTarget: 'zoom', foregroundPid: 1, selfPid: 2 }), 'zoom');
    assert.equal(resolveFocusSwitchTarget({ requestedTarget: 'onestage', foregroundPid: 1, selfPid: 1 }), 'onestage');
    assert.equal(resolveFocusSwitchTarget({ requestedTarget: 'toggle', foregroundPid: 999, selfPid: 999 }), 'zoom');
    assert.equal(resolveFocusSwitchTarget({ requestedTarget: 'toggle', foregroundPid: 555, selfPid: 999 }), 'onestage');
    assert.equal(resolveFocusSwitchTarget({ requestedTarget: 'toggle', foregroundPid: 0, selfPid: 0, activeApp: 'onestage' }), 'zoom');
    assert.equal(resolveFocusSwitchTarget({ requestedTarget: 'toggle', foregroundPid: 0, selfPid: 0, activeApp: 'zoom' }), 'onestage');
  });

  test('computeTopPillBounds：置中於主螢幕頂邊，窄螢幕不溢出', () => {
    const b = computeTopPillBounds(primaryMon.workRect, 216, 32);
    assert.deepEqual(b, { x: 852, y: 4, width: 216, height: 32 });
    const narrow = computeTopPillBounds({ left: 0, top: 0, right: 200, bottom: 400, width: 200, height: 400 }, 216, 32);
    assert.ok(narrow.x >= 0);
    assert.ok(narrow.x + narrow.width <= 200);
  });

  test('Controller：switchFocus 雙向對切與停分享失敗自動觸發 Alt+S 智慧提醒', async () => {
    let fgPid = 9999;
    let consoleFocus = 0;
    const zoomFocused = [];
    const hints = [];
    const wins = [
      { hwnd: 60, className: 'ZPMainFrmWndClassEx', title: 'Zoom Meeting', rect: { width: 1280, height: 720 } },
      { hwnd: 61, className: 'ZPFloatToolbarClass', title: '畫面分享會議控制項', rect: { width: 800, height: 23 } }
    ];
    let currentWins = wins;

    const ctrl = createZoomMeetingController({
      probe: () => ({
        monitors: [primaryMon],
        virtualMonitors: [],
        primaryMonitor: primaryMon,
        zoomRunning: currentWins.length > 0,
        windows: currentWins,
        onVirtualMonitor: []
      }),
      focusZoom: (h) => { zoomFocused.push(h); return true; },
      sendAltS: () => true,
      focusConsole: () => { consoleFocus += 1; },
      getForegroundPid: () => fgPid,
      excludePid: 9999,
      verifyDelayMs: 60,
      onStateSnapshot: (snap) => { if (snap.altSHint !== undefined) hints.push(snap.altSHint); },
      pollIntervalMs: 5000
    });

    try {
      // OneStage 在前景 -> toggle 應切向 Zoom
      const r1 = await ctrl.run({ op: 'switchFocus', target: 'toggle' });
      assert.equal(r1.ok, true);
      assert.equal(r1.switchedTo, 'zoom');
      assert.equal(zoomFocused.at(-1), 60);

      // Zoom 在前景 -> toggle 應切回 OneStage
      fgPid = 3624;
      const r2 = await ctrl.run({ op: 'switchFocus', target: 'toggle' });
      assert.equal(r2.ok, true);
      assert.equal(r2.switchedTo, 'onestage');
      assert.equal(consoleFocus, 1);

      // 模擬送出 Alt+S 後工具列仍在（未勾全域）-> 應自動跳出智慧提醒
      await ctrl.run({ op: 'shareStop' });
      await new Promise((r) => setTimeout(r, 120));
      assert.ok(hints.some((h) => h.includes('Alt+S') && h.includes('全域')), '停分享未生效時應出現 Alt+S 全域提醒');

      // 之後偵測到真的停止分享 -> 提醒應自動清空
      currentWins = [wins[0]];
      const after = ctrl.runProbe({ evict: false, checkFlip: false });
      assert.equal(after.altSHint, '');
    } finally {
      ctrl.stop();
    }
  });

  test('StageStore CommandBus：ZOOM_SWITCH_FOCUS 參數枚舉驗證與正常派發', async () => {
    const store = createStageStore({
      onEffect: async (eff) => (eff.type === 'ZOOM_OP' ? { ok: true, switchedTo: eff.target, activeApp: 'zoom', zoomRunning: true } : null)
    });
    const bad = await store.dispatch({ cmd: 'ZOOM_SWITCH_FOCUS', target: 'chrome' });
    assert.equal(bad.ok, false);
    assert.equal(bad.code, 'ENUM_MISMATCH');

    const okRes = await store.dispatch({ cmd: 'ZOOM_SWITCH_FOCUS', target: 'zoom' });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.result.switchedTo, 'zoom');
    assert.equal(okRes.state.zoom.activeApp, 'zoom');
  });
});

describe('Zoom 會議模式 Ticket 05 — 會議音訊安全艙（插話降音／靜音／PVW 硬鎖／黑屏停音）', () => {
  test('computeEffectiveStageGain & applyStageAudioPatch：正常、降音、靜音覆蓋與夾持', () => {
    assert.equal(computeEffectiveStageGain({ muted: false, ducked: false, masterGain: 1 }), 1);
    assert.equal(computeEffectiveStageGain({ muted: false, ducked: true, duckLevel: 0.15, masterGain: 1 }), 0.15);
    assert.equal(computeEffectiveStageGain({ muted: true, ducked: true, duckLevel: 0.15, masterGain: 1 }), 0);
    assert.equal(computeEffectiveStageGain({ muted: false, ducked: true, duckLevel: 2.5, masterGain: 0.8 }), 0.8);

    const s1 = applyStageAudioPatch(null, { ducked: true, duckLevel: 0.2 });
    assert.equal(s1.effectiveGain, 0.2);
    assert.equal(s1.pvwForceMute, true);

    const s2 = applyStageAudioPatch(s1, { muted: true });
    assert.equal(s2.effectiveGain, 0);

    const s3 = applyStageAudioPatch(s2, { muted: false });
    assert.equal(s3.effectiveGain, 0.2);
  });

  test('StageStore CommandBus：STAGE_AUDIO_DUCK / STAGE_AUDIO_MUTE 與 STAGE_AUDIO_SYNC 效果', async () => {
    const effects = [];
    const store = createStageStore({
      onEffect: async (eff) => {
        effects.push(eff);
        return null;
      }
    });

    const d = await store.dispatch({ cmd: 'STAGE_AUDIO_DUCK', active: true });
    assert.equal(d.ok, true);
    assert.equal(d.state.stageAudio.ducked, true);
    assert.equal(d.state.stageAudio.effectiveGain, 0.15);
    assert.equal(d.state.stageAudio.pvwForceMute, true);
    assert.equal(effects.at(-1)?.type, 'STAGE_AUDIO_SYNC');

    const m = await store.dispatch({ cmd: 'STAGE_AUDIO_MUTE', muted: true });
    assert.equal(m.ok, true);
    assert.equal(m.state.stageAudio.effectiveGain, 0);

    const u = await store.dispatch({ cmd: 'STAGE_AUDIO_MUTE', muted: false });
    assert.equal(u.ok, true);
    assert.equal(u.state.stageAudio.effectiveGain, 0.15);
  });

  test('DECK_BLACKOUT 開啟時自動暫停影片、背景音並對 PGM 網頁送出 pause', async () => {
    const effects = [];
    const store = createStageStore({
      onEffect: async (eff) => {
        effects.push(eff);
        return null;
      }
    });
    // 模擬正在播放中的 PGM 網頁與背景音
    const rAdd = await store.dispatch({ cmd: 'RUNDOWN_ADD', type: 'web', title: 'Test Web', source: 'https://example.com' });
    assert.equal(rAdd.ok, true);
    const cueId = rAdd.state.rundown[0].id;
    await store.dispatch({ cmd: 'DECK_LOAD_SLOT', slot: 'pgm', cueId });
    await store.dispatch({ cmd: 'MEDIA_CONTROL', slot: 'pgm', action: 'play' });

    const bo = await store.dispatch({ cmd: 'DECK_BLACKOUT', active: true });
    assert.equal(bo.ok, true);
    assert.equal(bo.state.blackout, true);
    assert.equal(bo.state.bgAudio.playing, false);
    const pauseEff = effects.find((e) => e.type === 'WEB_MEDIA_CONTROL' && e.slot === 'pgm' && e.action === 'pause');
    assert.ok(pauseEff, '開啟黑屏時應對 PGM 網頁送出 pause');
  });
});

describe('Zoom 實測改善 — 自動偵測關閉、懸浮列整合與分離視窗獨立字體縮放', () => {
  test('曾偵測到 Zoom 運作 → 關閉後連續 2 次輪詢自動關閉 Zoom 模式與停止輪詢', () => {
    const snapshots = [];
    let currentWins = [
      { hwnd: 301, pid: 5000, className: 'ZPMainFrmWndClassEx', title: 'Zoom Meeting', inVirtualMonitor: false, rect: { left: 100, top: 100, width: 900, height: 600 } }
    ];
    const ctrl = createZoomMeetingController({
      probe: () => ({
        monitors: [],
        virtualMonitors: [],
        primaryMonitor: null,
        zoomRunning: currentWins.length > 0,
        windows: currentWins,
        onVirtualMonitor: []
      }),
      onStateSnapshot: (snap) => snapshots.push(snap),
      pollIntervalMs: 5000
    });
    try {
      ctrl.run({ op: 'setMode', enabled: true, quarantineEnabled: false });
      assert.equal(ctrl.isEnabled(), true);

      // 模擬 Zoom 關閉
      currentWins = [];
      const t1 = ctrl.runProbe({ fromPoll: true });
      assert.equal(t1.enabled, true, '第 1 次偵測不到應防抖不誤關');
      const t2 = ctrl.runProbe({ fromPoll: true });
      assert.equal(t2.enabled, false, '連續 2 次偵測不到應自動關閉 Zoom 模式');
      assert.equal(t2.pillVisible, false);
      assert.equal(t2.zoomRunning, false);
      assert.equal(t2.sharing, false);
      assert.equal(ctrl.isPolling(), false);
      assert.equal(snapshots.at(-1)?.enabled, false);
    } finally {
      ctrl.stop();
    }
  });

  test('開啟 Zoom 模式時原本未開 Zoom（待命模式）不會自動誤關', () => {
    const ctrl = createZoomMeetingController({
      probe: () => ({ monitors: [], virtualMonitors: [], primaryMonitor: null, zoomRunning: false, windows: [], onVirtualMonitor: [] }),
      pollIntervalMs: 5000
    });
    try {
      ctrl.run({ op: 'setMode', enabled: true, quarantineEnabled: false });
      ctrl.runProbe({ fromPoll: true });
      const res = ctrl.runProbe({ fromPoll: true });
      assert.equal(res.enabled, true);
      assert.equal(res.pillTone, 'standby');
    } finally {
      ctrl.stop();
    }
  });

  test('僅殘留 ZoomShadowFrameClass 陰影視窗時視為 Zoom 已關閉', () => {
    let currentWins = [
      { hwnd: 401, pid: 5000, className: 'ZPMainFrmWndClassEx', title: 'Zoom Meeting', inVirtualMonitor: false, rect: { left: 100, top: 100, width: 900, height: 600 } }
    ];
    const ctrl = createZoomMeetingController({
      probe: () => ({ monitors: [], virtualMonitors: [], primaryMonitor: null, zoomRunning: true, windows: currentWins, onVirtualMonitor: [] }),
      pollIntervalMs: 5000
    });
    try {
      ctrl.run({ op: 'setMode', enabled: true, quarantineEnabled: false });
      currentWins = [
        { hwnd: 402, pid: 5000, className: 'ZoomShadowFrameClass', title: 'ZoomPTUIShadow', inVirtualMonitor: false, rect: { left: 100, top: 100, width: 200, height: 60 } }
      ];
      ctrl.runProbe({ fromPoll: true });
      const res = ctrl.runProbe({ fromPoll: true });
      assert.equal(res.zoomRunning, false);
      assert.equal(res.enabled, false);
      assert.equal(res.pillVisible, false);
    } finally {
      ctrl.stop();
    }
  });

  test('靜態契約：懸浮列包含分享／停分享／清螢幕／關模式；分離視窗字體縮放獨立儲存', () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const pillHtml = fs.readFileSync(path.join(root, 'public/zoom-pill.html'), 'utf8');
    for (const id of ['pill-toggle', 'pill-peek', 'pill-share', 'pill-stop', 'pill-evict', 'pill-close-mode']) {
      assert.ok(pillHtml.includes(`id="${id}"`), `zoom-pill.html 缺少 #${id}`);
    }
    const pillJs = fs.readFileSync(path.join(root, 'public/zoom-pill.js'), 'utf8');
    assert.ok(pillJs.includes('ZOOM_MODE_SET') && pillJs.includes('enabled: false'), '關模式必須送 ZOOM_MODE_SET enabled:false');

    const scaleJs = fs.readFileSync(path.join(root, 'public/console-ui-scale.js'), 'utf8');
    assert.ok(scaleJs.includes('.popout.${POPOUT_PANEL_ID}'), '分離視窗字體縮放應依 panel ID 獨立儲存');
    assert.ok(scaleJs.includes('export function stepUiScale'), '應匯出 stepUiScale 供分離視窗呼叫');

    const dockJs = fs.readFileSync(path.join(root, 'public/console-layout-dock.js'), 'utf8');
    assert.ok(dockJs.includes('popout-ui-scale-reset'), '分離視窗標題列應包含獨立縮放控制列');
  });
});
