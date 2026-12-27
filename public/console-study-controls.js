/**
 * OneStage (壹舞台) — 上方「現場網頁播控與閱讀偏好列」控制器
 * - 共用播控：⏪ -5s / ▶ 播放暫停 / +5s ⏩ / 進度條拖曳 / 倍速 1.0x
 * - 大慈恩閱讀：護眼/白底/深色、字±、捲動(區段/持續/關)、高亮、全文字/全影像、設為預設
 * - 廣論閱讀：− / 小 / 中 / 大 / ＋、CUT自播、↗ 原站
 */

import { isAmrtfUrl, normalizeAmrtfPrefs } from '/core/study-prefs-logic.mjs';
import { setIconText } from './console-icons.js';

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function createConsoleStudyControls({ getState, sendCmd, setStatusBanner }) {
  const btnSlotPvw = document.getElementById('btn-st-slot-pvw');
  const btnSlotPgm = document.getElementById('btn-st-slot-pgm');
  const lblTarget = document.getElementById('st-target-title');
  const btnRew = document.getElementById('btn-st-rew');
  const btnPlay = document.getElementById('btn-st-play');
  const btnFwd = document.getElementById('btn-st-fwd');
  const rngSeek = document.getElementById('rng-st-seek');
  const lblTime = document.getElementById('st-time-lbl');
  const selRate = document.getElementById('sel-st-rate');

  const amrtfTools = document.getElementById('st-amrtf-tools');
  const lamrimTools = document.getElementById('st-lamrim-tools');
  const selScroll = document.getElementById('sel-st-scroll');
  const chkSpeech = document.getElementById('chk-st-speech');
  const btnVideoMode = document.getElementById('btn-st-video-mode');
  const intvWrap = document.getElementById('st-intv-wrap');
  const selIntvA = document.getElementById('sel-st-intv-a');
  const selIntvB = document.getElementById('sel-st-intv-b');
  const chkIntvLoop = document.getElementById('chk-st-intv-loop');
  const btnIntvRun = document.getElementById('btn-st-intv-run');
  const btnSaveDef = document.getElementById('btn-st-save-def');
  const chkAutoCut = document.getElementById('chk-st-autocut');
  const btnOpenOrig = document.getElementById('btn-st-open-orig');

  let activeSlot = 'pvw';
  let userPinnedSlot = false;
  let isSeeking = false;
  let lastMarkerSig = '';
  let lastMarkerSource = '';

  function updateIntervalOptionsConstraints(changedTarget = 'init') {
    if (!selIntvA || !selIntvB || !selIntvA.options.length || !selIntvB.options.length) return;
    let s = Number(selIntvA.value) || 0;
    const e = Number(selIntvB.value) || 0;
    if (changedTarget === 'start' || changedTarget === 'init') {
      let validEndFound = false;
      Array.from(selIntvB.options).forEach((opt) => {
        const val = Number(opt.value) || 0;
        const shouldDisable = val <= s;
        opt.disabled = shouldDisable;
        if (!shouldDisable && val === e) validEndFound = true;
      });
      if (!validEndFound) {
        const nextValid = Array.from(selIntvB.options).find((opt) => !opt.disabled);
        if (nextValid) selIntvB.value = nextValid.value;
      }
      const totalStarts = selIntvA.options.length;
      Array.from(selIntvA.options).forEach((opt, idx) => {
        opt.disabled = idx === totalStarts - 1 && totalStarts > 1;
      });
    } else if (changedTarget === 'end') {
      let validStartFound = false;
      Array.from(selIntvA.options).forEach((opt) => {
        const val = Number(opt.value) || 0;
        const shouldDisable = val >= e;
        opt.disabled = shouldDisable;
        if (!shouldDisable && val === s) validStartFound = true;
      });
      if (!validStartFound) {
        const validStarts = Array.from(selIntvA.options).filter((opt) => !opt.disabled);
        if (validStarts.length > 0) {
          selIntvA.value = validStarts[validStarts.length - 1].value;
          s = Number(selIntvA.value) || 0;
        }
      }
    }
  }

  selIntvA?.addEventListener('change', () => updateIntervalOptionsConstraints('start'));
  selIntvB?.addEventListener('change', () => updateIntervalOptionsConstraints('end'));

  function resolveEffectiveSlot(st) {
    if (!st) return activeSlot;
    const pvwWeb = st.pvw?.type === 'web';
    const pgmWeb = st.pgm?.type === 'web';
    if (!userPinnedSlot) {
      if (pgmWeb && !pvwWeb) activeSlot = 'pgm';
      else if (pvwWeb && !pgmWeb) activeSlot = 'pvw';
    }
    return activeSlot;
  }

  btnSlotPvw?.addEventListener('click', () => { activeSlot = 'pvw'; userPinnedSlot = true; render(getState()); });
  btnSlotPgm?.addEventListener('click', () => { activeSlot = 'pgm'; userPinnedSlot = true; render(getState()); });

  btnRew?.addEventListener('click', () => sendCmd({ cmd: 'MEDIA_CONTROL', slot: activeSlot, action: 'seekRelative', time: -5 }));
  btnPlay?.addEventListener('click', () => sendCmd({ cmd: 'MEDIA_CONTROL', slot: activeSlot, action: 'toggle' }));
  btnFwd?.addEventListener('click', () => sendCmd({ cmd: 'MEDIA_CONTROL', slot: activeSlot, action: 'seekRelative', time: 5 }));

  rngSeek?.addEventListener('pointerdown', () => { isSeeking = true; });
  rngSeek?.addEventListener('change', () => {
    isSeeking = false;
    const sec = Number(rngSeek.value) || 0;
    sendCmd({ cmd: 'MEDIA_CONTROL', slot: activeSlot, action: 'seek', time: sec });
  });

  selRate?.addEventListener('change', () => {
    const rate = Number(selRate.value) || 1.0;
    const st = getState();
    const slotObj = st?.[activeSlot];
    if (slotObj?.type === 'web' && isAmrtfUrl(slotObj.source)) {
      sendCmd({ cmd: 'AMRTF_SET_PREFS', slot: activeSlot, playbackRate: rate });
    } else {
      sendCmd({ cmd: 'MEDIA_CONTROL', slot: activeSlot, action: 'setRate', rate });
    }
  });

  document.querySelectorAll('.st-theme-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      sendCmd({ cmd: 'AMRTF_SET_PREFS', slot: activeSlot, theme: btn.dataset.theme });
    });
  });

  document.getElementById('btn-st-font-down')?.addEventListener('click', () => {
    sendCmd({ cmd: 'AMRTF_SET_PREFS', slot: activeSlot, fontDelta: -0.1 });
  });
  document.getElementById('btn-st-font-up')?.addEventListener('click', () => {
    sendCmd({ cmd: 'AMRTF_SET_PREFS', slot: activeSlot, fontDelta: 0.1 });
  });

  selScroll?.addEventListener('change', () => {
    sendCmd({ cmd: 'AMRTF_SET_PREFS', slot: activeSlot, scrollMode: Number(selScroll.value) });
  });

  chkSpeech?.addEventListener('change', () => {
    sendCmd({ cmd: 'AMRTF_SET_PREFS', slot: activeSlot, speechMode: Boolean(chkSpeech.checked) });
  });

  btnVideoMode?.addEventListener('click', () => {
    const st = getState();
    const cur = normalizeAmrtfPrefs(st?.[activeSlot]?.meta?.amrtfPrefs, st?.studyPrefs?.amrtfDefaultStyle);
    sendCmd({ cmd: 'AMRTF_SET_PREFS', slot: activeSlot, showVideoFrame: !cur.showVideoFrame });
  });

  btnSaveDef?.addEventListener('click', async () => {
    const res = await sendCmd({ cmd: 'AMRTF_SAVE_DEFAULT', slot: activeSlot });
    if (res?.ok) setStatusBanner?.('已將目前大慈恩閱讀設定存為新講次預設值');
  });

  btnIntvRun?.addEventListener('click', () => {
    const st = getState();
    const dk = st?.[activeSlot]?.webDeckKey ? st.webDecks?.[st[activeSlot].webDeckKey] : null;
    if (dk?.interval?.active) {
      sendCmd({ cmd: 'AMRTF_INTERVAL', slot: activeSlot, action: 'stop' });
      return;
    }
    const startSec = Number(selIntvA?.value) || 0;
    const endSec = Number(selIntvB?.value) || 0;
    if (endSec <= startSec) {
      setStatusBanner?.('訖點 B 必須晚於起點 A');
      return;
    }
    sendCmd({ cmd: 'AMRTF_INTERVAL', slot: activeSlot, action: 'start', startSec, endSec, loop: Boolean(chkIntvLoop?.checked) });
  });

  chkIntvLoop?.addEventListener('change', () => {
    const st = getState();
    const dk = st?.[activeSlot]?.webDeckKey ? st.webDecks?.[st[activeSlot].webDeckKey] : null;
    if (dk?.interval?.active) {
      sendCmd({ cmd: 'AMRTF_INTERVAL', slot: activeSlot, action: 'set_loop', loop: Boolean(chkIntvLoop.checked) });
    }
  });

  document.querySelectorAll('.st-wtext-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sz = btn.dataset.wsize;
      const d = Number(btn.dataset.wdelta || 0);
      if (sz) sendCmd({ cmd: 'WEB_TEXT_SIZE', slot: activeSlot, textSize: sz });
      else if (d) sendCmd({ cmd: 'WEB_TEXT_SIZE', slot: activeSlot, delta: d });
    });
  });

  chkAutoCut?.addEventListener('change', () => {
    sendCmd({ cmd: 'WEB_SET_AUTOPLAY', enabled: Boolean(chkAutoCut.checked) });
  });

  btnOpenOrig?.addEventListener('click', () => {
    window.open('https://lamrim-study-helper.pages.dev/', '_blank', 'width=960,height=720');
  });

  function render(state) {
    if (!state) return;
    const slot = resolveEffectiveSlot(state);
    btnSlotPvw?.classList.toggle('btn-active-green', slot === 'pvw');
    btnSlotPgm?.classList.toggle('btn-active-red', slot === 'pgm');

    const slotObj = state[slot];
    const isWeb = slotObj?.type === 'web';
    const isAmrtf = isWeb && isAmrtfUrl(slotObj.source);
    if (lblTarget) lblTarget.textContent = isWeb ? slotObj.title : '（目前槽位非網頁）';

    const dk = slotObj?.webDeckKey ? state.webDecks?.[slotObj.webDeckKey] : null;
    if (btnPlay) setIconText(btnPlay, dk?.isPlaying ? 'pause' : 'play', dk?.isPlaying ? '暫停' : '播放');
    if (lblTime) lblTime.textContent = `${fmtTime(dk?.currentTime)} / ${fmtTime(dk?.duration)}`;
    if (rngSeek && !isSeeking) {
      rngSeek.max = String(Math.max(1, Math.floor(dk?.duration || 0)));
      rngSeek.value = String(Math.floor(dk?.currentTime || 0));
      rngSeek.disabled = !isWeb || !(dk?.duration > 0);
    }

    if (amrtfTools) amrtfTools.hidden = !isAmrtf;
    if (lamrimTools) lamrimTools.hidden = isAmrtf;

    const prefs = normalizeAmrtfPrefs(slotObj?.meta?.amrtfPrefs, state.studyPrefs?.amrtfDefaultStyle);
    if (selRate && document.activeElement !== selRate) {
      selRate.value = String(isAmrtf ? prefs.playbackRate : (dk?.playbackRate || 1));
    }
    document.querySelectorAll('.st-theme-btn').forEach((b) => b.classList.toggle('btn-dark', b.dataset.theme === prefs.theme));
    if (selScroll && document.activeElement !== selScroll) selScroll.value = String(prefs.scrollMode);
    if (chkSpeech) chkSpeech.checked = Boolean(prefs.speechMode);
    if (btnVideoMode) {
      setIconText(btnVideoMode, prefs.showVideoFrame ? 'film' : 'book-open', prefs.showVideoFrame ? '全影像' : '全文字');
      btnVideoMode.classList.toggle('btn-dark', Boolean(prefs.showVideoFrame));
    }
    const markers = Array.isArray(dk?.markers) ? dk.markers : [];
    if (intvWrap) intvWrap.hidden = !isAmrtf || markers.length < 2;
    if (isAmrtf && markers.length >= 2 && selIntvA && selIntvB) {
      const sig = `${slotObj.source}|${markers.length}`;
      if (sig !== lastMarkerSig) {
        const sameSource = slotObj.source === lastMarkerSource;
        const prevA = sameSource ? selIntvA.value : '';
        const prevB = sameSource ? selIntvB.value : '';
        lastMarkerSig = sig;
        lastMarkerSource = slotObj.source;
        const opts = markers.map((m) => `<option value="${m.time}">${m.label || fmtTime(m.time)}</option>`).join('');
        selIntvA.innerHTML = opts;
        selIntvB.innerHTML = opts;
        const hasPrevA = prevA && Array.from(selIntvA.options).some((o) => o.value === prevA);
        const hasPrevB = prevB && Array.from(selIntvB.options).some((o) => o.value === prevB);
        selIntvA.value = hasPrevA ? prevA : String(markers[0].time);
        selIntvB.value = hasPrevB ? prevB : String(markers[markers.length - 1].time);
        updateIntervalOptionsConstraints('init');
      }
      if (btnIntvRun) {
        const on = Boolean(dk?.interval?.active);
        setIconText(btnIntvRun, on ? 'square' : 'play', on ? '停區間' : '區間');
        btnIntvRun.classList.toggle('btn-active-red', on);
      }
    }
    if (chkAutoCut) chkAutoCut.checked = Boolean(state.studyPrefs?.webAutoPlayOnCut);
    const curWSize = slotObj?.meta?.webTextPrefs?.textSize || 'large';
    document.querySelectorAll('.st-wtext-btn[data-wsize]').forEach((b) => {
      b.classList.toggle('btn-dark', b.dataset.wsize === curWSize);
    });
  }

  return { render };
}
