/**
 * OneStage (壹舞台) — 語音動作錄製與喚醒詞控場 HTTP 路由 (/api/voice/*)
 * - POST /api/voice/record    : 接收 WAV Base64 + 動作封包，離線 STT 轉字並覆蓋存檔
 * - POST /api/voice/recognize : 上台語音辨識 + 選項 B 喚醒詞匹配 + 依序派發 CommandBus
 * - GET  /api/voice/macros    : 讀取目前已錄製動作清單與喚醒詞設定
 * - POST /api/voice/settings  : 更新喚醒詞與是否需要喚醒詞開關
 * - POST /api/voice/delete    : 刪除單筆語音綁定與音訊
 * - GET  /api/voice/audio     : 試聽單筆錄音 .wav
 */

import fs from 'node:fs';
import { matchVoiceMacro } from '../core/voice-macro-logic.mjs';
import { toTaiwanFuzzyPinyin } from '../core/voice-phonetics.mjs';

async function resolveSttPhrase({ body, voiceStt }) {
  const wavBuffer = body?.audioBase64
    ? Buffer.from(String(body.audioBase64), 'base64')
    : null;
  let sttText = typeof body?.phrase === 'string' ? body.phrase.trim() : '';
  if (!sttText) {
    if (!wavBuffer || wavBuffer.length < 44) {
      return { ok: false, status: 400, error: '未收到有效錄音內容' };
    }
    try {
      const resStt = voiceStt.transcribeWavBuffer(wavBuffer);
      sttText = resStt.text;
    } catch (err) {
      return { ok: false, status: 500, error: `離線辨識失敗: ${err.message}` };
    }
  }
  if (!sttText) {
    return { ok: false, status: 422, error: '未聽清楚語音內容，請重錄' };
  }
  return { ok: true, sttText, wavBuffer };
}

export async function handleVoiceRoute({
  req,
  res,
  url,
  store,
  voiceStore,
  voiceStt,
  voiceModelDownloader = null,
  readJsonBody,
  sendJson
}) {
  if (!url.pathname.startsWith('/api/voice/')) return false;

  if (req.method === 'GET' && url.pathname === '/api/voice/model/status') {
    if (voiceModelDownloader) {
      sendJson(res, 200, voiceModelDownloader.getStatus());
    } else {
      sendJson(res, 200, { ok: true, available: voiceStt.isAvailable(), phase: voiceStt.isAvailable() ? 'ready' : 'missing', percent: voiceStt.isAvailable() ? 100 : 0 });
    }
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/voice/model/download') {
    if (!voiceModelDownloader) {
      sendJson(res, 503, { ok: false, error: '此環境未啟用語音模型按需下載器' });
      return true;
    }
    const status = await voiceModelDownloader.startDownload();
    sendJson(res, 200, status);
    return true;
  }

  const syncStoreVoice = () => {
    const snap = voiceStore.getSnapshot();
    store.updateVoiceState?.({
      requireWakeWord: snap.requireWakeWord,
      sensitivity: snap.sensitivity,
      wakeWords: snap.wakeWords,
      macroCount: snap.macros.length
    });
  };

  if (req.method === 'GET' && url.pathname === '/api/voice/macros') {
    const snap = voiceStore.getSnapshot();
    sendJson(res, 200, {
      ok: true,
      sttAvailable: voiceStt.isAvailable(),
      ...snap
    });
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/voice/audio') {
    const actionKey = url.searchParams.get('key') || '';
    const audioPath = voiceStore.getAudioPath(actionKey);
    if (!audioPath) {
      sendJson(res, 404, { ok: false, error: '找不到錄音檔' });
      return true;
    }
    const stat = fs.statSync(audioPath);
    res.writeHead(200, {
      'Content-Type': 'audio/wav',
      'Content-Length': stat.size,
      'Cache-Control': 'no-store'
    });
    fs.createReadStream(audioPath).pipe(res);
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/voice/record') {
    let body;
    try {
      body = await readJsonBody(req, 2 * 1024 * 1024);
    } catch {
      sendJson(res, 400, { ok: false, error: '音訊封包過大或 JSON 格式錯誤' });
      return true;
    }

    const commands = Array.isArray(body?.commands) ? body.commands : [];
    const label = body?.label ? String(body.label) : '';
    const resolved = await resolveSttPhrase({ body, voiceStt });
    if (!resolved.ok) {
      sendJson(res, resolved.status, { ok: false, error: resolved.error });
      return true;
    }

    try {
      const macro = voiceStore.upsertMacro({
        commands,
        label,
        phrase: resolved.sttText,
        wavBuffer: resolved.wavBuffer
      });
      syncStoreVoice();
      sendJson(res, 200, { ok: true, macro, sttText: resolved.sttText });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/voice/alias') {
    let body;
    try {
      body = await readJsonBody(req, 2 * 1024 * 1024);
    } catch {
      sendJson(res, 400, { ok: false, error: '音訊封包過大或 JSON 格式錯誤' });
      return true;
    }

    const actionKey = String(body?.actionKey || '');
    const resolved = await resolveSttPhrase({ body, voiceStt });
    if (!resolved.ok) {
      sendJson(res, resolved.status, { ok: false, error: resolved.error });
      return true;
    }

    try {
      const macro = voiceStore.addAlias(actionKey, resolved.sttText);
      sendJson(res, 200, { ok: true, macro, sttText: resolved.sttText });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/voice/alias/delete') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON' });
      return true;
    }
    const deleted = voiceStore.removeAlias(String(body?.actionKey || ''), String(body?.alias || ''));
    sendJson(res, 200, { ok: true, deleted, ...voiceStore.getSnapshot() });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/voice/recognize') {
    let body;
    try {
      body = await readJsonBody(req, 2 * 1024 * 1024);
    } catch {
      sendJson(res, 400, { ok: false, error: '音訊封包過大或 JSON 格式錯誤' });
      return true;
    }

    let sttText = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!sttText && body?.audioBase64) {
      const wavBuffer = Buffer.from(String(body.audioBase64), 'base64');
      try {
        const resStt = voiceStt.transcribeWavBuffer(wavBuffer);
        sttText = resStt.text;
      } catch (err) {
        sendJson(res, 500, { ok: false, error: `離線辨識失敗: ${err.message}` });
        return true;
      }
    }

    if (!sttText) {
      sendJson(res, 200, { ok: true, matched: false, sttText: '', reason: '無語音文字' });
      return true;
    }

    const snap = voiceStore.getSnapshot();
    const bypassWakeWord = Boolean(body?.bypassWakeWord);
    const match = matchVoiceMacro(sttText, snap.macros, {
      requireWakeWord: snap.requireWakeWord && !bypassWakeWord,
      wakeWords: snap.wakeWords,
      toPhonetic: toTaiwanFuzzyPinyin
    });

    if (!match.matched) {
      const candidate = match.heard || sttText;
      voiceStore.recordMiss(candidate, sttText);
      sendJson(res, 200, {
        ok: true,
        matched: false,
        sttText,
        heard: candidate,
        reason: match.reason,
        bestScore: match.bestScore ?? 0,
        recentMisses: voiceStore.getSnapshot().recentMisses
      });
      return true;
    }

    const results = [];
    for (const c of match.macro.commands) {
      const flat = c.params && typeof c.params === 'object' ? { ...c, ...c.params } : { ...c };
      delete flat.params;
      const r = await store.dispatch(flat);
      results.push(r);
    }
    const allOk = results.every((r) => r.ok);

    sendJson(res, 200, {
      ok: allOk,
      matched: true,
      sttText,
      score: match.score,
      matchedWake: match.matchedWake,
      macro: match.macro,
      results
    });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/voice/wake/record') {
    let body;
    try {
      body = await readJsonBody(req, 2 * 1024 * 1024);
    } catch {
      sendJson(res, 400, { ok: false, error: '音訊封包過大或 JSON 格式錯誤' });
      return true;
    }
    const resolved = await resolveSttPhrase({ body, voiceStt });
    if (!resolved.ok) {
      sendJson(res, resolved.status, { ok: false, error: resolved.error });
      return true;
    }
    try {
      const snap = voiceStore.addWakeWord(resolved.sttText);
      sendJson(res, 200, { ok: true, sttText: resolved.sttText, ...snap });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/voice/wake/delete') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON' });
      return true;
    }
    const deleted = voiceStore.removeWakeWord(String(body?.wakeWord || ''));
    sendJson(res, 200, { ok: true, deleted, ...voiceStore.getSnapshot() });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/voice/settings') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON' });
      return true;
    }
    const snap = voiceStore.updateSettings({
      requireWakeWord: body?.requireWakeWord,
      wakeWords: body?.wakeWords,
      sensitivity: body?.sensitivity
    });
    syncStoreVoice();
    sendJson(res, 200, { ok: true, ...snap });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/voice/learn-miss') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON' });
      return true;
    }
    try {
      const out = voiceStore.learnMiss({
        phrase: body?.phrase,
        actionKey: body?.actionKey,
        commands: body?.commands,
        label: body?.label
      });
      sendJson(res, 200, { ok: true, ...out, ...voiceStore.getSnapshot() });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/voice/misses/dismiss') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON' });
      return true;
    }
    const dismissed = voiceStore.dismissMiss(body?.phrase);
    sendJson(res, 200, { ok: true, dismissed, ...voiceStore.getSnapshot() });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/voice/delete') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON' });
      return true;
    }
    const deleted = voiceStore.removeMacro(String(body?.actionKey || ''));
    syncStoreVoice();
    sendJson(res, 200, { ok: true, deleted, ...voiceStore.getSnapshot() });
    return true;
  }

  return false;
}
