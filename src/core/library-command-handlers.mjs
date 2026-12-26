/**
 * OneStage (壹舞台) — 0-DOM 永久素材庫 / 常用 6 格 / 背景音指令處理
 * （LIBRARY_ADD / REMOVE / LOAD、SHOTBOX_ASSIGN / MODE / TRIGGER、BG_AUDIO_STOP）
 */

import {
  shouldAutoPushToRundown,
  setShotboxTriggerMode,
  applyShotboxAssign,
  pruneDeletedLibraryFromShotbox,
  resolveShotboxPadAction,
  isShotboxItemActiveInSlot
} from './shotbox-logic.mjs';
import { fail, toggleBgAudio } from './stage-handler-utils.mjs';
import { loadItemIntoSlot } from './stage-slot-loader.mjs';

const recallStore = new WeakMap();

function getRecallMap(state) {
  let map = recallStore.get(state);
  if (!map) {
    map = { pvw: null, pgm: null };
    recallStore.set(state, map);
  }
  return map;
}

export async function handleLibraryCommand({ cmd, payload, state, onEffect, createEmptySlotState, allocatePptDeckKey }) {
  switch (cmd) {
    case 'LIBRARY_ADD': {
      let added = null;
      if (onEffect) {
        const res = await onEffect({ type: 'LIBRARY_PERSIST_ADD', item: payload });
        if (res?.items) {
          state.library = res.items;
          added = res.item;
        }
      }
      if (!added) {
        const id = payload.id || `lib-${payload.type}-${Date.now().toString(36)}`;
        added = {
          id,
          type: payload.type,
          title: payload.title,
          source: payload.source,
          fileName: '',
          meta: payload.meta ? structuredClone(payload.meta) : {},
          addedAt: Date.now()
        };
        const idx = state.library.findIndex((it) => it.id === id);
        if (idx >= 0) state.library[idx] = added;
        else state.library.push(added);
      }
      return { handled: true, result: { item: structuredClone(added) } };
    }

    case 'LIBRARY_REMOVE': {
      const removed = state.library.find((it) => it.id === payload.libraryId);
      if (!removed) return fail('LIBRARY_NOT_FOUND', `Library item "${payload.libraryId}" not found`, state);
      if (onEffect) {
        const res = await onEffect({ type: 'LIBRARY_PERSIST_REMOVE', libraryId: payload.libraryId });
        if (res?.items) state.library = res.items;
        if (res?.shotbox) state.shotbox = res.shotbox;
      } else {
        state.library = state.library.filter((it) => it.id !== payload.libraryId);
        state.shotbox = pruneDeletedLibraryFromShotbox(state.shotbox, state.library.map((it) => it.id));
      }
      if (Array.isArray(state.cloudLibrary)) {
        const removedCloudId = removed.meta?.cloudId || removed.id;
        state.cloudLibrary = state.cloudLibrary.map((c) => (
          c.id === removedCloudId || c.localLibraryId === removed.id
            ? { ...c, downloaded: false, localLibraryId: null }
            : c
        ));
      }
      if (state.bgAudio.playing && state.bgAudio.libraryId === payload.libraryId) {
        state.bgAudio = { playing: false, libraryId: null, title: '', source: '' };
      }
      return { handled: true, result: { removedId: payload.libraryId } };
    }

    case 'LIBRARY_LOAD': {
      const item = state.library.find((it) => it.id === payload.libraryId);
      if (!item) return fail('LIBRARY_NOT_FOUND', `Library item "${payload.libraryId}" not found`, state);
      if (item.type === 'audio') {
        return { handled: true, result: toggleBgAudio(state, item) };
      }
      let cueId = `lib_${item.id}`;
      if (shouldAutoPushToRundown(item)) {
        const existingCue = state.rundown.find((c) => c.id === cueId || c.libraryId === item.id);
        if (!existingCue) {
          state.rundown.push({
            id: cueId,
            libraryId: item.id,
            type: item.type,
            title: item.title,
            source: item.source,
            meta: structuredClone(item.meta || {})
          });
        } else {
          cueId = existingCue.id;
        }
      }
      await loadItemIntoSlot({
        state,
        slotName: payload.slot,
        item: { ...item, cueId, libraryId: item.id },
        createEmptySlotState,
        allocatePptDeckKey,
        onEffect
      });
      return { handled: true, result: { slot: payload.slot, cueId } };
    }

    case 'SHOTBOX_ASSIGN': {
      const res = applyShotboxAssign({ shotbox: state.shotbox, payload, rundown: state.rundown, library: state.library });
      if (!res.ok) return fail(res.code, res.error, state);
      state.shotbox = res.shotbox;
      if (onEffect) await onEffect({ type: 'SHOTBOX_PERSIST', shotbox: structuredClone(state.shotbox) });
      return { handled: true, result: { shotbox: structuredClone(state.shotbox) } };
    }

    case 'SHOTBOX_MODE': {
      state.shotbox = setShotboxTriggerMode(state.shotbox, payload.triggerMode);
      if (onEffect) await onEffect({ type: 'SHOTBOX_PERSIST', shotbox: structuredClone(state.shotbox) });
      return { handled: true, result: { triggerMode: state.shotbox.triggerMode } };
    }

    case 'SHOTBOX_TRIGGER': {
      const decision = resolveShotboxPadAction({ padId: payload.padId, shotboxConfig: state.shotbox, libraryItems: state.library, bgAudio: state.bgAudio });
      if (decision.action === 'NOOP') return fail(decision.reason || 'PAD_EMPTY', `Shotbox pad ${payload.padId} is empty`, state);
      if (decision.action === 'PURE_AUDIO_TOGGLE') return { handled: true, result: toggleBgAudio(state, decision.item) };
      if (decision.action === 'DSK_TOGGLE') {
        const meta = decision.item.meta?.dsk || {};
        const ch = meta.channel || 'dsk1';
        const layer = ch === 'dsk2' ? state.dsk.badge : ch === 'clk' ? state.dsk.clock : ch === 'tmr' ? state.dsk.countdown : state.dsk.card;
        const nextVis = !layer.visible;
        if (meta.snapshot && nextVis) Object.assign(layer, structuredClone(meta.snapshot), { visible: true });
        else layer.visible = nextVis;
        return { handled: true, result: { padId: payload.padId, dskChannel: ch, visible: layer.visible } };
      }
      const targetSlot = decision.action === 'TRIGGER_PGM' ? 'pgm' : 'pvw';
      const libId = decision.fromLibrary ? decision.item.id : (decision.item.libraryId || null);
      const recalls = getRecallMap(state);
      if (isShotboxItemActiveInSlot(decision.item, state[targetSlot])) {
        const saved = recalls[targetSlot];
        state[targetSlot] = (saved && saved.padId === payload.padId && saved.prevSlot)
          ? structuredClone(saved.prevSlot)
          : createEmptySlotState();
        recalls[targetSlot] = null;
        return { handled: true, result: { padId: payload.padId, slot: targetSlot, libraryId: libId, recalled: true } };
      }
      recalls[targetSlot] = { padId: payload.padId, prevSlot: structuredClone(state[targetSlot]) };
      await loadItemIntoSlot({ state, slotName: targetSlot, item: { ...decision.item, cueId: `pad_${payload.padId}_${decision.item.id}`, libraryId: libId }, createEmptySlotState, allocatePptDeckKey, onEffect });
      return { handled: true, result: { padId: payload.padId, slot: targetSlot, libraryId: libId, recalled: false } };
    }

    case 'BG_AUDIO_STOP': {
      state.bgAudio = { playing: false, libraryId: null, title: '', source: '' };
      return { handled: true, result: { playing: false } };
    }

    default:
      return { handled: false };
  }
}
