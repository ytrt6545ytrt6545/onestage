/**
 * OneStage (壹舞台) 卡匣 1B — YouTube 純淨去控制列（嵌入 iframe 內注入）
 * 1:1 取自舊專案實戰 CSS：隱藏標題、控制列、浮水印、結束推薦、氣泡提示與大播放鈕，游標與互動全封。
 */

export const YT_PURE_STYLE_ID = 'stage-deck-yt-pure-style';

export const YT_PURE_CSS_LINES = [
  'html, body, #player, .html5-video-player { cursor: none !important; user-select: none !important; overflow: hidden !important; background: #000 !important; }',
  'body > *:not(#player):not(#player-controls), #global-loader, #bottom-sheet-wrapper,',
  '#player-controls > *:not(ytm-custom-control), ytm-custom-control > *:not(ytm-watch-player-controls),',
  'ytm-watch-player-controls > *:not(video-cover), video-cover button,',
  'cued-overlay, .ytmCuedOverlayHost, .ytmCuedOverlayGradient, .ytmCuedOverlayPlayButton,',
  '#player-controls-a11y-toggle, .ytmA11yStylesHiddenButton, #player-control-overlay, .player-controls-content,',
  '.html5-video-player > *:not(.html5-video-container):not(.ytp-cued-thumbnail-overlay):not(.ytp-caption-window-container),',
  '.ytp-chrome-top, .ytp-chrome-top-buttons, .ytp-chrome-bottom, .ytp-chrome-controls,',
  '.ytp-progress-bar-container, .ytp-title, .ytp-title-channel, .ytp-title-text, .ytp-title-beacon,',
  '.ytp-share-button, .ytp-watch-later-button, .ytp-copylink-button, .ytp-cards-button, .ytp-cards-teaser,',
  '.ytp-overflow-button, .ytp-fullscreen-quick-actions, .ytp-quick-actions,',
  '.ytp-right-controls, .ytp-left-controls, .ytp-time-display, .ytp-chapter-container,',
  '.ytp-youtube-button, .ytp-fullscreen-button, .ytp-miniplayer-button, .ytp-size-button,',
  '.ytp-subtitles-button, .ytp-settings-button, .ytp-mute-button, .ytp-unmute,',
  '.ytp-gradient-top, .ytp-gradient-bottom, .ytp-watermark, a.ytp-watermark, .iv-branding, .branding-img-container,',
  '.ytp-paid-content-overlay, .ytp-impression-link, .ytp-clip-attribution,',
  '.ytp-pause-overlay, .ytp-pause-overlay-container, .ytp-expand-pause-overlay, .ytp-scroll-min,',
  '.ytp-ce-element, .ytp-ce-covering-overlay, .ytp-ce-element-show,',
  '.ytp-endscreen-content, .ytp-endscreen-paginate, .ytp-videowall-still, .ytp-suggestion-set,',
  '.ytp-popup, .ytp-settings-menu, .ytp-panel, .ytp-tooltip, .ytp-doubletap-ui, .ytp-doubletap-ui-legacy,',
  '.ytp-bezel, .ytp-bezel-text-wrapper, .ytp-bezel-text-hide, .ytp-bezel-icon,',
  '.ytp-large-play-button, .ytp-large-play-button-bg, .ytp-cued-thumbnail-overlay button,',
  '.ytp-spinner, .ytp-spinner-container, .ytp-spinner-rotator, .ytp-spinner-message {',
  '  display: none !important; opacity: 0 !important; visibility: hidden !important; pointer-events: none !important;',
  '}',
  '#player-controls, ytm-custom-control, ytm-watch-player-controls, video-cover { pointer-events: none !important; }'
];

export function isYoutubeEmbedUrl(url) {
  return /^https?:\/\/(?:www\.)?(?:youtube\.com|youtube-nocookie\.com)\/embed\//i.test(String(url || ''));
}

/** 於 YouTube frame 內執行：寫入一次樣式並以 MutationObserver 守護不被覆蓋（frame 內僅綁一次） */
export function buildYoutubePureInjectScript() {
  return `(() => {
    const host = String((location && location.hostname) || '').toLowerCase();
    if (!host.includes('youtube') && !host.includes('youtu.be')) return false;
    const styleId = ${JSON.stringify(YT_PURE_STYLE_ID)};
    const cssText = ${JSON.stringify(YT_PURE_CSS_LINES)}.join('\\n');
    const ensureStyle = () => {
      let el = document.getElementById(styleId);
      if (!el) {
        const parent = document.head || document.documentElement;
        if (!parent) return false;
        el = document.createElement('style');
        el.id = styleId;
        el.textContent = cssText;
        parent.appendChild(el);
      } else if (el.textContent !== cssText) {
        el.textContent = cssText;
      }
      return true;
    };
    const applied = ensureStyle();
    if (!window.__stageDeckYtPureGuard) {
      window.__stageDeckYtPureGuard = true;
      const attach = () => {
        ensureStyle();
        const target = document.head || document.documentElement;
        if (target && typeof MutationObserver === 'function') {
          new MutationObserver(() => ensureStyle()).observe(target, { childList: true });
        }
      };
      if (document.head || document.documentElement) attach();
      else window.addEventListener('DOMContentLoaded', attach, { once: true });
    }
    return applied;
  })();`;
}
