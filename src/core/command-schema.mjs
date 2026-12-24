/**
 * OneStage (壹舞台) — 0-DOM 強型別指令契約與 AI 自描述說明書（領域規格聚合器）
 * 遵循「人類按鈕與 AI 控制同源」原則：所有狀態變更必須經由本 Schema 驗證。
 * 各領域指令規格拆於 schema-*-specs.mjs 與各 *-logic.mjs，本檔只負責聚合、驗證與自描述。
 */

import { CUE_TYPES, SLOTS, DOC_VIEW_MODES } from './schema-enums.mjs';
import { STAGE_COMMAND_SPECS } from './schema-stage-specs.mjs';
import { DSK_COMMAND_SPECS } from './schema-dsk-specs.mjs';
import { DOC_COMMAND_SPECS } from './schema-doc-specs.mjs';
import { LIBRARY_COMMAND_SPECS } from './schema-library-specs.mjs';
import { SYSTEM_COMMAND_SPECS } from './schema-system-specs.mjs';
import { PPT_HELPER_COMMAND_SPECS } from './ppt-commands-schema.mjs';
import { MEDIA_RENAME_COMMAND_SPECS } from './shotbox-logic.mjs';
import { POPOUT_COMMAND_SPECS } from './layout-dock-logic.mjs';
import { STUDY_COMMAND_SPECS } from './study-prefs-logic.mjs';
import { TEXT_COMMAND_SPECS } from './schema-text-specs.mjs';
import { DSK_ASSET_COMMAND_SPECS } from './schema-dsk-asset-specs.mjs';
import { DISPLAY_COMMAND_SPECS } from './schema-display-specs.mjs';
import { UPDATER_COMMAND_SPECS } from './schema-updater-specs.mjs';
import { ZOOM_COMMAND_SPECS } from './schema-zoom-specs.mjs';
import { WORKSPACE_COMMAND_SPECS } from './schema-workspace-specs.mjs';

export { CUE_TYPES, SLOTS, DOC_VIEW_MODES };

export const COMMAND_SPECS = Object.freeze({
  ...STAGE_COMMAND_SPECS,
  ...DSK_COMMAND_SPECS,
  ...DOC_COMMAND_SPECS,
  ...LIBRARY_COMMAND_SPECS,
  ...SYSTEM_COMMAND_SPECS,
  ...PPT_HELPER_COMMAND_SPECS,
  ...MEDIA_RENAME_COMMAND_SPECS,
  ...POPOUT_COMMAND_SPECS,
  ...STUDY_COMMAND_SPECS,
  ...TEXT_COMMAND_SPECS,
  ...DSK_ASSET_COMMAND_SPECS,
  ...DISPLAY_COMMAND_SPECS,
  ...UPDATER_COMMAND_SPECS,
  ...ZOOM_COMMAND_SPECS,
  ...WORKSPACE_COMMAND_SPECS
});

/**
 * 驗證指令物件是否符合強型別規範（物理杜絕未知指令靜默 HTTP 200 失敗）
 * @param {unknown} command
 * @returns {{ ok: true, cmd: string, payload: Record<string, any> } | { ok: false, code: string, error: string }}
 */
export function validateCommand(command) {
  if (!command || typeof command !== 'object') {
    return { ok: false, code: 'INVALID_PACKET', error: 'Command must be a JSON object' };
  }
  const cmd = String(command.cmd || command.type || '').trim();
  if (!cmd || !Object.prototype.hasOwnProperty.call(COMMAND_SPECS, cmd)) {
    return {
      ok: false,
      code: 'UNKNOWN_COMMAND',
      error: `Unknown command "${cmd}". Allowed: ${Object.keys(COMMAND_SPECS).join(', ')}`
    };
  }

  const spec = COMMAND_SPECS[cmd];
  const payload = {};
  for (const [key, rule] of Object.entries(spec.params)) {
    const val = command[key];
    if (val === undefined || val === null) {
      if (rule.required) {
        return { ok: false, code: 'MISSING_PARAM', error: `Command ${cmd} requires parameter "${key}"` };
      }
      continue;
    }
    if (rule.type === 'number' && (typeof val !== 'number' || Number.isNaN(val))) {
      return { ok: false, code: 'TYPE_MISMATCH', error: `Parameter "${key}" in ${cmd} must be a number` };
    }
    if (rule.type === 'boolean' && typeof val !== 'boolean') {
      return { ok: false, code: 'TYPE_MISMATCH', error: `Parameter "${key}" in ${cmd} must be a boolean` };
    }
    if (rule.type === 'string' && typeof val !== 'string') {
      return { ok: false, code: 'TYPE_MISMATCH', error: `Parameter "${key}" in ${cmd} must be a string` };
    }
    if (rule.type === 'object' && (typeof val !== 'object' || Array.isArray(val))) {
      return { ok: false, code: 'TYPE_MISMATCH', error: `Parameter "${key}" in ${cmd} must be an object` };
    }
    if (rule.enum && !rule.enum.includes(val)) {
      return {
        ok: false,
        code: 'ENUM_MISMATCH',
        error: `Parameter "${key}" in ${cmd} must be one of [${rule.enum.join(', ')}]`
      };
    }
    payload[key] = val;
  }

  return { ok: true, cmd, payload };
}

/**
 * 匯出供 AI / MCP Agent 讀取之自描述系統規格說明書
 */
export function getAiCapabilitySchema() {
  return {
    product: 'OneStage (壹舞台)',
    architecture: 'Single-Canvas Electron Compositor + Koffi Native COM + WGC 60fps Stream',
    principles: [
      '單一純 JSON 狀態樹（Single State Tree）',
      '人類 UI 與 AI Agent 共用唯一 CommandBus',
      '單一舞台視窗合成（0 Z-Order 互搶、0 PowerShell、0 WPF 重工）'
    ],
    endpoints: {
      schema: 'GET /api/ai/schema',
      state: 'GET /api/ai/state',
      dispatch: 'POST /api/ai/dispatch',
      screenshot: 'GET /api/ai/screenshot?target=stage|console',
      blackbox: 'POST /api/ai/blackbox',
      voiceMacros: 'GET /api/voice/macros',
      voiceRecord: 'POST /api/voice/record',
      voiceRecognize: 'POST /api/voice/recognize',
      voiceAlias: 'POST /api/voice/alias',
      voiceLearnMiss: 'POST /api/voice/learn-miss',
      voiceWakeRecord: 'POST /api/voice/wake/record',
      voiceSettings: 'POST /api/voice/settings',
      voiceModelStatus: 'GET /api/voice/model/status',
      voiceModelDownload: 'POST /api/voice/model/download',
      amrtfCatalog: 'GET /api/amrtf/catalog',
      amrtfCheck: 'GET /api/amrtf/check',
      lamrimCourses: 'GET /api/lamrim/courses',
      lamrimQuery: 'POST /api/lamrim/query'
    },
    commands: COMMAND_SPECS
  };
}
