/**
 * OneStage (壹舞台) — 0-DOM 舞台音訊安全艙邏輯（Ticket 05）
 * 統一管理總靜音、插話降音（Ducking 15%）、平滑淡入淡出時長與 PVW 絕對靜音硬鎖。
 */

export const DEFAULT_DUCK_LEVEL = 0.15;
export const DEFAULT_FADE_MS = 150;

export function clampGain(val, fallback = 1) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.max(0, Math.min(1, n));
  return Math.round(clamped * 1000) / 1000;
}

export function computeEffectiveStageGain({
  muted = false,
  ducked = false,
  duckLevel = DEFAULT_DUCK_LEVEL,
  masterGain = 1.0
} = {}) {
  if (muted) return 0;
  const base = clampGain(masterGain, 1.0);
  if (ducked) {
    return clampGain(base * clampGain(duckLevel, DEFAULT_DUCK_LEVEL), 0);
  }
  return base;
}

export function createEmptyStageAudioState() {
  return {
    muted: false,
    ducked: false,
    duckLevel: DEFAULT_DUCK_LEVEL,
    masterGain: 1.0,
    effectiveGain: 1.0,
    fadeMs: DEFAULT_FADE_MS,
    pvwForceMute: true
  };
}

export function applyStageAudioPatch(prev, patch = {}) {
  const base = prev && typeof prev === 'object' ? prev : createEmptyStageAudioState();
  const muted = typeof patch.muted === 'boolean' ? patch.muted : Boolean(base.muted);
  const ducked = typeof patch.ducked === 'boolean' ? patch.ducked : Boolean(base.ducked);
  const duckLevel = patch.duckLevel !== undefined ? clampGain(patch.duckLevel, DEFAULT_DUCK_LEVEL) : clampGain(base.duckLevel, DEFAULT_DUCK_LEVEL);
  const masterGain = patch.masterGain !== undefined ? clampGain(patch.masterGain, 1.0) : clampGain(base.masterGain, 1.0);
  const fadeMs = Number.isFinite(Number(patch.fadeMs)) ? Math.max(0, Math.min(2000, Math.round(Number(patch.fadeMs)))) : (base.fadeMs ?? DEFAULT_FADE_MS);
  const effectiveGain = computeEffectiveStageGain({ muted, ducked, duckLevel, masterGain });

  return {
    muted,
    ducked,
    duckLevel,
    masterGain,
    effectiveGain,
    fadeMs,
    pvwForceMute: typeof patch.pvwForceMute === 'boolean' ? patch.pvwForceMute : true
  };
}
