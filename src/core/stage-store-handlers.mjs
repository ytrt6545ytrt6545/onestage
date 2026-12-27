/**
 * OneStage (壹舞台) — 0-DOM 擴充指令分派器
 * 依指令前綴轉發至文件／素材庫／研習／DSK／彈出視窗各領域處理器。
 * 嚴格遵守「介面與邏輯物理解耦」鐵律：零 DOM、零 Electron 依賴。
 */

import { handleMediaRenameCommand } from './shotbox-logic.mjs';
import { handleStudyCommand } from './study-command-handlers.mjs';
import { handleDskCommand } from './dsk-command-handlers.mjs';
import { handleDskDraftCommand } from './dsk-draft-handlers.mjs';
import { handleDskAssetCommand } from './dsk-asset-handlers.mjs';
import { handleDisplayCommand } from './display-handlers.mjs';
import { handleUpdaterCommand } from './updater-handlers.mjs';
import { handleZoomCommand } from './zoom-command-handlers.mjs';
import { handlePopoutCommand } from './layout-dock-logic.mjs';
import { handleDocCommand } from './doc-command-handlers.mjs';
import { handleLibraryCommand } from './library-command-handlers.mjs';
import { handleCloudMediaCommand } from './cloud-media-handlers.mjs';
import { handleTextCommand } from './text-command-handlers.mjs';
import { handleWorkspaceCommand } from './workspace-command-handlers.mjs';
import { loadItemIntoSlot } from './stage-slot-loader.mjs';

export { loadItemIntoSlot };

export async function handleExtendedCommand({
  cmd,
  payload,
  state,
  onEffect,
  createEmptySlotState,
  allocatePptDeckKey,
  now = () => Date.now()
}) {
  switch (cmd) {
    case 'DOC_STEP':
    case 'DOC_GOTO':
    case 'DOC_VIEW_MODE':
    case 'DOC_ZOOM':
    case 'DOC_SYNC_META':
      return handleDocCommand({ cmd, payload, state });

    case 'LIBRARY_ADD':
    case 'LIBRARY_REMOVE':
    case 'LIBRARY_LOAD':
    case 'SHOTBOX_ASSIGN':
    case 'SHOTBOX_MODE':
    case 'SHOTBOX_TRIGGER':
    case 'BG_AUDIO_STOP':
      return handleLibraryCommand({ cmd, payload, state, onEffect, createEmptySlotState, allocatePptDeckKey });

    case 'LIBRARY_RENAME':
    case 'SHOTBOX_RENAME':
      return handleMediaRenameCommand({ cmd, payload, state, onEffect });

    case 'STAGE_MEDIA_SET':
    case 'LIBRARY_REPLACE_FILE':
    case 'LIBRARY_CLOUD_SYNC':
    case 'LIBRARY_CLOUD_DOWNLOAD':
    case 'LIBRARY_CLOUD_PUBLISH':
      return handleCloudMediaCommand({ cmd, payload, state, onEffect });

    case 'PANEL_POPOUT':
      return handlePopoutCommand({ cmd, payload, state, onEffect });

    case 'AMRTF_ADD':
    case 'AMRTF_SET_PREFS':
    case 'AMRTF_SAVE_DEFAULT':
    case 'AMRTF_INTERVAL':
    case 'WEB_PARSE_ADD':
    case 'WEB_TEXT_SIZE':
    case 'WEB_SET_AUTOPLAY':
      return handleStudyCommand({ cmd, payload, state, onEffect, createEmptySlotState, allocatePptDeckKey, loadItemIntoSlot });

    case 'TEXT_LOAD':
    case 'TEXT_PAGE':
    case 'TEXT_STYLE':
    case 'TEXT_IMPORT':
    case 'TEXT_SAVE_DEFAULT':
      return handleTextCommand({ cmd, payload, state, onEffect, createEmptySlotState });

    case 'DSK_SET_CLOCK':
    case 'DSK_SET_COUNTDOWN':
    case 'DSK_SET_CARD':
    case 'DSK_ALL_OFF':
    case 'DSK_TIMER_ADJUST':
    case 'DSK_SET_TRANSFORM':
    case 'DSK_TICK_PRUNE':
    case 'DSK_APPLY_TEMPLATE':
    case 'DSK_SAVE_FAVORITE':
      return handleDskCommand({ cmd, payload, state, onEffect, now });

    case 'DSK_DRAFT_SET':
    case 'DSK_DRAFT_COMMIT':
    case 'DSK_DRAFT_REVERT':
      return handleDskDraftCommand({ cmd, payload, state, onEffect, now, handleDskCommand });

    case 'DSK_ASSET_IMPORT_IMAGE':
    case 'DSK_ASSET_IMPORT_FONT':
    case 'DSK_ASSET_WEBFONT':
    case 'DSK_ASSET_REMOVE':
    case 'DSK_ASSET_APPLY':
    case 'DSK_ASSET_LIST':
    case 'DSK_ASSET_CATALOG':
    case 'DSK_ASSET_LOCAL_FONTS':
      return handleDskAssetCommand({ cmd, payload, state, onEffect });

    case 'DISPLAY_TOPOLOGY':
    case 'DISPLAY_VIRTUAL_ENABLE':
    case 'DISPLAY_VIRTUAL_DISABLE':
    case 'DISPLAY_VIRTUAL_INSTALL':
    case 'DISPLAY_EXTEND':
    case 'DISPLAY_RETRACT':
    case 'DISPLAY_SET_TARGET':
      return handleDisplayCommand({ cmd, payload, state, onEffect });

    case 'ZOOM_MODE_SET':
    case 'ZOOM_PROBE':
    case 'ZOOM_EVICT_VIRTUAL':
    case 'ZOOM_SHARE_TRIGGER':
    case 'ZOOM_SHARE_STOP':
    case 'ZOOM_SWITCH_FOCUS':
    case 'STAGE_AUDIO_DUCK':
    case 'STAGE_AUDIO_MUTE':
      return handleZoomCommand({ cmd, payload, state, onEffect });

    case 'UPDATER_CHECK':
    case 'UPDATER_APPLY':
      return handleUpdaterCommand({ cmd, payload, state, onEffect });

    case 'UI_PROFILE_SELECT':
    case 'UI_PROFILE_UPDATE':
    case 'UI_PROFILE_RESET':
    case 'UI_WORK_MODE_SET':
    case 'UI_THEME_SET':
    case 'RUNDOWN_NEXT':
      return handleWorkspaceCommand({ cmd, payload, state, onEffect, loadItemIntoSlot, createEmptySlotState, allocatePptDeckKey });

    default:
      return { handled: false };
  }
}
