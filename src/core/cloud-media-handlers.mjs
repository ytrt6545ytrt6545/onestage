/**
 * OneStage (壹舞台) — 0-DOM 舞台媒體結尾行為、素材替換與雲端素材指令處理器
 * （STAGE_MEDIA_SET / LIBRARY_REPLACE_FILE / LIBRARY_CLOUD_SYNC / LIBRARY_CLOUD_DOWNLOAD）
 */

import { normalizeStageMedia } from './stage-media-logic.mjs';
import { fail } from './stage-handler-utils.mjs';

export async function handleCloudMediaCommand({ cmd, payload, state, onEffect }) {
  switch (cmd) {
    case 'STAGE_MEDIA_SET': {
      const prev = normalizeStageMedia(state.stageMedia);
      const nextRaw = {
        videoEndAction: payload.videoEndAction !== undefined ? payload.videoEndAction : prev.videoEndAction,
        keyVisualSource: payload.clearKeyVisual
          ? ''
          : (payload.keyVisualSource !== undefined ? payload.keyVisualSource : prev.keyVisualSource),
        keyVisualTitle: payload.clearKeyVisual
          ? ''
          : (payload.keyVisualTitle !== undefined ? payload.keyVisualTitle : prev.keyVisualTitle)
      };
      const next = normalizeStageMedia(nextRaw);
      state.stageMedia = next;
      if (onEffect) {
        await onEffect({ type: 'STAGE_MEDIA_PERSIST', stageMedia: structuredClone(next) });
      }
      return { handled: true, result: { stageMedia: structuredClone(next) } };
    }

    case 'LIBRARY_REPLACE_FILE': {
      const exists = state.library.some((it) => it.id === payload.libraryId);
      if (!exists) {
        return fail('LIBRARY_NOT_FOUND', `找不到素材「${payload.libraryId}」`, state);
      }
      if (!onEffect) {
        return fail('LIBRARY_EFFECT_UNAVAILABLE', '目前環境不支援替換素材檔案', state);
      }
      const res = await onEffect({
        type: 'LIBRARY_PERSIST_REPLACE',
        libraryId: payload.libraryId,
        source: payload.source
      });
      if (!res || res.ok === false || !res.item) {
        return fail(res?.code || 'LIBRARY_REPLACE_FAILED', res?.error || '替換素材檔案失敗', state);
      }
      if (res.items) state.library = res.items;
      const updated = res.item;
      // 同步更新流程中引用同一個 libraryId 的路徑，維持綁定不中斷
      for (const cue of state.rundown || []) {
        if (cue.libraryId === payload.libraryId || cue.id === `lib_${payload.libraryId}`) {
          cue.source = updated.source;
          cue.meta = { ...(cue.meta || {}), ...(updated.fileName ? { fileName: updated.fileName } : {}) };
        }
      }
      for (const sName of ['pvw', 'pgm']) {
        if (state[sName]?.libraryId === payload.libraryId) {
          state[sName].source = updated.source;
        }
      }
      return { handled: true, result: { item: structuredClone(updated) } };
    }

    case 'LIBRARY_CLOUD_SYNC': {
      if (!onEffect) {
        return fail('CLOUD_EFFECT_UNAVAILABLE', '目前環境不支援雲端素材同步', state);
      }
      const res = await onEffect({ type: 'CLOUD_LIBRARY_SYNC' });
      if (!res) {
        return fail('CLOUD_SYNC_FAILED', '雲端素材同步無回應', state);
      }
      if (Array.isArray(res.items)) {
        state.cloudLibrary = res.items;
      }
      if (res.ok === false) {
        return fail(res.code || 'CLOUD_SYNC_FAILED', res.error || '雲端素材同步失敗', state);
      }
      return {
        handled: true,
        result: {
          count: state.cloudLibrary.length,
          offline: Boolean(res.offline),
          source: res.source || 'cache'
        }
      };
    }

    case 'LIBRARY_CLOUD_DOWNLOAD': {
      if (!onEffect) {
        return fail('CLOUD_EFFECT_UNAVAILABLE', '目前環境不支援雲端素材下載', state);
      }
      const res = await onEffect({
        type: 'CLOUD_LIBRARY_DOWNLOAD',
        cloudId: payload.cloudId,
        force: Boolean(payload.force)
      });
      if (!res || res.ok === false) {
        return fail(res?.code || 'CLOUD_DOWNLOAD_FAILED', res?.error || '雲端素材下載失敗', state);
      }
      if (Array.isArray(res.items)) state.library = res.items;
      if (Array.isArray(res.cloudLibrary)) state.cloudLibrary = res.cloudLibrary;
      return {
        handled: true,
        result: {
          item: res.item ? structuredClone(res.item) : null,
          cloudId: payload.cloudId
        }
      };
    }

    case 'LIBRARY_CLOUD_PUBLISH': {
      if (!onEffect) {
        return fail('CLOUD_EFFECT_UNAVAILABLE', '目前環境不支援雲端素材推送', state);
      }
      const res = await onEffect({
        type: 'CLOUD_LIBRARY_PUBLISH',
        libraryIds: payload.libraryIds
      });
      if (!res || res.ok === false) {
        return fail(res?.code || 'CLOUD_PUBLISH_FAILED', res?.error || '推送雲端素材失敗', state);
      }
      if (Array.isArray(res.cloudLibrary)) {
        state.cloudLibrary = res.cloudLibrary;
      }
      return {
        handled: true,
        result: {
          publishedCount: res.publishedCount || 0,
          uploadedCount: res.uploadedCount || 0,
          skippedCount: res.skippedCount || 0,
          releaseUrl: res.releaseUrl || '',
          catalogUrl: res.catalogUrl || ''
        }
      };
    }

    default:
      return { handled: false };
  }
}
