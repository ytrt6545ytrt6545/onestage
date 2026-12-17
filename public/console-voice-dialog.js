/**
 * OneStage (壹舞台) — 語音清單與「最近未命中詞彙」歸檔 Dialog 渲染器 (< 400 lines)
 */

import { captureUtteranceWav } from './voice-audio-capture.js';

export function renderVoiceMacroDialog({
  apiBase,
  snapshot,
  voiceListEl,
  voiceMissEl,
  wakeChipsEl,
  setStatusBanner,
  onRefresh
}) {
  if (wakeChipsEl) {
    wakeChipsEl.innerHTML = '';
    for (const w of snapshot.wakeWords || []) {
      const chip = document.createElement('span');
      chip.className = 'voice-wake-chip';
      chip.textContent = w;
      const xBtn = document.createElement('button');
      xBtn.type = 'button';
      xBtn.className = 'voice-alias-del';
      xBtn.textContent = '×';
      xBtn.title = `移除引導詞「${w}」`;
      xBtn.addEventListener('click', async () => {
        await fetch(`${apiBase()}/api/voice/wake/delete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ wakeWord: w })
        });
        await onRefresh();
      });
      chip.appendChild(xBtn);
      wakeChipsEl.appendChild(chip);
    }
  }
  if (voiceMissEl) {
    voiceMissEl.innerHTML = '';
    const misses = Array.isArray(snapshot.recentMisses) ? snapshot.recentMisses : [];
    const macros = Array.isArray(snapshot.macros) ? snapshot.macros : [];
    voiceMissEl.hidden = misses.length === 0;

    if (misses.length > 0) {
      const heading = document.createElement('div');
      heading.className = 'voice-miss-title';
      heading.textContent = `🕒 最近未命中詞彙 (${misses.length}) — 可直接歸入已錄動作`;
      voiceMissEl.appendChild(heading);

      for (const miss of misses) {
        const row = document.createElement('div');
        row.className = 'voice-miss-row';

        const txt = document.createElement('span');
        txt.className = 'voice-miss-phrase';
        txt.textContent = `「${miss.phrase}」`;

        const sel = document.createElement('select');
        sel.className = 'input-ctl voice-miss-sel';
        if (macros.length === 0) {
          const opt = document.createElement('option');
          opt.value = '';
          opt.textContent = '請先錄製至少一個動作';
          sel.appendChild(opt);
        } else {
          for (const m of macros) {
            const opt = document.createElement('option');
            opt.value = m.actionKey;
            opt.textContent = `${m.label} (${m.phrase})`;
            sel.appendChild(opt);
          }
        }

        const btnAdd = document.createElement('button');
        btnAdd.type = 'button';
        btnAdd.className = 'btn btn-xs btn-dark';
        btnAdd.textContent = '➕ 加入';
        btnAdd.disabled = macros.length === 0;
        btnAdd.addEventListener('click', async () => {
          if (!sel.value) return;
          const resp = await fetch(`${apiBase()}/api/voice/learn-miss`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phrase: miss.phrase, actionKey: sel.value })
          });
          const data = await resp.json();
          if (data.ok) {
            setStatusBanner(`✅ 已將「${miss.phrase}」加入同義詞庫`);
            await onRefresh();
          }
        });

        const btnDismiss = document.createElement('button');
        btnDismiss.type = 'button';
        btnDismiss.className = 'btn btn-xs';
        btnDismiss.textContent = '×';
        btnDismiss.title = '忽略此筆';
        btnDismiss.addEventListener('click', async () => {
          await fetch(`${apiBase()}/api/voice/misses/dismiss`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phrase: miss.phrase })
          });
          await onRefresh();
        });

        row.append(txt, sel, btnAdd, btnDismiss);
        voiceMissEl.appendChild(row);
      }
    }
  }

  if (!voiceListEl) return;
  voiceListEl.innerHTML = '';
  if (!snapshot.macros?.length) {
    const empty = document.createElement('div');
    empty.className = 'voice-empty';
    empty.textContent = '尚未錄製任何動作。請點上方「🎙️ 錄動作」後按任一按鈕並說話！';
    voiceListEl.appendChild(empty);
    return;
  }

  for (const m of snapshot.macros) {
    const card = document.createElement('div');
    card.className = 'voice-macro-card';

    const row = document.createElement('div');
    row.className = 'voice-macro-row';

    const info = document.createElement('div');
    info.className = 'voice-macro-info';
    const title = document.createElement('strong');
    title.textContent = `「${m.phrase}」`;
    const sub = document.createElement('span');
    sub.textContent = ` → ${m.label}`;
    info.append(title, sub);

    const ops = document.createElement('div');
    ops.className = 'voice-macro-ops';

    const btnAlias = document.createElement('button');
    btnAlias.type = 'button';
    btnAlias.className = 'btn btn-xs';
    btnAlias.title = '再講一次此指令，把辨識到的字詞加入同義詞庫';
    btnAlias.textContent = '🎙️ 補錄';
    btnAlias.addEventListener('click', async () => {
      if (btnAlias.dataset.busy === '1') return;
      btnAlias.dataset.busy = '1';
      btnAlias.classList.add('btn-active-red');
      btnAlias.textContent = '🔴 請說話...';
      try {
        const audioBase64 = await captureUtteranceWav({ silenceMs: 750, maxMs: 6000, waitSpeechMs: 5000 });
        const resp = await fetch(`${apiBase()}/api/voice/alias`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ actionKey: m.actionKey, audioBase64 })
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) throw new Error(data.error || '補錄失敗');
        btnAlias.classList.remove('btn-active-red');
        btnAlias.classList.add('btn-active-green');
        btnAlias.textContent = `✅ +${data.sttText}`;
        setStatusBanner(`✅ 已為「${m.label}」補錄同義詞：${data.sttText}`);
        setTimeout(() => onRefresh(), 1200);
      } catch (err) {
        btnAlias.classList.remove('btn-active-red');
        btnAlias.textContent = '❌ 失敗';
        setStatusBanner(`❌ 補錄失敗：${err.message}`);
        setTimeout(() => {
          btnAlias.dataset.busy = '0';
          btnAlias.textContent = '🎙️ 補錄';
        }, 1500);
      }
    });
    ops.appendChild(btnAlias);

    if (m.audioFile) {
      const btnPlay = document.createElement('button');
      btnPlay.type = 'button';
      btnPlay.className = 'btn btn-xs';
      btnPlay.textContent = '▶ 試聽';
      btnPlay.addEventListener('click', () => {
        const audio = new Audio(`${apiBase()}/api/voice/audio?key=${encodeURIComponent(m.actionKey)}&t=${Date.now()}`);
        audio.play().catch(() => {});
      });
      ops.appendChild(btnPlay);
    }

    const btnDel = document.createElement('button');
    btnDel.type = 'button';
    btnDel.className = 'btn btn-xs btn-active-red';
    btnDel.textContent = '刪除';
    btnDel.addEventListener('click', async () => {
      await fetch(`${apiBase()}/api/voice/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actionKey: m.actionKey })
      });
      await onRefresh();
    });
    ops.appendChild(btnDel);

    row.append(info, ops);
    card.appendChild(row);

    if (Array.isArray(m.aliases) && m.aliases.length > 0) {
      const aliasRow = document.createElement('div');
      aliasRow.className = 'voice-alias-row';
      for (const a of m.aliases) {
        const chip = document.createElement('span');
        chip.className = 'voice-alias-chip';
        chip.textContent = a;
        const xBtn = document.createElement('button');
        xBtn.type = 'button';
        xBtn.className = 'voice-alias-del';
        xBtn.textContent = '×';
        xBtn.title = `移除同義詞「${a}」`;
        xBtn.addEventListener('click', async () => {
          await fetch(`${apiBase()}/api/voice/alias/delete`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ actionKey: m.actionKey, alias: a })
          });
          await onRefresh();
        });
        chip.appendChild(xBtn);
        aliasRow.appendChild(chip);
      }
      card.appendChild(aliasRow);
    }

    voiceListEl.appendChild(card);
  }
}

export function bindWakeRecordButton({ btnWakeRec, apiBase, setStatusBanner, onRefresh }) {
  btnWakeRec?.addEventListener('click', async () => {
    if (btnWakeRec.dataset.busy === '1') return;
    btnWakeRec.dataset.busy = '1';
    btnWakeRec.classList.add('btn-active-red');
    btnWakeRec.textContent = '🔴 請說引導詞...';
    try {
      const audioBase64 = await captureUtteranceWav({ silenceMs: 750, maxMs: 5000, waitSpeechMs: 5000 });
      const resp = await fetch(`${apiBase()}/api/voice/wake/record`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64 })
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || '補錄引導詞失敗');
      btnWakeRec.classList.remove('btn-active-red');
      btnWakeRec.classList.add('btn-active-green');
      btnWakeRec.textContent = `✅ +${data.sttText}`;
      setStatusBanner(`✅ 已補錄引導詞：「${data.sttText}」`);
      await onRefresh();
      setTimeout(() => {
        btnWakeRec.dataset.busy = '0';
        btnWakeRec.classList.remove('btn-active-green');
        btnWakeRec.textContent = '🎙️ 補錄引導詞';
      }, 1400);
    } catch (err) {
      btnWakeRec.classList.remove('btn-active-red');
      btnWakeRec.textContent = '❌ 失敗';
      setStatusBanner(`❌ 補錄引導詞失敗：${err.message}`);
      setTimeout(() => {
        btnWakeRec.dataset.busy = '0';
        btnWakeRec.textContent = '🎙️ 補錄引導詞';
      }, 1500);
    }
  });
}
