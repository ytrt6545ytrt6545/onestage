/**
 * OneStage (壹舞台) — 離線語音模型按需下載 UI
 * - 偵測 /api/voice/model/status；缺少模型時在 #voice-macro-dialog 內顯示白話下載條
 * - 點擊 #btn-voice-listen 或 #btn-voice-record 時若尚無模型，自動開啟對話框引導一鍵下載
 */

function createVoiceModelUi() {
  const banner = document.getElementById('voice-model-banner');
  const dialog = document.getElementById('voice-macro-dialog');
  const btnListen = document.getElementById('btn-voice-listen');
  const btnRecord = document.getElementById('btn-voice-record');
  if (!banner || !window.onestage) return;

  let aiPort = 8892;
  let pollTimer = null;
  let available = true;

  const apiBase = () => `http://127.0.0.1:${aiPort}`;

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function renderStatus(st) {
    if (!st) return;
    available = Boolean(st.available);
    if (available || st.phase === 'ready') {
      stopPolling();
      banner.hidden = true;
      banner.innerHTML = '';
      return;
    }

    banner.hidden = false;
    const isBusy = st.phase === 'downloading' || st.phase === 'verifying' || st.phase === 'extracting';
    const mb = (n) => (Number(n || 0) / 1024 / 1024).toFixed(1);
    let label = '尚未下載離線語音模型（約 71 MB），下載後免重啟即可離線使用。';
    if (st.phase === 'downloading') {
      label = `正在下載語音模型… ${st.percent || 0}%（${mb(st.downloadedBytes)} / ${mb(st.totalBytes)} MB）`;
    } else if (st.phase === 'verifying') {
      label = '正在進行 SHA-256 安全校驗…';
    } else if (st.phase === 'extracting') {
      label = '正在解壓縮模型至本機資料夾…';
    } else if (st.phase === 'error') {
      label = `下載失敗：${st.error || '請檢查網路連線後再試'}`;
    }

    banner.innerHTML = '';
    const textEl = document.createElement('div');
    textEl.className = 'voice-model-text';
    textEl.textContent = label;
    banner.appendChild(textEl);

    if (isBusy) {
      const bar = document.createElement('div');
      bar.className = 'voice-model-progress';
      const fill = document.createElement('div');
      fill.className = 'voice-model-progress-fill';
      fill.style.width = `${Math.max(4, Math.min(100, Number(st.percent || 0)))}%`;
      bar.appendChild(fill);
      banner.appendChild(bar);
    } else {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-xs btn-dark';
      btn.textContent = st.phase === 'error' ? '↻ 重試下載模型' : '⬇ 下載離線語音模型';
      btn.addEventListener('click', startDownload);
      banner.appendChild(btn);
    }
  }

  async function refreshStatus() {
    try {
      const res = await fetch(`${apiBase()}/api/voice/model/status`);
      if (!res.ok) return null;
      const st = await res.json();
      renderStatus(st);
      if (st.phase === 'downloading' || st.phase === 'verifying' || st.phase === 'extracting') {
        ensurePolling();
      }
      return st;
    } catch {
      return null;
    }
  }

  function ensurePolling() {
    if (pollTimer) return;
    pollTimer = setInterval(async () => {
      const st = await refreshStatus();
      if (!st || st.available || st.phase === 'ready' || st.phase === 'error' || st.phase === 'missing') {
        stopPolling();
      }
    }, 500);
  }

  async function startDownload() {
    try {
      const res = await fetch(`${apiBase()}/api/voice/model/download`, { method: 'POST' });
      const st = await res.json();
      renderStatus(st);
      ensurePolling();
    } catch (err) {
      renderStatus({ available: false, phase: 'error', error: err.message });
    }
  }

  function guideIfMissing() {
    if (!available && dialog && !dialog.open) {
      dialog.showModal();
      refreshStatus();
    }
  }

  window.onestage.getBootContext().then((ctx) => {
    if (ctx?.aiPort) aiPort = ctx.aiPort;
    refreshStatus();
  }).catch(() => {});

  btnListen?.addEventListener('click', guideIfMissing);
  btnRecord?.addEventListener('click', guideIfMissing);
}

createVoiceModelUi();
