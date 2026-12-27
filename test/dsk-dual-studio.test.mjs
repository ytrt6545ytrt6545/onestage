import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStageStore } from '../src/core/stage-store.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('DSK 雙層獨立疊加：DSK 1 字幕與 DSK 2 角標可同時開啟且互不覆蓋', async () => {
  const store = createStageStore({});
  const r1 = await store.dispatch({ cmd: 'DSK_SET_CARD', channel: 'dsk1', visible: true, title: '主講：廣海明月', align: 'center' });
  const r2 = await store.dispatch({ cmd: 'DSK_SET_CARD', channel: 'dsk2', visible: true, title: 'LIVE 角標', align: 'left', posX: 12, posY: 8 });
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  const dsk = store.getState().dsk;
  assert.equal(dsk.card.visible, true);
  assert.equal(dsk.card.title, '主講：廣海明月');
  assert.equal(dsk.badge.visible, true);
  assert.equal(dsk.badge.title, 'LIVE 角標');
  assert.equal(dsk.badge.align, 'left');

  // 單獨關閉 DSK 1 不影響 DSK 2
  await store.dispatch({ cmd: 'DSK_SET_CARD', channel: 'dsk1', visible: false });
  assert.equal(store.getState().dsk.card.visible, false);
  assert.equal(store.getState().dsk.badge.visible, true);

  // 開啟時鐘與倒數後一鍵全滅
  await store.dispatch({ cmd: 'DSK_SET_CLOCK', visible: true });
  await store.dispatch({ cmd: 'DSK_SET_COUNTDOWN', visible: true, seconds: 300 });
  const off = await store.dispatch({ cmd: 'DSK_ALL_OFF' });
  assert.equal(off.ok, true);
  const after = store.getState().dsk;
  assert.equal(after.card.visible, false);
  assert.equal(after.badge.visible, false);
  assert.equal(after.clock.visible, false);
  assert.equal(after.countdown.visible, false);
});

test('DSK_TIMER_ADJUST：支援 +1m / -1m / 暫停繼續 / 重置', async () => {
  let fakeNow = 1_000_000;
  const store = createStageStore({ now: () => fakeNow });
  await store.dispatch({ cmd: 'DSK_SET_COUNTDOWN', visible: true, seconds: 300 });
  const end0 = store.getState().dsk.countdown.endAtMs;
  assert.equal(end0, fakeNow + 300_000);

  await store.dispatch({ cmd: 'DSK_TIMER_ADJUST', deltaSec: 60 });
  assert.equal(store.getState().dsk.countdown.endAtMs, fakeNow + 360_000);

  await store.dispatch({ cmd: 'DSK_TIMER_ADJUST', deltaSec: -60 });
  assert.equal(store.getState().dsk.countdown.endAtMs, fakeNow + 300_000);

  fakeNow += 10_000;
  await store.dispatch({ cmd: 'DSK_TIMER_ADJUST', togglePause: true });
  assert.equal(store.getState().dsk.countdown.paused, true);
  assert.equal(store.getState().dsk.countdown.pausedRemainMs, 290_000);

  fakeNow += 20_000;
  await store.dispatch({ cmd: 'DSK_TIMER_ADJUST', togglePause: true });
  assert.equal(store.getState().dsk.countdown.paused, false);
  assert.equal(store.getState().dsk.countdown.endAtMs, fakeNow + 290_000);

  await store.dispatch({ cmd: 'DSK_TIMER_ADJUST', reset: true });
  assert.equal(store.getState().dsk.countdown.endAtMs, fakeNow + 300_000);
});

test('DSK 2.0 左控右看、16:9 PGM 實景草稿預覽與自訂外觀彈窗檔案結構契約', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'console-dsk-studio-html.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'dsk-studio.css'), 'utf8')
    + '\n' + fs.readFileSync(path.join(ROOT, 'public', 'dsk-studio-extra.css'), 'utf8');
  const shared = fs.readFileSync(path.join(ROOT, 'public', 'shared-dsk.js'), 'utf8');
  assert.ok(html.includes('⏱ 倒數') && html.includes('🕐 時間'));
  assert.ok(html.includes('字幕') && html.includes('角標'));
  assert.ok(html.includes('dsk-studio-splitter') && html.includes('dsk-preview-stage') && html.includes('dsk-draft-layer'));
  assert.ok(html.includes('btn-dsk-commit') && html.includes('btn-dsk-take-off') && html.includes('btn-dsk-revert') && html.includes('btn-dsk-all-off'));
  assert.ok(html.includes('dsk-customize-dialog') && html.includes('btn-dsk-customize'));
  assert.ok(html.includes('dsk-dlg-preview-stage') && html.includes('data-dlg-tab="style"') && html.includes('data-dlg-tab="font"') && html.includes('data-dlg-tab="backdrop"') && html.includes('dsk-backdrop-grid'));
  assert.ok(html.includes('btn-tmr-sub1m') && html.includes('btn-tmr-add1m') && html.includes('btn-tmr-pause') && html.includes('btn-tmr-reset'));
  assert.ok(!html.includes('ATEM DSK 通道控台'), '舊版重複 ATEM 通道控台應已移除');
  assert.ok(css.includes('.dsk-studio') && css.includes('.dsk-preview-stage-wrap') && css.includes('.dsk-splitter'));
  assert.ok(shared.includes('dsk-badge') && shared.includes('dskState.badge'));
});

test('切片 A：DSK_SET_TRANSFORM 座標縮放夾限與磁吸計算', async () => {
  const { snapPctValue } = await import('../public/console-dsk-canvas.js');
  assert.deepEqual(snapPctValue(49.2, false), { value: 50, snapped: 50 });
  assert.deepEqual(snapPctValue(3.4, false), { value: 4, snapped: 4 });
  assert.equal(snapPctValue(49.2, true).snapped, null);

  const store = createStageStore({});
  const r = await store.dispatch({ cmd: 'DSK_SET_TRANSFORM', channel: 'dsk2', posX: 25.5, posY: 18, scale: 3.5 });
  assert.equal(r.ok, true);
  assert.equal(store.getState().dsk.badge.posX, 25.5);
  assert.equal(store.getState().dsk.badge.posY, 18);
  assert.equal(store.getState().dsk.badge.scale, 2.5);
});

test('切片 A：CLK 格式／日期星期、TMR 歸零替換字與後端 3 秒真實撤下', async () => {
  let fakeNow = 2_000_000;
  const store = createStageStore({ now: () => fakeNow });
  await store.dispatch({ cmd: 'DSK_SET_CLOCK', visible: true, clockFormat: 'HH:mm:ss', showDate: true });
  assert.equal(store.getState().dsk.clock.clockFormat, 'HH:mm:ss');
  assert.equal(store.getState().dsk.clock.showDate, true);

  await store.dispatch({ cmd: 'DSK_SET_COUNTDOWN', visible: true, timerMode: 'duration', seconds: 5, expiredText: '即將開始', autoHideOnExpire: true });
  assert.equal(store.getState().dsk.countdown.expiredText, '即將開始');
  assert.equal(store.getState().dsk.countdown.visible, true);

  // 未滿歸零 + 3 秒不撤下
  fakeNow += 6_000;
  const p1 = await store.dispatch({ cmd: 'DSK_TICK_PRUNE' });
  assert.equal(p1.result.pruned, false);
  assert.equal(store.getState().dsk.countdown.visible, true);

  // 滿歸零 + 3 秒後真實關閉 visible
  fakeNow += 3_000;
  const p2 = await store.dispatch({ cmd: 'DSK_TICK_PRUNE' });
  assert.equal(p2.result.pruned, true);
  assert.equal(store.getState().dsk.countdown.visible, false);
});

test('切片 B：ATEM TIE 真聯動 DECK_CUT、AUTO 淡入淡出參數與 更換 × 挑選器契約', async () => {
  const store = createStageStore({});
  await store.dispatch({ cmd: 'DSK_SET_CARD', channel: 'dsk2', visible: false, title: '角標', tie: true, fadeMs: 450 });
  await store.dispatch({ cmd: 'DSK_SET_CLOCK', visible: true, tie: true });
  assert.equal(store.getState().dsk.badge.fadeMs, 450);

  // 第 1 次 CUT：TIE=true 的軌道翻轉到播放 (ON AIR)，且保持 TIE=true
  await store.dispatch({ cmd: 'DECK_CUT' });
  assert.equal(store.getState().dsk.badge.visible, true);
  assert.equal(store.getState().dsk.badge.tie, true);
  assert.equal(store.getState().dsk.clock.visible, false);
  assert.equal(store.getState().dsk.clock.tie, true);

  // 第 2 次 CUT：保持 TIE=true，再次翻轉回預覽 (OFF AIR -> PVW 預覽)
  await store.dispatch({ cmd: 'DECK_CUT' });
  assert.equal(store.getState().dsk.badge.visible, false);
  assert.equal(store.getState().dsk.badge.tie, true);
  assert.equal(store.getState().dsk.clock.visible, true);
  assert.equal(store.getState().dsk.clock.tie, true);

  const pickerJs = fs.readFileSync(path.join(ROOT, 'public', 'console-dsk-picker.js'), 'utf8');
  assert.ok(pickerJs.includes('DSK_ASSET_CATALOG') && pickerJs.includes('DSK_ASSET_WEBFONT') && pickerJs.includes('DSK_ASSET_LOCAL_FONTS'));
});

test('切片 C：0-DOM 去背引擎（去黑／去白／綠幕）與 DSK 圖片／PPT 來源', async () => {
  const { computeKeyedPixelRgba, applyKeyModeToRgbaBuffer } = await import('../src/core/dsk-keying.mjs');
  // 純黑去背 → alpha = 0
  assert.equal(computeKeyedPixelRgba(0, 0, 0, 255, 'luma-black')[3], 0);
  // 純白去背 → alpha = 0
  assert.equal(computeKeyedPixelRgba(255, 255, 255, 255, 'luma-white')[3], 0);
  // 純綠幕去背 → alpha = 0
  assert.equal(computeKeyedPixelRgba(0, 255, 0, 255, 'chroma-green')[3], 0);
  // 實色紅在綠幕模式保留 alpha = 255
  assert.equal(computeKeyedPixelRgba(220, 20, 20, 255, 'chroma-green')[3], 255);

  const buf = new Uint8ClampedArray([0, 255, 0, 255, 255, 0, 0, 255]);
  applyKeyModeToRgbaBuffer(buf, 'chroma-green');
  assert.equal(buf[3], 0);
  assert.equal(buf[7], 255);

  const store = createStageStore({});
  await store.dispatch({ cmd: 'DSK_SET_CARD', channel: 'dsk2', visible: true, sourceType: 'image', sourcePath: 'C:/logo.png', keyMode: 'luma-black' });
  assert.equal(store.getState().dsk.badge.sourceType, 'image');
  assert.equal(store.getState().dsk.badge.keyMode, 'luma-black');
});

test('切片 C：Shotbox 綁定 type:dsk 一鍵 Toggle 且不洗掉底層 PGM/PVW', async () => {
  const store = createStageStore({});
  await store.dispatch({ cmd: 'RUNDOWN_ADD', type: 'image', title: '底層主視覺', source: 'C:/kv.png' });
  const cueId = store.getState().rundown[0].id;
  await store.dispatch({ cmd: 'DECK_LOAD_SLOT', cueId, slot: 'pgm' });

  await store.dispatch({
    cmd: 'SHOTBOX_ASSIGN',
    padId: 2,
    item: {
      id: 'dsk-live-badge',
      type: 'dsk',
      title: 'LIVE 角標',
      source: 'dsk://dsk2',
      meta: { dsk: { channel: 'dsk2', snapshot: { title: 'LIVE', visible: true } } }
    }
  });
  const t1 = await store.dispatch({ cmd: 'SHOTBOX_TRIGGER', padId: 2 });
  assert.equal(t1.ok, true);
  assert.equal(t1.result.visible, true);
  assert.equal(store.getState().dsk.badge.visible, true);
  assert.equal(store.getState().pgm.title, '底層主視覺');

  const t2 = await store.dispatch({ cmd: 'SHOTBOX_TRIGGER', padId: 2 });
  assert.equal(t2.result.visible, false);
  assert.equal(store.getState().dsk.badge.visible, false);
  assert.equal(store.getState().pgm.title, '底層主視覺');
});

test('PVW 預覽同步掛載 DSK 疊加層，且流程點擊 dsk 素材不洗掉底層畫面', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'console.html'), 'utf8');
  const consoleJs = fs.readFileSync(path.join(ROOT, 'public', 'console.js'), 'utf8');
  assert.ok(html.includes('id="pvw-dsk-preview"'), 'console.html 必須在 PVW 內掛載 #pvw-dsk-preview');
  assert.ok(consoleJs.includes('pvwDskRefs') && consoleJs.includes('updateDskElements(pvwDskRefs'), 'console.js 必須同步更新 PVW DSK 預覽');

  const store = createStageStore({});
  await store.dispatch({ cmd: 'RUNDOWN_ADD', type: 'image', title: '底圖', source: 'C:/bg.png' });
  await store.dispatch({ cmd: 'DECK_LOAD_SLOT', cueId: store.getState().rundown[0].id, slot: 'pvw' });
  await store.dispatch({
    cmd: 'RUNDOWN_ADD', type: 'dsk', title: 'DSK 角標', source: 'dsk://dsk2',
    meta: { dsk: { channel: 'dsk2', snapshot: { title: '角標測試', visible: true } } }
  });
  await store.dispatch({ cmd: 'DECK_LOAD_SLOT', cueId: store.getState().rundown[1].id, slot: 'pvw' });
  assert.equal(store.getState().dsk.badge.visible, true);
  assert.equal(store.getState().pvw.title, '底圖');

  // TIE 預覽邏輯：OFF AIR 時亮 TIE -> PVW 立即預覽顯示；ON AIR 時亮 TIE -> PVW 預覽即將撤下
  const sharedJs = fs.readFileSync(path.join(ROOT, 'public', 'shared-dsk.js'), 'utf8');
  assert.ok(sharedJs.includes('export function buildPvwDskPreviewState'));
  assert.ok(consoleJs.includes('buildPvwDskPreviewState(state.dsk)'));

  // PVW / PGM 皆可拖曳、拉角與滾輪縮放
  const canvasJs = fs.readFileSync(path.join(ROOT, 'public', 'console-dsk-canvas.js'), 'utf8');
  assert.ok(canvasJs.includes("getElementById('pvw-dsk-preview')") && canvasJs.includes("mode: isResize ? 'resize' : 'move'"));
  assert.ok(canvasJs.includes('dsk-resize-handle') && canvasJs.includes('scale(${next})'));
  assert.ok(sharedJs.includes('scale(${scale})'), '縮放需併入 transform，避免被 translate 覆寫');
});
