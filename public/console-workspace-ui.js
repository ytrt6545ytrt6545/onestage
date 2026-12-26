/**
 * OneStage (壹舞台) — 情境式工作台 UI 控制器（薄協調層，彈窗細節見 console-workspace-dialogs.js）
 */

import { resolveWorkspaceVisibility, hasActiveDskOutput } from '/core/workspace-profile-logic.mjs';
import { createWorkspaceDialogs } from './console-workspace-dialogs.js';
import { svgIcon, setIconText, PROFILE_ICON_NAME } from './console-icons.js';

const IS_POPOUT = Boolean(new URLSearchParams(window.location.search).get('panel'));

export function createConsoleWorkspaceUi({ getState, sendCmd, setStatusBanner, onHiddenPanels }) {
  const btnProfile = document.getElementById('btn-workspace-profile');
  const profileMenu = document.getElementById('ws-profile-menu');
  const btnModePrep = document.getElementById('btn-mode-prep');
  const btnModeLive = document.getElementById('btn-mode-live');
  const btnDskAlert = document.getElementById('btn-dsk-hidden-alert');
  const nextBar = document.getElementById('single-deck-next-bar');
  const btnNext = document.getElementById('btn-rundown-next');
  const nextLabel = document.getElementById('next-preview-txt');
  const pgmTally = document.querySelector('.monitor-pgm .tally-pgm');

  let forceShowLauncher = false;

  const dialogs = createWorkspaceDialogs({
    getState,
    sendCmd,
    setStatusBanner,
    onDismissLauncher: () => {
      forceShowLauncher = false;
      if (dialogs.launcherOverlay) dialogs.launcherOverlay.hidden = true;
    }
  });

  function closeProfileMenu() {
    if (profileMenu) profileMenu.hidden = true;
    btnProfile?.setAttribute('aria-expanded', 'false');
  }

  function renderProfileMenu(ws, vis) {
    if (!profileMenu || !ws) return;
    profileMenu.innerHTML = '';
    for (const p of ws.profiles || []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `ws-menu-item ${vis.activeProfileId === p.id ? 'is-active' : ''}`;
      const ic = document.createElement('span');
      ic.appendChild(svgIcon(PROFILE_ICON_NAME[p.id] || 'layers'));
      const col = document.createElement('span');
      col.textContent = p.name;
      const sub = document.createElement('span');
      sub.className = 'ws-menu-sub';
      sub.textContent = p.subtitle;
      col.appendChild(sub);
      b.append(ic, col);
      b.onclick = async () => {
        closeProfileMenu();
        forceShowLauncher = false;
        await sendCmd({ cmd: 'UI_PROFILE_SELECT', profileId: p.id, dismissLauncher: true });
        setStatusBanner?.(`已切換至「${p.name}」情境工作台`);
      };
      profileMenu.appendChild(b);
    }
    const div = document.createElement('div');
    div.className = 'ws-menu-divider';
    const bCust = document.createElement('button');
    bCust.type = 'button';
    bCust.className = 'ws-menu-item';
    setIconText(bCust, 'sliders', '自訂目前情境與 8 顆積木…');
    bCust.onclick = () => {
      closeProfileMenu();
      dialogs.openCustomDialog(vis.activeProfileId || 'presentation');
    };
    const bHome = document.createElement('button');
    bHome.type = 'button';
    bHome.className = 'ws-menu-item';
    setIconText(bHome, 'home', '開啟啟動 4 張情境卡');
    bHome.onclick = () => {
      closeProfileMenu();
      forceShowLauncher = true;
      render(getState());
    };
    profileMenu.append(div, bCust, bHome);
  }

  function applyVisibilityToDom(state, vis) {
    if (document.documentElement.dataset.theme !== vis.theme) {
      document.documentElement.dataset.theme = vis.theme;
    }
    document.body.dataset.workMode = vis.workMode;
    document.body.dataset.deckMode = vis.dualDeck ? 'dual' : 'single';

    if (btnProfile) {
      if (vis.activeProfile) {
        setIconText(btnProfile, PROFILE_ICON_NAME[vis.activeProfile.id] || 'layers', vis.activeProfile.name, { suffixIcon: 'chevron-down' });
      } else {
        setIconText(btnProfile, 'layers', '選擇情境', { suffixIcon: 'chevron-down' });
      }
    }
    if (pgmTally) {
      pgmTally.textContent = vis.dualDeck ? 'PGM 現場播出' : '舞台輸出';
    }

    btnModePrep?.classList.toggle('is-active-prep', vis.workMode === 'prep');
    btnModeLive?.classList.toggle('is-active-live', vis.workMode === 'live');

    const zoomWrap = document.getElementById('btn-topbar-zoom-menu')?.closest('.topbar-popover-wrap');
    if (zoomWrap) zoomWrap.hidden = !vis.modules.zoomMeeting && !state?.zoom?.enabled;

    const btnDuck = document.getElementById('btn-stage-duck');
    if (btnDuck) btnDuck.hidden = !vis.modules.zoomMeeting && !state?.stageAudio?.ducking;

    const btnVoice = document.getElementById('btn-voice-listen');
    const voiceWrap = document.getElementById('btn-topbar-voice-menu')?.closest('.topbar-popover-wrap');
    const btnFunnel = document.getElementById('btn-ai-funnel');
    const showAdv = Boolean(vis.modules.advancedControl);
    if (btnVoice) btnVoice.hidden = !showAdv && !state?.voice?.listening;
    if (voiceWrap) voiceWrap.hidden = !showAdv;
    if (btnFunnel) btnFunnel.hidden = !showAdv;

    if (btnDskAlert) {
      btnDskAlert.hidden = !(!vis.modules.dskOverlay && hasActiveDskOutput(state?.dsk));
    }

    const allowedTabs = new Set(vis.visibleTabs);
    let activeTab = 'library';
    document.querySelectorAll('.dock-tab-btn').forEach((btn) => {
      const tab = btn.dataset.tab;
      btn.hidden = !allowedTabs.has(tab);
      if (btn.classList.contains('btn-dark')) activeTab = tab;
    });
    if (!allowedTabs.has(activeTab)) {
      document.querySelector('.dock-tab-btn[data-tab="library"]')?.click();
    }

    onHiddenPanels?.(vis.hiddenPanels);

    if (nextBar && btnNext && nextLabel) {
      nextBar.hidden = vis.dualDeck;
      if (!vis.dualDeck) {
        const list = Array.isArray(state?.rundown) ? state.rundown : [];
        const curIdx = state?.pgm?.cueId ? list.findIndex((c) => c.id === state.pgm.cueId) : -1;
        if (list.length === 0) {
          btnNext.disabled = true;
          nextLabel.textContent = '尚未加入流程';
        } else if (curIdx >= list.length - 1) {
          btnNext.disabled = true;
          nextLabel.textContent = '✓ 已達流程末項';
        } else {
          const nextIdx = curIdx < 0 ? 0 : curIdx + 1;
          btnNext.disabled = false;
          nextLabel.textContent = `下一項 #${String(nextIdx + 1).padStart(2, '0')}：${list[nextIdx].title}`;
        }
      }
    }

    const override = state?.workspace?.themeOverride || 'auto';
    document.querySelectorAll('[data-theme-pick]').forEach((b) => {
      b.classList.toggle('btn-dark', b.dataset.themePick === override);
    });
  }

  function render(state) {
    if (!state?.workspace) return;
    const vis = resolveWorkspaceVisibility(state.workspace);
    applyVisibilityToDom(state, vis);
    renderProfileMenu(state.workspace, vis);
    if (!IS_POPOUT && dialogs.launcherOverlay) {
      const show = forceShowLauncher || vis.showLauncher;
      dialogs.launcherOverlay.hidden = !show;
      if (show) dialogs.renderLauncher(state.workspace);
    }
    if (dialogs.customDialog?.open) dialogs.renderCustomDialog(state.workspace);
  }

  btnProfile?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (!profileMenu) return;
    const open = profileMenu.hidden;
    profileMenu.hidden = !open;
    btnProfile.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', (ev) => {
    if (!ev.target.closest?.('.ws-profile-wrap')) closeProfileMenu();
  });

  btnModePrep?.addEventListener('click', () => sendCmd({ cmd: 'UI_WORK_MODE_SET', mode: 'prep' }));
  btnModeLive?.addEventListener('click', () => sendCmd({ cmd: 'UI_WORK_MODE_SET', mode: 'live' }));
  btnNext?.addEventListener('click', () => sendCmd({ cmd: 'RUNDOWN_NEXT' }));

  btnDskAlert?.addEventListener('click', async () => {
    if (window.confirm('DSK 字幕／時間／倒數仍在舞台輸出中。\n按「確定」立即全部關閉（全滅），按「取消」開啟 DSK 積木管理。')) {
      await sendCmd({ cmd: 'DSK_ALL_OFF' });
    } else {
      const pid = getState()?.workspace?.activeProfileId;
      if (pid) await sendCmd({ cmd: 'UI_PROFILE_UPDATE', profileId: pid, modules: { dskOverlay: true } });
    }
  });

  document.querySelectorAll('[data-theme-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sendCmd({ cmd: 'UI_THEME_SET', theme: btn.dataset.themePick });
    });
  });

  window.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey && ev.shiftKey && (ev.key === 'M' || ev.key === 'm')) {
      const tag = String(ev.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      ev.preventDefault();
      const cur = getState()?.workspace?.workMode === 'live' ? 'prep' : 'live';
      sendCmd({ cmd: 'UI_WORK_MODE_SET', mode: cur });
      setStatusBanner?.(cur === 'live' ? '已切換至演出模式（編輯與刪除已鎖定）' : '已切換至備課模式（可自由編輯與排序）');
    }
  });

  return { render };
}
