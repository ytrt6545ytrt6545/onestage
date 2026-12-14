/**
 * OneStage (壹舞台) — 單一共享純 Web DSK 疊加渲染模組 (Stage 與 Console 監視器 100% 同源)
 * 增量更新 DOM 屬性與文字，絕不執行 innerHTML = '' 拆建節點，徹底根除 CUT 時疊加層閃爍！
 */

export function mountDskElements(container) {
  container.innerHTML = `
    <div class="dsk-clock" data-pos="top-right" hidden>
      <span class="dsk-clock-dot"></span>
      <span class="dsk-clock-time">--:--:--</span>
    </div>
    <div class="dsk-countdown" hidden>
      <span class="dsk-cd-label">倒數計時</span>
      <span class="dsk-cd-value">05:00</span>
    </div>
    <div class="dsk-card" data-theme="bauhaus-dark" hidden>
      <div class="dsk-card-accent"></div>
      <div class="dsk-card-body">
        <div class="dsk-card-title"></div>
        <div class="dsk-card-subtitle"></div>
      </div>
    </div>
  `;

  return {
    clockEl: container.querySelector('.dsk-clock'),
    clockTimeEl: container.querySelector('.dsk-clock-time'),
    cdEl: container.querySelector('.dsk-countdown'),
    cdLabelEl: container.querySelector('.dsk-cd-label'),
    cdValueEl: container.querySelector('.dsk-cd-value'),
    cardEl: container.querySelector('.dsk-card'),
    cardTitleEl: container.querySelector('.dsk-card-title'),
    cardSubEl: container.querySelector('.dsk-card-subtitle')
  };
}

export function updateDskElements(refs, dskState, nowMs = Date.now()) {
  if (!refs || !dskState) return;

  // 1. 現在時間角標
  const clock = dskState.clock || {};
  refs.clockEl.hidden = !clock.visible;
  if (clock.visible) {
    if (refs.clockEl.dataset.pos !== (clock.position || 'top-right')) {
      refs.clockEl.dataset.pos = clock.position || 'top-right';
    }
    const d = new Date(nowMs);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    const txt = `${hh}:${mm}:${ss}`;
    if (refs.clockTimeEl.textContent !== txt) refs.clockTimeEl.textContent = txt;
  }

  // 2. 倒數計時器
  const cd = dskState.countdown || {};
  refs.cdEl.hidden = !cd.visible;
  if (cd.visible) {
    const lbl = cd.label || '倒數計時';
    if (refs.cdLabelEl.textContent !== lbl) refs.cdLabelEl.textContent = lbl;

    const remainMs = Math.max(0, (cd.endAtMs || 0) - nowMs);
    let valTxt;
    if (remainMs <= 0) {
      valTxt = cd.expiredText || '時間到';
      refs.cdEl.dataset.expired = '1';
    } else {
      refs.cdEl.dataset.expired = '0';
      const totalSec = Math.ceil(remainMs / 1000);
      const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
      const s = String(totalSec % 60).padStart(2, '0');
      valTxt = `${m}:${s}`;
    }
    if (refs.cdValueEl.textContent !== valTxt) refs.cdValueEl.textContent = valTxt;
  }

  // 3. 下三分之一標題字卡
  const card = dskState.card || {};
  refs.cardEl.hidden = !card.visible;
  if (card.visible) {
    const theme = card.theme || 'bauhaus-dark';
    if (refs.cardEl.dataset.theme !== theme) refs.cardEl.dataset.theme = theme;
    if (refs.cardTitleEl.textContent !== (card.title || '')) {
      refs.cardTitleEl.textContent = card.title || '';
    }
    const sub = card.subtitle || '';
    refs.cardSubEl.hidden = !sub;
    if (refs.cardSubEl.textContent !== sub) {
      refs.cardSubEl.textContent = sub;
    }
  }
}
