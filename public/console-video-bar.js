/**
 * OneStage (壹舞台) — PGM 監視器外部影片播完行為與主視覺控制列
 * - 位於 #pgm-video-seekbar 下方、不遮蓋監視器畫面
 * - 提供 4 種結尾選項：停在尾格 / 黑畫面 / 主視覺 / 循環
 * - 支援選取與清除主視覺圖片（全走 STAGE_MEDIA_SET 指令）
 */

const END_OPTIONS = [
  { value: 'hold', label: '⏸ 停在尾格', title: '影片播完停在最後一格（預設）' },
  { value: 'black', label: '⬛ 黑畫面', title: '影片播完自動開啟黑屏遮罩' },
  { value: 'keyvisual', label: '🖼️ 主視覺', title: '影片播完回到待機層（顯現主視覺圖片，無圖則純黑）' },
  { value: 'loop', label: '🔁 循環', title: '影片播完自動從頭重播' }
];

export function createVideoEndBarUi({ getState, sendCmd, setStatusBanner }) {
  const host = document.getElementById('pgm-video-end-bar');
  if (!host) {
    return { render() {} };
  }

  const label = document.createElement('span');
  label.className = 'video-end-label';
  label.textContent = '播完：';

  const optWrap = document.createElement('div');
  optWrap.className = 'video-end-opts';

  const optButtons = new Map();
  for (const opt of END_OPTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-xs video-end-btn';
    btn.dataset.action = opt.value;
    btn.textContent = opt.label;
    btn.title = opt.title;
    btn.onclick = async () => {
      const res = await sendCmd({ cmd: 'STAGE_MEDIA_SET', videoEndAction: opt.value });
      if (!res?.ok) return;
      if (opt.value === 'keyvisual' && !getState?.()?.stageMedia?.keyVisualSource) {
        setStatusBanner?.('⚠️ 已選「播完回主視覺」，但尚未設定主視覺圖片，請點右側「🖼️ 設定主視覺」選圖');
      } else {
        setStatusBanner?.(`✅ 影片播完動作已設為「${opt.label}」`);
      }
    };
    optButtons.set(opt.value, btn);
    optWrap.appendChild(btn);
  }

  const kvWrap = document.createElement('div');
  kvWrap.className = 'video-kv-wrap';

  const btnPickKv = document.createElement('button');
  btnPickKv.type = 'button';
  btnPickKv.className = 'btn btn-xs video-kv-btn';
  btnPickKv.textContent = '🖼️ 設定主視覺';
  btnPickKv.title = '挑選一張圖片作為舞台待機主視覺（亦可於素材庫圖片卡片直接設為主視覺）';
  btnPickKv.onclick = async () => {
    const fp = await window.onestage?.pickFile?.('image', 'keyvisual');
    if (!fp) return;
    const title = fp.split(/[\\/]/).pop() || '主視覺';
    const res = await sendCmd({ cmd: 'STAGE_MEDIA_SET', keyVisualSource: fp, keyVisualTitle: title });
    if (res?.ok) setStatusBanner?.(`🖼️ 已設定主視覺：${title}`);
  };

  const btnClearKv = document.createElement('button');
  btnClearKv.type = 'button';
  btnClearKv.className = 'btn btn-xs video-kv-clear';
  btnClearKv.textContent = '×';
  btnClearKv.title = '清除主視覺圖片（待機回到純黑）';
  btnClearKv.hidden = true;
  btnClearKv.onclick = async () => {
    const res = await sendCmd({ cmd: 'STAGE_MEDIA_SET', clearKeyVisual: true });
    if (res?.ok) setStatusBanner?.('🧹 已清除主視覺圖片');
  };

  kvWrap.append(btnPickKv, btnClearKv);
  host.append(label, optWrap, kvWrap);

  return {
    render(state) {
      const sm = state?.stageMedia || {};
      const action = sm.videoEndAction || 'hold';
      const hasVideo = state?.pgm?.type === 'video' || state?.pvw?.type === 'video';
      const hasKv = Boolean(sm.keyVisualSource);
      host.hidden = !hasVideo && !hasKv;

      for (const [val, btn] of optButtons.entries()) {
        btn.classList.toggle('btn-dark', val === action);
      }

      if (hasKv) {
        const shortName = (sm.keyVisualTitle || '主視覺').slice(0, 14);
        btnPickKv.textContent = `🖼️ ${shortName}`;
        btnPickKv.title = `目前主視覺：${sm.keyVisualTitle || sm.keyVisualSource}（點擊更換）`;
        btnClearKv.hidden = false;
      } else {
        btnPickKv.textContent = '🖼️ 設定主視覺';
        btnPickKv.title = '挑選一張圖片作為舞台待機主視覺';
        btnClearKv.hidden = true;
      }
    }
  };
}
