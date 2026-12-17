/**
 * OneStage (壹舞台) — 語音動作綁定與音訊樣本持久化倉庫 (data/voice-macros.json)
 * - 同一個 actionKey 永遠只保留最新錄的那一筆（自動覆蓋重錄）
 * - 支援儲存/刪除對應 .wav 音訊檔供試聽與管理
 */

import fs from 'node:fs';
import path from 'node:path';
import { getActionKey, describeActionLabel, normalizeSpeechText } from './voice-macro-logic.mjs';

export function createVoiceMacroStore(dataDir) {
  const jsonPath = path.join(dataDir, 'voice-macros.json');
  const audioDir = path.join(dataDir, 'voice-audio');

  let state = {
    version: 1,
    requireWakeWord: true,
    wakeWords: ['壹舞台', '一舞台', '導播'],
    sensitivity: 55,
    macros: []
  };
  let recentMisses = [];

  function ensureDirs() {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(audioDir, { recursive: true });
  }

  function load() {
    try {
      if (fs.existsSync(jsonPath)) {
        const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
        if (raw && typeof raw === 'object') {
          state = {
            version: 1,
            requireWakeWord: raw.requireWakeWord !== false,
            wakeWords: Array.isArray(raw.wakeWords) && raw.wakeWords.length > 0
              ? raw.wakeWords
              : ['壹舞台', '一舞台', '導播'],
            sensitivity: typeof raw.sensitivity === 'number'
              ? Math.max(10, Math.min(95, Math.round(raw.sensitivity)))
              : 55,
            macros: Array.isArray(raw.macros) ? raw.macros : []
          };
        }
      }
    } catch {
      // ignore corrupted file, fallback to defaults
    }
    return getSnapshot();
  }

  function persist() {
    ensureDirs();
    fs.writeFileSync(jsonPath, JSON.stringify(state, null, 2), 'utf8');
  }

  function sanitizeFilename(key) {
    return `${key.replace(/[^a-zA-Z0-9_-]+/g, '_')}.wav`;
  }

  function getSnapshot() {
    return {
      version: state.version,
      requireWakeWord: state.requireWakeWord,
      wakeWords: [...state.wakeWords],
      sensitivity: state.sensitivity,
      recentMisses: recentMisses.map((m) => ({ ...m })),
      macros: state.macros.map((m) => ({
        ...m,
        aliases: Array.isArray(m.aliases) ? [...m.aliases] : [],
        commands: Array.isArray(m.commands) ? m.commands.map((c) => ({ ...c })) : []
      }))
    };
  }

  function recordMiss(phrase, rawText = '') {
    const clean = String(phrase || '').trim();
    const norm = normalizeSpeechText(clean);
    if (!norm) return;
    recentMisses = recentMisses.filter((m) => normalizeSpeechText(m.phrase) !== norm);
    recentMisses.unshift({
      phrase: clean,
      rawText: String(rawText || clean).trim(),
      at: new Date().toISOString()
    });
    if (recentMisses.length > 10) recentMisses.length = 10;
  }

  function dismissMiss(phrase) {
    const norm = normalizeSpeechText(String(phrase || ''));
    const prevLen = recentMisses.length;
    recentMisses = recentMisses.filter((m) => normalizeSpeechText(m.phrase) !== norm);
    return recentMisses.length < prevLen;
  }

  /**
   * 將未命中詞彙綁定至目標動作：已有主口令則追加為同義詞，尚未錄製則建立為主口令
   */
  function learnMiss({ phrase, actionKey, commands, label }) {
    const clean = String(phrase || '').trim();
    if (!normalizeSpeechText(clean)) throw new Error('無效的詞彙');

    let targetKey = actionKey ? String(actionKey) : '';
    if (!targetKey && Array.isArray(commands) && commands.length > 0) {
      targetKey = commands.length === 1
        ? getActionKey(commands[0])
        : `MACRO:${commands.map((c) => getActionKey(c)).join('+')}`;
    }
    if (!targetKey) throw new Error('缺少目標動作');

    const existing = state.macros.find((m) => m.actionKey === targetKey);
    let result;
    if (existing) {
      result = addAlias(targetKey, clean);
    } else {
      if (!Array.isArray(commands) || commands.length === 0) {
        throw new Error('找不到對應動作指令');
      }
      result = upsertMacro({ commands, label, phrase: clean, wavBuffer: null });
    }
    dismissMiss(clean);
    return { macro: result, addedAsAlias: Boolean(existing) };
  }

  /**
   * 儲存或覆蓋同一個動作的錄音綁定
   */
  function upsertMacro({ commands, label, phrase, wavBuffer }) {
    if (!Array.isArray(commands) || commands.length === 0) {
      throw new Error('缺少動作指令 (commands)');
    }
    const normPhrase = normalizeSpeechText(phrase);
    if (!normPhrase) {
      throw new Error('未辨識到有效語音內容');
    }

    const actionKey = commands.length === 1
      ? getActionKey(commands[0])
      : `MACRO:${commands.map((c) => getActionKey(c)).join('+')}`;

    const audioFile = sanitizeFilename(actionKey);
    ensureDirs();
    if (wavBuffer && wavBuffer.length > 0) {
      fs.writeFileSync(path.join(audioDir, audioFile), wavBuffer);
    }

    const idx = state.macros.findIndex((m) => m.actionKey === actionKey);
    const prevAliases = idx >= 0 && Array.isArray(state.macros[idx].aliases)
      ? state.macros[idx].aliases.filter((a) => normalizeSpeechText(a) !== normPhrase)
      : [];

    const entry = {
      actionKey,
      label: label || describeActionLabel(commands[0]),
      phrase: String(phrase).trim(),
      normalizedPhrase: normPhrase,
      aliases: prevAliases,
      audioFile: wavBuffer && wavBuffer.length > 0 ? audioFile : null,
      commands: commands.map((c) => ({ ...c })),
      updatedAt: new Date().toISOString()
    };

    if (idx >= 0) {
      state.macros[idx] = entry;
    } else {
      state.macros.push(entry);
    }
    persist();
    return entry;
  }

  function addAlias(actionKey, aliasPhrase) {
    const idx = state.macros.findIndex((m) => m.actionKey === actionKey);
    if (idx < 0) throw new Error('找不到對應的動作指令');
    const clean = String(aliasPhrase || '').trim();
    const norm = normalizeSpeechText(clean);
    if (!norm) throw new Error('未辨識到有效語音內容');

    const macro = state.macros[idx];
    const aliases = Array.isArray(macro.aliases) ? [...macro.aliases] : [];
    const exists = normalizeSpeechText(macro.phrase) === norm ||
      aliases.some((a) => normalizeSpeechText(a) === norm);
    if (!exists) {
      aliases.push(clean);
      macro.aliases = aliases;
      macro.updatedAt = new Date().toISOString();
      persist();
    }
    return { ...macro, aliases: [...(macro.aliases || [])] };
  }

  function removeAlias(actionKey, aliasPhrase) {
    const idx = state.macros.findIndex((m) => m.actionKey === actionKey);
    if (idx < 0) return false;
    const macro = state.macros[idx];
    const aliases = Array.isArray(macro.aliases) ? macro.aliases : [];
    const next = aliases.filter((a) => a !== aliasPhrase);
    if (next.length === aliases.length) return false;
    macro.aliases = next;
    macro.updatedAt = new Date().toISOString();
    persist();
    return true;
  }

  function removeMacro(actionKey) {
    const idx = state.macros.findIndex((m) => m.actionKey === actionKey);
    if (idx < 0) return false;
    const [removed] = state.macros.splice(idx, 1);
    if (removed?.audioFile) {
      const f = path.join(audioDir, removed.audioFile);
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch {
        // ignore cleanup error
      }
    }
    persist();
    return true;
  }

  function addWakeWord(phrase) {
    const clean = String(phrase || '').trim();
    const norm = normalizeSpeechText(clean);
    if (!norm) throw new Error('未辨識到有效引導詞');
    const exists = state.wakeWords.some((w) => normalizeSpeechText(w) === norm);
    if (!exists) {
      state.wakeWords.push(clean);
      persist();
    }
    return getSnapshot();
  }

  function removeWakeWord(phrase) {
    const prevLen = state.wakeWords.length;
    state.wakeWords = state.wakeWords.filter((w) => w !== phrase);
    if (state.wakeWords.length !== prevLen) {
      persist();
      return true;
    }
    return false;
  }

  function updateSettings({ requireWakeWord, wakeWords, sensitivity }) {
    if (typeof requireWakeWord === 'boolean') {
      state.requireWakeWord = requireWakeWord;
    }
    if (Array.isArray(wakeWords)) {
      const cleaned = wakeWords.map((w) => String(w).trim()).filter(Boolean);
      if (cleaned.length > 0) state.wakeWords = cleaned;
    }
    if (typeof sensitivity === 'number' && !Number.isNaN(sensitivity)) {
      state.sensitivity = Math.max(10, Math.min(95, Math.round(sensitivity)));
    }
    persist();
    return getSnapshot();
  }

  function getAudioPath(actionKey) {
    const found = state.macros.find((m) => m.actionKey === actionKey);
    if (!found || !found.audioFile) return null;
    const full = path.join(audioDir, found.audioFile);
    return fs.existsSync(full) ? full : null;
  }

  load();

  return {
    getSnapshot,
    upsertMacro,
    addAlias,
    removeAlias,
    removeMacro,
    recordMiss,
    dismissMiss,
    learnMiss,
    addWakeWord,
    removeWakeWord,
    updateSettings,
    getAudioPath,
    load
  };
}
