/**
 * OneStage (壹舞台) — 雲端共用素材庫管理員隱藏解鎖與勾選推送 UI
 * - 一般使用者完全看不到推送按鈕與卡片勾選框
 * - 連點「版本」鈕或左上角「ONESTAGE」5 下（2.5 秒內）開啟管理員權杖設定對話框
 * - Token 僅保存於本機 data/cloud-admin.json，絕不硬編碼於前端或安裝檔
 */

let adminStatus = {
  enabled: false,
  repo: 'ytrt6545ytrt6545/onestage',
  tag: 'cloud-assets',
  selectedIds: [],
  tokenHint: ''
};
let publishBtnEl = null;
let statusChangeCb = null;

function updatePublishButton() {
  if (!publishBtnEl) return;
  publishBtnEl.hidden = !adminStatus.enabled;
  const count = Array.isArray(adminStatus.selectedIds) ? adminStatus.selectedIds.length : 0;
  if (!publishBtnEl.disabled) {
    publishBtnEl.textContent = `☁️↑ 推送雲端 (${count})`;
  }
}

function applyAdminStatus(next, notify = false) {
  if (next && typeof next === 'object') {
    adminStatus = {
      enabled: Boolean(next.enabled),
      repo: next.repo || adminStatus.repo,
      tag: next.tag || adminStatus.tag,
      selectedIds: Array.isArray(next.selectedIds) ? [...next.selectedIds] : [],
      tokenHint: next.tokenHint || ''
    };
  }
  updatePublishButton();
  if (notify && typeof statusChangeCb === 'function') {
    statusChangeCb(adminStatus);
  }
}

function renderModalStatus(dlg) {
  const box = dlg.querySelector('#cloud-admin-status');
  const btnLogout = dlg.querySelector('#cloud-admin-logout');
  if (box) {
    if (adminStatus.enabled) {
      box.textContent = `✅ 已解鎖管理員模式（${adminStatus.repo} @ ${adminStatus.tag}，權杖 ${adminStatus.tokenHint}）`;
      box.style.color = '#15803d';
    } else {
      box.textContent = '🔒 目前未解鎖（一般使用者模式，推送功能已隱藏）';
      box.style.color = '#64748b';
    }
  }
  if (btnLogout) btnLogout.hidden = !adminStatus.enabled;
}

function ensureAdminDialog({ setStatusBanner }) {
  let dlg = document.getElementById('cloud-admin-modal');
  if (dlg) return dlg;
  dlg = document.createElement('dialog');
  dlg.id = 'cloud-admin-modal';
  dlg.className = 'quick-modal';
  dlg.innerHTML = [
    '<form id="cloud-admin-form" method="dialog">',
    '<h3>🔑 雲端素材管理員設定</h3>',
    '<div id="cloud-admin-status" style="font-size:12px;margin:4px 0 8px"></div>',
    '<div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap">',
    '<button id="cloud-admin-import-gh" class="btn btn-sm btn-dark" type="button">⚡ 從本機 GitHub (gh) 自動匯入</button>',
    '<button id="cloud-admin-logout" class="btn btn-sm" type="button" hidden>登出管理員</button>',
    '</div>',
    '<label class="modal-field"><span>或手動貼上 GitHub Token</span>',
    '<input id="cloud-admin-token" class="input-ctl" type="password" placeholder="ghp_... 或 github_pat_..." autocomplete="off" /></label>',
    '<div style="font-size:12px;opacity:.8;margin:4px 0 10px">Token 僅保存在此電腦本機資料夾，不會隨安裝檔外洩。</div>',
    '<div id="cloud-admin-msg" style="font-size:12px;color:#b91c1c;margin-bottom:6px" hidden></div>',
    '<div class="modal-actions">',
    '<button id="cloud-admin-close" class="btn btn-sm" type="button">關閉</button>',
    '<button class="btn btn-sm btn-dark" type="submit">儲存並啟用</button>',
    '</div></form>'
  ].join('');
  document.body.appendChild(dlg);

  const msgEl = dlg.querySelector('#cloud-admin-msg');
  const inpToken = dlg.querySelector('#cloud-admin-token');
  const setMsg = (txt, isErr = true) => {
    if (!msgEl) return;
    msgEl.textContent = txt || '';
    msgEl.style.color = isErr ? '#b91c1c' : '#15803d';
    msgEl.hidden = !txt;
  };

  dlg.querySelector('#cloud-admin-close').onclick = () => dlg.close();

  dlg.querySelector('#cloud-admin-import-gh').onclick = async () => {
    setMsg('⏳ 正在讀取本機 GitHub CLI 登入資訊…', false);
    const res = await window.onestage?.saveCloudAdminToken?.({ importFromGh: true });
    if (res?.ok && res.status) {
      applyAdminStatus(res.status, true);
      renderModalStatus(dlg);
      setMsg('✅ 已從本機 gh 匯入並啟用管理員推送！', false);
      setStatusBanner?.('☁️ 已解鎖雲端素材管理員推送模式');
    } else {
      setMsg(res?.error || '無法自動匯入，請手動貼上 Token');
    }
  };

  dlg.querySelector('#cloud-admin-logout').onclick = async () => {
    const res = await window.onestage?.saveCloudAdminToken?.({ clear: true });
    if (res?.ok && res.status) {
      applyAdminStatus(res.status, true);
      renderModalStatus(dlg);
      setMsg('已清除本機管理員 Token，恢復一般使用者畫面。', false);
      setStatusBanner?.('🔒 已關閉雲端素材管理員模式');
    }
  };

  dlg.querySelector('#cloud-admin-form').onsubmit = async (ev) => {
    ev.preventDefault();
    const token = (inpToken.value || '').trim();
    if (!token) {
      setMsg('請先貼上有效的 GitHub Token，或點擊上方自動匯入');
      return;
    }
    const res = await window.onestage?.saveCloudAdminToken?.({ token });
    if (res?.ok && res.status) {
      inpToken.value = '';
      applyAdminStatus(res.status, true);
      renderModalStatus(dlg);
      setMsg('✅ Token 已儲存於本機並啟用推送功能！', false);
      setStatusBanner?.('☁️ 已解鎖雲端素材管理員推送模式');
    } else {
      setMsg(res?.error || '儲存失敗');
    }
  };

  return dlg;
}

function bindFiveClickTrigger(el, onUnlock) {
  if (!el) return;
  let clicks = 0;
  let timer = null;
  el.addEventListener('click', () => {
    clicks += 1;
    if (timer) clearTimeout(timer);
    if (clicks >= 5) {
      clicks = 0;
      onUnlock();
      return;
    }
    timer = setTimeout(() => { clicks = 0; }, 2500);
  });
}

export function initCloudAdmin({ toolbar, sendCmd, setStatusBanner, onStatusChanged }) {
  statusChangeCb = onStatusChanged || null;
  if (toolbar && !document.getElementById('btn-lib-cloud-publish')) {
    const btn = document.createElement('button');
    btn.id = 'btn-lib-cloud-publish';
    btn.className = 'btn btn-sm btn-prep-only btn-cloud-publish';
    btn.type = 'button';
    btn.hidden = true;
    btn.textContent = '☁️↑ 推送雲端 (0)';
    btn.title = '（管理員限定）將勾選素材差量推送到 GitHub 固定 Release (cloud-assets)';
    btn.onclick = async () => {
      const ids = adminStatus.selectedIds || [];
      btn.disabled = true;
      btn.textContent = '⏳ 推送中…';
      setStatusBanner?.(`⏳ 正在推送 ${ids.length} 筆素材到雲端 Release…`);
      try {
        const res = await sendCmd({ cmd: 'LIBRARY_CLOUD_PUBLISH', libraryIds: ids });
        if (res?.ok) {
          const r = res.result || {};
          setStatusBanner?.(`✅ 雲端同步完成：清單 ${r.publishedCount || 0} 筆（新上傳 ${r.uploadedCount || 0}、未變動略過 ${r.skippedCount || 0}）`);
        } else {
          setStatusBanner?.(`⚠️ 推送雲端失敗：${res?.error || '請確認 Token 與網路'}`);
        }
      } finally {
        btn.disabled = false;
        updatePublishButton();
      }
    };
    toolbar.appendChild(btn);
    publishBtnEl = btn;
  }

  const openModal = () => {
    const dlg = ensureAdminDialog({ setStatusBanner });
    renderModalStatus(dlg);
    dlg.showModal();
  };
  bindFiveClickTrigger(document.getElementById('btn-updater'), openModal);
  bindFiveClickTrigger(document.querySelector('.brand-mark'), openModal);

  window.onestage?.getCloudAdminStatus?.()
    .then((st) => {
      if (st) applyAdminStatus(st, true);
    })
    .catch(() => {});
}

export function appendCloudAdminCardCheckbox({ item, ops }) {
  if (!adminStatus.enabled || !item?.id || !ops) return;
  const lbl = document.createElement('label');
  lbl.className = 'cloud-pick-chk btn-prep-only';
  lbl.title = '勾選後按「☁️↑ 推送雲端」即可同步給同事（下載後自動還原中文檔名）';
  const chk = document.createElement('input');
  chk.type = 'checkbox';
  chk.checked = adminStatus.selectedIds.includes(item.id);
  lbl.classList.toggle('is-checked', chk.checked);
  chk.onchange = async () => {
    const cur = new Set(adminStatus.selectedIds);
    if (chk.checked) cur.add(item.id);
    else cur.delete(item.id);
    const nextIds = [...cur];
    adminStatus.selectedIds = nextIds;
    lbl.classList.toggle('is-checked', chk.checked);
    updatePublishButton();
    try {
      const updated = await window.onestage?.setCloudAdminSelected?.(nextIds);
      if (updated) applyAdminStatus(updated, false);
    } catch {}
  };
  lbl.append(chk, document.createTextNode(' ☁️'));
  ops.appendChild(lbl);
}
