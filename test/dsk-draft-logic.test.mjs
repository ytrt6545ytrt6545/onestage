import test from 'node:test';
import assert from 'node:assert/strict';
import { createStageStore } from '../src/core/stage-store.mjs';
import {
  DEFAULT_DSK_SPLIT_RATIO,
  applyAnchorToDraft,
  applyTemplateToDraft,
  buildCommitCommands,
  buildPreviewDskState,
  clampSplitRatio,
  extractChannelDraft,
  isDraftDirty
} from '../src/core/dsk-draft-logic.mjs';

test('DSK 2.0：clampSplitRatio 夾限與預設值', () => {
  assert.equal(clampSplitRatio(0.1), 0.3);
  assert.equal(clampSplitRatio(0.95), 0.72);
  assert.equal(clampSplitRatio(0.55), 0.55);
  assert.equal(clampSplitRatio(NaN), DEFAULT_DSK_SPLIT_RATIO);
});

test('DSK 2.0：extractChannelDraft / isDraftDirty 精準區分 timingChanged 與外觀修改', () => {
  const live = {
    countdown: {
      visible: true, timerMode: 'duration', durationSec: 300, targetTime: '',
      label: '距離開講', expiredText: '時間到', autoHideOnExpire: false,
      layout: 'box', fontId: 'serif', theme: 'gold-classic', backdrop: '', heading: '距離開講',
      posX: 16, posY: 10, scale: 1
    }
  };
  const draft = extractChannelDraft(live, 'tmr');
  assert.deepEqual(isDraftDirty(draft, live.countdown, 'tmr'), { dirty: false, timingChanged: false });

  // 僅改標題與位置 -> dirty=true, timingChanged=false
  const editedStyle = { ...draft, label: '休息五分鐘', posX: 86, posY: 12 };
  assert.deepEqual(isDraftDirty(editedStyle, live.countdown, 'tmr'), { dirty: true, timingChanged: false });

  // 改倒數秒數 -> dirty=true, timingChanged=true
  const editedTime = { ...draft, durationSec: 600 };
  assert.deepEqual(isDraftDirty(editedTime, live.countdown, 'tmr'), { dirty: true, timingChanged: true });
});

test('DSK 2.0：applyTemplateToDraft 保留使用者自訂標題；applyAnchorToDraft 離開全螢幕自動切回可用版面', () => {
  const draft = extractChannelDraft({ countdown: { label: '午間共修' } }, 'tmr');
  const next = applyTemplateToDraft(draft, { id: 'hero-lotus', layout: 'hero', fontId: 'serif', theme: 'gold-classic', backdrop: 'lotus', heading: '法會即將開始' }, 'tmr');
  assert.equal(next.layout, 'hero');
  assert.equal(next.label, '午間共修');
  assert.equal(next.heading, '午間共修');
  assert.equal(next.backdrop, 'lotus');

  const anchored = applyAnchorToDraft(next, 'top-right', 'tmr');
  assert.equal(anchored.layout, 'box');
  assert.equal(anchored.posX, 86);
  assert.equal(anchored.posY, 12);
});

test('DSK 2.0：buildCommitCommands 播出中只改樣式時不帶 seconds/targetTime，讓線上倒數無縫續跑', async () => {
  let fakeNow = 5_000_000;
  const store = createStageStore({ now: () => fakeNow });
  const initialDraft = extractChannelDraft({}, 'tmr');

  // 1) 未上屏首次推送：必須帶 seconds
  const firstCmds = buildCommitCommands('tmr', initialDraft, store.getState().dsk.countdown, { targetVisible: true, fadeMs: 450 });
  const firstCdCmd = firstCmds.find((c) => c.cmd === 'DSK_SET_COUNTDOWN');
  assert.equal(firstCdCmd.seconds, 300);
  for (const c of firstCmds) await store.dispatch(c);

  const origEnd = store.getState().dsk.countdown.endAtMs;
  assert.equal(origEnd, fakeNow + 300_000);

  // 時間往前走 40 秒
  fakeNow += 40_000;

  // 2) 播出中只改標題與位置：不得重設 endAtMs
  const styleDraft = { ...extractChannelDraft(store.getState().dsk, 'tmr'), label: '改標題不重置', posX: 80, posY: 20 };
  const updateCmds = buildCommitCommands('tmr', styleDraft, store.getState().dsk.countdown, { targetVisible: true, fadeMs: 450 });
  const updateCdCmd = updateCmds.find((c) => c.cmd === 'DSK_SET_COUNTDOWN');
  assert.equal('seconds' in updateCdCmd, false);
  assert.equal('targetTime' in updateCdCmd, false);
  for (const c of updateCmds) await store.dispatch(c);

  assert.equal(store.getState().dsk.countdown.label, '改標題不重置');
  assert.equal(store.getState().dsk.countdown.endAtMs, origEnd, '僅更新樣式／標題／位置不得重置線上倒數秒數');

  // 3) 播出中真的修改倒數時間：才重置 endAtMs
  const timeDraft = { ...extractChannelDraft(store.getState().dsk, 'tmr'), durationSec: 600 };
  const timeCmds = buildCommitCommands('tmr', timeDraft, store.getState().dsk.countdown, { targetVisible: true, fadeMs: 450 });
  assert.equal(timeCmds.find((c) => c.cmd === 'DSK_SET_COUNTDOWN').seconds, 600);
  for (const c of timeCmds) await store.dispatch(c);
  assert.equal(store.getState().dsk.countdown.endAtMs, fakeNow + 600_000);
});

test('DSK 2.0：buildPreviewDskState 未上屏時預覽精確停在草稿設定分秒，播出中未改時間時即時跟隨線上跳秒', () => {
  const nowMs = 1_000_000;
  const offLive = { countdown: { visible: false, durationSec: 300, endAtMs: 0 } };
  const draft = { ...extractChannelDraft(offLive, 'tmr'), durationSec: 600 };
  const prevOff = buildPreviewDskState(offLive, 'tmr', draft, nowMs);
  assert.equal(prevOff.countdown.visible, true);
  assert.equal(prevOff.countdown.paused, true);
  assert.equal(prevOff.countdown.pausedRemainMs, 600_000);

  const onLive = { countdown: { visible: true, timerMode: 'duration', durationSec: 300, targetTime: '', paused: false, endAtMs: nowMs + 123_000 } };
  const cleanDraft = extractChannelDraft(onLive, 'tmr');
  const prevOn = buildPreviewDskState(onLive, 'tmr', cleanDraft, nowMs);
  assert.equal(prevOn.countdown.paused, false);
  assert.equal(prevOn.countdown.endAtMs, nowMs + 123_000);
});

test('DSK 2.0：DSK_SAVE_FAVORITE 可直接帶入草稿外觀儲存套裝，無須先推上大螢幕', async () => {
  const store = createStageStore({});
  assert.equal(store.getState().dsk.countdown.visible, false);
  const res = await store.dispatch({
    cmd: 'DSK_SAVE_FAVORITE',
    channel: 'tmr',
    slotIndex: 1,
    saveAsTemplateLabel: '草稿套裝',
    layout: 'ring',
    fontId: 'bebas',
    theme: 'broadcast-red',
    backdrop: '',
    heading: '討論倒數'
  });
  assert.equal(res.ok, true);
  assert.equal(store.getState().dsk.countdown.visible, false, '存套裝不應影響大螢幕');
  const savedId = store.getState().dskFavorites.channels.tmr.template[1];
  const tpl = store.getState().dskFavorites.templates.find((t) => t.id === savedId);
  assert.ok(tpl);
  assert.equal(tpl.layout, 'ring');
  assert.equal(tpl.fontId, 'bebas');
  assert.equal(tpl.theme, 'broadcast-red');
});

test('DSK 2.0：textColor 正規化、經 buildCommitCommands 下發、跟隨主題與存入套裝', async () => {
  const { normalizeTextColor } = await import('../src/core/overlay-design.mjs');
  assert.equal(normalizeTextColor('#38BDF8'), '#38bdf8');
  assert.equal(normalizeTextColor('not-a-color'), '');
  assert.equal(normalizeTextColor(''), '');

  const store = createStageStore({});
  const draft = { ...extractChannelDraft({}, 'tmr'), textColor: '#38bdf8' };
  const cmds = buildCommitCommands('tmr', draft, store.getState().dsk.countdown, { targetVisible: true, fadeMs: 0 });
  for (const c of cmds) await store.dispatch(c);
  assert.equal(store.getState().dsk.countdown.textColor, '#38bdf8');

  const favRes = await store.dispatch({
    cmd: 'DSK_SAVE_FAVORITE',
    channel: 'tmr',
    slotIndex: 2,
    saveAsTemplateLabel: '天藍倒數',
    layout: 'plaque',
    fontId: 'sans',
    theme: 'dark-glass',
    textColor: '#38bdf8',
    backdrop: ''
  });
  assert.equal(favRes.ok, true);
  const savedId = store.getState().dskFavorites.channels.tmr.template[2];
  const tpl = store.getState().dskFavorites.templates.find((t) => t.id === savedId);
  assert.equal(tpl.textColor, '#38bdf8');

  // 清空恢復跟隨主題
  const clearDraft = { ...extractChannelDraft(store.getState().dsk, 'tmr'), textColor: '' };
  for (const c of buildCommitCommands('tmr', clearDraft, store.getState().dsk.countdown, { targetVisible: true, fadeMs: 0 })) {
    await store.dispatch(c);
  }
  assert.equal(store.getState().dsk.countdown.textColor, '');
});

test('DSK 2.0：bare（無框純字）版型支援且自動清掉多餘背景', async () => {
  const { normalizeOverlayDesign } = await import('../src/core/overlay-design.mjs');
  assert.equal(normalizeOverlayDesign({ layout: 'bare', backdrop: 'lotus' }, 'countdown').backdrop, '');
  const store = createStageStore({});
  const r1 = await store.dispatch({ cmd: 'DSK_SET_COUNTDOWN', visible: true, layout: 'bare', backdrop: 'night', seconds: 120 });
  assert.equal(r1.ok, true);
  assert.equal(store.getState().dsk.countdown.layout, 'bare');
  assert.equal(store.getState().dsk.countdown.backdrop, '');
  const r2 = await store.dispatch({ cmd: 'DSK_SET_CLOCK', visible: true, layout: 'bare' });
  assert.equal(r2.ok, true);
  assert.equal(store.getState().dsk.clock.layout, 'bare');
});

test('DSK 2.0：shadowStyle 五檔正規化、舊 glow 相容、手動陰影參數下發與存入套裝', async () => {
  const { normalizeShadowStyle, buildCustomShadowCss } = await import('../src/core/overlay-design.mjs');
  assert.equal(normalizeShadowStyle('none'), 'none');
  assert.equal(normalizeShadowStyle('outline'), 'outline');
  assert.equal(normalizeShadowStyle('glow'), 'custom');
  assert.equal(normalizeShadowStyle('invalid-x'), 'soft');

  const glowCss = buildCustomShadowCss({ shadowColor: '#f59e0b', shadowBlur: 75, shadowOffset: 0 });
  assert.ok(glowCss.textShadow.includes('#f59e0b') && glowCss.textShadow.startsWith('0 0 '));
  const dropCss = buildCustomShadowCss({ shadowColor: '#000000', shadowBlur: 40, shadowOffset: 50 });
  assert.ok(!dropCss.textShadow.startsWith('0 0 '));

  const store = createStageStore({});
  const draft = { ...extractChannelDraft({}, 'tmr'), shadowStyle: 'custom', shadowColor: '#f59e0b', shadowBlur: 75, shadowOffset: 0 };
  for (const c of buildCommitCommands('tmr', draft, store.getState().dsk.countdown, { targetVisible: true, fadeMs: 0 })) {
    await store.dispatch(c);
  }
  assert.equal(store.getState().dsk.countdown.shadowStyle, 'custom');
  assert.equal(store.getState().dsk.countdown.shadowColor, '#f59e0b');
  assert.equal(store.getState().dsk.countdown.shadowBlur, 75);
  assert.equal(store.getState().dsk.countdown.shadowOffset, 0);

  const fav = await store.dispatch({
    cmd: 'DSK_SAVE_FAVORITE',
    channel: 'tmr',
    slotIndex: 0,
    saveAsTemplateLabel: '手動陰影套裝',
    layout: 'bare',
    fontId: 'sans',
    theme: 'text-shadow',
    shadowStyle: 'custom',
    shadowColor: '#f59e0b',
    shadowBlur: 75,
    shadowOffset: 0
  });
  assert.equal(fav.ok, true);
  const id = store.getState().dskFavorites.channels.tmr.template[0];
  const saved = store.getState().dskFavorites.templates.find((t) => t.id === id);
  assert.equal(saved.shadowStyle, 'custom');
  assert.equal(saved.shadowColor, '#f59e0b');
  assert.equal(saved.shadowBlur, 75);
  assert.equal(saved.shadowOffset, 0);
});

test('DSK 2.0：全新安裝出廠預設即為倒數「清新無框」與時間「簡約無框」', () => {
  const store = createStageStore({});
  const st = store.getState();
  assert.equal(st.dsk.countdown.layout, 'bare');
  assert.equal(st.dsk.countdown.fontId, 'sans');
  assert.equal(st.dsk.countdown.shadowStyle, 'custom');
  assert.equal(st.dsk.countdown.shadowColor, '#000000');
  assert.equal(st.dsk.countdown.shadowBlur, 30);
  assert.equal(st.dsk.countdown.shadowOffset, 13);
  assert.equal(st.dsk.countdown.heading, '倒數計時');

  assert.equal(st.dsk.clock.layout, 'bare');
  assert.equal(st.dsk.clock.fontId, 'round');
  assert.equal(st.dsk.clock.shadowStyle, 'custom');
  assert.equal(st.dsk.clock.shadowColor, '#000000');
  assert.equal(st.dsk.clock.shadowBlur, 32);
  assert.equal(st.dsk.clock.shadowOffset, 18);
  assert.equal(st.dsk.clock.heading, '現在時間');

  assert.equal(st.dskFavorites.channels.tmr.template[0], 'fresh-bare');
  assert.equal(st.dskFavorites.channels.clk.template[0], 'minimal-bare');
  assert.equal(isDraftDirty(extractChannelDraft(st.dsk, 'tmr'), st.dsk.countdown, 'tmr').dirty, false);
  assert.equal(isDraftDirty(extractChannelDraft(st.dsk, 'clk'), st.dsk.clock, 'clk').dirty, false);
});

test('AI 副駕安全閥：state.dskDraft 初始狀態、DSK_DRAFT_SET 不碰大螢幕與無效版型錯誤', async () => {
  const { getAiCapabilitySchema } = await import('../src/core/command-schema.mjs');
  const schema = getAiCapabilitySchema();
  assert.ok(schema.commands.DSK_DRAFT_SET);
  assert.ok(schema.commands.DSK_DRAFT_COMMIT);
  assert.ok(schema.commands.DSK_DRAFT_REVERT);
  assert.ok(schema.commands.DSK_APPLY_TEMPLATE.description.includes('fresh-bare'));
  assert.ok(schema.commands.DSK_APPLY_TEMPLATE.description.includes('minimal-bare'));
  assert.ok(schema.commands.DSK_SET_COUNTDOWN.description.includes('不重置'));

  const store = createStageStore({});
  const init = store.getState();
  assert.equal(init.dskDraft.activeChannel, 'tmr');
  assert.deepEqual(init.dskDraft.dirty, { tmr: false, clk: false, dsk1: false, dsk2: false });

  // 無效 templateId 必須明確拒絕
  const bad = await store.dispatch({ cmd: 'DSK_DRAFT_SET', channel: 'tmr', templateId: 'no-such-tpl' });
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'TEMPLATE_NOT_FOUND');

  // DSK_DRAFT_SET 支援 templateId + anchor + 細部覆蓋，自動切換 activeChannel 且絕不改動線上 state.dsk
  const res = await store.dispatch({
    cmd: 'DSK_DRAFT_SET',
    channel: 'clk',
    templateId: 'hero-lotus',
    anchor: 'top-left',
    heading: 'AI 排練時間',
    textColor: '#38bdf8',
    shadowStyle: 'custom',
    shadowColor: '#f59e0b',
    shadowBlur: 60,
    shadowOffset: 10
  });
  assert.equal(res.ok, true);
  const st = store.getState();
  assert.equal(st.dskDraft.activeChannel, 'clk');
  assert.equal(st.dskDraft.dirty.clk, true);
  assert.equal(st.dskDraft.channels.clk.layout, 'box', '從 hero 貼角應自動退回 box');
  assert.equal(st.dskDraft.channels.clk.posX, 14);
  assert.equal(st.dskDraft.channels.clk.heading, 'AI 排練時間');
  assert.equal(st.dskDraft.channels.clk.textColor, '#38bdf8');
  assert.equal(st.dskDraft.channels.clk.shadowColor, '#f59e0b');
  // 線上時鐘完全不被影響
  assert.equal(st.dsk.clock.visible, false);
  assert.equal(st.dsk.clock.heading, '現在時間');
  assert.equal(st.dsk.clock.textColor, '');
});

test('AI 副駕安全閥：DSK_DRAFT_COMMIT 不重置倒數、修改時間才重置；DSK_DRAFT_REVERT 與 resetStyle 隔離', async () => {
  let fakeNow = 9_000_000;
  const store = createStageStore({ now: () => fakeNow });

  // 初次草稿提交上屏
  await store.dispatch({ cmd: 'DSK_DRAFT_SET', channel: 'tmr', durationSec: 300, label: '第一段' });
  const c1 = await store.dispatch({ cmd: 'DSK_DRAFT_COMMIT', channel: 'tmr', fadeMs: 300 });
  assert.equal(c1.ok, true);
  const end1 = store.getState().dsk.countdown.endAtMs;
  assert.equal(store.getState().dsk.countdown.visible, true);
  assert.equal(store.getState().dsk.countdown.label, '第一段');
  assert.equal(store.getState().dskDraft.dirty.tmr, false);

  // 經過 25 秒，只改草稿標題與顏色並提交 → endAtMs 必須維持不變
  fakeNow += 25_000;
  await store.dispatch({ cmd: 'DSK_DRAFT_SET', channel: 'tmr', label: 'AI 建議標題', textColor: '#38bdf8', anchor: 'top-left' });
  assert.equal(store.getState().dsk.countdown.label, '第一段', '未提交前大螢幕維持舊標題');
  assert.equal(store.getState().dskDraft.dirty.tmr, true);

  await store.dispatch({ cmd: 'DSK_DRAFT_COMMIT', channel: 'tmr' });
  assert.equal(store.getState().dsk.countdown.label, 'AI 建議標題');
  assert.equal(store.getState().dsk.countdown.textColor, '#38bdf8');
  assert.equal(store.getState().dsk.countdown.endAtMs, end1, '未改時間不得重置倒數');
  assert.equal(store.getState().dskDraft.dirty.tmr, false);

  // 修改時間再提交 → endAtMs 才重置
  await store.dispatch({ cmd: 'DSK_DRAFT_SET', channel: 'tmr', durationSec: 600 });
  await store.dispatch({ cmd: 'DSK_DRAFT_COMMIT', channel: 'tmr' });
  assert.equal(store.getState().dsk.countdown.endAtMs, fakeNow + 600_000);

  // DSK_DRAFT_REVERT（還原線上）
  await store.dispatch({ cmd: 'DSK_DRAFT_SET', channel: 'tmr', label: '不要的修改' });
  assert.equal(store.getState().dskDraft.dirty.tmr, true);
  await store.dispatch({ cmd: 'DSK_DRAFT_REVERT', channel: 'tmr' });
  assert.equal(store.getState().dskDraft.channels.tmr.label, 'AI 建議標題');
  assert.equal(store.getState().dskDraft.dirty.tmr, false);

  // DSK_DRAFT_REVERT resetStyle=true → 只重設草稿為出廠預設，不動線上
  await store.dispatch({ cmd: 'DSK_DRAFT_REVERT', channel: 'tmr', resetStyle: true });
  assert.equal(store.getState().dskDraft.channels.tmr.label, '倒數計時');
  assert.equal(store.getState().dskDraft.dirty.tmr, true);
  assert.equal(store.getState().dsk.countdown.label, 'AI 建議標題', 'resetStyle 不應影響正在播出的大螢幕');
});

test('AI 副駕安全閥：線上 DSK_SET_* 同步乾淨草稿並保留髒草稿；DSK_ASSET_REMOVE 同步脫鉤草稿素材', async () => {
  const store = createStageStore({
    initialDskAssets: { fonts: [{ id: 'uf-1', label: '測試字型', url: '/dsk-assets/uf-1.ttf' }], backdrops: [{ id: 'ub-1', label: '測試底圖', url: '/dsk-assets/ub-1.png' }] },
    onEffect: async (eff) => {
      if (eff.type === 'DSK_ASSET_OP' && eff.op === 'remove') {
        return { assets: { fonts: [], backdrops: [] } };
      }
      return null;
    }
  });

  // tmr 保持乾淨，clk 設成髒草稿
  await store.dispatch({ cmd: 'DSK_DRAFT_SET', channel: 'clk', heading: '草稿中勿覆蓋', selectChannel: false });
  assert.equal(store.getState().dskDraft.activeChannel, 'tmr');
  assert.equal(store.getState().dskDraft.dirty.clk, true);

  // 線上直接改 tmr 與 clk
  await store.dispatch({ cmd: 'DSK_SET_COUNTDOWN', visible: true, label: '線上直改', fontId: 'uf-1', backdrop: 'ub-1', layout: 'plaque', seconds: 180 });
  await store.dispatch({ cmd: 'DSK_SET_CLOCK', visible: true, heading: '線上時間' });

  let st = store.getState();
  assert.equal(st.dskDraft.channels.tmr.label, '線上直改', '乾淨草稿應自動同步線上變動');
  assert.equal(st.dskDraft.dirty.tmr, false);
  assert.equal(st.dskDraft.channels.clk.heading, '草稿中勿覆蓋', '髒草稿不得被線上變動覆蓋');

  // 草稿 dsk1 掛上 uf-1，刪除 uf-1 後草稿也須自動脫鉤回 system
  await store.dispatch({ cmd: 'DSK_DRAFT_SET', channel: 'dsk1', fontId: 'uf-1', selectChannel: false });
  await store.dispatch({ cmd: 'DSK_ASSET_REMOVE', assetId: 'uf-1' });
  st = store.getState();
  assert.equal(st.dsk.countdown.fontId, 'system');
  assert.equal(st.dskDraft.channels.tmr.fontId, 'system');
  assert.equal(st.dskDraft.channels.dsk1.fontId, 'system');
});
