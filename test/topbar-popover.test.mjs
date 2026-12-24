import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = fs.readFileSync(path.join(ROOT, 'public', 'console.html'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'topbar-popovers.css'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'console-topbar-menu.js'), 'utf8');

test('頂欄方案 A 契約：AI 通道與黑屏救場常駐直達，三組狀態膠囊與既有 ID 100% 完整', () => {
  const headerMatch = HTML.match(/<header class="topbar">([\s\S]*?)<\/header>/);
  assert.ok(headerMatch, 'console.html 必須包含 <header class="topbar">');
  const header = headerMatch[1];

  // 不再使用會被擠壓至 0px 的 .telemetry-bar
  assert.equal(header.includes('class="telemetry-bar"'), false, '不應殘留易被壓扁的 telemetry-bar');

  // 高頻直達按鈕必須直接位於頂欄（不藏於 popover 內）
  const withoutPopovers = header.replace(/<div id="popover-[\s\S]*?<\/div>\s*<\/div>/g, '');
  for (const directId of ['btn-stage-window', 'btn-voice-listen', 'btn-ai-funnel', 'btn-blackout']) {
    assert.ok(withoutPopovers.includes(`id="${directId}"`), `頂欄直達按鈕 #${directId} 不可被藏入 Popover`);
  }

  // 三個狀態膠囊與對應面板成對存在
  for (const key of ['display', 'voice', 'system']) {
    assert.ok(header.includes(`data-popover-trigger="${key}"`), `缺少膠囊觸發器 ${key}`);
    assert.ok(header.includes(`data-popover-panel="${key}"`), `缺少膠囊面板 ${key}`);
  }

  // 既有控制項 ID 全數保留（確保 JS 與 E2E 零破壞）
  const requiredIds = [
    'display-pill', 'btn-display-virtual', 'btn-display-target',
    'chk-voice-safe', 'btn-voice-record', 'btn-voice-list',
    'btn-ui-scale-down', 'btn-ui-scale-reset', 'btn-ui-scale-up', 'btn-layout-reset',
    'hud-ram', 'hud-bb', 'hud-ai-port', 'btn-blackbox', 'btn-updater', 'topbar-sys-dot'
  ];
  for (const id of requiredIds) {
    assert.ok(header.includes(`id="${id}"`), `頂欄缺少必要元件 #${id}`);
  }

  assert.ok(HTML.includes('./topbar-popovers.css'), 'console.html 必須載入 topbar-popovers.css');
  assert.ok(HTML.includes('./console-topbar-menu.js'), 'console.html 必須載入 console-topbar-menu.js');
  assert.ok(CSS.includes('.topbar-popover[hidden]'), 'CSS 必須明確鎖定 [hidden] 隱藏');
  assert.ok(JS.includes('syncDisplayCapsule') && JS.includes('syncVoiceCapsule') && JS.includes('syncSystemDot'));
});
