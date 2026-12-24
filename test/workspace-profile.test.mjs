/**
 * OneStage (壹舞台) — 情境式工作台 (Workspace Profiles)、雙模式、主題與單軌 Next 0-DOM 單元測試
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStageStore } from '../src/core/stage-store.mjs';
import { createLibraryStore } from '../src/core/library-store.mjs';
import { getAiCapabilitySchema } from '../src/core/command-schema.mjs';
import {
  WORKSPACE_MODULE_KEYS,
  resolveWorkspaceVisibility,
  hasActiveDskOutput
} from '../src/core/workspace-profile-logic.mjs';

describe('情境式工作台 (Workspace Profiles) 0-DOM 核心狀態機', () => {
  test('出廠預設 4 大情境與 8 顆積木矩陣完全符合規格，且未選前維持相容全開底盤', () => {
    const store = createStageStore();
    const st = store.getState();

    assert.equal(WORKSPACE_MODULE_KEYS.length, 8);
    assert.equal(st.workspace.profiles.length, 4);
    assert.equal(st.workspace.activeProfileId, null);

    // 相容底盤：未選情境前全開，確保既有 E2E DOM 完整可見
    const compatVis = resolveWorkspaceVisibility(st.workspace);
    assert.equal(compatVis.compatAllOpen, true);
    assert.equal(compatVis.showLauncher, true);
    assert.equal(compatVis.dualDeck, true);
    assert.equal(compatVis.theme, 'light');
    assert.deepEqual(compatVis.hiddenPanels, []);

    const byId = Object.fromEntries(st.workspace.profiles.map((p) => [p.id, p]));
    assert.equal(byId.presentation.defaultTheme, 'light');
    assert.equal(byId.presentation.modules.dualDeck, false);
    assert.equal(byId.presentation.modules.pptHelper, true);
    assert.equal(byId.presentation.modules.dskOverlay, false);

    assert.equal(byId.study.defaultTheme, 'light');
    assert.equal(byId.study.modules.dualDeck, false);
    assert.equal(byId.study.modules.studyDeck, true);
    assert.equal(byId.study.modules.textDeck, true);

    assert.equal(byId.zoom.defaultTheme, 'light');
    assert.equal(byId.zoom.modules.dualDeck, false);
    assert.equal(byId.zoom.modules.zoomMeeting, true);

    assert.equal(byId.broadcast.defaultTheme, 'dark');
    assert.equal(byId.broadcast.modules.dualDeck, true);
    assert.equal(byId.broadcast.modules.dskOverlay, true);
    assert.equal(byId.broadcast.modules.shotbox, true);
    assert.equal(byId.broadcast.modules.studyDeck, true);
    assert.equal(byId.broadcast.modules.advancedControl, false);
  });

  test('AI Schema 完整註冊 6 條新指令，人類與 AI 100% 同源', () => {
    const schema = getAiCapabilitySchema();
    for (const cmd of [
      'UI_PROFILE_SELECT',
      'UI_PROFILE_UPDATE',
      'UI_PROFILE_RESET',
      'UI_WORK_MODE_SET',
      'UI_THEME_SET',
      'RUNDOWN_NEXT'
    ]) {
      assert.ok(schema.commands[cmd], `Schema 缺少指令 ${cmd}`);
    }
  });

  test('切換情境與自訂積木在演出中零中斷（PGM / DSK / Rundown 零變動）且正確持久化', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-ws-'));
    try {
      const libStore = createLibraryStore({ dataDir: tmpDir });
      const store = createStageStore({
        initialWorkspace: libStore.loadWorkspaceProfiles(),
        onEffect: async (eff) => {
          if (eff.type === 'WORKSPACE_PERSIST') libStore.saveWorkspaceProfiles(eff.workspace);
          return null;
        }
      });

      await store.dispatch({ cmd: 'RUNDOWN_ADD', id: 'cue-1', type: 'image', title: '封面', source: 'a.png' });
      await store.dispatch({ cmd: 'DECK_LOAD_SLOT', slot: 'pgm', cueId: 'cue-1' });
      await store.dispatch({ cmd: 'DSK_SET_CLOCK', visible: true });

      const pgmBefore = store.getState().pgm;
      const dskBefore = store.getState().dsk;
      const rdBefore = store.getState().rundown;

      // 選「簡報放映」並勾記住
      const sel1 = await store.dispatch({ cmd: 'UI_PROFILE_SELECT', profileId: 'presentation', remember: true });
      assert.equal(sel1.ok, true);
      assert.equal(sel1.state.workspace.activeProfileId, 'presentation');
      assert.equal(sel1.state.workspace.workMode, 'live');
      assert.equal(sel1.state.workspace.showLauncherOnStartup, false);

      // 驗證單軌投影
      const visP = resolveWorkspaceVisibility(sel1.state.workspace);
      assert.equal(visP.dualDeck, false);
      assert.equal(visP.theme, 'light');
      assert.deepEqual(visP.hiddenPanels, ['shotbox']);
      assert.deepEqual(visP.visibleTabs, ['library', 'ppt']);
      assert.equal(hasActiveDskOutput(sel1.state.dsk), true);

      // 演出中零中斷
      assert.deepEqual(sel1.state.pgm, pgmBefore);
      assert.deepEqual(sel1.state.dsk, dskBefore);
      assert.deepEqual(sel1.state.rundown, rdBefore);

      // 自訂卡片名稱與積木（幫簡報放映加上 DSK 與深色）
      const upd = await store.dispatch({
        cmd: 'UI_PROFILE_UPDATE',
        profileId: 'presentation',
        name: '我的主講模式',
        defaultTheme: 'dark',
        modules: { dskOverlay: true, shotbox: true }
      });
      assert.equal(upd.ok, true);
      const visUpd = resolveWorkspaceVisibility(upd.state.workspace);
      assert.equal(visUpd.activeProfile.name, '我的主講模式');
      assert.equal(visUpd.theme, 'dark');
      assert.equal(visUpd.modules.dskOverlay, true);
      assert.deepEqual(visUpd.hiddenPanels, []);

      // 模擬重啟讀取持久化
      const restored = libStore.loadWorkspaceProfiles();
      assert.equal(restored.activeProfileId, 'presentation');
      assert.equal(restored.showLauncherOnStartup, false);
      assert.equal(restored.launcherDismissed, true);
      const rp = restored.profiles.find((p) => p.id === 'presentation');
      assert.equal(rp.name, '我的主講模式');
      assert.equal(rp.defaultTheme, 'dark');
      assert.equal(rp.modules.dskOverlay, true);

      // 還原單張預設
      const rst = await store.dispatch({ cmd: 'UI_PROFILE_RESET', profileId: 'presentation' });
      assert.equal(rst.ok, true);
      const pAfter = rst.state.workspace.profiles.find((p) => p.id === 'presentation');
      assert.equal(pAfter.name, '簡報放映');
      assert.equal(pAfter.defaultTheme, 'light');
      assert.equal(pAfter.modules.dskOverlay, false);

      // 主題覆寫與 auto 跟隨情境預設
      await store.dispatch({ cmd: 'UI_THEME_SET', theme: 'dark' });
      assert.equal(resolveWorkspaceVisibility(store.getState().workspace).theme, 'dark');
      await store.dispatch({ cmd: 'UI_THEME_SET', theme: 'auto' });
      assert.equal(resolveWorkspaceVisibility(store.getState().workspace).theme, 'light');
      await store.dispatch({ cmd: 'UI_PROFILE_SELECT', profileId: 'broadcast' });
      assert.equal(resolveWorkspaceVisibility(store.getState().workspace).theme, 'dark');

      // 切換備課 / 演出模式不影響 PGM
      await store.dispatch({ cmd: 'UI_WORK_MODE_SET', mode: 'prep' });
      assert.equal(store.getState().workspace.workMode, 'prep');
      await store.dispatch({ cmd: 'UI_WORK_MODE_SET', mode: 'live' });
      assert.equal(store.getState().workspace.workMode, 'live');
      assert.deepEqual(store.getState().pgm, pgmBefore);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('RUNDOWN_NEXT：空清單安全回傳、單軌送 pgm 依序推進並於末項夾限不循環、雙軌預設送 pvw', async () => {
    const store = createStageStore();

    // 空清單安全回傳
    const emptyRes = await store.dispatch({ cmd: 'RUNDOWN_NEXT' });
    assert.equal(emptyRes.ok, true);
    assert.equal(emptyRes.result.atEnd, true);
    assert.equal(emptyRes.result.count, 0);

    await store.dispatch({ cmd: 'RUNDOWN_ADD', id: 'c1', type: 'image', title: '一', source: '1.png' });
    await store.dispatch({ cmd: 'RUNDOWN_ADD', id: 'c2', type: 'image', title: '二', source: '2.png' });
    await store.dispatch({ cmd: 'RUNDOWN_ADD', id: 'c3', type: 'image', title: '三', source: '3.png' });

    // 切到單軌簡報放映
    await store.dispatch({ cmd: 'UI_PROFILE_SELECT', profileId: 'presentation' });

    const r1 = await store.dispatch({ cmd: 'RUNDOWN_NEXT' });
    assert.equal(r1.ok, true);
    assert.equal(r1.result.target, 'pgm');
    assert.equal(r1.result.cueId, 'c1');
    assert.equal(r1.state.pgm.cueId, 'c1');

    const r2 = await store.dispatch({ cmd: 'RUNDOWN_NEXT' });
    assert.equal(r2.result.cueId, 'c2');
    assert.equal(r2.state.pgm.cueId, 'c2');

    const r3 = await store.dispatch({ cmd: 'RUNDOWN_NEXT' });
    assert.equal(r3.result.cueId, 'c3');
    assert.equal(r3.state.pgm.cueId, 'c3');

    // 末項夾限不循環
    const r4 = await store.dispatch({ cmd: 'RUNDOWN_NEXT' });
    assert.equal(r4.ok, true);
    assert.equal(r4.result.atEnd, true);
    assert.equal(r4.state.pgm.cueId, 'c3');

    // 切到雙軌視聽導播，預設目標應為 pvw
    await store.dispatch({ cmd: 'UI_PROFILE_SELECT', profileId: 'broadcast' });
    await store.dispatch({ cmd: 'DECK_LOAD_SLOT', slot: 'pgm', cueId: 'c1' });
    const rDual = await store.dispatch({ cmd: 'RUNDOWN_NEXT' });
    assert.equal(rDual.result.target, 'pvw');
    assert.equal(rDual.result.cueId, 'c2');
    assert.equal(rDual.state.pvw.cueId, 'c2');
    assert.equal(rDual.state.pgm.cueId, 'c1');
  });

  test('無效情境代號必須回傳錯誤，不靜默成功', async () => {
    const store = createStageStore();
    const res = await store.dispatch({ cmd: 'UI_PROFILE_SELECT', profileId: 'nonexistent' });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'PROFILE_NOT_FOUND');
  });
});
