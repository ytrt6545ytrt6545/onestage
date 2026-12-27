/**
 * OneStage (壹舞台) — 0-DOM 核心狀態機、環形黑盒子與架構靜態防線測試
 * 物理把關：
 * 1. 0 .ps1 / 0 .bat 檔案（徹底斷絕防毒木馬誤判根源）
 * 2. 單一檔案嚴格 < 400 行（徹底斷絕萬行 app.js 義大利麵復發）
 * 3. src/core/*.mjs 100% 0-DOM / 0-Electron 物理解耦
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCommand, getAiCapabilitySchema } from '../src/core/command-schema.mjs';
import { createAmrtfPageChecker } from '../src/core/amrtf-page-check.mjs';
import { createStageStore } from '../src/core/stage-store.mjs';
import { createBlackboxRing } from '../src/core/blackbox-ring.mjs';
import { createLibraryStore } from '../src/core/library-store.mjs';
import {
  computeDocPageLayout,
  clampDocZoomPan,
  computeZoomToCursor,
  formatDocSegmentBadge
} from '../src/core/doc-deck-logic.mjs';
import {
  SHOTBOX_VISUAL_PAD_ORDER,
  resolvePadShortcutFromKeyEvent,
  resolveShotboxPadAction,
  computeShotboxPadStatus
} from '../src/core/shotbox-logic.mjs';
import { convertAbTrackToSerial, buildAmrtfLessonCue, parseAmrtfUrl } from '../src/core/amrtf-series-catalog.mjs';
import {
  parseCatalogHtml,
  validateLessonInput,
  groupLessonsByVolume,
  searchLessons
} from '../src/core/amrtf-lesson-logic.mjs';
import { AmrtfLessonRegistry } from '../src/core/amrtf-lesson-registry.mjs';
import { classifyWebCueUrl, normalizePlayableUrl, parseWebCueInput } from '../src/core/web-cue-parser.mjs';
import { validateLamrimQueryInput } from '../src/core/lamrim-courses.mjs';
import {
  OVERLAY_TEMPLATES,
  headingFontId,
  computeTargetTimeEndsAtMs,
  ringFraction
} from '../src/core/overlay-design.mjs';
import { createDskFavoritesStore } from '../src/core/dsk-favorites-store.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function walkFiles(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist', 'logs', 'artifacts'].includes(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

describe('🛡️ 架構靜態防禦硬鎖 (Anti-Bloat & Anti-Trojan Guardrails)', () => {
  test('全專案嚴禁存在任何 .ps1 PowerShell 或 .bat 批次腳本', () => {
    const all = walkFiles(ROOT);
    const forbidden = all.filter((f) => /\.(ps1|bat|vbs|cmd)$/i.test(f));
    assert.deepEqual(forbidden, [], `發現違規腳本檔案: ${forbidden.join(', ')}`);
  });

  test('深模組單檔行數硬鎖：src/ 與 public/ 所有檔案必須嚴格 < 400 行', () => {
    const codeFiles = [...walkFiles(path.join(ROOT, 'src')), ...walkFiles(path.join(ROOT, 'public'))];
    for (const file of codeFiles) {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).length;
      const rel = path.relative(ROOT, file);
      assert.ok(lines < 400, `${rel} 行數達 ${lines} 行，超過 400 行深模組上限`);
    }
  });

  test('介面與邏輯物理解耦：src/core/*.mjs 嚴禁出現任何 DOM 或 Electron 依賴', () => {
    const coreFiles = walkFiles(path.join(ROOT, 'src', 'core'));
    const domRegex = /\b(window|document|HTMLElement|navigator|electron|BrowserWindow)\b/;
    for (const file of coreFiles) {
      const src = fs.readFileSync(file, 'utf8');
      const rel = path.relative(ROOT, file);
      assert.equal(domRegex.test(src), false, `${rel} 違反 0-DOM 物理解耦鐵律`);
    }
  });

  test('防壓縮單行作弊與防 PowerShell 子進程回歸硬鎖（禁止擠單行欺騙 400 行上限）', () => {
    const jsFiles = [...walkFiles(path.join(ROOT, 'src')), ...walkFiles(path.join(ROOT, 'public'))]
      .filter((f) => /\.(mjs|cjs|js)$/i.test(f));
    const psSpawnRegex = /(?:(?:spawn|exec|execFile|spawnSync|execSync|execFileSync)\s*\(\s*['"`](?:powershell|pwsh)|_runPowerShellBase64|Expand-Archive)/i;

    for (const file of jsFiles) {
      const rel = path.relative(ROOT, file);
      const raw = fs.readFileSync(file, 'utf8');
      const lines = raw.split(/\r?\n/);
      let denseLineCount = 0;
      lines.forEach((ln, idx) => {
        const t = ln.trim();
        if (!t || t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
        assert.equal(psSpawnRegex.test(t), false, `${rel}:${idx + 1} 嚴禁呼叫 PowerShell 子進程（防毒零腳本鐵律）`);
        if (t.includes('!important') || t.startsWith('<')) return;
        const withoutFor = t.replace(/for\s*\([^)]*\)/g, 'for()');
        const semis = (withoutFor.match(/;/g) || []).length;
        assert.ok(semis <= 5, `${rel}:${idx + 1} 單行塞入 ${semis} 個分號語句，嚴禁壓縮單行規避 400 行硬鎖，請正當拆分模組`);
        if (semis >= 3) denseLineCount += 1;
      });
      assert.ok(denseLineCount <= 12, `${rel} 含有 ${denseLineCount} 行多語句密集單行（上限 12），疑似壓縮行數規避拆檔`);
    }

    for (const sub of ['cartridges', 'slices']) {
      const dir = path.join(ROOT, 'src', sub);
      if (!fs.existsSync(dir)) continue;
      for (const file of walkFiles(dir)) {
        const rel = path.relative(ROOT, file);
        const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
        assert.ok(lines.length <= 320, `新移植模組 ${rel} 達 ${lines.length} 行，必須 <= 320 行以保留安全緩衝`);
      }
    }

    for (const docRel of [
      'FEATURES.md',
      'docs/migration/MIGRATION_PLAYBOOK.md',
      'docs/migration/TICKETS.md',
      'docs/migration/specs/study-amrtf-lamrim-parity.md'
    ]) {
      const full = path.join(ROOT, docRel);
      assert.ok(fs.existsSync(full) && fs.statSync(full).size > 200, `缺少必要移植規範或功能表檔案: ${docRel}`);
    }
  });

  test('T-01 中樞解壓硬鎖：5 個中樞檔必須維持 < 250 行（新增領域功能請走獨立 Slice／模組）', () => {
    const hubs = [
      'src/core/command-schema.mjs',
      'src/core/stage-store.mjs',
      'src/core/stage-store-handlers.mjs',
      'src/electron/main.mjs',
      'src/ai/ai-control-server.mjs'
    ];
    for (const rel of hubs) {
      const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split(/\r?\n/).length;
      assert.ok(lines < 250, `${rel} 達 ${lines} 行，中樞檔必須 < 250 行，請將新邏輯拆入領域模組`);
    }
  });
});

describe('🧠 單一狀態樹與強型別 CommandBus 測試', () => {
  test('未知或參數錯誤指令必須明確拒絕，絕不靜默成功', async () => {
    const store = createStageStore();
    const bad1 = await store.dispatch({ cmd: 'TOGGLE_MAGIC_NONEXISTENT' });
    assert.equal(bad1.ok, false);
    assert.equal(bad1.code, 'UNKNOWN_COMMAND');

    const bad2 = await store.dispatch({ cmd: 'DECK_LOAD_SLOT', slot: 'invalid_slot', cueId: '1' });
    assert.equal(bad2.ok, false);
    assert.equal(bad2.code, 'ENUM_MISMATCH');

    const schema = getAiCapabilitySchema();
    assert.ok(Object.keys(schema.commands).length >= 12);
  });

  test('雙槽 PPT 自動分配 deckA / deckB，且 DECK_CUT 無縫交換並支援 clearOnCut 字卡撤下', async () => {
    const effects = [];
    const store = createStageStore({
      onEffect: async (eff) => {
        effects.push(eff.type);
        if (eff.type === 'PPT_OPEN') {
          return {
            hwnd: eff.deckKey === 'deckA' ? 1001 : 1002,
            mediaSourceId: `window:${eff.deckKey}:0`,
            slideIndex: 1,
            slideCount: 5,
            clickIndex: 0,
            clickCount: 2
          };
        }
        return null;
      }
    });

    await store.dispatch({ cmd: 'RUNDOWN_ADD', id: 'ppt-1', type: 'ppt', title: '第一講', source: 'a.pptx' });
    await store.dispatch({ cmd: 'RUNDOWN_ADD', id: 'ppt-2', type: 'ppt', title: '第二講', source: 'b.pptx' });

    await store.dispatch({ cmd: 'DECK_LOAD_SLOT', slot: 'pgm', cueId: 'ppt-1' });
    await store.dispatch({ cmd: 'DECK_LOAD_SLOT', slot: 'pvw', cueId: 'ppt-2' });

    let st = store.getState();
    assert.equal(st.pgm.pptDeckKey, 'deckA');
    assert.equal(st.pvw.pptDeckKey, 'deckB');

    await store.dispatch({
      cmd: 'DSK_SET_CARD',
      visible: true,
      title: '臨時提醒',
      clearOnCut: true
    });
    assert.equal(store.getState().dsk.card.visible, true);

    await store.dispatch({ cmd: 'DECK_CUT', transitionMs: 180 });
    st = store.getState();
    assert.equal(st.pgm.cueId, 'ppt-2');
    assert.equal(st.pgm.pptDeckKey, 'deckB');
    assert.equal(st.pvw.cueId, 'ppt-1');
    assert.equal(st.pvw.pptDeckKey, 'deckA');
    assert.equal(st.dsk.card.visible, false, 'clearOnCut 字卡應於 CUT 後自動撤下');
  });
});

describe('🩺 < 5MB 環形黑盒子淘汰與 ZIP 封裝測試', () => {
  test('視訊分段超過 6 段 (60 秒) 自動滑動淘汰最舊分段，且匯出標準 PK ZIP', () => {
    let fakeNow = 1_700_000_000_000;
    const ring = createBlackboxRing({
      maxVideoSegments: 6,
      maxVideoBytes: 2 * 1024 * 1024,
      now: () => fakeNow
    });

    ring.recordEvent({ level: 'info', event: 'TEST_BOOT' });
    for (let i = 1; i <= 9; i++) {
      fakeNow += 10_000;
      ring.pushVideoSegment(Buffer.alloc(100 * 1024, i), { durationMs: 10_000 });
    }

    const stats = ring.getStats();
    assert.equal(stats.videoSegmentCount, 6, '永遠只保留最近 6 段 (60 秒)');
    assert.equal(stats.totalVideoBytes, 600 * 1024);
    assert.equal(stats.coveredSeconds, 60);

    const { zipBuffer, fileCount } = ring.exportBundleZip({
      stateSnapshot: { stateRev: 9 },
      stagePngBuffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      reason: 'Unit Test'
    });
    assert.equal(fileCount, 10); // report + state + events + png + 6 webm
    assert.equal(zipBuffer.readUInt32LE(0), 0x04034b50, '必須為合法的 PK\\x03\\x04 ZIP 標頭');
  });
});

describe('📄 0-DOM 文件分段縮放與 6-Pad Shotbox 單元測試', () => {
  test('直式 A4 自動滿寬上下兩段含 15% 重疊、Zoom to Cursor 防露黑邊夾持', () => {
    const layout = computeDocPageLayout({ pageWidth: 595, pageHeight: 842, viewMode: 'fit-width' });
    assert.equal(layout.viewMode, 'fit-width');
    assert.equal(layout.segmentCount, 2);
    assert.equal(layout.clickCount, 1);
    assert.equal(formatDocSegmentBadge({ viewMode: 'fit-width', clickCount: 1, clickIndex: 0 }), '上半頁 (1/2)');
    assert.equal(formatDocSegmentBadge({ viewMode: 'fit-width', clickCount: 1, clickIndex: 1 }), '下半頁 (2/2)');

    const fullLayout = computeDocPageLayout({ pageWidth: 595, pageHeight: 842, viewMode: 'fit-full' });
    assert.ok(fullLayout.segmentCount >= 2);

    const z1 = clampDocZoomPan({ pageWidth: 595, pageHeight: 842, viewMode: 'fit-width', zoom: 1.0, panX: 500, panY: 500 });
    assert.equal(z1.panX, 0);
    assert.equal(z1.panY, 0);

    const z2 = computeZoomToCursor({
      stateSlot: { pageWidth: 595, pageHeight: 842, viewMode: 'fit-width', clickIndex: 0, zoom: 1.0, panX: 0, panY: 0 },
      targetZoom: 2.5,
      cursorNormX: 0.3,
      cursorNormY: 0.3
    });
    assert.equal(z2.zoom, 2.5);
    assert.ok(z2.left <= 0 && z2.left + z2.width >= 1920, '放大超過畫布寬度時不得露黑邊');
  });

  test('DOC_STEP 跨頁自動復位 100%，且 DECK_CUT 完整保留 PVW 文件縮放構圖', async () => {
    const store = createStageStore();
    await store.dispatch({ cmd: 'RUNDOWN_ADD', id: 'doc-1', type: 'pdf', title: '講義', source: 'demo.pdf' });
    await store.dispatch({ cmd: 'DECK_LOAD_SLOT', slot: 'pvw', cueId: 'doc-1' });
    await store.dispatch({ cmd: 'DOC_SYNC_META', slot: 'pvw', pageCount: 3, pageWidth: 595, pageHeight: 842 });

    let st = store.getState();
    assert.equal(st.pvw.viewMode, 'fit-width', '直式 A4 必須智慧預設為滿寬模式');
    assert.equal(st.pvw.clickCount, 1);

    await store.dispatch({ cmd: 'DOC_STEP', slot: 'pvw', dir: 'next' });
    assert.equal(store.getState().pvw.clickIndex, 1, '首次下一動停留在第 1 頁下半段');

    await store.dispatch({ cmd: 'DOC_ZOOM', slot: 'pvw', zoom: 2.2, cursorNormX: 0.25, cursorNormY: 0.25 });
    const zoomedPan = store.getState().pvw.panX;
    assert.equal(store.getState().pvw.zoom, 2.2);

    // 測 DECK_CUT 將 PVW 構圖無損推上 PGM
    await store.dispatch({ cmd: 'DECK_CUT', transitionMs: 0 });
    st = store.getState();
    assert.equal(st.pgm.cueId, 'doc-1');
    assert.equal(st.pgm.zoom, 2.2);
    assert.equal(st.pgm.panX, zoomedPan);
    assert.equal(st.pgm.clickIndex, 1);

    // 測跨頁自動復位 100%
    await store.dispatch({ cmd: 'DOC_STEP', slot: 'pgm', dir: 'next' });
    st = store.getState();
    assert.equal(st.pgm.slideIndex, 2);
    assert.equal(st.pgm.clickIndex, 0);
    assert.equal(st.pgm.zoom, 1);
    assert.equal(st.pgm.panX, 0);
  });

  test('永久素材庫隔離複製持久化、冪等入列與 6-Pad Shotbox 純音檔不蓋畫面', async () => {
    assert.deepEqual(SHOTBOX_VISUAL_PAD_ORDER, [4, 5, 6, 1, 2, 3]);
    assert.equal(resolvePadShortcutFromKeyEvent({ ctrlKey: true, code: 'Digit1' }), 1);
    assert.equal(resolvePadShortcutFromKeyEvent({ altKey: true, code: 'Numpad6' }), 6);

    const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-lib-'));
    try {
      const sampleImg = path.join(tmpData, 'source-card.png');
      const sampleAud = path.join(tmpData, 'source-bgm.wav');
      fs.writeFileSync(sampleImg, Buffer.from([1, 2, 3, 4]));
      fs.writeFileSync(sampleAud, Buffer.from([5, 6, 7, 8]));

      const libStore = createLibraryStore({ dataDir: tmpData });
      const store = createStageStore({
        onEffect: async (eff) => {
          if (eff.type === 'LIBRARY_PERSIST_ADD') return libStore.addItem(eff.item);
          if (eff.type === 'LIBRARY_PERSIST_RENAME') return libStore.renameItem(eff.libraryId, eff.title);
          if (eff.type === 'LIBRARY_PERSIST_REMOVE') return libStore.removeItem(eff.libraryId);
          if (eff.type === 'RUNDOWN_PERSIST') {
            libStore.saveRundown(eff.rundown);
            return null;
          }
          if (eff.type === 'SHOTBOX_PERSIST') {
            libStore.saveShotbox(eff.shotbox);
            return null;
          }
          return null;
        }
      });

      await store.dispatch({ cmd: 'LIBRARY_ADD', id: 'img-1', type: 'image', title: '休息圖卡', source: sampleImg });
      await store.dispatch({ cmd: 'LIBRARY_ADD', id: 'aud-1', type: 'audio', title: '佛號純音樂', source: sampleAud });
      await store.dispatch({ cmd: 'SHOTBOX_ASSIGN', padId: 1, libraryId: 'img-1' });
      await store.dispatch({ cmd: 'SHOTBOX_ASSIGN', padId: 2, libraryId: 'aud-1' });
      await store.dispatch({ cmd: 'SHOTBOX_MODE', triggerMode: 'pgm' });

      // 刪除原始檔也不影響隔離複製的永久素材
      fs.unlinkSync(sampleImg);
      const reloaded = createLibraryStore({ dataDir: tmpData }).loadAll();
      assert.equal(reloaded.items.length, 2);
      assert.equal(reloaded.shotbox.pads[1].libraryId, 'img-1');

      // Shotbox 觸發 Pad 1 (img-1) -> 直上 PGM 但不塞 rundown
      await store.dispatch({ cmd: 'SHOTBOX_TRIGGER', padId: 1 });
      assert.equal(store.getState().rundown.length, 0);
      assert.equal(store.getState().pgm.libraryId, 'img-1');

      // Shotbox 觸發 Pad 2 (aud-1) -> 開啟背景純放音且不蓋掉 PGM 圖卡
      await store.dispatch({ cmd: 'SHOTBOX_TRIGGER', padId: 2 });
      let st = store.getState();
      assert.equal(st.bgAudio.playing, true);
      assert.equal(st.pgm.libraryId, 'img-1');
      assert.equal(computeShotboxPadStatus({ item: st.library[1], state: st }), 'bg-audio-on');

      // 再觸發一次 Pad 2 -> 停止背景放音
      const act = resolveShotboxPadAction({
        padId: 2,
        shotboxConfig: st.shotbox,
        libraryItems: st.library,
        bgAudio: st.bgAudio
      });
      assert.equal(act.action, 'PURE_AUDIO_TOGGLE');
      assert.equal(act.isStopping, true);
      await store.dispatch({ cmd: 'SHOTBOX_TRIGGER', padId: 2 });
      assert.equal(store.getState().bgAudio.playing, false);

      // LIBRARY_LOAD 冪等推入流程隊列（連續觸發兩次不重複）
      await store.dispatch({ cmd: 'LIBRARY_LOAD', libraryId: 'img-1', slot: 'pvw' });
      await store.dispatch({ cmd: 'LIBRARY_LOAD', libraryId: 'img-1', slot: 'pgm' });
      assert.equal(store.getState().rundown.length, 1);

      // 移除素材自動清理失效 Shotbox 綁定
      await store.dispatch({ cmd: 'LIBRARY_REMOVE', libraryId: 'img-1' });
      assert.equal(store.getState().shotbox.pads[1], null);

      // 流程項目直接放入「常用」格、支援直接覆蓋、重開持久化且不受移除素材庫影響
      const addCue1 = await store.dispatch({ cmd: 'RUNDOWN_ADD', type: 'text', title: '開場公告', source: '歡迎蒞臨' });
      const addCue2 = await store.dispatch({ cmd: 'RUNDOWN_ADD', type: 'text', title: '中場休息', source: '休息 10 分鐘' });
      const cue1Id = addCue1.result.cue.id;
      const cue2Id = addCue2.result.cue.id;
      await store.dispatch({ cmd: 'SHOTBOX_ASSIGN', padId: 3, cueId: cue1Id });
      assert.equal(store.getState().shotbox.pads[3].item.title, '開場公告');

      // 直接覆蓋常用格 3
      await store.dispatch({ cmd: 'SHOTBOX_ASSIGN', padId: 3, cueId: cue2Id });
      assert.equal(store.getState().shotbox.pads[3].item.title, '中場休息');

      // 持久化重載後仍保留流程常用項目
      const reloadedCueFav = createLibraryStore({ dataDir: tmpData }).loadAll();
      assert.equal(reloadedCueFav.shotbox.pads[3].item.title, '中場休息');

      // 觸發流程常用格 3 -> 直上 PGM
      await store.dispatch({ cmd: 'SHOTBOX_TRIGGER', padId: 3 });
      assert.equal(store.getState().pgm.title, '中場休息');

      // 三處改名驗證（僅改顯示名稱，100% 不動硬碟原始檔名與 source）
      const audBefore = store.getState().library.find((it) => it.id === 'aud-1');
      await store.dispatch({ cmd: 'LIBRARY_RENAME', libraryId: 'aud-1', title: '靜心佛號（已改名）' });
      const audAfter = store.getState().library.find((it) => it.id === 'aud-1');
      assert.equal(audAfter.title, '靜心佛號（已改名）');
      assert.equal(audAfter.source, audBefore.source);
      assert.equal(audAfter.fileName, audBefore.fileName);
      assert.equal(fs.existsSync(audAfter.storedFile), true);
      assert.equal(createLibraryStore({ dataDir: tmpData }).loadAll().items.find((it) => it.id === 'aud-1').title, '靜心佛號（已改名）');

      await store.dispatch({ cmd: 'RUNDOWN_RENAME', cueId: cue2Id, title: '課間休息公告' });
      const renamedCue = store.getState().rundown.find((c) => c.id === cue2Id);
      assert.equal(renamedCue.title, '課間休息公告');
      assert.equal(renamedCue.source, '休息 10 分鐘');
      assert.equal(createLibraryStore({ dataDir: tmpData }).loadRundown().find((c) => c.id === cue2Id).title, '課間休息公告');

      await store.dispatch({ cmd: 'SHOTBOX_RENAME', padId: 2, customLabel: '佛號' });
      assert.equal(store.getState().shotbox.pads[2].customLabel, '佛號');
      assert.equal(createLibraryStore({ dataDir: tmpData }).loadAll().shotbox.pads[2].customLabel, '佛號');
      await store.dispatch({ cmd: 'SHOTBOX_RENAME', padId: 2, customLabel: '' });
      assert.equal(store.getState().shotbox.pads[2].customLabel, '');

      // 清空常用格 3（模擬右鍵或按 × 移除）
      await store.dispatch({ cmd: 'SHOTBOX_ASSIGN', padId: 3, libraryId: '' });
      assert.equal(store.getState().shotbox.pads[3], null);

      // UI 合約：標題為「常用」、移除「綁 Pad」下拉、保留右鍵/×移除、三處改名鈕與雙向拖放
      const htmlSrc = fs.readFileSync(path.join(ROOT, 'public', 'console.html'), 'utf8');
      const sbSrc = fs.readFileSync(path.join(ROOT, 'public', 'console-shotbox.js'), 'utf8');
      const rdSrc = fs.readFileSync(path.join(ROOT, 'public', 'console-rundown-ui.js'), 'utf8');
      const scaleSrc = fs.readFileSync(path.join(ROOT, 'public', 'console-ui-scale.js'), 'utf8');
      const winSrc = fs.readFileSync(path.join(ROOT, 'src', 'electron', 'window-coordinator.mjs'), 'utf8');
      assert.match(htmlSrc, /<h2>常用<\/h2>/);
      assert.match(htmlSrc, /id="rename-modal"/);
      assert.match(htmlSrc, /id="pvw-loading"/);
      assert.match(htmlSrc, /id="pgm-loading"/);
      assert.doesNotMatch(sbSrc, /pad-bind-sel|綁 Pad|pad-hotkey/);
      assert.match(sbSrc, /contextmenu/);
      assert.match(sbSrc, /pad-clear/);
      assert.match(sbSrc, /SHOTBOX_RENAME/);
      assert.match(sbSrc, /LIBRARY_RENAME/);
      assert.match(rdSrc, /RUNDOWN_RENAME/);
      assert.match(sbSrc, /application\/x-onestage-cue/);
      assert.match(sbSrc, /application\/x-onestage-lib/);
      assert.match(scaleSrc, /0\.684/);
      assert.match(scaleSrc, /0\.765/);
      assert.match(scaleSrc, /is-compact-win/);
      assert.match(scaleSrc, /createLoadingFeedback/);
      assert.match(scaleSrc, /renderAiFeatureCatalog/);
      assert.equal(fs.existsSync(path.join(ROOT, 'FEATURES.md')), true);
      assert.match(winSrc, /resizable:\s*true/);
      assert.match(winSrc, /minWidth:\s*380/);
      assert.match(winSrc, /openPopout/);
      assert.match(winSrc, /setPopoutPin/);
      const dockSrc = fs.readFileSync(path.join(ROOT, 'public', 'console-layout-dock.js'), 'utf8');
      const preloadSrc = fs.readFileSync(path.join(ROOT, 'src', 'electron', 'preload.cjs'), 'utf8');
      assert.match(dockSrc, /is-popout-mode/);
      assert.match(dockSrc, /PANEL_POPOUT/);
      assert.match(preloadSrc, /onestage:popout-open/);
      assert.match(preloadSrc, /onestage:popout-pin/);

      // AI 同源控制與感知 4 大區彈出視窗與置頂 (state.popouts + PANEL_POPOUT)
      assert.ok(getAiCapabilitySchema().commands.PANEL_POPOUT);
      assert.equal(store.getState().popouts.rundown.open, false);
      const pinFail = await store.dispatch({ cmd: 'PANEL_POPOUT', action: 'pin', panelId: 'rundown' });
      assert.equal(pinFail.ok, false);
      assert.equal(pinFail.code, 'PANEL_NOT_POPPED');
      const popOpen = await store.dispatch({ cmd: 'PANEL_POPOUT', action: 'open', panelId: 'rundown' });
      assert.equal(popOpen.ok, true);
      assert.equal(store.getState().popouts.rundown.open, true);
      assert.equal(store.getState().popouts.rundown.pinned, false);
      await store.dispatch({ cmd: 'PANEL_POPOUT', action: 'pin', panelId: 'rundown' });
      assert.equal(store.getState().popouts.rundown.pinned, true);
      await store.dispatch({ cmd: 'PANEL_POPOUT', action: 'closeAll' });
      assert.equal(store.getState().popouts.rundown.open, false);
      assert.equal(store.getState().popouts.rundown.pinned, false);

      // Step 1：大慈恩閱讀偏好、純音檔保護預設、廣論字級、CUT自播與雙引擎播控指令同源驗證
      assert.ok(getAiCapabilitySchema().commands.AMRTF_SET_PREFS);
      assert.ok(getAiCapabilitySchema().commands.AMRTF_SAVE_DEFAULT);
      assert.ok(getAiCapabilitySchema().commands.WEB_TEXT_SIZE);
      assert.ok(getAiCapabilitySchema().commands.WEB_SET_AUTOPLAY);
      await store.dispatch({ cmd: 'AMRTF_ADD', seriesId: 'sam', lessonInput: '0100', slot: 'pvw' });
      const prefRes = await store.dispatch({ cmd: 'AMRTF_SET_PREFS', slot: 'pvw', theme: 'dark', fontDelta: 0.2, scrollMode: 1, showVideoFrame: true, playbackRate: 1.25 });
      assert.equal(prefRes.ok, true);
      assert.equal(store.getState().pvw.meta.amrtfPrefs.theme, 'dark');
      assert.equal(store.getState().pvw.meta.amrtfPrefs.fontScale, 1.4);
      assert.equal(store.getState().pvw.meta.amrtfPrefs.showVideoFrame, true);
      await store.dispatch({ cmd: 'AMRTF_SAVE_DEFAULT', slot: 'pvw' });
      assert.equal(store.getState().studyPrefs.amrtfDefaultStyle.showVideoFrame, true);
      // 純音檔講次按設為預設時，不覆蓋既有 YouTube 的 showVideoFrame
      await store.dispatch({ cmd: 'AMRTF_ADD', seriesId: 'ggl', lessonInput: '0566', slot: 'pvw' });
      await store.dispatch({ cmd: 'AMRTF_SET_PREFS', slot: 'pvw', theme: 'warm', showVideoFrame: false });
      await store.dispatch({ cmd: 'AMRTF_SAVE_DEFAULT', slot: 'pvw' });
      assert.equal(store.getState().studyPrefs.amrtfDefaultStyle.theme, 'warm');
      assert.equal(store.getState().studyPrefs.amrtfDefaultStyle.showVideoFrame, true);
      // 廣論字級、CUT自播與 MEDIA_CONTROL seekRelative / setRate
      const wtRes = await store.dispatch({ cmd: 'WEB_TEXT_SIZE', slot: 'pvw', textSize: 'large' });
      assert.equal(wtRes.ok, true);
      assert.equal(store.getState().pvw.meta.webTextPrefs.textSize, 'large');
      await store.dispatch({ cmd: 'WEB_SET_AUTOPLAY', enabled: true });
      assert.equal(store.getState().studyPrefs.webAutoPlayOnCut, true);
      const mcRes = await store.dispatch({ cmd: 'MEDIA_CONTROL', slot: 'pvw', action: 'seekRelative', time: -5 });
      assert.equal(mcRes.ok, true);
      const mrRes = await store.dispatch({ cmd: 'MEDIA_CONTROL', slot: 'pvw', action: 'setRate', rate: 1.25 });
      assert.equal(mrRes.ok, true);

      // Step 2：AMRTF_INTERVAL 黃金段落區間急煞、404 預檢、YouTube 無痕與 reCAPTCHA 封鎖驗證
      assert.ok(getAiCapabilitySchema().commands.AMRTF_INTERVAL);
      const badIntv = await store.dispatch({ cmd: 'AMRTF_INTERVAL', slot: 'pvw', action: 'start', startSec: 120, endSec: 60 });
      assert.equal(badIntv.ok, false);
      assert.equal(badIntv.code, 'INVALID_INTERVAL');
      const okIntv = await store.dispatch({ cmd: 'AMRTF_INTERVAL', slot: 'pvw', action: 'start', startSec: 30, endSec: 90 });
      assert.equal(okIntv.ok, true);
      assert.equal(store.getState().pvw.meta.interval.active, true);
      await store.dispatch({ cmd: 'AMRTF_INTERVAL', slot: 'pvw', action: 'stop' });
      assert.equal(store.getState().pvw.meta.interval.active, false);

      const checker404 = createAmrtfPageChecker({ fetchImpl: async () => ({ status: 404 }) });
      assert.equal((await checker404.checkUrl('https://www.amrtf.org/zh-hant/clear-moonlight-great-ocean-9999/')).status, 'not_found');
      const checkerOffline = createAmrtfPageChecker({ fetchImpl: async () => { throw new Error('offline'); } });
      assert.equal((await checkerOffline.checkUrl('https://www.amrtf.org/zh-hant/clear-moonlight-great-ocean-0566/')).status, 'unknown');

      const sessSrc = fs.readFileSync(path.join(ROOT, 'src', 'electron', 'session-policies.mjs'), 'utf8');
      assert.equal(fs.existsSync(path.join(ROOT, 'src', 'electron', 'study-scripts-builder.mjs')), false, 'T-03：舊 study-scripts-builder 必須已收斂至 src/cartridges/lamrim/');
      const scriptSrc = ['lamrim-youtube-pure', 'lamrim-media', 'lamrim-text-size']
        .map((n) => fs.readFileSync(path.join(ROOT, 'src', 'cartridges', 'lamrim', `${n}.mjs`), 'utf8'))
        .join('\n');
      assert.equal(fs.existsSync(path.join(ROOT, 'src', 'electron', 'amrtf-scripts-builder.mjs')), false, 'T-02：舊整包字串注入模式必須已廢除');
      const amrtfSrc = ['amrtf-clean-style', 'amrtf-interval', 'amrtf-scroll-lrc']
        .map((n) => fs.readFileSync(path.join(ROOT, 'src', 'cartridges', 'amrtf', `${n}.mjs`), 'utf8'))
        .join('\n');
      const controlsSrc = fs.readFileSync(path.join(ROOT, 'public', 'console-study-controls.js'), 'utf8');
      assert.match(sessSrc, /recaptcha/);
      assert.match(scriptSrc, /stage-deck-yt-pure-style/);
      assert.match(scriptSrc, /MutationObserver/);
      assert.match(amrtfSrc, /0\.25/);
      assert.match(amrtfSrc, /font-size:\s*inherit/);
      assert.match(amrtfSrc, /#outer-wrap/);
      assert.match(controlsSrc, /updateIntervalOptionsConstraints/);

      // 永久防呆護欄：所有 public/*.js 引入的 /core/*.mjs (含遞迴依賴) 必須全數列於 CORE_WHITELIST
      const srvSrc = fs.readFileSync(path.join(ROOT, 'src', 'ai', 'http-static.mjs'), 'utf8');
      const wlBlock = srvSrc.match(/CORE_WHITELIST\s*=\s*new Set\(\[([\s\S]*?)\]\)/)?.[1] || '';
      const wl = new Set([...wlBlock.matchAll(/'([^']+\.mjs)'/g)].map((m) => m[1]));
      const needed = new Set();
      for (const f of fs.readdirSync(path.join(ROOT, 'public')).filter((x) => x.endsWith('.js'))) {
        const s = fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
        for (const m of s.matchAll(/from\s+['"]\/core\/([^'"]+\.mjs)['"]/g)) needed.add(m[1]);
      }
      const queue = [...needed];
      while (queue.length) {
        const cur = queue.pop();
        const fp = path.join(ROOT, 'src', 'core', cur);
        if (!fs.existsSync(fp)) continue;
        const cs = fs.readFileSync(fp, 'utf8');
        for (const m of cs.matchAll(/from\s+['"]\.\/([^'"]+\.mjs)['"]/g)) {
          if (!needed.has(m[1])) { needed.add(m[1]); queue.push(m[1]); }
        }
      }
      for (const mod of needed) {
        assert.equal(wl.has(mod), true, `前端引用的 /core/${mod} 漏加於 ai-control-server.mjs CORE_WHITELIST`);
      }
    } finally {
      fs.rmSync(tmpData, { recursive: true, force: true });
    }
  });
});

describe('📖 0-DOM 大慈恩 12 系列目錄驗證、廣論查播與網址解析測試', () => {
  test('A/B 面流水號換算、官網網址反解、目錄 HTML 解析與超界紅燈 / 離線黃燈驗證', async () => {
    assert.equal(convertAbTrackToSerial('12A').serial, '023');
    assert.equal(convertAbTrackToSerial('12B').serial, '024');
    assert.equal(convertAbTrackToSerial('0').serial, '000');

    const built = buildAmrtfLessonCue({ seriesId: 'ggl', lessonInput: '566' });
    assert.equal(built.ok, true);
    assert.equal(built.cue.url, 'https://www.amrtf.org/zh-hant/clear-moonlight-great-ocean-0566/');
    assert.equal(parseAmrtfUrl(built.cue.url).series.id, 'ggl');

    const mockHtml =
      '<button class="book-title">第 2 冊</button>' +
      '<div class="chapter-title">業果章</div>' +
      '<a class="a_volume" href="/zh-hant/clear-moonlight-great-ocean-0574/"><div class="volume-item-title">574 勤修善行</div></a>' +
      '<a class="a_volume" href="/zh-hant/clear-moonlight-great-ocean-0575/"><div class="volume-item-title">575 憶念師恩最新</div></a>';
    const parsed = parseCatalogHtml(mockHtml, { slugPrefix: 'clear-moonlight-great-ocean-' });
    assert.equal(parsed.latestN, 575);
    assert.equal(parsed.lessons[1].title, '憶念師恩');
    assert.equal(groupLessonsByVolume(parsed.lessons)[0].name, '第 2 冊');
    assert.equal(searchLessons({ padDigits: 4 }, parsed.lessons, '憶念').length, 1);

    const gglSeries = { id: 'ggl', mode: 'numeric', padDigits: 4 };
    assert.equal(validateLessonInput(gglSeries, '600', { latestN: 575, fresh: true }).allowSend, false);
    assert.equal(validateLessonInput(gglSeries, '600', { latestN: 575, fresh: false }).allowSend, true);

    const tmpReg = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-reg-'));
    try {
      const storePath = path.join(tmpReg, 'series-latest.json');
      const reg = new AmrtfLessonRegistry({
        storePath,
        fetchImpl: async () => ({ ok: true, text: async () => mockHtml })
      });
      const info = await reg.refresh('ggl', { force: true, withLessons: true });
      assert.equal(info.fresh, true);
      assert.equal(info.latestN, 575);
      const regReloaded = new AmrtfLessonRegistry({ storePath });
      assert.equal(regReloaded.getInfo('ggl').latestN, 575);
    } finally {
      fs.rmSync(tmpReg, { recursive: true, force: true });
    }
  });

  test('廣論頁行上限驗證、lamrimlink / YouTube 解析與 StageStore AMRTF_ADD / WEB_ZOOM 字級記憶', async () => {
    assert.equal(validateLamrimQueryInput({ course: 'nv1991', tab: 'page', p1: 300, l1: 1 }).ok, false);
    assert.equal(validateLamrimQueryInput({ course: 'ggl', tab: 'page', p1: 10, l1: 1 }).ok, false);
    assert.equal(validateLamrimQueryInput({ course: 'gl1', tab: 'page', p1: 20, l1: 1, p2: 20, l2: 7 }).ok, true);

    const parsedBatch = parseWebCueInput(
      '第一段共學\nhttps://lamrimlink.com/merged-player#gl1/12A,747~12B,0,240\nhttps://youtu.be/dQw4w9WgXcQ?t=45s'
    );
    assert.equal(parsedBatch.length, 2);
    assert.equal(parsedBatch[0].meta.rangeLabel, '12A 12:27 → 12B 04:00');
    assert.ok(normalizePlayableUrl('https://youtu.be/dQw4w9WgXcQ?t=1m5s').includes('youtube-nocookie.com/embed/dQw4w9WgXcQ?start=65'));
    assert.equal(classifyWebCueUrl('https://lamrimlink.com/merged-player#gl1/12A,747').sourceType, 'merged-player');

    const store = createStageStore();
    await store.dispatch({ cmd: 'AMRTF_ADD', seriesId: 'ggl', lessonInput: '566', slot: 'pvw' });
    let st = store.getState();
    assert.equal(st.rundown.length, 1);
    assert.equal(st.pvw.type, 'web');
    assert.ok(st.pvw.source.includes('0566'));

    await store.dispatch({ cmd: 'WEB_ZOOM', slot: 'pvw', zoomFactor: 1.65 });
    st = store.getState();
    assert.equal(st.pvw.zoomFactor, 1.65);
    assert.equal(st.rundown[0].meta.zoomFactor, 1.65, '每張網頁卡片必須獨立記憶字級倍率');
  });
});

describe('🎨 0-DOM DSK 8 版型、4 格最愛收藏與目標時刻測試', () => {
  test('8 款版型、純數字字型中文 fallback、目標時刻跨午夜換算與 ringFraction', () => {
    assert.equal(OVERLAY_TEMPLATES.length, 10);
    assert.equal(headingFontId('digital'), 'sans', '電子七段數字字型標題應自動 fallback 黑體');
    assert.equal(headingFontId('serif'), 'serif');
    assert.equal(ringFraction(150000, 300000), 0.5);

    const lateNight = new Date('2026-12-14T23:50:00').getTime();
    const target = computeTargetTimeEndsAtMs('00:10', lateNight);
    assert.ok(target > lateNight && target - lateNight <= 25 * 60 * 1000, '跨午夜應自動順延隔日且僅差 20 分鐘');
  });

  test('DSK_APPLY_TEMPLATE、DSK_SAVE_FAVORITE 持久化與目標時刻倒數狀態機', async () => {
    const tmpFav = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-fav-'));
    try {
      const favStore = createDskFavoritesStore({ dataDir: tmpFav });
      const store = createStageStore({
        initialDskFavorites: favStore.load(),
        onEffect: async (eff) => {
          if (eff.type === 'DSK_FAVORITES_PERSIST') favStore.save(eff.favorites);
          return null;
        }
      });

      await store.dispatch({ cmd: 'DSK_APPLY_TEMPLATE', target: 'countdown', templateId: 'hero-lotus', visible: true });
      let st = store.getState();
      assert.equal(st.dsk.countdown.layout, 'hero');
      assert.equal(st.dsk.countdown.backdrop, 'lotus');
      assert.equal(st.dsk.countdown.theme, 'gold-classic');

      await store.dispatch({
        cmd: 'DSK_SET_COUNTDOWN',
        visible: true,
        targetTime: '23:59',
        autoHideOnExpire: true,
        layout: 'ring',
        fontId: 'bebas'
      });
      st = store.getState();
      assert.equal(st.dsk.countdown.layout, 'ring');
      assert.equal(st.dsk.countdown.autoHideOnExpire, true);

      await store.dispatch({ cmd: 'DSK_SAVE_FAVORITE', channel: 'tmr', slotIndex: 0, saveAsTemplateLabel: '環形莊嚴自訂' });
      const reloaded = favStore.load();
      assert.ok(reloaded.templates.some((t) => t.label === '環形莊嚴自訂'));
      assert.ok(reloaded.channels.tmr.template[0].startsWith('my-'));
    } finally {
      fs.rmSync(tmpFav, { recursive: true, force: true });
    }
  });
});
