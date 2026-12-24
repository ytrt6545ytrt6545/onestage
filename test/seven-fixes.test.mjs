import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStageStore } from '../src/core/stage-store.mjs';
import { resolvePgmStepCommand, resolveStepDirFromKeyEvent } from '../public/console-transport-keys.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeStore() {
  const lib = [
    { id: 'img-rest', type: 'image', title: '休息圖卡', source: 'C:/fake/rest.png' },
    { id: 'img-bg', type: 'image', title: '蓮花背景', source: 'C:/fake/lotus.jpg' }
  ];
  return createStageStore({
    onEffect: async (eff) => {
      if (eff.type === 'LIBRARY_PERSIST_ADD') return { items: lib, item: eff.item };
      return { ok: true };
    }
  });
}

test('1. 常用 Shotbox：按一次投出、再按一次收回還原原本畫面（PGM 與 PVW 皆同）', async () => {
  const store = makeStore();
  await store.dispatch({ cmd: 'LIBRARY_ADD', type: 'image', title: '休息圖卡', source: 'C:/fake/rest.png' });
  // 先載入一張底圖到 PGM
  await store.dispatch({ cmd: 'RUNDOWN_ADD', type: 'image', title: '主視覺', source: 'C:/fake/kv.png' });
  const kvCueId = store.getState().rundown[0].id;
  const loadRes = await store.dispatch({ cmd: 'DECK_LOAD_SLOT', cueId: kvCueId, slot: 'pgm' });
  assert.equal(loadRes.ok, true);
  assert.equal(store.getState().pgm.title, '主視覺');
  await store.dispatch({ cmd: 'SHOTBOX_MODE', triggerMode: 'pgm' });
  await store.dispatch({ cmd: 'SHOTBOX_ASSIGN', padId: 1, libraryId: 'img-rest' });

  // 按一次：投出休息圖卡
  const r1 = await store.dispatch({ cmd: 'SHOTBOX_TRIGGER', padId: 1 });
  assert.equal(r1.ok, true);
  assert.equal(r1.result.recalled, false);
  assert.equal(store.getState().pgm.title, '休息圖卡');

  // 再按一次：收回並還原原本的主視覺
  const r2 = await store.dispatch({ cmd: 'SHOTBOX_TRIGGER', padId: 1 });
  assert.equal(r2.ok, true);
  assert.equal(r2.result.recalled, true);
  assert.equal(store.getState().pgm.title, '主視覺');

  // PVW 空槽按一次投出、再按一次回空槽
  await store.dispatch({ cmd: 'SHOTBOX_MODE', triggerMode: 'pvw' });
  const p1 = await store.dispatch({ cmd: 'SHOTBOX_TRIGGER', padId: 1 });
  assert.equal(p1.result.recalled, false);
  assert.equal(store.getState().pvw.title, '休息圖卡');
  const p2 = await store.dispatch({ cmd: 'SHOTBOX_TRIGGER', padId: 1 });
  assert.equal(p2.result.recalled, true);
  assert.equal(store.getState().pvw.type, 'idle');
});

test('2. 獨立記憶資料夾：流程與素材庫使用不同 bucket', () => {
  const rundownJs = fs.readFileSync(path.join(ROOT, 'public', 'console-rundown-ui.js'), 'utf8');
  const shotboxJs = fs.readFileSync(path.join(ROOT, 'public', 'console-shotbox.js'), 'utf8');
  const ipcMjs = fs.readFileSync(path.join(ROOT, 'src', 'electron', 'ipc-handlers.mjs'), 'utf8');
  const preload = fs.readFileSync(path.join(ROOT, 'src', 'electron', 'preload.cjs'), 'utf8');
  assert.ok(rundownJs.includes("pickFile?.('library', 'rundown')"));
  assert.ok(shotboxJs.includes("pickFile('library', 'library')"));
  assert.ok(preload.includes('pickFile: (kind, bucket)'));
  assert.ok(ipcMjs.includes('last-dirs.json') && ipcMjs.includes('defaultPath'));
});

test('3 & 4. 動態按鈕列與滑鼠直控翻頁契約', () => {
  const interactJs = fs.readFileSync(path.join(ROOT, 'public', 'console-monitor-interact.js'), 'utf8');
  const consoleJs = fs.readFileSync(path.join(ROOT, 'public', 'console.js'), 'utf8');
  assert.ok(consoleJs.includes('updateTransportBars(state)'));
  assert.ok(interactJs.includes("addEventListener('contextmenu'"));
  assert.ok(interactJs.includes("cmd: 'DOC_STEP', slot, dir: 'next'"));
  assert.ok(interactJs.includes("cmd: 'DOC_STEP', slot, dir: 'prev'"));
  assert.ok(interactJs.includes("cmd: 'TEXT_PAGE', slot, dir: 'next'"));
  assert.ok(interactJs.includes("cmd: 'TEXT_PAGE', slot, dir: 'prev'"));
});

test('5. 字卡支援素材庫背景圖片與暗化遮罩勾選（同源指令 TEXT_LOAD / TEXT_STYLE）', async () => {
  const store = makeStore();
  await store.dispatch({ cmd: 'LIBRARY_ADD', type: 'image', title: '蓮花背景', source: 'C:/fake/lotus.jpg' });
  const r1 = await store.dispatch({
    cmd: 'TEXT_LOAD',
    slot: 'pvw',
    text: '第一行測試文字\n第二行測試文字',
    bgImageId: 'img-bg',
    bgDim: true
  });
  assert.equal(r1.ok, true);
  assert.equal(store.getState().pvw.textDeck.bgImageId, 'img-bg');
  assert.equal(store.getState().pvw.textDeck.bgImagePath, 'C:/fake/lotus.jpg');
  assert.equal(store.getState().pvw.textDeck.bgDim, true);

  // 取消暗化遮罩
  const r2 = await store.dispatch({ cmd: 'TEXT_STYLE', slot: 'pvw', bgDim: false });
  assert.equal(r2.ok, true);
  assert.equal(store.getState().pvw.textDeck.bgDim, false);

  // 切回純色背景
  const r3 = await store.dispatch({ cmd: 'TEXT_STYLE', slot: 'pvw', bgImageId: 'none' });
  assert.equal(r3.ok, true);
  assert.equal(store.getState().pvw.textDeck.bgImageId, null);
  assert.equal(store.getState().pvw.textDeck.bgImagePath, null);
});

test('6. 鍵盤上下左右與簡報筆 PageUp/PageDown 僅控 PGM', () => {
  assert.equal(resolveStepDirFromKeyEvent({ key: 'ArrowRight' }), 'next');
  assert.equal(resolveStepDirFromKeyEvent({ key: 'ArrowDown' }), 'next');
  assert.equal(resolveStepDirFromKeyEvent({ key: 'PageDown' }), 'next');
  assert.equal(resolveStepDirFromKeyEvent({ key: 'ArrowLeft' }), 'prev');
  assert.equal(resolveStepDirFromKeyEvent({ key: 'ArrowUp' }), 'prev');
  assert.equal(resolveStepDirFromKeyEvent({ key: 'PageUp' }), 'prev');
  assert.equal(resolveStepDirFromKeyEvent({ key: 'ArrowRight', ctrlKey: true }), null);

  assert.deepEqual(resolvePgmStepCommand({ type: 'ppt' }, 'next'), { cmd: 'PPT_STEP', slot: 'pgm', dir: 'next' });
  assert.deepEqual(resolvePgmStepCommand({ type: 'pdf' }, 'prev'), { cmd: 'DOC_STEP', slot: 'pgm', dir: 'prev' });
  assert.deepEqual(resolvePgmStepCommand({ type: 'word' }, 'next'), { cmd: 'DOC_STEP', slot: 'pgm', dir: 'next' });
  assert.deepEqual(resolvePgmStepCommand({ type: 'text' }, 'prev'), { cmd: 'TEXT_PAGE', slot: 'pgm', dir: 'prev' });
  assert.equal(resolvePgmStepCommand({ type: 'idle' }, 'next'), null);
  assert.equal(resolvePgmStepCommand({ type: 'image' }, 'next'), null);
});

test('7. 空舞台無主視覺時純黑無字', () => {
  const stageHtml = fs.readFileSync(path.join(ROOT, 'public', 'stage.html'), 'utf8');
  const stageCss = fs.readFileSync(path.join(ROOT, 'public', 'stage.css'), 'utf8');
  const idleBlock = stageHtml.match(/<div id="layer-idle"[^>]*>([\s\S]*?)<\/div>/);
  assert.ok(idleBlock, 'stage.html 必須有 #layer-idle');
  assert.equal(idleBlock[1].trim(), '', '#layer-idle 內不得有任何文字');
  assert.ok(stageCss.includes('background: #000000;'), 'stage.css 必須為純黑背景');
});
