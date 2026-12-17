/**
 * OneStage (壹舞台) — 語音動作錄製、即時未命中綁定與喚醒詞控場引擎 (< 400 lines)
 * - 狀態機：待機 -> 🔴 錄製中 -> 🔴 收音中(0.75s靜音截斷) -> 🟢 成功 / 🔴 失敗 (2s) -> 🟢 錄製中 (續錄)
 * - 雙合一未命中學習：頂部即時「➕ 綁定」快選鈕 ＋ 清單內最近 10 筆未命中批次歸檔
 */

import { describeActionLabel } from '/core/voice-macro-logic.mjs';
import { captureUtteranceWav, startContinuousVad, sensitivityToRmsThreshold } from './voice-audio-capture.js';
import { renderVoiceMacroDialog, bindWakeRecordButton } from './console-voice-dialog.js';

export function createConsoleVoiceUi({ getAiPort, setStatusBanner }) {
  const btnRecord = document.getElementById('btn-voice-record');
  const chkSafe = document.getElementById('chk-voice-safe');
  const btnListen = document.getElementById('btn-voice-listen');
  const btnLearn = document.getElementById('btn-voice-learn');
  const btnList = document.getElementById('btn-voice-list');
  const voiceDialog = document.getElementById('voice-macro-dialog');
  const btnCloseDialog = document.getElementById('btn-voice-dlg-close');
  const voiceListEl = document.getElementById('voice-macro-list');
  const voiceMissEl = document.getElementById('voice-miss-section');
  const wakeChipsEl = document.getElementById('voice-wake-chips');
  const chkWake = document.getElementById('chk-voice-wake');
  const inpWakeWords = document.getElementById('inp-voice-wakewords');
  const btnWakeRec = document.getElementById('btn-voice-wake-rec');
  const btnSaveWake = document.getElementById('btn-voice-wake-save');
  const rngSens = document.getElementById('rng-voice-sens');
  const lblSens = document.getElementById('lbl-voice-sens');
  const vuFill = document.getElementById('voice-vu-fill');
  const vuGate = document.getElementById('voice-vu-gate');

  let recordPhase = 'idle';
  let feedbackTimer = null;
  let activeAbort = null;
  let isListening = false;
  let vadControl = null;
  let ctrlHeld = false;
  let lastMissPhrase = '';
  let learnArmed = false;
  let learnHideTimer = null;
  let cachedSnapshot = { requireWakeWord: true, wakeWords: ['壹舞台', '一舞台', '導播'], sensitivity: 55, recentMisses: [], macros: [] };

  const apiBase = () => `http://127.0.0.1:${getAiPort()}`;

  function renderSensitivityUi(sens) {
    const val = Math.max(10, Math.min(95, Number(sens) || 55));
    if (rngSens) rngSens.value = String(val);
    if (lblSens) lblSens.textContent = String(val);
    if (vuGate) {
      const th = sensitivityToRmsThreshold(val);
      const pct = Math.min(98, Math.max(4, Math.round((th / 0.30) * 100)));
      vuGate.style.left = `${pct}%`;
    }
  }

  function showLearnCandidate(phrase) {
    if (!btnLearn || !phrase) return;
    lastMissPhrase = phrase;
    learnArmed = false;
    btnLearn.classList.remove('is-armed');
    btnLearn.textContent = `➕ 綁定「${phrase}」`;
    btnLearn.hidden = false;
    if (learnHideTimer) clearTimeout(learnHideTimer);
    learnHideTimer = setTimeout(() => {
      if (!learnArmed) btnLearn.hidden = true;
    }, 15000);
  }

  const PHASE_BTN_MAP = {
    idle: ['', '🎙️ 錄動作'],
    'armed-red': ['voice-red', '🔴 錄製中'],
    'recording-audio': ['voice-red', '🔴 收音中...'],
    'armed-green': ['voice-green', '🟢 錄製中'],
    'feedback-ok': ['voice-green', '✅ 錄製成功'],
    'feedback-err': ['voice-red', '❌ 錄製失敗']
  };

  function renderRecordButton(customText) {
    btnRecord.classList.remove('voice-red', 'voice-green');
    const [cls, text] = PHASE_BTN_MAP[recordPhase] || PHASE_BTN_MAP.idle;
    if (cls) btnRecord.classList.add(cls);
    btnRecord.textContent = customText || text;
  }

  function exitRecordMode() {
    if (feedbackTimer) {
      clearTimeout(feedbackTimer);
      feedbackTimer = null;
    }
    if (activeAbort) {
      activeAbort.abort();
      activeAbort = null;
    }
    recordPhase = 'idle';
    renderRecordButton();
    setStatusBanner('已結束語音動作錄製');
  }

  function showTwoSecFeedback(ok, detailMsg) {
    if (feedbackTimer) clearTimeout(feedbackTimer);
    recordPhase = ok ? 'feedback-ok' : 'feedback-err';
    renderRecordButton(ok ? '✅ 錄製成功' : '❌ 錄製失敗');
    setStatusBanner(detailMsg);

    feedbackTimer = setTimeout(() => {
      feedbackTimer = null;
      if (recordPhase === 'feedback-ok' || recordPhase === 'feedback-err') {
        recordPhase = 'armed-green';
        renderRecordButton();
        setStatusBanner('🟢 錄製中：請按下一顆動作按鈕（再按一次結束）');
      }
    }, 2000);
  }

  async function handleInterceptedCommand(cmdObj) {
    const safeOnly = Boolean(chkSafe?.checked);
    const label = describeActionLabel(cmdObj);

    if (learnArmed && lastMissPhrase) {
      learnArmed = false;
      btnLearn.classList.remove('is-armed');
      try {
        const resp = await fetch(`${apiBase()}/api/voice/learn-miss`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phrase: lastMissPhrase,
            commands: [{ ...cmdObj }],
            label
          })
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) throw new Error(data.error || '綁定失敗');
        btnLearn.textContent = '✅ 已綁定';
        setStatusBanner(`✅ 已將「${lastMissPhrase}」綁定至「${label}」`);
        await refreshMacros();
        setTimeout(() => { btnLearn.hidden = true; }, 1400);
      } catch (err) {
        btnLearn.textContent = '❌ 綁定失敗';
        setStatusBanner(`❌ 綁定失敗：${err.message}`);
        setTimeout(() => { btnLearn.hidden = true; }, 1600);
      }
      return { intercepted: true, safeOnly };
    }

    if (recordPhase !== 'armed-red' && recordPhase !== 'armed-green') {
      return { intercepted: false };
    }

    recordPhase = 'recording-audio';
    renderRecordButton('🔴 請說話...');
    setStatusBanner(`🔴 已鎖定動作「${label}」，請說口令（講完停 0.75 秒自動存檔）`);

    activeAbort = new AbortController();
    try {
      const audioBase64 = await captureUtteranceWav({
        silenceMs: 750,
        maxMs: 6000,
        waitSpeechMs: 5000,
        signal: activeAbort.signal
      });
      activeAbort = null;

      const resp = await fetch(`${apiBase()}/api/voice/record`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commands: [{ ...cmdObj }],
          label,
          audioBase64
        })
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || '存檔失敗');
      }

      await refreshMacros();
      showTwoSecFeedback(true, `✅ 已綁定「${data.sttText}」→ ${label}`);
    } catch (err) {
      activeAbort = null;
      if (recordPhase === 'idle') return { intercepted: true, safeOnly };
      showTwoSecFeedback(false, `❌ 錄製失敗：${err.message}`);
    }

    return { intercepted: true, safeOnly };
  }

  async function startWakeListening() {
    if (isListening) return;
    try {
      vadControl = await startContinuousVad({
        sensitivity: cachedSnapshot.sensitivity ?? 55,
        shouldCapture: () => isListening && recordPhase === 'idle' && !learnArmed,
        onLevel: (rms, th) => {
          if (!vuFill) return;
          const pct = Math.min(100, Math.round((rms / 0.30) * 100));
          vuFill.style.width = `${pct}%`;
          vuFill.classList.toggle('is-active', rms >= th);
        },
        onUtterance: async (audioBase64, meta = {}) => {
          const bypassWakeWord = Boolean(meta.bypassWakeWord || ctrlHeld);
          const resp = await fetch(`${apiBase()}/api/voice/recognize`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64, bypassWakeWord })
          });
          const data = await resp.json();
          if (data.matched) {
            if (btnLearn && !learnArmed) btnLearn.hidden = true;
            const prefix = bypassWakeWord ? '⌨️ Ctrl直通' : '🗣️ 語音執行';
            setStatusBanner(`${prefix}「${data.sttText}」→ ${data.macro?.label}`);
          } else if (data.sttText) {
            const candidate = data.heard || data.sttText;
            showLearnCandidate(candidate);
            setStatusBanner(`🗣️ 聽到「${data.sttText}」(${data.reason || '未觸發'}) — 可點右上「➕ 綁定」`);
            await refreshMacros();
          }
        }
      });
      isListening = true;
      btnListen.classList.add('btn-active-green');
      btnListen.textContent = '🗣️ 監聽中';
      setStatusBanner('🗣️ 監聽已啟動：請喊引導詞＋指令，或按住 Ctrl 鍵直接說指令');
    } catch (err) {
      setStatusBanner(`❌ 無法開啟麥克風：${err.message}`);
    }
  }

  function stopWakeListening() {
    isListening = false;
    ctrlHeld = false;
    vadControl?.stop?.();
    vadControl = null;
    if (vuFill) {
      vuFill.style.width = '0%';
      vuFill.classList.remove('is-active');
    }
    btnListen.classList.remove('btn-active-green');
    btnListen.textContent = '🗣️ 語音控場';
  }

  async function refreshMacros() {
    try {
      const resp = await fetch(`${apiBase()}/api/voice/macros`);
      const data = await resp.json();
      if (data.ok) {
        cachedSnapshot = data;
        const missCount = Array.isArray(data.recentMisses) ? data.recentMisses.length : 0;
        btnList.textContent = missCount > 0 ? `📋 (${data.macros.length}/${missCount}未)` : `📋 (${data.macros.length})`;
        if (chkWake) chkWake.checked = data.requireWakeWord !== false;
        if (inpWakeWords) inpWakeWords.value = (data.wakeWords || []).join(', ');
        renderSensitivityUi(data.sensitivity ?? 55);
        renderVoiceMacroDialog({
          apiBase,
          snapshot: cachedSnapshot,
          voiceListEl,
          voiceMissEl,
          wakeChipsEl,
          setStatusBanner,
          onRefresh: refreshMacros
        });
      }
    } catch {
      // ignore startup race
    }
  }

  btnRecord?.addEventListener('click', () => {
    if (recordPhase === 'idle') {
      recordPhase = 'armed-red';
      renderRecordButton();
      setStatusBanner('🔴 錄製中：請按一個要綁定的動作按鈕（同動作重錄將自動覆蓋）');
    } else {
      exitRecordMode();
    }
  });

  btnLearn?.addEventListener('click', () => {
    if (!lastMissPhrase) return;
    learnArmed = !learnArmed;
    btnLearn.classList.toggle('is-armed', learnArmed);
    if (learnArmed) {
      btnLearn.textContent = '🎯 請按目標動作';
      setStatusBanner(`🎯 請按一下要把「${lastMissPhrase}」綁定給哪個動作按鈕（再點一次取消）`);
    } else {
      btnLearn.textContent = `➕ 綁定「${lastMissPhrase}」`;
      setStatusBanner('已取消即時綁定');
    }
  });

  btnListen?.addEventListener('click', async () => {
    const next = !isListening;
    if (next) {
      await startWakeListening();
    } else {
      stopWakeListening();
      setStatusBanner('已關閉語音喚醒監聽');
    }
    window.onestage?.dispatch?.({ cmd: 'VOICE_CONTROL', listening: isListening }).catch(() => {});
  });

  btnList?.addEventListener('click', async () => {
    await refreshMacros();
    voiceDialog?.showModal();
  });

  btnCloseDialog?.addEventListener('click', () => voiceDialog?.close());

  bindWakeRecordButton({ btnWakeRec, apiBase, setStatusBanner, onRefresh: refreshMacros });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Control' && !e.repeat && isListening && recordPhase === 'idle' && !learnArmed) {
      ctrlHeld = true;
      btnListen.textContent = '⌨️ Ctrl 直通中';
      setStatusBanner('⌨️ 已按住 Ctrl：請直接說指令（免引導詞，放開立即執行）');
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'Control' && ctrlHeld) {
      vadControl?.flushNow?.({ bypassWakeWord: true });
      ctrlHeld = false;
      if (isListening) btnListen.textContent = '🗣️ 監聽中';
    }
  });

  window.addEventListener('blur', () => {
    if (ctrlHeld) {
      ctrlHeld = false;
      if (isListening) btnListen.textContent = '🗣️ 監聽中';
    }
  });

  rngSens?.addEventListener('input', () => {
    const val = Number(rngSens.value);
    renderSensitivityUi(val);
    vadControl?.setSensitivity?.(val);
  });

  rngSens?.addEventListener('change', async () => {
    const val = Number(rngSens.value);
    await fetch(`${apiBase()}/api/voice/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sensitivity: val })
    });
    setStatusBanner(`🎚️ 收音靈敏度已調整並儲存為 ${val}`);
  });

  btnSaveWake?.addEventListener('click', async () => {
    const wakeWords = String(inpWakeWords?.value || '')
      .split(/[,，、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    await fetch(`${apiBase()}/api/voice/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requireWakeWord: Boolean(chkWake?.checked),
        wakeWords
      })
    });
    await refreshMacros();
    setStatusBanner('✅ 已更新語音喚醒詞設定');
  });

  refreshMacros();

  function syncFromState(voiceState) {
    if (!voiceState || typeof voiceState !== 'object') return;
    if (typeof voiceState.sensitivity === 'number') {
      cachedSnapshot.sensitivity = voiceState.sensitivity;
      renderSensitivityUi(voiceState.sensitivity);
      vadControl?.setSensitivity?.(voiceState.sensitivity);
    }
    if (typeof voiceState.requireWakeWord === 'boolean') {
      cachedSnapshot.requireWakeWord = voiceState.requireWakeWord;
      if (chkWake) chkWake.checked = voiceState.requireWakeWord;
    }
    if (typeof voiceState.listening === 'boolean' && voiceState.listening !== isListening) {
      if (voiceState.listening) startWakeListening();
      else stopWakeListening();
    }
  }

  return {
    handleInterceptedCommand,
    syncFromState,
    refreshMacros,
    isRecordingMode: () => recordPhase !== 'idle' || learnArmed,
    getRecordPhase: () => recordPhase
  };
}
