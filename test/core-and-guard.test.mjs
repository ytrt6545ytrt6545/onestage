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
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCommand, getAiCapabilitySchema } from '../src/core/command-schema.mjs';
import { createStageStore } from '../src/core/stage-store.mjs';
import { createBlackboxRing } from '../src/core/blackbox-ring.mjs';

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
