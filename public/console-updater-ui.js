/**
 * OneStage (壹舞台) — Console 低調版本檢查／更新入口（T-07 + 方案 A 直下 Setup.exe）
 * 純狀態投影：文字全來自 state.updater；點擊送 UPDATER_CHECK / UPDATER_APPLY（與 AI 同源）。
 * - 打包安裝版發現新版且非演出中時，頂欄自動亮起 #btn-updater-pill；點擊後直接在 App 內下載 Setup.exe，
 *   即時顯示下載百分比與狀態列提示，完成後自動關閉 OneStage 並啟動安裝程式。
 * - 演出中（pgm.type !== 'idle'）時不可套用更新，避免誤觸中斷現場。
 */

function formatMb(bytes) {
  return (Math.max(0, Number(bytes) || 0) / (1024 * 1024)).toFixed(1);
}

function initUpdaterUi() {
  const btn = document.getElementById('btn-updater');
  const pill = document.getElementById('btn-updater-pill');
  const statusBanner = document.getElementById('status-banner');
  if (!btn || !window.onestage) return;
  let snap = null;
  let busy = false;
  let lastBannerText = '';

  function setBanner(text) {
    if (!text || text === lastBannerText) return;
    lastBannerText = text;
    if (typeof window.__onestageNotify === 'function') window.__onestageNotify(text);
    else if (statusBanner) statusBanner.textContent = text;
  }

  function render(s) {
    if (!s || !s.updater) return;
    snap = s;
    const u = s.updater;
    const onAir = Boolean(s.pgm && s.pgm.type && s.pgm.type !== 'idle');
    const pct = Math.max(0, Math.min(100, Number(u.downloadPercent) || 0));
    const isDownloading = u.status === 'updating';
    const isLaunching = Boolean(u.launchingInstaller);

    let text = `🔄 v${u.currentVersion || '…'}`;
    let tone = 'idle';
    if (isLaunching) { text = '🚀 安裝中…'; tone = 'done'; }
    else if (isDownloading && pct > 0) { text = `⬇ ${pct}%`; tone = 'busy'; }
    else if (isDownloading) { text = '⏳ 下載中…'; tone = 'busy'; }
    else if (busy || u.status === 'checking') { text = '⏳ 檢查中…'; tone = 'busy'; }
    else if (u.needsRestart) { text = '✅ 請重啟'; tone = 'done'; }
    else if (u.hasUpdate) { text = `⬆ v${u.latestVersion}`; tone = 'available'; }
    else if (u.status === 'error') { tone = 'error'; }

    btn.textContent = text;
    btn.dataset.tone = tone;
    btn.disabled = busy || isDownloading || isLaunching || u.status === 'checking' || u.needsRestart || (u.hasUpdate && onAir);
    btn.title = isLaunching ? (u.message || '下載完成，正在自動關閉 OneStage 並啟動安裝程式…')
      : isDownloading ? (u.message || `正在下載新版 v${u.latestVersion}…`)
      : u.needsRestart ? '已更新完成，請在節目空檔重新啟動 OneStage 以套用新版'
      : u.hasUpdate && onAir ? '演出中不可更新（PGM 非 idle）'
      : u.method === 'installer-browser' && u.hasUpdate ? (u.message || `已開啟瀏覽器下載 v${u.latestVersion}，下載後關閉 OneStage 執行即可升級`)
      : u.hasUpdate ? `發現新版 v${u.latestVersion}，點擊直接下載並自動關閉安裝`
      : (u.error ? `⚠ ${u.error}` : (u.message || '點擊檢查是否有新版本'));

    if (pill) {
      const showPill = Boolean((isLaunching || isDownloading || u.hasUpdate) && !u.needsRestart && !onAir);
      pill.hidden = !showPill;
      if (showPill) {
        if (isLaunching) {
          pill.textContent = '🚀 正在關閉並安裝…';
          pill.disabled = true;
          pill.title = u.message || '正在自動關閉 OneStage 並啟動新版安裝程式';
        } else if (isDownloading) {
          pill.textContent = pct > 0 ? `⬇ 下載中 ${pct}%` : '⏳ 準備下載…';
          pill.disabled = true;
          pill.title = u.message || `正在下載新版 v${u.latestVersion}`;
        } else {
          pill.textContent = busy ? '⏳ 啟動中…' : `⬆ 新版 v${u.latestVersion}`;
          pill.disabled = busy;
          pill.title = u.method === 'installer-browser'
            ? (u.message || `點擊重新開啟瀏覽器下載 v${u.latestVersion}`)
            : `發現新版 v${u.latestVersion}，點擊直接下載並自動關閉安裝`;
        }
      }
    }

    if (isLaunching) {
      setBanner(`🚀 ${u.message || `下載完成，正在自動關閉 OneStage 並啟動新版 v${u.latestVersion} 安裝程式…`}`);
    } else if (isDownloading) {
      const sizeText = u.totalBytes > 0 ? `（${pct}%，${formatMb(u.downloadedBytes)} / ${formatMb(u.totalBytes)} MB）` : (pct > 0 ? `（${pct}%）` : '');
      setBanner(`⬇ 正在下載新版 OneStage v${u.latestVersion}${sizeText}…`);
    } else if (u.status === 'done' && u.needsRestart && u.message) {
      setBanner(`✅ ${u.message}`);
    } else if (u.status === 'error' && u.error && lastBannerText !== '' && !u.needsRestart) {
      setBanner(`⚠️ ${u.error}`);
    }
  }

  async function onClickUpdate() {
    if (busy || !snap) return;
    const applying = Boolean(snap.updater.hasUpdate);
    busy = true;
    if (applying) setBanner(`⏳ 正在準備下載新版 OneStage v${snap.updater.latestVersion}…`);
    render(snap);
    try {
      const res = await window.onestage.dispatch(applying ? { cmd: 'UPDATER_APPLY' } : { cmd: 'UPDATER_CHECK', force: true });
      if (res && res.ok === false && res.error) setBanner(`⚠️ ${res.error}`);
    } finally {
      busy = false;
      render(snap);
    }
  }

  btn.addEventListener('click', onClickUpdate);
  if (pill) pill.addEventListener('click', onClickUpdate);

  window.onestage.getBootContext().then((ctx) => render(ctx?.state)).catch(() => {});
  window.onestage.onStateChange((s) => render(s));
}

initUpdaterUi();
