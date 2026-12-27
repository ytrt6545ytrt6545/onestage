/**
 * OneStage (壹舞台) — DSK 2.0 前端草稿 ⇄ 後端 state.dskDraft 雙向即時同步輔助器
 * - 本地樂觀快取確保拖曳／打字／色盤 0ms 流暢。
 * - 離散操作立即送出 DSK_DRAFT_SET；連續輸入防抖 120ms；放手或推送上屏前強制 flush。
 * - 收到 AI 對其他通道的草稿更新時，自動切換 activeChannel 讓預覽框立即呈現 AI 提案。
 */

import { channelStateKey, extractChannelDraft, isDraftDirty } from '/core/dsk-draft-logic.mjs';

const ALL_CHS = ['tmr', 'clk', 'dsk1', 'dsk2'];
const DEBOUNCE_MS = 120;
const CONTINUOUS_KEYS = new Set(['textColor', 'shadowColor', 'shadowBlur', 'shadowOffset']);

export function createDskDraftSync({ getState, sendCmd, onLocalChange }) {
  const drafts = {};
  const dirtyFlags = { tmr: false, clk: false, dsk1: false, dsk2: false };
  const queuedPatch = {};
  const pendingTimers = {};
  const inFlight = { tmr: 0, clk: 0, dsk1: 0, dsk2: 0 };
  let lastServerActiveCh = null;
  let pendingActiveCh = null;

  function ensureDraft(st, ch) {
    if (!drafts[ch]) {
      drafts[ch] = st?.dskDraft?.channels?.[ch]
        ? structuredClone(st.dskDraft.channels[ch])
        : extractChannelDraft(st?.dsk, ch);
    }
    return drafts[ch];
  }

  function refreshDirty(st, ch) {
    const live = st?.dsk?.[channelStateKey(ch)] || {};
    dirtyFlags[ch] = isDraftDirty(drafts[ch], live, ch).dirty;
    return dirtyFlags[ch];
  }

  function clearTimer(ch) {
    if (pendingTimers[ch]) {
      clearTimeout(pendingTimers[ch]);
      delete pendingTimers[ch];
    }
  }

  function cancel(ch) {
    clearTimer(ch);
    delete queuedPatch[ch];
  }

  async function flush(ch, extraPatch = null) {
    clearTimer(ch);
    const merged = { ...(queuedPatch[ch] || {}), ...(extraPatch || {}) };
    delete queuedPatch[ch];
    if (Object.keys(merged).length === 0) return null;

    if (merged.anchor) {
      delete merged.posX;
      delete merged.posY;
    }
    if (merged.templateId) {
      delete merged.layout;
      delete merged.fontId;
      delete merged.theme;
      delete merged.textColor;
      delete merged.shadowStyle;
      delete merged.shadowColor;
      delete merged.shadowBlur;
      delete merged.shadowOffset;
      delete merged.backdrop;
    }

    inFlight[ch] = (inFlight[ch] || 0) + 1;
    try {
      return await sendCmd({ cmd: 'DSK_DRAFT_SET', channel: ch, ...merged });
    } finally {
      inFlight[ch] = Math.max(0, (inFlight[ch] || 0) - 1);
    }
  }

  function pushPatch(ch, patch, { immediate = false, localUpdate = null } = {}) {
    const st = getState();
    const cur = ensureDraft(st, ch);
    if (localUpdate) drafts[ch] = localUpdate(cur);
    else if (patch) drafts[ch] = { ...cur, ...patch };
    refreshDirty(st, ch);
    onLocalChange?.(ch);

    if (patch && Object.keys(patch).length > 0) {
      if (patch.anchor && queuedPatch[ch]) {
        delete queuedPatch[ch].posX;
        delete queuedPatch[ch].posY;
      }
      queuedPatch[ch] = { ...(queuedPatch[ch] || {}), ...patch };
    }
    if (immediate) return flush(ch);
    clearTimer(ch);
    pendingTimers[ch] = setTimeout(() => { flush(ch); }, DEBOUNCE_MS);
    return null;
  }

  function isContinuousPatch(patch) {
    const keys = Object.keys(patch || {});
    return keys.length > 0 && keys.every((k) => CONTINUOUS_KEYS.has(k));
  }

  function selectChannel(ch) {
    lastServerActiveCh = ch;
    pendingActiveCh = ch;
    inFlight[ch] = (inFlight[ch] || 0) + 1;
    sendCmd({ cmd: 'DSK_DRAFT_SET', channel: ch, selectChannel: true }).finally(() => {
      inFlight[ch] = Math.max(0, (inFlight[ch] || 0) - 1);
      if (pendingActiveCh === ch) pendingActiveCh = null;
    });
  }

  function applyServerState(st, currentActiveCh, setActiveCh) {
    const serverDraft = st?.dskDraft;
    if (!serverDraft) {
      for (const ch of ALL_CHS) {
        if ((!drafts[ch] || !dirtyFlags[ch]) && !pendingTimers[ch] && !inFlight[ch]) {
          drafts[ch] = extractChannelDraft(st?.dsk, ch);
          dirtyFlags[ch] = false;
        }
      }
      return currentActiveCh;
    }

    const serverCh = serverDraft.activeChannel;
    if (pendingActiveCh !== null) {
      if (serverCh === pendingActiveCh) {
        pendingActiveCh = null;
        lastServerActiveCh = serverCh;
      }
    } else if (serverCh && serverCh !== lastServerActiveCh) {
      lastServerActiveCh = serverCh;
      if (serverCh !== currentActiveCh) {
        currentActiveCh = serverCh;
        setActiveCh?.(serverCh);
      }
    }

    for (const ch of ALL_CHS) {
      if (pendingTimers[ch] || queuedPatch[ch] || inFlight[ch] > 0) continue;
      if (serverDraft.channels?.[ch]) {
        drafts[ch] = structuredClone(serverDraft.channels[ch]);
        dirtyFlags[ch] = Boolean(serverDraft.dirty?.[ch]);
      }
    }
    return currentActiveCh;
  }

  function syncAfterCommit(st, ch) {
    cancel(ch);
    if (st?.dskDraft?.channels?.[ch]) {
      drafts[ch] = structuredClone(st.dskDraft.channels[ch]);
      dirtyFlags[ch] = Boolean(st.dskDraft.dirty?.[ch]);
    } else if (st?.dsk) {
      drafts[ch] = extractChannelDraft(st.dsk, ch);
      dirtyFlags[ch] = false;
    }
  }

  return {
    ALL_CHS,
    ensureDraft,
    refreshDirty,
    getDirty: (ch) => Boolean(dirtyFlags[ch]),
    setDirty: (ch, v) => { dirtyFlags[ch] = Boolean(v); },
    setLocalDraft: (ch, next) => { drafts[ch] = next; },
    pushPatch,
    flush,
    cancel,
    selectChannel,
    isContinuousPatch,
    applyServerState,
    syncAfterCommit,
    isBusy: (ch) => Boolean(pendingTimers[ch] || queuedPatch[ch] || inFlight[ch] > 0)
  };
}
