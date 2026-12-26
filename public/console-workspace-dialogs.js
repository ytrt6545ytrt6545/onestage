/**
 * OneStage (壹舞台) — 啟動 4 卡選擇器與 8 顆白話積木自訂彈窗 DOM 建構與渲染
 */

import { WORKSPACE_MODULE_META } from '/core/workspace-profile-logic.mjs';
import { svgIcon, setIconText, PROFILE_ICON_NAME, MODULE_ICON_NAME } from './console-icons.js';

export function createWorkspaceDialogs({ getState, sendCmd, setStatusBanner, onDismissLauncher }) {
  const launcherOverlay = document.getElementById('workspace-launcher-overlay');
  const customDialog = document.getElementById('workspace-customize-dialog');

  let launcherGrid = null;
  let chkRemember = null;
  let customTabs = null;
  let customName = null;
  let customSub = null;
  let customTheme = null;
  let customModules = null;
  let editingProfileId = 'presentation';

  if (launcherOverlay && !launcherOverlay.children.length) {
    const box = document.createElement('div');
    box.className = 'ws-launcher-box';

    const head = document.createElement('div');
    head.className = 'ws-launcher-head';
    const titleCol = document.createElement('div');
    const h1 = document.createElement('h1');
    h1.textContent = '今天要執行哪種任務？';
    const p = document.createElement('p');
    p.textContent = '選擇最符合現場的情境，版面與功能會自動精簡；右上角「自訂」可隨時調整。';
    titleCol.append(h1, p);
    const btnSkip = document.createElement('button');
    btnSkip.id = 'btn-ws-launcher-skip';
    btnSkip.type = 'button';
    btnSkip.className = 'btn btn-sm';
    btnSkip.textContent = '先以完整導播台檢視';
    btnSkip.onclick = () => onDismissLauncher?.();
    head.append(titleCol, btnSkip);

    launcherGrid = document.createElement('div');
    launcherGrid.id = 'ws-launcher-grid';
    launcherGrid.className = 'ws-card-grid';

    const foot = document.createElement('div');
    foot.className = 'ws-launcher-foot';
    const remLabel = document.createElement('label');
    remLabel.className = 'ws-remember-chk';
    chkRemember = document.createElement('input');
    chkRemember.id = 'chk-ws-remember';
    chkRemember.type = 'checkbox';
    remLabel.append(chkRemember, document.createTextNode(' 記住我的選擇，下次打開直接進入（之後仍可從左上角切換）'));
    const btnCustAll = document.createElement('button');
    btnCustAll.type = 'button';
    btnCustAll.className = 'btn btn-xs';
    setIconText(btnCustAll, 'sliders', '管理與自訂 4 張情境卡');
    btnCustAll.onclick = () => openCustomDialog(getState()?.workspace?.activeProfileId || 'presentation');
    foot.append(remLabel, btnCustAll);

    box.append(head, launcherGrid, foot);
    launcherOverlay.appendChild(box);
  }

  if (customDialog && !customDialog.children.length) {
    const head = document.createElement('div');
    head.className = 'study-head';
    const h3 = document.createElement('h3');
    setIconText(h3, 'sliders', ' 自訂情境工作台與 8 顆功能積木');
    const btnClose = document.createElement('button');
    btnClose.id = 'btn-ws-custom-close';
    btnClose.type = 'button';
    btnClose.className = 'btn btn-xs';
    btnClose.textContent = '關閉';
    btnClose.onclick = () => customDialog.close();
    head.append(h3, btnClose);

    customTabs = document.createElement('div');
    customTabs.id = 'ws-custom-tabs';
    customTabs.className = 'ws-custom-tabs';

    const fName = document.createElement('label');
    fName.className = 'modal-field';
    const sName = document.createElement('span');
    sName.textContent = '卡片名稱';
    customName = document.createElement('input');
    customName.id = 'inp-ws-name';
    customName.className = 'input-ctl';
    customName.maxLength = 30;
    fName.append(sName, customName);

    const fSub = document.createElement('label');
    fSub.className = 'modal-field';
    const sSub = document.createElement('span');
    sSub.textContent = '說明副標題';
    customSub = document.createElement('input');
    customSub.id = 'inp-ws-sub';
    customSub.className = 'input-ctl';
    customSub.maxLength = 60;
    fSub.append(sSub, customSub);

    const fTheme = document.createElement('label');
    fTheme.className = 'modal-field';
    const sTheme = document.createElement('span');
    sTheme.textContent = '預設外觀主題';
    customTheme = document.createElement('select');
    customTheme.id = 'sel-ws-theme';
    customTheme.className = 'input-ctl';
    const optL = document.createElement('option');
    optL.value = 'light';
    optL.textContent = '柔和淺色（適合明亮環境／一般使用）';
    const optD = document.createElement('option');
    optD.value = 'dark';
    optD.textContent = '深色暗房（適合昏暗禮堂／專業導播）';
    customTheme.append(optL, optD);
    fTheme.append(sTheme, customTheme);

    const modHeading = document.createElement('div');
    modHeading.className = 'modal-field';
    const modSpan = document.createElement('span');
    modSpan.textContent = '勾選要顯示的功能積木（變更即時生效、不中斷舞台畫面）';
    modHeading.appendChild(modSpan);

    customModules = document.createElement('div');
    customModules.id = 'ws-custom-modules';
    customModules.className = 'ws-custom-modules';

    const foot = document.createElement('div');
    foot.className = 'modal-actions';
    const btnResetOne = document.createElement('button');
    btnResetOne.id = 'btn-ws-reset-one';
    btnResetOne.type = 'button';
    btnResetOne.className = 'btn btn-xs';
    btnResetOne.textContent = '↺ 還原此卡預設';
    btnResetOne.onclick = () => sendCmd({ cmd: 'UI_PROFILE_RESET', profileId: editingProfileId });
    const btnResetAll = document.createElement('button');
    btnResetAll.id = 'btn-ws-reset-all';
    btnResetAll.type = 'button';
    btnResetAll.className = 'btn btn-xs';
    btnResetAll.textContent = '↺ 全部還原出廠預設';
    btnResetAll.onclick = () => sendCmd({ cmd: 'UI_PROFILE_RESET' });
    const btnDone = document.createElement('button');
    btnDone.type = 'button';
    btnDone.className = 'btn btn-sm btn-dark';
    btnDone.textContent = '完成';
    btnDone.onclick = () => customDialog.close();
    foot.append(btnResetOne, btnResetAll, btnDone);

    customDialog.append(head, customTabs, fName, fSub, fTheme, modHeading, customModules, foot);

    customName.addEventListener('change', () => {
      const val = customName.value.trim();
      if (val) sendCmd({ cmd: 'UI_PROFILE_UPDATE', profileId: editingProfileId, name: val });
    });
    customSub.addEventListener('change', () => {
      const val = customSub.value.trim();
      if (val) sendCmd({ cmd: 'UI_PROFILE_UPDATE', profileId: editingProfileId, subtitle: val });
    });
    customTheme.addEventListener('change', () => {
      sendCmd({ cmd: 'UI_PROFILE_UPDATE', profileId: editingProfileId, defaultTheme: customTheme.value });
    });
  }

  function renderCustomDialog(ws) {
    if (!customTabs || !customModules || !ws) return;
    const profiles = ws.profiles || [];
    const cur = profiles.find((p) => p.id === editingProfileId) || profiles[0];
    if (!cur) return;
    editingProfileId = cur.id;

    customTabs.innerHTML = '';
    for (const p of profiles) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn btn-xs ${p.id === cur.id ? 'btn-dark' : ''}`;
      setIconText(b, PROFILE_ICON_NAME[p.id] || 'layers', p.name);
      b.onclick = () => {
        editingProfileId = p.id;
        renderCustomDialog(getState()?.workspace || ws);
      };
      customTabs.appendChild(b);
    }

    if (customName && document.activeElement !== customName) customName.value = cur.name;
    if (customSub && document.activeElement !== customSub) customSub.value = cur.subtitle;
    if (customTheme) customTheme.value = cur.defaultTheme;

    customModules.innerHTML = '';
    for (const meta of WORKSPACE_MODULE_META) {
      const lbl = document.createElement('label');
      lbl.className = 'ws-mod-toggle';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = Boolean(cur.modules?.[meta.key]);
      chk.dataset.moduleKey = meta.key;
      chk.onchange = () => {
        sendCmd({ cmd: 'UI_PROFILE_UPDATE', profileId: cur.id, modules: { [meta.key]: chk.checked } });
      };
      const wrap = document.createElement('span');
      const strong = document.createElement('strong');
      setIconText(strong, MODULE_ICON_NAME[meta.key] || 'layers', ` ${meta.label}`);
      const small = document.createElement('small');
      small.textContent = meta.desc;
      wrap.append(strong, small);
      lbl.append(chk, wrap);
      customModules.appendChild(lbl);
    }
  }

  function openCustomDialog(profileId) {
    const ws = getState()?.workspace;
    if (!customDialog || !ws) return;
    editingProfileId = profileId || ws.activeProfileId || 'presentation';
    renderCustomDialog(ws);
    if (!customDialog.open) customDialog.showModal();
  }

  function renderLauncher(ws) {
    if (!launcherGrid || !ws) return;
    launcherGrid.innerHTML = '';
    for (const p of ws.profiles || []) {
      const card = document.createElement('div');
      card.className = `ws-card ${p.defaultTheme === 'dark' ? 'is-dark-preview' : ''}`;
      card.dataset.profileId = p.id;
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');

      const top = document.createElement('div');
      top.className = 'ws-card-top';
      const icon = document.createElement('span');
      icon.className = 'ws-card-icon';
      icon.appendChild(svgIcon(PROFILE_ICON_NAME[p.id] || 'layers'));
      const title = document.createElement('span');
      title.className = 'ws-card-title';
      title.textContent = p.name;
      top.append(icon, title);

      const sub = document.createElement('div');
      sub.className = 'ws-card-sub';
      sub.textContent = `${p.subtitle} · ${p.defaultTheme === 'dark' ? '深色暗房' : '柔和淺色'}`;

      const chips = document.createElement('div');
      chips.className = 'ws-card-chips';
      const deckChip = document.createElement('span');
      deckChip.className = 'ws-mod-chip';
      deckChip.textContent = p.modules?.dualDeck ? '雙軌 PVW/CUT/PGM' : '單軌直出';
      chips.appendChild(deckChip);
      for (const meta of WORKSPACE_MODULE_META) {
        if (meta.key === 'dualDeck' || !p.modules?.[meta.key]) continue;
        const c = document.createElement('span');
        c.className = 'ws-mod-chip';
        c.textContent = meta.label;
        chips.appendChild(c);
      }

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-xs ws-card-edit';
      setIconText(editBtn, 'settings', '自訂');
      editBtn.onclick = (ev) => {
        ev.stopPropagation();
        openCustomDialog(p.id);
      };

      const selectThis = async () => {
        const remember = Boolean(chkRemember?.checked);
        const res = await sendCmd({ cmd: 'UI_PROFILE_SELECT', profileId: p.id, dismissLauncher: true, remember });
        if (res?.ok) {
          onDismissLauncher?.();
          setStatusBanner?.(`已切換至「${p.name}」情境工作台`);
        }
      };
      card.onclick = selectThis;
      card.onkeydown = (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          selectThis();
        }
      };
      card.append(top, sub, chips, editBtn);
      launcherGrid.appendChild(card);
    }
    if (chkRemember) chkRemember.checked = ws.showLauncherOnStartup === false;
  }

  return {
    launcherOverlay,
    customDialog,
    openCustomDialog,
    renderLauncher,
    renderCustomDialog
  };
}
