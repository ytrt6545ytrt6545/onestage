/**
 * T-03 卡匣 1B 廣論／YouTube／通用網頁常駐單例：在 node:vm 以最小假 DOM 實跑 bootstrap。
 * 涵蓋 L-02 字級（lamrimlink 基準點 cur=0、12 次重試、lamrim.xyz 小中大）、L-04 Warm Guard、L-05 固定定位播放鈕點火。
 * （真機閉環見 test/e2e-lamrim-live.test.mjs，需 Electron 與網路。）
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {
  buildLamrimBootstrapScript,
  buildLamrimTextSizeCall,
  buildLamrimControlCall,
  buildLamrimWarmGuardCall,
  LAMRIM_TELEMETRY_CALL,
  buildYoutubePureInjectScript,
  isYoutubeEmbedUrl
} from '../src/cartridges/lamrim/lamrim-runtime-entry.mjs';

const run = (ctx, src) => vm.runInContext(src, ctx);

function makeBtn(label, { fixed = false, onClick } = {}) {
  const b = {
    clicks: 0, textContent: label, title: '', parentElement: null,
    offsetParent: fixed ? null : {},
    getAttribute: (k) => (k === 'aria-label' ? label : null),
    getClientRects: () => [{ width: 10 }],
    click() { this.clicks += 1; if (onClick) onClick(); }
  };
  return b;
}

function makeEnv({ host = 'lamrimlink.com', buttons = [], medias = [], selectorMap = {} } = {}) {
  const listeners = {};
  const document = {
    querySelector(sel) { return selectorMap[sel] || null; },
    querySelectorAll(sel) {
      if (sel === 'button') return buttons;
      if (sel === 'audio, video') return medias;
      return [];
    },
    addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); }
  };
  const win = { document, location: { hostname: host } };
  win.window = win;
  const ctx = vm.createContext({
    window: win, document, location: win.location, setTimeout, clearTimeout, Date, Math, Number, Boolean, String,
    Set, Array, Object, Promise, JSON, Error, isFinite, parseFloat
  });
  return { ctx, win, listeners };
}

const makeMedia = (over = {}) => ({
  tagName: 'AUDIO', paused: true, ended: false, currentTime: 0, duration: 300, playbackRate: 1, currentSrc: 'x.mp3', src: '',
  playCount: 0, pauseCount: 0,
  play() { this.paused = false; this.playCount += 1; return Promise.resolve(); },
  pause() { this.paused = true; this.pauseCount += 1; },
  ...over
});

describe('T-03 廣論卡匣：常駐單例（vm 實跑）', () => {
  test('bootstrap 僅初始化一次；重複字級／播控／護欄呼叫不重綁 play 監聽', async () => {
    const env = makeEnv({ medias: [makeMedia()] });
    assert.equal(run(env.ctx, buildLamrimBootstrapScript()).ok, true);
    assert.equal(run(env.ctx, buildLamrimBootstrapScript()).reused, true);
    for (let i = 0; i < 10; i += 1) run(env.ctx, buildLamrimWarmGuardCall(i % 2 === 0));
    const st = run(env.ctx, 'window.__OS_LAMRIM__.state()');
    assert.equal(st.stats.inits, 1);
    assert.equal(st.stats.warmBinds, 1);
    assert.equal(env.listeners.play.length, 1);
  });

  test('L-02 lamrimlink：基準點 cur=0，targetLevel 差值逐次點擊；再次呼叫以單例內層級計算', async () => {
    const inc = makeBtn('放大文字');
    const dec = makeBtn('縮小文字');
    const env = makeEnv({ buttons: [inc, dec], selectorMap: { '.official-reading-run, .reader-body, main': {} } });
    run(env.ctx, buildLamrimBootstrapScript());
    const r1 = await run(env.ctx, buildLamrimTextSizeCall({ textSize: 'large', textStep: 2 }));
    assert.equal(r1.ok, true);
    const lvl1 = r1.level;
    assert.equal(inc.clicks, Math.max(0, lvl1));
    const r2 = await run(env.ctx, buildLamrimTextSizeCall({ textSize: 'large', textStep: 2 }));
    assert.equal(r2.ok, true);
    assert.equal(inc.clicks, Math.max(0, lvl1), '同層級重送不得再點擊');
    const r3 = await run(env.ctx, buildLamrimTextSizeCall({ textSize: 'small', textStep: 0 }));
    assert.equal(r3.ok, true);
    assert.ok(dec.clicks > 0 || r3.level >= 0);
  });

  test('L-02 lamrim.xyz：點擊「小／中／大」按鈕，±step 套用旁側按鈕', async () => {
    const small = makeBtn('小');
    const mid = makeBtn('中');
    const big = makeBtn('大');
    const row = { querySelectorAll: () => [small, mid, big] };
    for (const b of [small, mid, big]) b.parentElement = row;
    const env = makeEnv({ host: 'lamrim.xyz', buttons: [small, mid, big] });
    run(env.ctx, buildLamrimBootstrapScript());
    const r = await run(env.ctx, buildLamrimTextSizeCall({ textSize: 'medium', textStep: 1 }));
    assert.equal(r.ok, true);
    assert.equal(mid.clicks, 1);
    assert.equal(big.clicks, 1);
  });

  test('L-02：DOM 無按鈕時最多重試後回傳 NO_BUTTONS（不拋例外）', { timeout: 20000 }, async () => {
    const env = makeEnv({ buttons: [] });
    run(env.ctx, buildLamrimBootstrapScript());
    const r = await run(env.ctx, buildLamrimTextSizeCall({ textSize: 'large' }));
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'NO_BUTTONS');
  });

  test('L-04 Warm Guard：護欄開啟時 play 事件被攔截暫停；play/toggle 動作自動解除護欄', () => {
    const m = makeMedia({ paused: false });
    const env = makeEnv({ medias: [m] });
    run(env.ctx, buildLamrimBootstrapScript());
    run(env.ctx, buildLamrimWarmGuardCall(true));
    assert.equal(m.paused, true, '護欄開啟即暫停已在播放的媒體');
    m.paused = false;
    env.listeners.play[0]({ target: m });
    assert.equal(m.paused, true, 'play 事件被攔截');
    run(env.ctx, buildLamrimControlCall({ action: 'play' }));
    assert.equal(run(env.ctx, 'window.__OS_LAMRIM__.state().guarded'), false);
    m.paused = false;
    env.listeners.play[0]({ target: m });
    assert.equal(m.paused, false, '解除護欄後不再攔截');
  });

  test('L-05：播放鈕為 position:fixed（offsetParent=null）仍須點火，不誤判隱藏', () => {
    const fixedBtn = makeBtn('播放', { fixed: true });
    const m = makeMedia();
    const env = makeEnv({ medias: [m], selectorMap: { '.reader-primary-play': fixedBtn } });
    run(env.ctx, buildLamrimBootstrapScript());
    const r = run(env.ctx, buildLamrimControlCall({ action: 'play' }));
    assert.equal(r.ok, true);
    assert.equal(fixedBtn.clicks, 1);
    assert.equal(m.playCount, 0, '點火成功不得再直接 play()');
  });

  test('播控 seek 夾限在時長內、setRate 夾限 0.5～2.0、遙測回傳時間軸', () => {
    const m = makeMedia({ paused: false, currentTime: 12 });
    const env = makeEnv({ medias: [m] });
    run(env.ctx, buildLamrimBootstrapScript());
    run(env.ctx, buildLamrimControlCall({ action: 'seek', time: 9999 }));
    assert.equal(m.currentTime, 300);
    run(env.ctx, buildLamrimControlCall({ action: 'seekRelative', time: -1000 }));
    assert.equal(m.currentTime, 0);
    run(env.ctx, buildLamrimControlCall({ action: 'setRate', rate: 9 }));
    assert.equal(m.playbackRate, 2);
    const tel = run(env.ctx, LAMRIM_TELEMETRY_CALL);
    assert.equal(tel.engineType, 'audio');
    assert.equal(tel.duration, 300);
    assert.equal(tel.interval.active, false);
  });
});

describe('T-03 YouTube 純淨注入腳本', () => {
  test('僅 youtube 嵌入網址判定；腳本含 MutationObserver 守護與隱藏控制列選擇器', () => {
    assert.equal(isYoutubeEmbedUrl('https://www.youtube.com/embed/abc'), true);
    assert.equal(isYoutubeEmbedUrl('https://www.youtube.com/watch?v=abc'), false);
    const s = buildYoutubePureInjectScript();
    assert.match(s, /MutationObserver/);
    assert.match(s, /\.ytp-chrome-bottom/);
    assert.match(s, /stage-deck-yt-pure-style/);
    assert.doesNotThrow(() => new vm.Script(s));
  });
});
