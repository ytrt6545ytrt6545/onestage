/**
 * OneStage (壹舞台) — 高可視浮動狀態通知條與狀態列樣式同步（#console-toast + #status-banner）
 * - loading（⏳ / ⬇ / 🚀 / 🔄 正在）：亮黃高對比＋脈衝邊框，常駐至下一則狀態覆蓋；
 * - error（⚠️ / ❌）：紅底白字高對比，停留 5.2 秒自動淡出，演出模式亦強制可見；
 * - success / info（✅ 或一般訊息）：翠綠／深藍高對比卡片，停留 3.2 秒自動淡出。
 * - 同步掛載 window.__onestageNotify 供獨立腳本（如 console-updater-ui.js）共用。
 */

function classifyStatus(text) {
  const s = String(text || '').trim();
  if (!s) return 'info';
  if (/^(?:⏳|⬇|🚀|🔄\s*正在|正在)/.test(s)) return 'loading';
  if (/^(?:⚠️|❌)|失敗|無法|錯誤/.test(s)) return 'error';
  if (/^(?:✅|✓)|已切換|已改名|已完成|已下載|已同步|已設|已加入|已複製|已替換/.test(s)) return 'success';
  return 'info';
}

function ensureToastElement() {
  let el = document.getElementById('console-toast');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'console-toast';
  el.className = 'console-toast';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.hidden = true;
  document.body.appendChild(el);
  return el;
}

export function createStatusNotifier({ statusBanner } = {}) {
  const toastEl = ensureToastElement();
  let hideTimer = null;

  function clearBannerClasses() {
    if (!statusBanner) return;
    statusBanner.classList.remove('is-loading', 'is-error', 'is-success');
  }

  function hideToast() {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    toastEl.hidden = true;
    toastEl.classList.remove('is-visible');
  }

  function notify(text) {
    const msg = String(text || '').trim();
    if (!msg) return;
    const tone = classifyStatus(msg);

    if (statusBanner) {
      statusBanner.textContent = msg;
      clearBannerClasses();
      if (tone === 'loading') statusBanner.classList.add('is-loading');
      else if (tone === 'error') statusBanner.classList.add('is-error');
      else if (tone === 'success') statusBanner.classList.add('is-success');
    }

    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    toastEl.textContent = msg;
    toastEl.dataset.tone = tone;
    toastEl.hidden = false;
    toastEl.classList.add('is-visible');

    if (tone !== 'loading') {
      const ttl = tone === 'error' ? 4500 : 2200;
      hideTimer = setTimeout(hideToast, ttl);
    }
  }

  window.__onestageNotify = notify;
  window.__onestageHideToast = hideToast;
  return notify;
}
