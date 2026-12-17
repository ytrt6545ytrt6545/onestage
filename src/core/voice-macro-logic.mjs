/**
 * OneStage (壹舞台) — 0-DOM 語音動作錄製與喚醒詞匹配核心
 * - 支援「同一個動作僅保留最新錄製」之穩定 actionKey 計算
 * - 支援簡繁歸一、同音模糊容錯與選項 B 喚醒詞剥離
 * - commands 採陣列結構，原生預留「連續動作（巨集）」擴充能力
 */

export const DEFAULT_WAKE_WORDS = Object.freeze(['壹舞台', '一舞台', '導播']);

const SIMP_TO_TRAD_MAP = new Map([
  ['页', '頁'], ['画', '畫'], ['面', '面'], ['切', '切'], ['换', '換'],
  ['时', '時'], ['钟', '鐘'], ['间', '間'], ['数', '數'], ['倒', '倒'],
  ['开', '開'], ['关', '關'], ['闭', '閉'], ['启', '啟'], ['动', '動'],
  ['录', '錄'], ['播', '播'], ['暂', '暫'], ['停', '停'], ['继', '繼'],
  ['续', '續'], ['下', '下'], ['上', '上'], ['前', '前'], ['后', '後'],
  ['跳', '跳'], ['转', '轉'], ['场', '場'], ['台', '台'], ['臺', '台'],
  ['壹', '一'], ['屏', '屏'], ['幕', '幕'], ['黑', '黑'], ['全', '全'],
  ['亮', '亮'], ['恢', '恢'], ['复', '復'], ['解', '解'], ['除', '除'],
  ['字', '字'], ['卡', '卡'], ['标', '標'], ['题', '題'], ['救', '救'],
  ['快', '快'], ['捷', '捷'], ['简', '簡'], ['报', '報'], ['广', '廣'],
  ['论', '論'], ['慈', '慈'], ['恩', '恩'], ['讲', '講'], ['次', '次'],
  ['视', '視'], ['频', '頻'], ['音', '音'], ['乐', '樂'], ['声', '聲'],
  ['静', '靜'], ['大', '大'], ['小', '小'], ['放', '放'], ['缩', '縮'],
  ['预', '預'], ['览', '覽'], ['现', '現'], ['导', '導'], ['显', '顯'],
  ['示', '示'], ['隐', '隱'], ['藏', '藏'], ['撤', '撤'], ['退', '退'],
  ['两', '兩'], ['零', '零'], ['叁', '三'], ['肆', '四'], ['伍', '五'],
  ['陆', '六'], ['柒', '七'], ['捌', '八'], ['玖', '九'], ['拾', '十'],
  ['归', '歸'], ['进', '進'], ['步', '步'], ['个', '個'], ['张', '張'],
  ['第', '第'], ['点', '點'], ['分', '分'], ['秒', '秒']
]);

// 常見 ASR 同音誤字歸一（僅用於模糊比對，不影響顯示文字）
const HOMOPHONE_FOLD_MAP = new Map([
  ['壹', '一'], ['義', '一'], ['依', '一'], ['醫', '一'],
  ['臺', '台'], ['抬', '台'], ['太', '台'],
  ['舞', '五'], ['武', '五'], ['午', '五'],
  ['導', '道'], ['到', '道'],
  ['播', '波'], ['撥', '波'],
  ['黑', '嘿'], ['嗨', '嘿'],
  ['切', '且'], ['竊', '且'],
  ['畫', '話'], ['化', '話'], ['花', '話'],
  ['頁', '夜'], ['業', '夜'], ['葉', '夜'],
  ['閉', '必'], ['避', '必'],
  ['暫', '站'], ['戰', '站'],
  ['停', '庭'], ['廷', '庭'],
  ['鐘', '中'], ['終', '中'], ['忠', '中'],
  ['數', '樹'], ['術', '樹'], ['束', '樹'],
  ['卡', '咖']
]);

export function normalizeSpeechText(text) {
  if (!text || typeof text !== 'string') return '';
  let out = '';
  const cleaned = text
    .trim()
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, '');
  for (const ch of cleaned) {
    out += SIMP_TO_TRAD_MAP.get(ch) ?? ch;
  }
  return out;
}

export function foldHomophones(normalizedText) {
  let out = '';
  for (const ch of normalizedText) {
    out += HOMOPHONE_FOLD_MAP.get(ch) ?? ch;
  }
  return out;
}

function stableSortValue(val) {
  if (Array.isArray(val)) return val.map(stableSortValue);
  if (val && typeof val === 'object') {
    const sorted = {};
    for (const key of Object.keys(val).sort()) {
      if (val[key] !== undefined) {
        sorted[key] = stableSortValue(val[key]);
      }
    }
    return sorted;
  }
  return val;
}

/**
 * 計算穩定動作識別鍵：相同按鈕/動作永遠回傳同一個 actionKey，確保覆蓋重錄
 */
export function getActionKey(cmdObj) {
  if (!cmdObj || !cmdObj.cmd) return '';
  const cmd = String(cmdObj.cmd);
  const p = cmdObj.params && typeof cmdObj.params === 'object' ? { ...cmdObj, ...cmdObj.params } : cmdObj;

  switch (cmd) {
    case 'DECK_CUT':
      return 'DECK_CUT';
    case 'DECK_BLACKOUT':
      return `DECK_BLACKOUT:${Boolean(p.active)}`;
    case 'PPT_STEP':
    case 'DOC_STEP':
      return `${cmd}:${p.slot || 'pgm'}:${p.dir || 'next'}`;
    case 'PPT_GOTO':
    case 'DOC_GOTO':
      return `${cmd}:${p.slot || 'pgm'}:${Number(p.slide ?? p.page ?? 1)}`;
    case 'MEDIA_CONTROL':
      return `MEDIA_CONTROL:${p.slot || 'pgm'}:${p.action || 'toggle'}`;
    case 'SHOTBOX_TRIGGER':
      return `SHOTBOX_TRIGGER:${Number(p.index ?? 0)}:${p.slot || 'pvw'}`;
    case 'DECK_LOAD_SLOT':
      return `DECK_LOAD_SLOT:${p.slot || 'pvw'}:${p.cueId || ''}`;
    case 'DSK_SET_CLOCK':
    case 'DSK_SET_COUNTDOWN':
    case 'DSK_SET_CARD':
      return `${cmd}:${Boolean(p.visible)}`;
    default: {
      const rest = { ...p };
      delete rest.cmd;
      delete rest.type;
      delete rest.params;
      return `${cmd}:${JSON.stringify(stableSortValue(rest))}`;
    }
  }
}

export function describeActionLabel(cmdObj) {
  if (!cmdObj || !cmdObj.cmd) return '未知動作';
  const cmd = String(cmdObj.cmd);
  const p = cmdObj.params && typeof cmdObj.params === 'object' ? { ...cmdObj, ...cmdObj.params } : cmdObj;
  switch (cmd) {
    case 'DECK_CUT': return '切換現場畫面 (CUT)';
    case 'DECK_BLACKOUT': return p.active ? '開啟黑屏救場' : '解除黑屏救場';
    case 'PPT_STEP': return `簡報${p.dir === 'prev' ? '上一動' : '下一動'} (${(p.slot || 'pgm').toUpperCase()})`;
    case 'DOC_STEP': return `文件${p.dir === 'prev' ? '上一頁' : '下一頁'} (${(p.slot || 'pgm').toUpperCase()})`;
    case 'PPT_GOTO': return `簡報跳至第 ${p.slide} 頁`;
    case 'DOC_GOTO': return `文件跳至第 ${p.page} 頁`;
    case 'MEDIA_CONTROL': return `影音${p.action === 'pause' ? '暫停' : p.action === 'play' ? '播放' : '播放/暫停'}`;
    case 'SHOTBOX_TRIGGER': return `救場快捷 ${(Number(p.index) || 0) + 1}`;
    case 'DECK_LOAD_SLOT': return `載入素材至 ${(p.slot || 'pvw').toUpperCase()}`;
    case 'DSK_SET_CLOCK': return p.visible ? '開啟頂層時鐘' : '關閉頂層時鐘';
    case 'DSK_SET_COUNTDOWN': return p.visible ? '開啟倒數計時' : '關閉倒數計時';
    case 'DSK_SET_CARD': return p.visible ? '開啟標題字卡' : '關閉標題字卡';
    case 'DSK_APPLY_TEMPLATE': return `套用版型 (${p.templateId || ''})`;
    case 'DOC_SET_MODE': return `文件模式 (${p.mode || ''})`;
    default: return cmd;
  }
}

export function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function textSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 0;
  return 1 - levenshtein(a, b) / maxLen;
}

/**
 * 選項 B 喚醒詞剥離：支援同音字容錯匹配喚醒詞並取出後續口令
 */
export function extractWakeCommand(rawText, wakeWords = DEFAULT_WAKE_WORDS, toPhonetic = null) {
  const norm = normalizeSpeechText(rawText);
  if (!norm) return { woke: false, commandText: '', matchedWake: null };
  const folded = foldHomophones(norm);

  for (const w of wakeWords) {
    const nw = normalizeSpeechText(w);
    if (!nw) continue;
    const fw = foldHomophones(nw);

    const idxExact = norm.indexOf(nw);
    if (idxExact >= 0) {
      return {
        woke: true,
        commandText: norm.slice(idxExact + nw.length),
        matchedWake: w
      };
    }

    const idxFold = folded.indexOf(fw);
    if (idxFold >= 0) {
      return {
        woke: true,
        commandText: norm.slice(idxFold + fw.length),
        matchedWake: w
      };
    }

    if (typeof toPhonetic === 'function') {
      const wPhon = toPhonetic(nw).replace(/\s+/g, '');
      if (wPhon && norm.length >= nw.length) {
        // 逐字掃描前綴找拼音完全吻合之喚醒詞切分點（如「到波切畫面」切出「切畫面」）
        for (let i = 1; i <= norm.length; i++) {
          const prefixPhon = toPhonetic(norm.slice(0, i)).replace(/\s+/g, '');
          if (prefixPhon === wPhon) {
            return {
              woke: true,
              commandText: norm.slice(i),
              matchedWake: w
            };
          }
          if (prefixPhon.length > wPhon.length + 2) break;
        }
      }
    }
  }

  return { woke: false, commandText: '', matchedWake: null };
}

/**
 * 比對語音辨識文字與已錄製之動作巨集
 */
export function matchVoiceMacro(rawText, macros, options = {}) {
  const {
    requireWakeWord = true,
    wakeWords = DEFAULT_WAKE_WORDS,
    minScore = 0.65,
    toPhonetic = null
  } = options;

  const list = Array.isArray(macros) ? macros : [];
  if (list.length === 0) {
    return { matched: false, reason: '尚未錄製任何語音動作' };
  }

  let targetText = normalizeSpeechText(rawText);
  let matchedWake = null;

  if (requireWakeWord) {
    const wake = extractWakeCommand(rawText, wakeWords, toPhonetic);
    if (!wake.woke) {
      return { matched: false, reason: '未偵測到引導詞 (或請按住 Ctrl)', matchedWake: null };
    }
    targetText = wake.commandText;
    matchedWake = wake.matchedWake;
  }

  if (!targetText) {
    return { matched: false, reason: '喚醒後無動作口令', matchedWake };
  }

  const targetFold = foldHomophones(targetText);
  const targetPhonetic = typeof toPhonetic === 'function' ? toPhonetic(targetText) : '';
  const targetPhonCompact = targetPhonetic.replace(/\s+/g, '');

  let best = null;
  let bestScore = 0;

  for (const macro of list) {
    const candidates = [macro.phrase, ...(Array.isArray(macro.aliases) ? macro.aliases : [])];
    for (const rawCandidate of candidates) {
      const mNorm = normalizeSpeechText(rawCandidate);
      if (!mNorm) continue;
      const mFold = foldHomophones(mNorm);

      let score = 0;
      if (targetText === mNorm) {
        score = 1.0;
      } else if (targetFold === mFold) {
        score = 0.96;
      } else {
        const sNorm = textSimilarity(targetText, mNorm);
        const sFold = textSimilarity(targetFold, mFold) * 0.95;
        score = Math.max(sNorm, sFold);

        if (typeof toPhonetic === 'function') {
          const mPhon = toPhonetic(mNorm);
          const mPhonCompact = mPhon.replace(/\s+/g, '');
          if (targetPhonCompact && mPhonCompact) {
            if (targetPhonCompact === mPhonCompact) {
              score = Math.max(score, 0.98);
            } else if (targetPhonCompact.includes(mPhonCompact) && mPhonCompact.length >= 2) {
              // 語句中含有完整口令拼音（例如「嗯那個切畫面」命中「切畫面」）
              score = Math.max(score, 0.88);
            } else {
              const sPhon = textSimilarity(targetPhonCompact, mPhonCompact) * 0.94;
              score = Math.max(score, sPhon);
            }
          }
        }
      }

      if (score > bestScore) {
        bestScore = score;
        best = macro;
      }
    }
  }

  if (!best || bestScore < minScore) {
    return {
      matched: false,
      reason: '口令未命中任何已錄製動作',
      heard: targetText,
      bestScore: Number(bestScore.toFixed(3)),
      matchedWake
    };
  }

  return {
    matched: true,
    macro: best,
    score: Number(bestScore.toFixed(3)),
    heard: targetText,
    matchedWake
  };
}
