import { watch } from "vue";
import { settings, ui } from "./store";
import { isMobileSite, isPopup, player } from "./player";
export function installLayout() {
  const mobile = isMobileSite();
  const panels = Array.from({ length: 4 }, () => {
    const el = document.createElement("div");
    el.style.cssText = "position:fixed;z-index:2147483600;display:none";
    el.addEventListener("click", () => (ui.cinema = false));
    document.documentElement.append(el);
    return el;
  });
  const sizeStyle = document.createElement("style");
  document.documentElement.append(sizeStyle);
  let frame = 0,
    lastSize = "";
  const observer = new ResizeObserver(schedule);
  observer.observe(document.documentElement);
  const mutation = new MutationObserver(schedule);
  mutation.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  const stop = watch(
    () => [
      ui.large,
      ui.cinema,
      ui.mini,
      settings.backdropColor,
      settings.backdropOpacity,
      settings.expandMode,
      settings.theater,
    ],
    schedule,
  );
  window.addEventListener("resize", schedule);
  window.addEventListener("scroll", schedule, true);
  function schedule() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(update);
  }

  function update() {
    const p = mobile && (location.pathname !== "/watch" || isPopup()) ? null : player();
    if (!p) {
      panels.forEach((el) => (el.style.display = "none"));
      if (lastSize) {
        lastSize = "";
        sizeStyle.textContent = "";
      }
      return;
    }
    observer.observe(p);
    const video = p.querySelector("video");
    const ratio =
      video?.videoWidth && video.videoHeight
        ? video.videoWidth / video.videoHeight
        : 16 / 9;
    const availableWidth = mobile ? innerWidth : innerWidth - 32;
    const maxHeight = Math.max(120, innerHeight - (mobile ? 74 : 160)),
      width = settings.expandMode === "wide" || (mobile && settings.theater)
        ? availableWidth
        : Math.min(availableWidth, maxHeight * ratio),
      height = mobile ? Math.min(maxHeight, width / ratio) : width / ratio;
    const size =
      (ui.large || (mobile && settings.theater)) && !ui.mini && !document.fullscreenElement
        ? `${width}:${height}`
        : "";
    if (size !== lastSize) {
      lastSize = size;
      sizeStyle.textContent = size && mobile
        ? `#player-container-id:not(:fullscreen){width:${width}px!important;left:50%!important;right:auto!important;translate:-50% 0}
          #player-container-id:not(:fullscreen) > #player,ytm-watch .player-placeholder{height:${height}px!important;padding:0!important}`
        : size
          ? `ytd-watch-flexy #secondary{display:none!important} ytd-watch-flexy #primary{max-width:none!important;width:100%!important} ytd-watch-flexy #columns{max-width:none!important} ytd-watch-flexy:not([theater]) #primary-inner > #player,ytd-watch-flexy:not([theater]) #player-container-outer{width:${width}px!important;height:${height}px!important;max-width:100%!important;margin-inline:auto!important} ytd-watch-flexy #player-container-inner{height:100%!important;padding-top:0!important} ytd-watch-flexy[theater] #full-bleed-container{height:${height}px!important;min-height:0!important;max-height:none!important}`
          : "";
      window.dispatchEvent(new Event("resize"));
    }

    const rect = p.getBoundingClientRect();
    const toolbar = document
      .querySelector("#ye-toolbar-host")
      ?.getBoundingClientRect();
    const x = Math.max(0, rect.left),
      y = Math.max(0, rect.top),
      right = Math.min(innerWidth, rect.right),
      bottom = Math.min(
        innerHeight,
        toolbar &&
          toolbar.top >= rect.bottom - 2 &&
          toolbar.top < rect.bottom + 10
          ? toolbar.bottom
          : rect.bottom,
      );
    const boxes = [
      [0, 0, innerWidth, y],
      [0, bottom, innerWidth, innerHeight - bottom],
      [0, y, x, bottom - y],
      [right, y, innerWidth - right, bottom - y],
    ];
    panels.forEach((el, i) => {
      el.style.display = ui.cinema ? "block" : "none";
      const [left, top, width, height] = boxes[i];
      Object.assign(el.style, {
        left: left + "px",
        top: top + "px",
        width: Math.max(0, width) + "px",
        height: Math.max(0, height) + "px",
        background: String(settings.backdropColor),
        opacity: String(Number(settings.backdropOpacity) / 100),
      });
    });
  }
  frame = requestAnimationFrame(update);
  return () => {
    cancelAnimationFrame(frame);
    stop();
    observer.disconnect();
    mutation.disconnect();
    window.removeEventListener("resize", schedule);
    window.removeEventListener("scroll", schedule, true);
    sizeStyle.remove();
    panels.forEach((p) => p.remove());
  };
}
