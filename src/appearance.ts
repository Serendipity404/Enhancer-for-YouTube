import { isMobileSite, isPopup } from "./player";
import { nativeCss } from './subtitle-style';
import { themeCss } from "./themes";
import { settings as s, ui } from "./store";
export function appearanceCss() {
  const mobile = isMobileSite();
  const nativeControls = mobile
    ? ':has(#player-control-overlay.fadein yt-progress-bar)'
    : '.html5-video-player:not(.ytp-autohide):has(.ytp-chrome-bottom), :has(.html5-video-player:not(.ytp-autohide) .ytp-chrome-bottom)';
  const rules: string[] = [
    "#ye-toolbar-host[hidden]{display:none!important}",
    ":fullscreen > #ye-toolbar-host{opacity:1!important;--ye-fullscreen-toolbar-opacity:1;--ye-embed-opacity:1!important;--ye-embed-control-pointer-events:auto!important}",
    `:fullscreen:not(${nativeControls}) > #ye-toolbar-host{visibility:hidden!important}`,
    "#ye-toolbar-host:hover,#ye-toolbar-host:focus-within{opacity:1!important}",
    "#ye-toolbar-host[data-embed]{bottom:128px;pointer-events:none}",
    "#ye-toolbar-host[data-embed-playing]:not([data-embed-pointer]){--ye-embed-opacity:0;--ye-embed-control-pointer-events:none}",
  ];
  const hide = (key: string, selector: string) => {
    if (s[key]) rules.push(`${selector}{display:none!important}`);
  };
  if (!s.hoverPreviewPlayback)
    rules.push("#inline-preview-player{display:none!important}");
  hide("hideComments", "ytd-comments,ytm-watch yt-video-metadata-carousel-view-model:has(comments-entry-point-teaser-view-model),ytm-engagement-panel:has(.engagement-panel-comments-section)");
  hide("hideChat", "ytd-live-chat-frame,ytm-live-chat,ytm-live-chat-frame,ytm-engagement-panel:has(.engagement-panel-live-chat)");
  hide("hideRelated", "ytd-watch-flexy #related,ytm-watch .related-items-container");
  hide(
    "hideShorts",
    "ytd-reel-shelf-renderer,ytd-rich-shelf-renderer[is-shorts],ytd-reel-item-renderer,ytm-shorts-lockup-view-model,yt-shorts-lockup-view-model-v2,ytm-rich-section-renderer:has(ytm-shorts-lockup-view-model),ytm-reel-shelf-renderer",
  );
  hide(
    "hideCards",
    ".ytp-ce-element,.ytp-cards-teaser,.ytp-cards-button,.ytp-endscreen-content",
  );
  if (isPopup() && mobile) {
    rules.push(`html,body{overflow:hidden!important;margin:0!important;background:#000!important}
      ytm-mobile-topbar-renderer,ytm-watch,ytm-pivot-bar-renderer{display:none!important}
      #player-container-id,#player-container-id>#player,#movie_player{width:100vw!important;height:100dvh!important;inset:0!important;padding:0!important}
      #player-container-id{position:fixed!important}`);
  } else if (isPopup())
    rules.push(
      "html,body,ytd-app,ytd-page-manager,ytd-watch-flexy{margin:0!important;padding:0!important;background:#000!important;overflow:hidden!important} ytd-masthead,ytd-guide-renderer,ytd-mini-guide-renderer,#secondary,#below,#comments{display:none!important} ytd-watch-flexy #columns,ytd-watch-flexy #primary,ytd-watch-flexy #primary-inner,ytd-watch-flexy #player-container-outer,ytd-watch-flexy #player-container-inner,ytd-watch-flexy #player{width:100vw!important;height:100vh!important;min-width:0!important;max-width:none!important;margin:0!important;padding:0!important} #movie_player{width:100vw!important;height:100vh!important}",
    );
  const filtered = ui.filters;
  rules.push(
    `video{filter:${filtered ? `brightness(${s.brightness}%) contrast(${s.contrast}%) saturate(${s.saturation}%) grayscale(${s.grayscale}%) sepia(${s.sepia}%) invert(${s.inversion}%) blur(${s.blur}px)` : "none"}!important;transform:scale(${s.flip ? -1 : 1},${s.flipY ? -1 : 1}) rotate(${filtered ? s.rotation : 0}deg)!important}`,
  );
  if (s.blackBars)
    rules.push(
      ".html5-video-container,.html5-video-player{background:#000!important}",
    );
  const channel =
    location.pathname.startsWith("/@") ||
    location.pathname.startsWith("/channel/");
  const columns = Number(
      channel
        ? location.pathname.endsWith("/shorts")
          ? s.channelShortColumns
          : s.channelColumns
        : s.videoColumns,
    ),
    shorts = Number(channel ? s.channelShortColumns : s.shortColumns);
  if (columns)
    rules.push(
      `ytd-rich-grid-renderer{--ytd-rich-grid-items-per-row:${columns}!important} ytd-rich-grid-renderer #contents>ytd-rich-item-renderer{width:calc(${100 / columns}% - 16px)!important;margin:0 8px 24px!important} ytd-rich-grid-row #contents{display:contents!important} ytd-rich-grid-row{display:contents!important}`,
    );
  if (shorts)
    rules.push(
      `ytd-rich-grid-renderer{--ytd-rich-grid-slim-items-per-row:${shorts}!important} ytd-rich-shelf-renderer[is-shorts]{--ytd-rich-grid-items-per-row:${shorts}!important} ytd-rich-shelf-renderer[is-shorts] ytd-rich-item-renderer{min-width:0!important;width:calc(${100 / shorts}% - 16px)!important}`,
    );
  if (Number(s.postColumns))
    rules.push(
      `ytd-rich-grid-renderer[is-posts] #contents,ytd-item-section-renderer[section-identifier="backstage-item-section"] > #contents,ytd-rich-shelf-renderer[is-post-shelf] #contents{display:grid!important;gap:16px!important;grid-template-columns:repeat(${s.postColumns},minmax(0,1fr))!important} ytd-backstage-post-thread-renderer{width:100%!important;min-width:0!important;margin:0!important}`,
    );
  if (mobile) {
    // The quality and playback speed submenus replace the settings sheet.
    const modalSheet = 'bottom-sheet-container[aria-modal="true"]:not([hidden]) > bottom-sheet-layout';
    const openSheet = `html:has(ytm-app > ${modalSheet}, #full-screen-content-id ${modalSheet})`;
    rules.push(`${openSheet} #ye-toolbar-host{visibility:hidden!important}
      ${openSheet} #ye-mini{z-index:4!important}`);
    const grid = "ytm-browse ytm-rich-grid-renderer .rich-grid-renderer-contents";
    const posts = Number(s.postColumns);
    const count = /\/(community|posts)\/?$/.test(location.pathname) ? posts : columns;
    if (count)
      rules.push(`${grid}{display:grid!important;grid-template-columns:repeat(${count},minmax(0,1fr));gap:8px}
        ${grid}>*{grid-column:1/-1}
        ${grid}>ytm-rich-item-renderer{grid-column:auto;min-width:0!important;width:100%!important;margin:0!important}`);
    if (shorts)
      rules.push(`ytm-browse .ytGridShelfViewModelGridShelfRow:has(ytm-shorts-lockup-view-model){display:grid!important;grid-template-columns:repeat(${shorts},minmax(0,1fr));gap:6px}
        ytm-browse .ytGridShelfViewModelGridShelfItem:has(ytm-shorts-lockup-view-model){width:auto!important;min-width:0!important}`);
    if (posts)
      rules.push(`ytm-browse ytm-item-section-renderer:has(>ytm-backstage-post-thread-renderer,>ytm-post-renderer){display:grid;grid-template-columns:repeat(${posts},minmax(0,1fr));gap:8px}`);
  }
  rules.push(nativeCss(s));
  rules.push(themeCss(s));
  if (s.customCssEnabled) rules.push(String(s.theme));
  return rules.join("\n");
}
