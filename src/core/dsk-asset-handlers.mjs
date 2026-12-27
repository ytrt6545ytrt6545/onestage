/**
 * OneStage (壹舞台) — 0-DOM DSK 自訂素材指令處理器（T-05）
 * 實際讀寫檔案的是主進程 dsk-assets 卡匣，這裡只透過 DSK_ASSET_OP effect 呼叫並維護 state.dsk.assets。
 */

import { FAVORITE_SLOTS, normalizeFavorites, normalizeFontId, isUserFontId, isUserBackdropId } from './overlay-design.mjs';
import { syncDskDraftAfterLiveChange } from './dsk-draft-handlers.mjs';
import { fail } from './stage-handler-utils.mjs';

const TARGET_KEY = { clock: 'clock', countdown: 'countdown', card: 'card' };
const FAV_CHANNEL = { clock: 'clk', countdown: 'tmr', card: 'card' };

export function emptyDskAssets() {
  return { fonts: [], backdrops: [] };
}

/** 刪除素材後，把仍引用它的時鐘／倒數／字卡退回預設，避免舞台指向不存在的檔案 */
function detachAsset(state, assetId) {
  for (const key of ['clock', 'countdown', 'card']) {
    const t = state.dsk[key];
    if (t.fontId === assetId) t.fontId = 'system';
    if (t.backdrop === assetId) t.backdrop = '';
  }
}

async function runOp(ctx, op, params, errCode) {
  const { state, onEffect } = ctx;
  if (!onEffect) return fail('ASSET_EFFECT_UNAVAILABLE', '目前環境沒有素材倉庫（需主進程）', state);
  const out = await onEffect({ type: 'DSK_ASSET_OP', op, ...params });
  if (!out || out.error) return fail(out?.code || errCode, out?.error || '素材操作失敗', state);
  if (out.assets) state.dsk.assets = out.assets;
  return out;
}

async function applyAsset(ctx) {
  const { state, payload, onEffect } = ctx;
  const assets = state.dsk.assets || emptyDskAssets();
  const isFont = isUserFontId(payload.assetId);
  const isImg = isUserBackdropId(payload.assetId);
  const exists = isFont ? assets.fonts.some((f) => f.id === payload.assetId) : isImg && assets.backdrops.some((b) => b.id === payload.assetId);
  if (!exists) return fail('ASSET_NOT_FOUND', `找不到自訂素材 ${payload.assetId}`, state);
  if (isImg && payload.target === 'card') {
    return fail('ASSET_TARGET_MISMATCH', '字卡沒有背景圖欄位，背景圖只能套用到時鐘或倒數', state);
  }

  const target = state.dsk[TARGET_KEY[payload.target]];
  if (isFont) {
    target.fontId = normalizeFontId(payload.assetId);
  } else {
    target.backdrop = payload.assetId;
    // 小膠囊版式不畫背景，沒指定版式時自動改成牌匾，否則「套用了卻看不到」
    target.layout = payload.layout || ((target.layout === 'box' || target.layout === 'bare') ? 'plaque' : target.layout);
  }
  if (typeof payload.visible === 'boolean') target.visible = payload.visible;

  if (typeof payload.favoriteSlot === 'number') {
    const favs = normalizeFavorites(state.dskFavorites);
    const idx = Math.max(0, Math.min(FAVORITE_SLOTS - 1, Math.trunc(payload.favoriteSlot)));
    favs.channels[FAV_CHANNEL[payload.target]][isFont ? 'font' : 'backdrop'][idx] = payload.assetId;
    state.dskFavorites = favs;
    if (onEffect) await onEffect({ type: 'DSK_FAVORITES_PERSIST', favorites: structuredClone(favs) });
  }
  syncDskDraftAfterLiveChange(state);
  return {
    handled: true,
    result: { assetId: payload.assetId, target: payload.target, applied: structuredClone(target), favoriteSlot: payload.favoriteSlot ?? null }
  };
}

export async function handleDskAssetCommand({ cmd, payload, state, onEffect }) {
  const ctx = { state, payload, onEffect };
  state.dsk.assets ||= emptyDskAssets();
  switch (cmd) {
    case 'DSK_ASSET_IMPORT_IMAGE':
    case 'DSK_ASSET_IMPORT_FONT':
    case 'DSK_ASSET_WEBFONT': {
      const op = cmd === 'DSK_ASSET_IMPORT_IMAGE' ? 'importImage' : cmd === 'DSK_ASSET_IMPORT_FONT' ? 'importFont' : 'webFont';
      const out = await runOp(ctx, op, payload, 'ASSET_IMPORT_FAILED');
      if (out.handled) return out;
      return { handled: true, result: { asset: out.asset, assets: structuredClone(state.dsk.assets) } };
    }
    case 'DSK_ASSET_REMOVE': {
      const out = await runOp(ctx, 'remove', { assetId: payload.assetId }, 'ASSET_REMOVE_FAILED');
      if (out.handled) return out;
      detachAsset(state, payload.assetId);
      syncDskDraftAfterLiveChange(state, { detachedAssetId: payload.assetId });
      return { handled: true, result: { removed: payload.assetId, assets: structuredClone(state.dsk.assets) } };
    }
    case 'DSK_ASSET_APPLY':
      return applyAsset(ctx);
    case 'DSK_ASSET_LIST': {
      const out = await runOp(ctx, 'list', {}, 'ASSET_LIST_FAILED');
      if (out.handled) return out;
      return { handled: true, result: { assets: structuredClone(state.dsk.assets) } };
    }
    case 'DSK_ASSET_CATALOG': {
      const out = await runOp(ctx, 'catalog', { tcOnly: Boolean(payload.tcOnly) }, 'ASSET_CATALOG_FAILED');
      if (out.handled) return out;
      return { handled: true, result: { online: out.online, families: out.families } };
    }
    case 'DSK_ASSET_LOCAL_FONTS': {
      const out = await runOp(ctx, 'localFonts', {}, 'ASSET_LOCAL_FONTS_FAILED');
      if (out.handled) return out;
      return { handled: true, result: { localFonts: out.localFonts } };
    }
    default:
      return { handled: false };
  }
}
