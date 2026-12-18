/**
 * OneStage — 功能總表登記護欄 (Feature Registry Guard)
 * 物理把關：CommandBus 的每一個指令名稱都必須出現在根目錄 FEATURES.md。
 * 新增指令未登記 ➔ 測試失敗；FEATURES.md 提到已不存在的指令 ➔ 測試失敗（移除即刪除）。
 * 例外：刻意不登記者列入 UNREGISTERED_ALLOWLIST，並須註明原因。
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAiCapabilitySchema } from '../src/core/command-schema.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const features = fs.readFileSync(path.join(ROOT, 'FEATURES.md'), 'utf8');
const commandNames = Object.keys(getAiCapabilitySchema().commands);

// 刻意不登記的指令（需註明原因）。預設為空，請勿濫用。
const UNREGISTERED_ALLOWLIST = new Set([]);

// FEATURES.md 中可合法出現、但不屬於 CommandBus 的全大寫識別字
const NON_COMMAND_TOKENS = new Set([
  'ONESTAGE_UPDATE_ENDPOINT', 'ONESTAGE_UPDATE_REPO', 'ONESTAGE_UPDATE_ROOT',
  'ONESTAGE_UPDATE_TIMEOUT_MS', 'UPDATER_BUSY_ON_AIR'
]);

describe('功能總表登記護欄 (FEATURES.md ↔ CommandBus)', () => {
  test('每個 CommandBus 指令都已登記於 FEATURES.md', () => {
    const missing = commandNames.filter(
      (name) => !UNREGISTERED_ALLOWLIST.has(name) && !features.includes(name)
    );
    assert.deepEqual(
      missing,
      [],
      `以下指令尚未登記於 FEATURES.md（新增功能即登記）：\n${missing.join('\n')}`
    );
  });

  test('FEATURES.md 不得殘留已移除的指令（移除即刪除）', () => {
    const known = new Set(commandNames);
    const mentioned = new Set(features.match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g) || []);
    const prefixes = new Set(commandNames.map((n) => n.split('_')[0]));
    const stale = [...mentioned].filter(
      (tok) => !known.has(tok) && !NON_COMMAND_TOKENS.has(tok) && prefixes.has(tok.split('_')[0])
    );
    assert.deepEqual(
      stale,
      [],
      `FEATURES.md 提到不存在的指令（已移除功能請刪除條目）：\n${stale.join('\n')}`
    );
  });

  test('FEATURES.md 為純文字，無控制字元', () => {
    assert.equal(/[\x00-\x08\x0b\x0c\x0e-\x1f\t]/.test(features), false);
  });

  test('允許清單不得包含已不存在的指令', () => {
    const known = new Set(commandNames);
    for (const name of UNREGISTERED_ALLOWLIST) assert.ok(known.has(name), `${name} 已不存在，請從允許清單移除`);
  });
});
