/**
 * OneStage (壹舞台) — 0-DOM 情境式工作台 (Workspace Profiles) 核心邏輯
 * 嚴格遵守物理解耦：零 DOM、零宿主依賴，純函式狀態投影與正規化。
 *
 * 4 大出廠情境：
 * - presentation : 簡報放映（單軌直出、柔和淺色）
 * - study        : 研討共學（單軌直出、柔和淺色、廣海明月/字卡）
 * - zoom         : 線上會議（單軌直出、柔和淺色、Zoom 與降音）
 * - broadcast    : 視聽導播（雙軌 PVW/CUT/PGM、深色暗房、DSK/常用 6 格/廣海明月/字卡）
 */

export const WORKSPACE_MODULE_KEYS = Object.freeze([
  'dualDeck',
  'pptHelper',
  'studyDeck',
  'dskOverlay',
  'zoomMeeting',
  'shotbox',
  'textDeck',
  'advancedControl'
]);

export const WORKSPACE_MODULE_META = Object.freeze([
  Object.freeze({ key: 'dualDeck', icon: '🎛️', label: '雙軌預監', desc: '先看預覽 (PVW) 再按 CUT 切上舞台' }),
  Object.freeze({ key: 'pptHelper', icon: '📑', label: 'PPT 助手', desc: '投影片縮圖跳頁與現場改字' }),
  Object.freeze({ key: 'studyDeck', icon: '📖', label: '廣海明月 / 廣論', desc: '手抄稿、廣論範圍查播與 A-B 區間' }),
  Object.freeze({ key: 'dskOverlay', icon: '⏱️', label: '時間、倒數與字幕', desc: '常駐 DSK 4 軌迷你控台與工作台' }),
  Object.freeze({ key: 'zoomMeeting', icon: '🎥', label: 'Zoom 與插話降音', desc: 'Zoom 分享控制、虛擬螢幕淨空與降音' }),
  Object.freeze({ key: 'shotbox', icon: '⚡', label: '常用 6 格快捷盤', desc: '一鍵觸發常用畫面或純背景音' }),
  Object.freeze({ key: 'textDeck', icon: '🔤', label: '字卡排版', desc: '自動分頁字卡與 .srt / .lrc 字幕' }),
  Object.freeze({ key: 'advancedControl', icon: '🤖', label: '進階控場', desc: '離線語音控場、排動作與 AI 功能表' })
]);

export const ALL_DOCK_TABS = Object.freeze(['library', 'ppt', 'study', 'text', 'dsk', 'ai']);

export const DEFAULT_WORKSPACE_PROFILES = Object.freeze([
  Object.freeze({
    id: 'presentation',
    name: '簡報放映',
    subtitle: '只播 PPT 與影片',
    icon: '📽️',
    defaultTheme: 'light',
    modules: Object.freeze({
      dualDeck: false,
      pptHelper: true,
      studyDeck: false,
      dskOverlay: false,
      zoomMeeting: false,
      shotbox: false,
      textDeck: false,
      advancedControl: false
    })
  }),
  Object.freeze({
    id: 'study',
    name: '研討共學',
    subtitle: '課程 ＋ 廣海明月',
    icon: '📖',
    defaultTheme: 'light',
    modules: Object.freeze({
      dualDeck: false,
      pptHelper: true,
      studyDeck: true,
      dskOverlay: false,
      zoomMeeting: false,
      shotbox: false,
      textDeck: true,
      advancedControl: false
    })
  }),
  Object.freeze({
    id: 'zoom',
    name: '線上會議',
    subtitle: 'Zoom ＋ PPT ＋ 影片',
    icon: '🎥',
    defaultTheme: 'light',
    modules: Object.freeze({
      dualDeck: false,
      pptHelper: true,
      studyDeck: false,
      dskOverlay: false,
      zoomMeeting: true,
      shotbox: false,
      textDeck: false,
      advancedControl: false
    })
  }),
  Object.freeze({
    id: 'broadcast',
    name: '視聽導播',
    subtitle: '課程 ＋ 廣海明月 ＋ 時間 ＋ 倒數',
    icon: '🎛️',
    defaultTheme: 'dark',
    modules: Object.freeze({
      dualDeck: true,
      pptHelper: true,
      studyDeck: true,
      dskOverlay: true,
      zoomMeeting: false,
      shotbox: true,
      textDeck: true,
      advancedControl: false
    })
  })
]);

function cloneProfile(profile) {
  return {
    id: profile.id,
    name: profile.name,
    subtitle: profile.subtitle,
    icon: profile.icon,
    defaultTheme: profile.defaultTheme === 'dark' ? 'dark' : 'light',
    modules: { ...profile.modules }
  };
}

function defaultProfilesMap() {
  return Object.fromEntries(DEFAULT_WORKSPACE_PROFILES.map((p) => [p.id, p]));
}

function normalizeModules(raw, fallback) {
  const out = {};
  for (const key of WORKSPACE_MODULE_KEYS) {
    if (raw && typeof raw[key] === 'boolean') out[key] = raw[key];
    else out[key] = Boolean(fallback?.[key]);
  }
  return out;
}

function clampText(val, maxLen, fallback) {
  const s = typeof val === 'string' ? val.trim() : '';
  if (!s) return fallback;
  return s.slice(0, maxLen);
}

export function createDefaultWorkspaceState() {
  return {
    activeProfileId: null,
    showLauncherOnStartup: true,
    launcherDismissed: false,
    workMode: 'prep',
    themeOverride: null,
    profiles: DEFAULT_WORKSPACE_PROFILES.map(cloneProfile)
  };
}

export function normalizeWorkspaceState(raw) {
  const base = createDefaultWorkspaceState();
  if (!raw || typeof raw !== 'object') return base;

  const defaults = defaultProfilesMap();
  const rawList = Array.isArray(raw.profiles) ? raw.profiles : [];
  const byId = new Map();
  for (const item of rawList) {
    if (item && typeof item === 'object' && typeof item.id === 'string' && defaults[item.id]) {
      byId.set(item.id, item);
    }
  }

  const profiles = DEFAULT_WORKSPACE_PROFILES.map((def) => {
    const saved = byId.get(def.id);
    if (!saved) return cloneProfile(def);
    return {
      id: def.id,
      name: clampText(saved.name, 30, def.name),
      subtitle: clampText(saved.subtitle, 60, def.subtitle),
      icon: clampText(saved.icon, 8, def.icon),
      defaultTheme: saved.defaultTheme === 'dark' ? 'dark' : saved.defaultTheme === 'light' ? 'light' : def.defaultTheme,
      modules: normalizeModules(saved.modules, def.modules)
    };
  });

  const validIds = new Set(profiles.map((p) => p.id));
  const activeProfileId = validIds.has(raw.activeProfileId) ? raw.activeProfileId : null;
  const showLauncherOnStartup = typeof raw.showLauncherOnStartup === 'boolean' ? raw.showLauncherOnStartup : true;
  const launcherDismissed = activeProfileId !== null && showLauncherOnStartup === false;
  const workMode = raw.workMode === 'live' || raw.workMode === 'prep'
    ? raw.workMode
    : (activeProfileId ? 'live' : 'prep');
  const themeOverride = raw.themeOverride === 'light' || raw.themeOverride === 'dark'
    ? raw.themeOverride
    : null;

  return {
    activeProfileId,
    showLauncherOnStartup,
    launcherDismissed,
    workMode,
    themeOverride,
    profiles
  };
}

export function selectWorkspaceProfile(workspace, { profileId, dismissLauncher = true, remember } = {}) {
  const next = normalizeWorkspaceState(workspace);
  // 保留當前會話的 launcherDismissed
  next.launcherDismissed = Boolean(workspace?.launcherDismissed);
  if (typeof workspace?.workMode === 'string') {
    next.workMode = workspace.workMode === 'live' ? 'live' : 'prep';
  }
  const target = next.profiles.find((p) => p.id === profileId);
  if (!target) {
    return { ok: false, code: 'PROFILE_NOT_FOUND', error: `找不到情境工作台 "${profileId}"` };
  }
  const wasUnset = !workspace?.activeProfileId;
  next.activeProfileId = target.id;
  next.themeOverride = null;
  if (dismissLauncher) next.launcherDismissed = true;
  if (typeof remember === 'boolean') next.showLauncherOnStartup = !remember;
  if (wasUnset && next.workMode === 'prep') next.workMode = 'live';
  return { ok: true, workspace: next, profile: target };
}

export function updateWorkspaceProfile(workspace, { profileId, name, subtitle, icon, defaultTheme, modules } = {}) {
  const next = structuredClone(workspace || createDefaultWorkspaceState());
  const idx = next.profiles.findIndex((p) => p.id === profileId);
  if (idx < 0) {
    return { ok: false, code: 'PROFILE_NOT_FOUND', error: `找不到情境工作台 "${profileId}"` };
  }
  const cur = next.profiles[idx];
  const updated = {
    ...cur,
    name: name !== undefined ? clampText(name, 30, cur.name) : cur.name,
    subtitle: subtitle !== undefined ? clampText(subtitle, 60, cur.subtitle) : cur.subtitle,
    icon: icon !== undefined ? clampText(icon, 8, cur.icon) : cur.icon,
    defaultTheme: defaultTheme === 'dark' || defaultTheme === 'light' ? defaultTheme : cur.defaultTheme,
    modules: modules && typeof modules === 'object' ? normalizeModules(modules, cur.modules) : { ...cur.modules }
  };
  next.profiles[idx] = updated;
  return { ok: true, workspace: next, profile: updated };
}

export function resetWorkspaceProfiles(workspace, { profileId } = {}) {
  const next = structuredClone(workspace || createDefaultWorkspaceState());
  const defaults = defaultProfilesMap();
  if (profileId) {
    const def = defaults[profileId];
    if (!def) {
      return { ok: false, code: 'PROFILE_NOT_FOUND', error: `找不到情境工作台 "${profileId}"` };
    }
    const idx = next.profiles.findIndex((p) => p.id === profileId);
    if (idx >= 0) next.profiles[idx] = cloneProfile(def);
    else next.profiles.push(cloneProfile(def));
    if (next.activeProfileId === profileId) next.themeOverride = null;
    return { ok: true, workspace: next };
  }
  next.profiles = DEFAULT_WORKSPACE_PROFILES.map(cloneProfile);
  next.themeOverride = null;
  return { ok: true, workspace: next };
}

export function setWorkspaceWorkMode(workspace, mode) {
  if (mode !== 'live' && mode !== 'prep') {
    return { ok: false, code: 'INVALID_WORK_MODE', error: `無效的工作模式 "${mode}"` };
  }
  const next = structuredClone(workspace || createDefaultWorkspaceState());
  next.workMode = mode;
  return { ok: true, workspace: next };
}

export function setWorkspaceTheme(workspace, theme) {
  if (theme !== 'light' && theme !== 'dark' && theme !== 'auto') {
    return { ok: false, code: 'INVALID_THEME', error: `無效的主題 "${theme}"` };
  }
  const next = structuredClone(workspace || createDefaultWorkspaceState());
  next.themeOverride = theme === 'auto' ? null : theme;
  return { ok: true, workspace: next };
}

export function getActiveWorkspaceProfile(workspace) {
  if (!workspace?.activeProfileId || !Array.isArray(workspace.profiles)) return null;
  return workspace.profiles.find((p) => p.id === workspace.activeProfileId) || null;
}

export function resolveWorkspaceVisibility(workspace) {
  const ws = workspace && Array.isArray(workspace.profiles) ? workspace : createDefaultWorkspaceState();
  const showLauncher = Boolean(ws.showLauncherOnStartup && !ws.launcherDismissed);
  const profile = getActiveWorkspaceProfile(ws);

  if (!profile) {
    const allTrue = Object.fromEntries(WORKSPACE_MODULE_KEYS.map((k) => [k, true]));
    return {
      compatAllOpen: true,
      activeProfileId: null,
      activeProfile: null,
      showLauncher,
      theme: ws.themeOverride || 'light',
      workMode: ws.workMode || 'prep',
      dualDeck: true,
      modules: allTrue,
      hiddenPanels: [],
      visibleTabs: [...ALL_DOCK_TABS]
    };
  }

  const m = normalizeModules(profile.modules, {});
  const visibleTabs = ['library'];
  if (m.pptHelper) visibleTabs.push('ppt');
  if (m.studyDeck) visibleTabs.push('study');
  if (m.textDeck) visibleTabs.push('text');
  if (m.dskOverlay) visibleTabs.push('dsk');
  if (m.advancedControl) visibleTabs.push('ai');

  return {
    compatAllOpen: false,
    activeProfileId: profile.id,
    activeProfile: profile,
    showLauncher,
    theme: ws.themeOverride || profile.defaultTheme || 'light',
    workMode: ws.workMode === 'live' ? 'live' : 'prep',
    dualDeck: Boolean(m.dualDeck),
    modules: m,
    hiddenPanels: m.shotbox ? [] : ['shotbox'],
    visibleTabs
  };
}

export function serializeWorkspaceForDisk(workspace) {
  const ws = workspace && Array.isArray(workspace.profiles) ? workspace : createDefaultWorkspaceState();
  return {
    activeProfileId: ws.activeProfileId || null,
    showLauncherOnStartup: Boolean(ws.showLauncherOnStartup),
    workMode: ws.workMode === 'live' ? 'live' : 'prep',
    themeOverride: ws.themeOverride === 'light' || ws.themeOverride === 'dark' ? ws.themeOverride : null,
    profiles: ws.profiles.map(cloneProfile)
  };
}

export function hasActiveDskOutput(dsk) {
  if (!dsk || typeof dsk !== 'object') return false;
  return Boolean(dsk.clock?.visible || dsk.countdown?.visible || dsk.card?.visible || dsk.badge?.visible);
}
