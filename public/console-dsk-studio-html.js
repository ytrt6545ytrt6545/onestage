/**
 * OneStage (壹舞台) — 舊版雙欄 DSK 編輯區 ＋ 右側 ATEM 通道控台 HTML 骨架
 * 保留所有既有控制項 ID 以維持 100% 測試與 AI 指令相容。
 */

export const DSK_STUDIO_HTML = `
<div class="dsk-studio">
  <div class="dsk-editor-pane">
    <div class="dsk-ch-tabs">
      <button id="btn-dsk-tab-dsk1" class="dsk-ch-tab" type="button" data-ch="dsk1">DSK 1 · 字幕</button>
      <button id="btn-dsk-tab-dsk2" class="dsk-ch-tab" type="button" data-ch="dsk2">DSK 2 · 角標</button>
      <button id="btn-dsk-ch-clk" class="dsk-ch-tab" type="button" data-ch="clk">CLK · 時間</button>
      <button id="btn-dsk-ch-tmr" class="dsk-ch-tab is-active" type="button" data-ch="tmr">TMR · 倒數</button>
      <div id="dsk-fav-row" class="dsk-fav-row" style="margin-left:auto"></div>
      <button id="btn-dsk-save-fav" class="btn btn-xs" type="button" aria-label="將目前樣式存入最愛格 1" title="將目前樣式存入最愛格 1" data-icon="save"></button>
    </div>

    <div id="dsk-pane-card" class="dsk-subpane" hidden>
      <div class="dsk-field-row" style="margin-bottom:4px">
        <div class="dsk-pill-group">
          <button class="dsk-pill-btn is-active" type="button" data-card-src="text" data-icon="pencil">打字</button>
          <button class="dsk-pill-btn" type="button" data-card-src="image" data-icon="image">圖片</button>
          <button class="dsk-pill-btn" type="button" data-card-src="ppt" data-icon="presentation">PPT</button>
        </div>
        <select id="sel-card-key" class="input-ctl dsk-mini-sel" style="max-width:96px" title="去背模式" hidden>
          <option value="alpha">透明原圖</option>
          <option value="luma-black">去黑底</option>
          <option value="luma-white">去白底</option>
          <option value="chroma-green">綠幕去背</option>
        </select>
        <button id="btn-card-pick-src" class="btn btn-xs" type="button" hidden data-icon="folder">選檔</button>
        <span id="lbl-card-src" class="unit-txt" hidden></span>
      </div>
      <div id="dsk-card-text-row" class="dsk-field-row">
        <input id="inp-card-title" class="input-ctl" type="text" value="主講：廣海明月研討專題" placeholder="主標題（如：主講：○○法師）" />
        <input id="inp-card-sub" class="input-ctl" type="text" value="請將手機調為靜音，感謝配合" placeholder="副標題（選填）" />
        <select id="sel-card-align" class="input-ctl dsk-mini-sel" style="max-width:74px" title="對齊">
          <option value="center">置中</option><option value="left">靠左</option><option value="right">靠右</option>
        </select>
        <label class="dsk-chk"><input id="chk-card-clearcut" type="checkbox" /> 隨CUT撤</label>
      </div>
    </div>

    <div id="dsk-pane-clk" class="dsk-subpane" hidden>
      <div class="dsk-field-row">
        <select id="sel-clock-fmt" class="input-ctl dsk-mini-sel" title="時間格式" style="max-width:118px">
          <option value="HH:mm">19:30（簡潔）</option>
          <option value="HH:mm:ss">19:30:45（含秒）</option>
        </select>
        <label class="dsk-chk"><input id="chk-clock-date" type="checkbox" /> 顯示日期星期</label>
        <select id="sel-clock-pos" class="input-ctl dsk-pos-sel" title="角落位置">
          <option value="top-right">右上</option><option value="top-left">左上</option>
          <option value="bottom-right">右下</option><option value="bottom-left">左下</option>
        </select>
        <input id="inp-clk-heading" class="input-ctl" type="text" placeholder="標語（選填，可留空）" />
      </div>
    </div>

    <div id="dsk-pane-tmr" class="dsk-subpane">
      <div class="dsk-field-row">
        <select id="sel-cd-mode" class="input-ctl dsk-mini-sel" title="倒數模式" style="flex:0 0 88px;max-width:96px">
          <option value="duration">固定時長</option>
          <option value="targetTime">目標時刻</option>
        </select>
        <input id="inp-cd-min" class="input-ctl input-num" type="number" min="0" max="120" value="5" style="width:46px" title="分鐘" />
        <span class="unit-txt">分</span>
        <input id="inp-cd-sec-part" class="input-ctl input-num" type="number" min="0" max="59" value="0" style="width:46px" title="秒數" />
        <span class="unit-txt">秒</span>
        <input id="inp-cd-sec" class="input-ctl input-num" type="number" min="5" max="7200" value="300" hidden />
        <input id="inp-cd-time" class="input-ctl input-time" type="text" placeholder="19:30" title="目標時刻 (HH:mm)" hidden />
        <input id="inp-cd-expired" class="input-ctl" type="text" placeholder="歸零文字 (如:即將開始)" style="max-width:130px" />
        <label class="dsk-chk"><input id="chk-cd-autohide" type="checkbox" /> 歸零3秒撤</label>
        <input id="inp-cd-label" class="input-ctl" type="text" value="距離開講" placeholder="倒數標題" style="max-width:96px" />
      </div>
    </div>

    <div id="dsk-tpl-row-wrap" class="dsk-field-row">
      <span class="dsk-field-lbl">版型</span>
      <div id="dsk-template-row" class="dsk-card-grid"></div>
    </div>

    <div class="dsk-field-row">
      <span class="dsk-field-lbl">字型</span>
      <div id="dsk-font-cards" class="dsk-card-grid"></div>
    </div>

    <div class="dsk-field-row">
      <button id="btn-dsk-webfont" class="btn btn-xs" type="button" title="從開源字型目錄下載並套用" data-icon="globe">找網路上開源的字型</button>
      <button id="btn-asset-font" class="btn btn-xs" type="button" title="匯入本機 TTF/OTF 字型" data-icon="type">匯入字型</button>
      <button id="btn-asset-image" class="btn btn-xs" type="button" title="匯入 PNG/JPG/WEBP 背景圖" data-icon="image">匯入背景圖</button>
      <span id="dsk-asset-msg" class="unit-txt"></span>
    </div>

    <div id="dsk-layout-pills-wrap" class="dsk-field-row">
      <span class="dsk-field-lbl">版面</span>
      <div id="dsk-layout-pills" class="dsk-pill-group"></div>
    </div>

    <div class="dsk-field-row">
      <div id="dsk-theme-pills" class="dsk-pill-group"></div>
      <button id="btn-dsk-reset" class="btn btn-xs" type="button" title="還原此軌預設樣式">⌖ 復位</button>
      <select id="sel-dsk-backdrop" class="input-ctl dsk-mini-sel" title="背景底圖" style="max-width:130px"></select>
    </div>

    <div class="dsk-hidden-selects">
      <select id="sel-dsk-layout"></select>
      <select id="sel-dsk-font"></select>
      <select id="sel-dsk-theme"></select>
      <select id="sel-card-theme"></select>
      <select id="sel-card-font"></select>
      <button id="btn-dsk-clock" type="button"></button>
      <button id="btn-dsk-cd" type="button"></button>
      <button id="btn-dsk-card" type="button"></button>
    </div>

    <div class="dsk-editor-foot">
      <span id="dsk-coord-pill" class="dsk-coord-pill">TMR · X 50% · Y 10%</span>
      <div class="mode-switch">
        <button id="btn-dsk-add-rundown" class="btn btn-xs" type="button" title="將目前 DSK 疊加加入課程流程">＋ 流程</button>
        <button id="btn-dsk-save-lib" class="btn btn-xs" type="button" title="存入永久素材庫（可綁定常用 6 宮格一鍵 Toggle）" data-icon="star">存入素材池</button>
        <button id="btn-dsk-apply-cur" class="btn btn-xs btn-dark" type="button">套用至當前軌</button>
      </div>
    </div>
  </div>

  <div class="dsk-atem-pane">
    <div class="dsk-atem-head">
      <span class="dsk-atem-title" data-icon="sliders">ATEM DSK 通道控台</span>
      <button id="btn-dsk-all-off" class="btn btn-xs" type="button" title="一鍵關閉全部 4 軌 DSK 疊加">全滅</button>
    </div>
    <div class="dsk-atem-list" id="dsk-atem-list">
      <div class="dsk-atem-row" data-atem-ch="dsk1">
        <div class="dsk-atem-main">
          <span class="dsk-atem-tag">DSK 1</span>
          <span id="atem-val-dsk1" class="dsk-atem-val is-empty">(字幕未裝填)</span>
          <div class="dsk-atem-btns">
            <button id="atem-tie-dsk1" class="dsk-atem-btn" type="button">TIE</button>
            <button id="atem-auto-dsk1" class="dsk-atem-btn" type="button">AUTO</button>
            <button id="atem-on-dsk1" class="dsk-atem-btn" type="button">ON AIR</button>
          </div>
        </div>
      </div>
      <div class="dsk-atem-row" data-atem-ch="dsk2">
        <div class="dsk-atem-main">
          <span class="dsk-atem-tag">DSK 2</span>
          <span id="atem-val-dsk2" class="dsk-atem-val is-empty">(角標未裝填)</span>
          <div class="dsk-atem-btns">
            <button id="atem-tie-dsk2" class="dsk-atem-btn" type="button">TIE</button>
            <button id="atem-auto-dsk2" class="dsk-atem-btn" type="button">AUTO</button>
            <button id="atem-on-dsk2" class="dsk-atem-btn" type="button">ON AIR</button>
          </div>
        </div>
      </div>
      <div class="dsk-atem-row" data-atem-ch="clk">
        <div class="dsk-atem-main">
          <span class="dsk-atem-tag">CLK</span>
          <span id="atem-val-clk" class="dsk-atem-val">--:--</span>
          <div class="dsk-atem-btns">
            <button id="atem-tie-clk" class="dsk-atem-btn" type="button">TIE</button>
            <button id="atem-auto-clk" class="dsk-atem-btn" type="button">AUTO</button>
            <button id="atem-on-clk" class="dsk-atem-btn" type="button">ON AIR</button>
          </div>
        </div>
      </div>
      <div class="dsk-atem-row is-selected" data-atem-ch="tmr">
        <div class="dsk-atem-main">
          <span class="dsk-atem-tag">TMR</span>
          <span id="atem-val-tmr" class="dsk-atem-val">05:00</span>
          <div class="dsk-atem-btns">
            <button id="atem-tie-tmr" class="dsk-atem-btn" type="button">TIE</button>
            <button id="atem-auto-tmr" class="dsk-atem-btn" type="button">AUTO</button>
            <button id="atem-on-tmr" class="dsk-atem-btn" type="button">ON AIR</button>
          </div>
        </div>
        <div class="dsk-atem-sub">
          <div class="dsk-tmr-adj">
            <button id="btn-tmr-sub1m" class="btn btn-xs" type="button">-1m</button>
            <button id="btn-tmr-add1m" class="btn btn-xs" type="button">+1m</button>
            <button id="btn-tmr-pause" class="btn btn-xs" type="button" data-icon="pause">暫停</button>
            <button id="btn-tmr-reset" class="btn btn-xs" type="button" data-icon="rotate-ccw">重置</button>
          </div>
          <span id="atem-coord-tmr" class="unit-txt">X 50% · Y 10%</span>
        </div>
      </div>
    </div>

    <div class="dsk-assets-compact" id="dsk-assets-box">
      <div class="dsk-atem-title" style="font-size:11px" data-icon="folder">自訂背景圖／字型資產</div>
      <div id="dsk-assets-list" class="dsk-assets-list"></div>
    </div>
  </div>
</div>`;
