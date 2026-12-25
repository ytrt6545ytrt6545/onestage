/**
 * OneStage (壹舞台) — Electron 主進程副作用（Effect）路由器
 * StageStore 的 onEffect 一律交由本模組分派至 PPT / 網頁 / 文件 / 素材庫 / 黑盒子 / 視窗等驅動。
 */

import { createCloudLibrary } from '../cartridges/library/cloud-library.mjs';
import { createCloudPublisher } from '../cartridges/library/cloud-publisher.mjs';

export function createEffectRouter({
  pptDriver,
  webDeckDriver,
  wordDriver,
  libraryStore,
  dataDir,
  dskFavStore,
  dskAssets,
  displayManager,
  zoomController,
  updater,
  resolveWindowMediaSourceId,
  exportBlackboxToDisk,
  getWebMediaBridge,
  getVoiceStore,
  getWindowCoordinator
}) {
  const cloudLibrary = dataDir && libraryStore ? createCloudLibrary({ dataDir, libraryStore }) : null;
  const cloudPublisher = dataDir && libraryStore ? createCloudPublisher({ dataDir, libraryStore, cloudLibrary }) : null;
  return async function onEffect(eff) {
    const webMediaBridge = getWebMediaBridge();
    const voiceStore = getVoiceStore();
    const windowCoordinator = getWindowCoordinator();
    switch (eff.type) {
      case 'PPT_OPEN': {
        const info = pptDriver.openDeck(eff.deckKey, eff.filePath, { startSlide: eff.startSlide });
        const mediaSourceId = await resolveWindowMediaSourceId(info.hwnd);
        return { ...info, mediaSourceId };
      }
      case 'PPT_STEP':
        return pptDriver.step(eff.deckKey, eff.dir);
      case 'PPT_GOTO':
        return pptDriver.gotoSlide(eff.deckKey, eff.slide);
      case 'PPT_CLICK':
        return pptDriver.clickAt(eff.deckKey, eff.x, eff.y);
      case 'PPT_GET_TEXTS':
        return pptDriver.getSlideTexts(eff.deckKey, eff.slide);
      case 'PPT_SET_TEXT':
        return pptDriver.setSlideText(eff.deckKey, eff.slide, eff.shapeIndex, eff.text);
      case 'PPT_GET_THUMBS':
        return pptDriver.getThumbnails(eff.deckKey, { force: eff.force });
      case 'PPT_OPEN_NATIVE':
        return pptDriver.openNativeEdit(eff.deckKey, eff.slide);
      case 'WEB_OPEN': {
        const info = await webDeckDriver.openDeck(eff.deckKey, eff.url, { zoomFactor: eff.zoomFactor, muted: eff.muted });
        const [, mediaSourceId] = await Promise.all([
          webMediaBridge?.syncOnOpen(eff.deckKey, eff.meta || {}),
          resolveWindowMediaSourceId(info.hwnd)
        ]);
        return { ...info, mediaSourceId };
      }
      case 'WEB_ZOOM':
        if (eff.deckKey) webDeckDriver.setZoom(eff.deckKey, eff.zoomFactor);
        return null;
      case 'WEB_INTERACT':
        return webDeckDriver.sendInteract(eff.deckKey, eff);
      case 'DECK_CUT_EFFECT':
        await webMediaBridge?.handleCutEffect(eff);
        return null;
      case 'DOC_PREPARE':
        return wordDriver.prepareDoc(eff.docType, eff.filePath);
      case 'LIBRARY_PERSIST_ADD':
        return libraryStore.addItem(eff.item);
      case 'LIBRARY_PERSIST_RENAME':
        return libraryStore.renameItem(eff.libraryId, eff.title);
      case 'LIBRARY_PERSIST_REMOVE':
        return libraryStore.removeItem(eff.libraryId);
      case 'LIBRARY_PERSIST_REPLACE':
        return libraryStore.replaceItemFile(eff.libraryId, eff.source);
      case 'STAGE_MEDIA_PERSIST':
        return libraryStore.saveStageMedia(eff.stageMedia);
      case 'CLOUD_LIBRARY_SYNC':
        return cloudLibrary ? cloudLibrary.syncCatalog() : { ok: false, code: 'CLOUD_UNAVAILABLE', error: '雲端素材庫未啟用', items: [] };
      case 'CLOUD_LIBRARY_DOWNLOAD':
        return cloudLibrary ? cloudLibrary.downloadCloudItem(eff.cloudId, { force: eff.force }) : { ok: false, code: 'CLOUD_UNAVAILABLE', error: '雲端素材庫未啟用' };
      case 'CLOUD_LIBRARY_PUBLISH':
        return cloudPublisher ? cloudPublisher.publishSelected({ libraryIds: eff.libraryIds }) : { ok: false, code: 'CLOUD_UNAVAILABLE', error: '雲端推送未啟用' };
      case 'SHOTBOX_PERSIST':
        libraryStore.saveShotbox(eff.shotbox);
        return null;
      case 'RUNDOWN_PERSIST':
        libraryStore.saveRundown(eff.rundown);
        return null;
      case 'UI_LAYOUT_PERSIST':
        libraryStore.saveUiLayout(eff.layout);
        return null;
      case 'WORKSPACE_PERSIST':
        libraryStore.saveWorkspaceProfiles(eff.workspace);
        return null;
      case 'DSK_FAVORITES_PERSIST':
        dskFavStore.save(eff.favorites);
        return null;
      case 'DSK_ASSET_OP':
        return dskAssets.run(eff);
      case 'DISPLAY_OP': {
        const out = await displayManager.run(eff);
        if (out?.ok && (eff.op === 'setTarget' || eff.op === 'enable' || eff.op === 'disable' || eff.op === 'install' || eff.op === 'extend' || eff.op === 'retract')) windowCoordinator?.refreshStagePlacement?.();
        return out;
      }
      case 'ZOOM_OP':
        return zoomController ? zoomController.run(eff) : { ok: false, code: 'ZOOM_UNAVAILABLE', error: 'Zoom 卡匣未初始化' };
      case 'STAGE_AUDIO_SYNC':
        if (eff.pvwWebDeckKey) webDeckDriver.setMuted(eff.pvwWebDeckKey, true);
        if (eff.pgmWebDeckKey) webDeckDriver.setVolume?.(eff.pgmWebDeckKey, eff.stageAudio?.effectiveGain ?? 1);
        return null;
      case 'UPDATER_OP':
        return updater.run(eff);
      case 'BLACKBOX_CAPTURE':
        return exportBlackboxToDisk(eff.reason);
      case 'VOICE_SYNC_SETTINGS':
        if (voiceStore && eff.voice) voiceStore.updateSettings({ requireWakeWord: eff.voice.requireWakeWord, sensitivity: eff.voice.sensitivity, wakeWords: eff.voice.wakeWords });
        return null;
      case 'STAGE_WINDOW_SET':
        return windowCoordinator ? windowCoordinator.setStageVisible(eff.visible) : Boolean(eff.visible);
      case 'PANEL_POPOUT_APPLY':
        return windowCoordinator ? windowCoordinator.applyPopoutEffect(eff) : null;
      default: {
        const res = await webMediaBridge?.handleEffect(eff);
        return res !== undefined ? res : null;
      }
    }
  };
}
