import { isPopup } from "./player";
import { themeCss } from "./themes";
import { settings as s, ui } from "./store";
export function appearanceCss() {
  const rules: string[] = [
    "#ye-toolbar-host[hidden]{display:none!important}",
    "#ye-toolbar-host:hover,#ye-toolbar-host:focus-within{opacity:1!important}",
    "#ye-toolbar-host[data-embed]{bottom:128px;pointer-events:none}",
    "#ye-toolbar-host[data-embed-playing]:not([data-embed-pointer]){--ye-embed-opacity:0;--ye-embed-control-pointer-events:none}",
  ];
  const hide = (key: string, selector: string) => {
    if (s[key]) rules.push(`${selector}{display:none!important}`);
  };
  if (!s.hoverPreviewPlayback)
    rules.push("#inline-preview-player{display:none!important}");
  hide("hideComments", "ytd-comments");
  hide("hideChat", "ytd-live-chat-frame");
  hide("hideRelated", "ytd-watch-flexy #related");
  hide(
    "hideShorts",
    "ytd-reel-shelf-renderer,ytd-rich-shelf-renderer[is-shorts],ytd-reel-item-renderer,ytm-shorts-lockup-view-model,yt-shorts-lockup-view-model-v2",
  );
  hide(
    "hideCards",
    ".ytp-ce-element,.ytp-cards-teaser,.ytp-cards-button,.ytp-endscreen-content",
  );
  if (isPopup())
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
  rules.push(themeCss(s));
  if (s.customCssEnabled) rules.push(String(s.theme));
  return rules.join("\n");
}
