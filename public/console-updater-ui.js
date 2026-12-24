/**
 * OneStage (壹舞台) — Console 低調版本檢查／更新入口（T-07 + 安裝版方案 2）
 * 純狀態投影：文字全來自 state.updater；點擊送 UPDATER_CHECK / UPDATER_APPLY（與 AI 同源）。
 * - 打包安裝版發現新版且非演出中時，頂欄自動亮起 #btn-updater-pill，點擊開啟瀏覽器下載新版 Setup.exe。
 * - 演出中（pgm.type !== 'idle'）時不可套用更新，避免誤觸中斷現場。
 */

function initUpdaterUi() {
  const btn = document.getElementById('btn-updater');
  const pill = document.getElementById('btn-updater-pill');
  if (!btn || !window.onestage) return;
  let snap = null;
  let busy = false;

  function render(s) {
    if (!s || !s.updater) return;
    snap = s;
    const u = s.updater;
    const onAir = Boolean(s.pgm && s.pgm.type && s.pgm.type !== 'idle');
    let text = `🔄 v${u.currentVersion || '…'}`;
    let tone = 'idle';
    if (busy || u.status === 'checking') { text = '⏳ 檢查中…'; tone = 'busy'; }
    else if (u.status === 'updating') { text = '⏳ 更新中…'; tone = 'busy'; }
    else if (u.needsRestart) { text = '✅ 請重啟'; tone = 'done'; }
    else if (u.hasUpdate) { text = `⬆ v${u.latestVersion}`; tone = 'available'; }
    else if (u.status === 'error') { tone = 'error'; }
    btn.textContent = text;
    btn.dataset.tone = tone;
    btn.disabled = busy || u.status === 'checking' || u.status === 'updating' || u.needsRestart || (u.hasUpdate && onAir);
    btn.title = u.needsRestart ? '已更新完成，請在節目空檔重新啟動 OneStage 以套用新版'
      : u.hasUpdate && onAir ? '演出中不可更新（PGM 非 idle）'
      : u.method === 'installer-browser' && u.hasUpdate ? (u.message || `已開啟瀏覽器下載 v${u.latestVersion}，下載後關閉 OneStage 執行即可升級`)
      : u.hasUpdate ? `發現新版 v${u.latestVersion}，點擊下載並更新`
      : (u.error ? `⚠ ${u.error}` : (u.message || '點擊檢查是否有新版本'));

    if (pill) {
      const showPill = Boolean(u.hasUpdate && !u.needsRestart && !onAir);
      pill.hidden = !showPill;
      if (showPill) {
        pill.textContent = busy ? '⏳ 開啟中…' : `⬆ 新版 v${u.latestVersion}`;
        pill.disabled = busy || u.status === 'updating';
        pill.title = u.method === 'installer-browser'
          ? (u.message || `點擊重新開啟瀏覽器下載 v${u.latestVersion}`)
          : `發現新版 v${u.latestVersion}，點擊下載更新`;
      }
    }
  }

  async function onClickUpdate() {
    if (busy || !snap) return;
    busy = true;
    render(snap);
    try {
      await window.onestage.dispatch(snap.updater.hasUpdate ? { cmd: 'UPDATER_APPLY' } : { cmd: 'UPDATER_CHECK', force: true });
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
