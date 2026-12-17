import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  normalizeSpeechText,
  getActionKey,
  extractWakeCommand,
  matchVoiceMacro
} from '../src/core/voice-macro-logic.mjs';
import { createVoiceMacroStore } from '../src/core/voice-macro-store.mjs';
import { computeHiddenCornerParkBounds } from '../src/electron/window-coordinator.mjs';
import { inferCueTypeFromPath } from '../src/core/rundown-logic.mjs';
import { createLibraryStore } from '../src/core/library-store.mjs';
import { clampUnit, formatMediaTime } from '../src/core/interact-logic.mjs';

test('VoiceMacro: 簡繁歸一與同音字/喚醒詞剥離（選項 B）', () => {
  assert.equal(normalizeSpeechText('下一页！'), '下一頁');
  assert.equal(normalizeSpeechText('切画面 '), '切畫面');

  const wake1 = extractWakeCommand('壹舞台 切畫面');
  assert.equal(wake1.woke, true);
  assert.equal(wake1.commandText, '切畫面');

  const wake2 = extractWakeCommand('一五台下一頁');
  assert.equal(wake2.woke, true);
  assert.equal(wake2.commandText, '下一頁');

  const noWake = extractWakeCommand('大家好我們翻到下一頁');
  assert.equal(noWake.woke, false);
});

test('VoiceMacro: 喚醒詞口令匹配與同音字容錯', () => {
  const macros = [
    {
      actionKey: 'DECK_CUT',
      label: '切換現場畫面 (CUT)',
      phrase: '切畫面',
      normalizedPhrase: '切畫面',
      commands: [{ cmd: 'DECK_CUT', params: { transitionMs: 180 } }]
    },
    {
      actionKey: 'PPT_STEP:pgm:next',
      label: '簡報下一動 (PGM)',
      phrase: '下一頁',
      normalizedPhrase: '下一頁',
      commands: [{ cmd: 'PPT_STEP', params: { slot: 'pgm', dir: 'next' } }]
    }
  ];

  // 沒喊喚醒詞不可觸發
  const miss = matchVoiceMacro('下一頁', macros, { requireWakeWord: true });
  assert.equal(miss.matched, false);

  // 喊了喚醒詞 + 簡體/同音誤差，精準命中
  const hit1 = matchVoiceMacro('导播，切花面', macros, { requireWakeWord: true });
  assert.equal(hit1.matched, true);
  assert.equal(hit1.macro.actionKey, 'DECK_CUT');

  const hit2 = matchVoiceMacro('壹舞台 下一夜', macros, { requireWakeWord: true });
  assert.equal(hit2.matched, true);
  assert.equal(hit2.macro.actionKey, 'PPT_STEP:pgm:next');
});

test('VoiceMacroStore: 同一個動作永遠只保留最新錄的那一筆（覆蓋重錄）', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-voice-'));
  try {
    const store = createVoiceMacroStore(tmpDir);
    const wav1 = Buffer.from('RIFF_DUMMY_1');
    const wav2 = Buffer.from('RIFF_DUMMY_2');

    store.upsertMacro({
      commands: [{ cmd: 'DECK_CUT', params: { transitionMs: 180 } }],
      phrase: '切畫面',
      wavBuffer: wav1
    });

    assert.equal(store.getSnapshot().macros.length, 1);
    assert.equal(store.getSnapshot().macros[0].phrase, '切畫面');

    // 同動作重錄新口令，覆蓋舊的一筆
    store.upsertMacro({
      commands: [{ cmd: 'DECK_CUT', params: { transitionMs: 180 } }],
      phrase: '切換播出',
      wavBuffer: wav2
    });

    const snap = store.getSnapshot();
    assert.equal(snap.macros.length, 1);
    assert.equal(snap.macros[0].phrase, '切換播出');
    assert.equal(getActionKey({ cmd: 'DECK_CUT', params: {} }), 'DECK_CUT');

    const audioPath = store.getAudioPath('DECK_CUT');
    assert.ok(audioPath && fs.existsSync(audioPath));
    assert.equal(fs.readFileSync(audioPath).toString(), 'RIFF_DUMMY_2');

    // 刪除一併清掉 wav
    assert.equal(store.removeMacro('DECK_CUT'), true);
    assert.equal(store.getSnapshot().macros.length, 0);
    assert.equal(fs.existsSync(audioPath), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

import { createStageStore } from '../src/core/stage-store.mjs';
import { createAiControlServer } from '../src/ai/ai-control-server.mjs';
import { createVoiceSttService } from '../src/ai/voice-stt-service.mjs';

test('VoiceRoutes + Offline STT: 完整錄音存檔 -> 喚醒詞識別 -> CommandBus 派發閉環', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-voice-e2e-'));
  const modelsDir = path.resolve(import.meta.dirname, '..', 'models');
  const sampleWav = path.join(modelsDir, 'sherpa-onnx-paraformer-zh-small-2024-03-09', 'test_wavs', '8k.wav');

  const store = createStageStore();
  const voiceStore = createVoiceMacroStore(tmpDir);
  const voiceStt = createVoiceSttService({ modelsDir });
  const server = createAiControlServer({
    store,
    voiceStore,
    voiceStt,
    port: 0
  });

  try {
    const bound = await server.listen();
    const base = `http://127.0.0.1:${bound.port}`;

    // 1. 若本機模型存在，驗證真實 WAV 離線辨識存檔
    if (voiceStt.isAvailable() && fs.existsSync(sampleWav)) {
      const wavB64 = fs.readFileSync(sampleWav).toString('base64');
      const recRes = await fetch(`${base}/api/voice/record`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commands: [{ cmd: 'DECK_BLACKOUT', active: true }],
          audioBase64: wavB64
        })
      });
      const recData = await recRes.json();
      assert.equal(recRes.status, 200);
      assert.equal(recData.ok, true);
      assert.ok(recData.sttText.includes('金融'));

      // 試聽端點回傳 200 audio/wav
      const audioRes = await fetch(`${base}/api/voice/audio?key=${encodeURIComponent(recData.macro.actionKey)}`);
      assert.equal(audioRes.status, 200);
      assert.equal(audioRes.headers.get('content-type'), 'audio/wav');
    }

    // 2. 同動作覆蓋重錄新口令
    const rec2 = await fetch(`${base}/api/voice/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commands: [{ cmd: 'DECK_BLACKOUT', active: true }],
        phrase: '黑屏救場',
        audioBase64: Buffer.from('RIFF_FAKE_WAV').toString('base64')
      })
    });
    const rec2Data = await rec2.json();
    assert.equal(rec2Data.ok, true);

    const listRes = await fetch(`${base}/api/voice/macros`);
    const listData = await listRes.json();
    assert.equal(listData.macros.length, 1);
    assert.equal(listData.macros[0].phrase, '黑屏救場');

    // 3. 沒喊喚醒詞不應觸發黑屏
    const noWakeRes = await fetch(`${base}/api/voice/recognize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '黑屏救場' })
    });
    const noWakeData = await noWakeRes.json();
    assert.equal(noWakeData.matched, false);
    assert.equal(store.getState().blackout, false);

    // 4. 喊喚醒詞「壹舞台 黑屏救場」立即觸發黑屏！
    const wakeRes = await fetch(`${base}/api/voice/recognize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '壹舞台，黑屏救場' })
    });
    const wakeData = await wakeRes.json();
    assert.equal(wakeData.matched, true);
    assert.equal(wakeData.ok, true);
    assert.equal(store.getState().blackout, true);
  } finally {
    await server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

import { toTaiwanFuzzyPinyin } from '../src/core/voice-phonetics.mjs';

test('VoicePhonetics: 台灣口音平翹舌、前後鼻音與完全同音異字容錯', () => {
  const macros = [
    {
      actionKey: 'DECK_CUT',
      label: '切換現場畫面 (CUT)',
      phrase: '切',
      normalizedPhrase: '切',
      commands: [{ cmd: 'DECK_CUT' }]
    },
    {
      actionKey: 'DECK_BLACKOUT:true',
      label: '開啟黑屏救場',
      phrase: '黑屏',
      normalizedPhrase: '黑屏',
      commands: [{ cmd: 'DECK_BLACKOUT', active: true }]
    },
    {
      actionKey: 'PPT_STEP:pgm:next',
      label: '簡報下一動',
      phrase: '下一頁',
      normalizedPhrase: '下一頁',
      commands: [{ cmd: 'PPT_STEP', slot: 'pgm', dir: 'next' }]
    }
  ];

  // 同音異字：且 -> 切
  const m1 = matchVoiceMacro('且', macros, {
    requireWakeWord: false,
    toPhonetic: toTaiwanFuzzyPinyin
  });
  assert.equal(m1.matched, true);
  assert.equal(m1.macro.actionKey, 'DECK_CUT');

  // 前後鼻音容錯 (ing -> in)：嘿品 -> 黑屏
  const m2 = matchVoiceMacro('嘿品', macros, {
    requireWakeWord: false,
    toPhonetic: toTaiwanFuzzyPinyin
  });
  assert.equal(m2.matched, true);
  assert.equal(m2.macro.actionKey, 'DECK_BLACKOUT:true');

  // 口語夾雜前後贅字 + 同音異字：那個夏衣夜 -> 下一頁
  const m3 = matchVoiceMacro('那個夏衣夜', macros, {
    requireWakeWord: false,
    toPhonetic: toTaiwanFuzzyPinyin
  });
  assert.equal(m3.matched, true);
  assert.equal(m3.macro.actionKey, 'PPT_STEP:pgm:next');
});

test('VoiceAlias: 已錄指令後方補錄同義辨識字詞、命中與單筆刪除', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-alias-'));
  const store = createStageStore();
  const voiceStore = createVoiceMacroStore(tmpDir);
  const voiceStt = createVoiceSttService({ modelsDir: path.resolve(import.meta.dirname, '..', 'models') });
  const server = createAiControlServer({ store, voiceStore, voiceStt, port: 0 });

  try {
    const bound = await server.listen();
    const base = `http://127.0.0.1:${bound.port}`;

    // 1. 先錄主指令「切畫面」-> DECK_CUT
    await fetch(`${base}/api/voice/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commands: [{ cmd: 'DECK_CUT' }],
        phrase: '切畫面',
        audioBase64: Buffer.from('RIFF_FAKE').toString('base64')
      })
    });

    // 2. 補錄兩個模型可能辨識出的不同字詞
    const a1 = await fetch(`${base}/api/voice/alias`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actionKey: 'DECK_CUT', phrase: '下一幕' })
    });
    const d1 = await a1.json();
    assert.equal(d1.ok, true);
    assert.deepEqual(d1.macro.aliases, ['下一幕']);

    const a2 = await fetch(`${base}/api/voice/alias`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actionKey: 'DECK_CUT', phrase: '換過去' })
    });
    const d2 = await a2.json();
    assert.deepEqual(d2.macro.aliases, ['下一幕', '換過去']);

    // 3. 喊出補錄的同義詞「壹舞台 換過去」，成功觸發 DECK_CUT
    const recRes = await fetch(`${base}/api/voice/recognize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '壹舞台 換過去' })
    });
    const recData = await recRes.json();
    assert.equal(recData.matched, true);
    assert.equal(recData.macro.actionKey, 'DECK_CUT');

    // 4. 刪除單一同義詞「下一幕」
    const delRes = await fetch(`${base}/api/voice/alias/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actionKey: 'DECK_CUT', alias: '下一幕' })
    });
    const delData = await delRes.json();
    assert.equal(delData.deleted, true);
    assert.deepEqual(delData.macros[0].aliases, ['換過去']);
  } finally {
    await server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('VoiceMisses: 未命中自動進入最近清單 -> 即時/清單綁定為同義詞或新主口令 -> 立即命中', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-misses-'));
  const store = createStageStore();
  const voiceStore = createVoiceMacroStore(tmpDir);
  const voiceStt = createVoiceSttService({ modelsDir: path.resolve(import.meta.dirname, '..', 'models') });
  const server = createAiControlServer({ store, voiceStore, voiceStt, port: 0 });

  try {
    const bound = await server.listen();
    const base = `http://127.0.0.1:${bound.port}`;

    // 1. 先錄一個動作 DECK_CUT
    await fetch(`${base}/api/voice/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commands: [{ cmd: 'DECK_CUT' }],
        phrase: '切畫面',
        audioBase64: Buffer.from('RIFF_FAKE').toString('base64')
      })
    });

    // 2. 辨識到沒收錄的字「換下一個」（有喊喚醒詞）
    const missRes = await fetch(`${base}/api/voice/recognize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '壹舞台 換下一個' })
    });
    const missData = await missRes.json();
    assert.equal(missData.matched, false);
    assert.equal(missData.heard, '換下一個');
    assert.equal(missData.recentMisses.length, 1);
    assert.equal(missData.recentMisses[0].phrase, '換下一個');

    // 3. 透過 learn-miss 綁定給已存在的 DECK_CUT（自動變成同義詞並從未命中清單移除）
    const learn1 = await fetch(`${base}/api/voice/learn-miss`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phrase: '換下一個',
        commands: [{ cmd: 'DECK_CUT' }]
      })
    });
    const l1Data = await learn1.json();
    assert.equal(l1Data.ok, true);
    assert.equal(l1Data.addedAsAlias, true);
    assert.equal(l1Data.recentMisses.length, 0);

    // 4. 再辨識一次「壹舞台 換下一個」，這次直接命中 DECK_CUT！
    const hitRes = await fetch(`${base}/api/voice/recognize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '壹舞台 換下一個' })
    });
    const hitData = await hitRes.json();
    assert.equal(hitData.matched, true);
    assert.equal(hitData.macro.actionKey, 'DECK_CUT');

    // 5. 若目標動作尚未錄過主口令（例如 DECK_BLACKOUT），learn-miss 直接建立為主口令
    const learn2 = await fetch(`${base}/api/voice/learn-miss`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phrase: '關燈黑屏',
        commands: [{ cmd: 'DECK_BLACKOUT', active: true }]
      })
    });
    const l2Data = await learn2.json();
    assert.equal(l2Data.ok, true);
    assert.equal(l2Data.addedAsAlias, false);
    assert.equal(l2Data.macros.length, 2);
  } finally {
    await server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('VoiceWakeRecord & CtrlBypass: 引導詞補錄/刪除/拼音容錯 ＋ Ctrl 直通免引導詞', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-wake-ctrl-'));
  const store = createStageStore();
  const voiceStore = createVoiceMacroStore(tmpDir);
  const voiceStt = createVoiceSttService({ modelsDir: path.resolve(import.meta.dirname, '..', 'models') });
  const server = createAiControlServer({ store, voiceStore, voiceStt, port: 0 });

  try {
    const bound = await server.listen();
    const base = `http://127.0.0.1:${bound.port}`;

    // 1. 錄動作「切畫面」-> DECK_CUT
    await fetch(`${base}/api/voice/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commands: [{ cmd: 'DECK_CUT' }],
        phrase: '切畫面',
        audioBase64: Buffer.from('RIFF_FAKE').toString('base64')
      })
    });

    // 2. 補錄引導詞「到波」(「導播」同音字) 並驗證刪除
    const wRec = await fetch(`${base}/api/voice/wake/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phrase: '一無台' })
    });
    const wData = await wRec.json();
    assert.equal(wData.ok, true);
    assert.ok(wData.wakeWords.includes('一無台'));

    // 3. 喊出同音引導詞「到波 切畫面」-> 靠拼音前綴切分命中 DECK_CUT
    const phonWake = await fetch(`${base}/api/voice/recognize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '到波切畫面' })
    });
    const pData = await phonWake.json();
    assert.equal(pData.matched, true);
    assert.equal(pData.macro.actionKey, 'DECK_CUT');

    // 4. 現場沒喊引導詞、也沒按 Ctrl -> 必須擋掉不可執行
    const noCtrl = await fetch(`${base}/api/voice/recognize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '切畫面', bypassWakeWord: false })
    });
    assert.equal((await noCtrl.json()).matched, false);

    // 5. 按住 Ctrl (bypassWakeWord: true) -> 免引導詞直接命中執行！
    const withCtrl = await fetch(`${base}/api/voice/recognize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '切畫面', bypassWakeWord: true })
    });
    const cData = await withCtrl.json();
    assert.equal(cData.matched, true);
    assert.equal(cData.macro.actionKey, 'DECK_CUT');

    // 6. 刪除補錄的引導詞
    const wDel = await fetch(`${base}/api/voice/wake/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wakeWord: '一無台' })
    });
    const delData = await wDel.json();
    assert.equal(delData.deleted, true);
    assert.equal(delData.wakeWords.includes('一無台'), false);
  } finally {
    await server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('VoiceSensitivity: 收音靈敏度持久化與邊界夾持 (10~95)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-sens-'));
  const store = createStageStore();
  const voiceStore = createVoiceMacroStore(tmpDir);
  const voiceStt = createVoiceSttService({ modelsDir: path.resolve(import.meta.dirname, '..', 'models') });
  const server = createAiControlServer({ store, voiceStore, voiceStt, port: 0 });

  try {
    const bound = await server.listen();
    const base = `http://127.0.0.1:${bound.port}`;

    const init = await (await fetch(`${base}/api/voice/macros`)).json();
    assert.equal(init.sensitivity, 55);

    const up = await (await fetch(`${base}/api/voice/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sensitivity: 25 })
    })).json();
    assert.equal(up.sensitivity, 25);

    // 邊界夾持測試
    const clampHigh = await (await fetch(`${base}/api/voice/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sensitivity: 999 })
    })).json();
    assert.equal(clampHigh.sensitivity, 95);
  } finally {
    await server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('AiSchema & VOICE_CONTROL: AI 自描述說明書揭露語音端點且可透過 CommandBus 同步控制', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-ai-voice-'));
  const voiceStore = createVoiceMacroStore(tmpDir);
  const store = createStageStore({
    onEffect: async (eff) => {
      if (eff.type === 'VOICE_SYNC_SETTINGS' && eff.voice) {
        voiceStore.updateSettings({
          requireWakeWord: eff.voice.requireWakeWord,
          sensitivity: eff.voice.sensitivity,
          wakeWords: eff.voice.wakeWords
        });
      }
    }
  });
  const voiceStt = createVoiceSttService({ modelsDir: path.resolve(import.meta.dirname, '..', 'models') });
  const server = createAiControlServer({ store, voiceStore, voiceStt, port: 0 });

  try {
    const bound = await server.listen();
    const base = `http://127.0.0.1:${bound.port}`;

    // 1. 檢查 Schema 自描述已包含語音端點與 VOICE_CONTROL 指令
    const schemaRes = await (await fetch(`${base}/api/ai/schema`)).json();
    assert.ok(schemaRes.schema.endpoints.voiceMacros);
    assert.ok(schemaRes.schema.endpoints.voiceRecord);
    assert.ok(schemaRes.schema.endpoints.voiceSettings);
    assert.ok(schemaRes.schema.commands.VOICE_CONTROL);

    // 2. AI 透過 /api/ai/dispatch 下令開啟監聽並調整靈敏度為 35
    const dispRes = await (await fetch(`${base}/api/ai/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cmd: 'VOICE_CONTROL',
        listening: true,
        sensitivity: 35,
        requireWakeWord: true
      })
    })).json();
    assert.equal(dispRes.ok, true);

    // 3. /api/ai/state 與 /api/voice/macros 雙向同步一致
    const stRes = await (await fetch(`${base}/api/ai/state`)).json();
    assert.equal(stRes.state.voice.listening, true);
    assert.equal(stRes.state.voice.sensitivity, 35);

    const vRes = await (await fetch(`${base}/api/voice/macros`)).json();
    assert.equal(vRes.sensitivity, 35);
  } finally {
    await server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('RemoteAuthGuard: 本機直連免 Token、代理/遠端必須帶 Bearer Token 才放行', async () => {
  const store = createStageStore();
  const server = createAiControlServer({
    store,
    aiToken: 'secret-test-token-123',
    port: 0
  });

  try {
    const bound = await server.listen();
    const base = `http://127.0.0.1:${bound.port}`;

    // 1. 本機直連免 Token -> 200
    const localRes = await fetch(`${base}/api/ai/state`);
    assert.equal(localRes.status, 200);

    // 2. 模擬 Tailscale Funnel 代理且未帶 Token -> 401
    const noTokRes = await fetch(`${base}/api/ai/state`, {
      headers: { 'x-forwarded-for': '203.0.113.5' }
    });
    assert.equal(noTokRes.status, 401);

    // 3. 帶錯 Token -> 401
    const badTokRes = await fetch(`${base}/api/ai/state`, {
      headers: { 'x-forwarded-for': '203.0.113.5', authorization: 'Bearer wrong' }
    });
    assert.equal(badTokRes.status, 401);

    // 4. 帶正確 Bearer Token -> 200
    const okRes = await fetch(`${base}/api/ai/state`, {
      headers: { 'x-forwarded-for': '203.0.113.5', authorization: 'Bearer secret-test-token-123' }
    });
    assert.equal(okRes.status, 200);
  } finally {
    await server.close();
  }
});

import { parseFunnelStatusJson } from '../src/ai/funnel-controller.mjs';

test('FunnelController: 狀態解析與 /api/ai/funnel 僅限本機操作 (遠端 403)', async () => {
  const parsedOn = parseFunnelStatusJson({
    AllowFunnel: { 'cynbst.tailc229b2.ts.net:443': true },
    Web: { 'cynbst.tailc229b2.ts.net:443': { Handlers: { '/': { Proxy: 'http://127.0.0.1:8892' } } } }
  }, 8892);
  assert.equal(parsedOn.enabled, true);
  assert.equal(parsedOn.url, 'https://cynbst.tailc229b2.ts.net');

  const parsedOff = parseFunnelStatusJson({}, 8892);
  assert.equal(parsedOff.enabled, false);

  const store = createStageStore();
  const server = createAiControlServer({ store, aiToken: 'tok-123', port: 0 });
  try {
    const bound = await server.listen();
    const base = `http://127.0.0.1:${bound.port}`;
    const remoteAttempt = await fetch(`${base}/api/ai/funnel`, {
      headers: { 'x-forwarded-for': '203.0.113.9', authorization: 'Bearer tok-123' }
    });
    assert.equal(remoteAttempt.status, 403);
  } finally {
    await server.close();
  }
});

test('StageWindow & BehindConsolePark: 單螢幕舞台開關與 PPT 躲藏主控台座標不探出', async () => {
  const seenEffects = [];
  const store = createStageStore({
    onEffect: async (eff) => {
      seenEffects.push(eff);
      if (eff.type === 'STAGE_WINDOW_SET') return eff.visible;
      return null;
    }
  });
  assert.equal(store.getState().stageWindow.visible, false);

  const onRes = await store.dispatch({ cmd: 'STAGE_WINDOW', visible: true });
  assert.equal(onRes.ok, true);
  assert.equal(onRes.state.stageWindow.visible, true);

  const togRes = await store.dispatch({ cmd: 'STAGE_WINDOW' });
  assert.equal(togRes.ok, true);
  assert.equal(togRes.state.stageWindow.visible, false);
  assert.equal(seenEffects.filter((e) => e.type === 'STAGE_WINDOW_SET').length, 2);

  const primary = { id: 1, bounds: { x: 0, y: 0, width: 1536, height: 864 }, scaleFactor: 1.25 };
  const displays = [
    primary,
    { id: 2, bounds: { x: -1920, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 },
    { id: 3, bounds: { x: 1920, y: 0, width: 800, height: 600 }, scaleFactor: 1 }
  ];
  const park = computeHiddenCornerParkBounds(displays, primary, 1280, 720);
  // 主螢幕物理像素為 1920x1080，停泊於右下角 3x3 px (1917, 1077)，完全避開主控台滑鼠區且不穿幫至第 2/3 螢幕
  assert.deepEqual(park, { x: 1917, y: 1077, width: 1280, height: 720 });
});

test('Rundown: 副檔名自動判斷、拖曳排序、純音檔放音、清空與 rundown.json 持久化', async () => {
  assert.equal(inferCueTypeFromPath('D:\\a\\課表.pptm'), 'ppt');
  assert.equal(inferCueTypeFromPath('D:\\a\\講義.pdf'), 'pdf');
  assert.equal(inferCueTypeFromPath('D:\\a\\講記.docx'), 'word');
  assert.equal(inferCueTypeFromPath('D:\\a\\海報.PNG'), 'image');
  assert.equal(inferCueTypeFromPath('D:\\a\\讚頌.mp3'), 'audio');
  assert.equal(inferCueTypeFromPath('D:\\a\\影片.mp4'), 'video');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onestage-rundown-'));
  try {
    const lib = createLibraryStore({ dataDir: tmpDir });
    const store1 = createStageStore({
      initialRundown: lib.loadRundown(),
      onEffect: async (eff) => {
        if (eff.type === 'RUNDOWN_PERSIST') lib.saveRundown(eff.rundown);
        return null;
      }
    });

    await store1.dispatch({ cmd: 'RUNDOWN_ADD', type: 'ppt', title: '一號簡報', source: 'C:\\1.pptx' });
    await store1.dispatch({ cmd: 'RUNDOWN_ADD', type: 'audio', title: '二號讚頌', source: 'C:\\2.mp3' });
    await store1.dispatch({ cmd: 'RUNDOWN_ADD', type: 'pdf', title: '三號講義', source: 'C:\\3.pdf' });

    const r1 = store1.getState().rundown;
    assert.deepEqual(r1.map((c) => c.title), ['一號簡報', '二號讚頌', '三號講義']);

    // 拖曳「三號講義」到第 0 個位置
    const reorderRes = await store1.dispatch({ cmd: 'RUNDOWN_REORDER', cueId: r1[2].id, toIndex: 0 });
    assert.equal(reorderRes.ok, true);

    // 純音檔直接背景放音，不改 PVW/PGM
    const playAudio = await store1.dispatch({ cmd: 'BG_AUDIO_PLAY', cueId: r1[1].id });
    assert.equal(playAudio.ok, true);
    assert.equal(playAudio.state.bgAudio.playing, true);
    assert.equal(playAudio.state.bgAudio.title, '二號讚頌');

    // 模擬重開載入 rundown.json
    const store2 = createStageStore({ initialRundown: lib.loadRundown() });
    assert.deepEqual(store2.getState().rundown.map((c) => c.title), ['三號講義', '一號簡報', '二號讚頌']);

    // 清空流程並確認持久化為空
    const clearRes = await store1.dispatch({ cmd: 'RUNDOWN_CLEAR' });
    assert.equal(clearRes.ok, true);
    assert.equal(lib.loadRundown().length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('MonitorInteract: PPT_CLICK 比例座標點擊、LASER_SET 虛擬雷射筆與影片時間格式化', async () => {
  assert.equal(clampUnit(-0.5), 0);
  assert.equal(clampUnit(1.8), 1);
  assert.equal(formatMediaTime(83), '01:23');
  assert.equal(formatMediaTime(3665), '1:01:05');

  const clickCalls = [];
  const store = createStageStore({
    onEffect: async (eff) => {
      if (eff.type === 'PPT_OPEN') return { hwnd: 1234, mediaSourceId: 'window:1234:0', slideIndex: 1, slideCount: 5, clickIndex: 0, clickCount: 2 };
      if (eff.type === 'PPT_CLICK') {
        clickCalls.push(eff);
        return { slideIndex: 2, slideCount: 5, clickIndex: 1, clickCount: 2 };
      }
      return null;
    }
  });

  const added = await store.dispatch({ cmd: 'RUNDOWN_ADD', type: 'ppt', title: '互動簡報', source: 'C:\\demo.pptx' });
  await store.dispatch({ cmd: 'DECK_LOAD_SLOT', slot: 'pgm', cueId: added.result.cue.id });

  const clickRes = await store.dispatch({ cmd: 'PPT_CLICK', slot: 'pgm', x: 0.25, y: 0.75 });
  assert.equal(clickRes.ok, true);
  assert.equal(clickCalls.length, 1);
  assert.equal(clickCalls[0].x, 0.25);
  assert.equal(clickCalls[0].y, 0.75);
  assert.equal(clickRes.state.pgm.slideIndex, 2);

  const laserOn = await store.dispatch({ cmd: 'LASER_SET', enabled: true, active: true, x: 0.4, y: 0.6 });
  assert.equal(laserOn.ok, true);
  assert.deepEqual(laserOn.state.laser, { enabled: true, active: true, x: 0.4, y: 0.6 });

  const laserOff = await store.dispatch({ cmd: 'LASER_SET', enabled: false });
  assert.equal(laserOff.ok, true);
  assert.equal(laserOff.state.laser.enabled, false);
  assert.equal(laserOff.state.laser.active, false);
});

test('WebDeckDualSlot: 雙槽 webA/webB 分配、PVW 靜音、CUT 零重載切換與 WEB_INTERACT 點擊/滾輪', async () => {
  const events = [];
  const store = createStageStore({
    onEffect: async (eff) => {
      events.push(eff);
      if (eff.type === 'WEB_OPEN') {
        return { hwnd: eff.deckKey === 'webA' ? 5001 : 5002, mediaSourceId: `window:${eff.deckKey}:0`, zoomFactor: eff.zoomFactor };
      }
      return null;
    }
  });

  const c1 = await store.dispatch({ cmd: 'RUNDOWN_ADD', type: 'web', title: '手抄稿', source: 'https://amrtf.org/1' });
  const c2 = await store.dispatch({ cmd: 'RUNDOWN_ADD', type: 'web', title: '廣論播放', source: 'https://lamrimlink.com/2' });

  // 載入第一筆到 PVW -> 應分配 webA 且 muted = true
  await store.dispatch({ cmd: 'DECK_LOAD_SLOT', slot: 'pvw', cueId: c1.result.cue.id });
  assert.equal(store.getState().pvw.webDeckKey, 'webA');
  assert.equal(events.find((e) => e.type === 'WEB_OPEN').muted, true);

  // 載入第二筆到 PGM -> 應自動分配另一個槽位 webB 且 muted = false
  await store.dispatch({ cmd: 'DECK_LOAD_SLOT', slot: 'pgm', cueId: c2.result.cue.id });
  assert.equal(store.getState().pgm.webDeckKey, 'webB');
  const openEvents = events.filter((e) => e.type === 'WEB_OPEN');
  assert.equal(openEvents[1].muted, false);

  // 測試 WEB_INTERACT click 與 wheel
  const clickRes = await store.dispatch({ cmd: 'WEB_INTERACT', slot: 'pvw', action: 'click', x: 0.3, y: 0.4 });
  assert.equal(clickRes.ok, true);
  const wheelRes = await store.dispatch({ cmd: 'WEB_INTERACT', slot: 'pgm', action: 'wheel', x: 0.5, y: 0.5, deltaY: 120 });
  assert.equal(wheelRes.ok, true);

  // CUT 無縫對調 webA / webB，且不重新觸發 WEB_OPEN
  const openCountBeforeCut = events.filter((e) => e.type === 'WEB_OPEN').length;
  await store.dispatch({ cmd: 'DECK_CUT' });
  assert.equal(store.getState().pgm.webDeckKey, 'webA');
  assert.equal(store.getState().pvw.webDeckKey, 'webB');
  assert.equal(events.filter((e) => e.type === 'WEB_OPEN').length, openCountBeforeCut);
});
