/**
 * OneStage (壹舞台) 卡匣 1A — 大慈恩淨化樣式（1:1 移植 ppt-stage-deck amrtf-native-controller L81–L170 / L1328–L1515）
 * buildCss / installCleanStyle 皆為「無閉包純函式」，以 Function.toString() 序列化進常駐單例，僅注入一次。
 */

/** 原站三色票（A-02）：warm #f4efe5 / dark #2d2a25 / light #ffffff */
export const THEME_PALETTES = Object.freeze({
  dark: { bg: '#2d2a25', fg: '#dddddd', quoteBg: '#38342e', accent: '#60a5fa' },
  warm: { bg: '#f4efe5', fg: '#0f0f0f', quoteBg: '#eae2d3', accent: '#8c3d1f' },
  light: { bg: '#ffffff', fg: '#0f0f0f', quoteBg: '#f4f4f5', accent: '#0284c7' }
});

export function buildCss(p, t) {
  const fontVw = ((Math.round(28 * p.fontScale) / 1920) * 100).toFixed(4);
  const videoCss = p.showVideoFrame
    ? `html,body{overflow:hidden!important;background:#000!important;cursor:none!important}
      #main_player,#main-course-video-container,#main-course-video-wrapper{position:fixed!important;inset:0!important;top:0!important;left:0!important;width:100vw!important;height:100vh!important;max-width:100vw!important;max-height:100vh!important;margin:0!important;padding:0!important;background:#000!important;z-index:2147483640!important;display:block!important;opacity:1!important;pointer-events:none!important;cursor:none!important}
      #main-course-video,#main-course-video iframe,#main_player iframe{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:100vw!important;max-height:100vh!important;border:0!important;margin:0!important;padding:0!important;background:#000!important;z-index:2147483645!important;display:block!important;pointer-events:none!important;cursor:none!important}
      #main-course-video-navigation,#main-course-video-bottom,#main_player_resizer,[id*="player_resizer"],.gutter,.gutter-horizontal,.split-resizer,[class*="resizer"]{display:none!important}`
    : `html,body,#outer-wrap,#wrap,#main,#content-wrap{margin-left:0!important;margin-right:0!important;padding-left:0!important;padding-right:0!important;left:0!important;right:auto!important;width:100%!important;max-width:100%!important;transform:none!important}
      #main_player,#main-course-video-container,#main-course-video-wrapper,#main-course-video{position:fixed!important;left:-200vw!important;top:0!important;width:100vw!important;height:100vh!important;min-width:100vw!important;max-width:100vw!important;min-height:100vh!important;max-height:100vh!important;opacity:0.01!important;pointer-events:none!important;overflow:hidden!important;z-index:-1!important;margin:0!important;padding:0!important;transform:none!important}
      #main-course-video-navigation,#main-course-video-bottom,#main_player_resizer,[id*="player_resizer"],#course-feedback-qa-section,.no-print.elementor-row,.gutter,.gutter-horizontal,.split-resizer,[class*="resizer"]{display:none!important;width:0!important;height:0!important}
      body .elementor-widget-wrap{display:block!important}
      body .elementor-widget-oew-tabs,body .oew-tabs,body .elementor-widget-wrap>.elementor-element:not(#main_player){width:100%!important;max-width:100%!important;flex:0 0 100%!important;margin-left:0!important;margin-right:0!important;left:0!important;float:none!important}`;

  // A-02：語音高亮開啟時嚴禁覆蓋 .scripture-* 四色經文 / .lrc-highlight / .note-highlight；僅 speechMode:false 才透明化
  const hlCss = p.speechMode
    ? ''
    : `html body .lrc.active,html body .lrc.highlight,html body .lrc.current,html body .lrc.playing,html body .lrc-highlight,html body span.lrc-highlight,html body .entry-content .lrc-highlight,html body .entry-content span.lrc-highlight,html body .note-highlight,html body span.lrc[style*="background"]{background:transparent!important}`;

  return `
    html,body{background:${t.bg}!important;color:${t.fg}!important;overflow-x:hidden!important;display:block!important;width:100%!important;max-width:100%!important;margin:0!important;padding:0!important;scrollbar-width:none!important;-ms-overflow-style:none!important}
    html::-webkit-scrollbar,body::-webkit-scrollbar{display:none!important;width:0!important}
    header,footer,nav,aside,#secondary,.sidebar,.widget-area,.site-header,.site-footer,.breadcrumb,.breadcrumbs,.elementor-location-header,.elementor-location-footer,.post-navigation,#comments,.sharedaddy,.wp-block-navigation,#cookie-notice,.cookie-notice-container,#cookie-law-info-bar,.cky-consent-container,.cli-bar-container,.cmplz-cookiebanner,#moove_gdpr_cookie_info_bar,.ctcc-inner,#omw-announcement,.omw-announcement-btn,.fixed-notice,.announcement-badge,.site-notice,#bottom_toolbar_wrapper,#popmake-general,.popmake-general,.elementor-popup-modal,.dialog-widget,.scroll-to-top,#back-to-top,.ast-scroll-top-icon,.floating-buttons,#scroll-top,#scroll-top-link,.scroll-top,.go-top,#go-top,a[href="#top"],#btn_switch_to_video,.btn_switch_to_video,.switch-to-video-btn,.video-float-btn,[id*="play-this-video"],[class*="play-this-video"],[class*="floating-video"],a[href*="#main_player"],button[onclick*="show_video"],.entry-content a[style*="fixed"],body>div:not(#outer-wrap):not(#wrap):not(#main_player)[style*="position: fixed"][style*="right"],body>div:not(#outer-wrap):not(#wrap):not(#main_player)[style*="position:fixed"][style*="right"],body>a[style*="position: fixed"],body>a[style*="position:fixed"]{display:none!important;opacity:0!important;pointer-events:none!important}
    #audio-player-container,.mejs-container{position:fixed!important;top:-9999px!important;left:-9999px!important;opacity:0!important;pointer-events:none!important;height:0!important;overflow:hidden!important}
    body #page,body #content,body .site-content,body .ast-container,body .container,body .container-fluid,body .content-area,body #primary,body .row,body [class*="col-"],body .tab-content,body .tab-pane,body .elementor-section,body .elementor-section.elementor-section-boxed>.elementor-container,body .elementor-container,body .elementor-row,body .elementor-column,body .elementor-column-wrap,body .elementor-widget-wrap,body .elementor-widget-container,body .e-con,body .e-con-inner,body .oew-tabs,body .oew-tabs-content-wrap,body .oew-tab-content,body .amrtf-amec,body .wp-block-group,body .reading-content{max-width:100%!important;width:100%!important;flex:0 0 100%!important;margin-left:0!important;margin-right:0!important;padding-left:0!important;padding-right:0!important;box-sizing:border-box!important}
    body main,body article,body .entry-content,body .elementor-widget-theme-post-content{max-width:100%!important;width:100%!important;margin:0 auto!important;background:transparent!important;color:${t.fg}!important;font-size:${fontVw}vw!important;line-height:1.75!important;box-sizing:border-box!important}
    body .entry-content,body .elementor-widget-theme-post-content{padding:18px 3.5vw 120px 3.5vw!important}
    html body.single-post.content-max-width .entry-content p,html body.single-post.content-max-width .entry-content div,html body.single-post.content-max-width .entry-content blockquote,html body.single-post.content-max-width .entry-content h1,html body.single-post.content-max-width .entry-content h2,html body.single-post.content-max-width .entry-content h3,html body.single-post.content-max-width .entry-content ul,html body.single-post.content-max-width .entry-content ol,body .entry-content p,body .entry-content p.no-indent,body .entry-content li,body .entry-content div,body .amrtf-amec p{font-size:inherit!important;max-width:100%!important;width:100%!important;margin-left:0!important;margin-right:0!important}
    body .entry-content span{font-size:inherit!important}
    blockquote,.wp-block-quote{max-width:100%!important;width:100%!important;box-sizing:border-box!important;background:${t.quoteBg}!important;border-left:5px solid ${t.accent}!important;padding:14px 22px!important;border-radius:8px!important;margin:14px 0!important}
    body .entry-content [style*="background-color:#f"],body .entry-content [style*="background-color: #f"],body .entry-content [style*="background:#f"],body .entry-content [style*="background: #f"],body .entry-content [style*="background-color: rgb(2"]{background:${t.quoteBg}!important}
    ${hlCss}
    ${videoCss}
  `.trim();
}

/** 常駐單例內的樣式套用器：僅在 CSS 文字真的改變時才寫入 <style>（不重建節點、不重綁事件） */
export function installCleanStyle(S) {
  S.applyStyle = (p) => {
    const t = S.palettes[p.theme] || S.palettes.warm;
    const css = buildCss(p, t);
    let st = document.getElementById('stage-deck-amrtf-clean-style');
    if (!st) {
      st = document.createElement('style');
      st.id = 'stage-deck-amrtf-clean-style';
      (document.head || document.documentElement).appendChild(st);
    }
    if (st.textContent !== css) {
      st.textContent = css;
      S.stats.styleWrites += 1;
    }
    if (document.body) document.body.classList.toggle('amec_theme', p.theme !== 'dark');
    const mp = document.getElementById('main_player');
    if (mp) {
      mp.classList.remove('landscape50', 'pinned');
      for (const k of ['width', 'height', 'top']) mp.style.removeProperty(k);
    }
  };
}
