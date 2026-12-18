/**
 * OneStage — 功能總表雙向登記護欄 (Bidirectional Feature Registry Guard)
 * 物理把關：
 * 1. 正向（Code ➔ Doc）：CommandBus 每個指令與 schema.endpoints 每個端點都必須登記於 FEATURES.md。
 * 2. 反向（Doc ➔ Code）：FEATURES.md 每條頂層功能都必須標註 〔CMD: ...〕、〔API: ...〕、
 *    〔UI-ONLY: 原因〕 或 〔LOCAL-ONLY: 原因〕，防止「沒有 AI API 卻偷偷進功能表」。
 * 3. 清理（Remove ➔ Delete）：〔CMD: ...〕／〔API: ...〕不得殘留已移除的指令或端點。
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAiCapabilitySchema } from '../src/core/command-schema.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const features = fs.readFileSync(path.join(ROOT, 'FEATURES.md'), 'utf8');
const schema = getAiCapabilitySchema();
const commandNames = Object.keys(schema.commands);
const endpointValues = Object.values(schema.endpoints);

// 刻意不登記的指令（需註明原因）。預設為空，請勿濫用。
const UNREGISTERED_ALLOWLIST = new Set([]);

// 抽取正文（排除 > 標註說明引言）中所有 〔CMD: A, B〕 的清單
function extractTaggedItems(text, kind) {
  const items = [];
  const re = new RegExp(`〔${kind}:\\s*([^〕]+)〕`, 'g');
  for (const line of text.split(/\r?\n/)) {
    if (line.trimStart().startsWith('>')) continue;
    let m;
    while ((m = re.exec(line)) !== null) {
      for (const raw of m[1].split(',')) {
        const val = raw.trim();
        if (val) items.push(val);
      }
    }
  }
  return items;
}

const taggedCmds = new Set(extractTaggedItems(features, 'CMD'));
const taggedApis = new Set(extractTaggedItems(features, 'API'));

describe('功能總表雙向登記護欄 (FEATURES.md ↔ CommandBus / AI Schema)', () => {
  test('正向 1：每個 CommandBus 指令都已登記於 FEATURES.md 的 〔CMD: ...〕', () => {
    const missing = commandNames.filter(
      (name) => !UNREGISTERED_ALLOWLIST.has(name) && !taggedCmds.has(name)
    );
    assert.deepEqual(
      missing,
      [],
      `以下指令尚未登記於 FEATURES.md 的 〔CMD: ...〕（新增功能即登記）：\n${missing.join('\n')}`
    );
  });

  test('正向 2：每個 schema.endpoints 都已登記於 FEATURES.md 的 〔API: ...〕', () => {
    const missing = endpointValues.filter((ep) => !taggedApis.has(ep));
    assert.deepEqual(
      missing,
      [],
      `以下 AI HTTP 端點尚未登記於 FEATURES.md 的 〔API: ...〕：\n${missing.join('\n')}`
    );
  });

  test('反向 1：FEATURES.md 每條頂層功能都必須標註控制方式（杜絕未宣告無 API 功能）', () => {
    const untagged = [];
    const lines = features.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!/^- \*\*.+?：/.test(line)) continue;
      const hasValidTag = /〔(CMD|API|UI-ONLY|LOCAL-ONLY):\s*[^〕]+〕/.test(line);
      if (!hasValidTag) untagged.push(`L${i + 1}: ${line.slice(0, 60)}`);
    }
    assert.deepEqual(
      untagged,
      [],
      `以下功能條目缺少 〔CMD / API / UI-ONLY / LOCAL-ONLY〕 標註：\n${untagged.join('\n')}`
    );
  });

  test('反向 2：〔CMD: ...〕不得殘留已不存在的指令（移除即刪除）', () => {
    const known = new Set(commandNames);
    const stale = [...taggedCmds].filter((cmd) => !known.has(cmd));
    assert.deepEqual(
      stale,
      [],
      `FEATURES.md 〔CMD: ...〕 包含已不存在的指令（請刪除條目）：\n${stale.join('\n')}`
    );
  });

  test('反向 3：〔API: ...〕不得殘留已不存在的端點（移除即刪除）', () => {
    const known = new Set(endpointValues);
    const stale = [...taggedApis].filter((ep) => !known.has(ep));
    assert.deepEqual(
      stale,
      [],
      `FEATURES.md 〔API: ...〕 包含未在 schema.endpoints 註冊的端點：\n${stale.join('\n')}`
    );
  });

  test('格式：FEATURES.md 為純文字，無控制字元與 Tab', () => {
    assert.equal(/[\x00-\x08\x0b\x0c\x0e-\x1f\t]/.test(features), false);
  });

  test('衛生：允許清單不得包含已不存在的指令', () => {
    const known = new Set(commandNames);
    for (const name of UNREGISTERED_ALLOWLIST) {
      assert.ok(known.has(name), `${name} 已不存在，請從允許清單移除`);
    }
  });
});
