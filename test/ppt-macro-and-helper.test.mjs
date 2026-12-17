/**
 * OneStage (壹舞台) — 預覽直控預設開啟、PPT 時間計算巨集與文件預覽助手 (縮圖＋改字寫回) 測試
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStageStore } from '../src/core/stage-store.mjs';
import { validateCommand, getAiCapabilitySchema } from '../src/core/command-schema.mjs';
import { computeContainedCoords } from '../src/core/interact-logic.mjs';
import { createLibraryStore } from '../src/core/library-store.mjs';
import { createPptDriver } from '../src/native/ppt-driver.mjs';
import { listSlideShowWindows } from '../src/native/win32.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

describe('👆 預覽直控預設開啟 ＋ 0-DOM PPT 改字與縮圖指令契約', () => {
  test('PVW 直控預設為開啟 (pvw: true, pgm: false)，console.html 初始文字同步為「直控: 開」', () => {
    const js = fs.readFileSync(path.join(ROOT, 'public', 'console-monitor-interact.js'), 'utf8');
    const html = fs.readFileSync(path.join(ROOT, 'public', 'console.html'), 'utf8');
    assert.match(js, /interactEnabled\s*=\s*\{\s*pvw:\s*true,\s*pgm:\s*false\s*\}/);
    assert.match(html, /id="btn-pvw-interact"[^>]*btn-active-green[^>]*>👆 直控: 開</);
    assert.match(html, /id="btn-pgm-interact"[^>]*>👆 直控: 關</);
  });

  test('computeContainedCoords 正確處理 16:9 與 4:3 object-fit: contain 黑邊換算', () => {
    // 容器 1600x900 放 4:3 內容 -> 內容寬 1200、左右各 200px 黑邊
    const rect = { left: 0, top: 0, width: 1600, height: 900 };
    const leftEdge = computeContainedCoords(200, 450, rect, 4 / 3);
    assert.equal(leftEdge.x, 0);
    assert.equal(leftEdge.y, 0.5);
    const center = computeContainedCoords(800, 450, rect, 4 / 3);
    assert.equal(center.x, 0.5);
    assert.equal(center.y, 0.5);
    const rightEdge = computeContainedCoords(1400, 450, rect, 4 / 3);
    assert.equal(rightEdge.x, 1);
  });

  test('CommandBus 支援 PPT_GET_TEXTS / PPT_SET_TEXT / PPT_GET_THUMBS / PPT_OPEN_NATIVE 並回傳巨集點擊結果', async () => {
    assert.equal(validateCommand({ cmd: 'PPT_GET_TEXTS', slot: 'pvw' }).ok, true);
    assert.equal(validateCommand({ cmd: 'PPT_SET_TEXT', slot: 'pvw', shapeIndex: 3, text: '5' }).ok, true);
    assert.equal(validateCommand({ cmd: 'PPT_GET_THUMBS', slot: 'pvw', force: false }).ok, true);
    assert.equal(validateCommand({ cmd: 'PPT_OPEN_NATIVE', slot: 'pgm', slide: 26 }).ok, true);

    const effects = [];
    const store = createStageStore({
      onEffect: async (eff) => {
        effects.push(eff);
        if (eff.type === 'PPT_OPEN') return { hwnd: 1001, slideIndex: 1, slideCount: 27, clickIndex: 0, clickCount: 0 };
        if (eff.type === 'PPT_CLICK') {
          return {
            hwnd: 1001, slideIndex: 8, slideCount: 27, clickIndex: 0, clickCount: 0,
            hit: true, kind: 'run_macro', macroName: 'StartClockForCurrentPresentation', macroActive: true
          };
        }
        if (eff.type === 'PPT_GET_TEXTS') {
          return { slide: 26, items: [{ shapeIndex: 3, name: 'TextBox 3', text: '3' }] };
        }
        if (eff.type === 'PPT_SET_TEXT') {
          return { updated: true, slide: 26, shapeIndex: 3, text: eff.text };
        }
        if (eff.type === 'PPT_GET_THUMBS') {
          return { slideCount: 27, thumbs: [{ slide: 1, path: 'slide-1.png', exists: true }] };
        }
        if (eff.type === 'PPT_OPEN_NATIVE') {
          return { opened: true, slide: eff.slide };
        }
        return null;
      }
    });

    await store.dispatch({ cmd: 'RUNDOWN_ADD', id: 'deck1', type: 'ppt', title: '課表', source: 'C:\\demo.pptm' });
    await store.dispatch({ cmd: 'DECK_LOAD_SLOT', slot: 'pvw', cueId: 'deck1' });

    const clickRes = await store.dispatch({ cmd: 'PPT_CLICK', slot: 'pvw', x: 0.89, y: 0.11 });
    assert.equal(clickRes.ok, true);
    assert.equal(clickRes.result.hit, true);
    assert.equal(clickRes.result.kind, 'run_macro');
    assert.equal(clickRes.result.macroName, 'StartClockForCurrentPresentation');

    const textsRes = await store.dispatch({ cmd: 'PPT_GET_TEXTS', slot: 'pvw', slide: 26 });
    assert.equal(textsRes.ok, true);
    assert.equal(textsRes.result.items[0].text, '3');

    const setRes = await store.dispatch({ cmd: 'PPT_SET_TEXT', slot: 'pvw', slide: 26, shapeIndex: 3, text: '5' });
    assert.equal(setRes.ok, true);
    assert.equal(setRes.result.updated, true);
    assert.equal(setRes.result.text, '5');

    const thumbsRes = await store.dispatch({ cmd: 'PPT_GET_THUMBS', slot: 'pvw' });
    assert.equal(thumbsRes.ok, true);
    assert.equal(thumbsRes.result.thumbs.length, 1);

    const nativeRes = await store.dispatch({ cmd: 'PPT_OPEN_NATIVE', slot: 'pvw', slide: 26 });
    assert.equal(nativeRes.ok, true);
    assert.equal(nativeRes.result.opened, true);
  });

  test('UI_LAYOUT_SET: AI 自描述揭露、4 大區互換、分隔線夾持、磁碟持久化與一鍵復位', async () => {
    const schema = getAiCapabilitySchema();
    assert.ok(schema.commands.UI_LAYOUT_SET, 'AI Schema 必須揭露 UI_LAYOUT_SET 指令');
    assert.equal(validateCommand({ cmd: 'UI_LAYOUT_SET', swapA: 'rundown', swapB: 'dock' }).ok, true);
    assert.equal(validateCommand({ cmd: 'UI_LAYOUT_SET', swapA: 'invalid', swapB: 'dock' }).ok, false);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-layout-'));
    try {
      const libStore = createLibraryStore({ dataDir: tmpDir });
      const store = createStageStore({
        initialLayout: libStore.loadUiLayout(),
        onEffect: async (eff) => {
          if (eff.type === 'UI_LAYOUT_PERSIST') libStore.saveUiLayout(eff.layout);
          return null;
        }
      });

      assert.deepEqual(store.getState().layout.slots, {
        leftTop: 'rundown',
        leftBottom: 'shotbox',
        rightTop: 'monitors',
        rightBottom: 'dock'
      });

      // 1. 互換 rundown 與 dock + 調整分隔線比例（並測試極端值安全夾持）
      const r1 = await store.dispatch({
        cmd: 'UI_LAYOUT_SET',
        swapA: 'rundown',
        swapB: 'dock',
        leftWidthPct: 40,
        rightSplitPct: 95 // 超出上限應被夾持至 80
      });
      assert.equal(r1.ok, true);
      assert.equal(r1.result.layout.slots.leftTop, 'dock');
      assert.equal(r1.result.layout.slots.rightBottom, 'rundown');
      assert.equal(r1.result.layout.leftWidthPct, 40);
      assert.equal(r1.result.layout.rightSplitPct, 80);

      // 2. 重開後從 data/ui-layout.json 還原
      const reloaded = libStore.loadUiLayout();
      assert.equal(reloaded.slots.leftTop, 'dock');
      assert.equal(reloaded.leftWidthPct, 40);

      // 3. 一鍵復位
      const r2 = await store.dispatch({ cmd: 'UI_LAYOUT_SET', reset: true });
      assert.equal(r2.ok, true);
      assert.equal(r2.result.layout.slots.leftTop, 'rundown');
      assert.equal(r2.result.layout.leftWidthPct, 24);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('Drag & Drop 契約：preload 暴露 webUtils.getPathForFile、素材池卡片可拖曳且與大區互換 MIME 隔離', () => {
    const preloadSrc = fs.readFileSync(path.join(ROOT, 'src', 'electron', 'preload.cjs'), 'utf8');
    const ddSrc = fs.readFileSync(path.join(ROOT, 'public', 'console-drag-drop.js'), 'utf8');
    const shotboxSrc = fs.readFileSync(path.join(ROOT, 'public', 'console-shotbox.js'), 'utf8');
    assert.match(preloadSrc, /webUtils/);
    assert.match(preloadSrc, /getPathForFile/);
    assert.match(shotboxSrc, /application\/x-onestage-lib/);
    assert.match(ddSrc, /application\/x-onestage-panel/);
    assert.match(ddSrc, /application\/x-onestage-cue/);
    assert.match(ddSrc, /application\/x-onestage-lib/);
  });
});

describe('⚡ 真機 COM .pptm 時間計算巨集與現場改字寫回驗證', () => {
  const realPptmSource = path.resolve(ROOT, '..', 'ppt-stage-deck', 'assets', 'media-pool', 'slides', '2611一般八屆-課表.pptm');

  test('真機 COM：點擊右上現在時間巨集不誤翻頁、第 26 頁改倒數分鐘數寫回並觸發 Timer_Click 巨集', {
    skip: process.platform !== 'win32' || !fs.existsSync(realPptmSource)
  }, async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-pptm-'));
    const copyPath = path.join(tmpDir, 'test-schedule.pptm');
    const cacheDir = path.join(tmpDir, 'thumbs');
    fs.copyFileSync(realPptmSource, copyPath);

    const driver = createPptDriver({ stageWidth: 1280, stageHeight: 720, cacheDir });
    try {
      const opened = driver.openDeck('deckA', copyPath, { startSlide: 8 });
      assert.ok(opened.hwnd > 0, '必須成功啟動 PowerPoint 放映視窗');
      assert.equal(opened.slideIndex, 8);

      // 1. 點擊第 8 頁右上角「現在時間」巨集
      const clockClick = driver.clickAt('deckA', 0.89, 0.11);
      assert.equal(clockClick.hit, true, '點擊右上時間區域必須命中巨集');
      assert.equal(clockClick.kind, 'run_macro');
      assert.equal(clockClick.macroName, 'StartClockForCurrentPresentation');
      assert.equal(clockClick.slideIndex, 8, '觸發時間巨集絕不可誤翻至第 9 頁');

      const slide8Texts = driver.getSlideTexts('deckA', 8);
      const hasLiveClock = slide8Texts.items.some(
        (it) => /^\d{2}:\d{2}:\d{2}$/.test(it.text.trim()) && it.text.trim() !== '01:41:41'
      );
      assert.equal(hasLiveClock, true, `第 8 頁時間文字必須更新為當前系統時間，實際: ${JSON.stringify(slide8Texts.items)}`);

      // 2. 跳至第 26 頁，讀取文字框並修改倒數分鐘數 (3 -> 5) 寫回，再點擊中央觸發 Timer_Click
      const at26 = driver.gotoSlide('deckA', 26);
      assert.equal(at26.slideIndex, 26);

      const slide26Texts = driver.getSlideTexts('deckA', 26);
      assert.ok(slide26Texts.items.length >= 2, '第 26 頁應包含多個可編輯文字框');
      const minShape = slide26Texts.items.find((it) => /^\d+$/.test(it.text.trim()));
      assert.ok(minShape, `第 26 頁應能找到倒數分鐘數字文字框，實際: ${JSON.stringify(slide26Texts.items)}`);

      const setOut = driver.setSlideText('deckA', 26, minShape.shapeIndex, '5');
      assert.equal(setOut.updated, true);

      const verify26 = driver.getSlideTexts('deckA', 26);
      const updatedShape = verify26.items.find((it) => it.shapeIndex === minShape.shapeIndex);
      assert.equal(updatedShape?.text.trim(), '5', '寫回後的倒數分鐘數必須為 5');

      const cdClick = driver.clickAt('deckA', 0.5, 0.5);
      assert.equal(cdClick.hit, true, '第 26 頁中央點擊必須命中 Timer_Click 巨集');
      assert.equal(cdClick.kind, 'run_macro');
      assert.equal(cdClick.macroName, 'Timer_Click');
      assert.equal(cdClick.slideIndex, 26, '觸發倒數巨集絕不可誤翻至第 27 頁');

      // 3. 匯出縮圖驗證
      const thumbRes = driver.getThumbnails('deckA');
      assert.equal(thumbRes.slideCount, opened.slideCount);
      assert.equal(thumbRes.thumbs.length, opened.slideCount);
      assert.equal(thumbRes.thumbs[0].exists, true, '第 1 頁縮圖 PNG 必須存在');
    } finally {
      driver.shutdown();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    const leftovers = listSlideShowWindows().filter((w) => w.title.includes('test-schedule'));
    assert.equal(leftovers.length, 0, '關閉後不得殘留孤兒放映視窗');
  });
});
