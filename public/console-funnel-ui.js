/**
 * OneStage (壹舞台) — Tailscale Funnel 對外通道 UI 控制器（自 console.js 抽離瘦身）
 */

import { setIconText } from './console-icons.js';

function initFunnelUi() {
  const btnAiFunnel = document.getElementById('btn-ai-funnel');
  const statusBanner = document.getElementById('status-banner');
  if (!btnAiFunnel) return;

  let aiPort = 8892;
  let funnelEnabled = false;
  let funnelBusy = false;

  function setStatus(txt) {
    if (statusBanner) statusBanner.textContent = txt;
  }

  function renderFunnelBtn(state) {
    funnelEnabled = Boolean(state?.enabled);
    btnAiFunnel.classList.toggle('btn-active-green', funnelEnabled);
    setIconText(btnAiFunnel, 'globe', funnelEnabled ? '通道: 開啟' : '通道: 關閉');
    btnAiFunnel.title = funnelEnabled && state?.url
      ? `對外通道已開啟：${state.url}（點擊關閉）`
      : '點擊開啟 Tailscale Funnel 對外 HTTPS 通道';
  }

  async function refreshFunnelStatus() {
    try {
      const res = await fetch(`http://127.0.0.1:${aiPort}/api/ai/funnel`);
      const data = await res.json();
      if (data.ok) renderFunnelBtn(data);
    } catch {}
  }

  btnAiFunnel.addEventListener('click', async () => {
    if (funnelBusy) return;
    funnelBusy = true;
    const target = !funnelEnabled;
    setIconText(btnAiFunnel, 'refresh', target ? '開啟中...' : '關閉中...');
    try {
      const res = await fetch(`http://127.0.0.1:${aiPort}/api/ai/funnel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: target })
      });
      const data = await res.json();
      renderFunnelBtn(data);
      setStatus(data.enabled ? `🌐 對外通道已開啟：${data.url}` : '🔒 對外通道已關閉（僅限本機連線）');
    } catch (err) {
      setStatus(`❌ 切換對外通道失敗：${err.message}`);
      await refreshFunnelStatus();
    } finally {
      funnelBusy = false;
    }
  });

  window.onestage?.getBootContext?.().then((ctx) => {
    if (ctx?.aiPort) aiPort = ctx.aiPort;
    refreshFunnelStatus();
  }).catch(() => {});
}

initFunnelUi();
