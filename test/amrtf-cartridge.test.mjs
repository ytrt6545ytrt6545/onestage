/**
 * T-02 卡匣 1A 大慈恩常駐單例：在 node:vm 以最小假 DOM 實跑 bootstrap，驗證單例／狀態轉移矩陣。
 * （真機閉環見 test/e2e-amrtf-live.test.mjs，需 Electron 與網路。）
 */
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {
  buildAmrtfBootstrapScript,
  buildAmrtfApplyCall,
  buildAmrtfIntervalCall,
  buildCss,
  THEME_PALETTES
} from '../src/cartridges/amrtf/amrtf-runtime-entry.mjs';
import { normalizeAmrtfPrefs } from '../src/core/study-prefs-logic.mjs';

const envs = [];
afterEach(() => { for (const e of envs.splice(0)) { try { vm.runInContext('window.__OS_AMRTF__ && window.__OS_AMRTF__.dispose()', e.ctx); } catch {} } });

function makeEnv() {
  const listeners = {};
  const audio = {
    paused: true, ended: false, currentTime: 0, duration: 600, readyState: 4, playbackRate: 1,
    pauseCount: 0,
    addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
    play() { this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; this.pauseCount += 1; },
    getAttribute() { return null; }
  };
  const styleEl = { id: '', _t: '', get textContent() { return this._t; }, set textContent(v) { this._t = v; this.writes = (this.writes || 0) + 1; } };
  const body = { classList: { toggle() {} } };
  let highlightCalls = [];
  const document = {
    body,
    head: { appendChild() {} },
    documentElement: { appendChild() {} },
    querySelector(sel) { return /^audio/.test(sel) ? audio : null; },
    querySelectorAll(sel) { return /^audio/.test(sel) ? [audio] : []; },
    getElementById(id) { return id === 'stage-deck-amrtf-clean-style' ? (styleEl.created ? styleEl : null) : null; },
    createElement() { styleEl.created = true; return styleEl; }
  };
  const win = {
    document, localStorage: { setItem() {} }, innerHeight: 720, scrollY: 0, scrollTo() {},
    alert() {}, startLrcHighlight: (s) => highlightCalls.push(s), Event: class {}
  };
  const ctx = vm.createContext({ window: win, document, localStorage: win.localStorage, setTimeout, clearTimeout, setInterval, clearInterval, Date, Event: win.Event, Math, Number, Boolean, String, Set, Array, Object, Promise, JSON });
  win.window = win;
  const env = { ctx, audio, win, listeners, calls: () => highlightCalls };
  envs.push(env);
  return env;
}

const run = (env, src) => vm.runInContext(src, env.ctx);

describe('T-02 大慈恩卡匣：0-DOM 色票 / 字級 / CSS 契約', () => {
  test('三色票、3.0 字級公式與經文四色保護', () => {
    assert.equal(THEME_PALETTES.warm.bg, '#f4efe5');
    assert.equal(THEME_PALETTES.dark.bg, '#2d2a25');
    assert.equal(THEME_PALETTES.light.bg, '#ffffff');
    assert.equal(normalizeAmrtfPrefs({ fontScale: 3.0 }).fontScale, 3.0);
    assert.equal(normalizeAmrtfPrefs({ fontScale: 9 }).fontScale, 3.0);
    assert.equal(normalizeAmrtfPrefs({ fontScale: 0.1 }).fontScale, 0.7);
    const css3 = buildCss(normalizeAmrtfPrefs({ fontScale: 3.0 }), THEME_PALETTES.warm);
    assert.match(css3, /font-size:4\.3750vw!important/); // round(28*3)=84 → 84/1920*100
    const on = buildCss(normalizeAmrtfPrefs({ speechMode: true }), THEME_PALETTES.warm);
    const off = buildCss(normalizeAmrtfPrefs({ speechMode: false }), THEME_PALETTES.warm);
    assert.doesNotMatch(on, /\.lrc-highlight[^{]*\{background:transparent/);
    assert.match(off, /\.lrc-highlight[^{]*\{background:transparent/);
    assert.doesNotMatch(on, /scripture-/); // 嚴禁以 !important 覆蓋四色經文
  });
});

describe('T-02 大慈恩卡匣：常駐單例（vm 實跑）', () => {
  test('bootstrap 僅初始化一次；連續 10 次調字級／主題不重綁 audio、不重跑初始化', () => {
    const env = makeEnv();
    assert.equal(run(env, buildAmrtfBootstrapScript()).ok, true);
    assert.equal(run(env, buildAmrtfBootstrapScript()).reused, true);
    for (let i = 0; i < 10; i += 1) {
      const r = run(env, buildAmrtfApplyCall({ fontScale: 1.2 + i * 0.1, theme: ['warm', 'dark', 'light'][i % 3] }));
      assert.equal(r.ok, true);
    }
    const st = run(env, 'window.__OS_AMRTF__.state()');
    assert.equal(st.stats.inits, 1);
    assert.equal(st.stats.audioBinds, 1);
    assert.equal(st.stats.applies, 10);
    assert.equal(env.listeners.pause.length, 1);
    assert.equal(env.listeners.play.length, 1);
  });

  test('矩陣 5：區間循環跨越 endSec-0.25 以 650ms 防抖跳回起點且 pause 事件不誤殺計時器', async () => {
    const env = makeEnv();
    run(env, buildAmrtfBootstrapScript());
    run(env, buildAmrtfApplyCall({}));
    const r = run(env, buildAmrtfIntervalCall({ action: 'start', startSec: 10, endSec: 20, loop: true }));
    assert.equal(r.interval.active, true);
    assert.equal(env.audio.currentTime, 10);
    env.audio.paused = true; // 暫態 pause 事件
    for (const fn of env.listeners.pause) fn();
    env.audio.paused = false;
    env.audio.currentTime = 19.8; // >= 20 - 0.25
    await new Promise((r2) => setTimeout(r2, 80));
    assert.equal(env.audio.currentTime, 10, '循環應跳回 startSec');
    assert.equal(run(env, 'window.__OS_AMRTF__.getInterval()').active, true, '循環不得終止區間');
    assert.ok(env.calls().includes(10), '回起點必須重新點亮 startSec 句');
    run(env, buildAmrtfIntervalCall({ action: 'stop' }));
  });

  test('矩陣 5/7：取消循環後跨越訖點精準急煞並鎖定 currentTime=endSec', async () => {
    const env = makeEnv();
    run(env, buildAmrtfBootstrapScript());
    run(env, buildAmrtfApplyCall({}));
    run(env, buildAmrtfIntervalCall({ action: 'start', startSec: 10, endSec: 20, loop: true }));
    run(env, buildAmrtfIntervalCall({ action: 'set_loop', loop: false }));
    assert.equal(run(env, 'window.__OS_AMRTF__.getInterval()').loop, false);
    assert.equal(env.audio.paused, false);
    env.audio.currentTime = 19.76;
    await new Promise((r2) => setTimeout(r2, 80));
    assert.equal(env.audio.paused, true, '應急煞停音');
    assert.equal(env.audio.currentTime, 20);
    assert.equal(run(env, 'window.__OS_AMRTF__.getInterval()').active, false);
    assert.equal(run(env, 'window.__OS_AMRTF__.state()').stoppedJustNow, true);
  });

  test('矩陣 2/3：播放中 freezeScroll 不清除字幕計時器；暫停後才清', () => {
    const env = makeEnv();
    run(env, buildAmrtfBootstrapScript());
    run(env, buildAmrtfApplyCall({}));
    env.win.lrcTimer = setTimeout(() => {}, 5000);
    env.audio.paused = false;
    run(env, 'window.__OS_AMRTF__.freezeScroll()');
    assert.ok(env.win.lrcTimer, '播放中不得清除 lrcTimer（暫停→續播不卡死）');
    env.audio.paused = true;
    run(env, 'window.__OS_AMRTF__.freezeScroll()');
    assert.equal(env.win.lrcTimer, null);
  });

  test('矩陣 3：250ms 哨兵於播放中高亮缺失時自動 startLrcHighlight(currentTime)', async () => {
    const env = makeEnv();
    run(env, buildAmrtfBootstrapScript());
    run(env, buildAmrtfApplyCall({ speechMode: true }));
    env.audio.paused = false;
    env.audio.currentTime = 33;
    await new Promise((r2) => setTimeout(r2, 600));
    assert.ok(env.calls().includes(33), '續播後無高亮必須自動點亮當前句');
    env.audio.paused = true;
  });
});
