/**
 * OneStage (壹舞台) — 素材庫擴充工具（網址素材＋持久登入、原檔 4 項操作、剪映式雲端素材卡片）
 * - 動態於 #tab-library .lib-toolbar 插入「🌐 ＋ 網址」與「📂 資料夾」按鈕（不撐爆 console.html）
 * - 本機素材卡片追加：網頁「🔐 登入」、檔案「📝 編輯原檔」「🔄 替換檔案」、雲端「☁️↺ 重下原版」、圖片「🖼️ 設主視覺」
 * - 尚未下載的雲端素材於素材庫呈現 ☁️ 徽章卡片，首次點擊先下載再載入
 */

import { initCloudAdmin, appendCloudAdminCardCheckbox } from './console-cloud-admin.js';
import { svgIcon, setIconText, MEDIA_ICON_NAME } from './console-icons.js';

const FILE_TYPES = new Set(['ppt', 'pdf', 'word', 'video', 'image', 'audio']);
const TYPE_BADGE = {
  ppt: { short: 'PPT', icon: '📊' },
  pdf: { short: 'PDF', icon: '📄' },
  word: { short: 'DOC', icon: '📝' },
  video: { short: '影片', icon: '🎬' },
  image: { short: '圖片', icon: '🖼️' },
  audio: { short: '音訊', icon: '🎵' },
  web: { short: '網頁', icon: '🌐' },
  text: { short: '字卡', icon: '🔤' }
};

function defaultWebTitle(url) {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./i, '') + (u.pathname && u.pathname !== '/' ? u.pathname.slice(0, 24) : '');
  } catch {
    return url.slice(0, 32);
  }
}

function ensureWebAddDialog({ sendCmd, setStatusBanner }) {
  let dlg = document.getElementById('lib-web-modal');
  if (dlg) return dlg;
  dlg = document.createElement('dialog');
  dlg.id = 'lib-web-modal';
  dlg.className = 'quick-modal';
  dlg.innerHTML = [
    '<form id="lib-web-form" method="dialog">',
    '<h3>🌐 新增網頁素材</h3>',
    '<label class="modal-field"><span>網址（http:// 或 https://）</span>',
    '<input id="lib-web-url" class="input-ctl" type="url" placeholder="https://..." required /></label>',
    '<label class="modal-field"><span>顯示名稱（選填）</span>',
    '<input id="lib-web-title" class="input-ctl" type="text" placeholder="留空自動使用網址名稱" maxlength="80" /></label>',
    '<div class="modal-hint" style="font-size:12px;opacity:.8;margin:4px 0 8px">若網站需要登入帳號，加入後可點卡片的「🔐 登入」在獨立視窗登入，Cookie 會自動保留給舞台使用。</div>',
    '<div class="modal-actions">',
    '<button id="lib-web-cancel" class="btn btn-sm" type="button">取消</button>',
    '<button class="btn btn-sm btn-dark" type="submit">加入素材庫</button>',
    '</div></form>'
  ].join('');
  document.body.appendChild(dlg);

  const form = dlg.querySelector('#lib-web-form');
  const inpUrl = dlg.querySelector('#lib-web-url');
  const inpTitle = dlg.querySelector('#lib-web-title');
  dlg.querySelector('#lib-web-cancel').onclick = () => dlg.close();
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const url = (inpUrl.value || '').trim();
    if (!/^https?:\/\//i.test(url)) {
      setStatusBanner?.('⚠️ 請輸入以 http:// 或 https:// 開頭的有效網址');
      return;
    }
    const title = (inpTitle.value || '').trim() || defaultWebTitle(url);
    dlg.close();
    const res = await sendCmd({ cmd: 'LIBRARY_ADD', type: 'web', title, source: url });
    if (res?.ok) setStatusBanner?.(`🌐 已加入網頁素材「${title}」（若需登入請點 🔐 登入）`);
    inpUrl.value = '';
    inpTitle.value = '';
  };
  return dlg;
}

export function initLibraryToolbarExtras({ sendCmd, setStatusBanner, onAdminChanged }) {
  const toolbar = document.querySelector('#tab-library .lib-toolbar');
  if (!toolbar || document.getElementById('btn-lib-add-web')) return;

  const btnWeb = document.createElement('button');
  btnWeb.id = 'btn-lib-add-web';
  btnWeb.className = 'btn btn-sm btn-prep-only';
  btnWeb.type = 'button';
  setIconText(btnWeb, 'globe', '網址');
  btnWeb.title = '新增網頁素材到永久素材庫（支援需登入的網站）';
  btnWeb.onclick = () => {
    const dlg = ensureWebAddDialog({ sendCmd, setStatusBanner });
    dlg.showModal();
    dlg.querySelector('#lib-web-url')?.focus();
  };

  const btnFolder = document.createElement('button');
  btnFolder.id = 'btn-lib-open-folder';
  btnFolder.className = 'btn btn-sm btn-prep-only';
  btnFolder.type = 'button';
  setIconText(btnFolder, 'folder', '資料夾');
  btnFolder.title = '開啟永久素材庫檔案資料夾';
  btnFolder.onclick = async () => {
    const res = await window.onestage?.openLibraryFolder?.();
    if (res?.ok === false) setStatusBanner?.(`無法開啟資料夾：${res.error || ''}`);
  };

  const btnSync = document.createElement('button');
  btnSync.id = 'btn-lib-cloud-sync';
  btnSync.className = 'btn btn-sm btn-prep-only';
  btnSync.type = 'button';
  setIconText(btnSync, 'cloud', '同步');
  btnSync.title = '重新同步雲端素材清單（含已刪除可重新下載的雲端素材）';
  btnSync.onclick = async () => {
    btnSync.disabled = true;
    setIconText(btnSync, 'refresh', '同步中…');
    setStatusBanner?.('正在重新同步雲端素材清單…');
    try {
      const res = await sendCmd({ cmd: 'LIBRARY_CLOUD_SYNC' });
      if (!res?.ok) {
        setStatusBanner?.(`同步雲端素材失敗：${res?.error || '請檢查網路連線'}`);
      } else if (res.result?.offline) {
        setStatusBanner?.(`目前離線，已載入本機快取清單（共 ${res.result.count || 0} 筆）`);
      } else {
        setStatusBanner?.(`已同步雲端素材清單（共 ${res.result?.count || 0} 筆，未下載素材已顯示於清單下方）`);
      }
    } finally {
      btnSync.disabled = false;
      setIconText(btnSync, 'cloud', '同步');
    }
  };

  const btnImport = document.getElementById('btn-lib-import');
  if (btnImport) toolbar.insertBefore(btnWeb, btnImport);
  else toolbar.appendChild(btnWeb);
  toolbar.append(btnSync, btnFolder);
  initCloudAdmin({ toolbar, sendCmd, setStatusBanner, onStatusChanged: onAdminChanged });
}

export function appendLibraryExtraOps({ item, ops, sendCmd, setStatusBanner }) {
  if (item.type === 'web') {
    const bLogin = document.createElement('button');
    bLogin.type = 'button';
    bLogin.className = 'btn btn-sm btn-prep-only';
    setIconText(bLogin, 'lock', '登入');
    bLogin.title = '在獨立視窗登入此網站帳號（登入狀態會自動保留給舞台使用）';
    bLogin.onclick = async () => {
      const res = await window.onestage?.openWebLogin?.(item.source);
      if (res?.ok === false) setStatusBanner?.(`無法開啟登入視窗：${res.error || ''}`);
      else setStatusBanner?.('已開啟獨立登入視窗，登入完成後關閉視窗即可上台');
    };
    ops.appendChild(bLogin);
  }

  if (FILE_TYPES.has(item.type)) {
    const bEdit = document.createElement('button');
    bEdit.type = 'button';
    bEdit.className = 'btn btn-sm btn-prep-only';
    setIconText(bEdit, 'file-text', '', { ariaLabel: '編輯原檔' });
    bEdit.title = '用本機預設程式開啟編輯此素材原檔（存檔後自動生效，不掉連結）';
    bEdit.onclick = async () => {
      const res = await window.onestage?.openLibraryFile?.(item.id);
      if (res?.ok === false) setStatusBanner?.(`無法開啟原檔：${res.error || ''}`);
      else setStatusBanner?.(`已開啟「${item.title}」原檔，存檔後自動套用`);
    };

    const bRep = document.createElement('button');
    bRep.type = 'button';
    bRep.className = 'btn btn-sm btn-prep-only';
    setIconText(bRep, 'refresh', '', { ariaLabel: '替換檔案' });
    bRep.title = '選取新檔原地替換（保留名稱、流程與常用 6 格綁定）';
    bRep.onclick = async () => {
      const fp = await window.onestage?.pickFile?.(item.type === 'ppt' ? 'ppt' : 'library', 'library');
      if (!fp) return;
      const res = await sendCmd({ cmd: 'LIBRARY_REPLACE_FILE', libraryId: item.id, source: fp });
      if (res?.ok) setStatusBanner?.(`已替換「${item.title}」檔案（所有連結已保留）`);
    };
    ops.append(bEdit, bRep);
  }

  if (item.meta?.cloudId) {
    const bRedl = document.createElement('button');
    bRedl.type = 'button';
    bRedl.className = 'btn btn-sm btn-prep-only';
    setIconText(bRedl, 'cloud-download', '', { ariaLabel: '重下雲端原版' });
    bRedl.title = '重新從雲端下載乾淨原版並覆蓋目前檔案';
    bRedl.onclick = async () => {
      const cardEl = bRedl.closest('.lib-card');
      bRedl.disabled = true;
      setIconText(bRedl, 'refresh', '', { ariaLabel: '下載中' });
      cardEl?.classList.add('is-downloading');
      setStatusBanner?.(`正在從雲端重新下載「${item.title}」原版…`);
      try {
        const res = await sendCmd({ cmd: 'LIBRARY_CLOUD_DOWNLOAD', cloudId: item.meta.cloudId, force: true });
        if (res?.ok) setStatusBanner?.(`已重下「${item.title}」雲端原版`);
        else setStatusBanner?.(`重下「${item.title}」失敗：${res?.error || '請檢查網路連線'}`);
      } finally {
        bRedl.disabled = false;
        setIconText(bRedl, 'cloud-download', '', { ariaLabel: '重下雲端原版' });
        cardEl?.classList.remove('is-downloading');
      }
    };
    ops.appendChild(bRedl);
  }

  if (item.type === 'image') {
    const bKv = document.createElement('button');
    bKv.type = 'button';
    bKv.className = 'btn btn-sm btn-prep-only';
    setIconText(bKv, 'image', '', { ariaLabel: '設為舞台主視覺' });
    bKv.title = '設為舞台待機主視覺圖片';
    bKv.onclick = async () => {
      const res = await sendCmd({ cmd: 'STAGE_MEDIA_SET', keyVisualSource: item.source, keyVisualTitle: item.title });
      if (res?.ok) setStatusBanner?.(`已設「${item.title}」為舞台主視覺`);
    };
    ops.appendChild(bKv);
  }

  appendCloudAdminCardCheckbox({ item, ops });
}

export function renderCloudLibraryCards({ state, libGrid, activeFilter, searchQuery, sendCmd, setStatusBanner }) {
  const cloudList = Array.isArray(state?.cloudLibrary) ? state.cloudLibrary : [];
  if (!cloudList.length) return;
  const q = String(searchQuery || '').trim().toLowerCase();

  for (const item of cloudList) {
    if (item.downloaded) continue;
    if (activeFilter && activeFilter !== 'all' && item.type !== activeFilter) continue;
    if (q && !String(item.title || '').toLowerCase().includes(q) && !String(item.fileName || '').toLowerCase().includes(q)) continue;

    const badge = TYPE_BADGE[item.type] || { short: item.type.toUpperCase(), icon: '☁️' };
    const card = document.createElement('div');
    card.className = 'lib-card lib-card-cloud';
    card.dataset.cloudId = item.id;

    const row = document.createElement('div');
    row.className = 'lib-card-row';

    const thumb = document.createElement('div');
    thumb.className = 'lib-thumb';
    thumb.appendChild(svgIcon(MEDIA_ICON_NAME[item.type] || 'cloud'));

    const metaCol = document.createElement('div');
    metaCol.className = 'lib-meta-col';

    const info = document.createElement('div');
    info.className = 'lib-info';
    const tag = document.createElement('span');
    tag.className = 'cue-type';
    tag.dataset.type = item.type;
    setIconText(tag, 'cloud', badge.short);
    const name = document.createElement('span');
    name.className = 'lib-title';
    name.textContent = item.title;
    name.title = `雲端素材（首次使用自動下載）：${item.fileName || item.url}`;
    info.append(tag, name);

    const ops = document.createElement('div');
    ops.className = 'lib-ops';

    const dlStatus = document.createElement('div');
    dlStatus.className = 'lib-dl-status';
    dlStatus.hidden = true;

    async function downloadAndLoad(btn, loadSlot, label, iconName) {
      const allBtns = [...card.querySelectorAll('button')];
      card.classList.add('is-downloading');
      dlStatus.hidden = false;
      dlStatus.textContent = '正在從雲端下載，請稍候…';
      for (const b of allBtns) b.disabled = true;
      setIconText(btn, 'refresh', '下載中…');
      setStatusBanner?.(`正在從雲端下載「${item.title}」…`);
      try {
        const res = await sendCmd({ cmd: 'LIBRARY_CLOUD_DOWNLOAD', cloudId: item.id });
        if (!res?.ok) {
          dlStatus.textContent = `下載失敗：${res?.error || '請檢查網路連線'}`;
          setStatusBanner?.(`下載「${item.title}」失敗：${res?.error || '請檢查網路連線'}`);
          return;
        }
        const localId = res.result?.item?.id || item.id;
        setStatusBanner?.(`已下載「${item.title}」並加入永久素材庫`);
        if (loadSlot) await sendCmd({ cmd: 'LIBRARY_LOAD', libraryId: localId, slot: loadSlot });
      } finally {
        card.classList.remove('is-downloading');
        for (const b of allBtns) b.disabled = false;
        setIconText(btn, iconName, label);
      }
    }

    const bDl = document.createElement('button');
    bDl.type = 'button';
    bDl.className = 'btn btn-sm';
    setIconText(bDl, 'cloud-download', '下載');
    bDl.onclick = () => downloadAndLoad(bDl, null, '下載', 'cloud-download');

    ops.appendChild(bDl);
    if (item.type === 'audio') {
      const bPlay = document.createElement('button');
      bPlay.type = 'button';
      bPlay.className = 'btn btn-sm btn-dark';
      setIconText(bPlay, 'music', '下載並播放');
      bPlay.onclick = () => downloadAndLoad(bPlay, 'pgm', '下載並播放', 'music');
      ops.appendChild(bPlay);
    } else {
      const bPvw = document.createElement('button');
      bPvw.type = 'button';
      bPvw.className = 'btn btn-sm btn-lib-pvw';
      bPvw.textContent = '預監';
      bPvw.onclick = () => downloadAndLoad(bPvw, 'pvw', '預監', '');
      ops.appendChild(bPvw);
    }

    metaCol.append(info, dlStatus, ops);
    row.append(thumb, metaCol);
    card.appendChild(row);
    libGrid.appendChild(card);
  }
}
