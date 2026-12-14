/**
 * OneStage (壹舞台) — 0-DOM 強型別指令契約與 AI 自描述說明書
 * 遵循「人類按鈕與 AI 控制同源」原則：所有狀態變更必須經由本 Schema 驗證。
 */

export const CUE_TYPES = Object.freeze(['ppt', 'video', 'image', 'web', 'text']);
export const SLOTS = Object.freeze(['pvw', 'pgm']);

export const COMMAND_SPECS = Object.freeze({
  RUNDOWN_ADD: {
    description: '新增素材卡片至今日流程隊列（支援 ppt / video / image / web / text）',
    params: {
      id: { type: 'string', required: false, desc: '選填自訂 ID，未填自動產生' },
      type: { type: 'string', required: true, enum: CUE_TYPES, desc: '素材類型' },
      title: { type: 'string', required: true, desc: '顯示標題' },
      source: { type: 'string', required: true, desc: '本機檔案路徑、網址或文字卡內容' },
      meta: { type: 'object', required: false, desc: '附加設定（如字級、起始頁碼、副標）' }
    }
  },
  RUNDOWN_REMOVE: {
    description: '從今日流程隊列移除指定卡片',
    params: {
      cueId: { type: 'string', required: true, desc: '流程卡片 ID' }
    }
  },
  DECK_LOAD_SLOT: {
    description: '將流程隊列中的指定素材載入預覽 (pvw) 或現場播出 (pgm) 槽位',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' },
      cueId: { type: 'string', required: true, desc: '流程卡片 ID' }
    }
  },
  DECK_CUT: {
    description: '0 毫秒無縫交換 PVW（預覽）與 PGM（現場播出）槽位畫面',
    params: {
      transitionMs: { type: 'number', required: false, desc: '淡入淡出毫秒數（預設 180ms，0 為硬切）' }
    }
  },
  DECK_BLACKOUT: {
    description: '切換或設定舞台緊急全黑遮罩（Blackout）',
    params: {
      active: { type: 'boolean', required: true, desc: 'true 進入黑屏，false 解除黑屏' }
    }
  },
  PPT_STEP: {
    description: '推進或倒退指定槽位的原生 PowerPoint（100% 觸發頁內逐點擊動畫）',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位 (pvw 或 pgm)' },
      dir: { type: 'string', required: true, enum: ['next', 'prev'], desc: 'next 下一動 / prev 上一動' }
    }
  },
  PPT_GOTO: {
    description: '將指定槽位的原生 PowerPoint 直接跳至第 N 張投影片',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位' },
      slide: { type: 'number', required: true, desc: '1-based 投影片編號' }
    }
  },
  MEDIA_CONTROL: {
    description: '控制影片或內嵌網頁之播放、暫停與時間軸跳轉',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位' },
      action: { type: 'string', required: true, enum: ['play', 'pause', 'toggle', 'seek'], desc: '控制動作' },
      time: { type: 'number', required: false, desc: 'seek 目標秒數或相對位移' }
    }
  },
  WEB_ZOOM: {
    description: '獨立調整指定槽位內嵌網頁（大慈恩／廣論）之縮放字級倍率',
    params: {
      slot: { type: 'string', required: true, enum: SLOTS, desc: '目標槽位' },
      zoomFactor: { type: 'number', required: true, desc: '縮放倍率（0.5 ~ 3.0）' }
    }
  },
  DSK_SET_CLOCK: {
    description: '開關頂層疊加（DSK）「現在時間」角標',
    params: {
      visible: { type: 'boolean', required: true, desc: '是否顯示' },
      position: {
        type: 'string',
        required: false,
        enum: ['top-right', 'top-left', 'bottom-right', 'bottom-left'],
        desc: '角落位置'
      }
    }
  },
  DSK_SET_COUNTDOWN: {
    description: '開關頂層疊加（DSK）「倒數計時器」',
    params: {
      visible: { type: 'boolean', required: true, desc: '是否顯示' },
      seconds: { type: 'number', required: false, desc: '倒數秒數（如 300 代表 5 分鐘）' },
      label: { type: 'string', required: false, desc: '前綴標題（如「距離開講」）' },
      expiredText: { type: 'string', required: false, desc: '歸零時顯示文字（如「時間到」）' }
    }
  },
  DSK_SET_CARD: {
    description: '開關頂層疊加（DSK）「下三分之一標題字卡 / 公告條」',
    params: {
      visible: { type: 'boolean', required: true, desc: '是否顯示' },
      title: { type: 'string', required: false, desc: '主標題文字' },
      subtitle: { type: 'string', required: false, desc: '副標題文字' },
      theme: {
        type: 'string',
        required: false,
        enum: ['bauhaus-dark', 'broadcast-red', 'warm-gold'],
        desc: '視覺主題'
      },
      clearOnCut: { type: 'boolean', required: false, desc: '是否在下次 CUT 時自動撤下' }
    }
  },
  BLACKBOX_CAPTURE: {
    description: '一鍵觸發黑盒子打包（最近 60 秒舞台畫面錄影 ＋ 最近 5 分鐘完整操作與異常事件）',
    params: {
      reason: { type: 'string', required: false, desc: '選填問題備註' }
    }
  }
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
      blackbox: 'POST /api/ai/blackbox'
    },
    commands: COMMAND_SPECS
  };
}
