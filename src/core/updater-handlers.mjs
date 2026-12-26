/**
 * OneStage (壹舞台) — 0-DOM 自動更新指令處理（T-07）
 * 真正的網路／檔案覆蓋由主進程 updater 卡匣負責，這裡透過 UPDATER_OP effect 呼叫並維護 state.updater。
 * 防誤觸：PGM 非 idle（演出中）時拒絕 UPDATER_APPLY，避免更新途中打斷現場。
 */

import { fail } from './stage-handler-utils.mjs';

export async function handleUpdaterCommand({ cmd, payload, state, onEffect }) {
  if (cmd !== 'UPDATER_CHECK' && cmd !== 'UPDATER_APPLY') return { handled: false };
  if (!onEffect) return fail('UPDATER_EFFECT_UNAVAILABLE', '目前環境沒有更新器（需主進程卡匣）', state);
  const u = state.updater;

  if (cmd === 'UPDATER_APPLY') {
    if (state.pgm?.type && state.pgm.type !== 'idle') {
      return fail('UPDATER_BUSY_ON_AIR', '演出中（PGM 非 idle）不可更新，請待節目結束後再試', state);
    }
    if (u.status === 'updating' || u.status === 'checking') return fail('UPDATER_BUSY', '更新作業進行中', state);
    u.status = 'updating';
    u.error = '';
    u.downloadPercent = 0;
    u.downloadedBytes = 0;
    u.totalBytes = 0;
    u.launchingInstaller = false;
    u.message = '正在準備更新…';
    const out = await onEffect({ type: 'UPDATER_OP', op: 'apply' });
    if (!out) { u.status = 'error'; u.error = '更新器無回應'; u.launchingInstaller = false; return fail('UPDATER_FAILED', u.error, state); }
    u.currentVersion = out.currentVersion || u.currentVersion;
    u.latestVersion = out.latestVersion || u.latestVersion;
    u.installerPath = out.installerPath || u.installerPath || '';
    if (!out.ok) {
      u.status = 'error';
      u.error = out.error || out.message || '更新失敗';
      u.message = '';
      u.launchingInstaller = false;
      return fail(out.code || 'UPDATER_FAILED', u.error, state);
    }
    u.launchingInstaller = Boolean(out.launchingInstaller);
    if (out.launchingInstaller) {
      u.status = 'done';
      u.downloadPercent = 100;
      u.method = out.method || 'installer';
      u.needsRestart = false;
      u.hasUpdate = false;
      u.message = out.message || '';
    } else {
      u.status = out.updated ? 'done' : 'idle';
      u.method = out.method || '';
      u.needsRestart = Boolean(out.needsRestart);
      u.hasUpdate = out.openedExternal ? true : (out.updated ? false : u.hasUpdate);
      u.message = out.message || '';
    }
    return {
      handled: true,
      result: {
        updated: Boolean(out.updated),
        launchingInstaller: Boolean(out.launchingInstaller),
        installerPath: u.installerPath,
        openedExternal: Boolean(out.openedExternal),
        openedUrl: out.openedUrl || '',
        alreadyLatest: Boolean(out.alreadyLatest),
        method: u.method,
        needsRestart: u.needsRestart,
        latestVersion: u.latestVersion
      }
    };
  }

  if (payload.offline) {
    const v = await onEffect({ type: 'UPDATER_OP', op: 'version' });
    if (v?.currentVersion) u.currentVersion = v.currentVersion;
    return { handled: true, result: { checked: false, offline: true, currentVersion: u.currentVersion } };
  }
  if (u.status === 'updating') return fail('UPDATER_BUSY', '更新作業進行中', state);
  u.status = 'checking';
  const out = await onEffect({ type: 'UPDATER_OP', op: 'check', force: Boolean(payload.force) });
  u.lastCheckedAt = Date.now();
  if (!out) { u.status = 'error'; u.error = '更新器無回應'; return fail('UPDATER_FAILED', u.error, state); }
  u.currentVersion = out.currentVersion || u.currentVersion;
  u.latestVersion = out.latestVersion || u.currentVersion;
  if (!out.ok) {
    // 靜默降級：檢查失敗不算指令失敗（不干擾現場），只記錄於 state
    u.status = 'error';
    u.hasUpdate = false;
    u.error = out.error || out.message || '無法連線更新伺服器';
    return { handled: true, result: { checked: false, degraded: true, error: u.error, currentVersion: u.currentVersion } };
  }
  u.status = 'idle';
  u.error = '';
  u.hasUpdate = Boolean(out.hasUpdate);
  u.releaseNotes = out.releaseNotes || '';
  u.releaseUrl = out.releaseUrl || '';
  u.installerUrl = out.installerUrl || '';
  u.installerName = out.installerName || '';
  u.message = out.hasUpdate ? `發現新版 v${out.latestVersion}` : '已是最新版本';
  return { handled: true, result: { checked: true, hasUpdate: u.hasUpdate, currentVersion: u.currentVersion, latestVersion: u.latestVersion } };
}
