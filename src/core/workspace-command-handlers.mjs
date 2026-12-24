/**
 * OneStage (壹舞台) — 0-DOM 情境式工作台與單軌順播指令處理器
 * 嚴格保證：切換情境、自訂積木、切換模式與主題時，絕不碰觸 pgm / pvw / dsk / rundown / stageAudio。
 */

import {
  selectWorkspaceProfile,
  updateWorkspaceProfile,
  resetWorkspaceProfiles,
  setWorkspaceWorkMode,
  setWorkspaceTheme,
  resolveWorkspaceVisibility,
  serializeWorkspaceForDisk
} from './workspace-profile-logic.mjs';

export function computeNextRundownCue(state, explicitTarget = '') {
  const rundown = Array.isArray(state?.rundown) ? state.rundown : [];
  const dual = resolveWorkspaceVisibility(state?.workspace).dualDeck;
  const target = explicitTarget === 'pgm' || explicitTarget === 'pvw' ? explicitTarget : (dual ? 'pvw' : 'pgm');
  if (rundown.length === 0) {
    return { atEnd: true, count: 0, target, cue: null, index: -1 };
  }
  const primaryId = state?.[target]?.cueId;
  const fallbackId = target === 'pvw' ? state?.pgm?.cueId : null;
  let curIdx = primaryId ? rundown.findIndex((c) => c.id === primaryId) : -1;
  if (curIdx < 0 && fallbackId) {
    curIdx = rundown.findIndex((c) => c.id === fallbackId);
  }
  if (curIdx >= rundown.length - 1) {
    return { atEnd: true, count: rundown.length, target, cue: null, index: curIdx };
  }
  const nextIdx = curIdx < 0 ? 0 : curIdx + 1;
  return { atEnd: false, count: rundown.length, target, cue: rundown[nextIdx], index: nextIdx };
}

export async function handleWorkspaceCommand({
  cmd,
  payload,
  state,
  onEffect,
  loadItemIntoSlot,
  createEmptySlotState,
  allocatePptDeckKey
}) {
  if (cmd === 'UI_PROFILE_SELECT') {
    const res = selectWorkspaceProfile(state.workspace, payload);
    if (!res.ok) return { handled: true, error: { ok: false, code: res.code, error: res.error, stateRev: state.stateRev } };
    state.workspace = res.workspace;
    await onEffect?.({ type: 'WORKSPACE_PERSIST', workspace: serializeWorkspaceForDisk(state.workspace) });
    return { handled: true, result: { activeProfileId: res.profile.id, profile: res.profile, visibility: resolveWorkspaceVisibility(state.workspace) } };
  }

  if (cmd === 'UI_PROFILE_UPDATE') {
    const res = updateWorkspaceProfile(state.workspace, payload);
    if (!res.ok) return { handled: true, error: { ok: false, code: res.code, error: res.error, stateRev: state.stateRev } };
    state.workspace = res.workspace;
    await onEffect?.({ type: 'WORKSPACE_PERSIST', workspace: serializeWorkspaceForDisk(state.workspace) });
    return { handled: true, result: { profile: res.profile, visibility: resolveWorkspaceVisibility(state.workspace) } };
  }

  if (cmd === 'UI_PROFILE_RESET') {
    const res = resetWorkspaceProfiles(state.workspace, payload);
    if (!res.ok) return { handled: true, error: { ok: false, code: res.code, error: res.error, stateRev: state.stateRev } };
    state.workspace = res.workspace;
    await onEffect?.({ type: 'WORKSPACE_PERSIST', workspace: serializeWorkspaceForDisk(state.workspace) });
    return { handled: true, result: { profiles: state.workspace.profiles, visibility: resolveWorkspaceVisibility(state.workspace) } };
  }

  if (cmd === 'UI_WORK_MODE_SET') {
    const res = setWorkspaceWorkMode(state.workspace, payload.mode);
    if (!res.ok) return { handled: true, error: { ok: false, code: res.code, error: res.error, stateRev: state.stateRev } };
    state.workspace = res.workspace;
    await onEffect?.({ type: 'WORKSPACE_PERSIST', workspace: serializeWorkspaceForDisk(state.workspace) });
    return { handled: true, result: { workMode: state.workspace.workMode } };
  }

  if (cmd === 'UI_THEME_SET') {
    const res = setWorkspaceTheme(state.workspace, payload.theme);
    if (!res.ok) return { handled: true, error: { ok: false, code: res.code, error: res.error, stateRev: state.stateRev } };
    state.workspace = res.workspace;
    await onEffect?.({ type: 'WORKSPACE_PERSIST', workspace: serializeWorkspaceForDisk(state.workspace) });
    return { handled: true, result: { themeOverride: state.workspace.themeOverride, theme: resolveWorkspaceVisibility(state.workspace).theme } };
  }

  if (cmd === 'RUNDOWN_NEXT') {
    const step = computeNextRundownCue(state, payload.target);
    if (step.atEnd || !step.cue) {
      return { handled: true, result: { atEnd: true, index: step.index, count: step.count, target: step.target } };
    }
    const cue = step.cue;
    if (cue.type === 'audio') {
      state.bgAudio = { playing: true, libraryId: null, cueId: cue.id, title: cue.title, source: cue.source };
      await onEffect?.({ type: 'BG_AUDIO_PLAY', source: cue.source, title: cue.title });
      return { handled: true, result: { atEnd: false, index: step.index, cueId: cue.id, title: cue.title, target: 'bgAudio', count: step.count } };
    }
    await loadItemIntoSlot({
      state,
      slotName: step.target,
      item: {
        cueId: cue.id,
        libraryId: null,
        type: cue.type,
        title: cue.title,
        source: cue.source,
        meta: cue.meta || {}
      },
      onEffect,
      createEmptySlotState,
      allocatePptDeckKey
    });
    return {
      handled: true,
      result: { atEnd: false, index: step.index, cueId: cue.id, title: cue.title, target: step.target, count: step.count }
    };
  }

  return { handled: false };
}
