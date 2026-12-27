/**
 * OneStage (壹舞台) — DSK 2.0 控場工作台 HTML 骨架
 * - 左欄：聚焦「⏱ 倒數 / 🕐 時間」兩大主軌（字幕／角標退居「更多」）、快捷時間、現場微調與 4 張套裝。
 * - 中間：可拖曳垂直分隔線（記憶比例）。
 * - 右欄：16:9 PGM 實景草稿預覽框（自由拖曳、縮放、貼角、更新上屏安全閥）。
 * - 外觀細節（版面／底框／字型／自訂素材）全部收進 #dsk-customize-dialog 彈窗。
 */

export const DSK_STUDIO_HTML = `
<div class="dsk-studio" id="dsk-studio-root">
  <div class="dsk-control-pane">
    <div class="dsk-ch-header">
      <div class="dsk-primary-tabs">
        <button id="btn-dsk-ch-tmr" class="dsk-ch-tab is-primary is-active" type="button" data-ch="tmr">
          <span class="dsk-live-dot" data-dot="tmr"></span>
          <span>⏱ 倒數</span>
        </button>
        <button id="btn-dsk-ch-clk" class="dsk-ch-tab is-primary" type="button" data-ch="clk">
          <span class="dsk-live-dot" data-dot="clk"></span>
          <span>🕐 時間</span>
        </button>
      </div>
      <div class="dsk-more-chs">
        <span class="dsk-more-lbl">更多</span>
        <button id="btn-dsk-tab-dsk1" class="dsk-ch-tab is-minor" type="button" data-ch="dsk1">
          <span class="dsk-live-dot" data-dot="dsk1"></span>
          <span>字幕</span>
        </button>
        <button id="btn-dsk-tab-dsk2" class="dsk-ch-tab is-minor" type="button" data-ch="dsk2">
          <span class="dsk-live-dot" data-dot="dsk2"></span>
          <span>角標</span>
        </button>
      </div>
      <button id="btn-dsk-all-off" class="btn btn-xs dsk-all-off-btn" type="button" title="一鍵收回大螢幕上全部 DSK 疊加">全部收回</button>
    </div>

    <div id="dsk-pane-tmr" class="dsk-subpane">
      <div class="dsk-section-row">
        <span class="dsk-field-lbl">快捷</span>
        <div class="dsk-preset-row">
          <button class="dsk-preset-btn" type="button" data-cd-preset="180">3分</button>
          <button class="dsk-preset-btn" type="button" data-cd-preset="300">5分</button>
          <button class="dsk-preset-btn" type="button" data-cd-preset="600">10分</button>
          <button class="dsk-preset-btn" type="button" data-cd-preset="900">15分</button>
          <button class="dsk-preset-btn" type="button" data-cd-preset="1800">30分</button>
        </div>
      </div>

      <div class="dsk-section-row">
        <span class="dsk-field-lbl">時間</span>
        <select id="sel-cd-mode" class="input-ctl dsk-mini-sel" title="倒數模式">
          <option value="duration">固定時長</option>
          <option value="targetTime">目標時刻</option>
        </select>
        <span id="dsk-cd-dur-wrap" class="dsk-inline-group">
          <input id="inp-cd-min" class="input-ctl input-num dsk-num-inp" type="number" min="0" max="120" value="5" title="分鐘" />
          <span class="unit-txt">分</span>
          <input id="inp-cd-sec-part" class="input-ctl input-num dsk-num-inp" type="number" min="0" max="59" value="0" title="秒數" />
          <span class="unit-txt">秒</span>
        </span>
        <input id="inp-cd-sec" type="number" min="5" max="7200" value="300" hidden />
        <input id="inp-cd-time" class="input-ctl input-time dsk-time-inp" type="text" placeholder="19:30" title="目標時刻 (HH:mm)" hidden />
      </div>

      <div class="dsk-section-row">
        <span class="dsk-field-lbl">標題</span>
        <input id="inp-cd-label" class="input-ctl dsk-grow" type="text" value="距離開講" placeholder="倒數標題（如：距離開講）" />
        <input id="inp-cd-expired" class="input-ctl dsk-exp-inp" type="text" placeholder="歸零文字" title="倒數歸零後顯示的文字" />
        <label class="dsk-chk" title="倒數歸零 3 秒後自動從大螢幕收回"><input id="chk-cd-autohide" type="checkbox" /> 歸零3秒撤</label>
      </div>

      <div class="dsk-live-adj-bar">
        <span class="dsk-live-adj-lbl">現場微調</span>
        <div class="dsk-tmr-adj">
          <button id="btn-tmr-sub1m" class="btn btn-xs" type="button" title="線上倒數立即減 1 分鐘">-1m</button>
          <button id="btn-tmr-add1m" class="btn btn-xs" type="button" title="線上倒數立即加 1 分鐘">+1m</button>
          <button id="btn-tmr-pause" class="btn btn-xs" type="button" data-icon="pause">暫停</button>
          <button id="btn-tmr-reset" class="btn btn-xs" type="button" data-icon="rotate-ccw">重置</button>
        </div>
        <span id="dsk-tmr-live-val" class="dsk-tmr-live-val">待命</span>
      </div>
    </div>

    <div id="dsk-pane-clk" class="dsk-subpane" hidden>
      <div class="dsk-section-row">
        <span class="dsk-field-lbl">格式</span>
        <select id="sel-clock-fmt" class="input-ctl dsk-mini-sel" title="時間格式">
          <option value="HH:mm">19:30（簡潔）</option>
          <option value="HH:mm:ss">19:30:45（含秒）</option>
        </select>
        <label class="dsk-chk"><input id="chk-clock-date" type="checkbox" /> 顯示日期星期</label>
      </div>
      <div class="dsk-section-row">
        <span class="dsk-field-lbl">標語</span>
        <input id="inp-clk-heading" class="input-ctl dsk-grow" type="text" placeholder="選填標語（例如：廣海明月研討）" />
      </div>
    </div>

    <div id="dsk-pane-card" class="dsk-subpane" hidden>
      <div class="dsk-section-row">
        <span class="dsk-field-lbl">來源</span>
        <div class="dsk-pill-group">
          <button class="dsk-pill-btn is-active" type="button" data-card-src="text" data-icon="pencil">打字</button>
          <button class="dsk-pill-btn" type="button" data-card-src="image" data-icon="image">圖片</button>
          <button class="dsk-pill-btn" type="button" data-card-src="ppt" data-icon="presentation">PPT</button>
        </div>
        <select id="sel-card-key" class="input-ctl dsk-mini-sel" title="去背模式" hidden>
          <option value="alpha">透明原圖</option>
          <option value="luma-black">去黑底</option>
          <option value="luma-white">去白底</option>
          <option value="chroma-green">綠幕去背</option>
        </select>
        <button id="btn-card-pick-src" class="btn btn-xs" type="button" hidden data-icon="folder">選檔</button>
        <span id="lbl-card-src" class="unit-txt dsk-ellipsis" hidden></span>
      </div>
      <div id="dsk-card-text-row" class="dsk-section-row">
        <input id="inp-card-title" class="input-ctl dsk-grow" type="text" placeholder="主標題（如：主講：○○法師）" />
        <input id="inp-card-sub" class="input-ctl dsk-grow" type="text" placeholder="副標題（選填）" />
        <select id="sel-card-align" class="input-ctl dsk-mini-sel" title="對齊">
          <option value="center">置中</option>
          <option value="left">靠左</option>
          <option value="right">靠右</option>
        </select>
        <label class="dsk-chk"><input id="chk-card-clearcut" type="checkbox" /> 隨CUT撤</label>
      </div>
    </div>

    <div id="dsk-tpl-row-wrap" class="dsk-tpl-block">
      <div class="dsk-block-head">
        <span class="dsk-block-title">常用套裝（點選即預覽）</span>
      </div>
      <div id="dsk-template-row" class="dsk-card-grid"></div>
    </div>

    <div class="dsk-left-foot">
      <button id="btn-dsk-customize" class="btn btn-xs" type="button" data-icon="sliders">自訂外觀 / 字型與背景</button>
      <div class="dsk-foot-secondary">
        <button id="btn-dsk-add-rundown" class="btn btn-xs" type="button" title="將目前草稿加入課程流程">＋ 流程</button>
        <button id="btn-dsk-save-lib" class="btn btn-xs" type="button" title="存入永久素材庫（可綁定常用 6 宮格一鍵開關）" data-icon="star">存素材池</button>
      </div>
    </div>
  </div>

  <div id="dsk-studio-splitter" class="dsk-splitter" role="separator" aria-orientation="vertical" title="左右拖曳調整預覽框大小（雙擊還原預設）">
    <span class="dsk-splitter-grip"></span>
  </div>

  <div class="dsk-preview-pane">
    <div class="dsk-preview-head">
      <span class="dsk-preview-title">PGM 草稿預覽（16:9）</span>
      <span id="dsk-draft-badge" class="dsk-draft-badge is-standby">待命預覽</span>
      <select id="sel-dsk-preview-bg" class="input-ctl dsk-bg-sel" title="預覽底圖模式">
        <option value="pgm">PGM 實景</option>
        <option value="grid">純黑格線</option>
      </select>
    </div>

    <div class="dsk-preview-canvas-slot">
      <div id="dsk-preview-stage" class="dsk-preview-stage-wrap">
        <div id="dsk-pgm-backdrop" class="dsk-pgm-backdrop">
          <div id="dsk-pgm-bg-grid" class="dsk-pgm-bg-grid"></div>
          <video id="dsk-pgm-bg-video" class="dsk-bg-media" autoplay muted playsinline hidden></video>
          <img id="dsk-pgm-bg-img" class="dsk-bg-media" alt="" hidden />
          <canvas id="dsk-pgm-bg-canvas" class="dsk-bg-media" hidden></canvas>
          <div id="dsk-pgm-bg-text" class="mon-text dsk-bg-text" hidden></div>
          <div id="dsk-pgm-bg-blackout" class="dsk-bg-empty-tag" hidden>舞台黑屏中</div>
        </div>
        <div id="dsk-draft-layer" class="dsk-layer mon-dsk-scale dsk-draft-layer is-dsk-editable"></div>
      </div>
    </div>

    <div class="dsk-preview-tools">
      <div class="dsk-anchor-group" role="group" aria-label="快捷對位">
        <button class="dsk-tool-btn" type="button" data-dsk-anchor="top-left" title="左上角">↖</button>
        <button class="dsk-tool-btn" type="button" data-dsk-anchor="top-right" title="右上角">↗</button>
        <button class="dsk-tool-btn" type="button" data-dsk-anchor="bottom-left" title="左下角">↙</button>
        <button class="dsk-tool-btn" type="button" data-dsk-anchor="bottom-right" title="右下角">↘</button>
        <button class="dsk-tool-btn" type="button" data-dsk-anchor="center" title="置中">置中</button>
        <button class="dsk-tool-btn" type="button" data-dsk-anchor="hero" title="全螢幕顯示">全螢幕</button>
        <button id="btn-dsk-pos-reset" class="dsk-tool-btn" type="button" title="還原預設位置與大小">復位</button>
      </div>
      <div class="dsk-scale-group">
        <button id="btn-dsk-scale-down" class="dsk-tool-btn" type="button" title="縮小元件">−</button>
        <span id="dsk-coord-pill" class="dsk-coord-pill" title="拖曳調整位置，滾輪或拉角調整大小">100%</span>
        <button id="btn-dsk-scale-up" class="dsk-tool-btn" type="button" title="放大元件">＋</button>
      </div>
    </div>

    <div class="dsk-commit-bar">
      <button id="btn-dsk-commit" class="btn btn-sm dsk-commit-btn" type="button">▶ 顯示到大螢幕</button>
      <button id="btn-dsk-revert" class="btn btn-sm dsk-revert-btn" type="button" hidden>↩ 還原</button>
      <button id="btn-dsk-take-off" class="btn btn-sm dsk-takeoff-btn" type="button" hidden>⏹ 收回畫面</button>
    </div>
  </div>
</div>

<dialog id="dsk-customize-dialog" class="quick-modal dsk-customize-dlg">
  <div class="study-head dsk-dlg-head">
    <h3>自訂外觀</h3>
    <button id="btn-dsk-customize-close" class="btn btn-xs btn-dark" type="button">完成</button>
  </div>

  <div class="dsk-dlg-preview-wrap">
    <div id="dsk-dlg-preview-stage" class="dsk-dlg-preview-stage">
      <div class="dsk-pgm-bg-grid"></div>
      <div id="dsk-dlg-preview-layer" class="dsk-layer mon-dsk-scale"></div>
    </div>
  </div>

  <div class="dsk-dlg-tabs" role="tablist" aria-label="外觀分類">
    <button class="dsk-dlg-tab is-active" type="button" role="tab" data-dlg-tab="style">樣式</button>
    <button class="dsk-dlg-tab" type="button" role="tab" data-dlg-tab="font">字型</button>
    <button class="dsk-dlg-tab" type="button" role="tab" data-dlg-tab="backdrop" id="btn-dlg-tab-backdrop">背景</button>
  </div>

  <div class="dsk-dlg-body">
    <div id="dsk-dlg-pane-style" class="dsk-dlg-pane">
      <div id="dsk-layout-pills-wrap" class="dsk-dlg-section">
        <span class="dsk-block-title">形狀</span>
        <div id="dsk-layout-pills" class="dsk-layout-grid"></div>
      </div>
      <div class="dsk-dlg-section">
        <span class="dsk-block-title">配色</span>
        <div id="dsk-theme-pills" class="dsk-swatch-grid"></div>
      </div>
      <div class="dsk-dlg-section">
        <span class="dsk-block-title">陰影</span>
        <div id="dsk-shadow-pills" class="dsk-shadow-grid"></div>
        <div id="dsk-shadow-custom-bar" class="dsk-shadow-custom-bar" hidden>
          <label class="dsk-color-picker-wrap" title="陰影顏色">
            <input id="inp-dsk-shadow-color" type="color" value="#000000" />
            <span>顏色</span>
          </label>
          <label class="dsk-range-item">
            <span>擴散</span>
            <input id="rng-dsk-shadow-blur" type="range" min="0" max="100" value="50" />
            <span id="lbl-dsk-shadow-blur" class="dsk-range-val">50%</span>
          </label>
          <label class="dsk-range-item">
            <span>距離</span>
            <input id="rng-dsk-shadow-offset" type="range" min="0" max="100" value="25" />
            <span id="lbl-dsk-shadow-offset" class="dsk-range-val">25%</span>
          </label>
        </div>
      </div>
    </div>

    <div id="dsk-dlg-pane-font" class="dsk-dlg-pane" hidden>
      <div id="dsk-font-cards" class="dsk-font-grid"></div>
      <div class="dsk-color-bar">
        <span class="dsk-color-lbl">文字顏色</span>
        <label class="dsk-color-picker-wrap" title="點擊開啟色盤自由拖曳選色">
          <input id="inp-dsk-text-color" type="color" value="#ffffff" />
          <span>色盤</span>
        </label>
        <div id="dsk-color-swatches" class="dsk-color-swatches">
          <button type="button" class="dsk-color-dot" data-text-color="#ffffff" style="background:#ffffff" title="純白" aria-label="純白"></button>
          <button type="button" class="dsk-color-dot" data-text-color="#fde68a" style="background:#fde68a" title="莊嚴金" aria-label="莊嚴金"></button>
          <button type="button" class="dsk-color-dot" data-text-color="#18181b" style="background:#18181b" title="墨黑" aria-label="墨黑"></button>
          <button type="button" class="dsk-color-dot" data-text-color="#38bdf8" style="background:#38bdf8" title="天藍" aria-label="天藍"></button>
          <button type="button" class="dsk-color-dot" data-text-color="#34d399" style="background:#34d399" title="翠綠" aria-label="翠綠"></button>
          <button type="button" class="dsk-color-dot" data-text-color="#fb7185" style="background:#fb7185" title="亮紅" aria-label="亮紅"></button>
        </div>
        <button id="btn-dsk-text-color-auto" class="btn btn-xs" type="button">跟隨主題</button>
      </div>
      <div id="dsk-asset-msg" class="unit-txt dsk-dlg-msg"></div>
    </div>

    <div id="dsk-dlg-pane-backdrop" class="dsk-dlg-pane" hidden>
      <div id="dsk-backdrop-box-hint" class="dsk-dlg-hint" hidden>點選背景會自動切換為「牌匾」顯示</div>
      <div id="dsk-backdrop-grid" class="dsk-bg-grid"></div>
    </div>
  </div>

  <div class="dsk-dlg-foot">
    <button id="btn-dsk-reset" class="btn btn-xs" type="button">還原預設</button>
    <div class="dsk-dlg-save-group">
      <select id="sel-dsk-save-slot" class="input-ctl dsk-mini-sel" title="選擇要覆蓋的常用套裝格">
        <option value="0">套裝 1</option>
        <option value="1">套裝 2</option>
        <option value="2">套裝 3</option>
        <option value="3">套裝 4</option>
      </select>
      <input id="inp-dsk-save-name" class="input-ctl dsk-save-name-inp" type="text" maxlength="20" placeholder="套裝名稱（選填）" title="為此常用套裝取名（最多 20 字）" />
      <button id="btn-dsk-save-fav" class="btn btn-xs btn-dark" type="button" data-icon="star">存入</button>
    </div>
  </div>

  <div class="dsk-hidden-selects">
    <select id="sel-dsk-layout"></select>
    <select id="sel-dsk-font"></select>
    <select id="sel-dsk-theme"></select>
    <select id="sel-dsk-backdrop"></select>
    <select id="sel-card-theme"></select>
    <select id="sel-card-font"></select>
    <select id="sel-clock-pos">
      <option value="top-right">右上</option>
      <option value="top-left">左上</option>
      <option value="bottom-right">右下</option>
      <option value="bottom-left">左下</option>
    </select>
  </div>
</dialog>`;
