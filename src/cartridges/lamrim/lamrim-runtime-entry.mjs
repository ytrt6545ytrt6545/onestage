/**
 * OneStage (壹舞台) 卡匣 1B — 廣論／YouTube／通用網頁常駐單例入口 window.__OS_LAMRIM__
 * 每次頁面導航僅注入一次 bootstrap（固定常數字串）；其後字級、播控、護欄、遙測皆為單行 JSON 方法呼叫。
 */
import { clampWebTextPrefs } from '../../core/study-prefs-logic.mjs';
import { installTextSize } from './lamrim-text-size.mjs';
import { installMedia } from './lamrim-media.mjs';

export { isYoutubeEmbedUrl, buildYoutubePureInjectScript } from './lamrim-youtube-pure.mjs';

export const LAMRIM_SINGLETON_CHECK_SCRIPT = '(() => Boolean(window.__OS_LAMRIM__))();';

export function buildLamrimBootstrapScript() {
  return `(() => {
    if (window.__OS_LAMRIM__) return { ok: true, reused: true };
    try {
      const S = {
        textLevel: NaN,
        guarded: false,
        warmBound: false,
        stats: { inits: 1, textApplies: 0, controls: 0, warmBinds: 0 }
      };
      (${installTextSize.toString()})(S);
      (${installMedia.toString()})(S);
      window.__OS_LAMRIM__ = {
        version: 1,
        textSize: (p) => S.applyTextSize(p),
        control: (o) => S.control(o),
        warmGuard: (on) => S.warmGuard(on),
        telemetry: () => S.telemetry(),
        state: () => ({ textLevel: S.textLevel, guarded: S.guarded, stats: { ...S.stats } })
      };
      return { ok: true, reused: false };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  })();`;
}

/** 呼叫單例方法（payload 僅小型 JSON，不含邏輯腳本） */
export function buildLamrimCallScript(method, payload) {
  const arg = payload === undefined ? '' : JSON.stringify(payload);
  return `(() => {
    try {
      const o = window.__OS_LAMRIM__;
      if (!o) return { ok: false, error: 'not-initialized' };
      return o[${JSON.stringify(String(method))}](${arg});
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  })();`;
}

export function buildLamrimTextSizeCall(rawPrefs) {
  return buildLamrimCallScript('textSize', clampWebTextPrefs(rawPrefs));
}

export function buildLamrimControlCall({ action = 'toggle', time = 0, rate = 1.0, isAmrtf = false } = {}) {
  const t = Number(time);
  const r = Number(rate);
  return buildLamrimCallScript('control', {
    action: String(action || 'toggle'),
    time: Number.isFinite(t) ? t : 0,
    rate: Number.isFinite(r) ? Math.max(0.5, Math.min(2.0, r)) : 1.0,
    isAmrtf: Boolean(isAmrtf)
  });
}

export function buildLamrimWarmGuardCall(enable = true) {
  return buildLamrimCallScript('warmGuard', Boolean(enable));
}

export const LAMRIM_TELEMETRY_CALL = buildLamrimCallScript('telemetry');
