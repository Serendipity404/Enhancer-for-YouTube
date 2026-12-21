import { watch, watchEffect, shallowRef } from "vue";
import { locale, t } from "./i18n";
import {
  GM_setValue,
  GM_addValueChangeListener,
  GM_removeValueChangeListener,
} from "$";
import { settings as s, ui, notify, VERSION } from "./store";
import {
  player,
  video,
  identity,
  setVolume,
  setSpeed,
  applyQuality,
  cancelQuality,
  isEmbed,
  isMobileSite,
  isPopup,
} from "./player";
import { action, runScript } from "./actions";
import { appearanceCss } from "./appearance";
import { themeIsDark } from "./themes";
import { installVideoNavigation } from "./navigation";
import { installSubtitles } from './subtitles';
import { installDanmaku } from "./danmaku";
import { updateBoost, audioStatus, cleanupAudio, releaseAudio } from "./audio";
export const toolbarTarget = shallowRef<HTMLElement | null>(null);
interface MediaState {
  abort: AbortController;
  id: string;
  manualVolume: boolean;
  manualSpeed: boolean;
  applying: boolean;
  attempts: number;
  initializing: boolean;
  autoplayHandled: boolean;
  userAllowed: boolean;
  timers: Set<ReturnType<typeof setTimeout>>;
}
export function startRuntime(host: HTMLElement) {
  const abort = new AbortController(),
    signal = abort.signal,
    states = new Map<HTMLVideoElement, MediaState>();
  const mobile = isMobileSite();
  const touch = mobile || window.matchMedia?.("(pointer: coarse)").matches;
  host.toggleAttribute("data-touch", !!touch);
  const navigation = installVideoNavigation(signal);
  const subtitles = installSubtitles(signal);
  const danmaku = installDanmaku(signal);
  let frame = 0;
  let disposed = false,
    scheduled = false,
    right = false;
  // Snapshot only when taking control; native-mode site changes remain untouched.
  const themeAttribute = mobile ? "darker-dark-theme" : "dark";
  let themeSnapshot: boolean | null = null;
  let lastDescriptionVideo = "";
  let qualityBeforeFullscreen = "auto";
  const sortedComments = new WeakSet<Element>();
  let miniPlayer: HTMLElement | null = null,
    miniParent: HTMLElement | null = null;
  let miniNext: Node | null = null,
    miniStyle = "",
    lastRoute = "",
    watchNavigating = false,
    lastFullscreen = false,
    ranScript = false;
  const style = document.createElement("style");
  style.id = "ye-appearance";
  document.documentElement.append(style);
  const backdrop = document.createElement("div");
  backdrop.id = "ye-cinema-backdrop";
  backdrop.style.cssText = "display:none;position:fixed;inset:0;z-index:2100";
  document.documentElement.append(backdrop);
  backdrop.addEventListener(
    "click",
    () => {
      ui.cinema = false;
    },
    { signal },
  );
  const toolbar = document.createElement("div");
  toolbar.hidden = true;
  let observedWatchAnchor: HTMLElement | null = null;
  const toolbarLayoutObserver =
    typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
  const framedEmbed = window.parent !== window && isEmbed() && !isPopup();
  toolbar.id = "ye-toolbar-host";
  toolbar.toggleAttribute("data-embed", framedEmbed);
  toolbar.toggleAttribute("data-touch", !!touch);
  const toolbarSpacer = document.createElement("div");
  toolbarSpacer.id = "ye-toolbar-spacer";
  toolbarSpacer.style.cssText =
    "display:block;height:0;pointer-events:none";
  let embedPointerTimer: ReturnType<typeof setTimeout> | undefined;
  if (framedEmbed) {
    const hideEmbedToolbar = () => {
      clearTimeout(embedPointerTimer);
      toolbar.removeAttribute("data-embed-pointer");
    };
    const showEmbedToolbar = () => {
      toolbar.setAttribute("data-embed-pointer", "");
      clearTimeout(embedPointerTimer);
      // Cross-origin frames can miss the exit event, so expire stale hover state.
      embedPointerTimer = setTimeout(hideEmbedToolbar, 2500);
    };
    const pointerOptions = { capture: true, passive: true, signal };
    window.addEventListener("pointermove", showEmbedToolbar, pointerOptions);
    window.addEventListener("pointerdown", showEmbedToolbar, pointerOptions);
    document.documentElement.addEventListener("pointerleave", hideEmbedToolbar, {
      passive: true,
      signal,
    });
  }
  const toolbarShadow = toolbar.attachShadow({ mode: "open" }),
    toolbarMount = document.createElement("div");
  toolbarShadow.append(toolbarMount);
  toolbarTarget.value = toolbarMount;
  const syncPip = () => {
    ui.pip = !!document.pictureInPictureElement;
  };
  syncPip();
  document.addEventListener("enterpictureinpicture", syncPip, {
    capture: true,
    signal,
  });
  document.addEventListener("leavepictureinpicture", syncPip, {
    capture: true,
    signal,
  });
  let miniRoot: HTMLElement | null = null;
  const miniHeaderHeight = mobile ? 44 : 24;
  const mini = document.createElement("div");
  mini.id = "ye-mini";
  mini.style.cssText =
    "display:none;position:fixed;z-index:2200;" +
    (mobile ? "" : "background:#000;box-shadow:0 8px 40px #0009;");
  const miniHandle = document.createElement("div");
  const miniLabel = document.createTextNode("");
  miniHandle.style.cssText =
    `height:${miniHeaderHeight}px;background:#202027;color:#fff;cursor:move;touch-action:none;font:12px system-ui;padding:4px;box-sizing:border-box;`;
  const miniClose = document.createElement("button");
  miniClose.textContent = "×";
  miniHandle.dir = "ltr";
  const stopLabels = watchEffect(() => {
    miniHandle.lang = toolbar.lang = locale.value;
    miniLabel.data = t("拖动小窗");
    miniClose.title = t("关闭小窗");
    miniClose.setAttribute("aria-label", miniClose.title);
  });
  miniClose.style.cssText =
    `float:right;background:transparent;color:#fff;border:0;cursor:pointer;min-width:${miniHeaderHeight - 8}px;min-height:${miniHeaderHeight - 8}px`;
  miniHandle.append(miniLabel, miniClose);
  mini.append(miniHandle);
  document.documentElement.append(mini);
  miniClose.addEventListener(
    "click",
    () => {
      ui.miniClosed = true;
      restoreMini();
    },
    { signal },
  );
  let drag: { x: number; y: number; left: number; top: number } | undefined;
  miniHandle.addEventListener(
    "pointerdown",
    (e) => {
      if (e.target === miniClose) return;
      drag = {
        x: e.clientX,
        y: e.clientY,
        left: mini.offsetLeft,
        top: mini.offsetTop,
      };
      miniHandle.setPointerCapture(e.pointerId);
    },
    { signal },
  );
  miniHandle.addEventListener(
    "pointermove",
    (e) => {
      if (!drag) return;
      mini.style.left = `${Math.max(0, Math.min(innerWidth - mini.offsetWidth, drag.left + e.clientX - drag.x))}px`;
      mini.style.top = `${Math.max(0, Math.min(innerHeight - 40, drag.top + e.clientY - drag.y))}px`;
      mini.style.right = "auto";
      mini.style.bottom = "auto";
    },
    { signal },
  );
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
    miniHandle.addEventListener(event, () => { drag = undefined; }, { signal });
  function restoreMini() {
    if (miniPlayer && miniRoot) {
      if (miniParent?.isConnected)
        miniParent.insertBefore(
          miniRoot,
          miniNext?.parentNode === miniParent ? miniNext : null,
        );
      else miniRoot.remove();
      miniRoot.style.cssText = miniStyle;
      miniPlayer.removeAttribute("data-ye-mini");
      miniPlayer = null;
      miniRoot = null;
      miniParent = null;
      miniNext = null;
      window.dispatchEvent(new Event("resize"));
    }
    if (toolbar.parentElement === mini) {
      const anchor = mobile
        ? document.querySelector<HTMLElement>("ytm-watch .player-placeholder")
        : null;
      if (toolbarSpacer.isConnected) toolbarSpacer.replaceWith(toolbar);
      else if (anchor) anchor.after(toolbar);
      else document.documentElement.append(toolbar);
      toolbar.style.cssText = "position:relative;z-index:100";
    }
    toolbarSpacer.remove();
    mini.style.display = "none";
    ui.mini = false;
  }
  function layoutMini() {
    const p = player();
    if (
      !p ||
      !innerWidth ||
      !innerHeight ||
      isEmbed() ||
      !location.pathname.startsWith("/watch") ||
      document.fullscreenElement ||
      !s.mini ||
      ui.miniClosed
    ) {
      restoreMini();
      return;
    }
    const outer = mobile
      ? document.querySelector("ytm-watch .player-placeholder")
      : document.querySelector("#player-container-outer") ??
        document.querySelector("#player");
    if (!outer) return;
    const rect = outer.getBoundingClientRect();
    // Keep the mini engaged until the original player is clearly back in
    // view; avoids toggling on a few pixels of scroll jitter.
    if (rect.height <= 0 || rect.bottom >= (miniPlayer ? 24 : 0)) {
      restoreMini();
      return;
    }
    if (!miniPlayer) {
      miniPlayer = p;
      miniRoot = mobile ? p.closest<HTMLElement>("#player-container-id") ?? p : p;
      miniParent = miniRoot.parentElement;
      miniNext = miniRoot.nextSibling;
      miniStyle = miniRoot.style.cssText;
      mini.append(miniRoot);
      p.setAttribute("data-ye-mini", "");
      miniRoot.style.cssText =
        `width:100%!important;height:calc(100% - ${miniHeaderHeight}px)!important;position:relative!important;${mobile ? "inset:auto!important;background:#000;" : ""}`;
      mini.style.cssText += "display:block;";
      ui.mini = true;
      window.dispatchEvent(new Event("resize"));
    }
    const [width, height] = String(s.miniSize).split("x").map(Number);
    const visibleWidth = Math.min(width, innerWidth - (mobile ? 40 : 24));
    const visibleHeight = mobile
      ? Math.min((height * visibleWidth) / width, innerHeight - 100)
      : Math.min(height, innerHeight - 70);
    const toolbarHeight =
      toolbar.parentElement === mini && !toolbar.hidden
        ? toolbar.getBoundingClientRect().height
        : 0;
    mini.style.width = `${visibleWidth}px`;
    mini.style.height = `${visibleHeight + miniHeaderHeight + toolbarHeight}px`;
    miniRoot?.style.setProperty(
      "height",
      `calc(100% - ${miniHeaderHeight + toolbarHeight}px)`,
      "important",
    );
    if (!drag && !mini.dataset.dragged) {
      const [vertical, horizontal] = String(s.miniPosition).split("-");
      mini.style.top = vertical === "top" ? "80px" : "auto";
      mini.style.bottom = vertical === "bottom" ? "20px" : "auto";
      mini.style.left =
        horizontal === "left"
          ? "20px"
          : horizontal === "center"
            ? `${Math.max(12, (innerWidth - visibleWidth) / 2)}px`
            : "auto";
      mini.style.right = horizontal === "right" ? "20px" : "auto";
    }
  }
  function toolbarShift(p: HTMLElement) {
    const current = parseFloat(toolbar.style.top) || 0;
    const flowTop = toolbar.getBoundingClientRect().top - current;
    return Math.max(0, Math.round(p.getBoundingClientRect().bottom - flowTop));
  }
  let pinFrame = 0;
  function schedulePin() {
    if (pinFrame) return;
    pinFrame = requestAnimationFrame(() => {
      pinFrame = 0;
      if (!mobile || toolbar.hidden || toolbar.dataset.place !== "below")
        return;
      if (miniPlayer) return;
      const p = player();
      if (!p) return;
      const shift = toolbarShift(p);
      if (shift !== (parseFloat(toolbar.style.top) || 0))
        toolbar.style.top = `${shift}px`;
    });
  }
  miniHandle.addEventListener(
    "pointermove",
    () => {
      if (drag) mini.dataset.dragged = "true";
    },
    { signal },
  );
  function volume(v: HTMLVideoElement, state: MediaState) {
    if (!s.volumeEnabled || state.manualVolume || state.applying) return;
    state.applying = true;
    try {
      setVolume(v, Number(s.volume));
    } finally {
      state.applying = false;
    }
  }
  function init(v: HTMLVideoElement, state: MediaState, reset = false) {
    const id = identity(v);
    if (reset || state.id !== id) {
      const same = state.id === id;
      const allowed = state.userAllowed && same,
        manualVolume = state.manualVolume && same,
        manualSpeed = state.manualSpeed && same;
      state.id = id;
      state.manualVolume = manualVolume;
      state.manualSpeed = manualSpeed;
      state.initializing = true;
      state.autoplayHandled = false;
      state.userAllowed = allowed;
      state.attempts = 0;
      for (const timer of state.timers) clearTimeout(timer);
      state.timers.clear();
      if (v === video()) {
        ui.loop = false;
        ui.abLoop = false;
        ui.loopStart = 0;
        ui.loopEnd = 0;
        ui.boost = !!s.autoBoost;
        ui.miniClosed = false;
      }
    }
    volume(v, state);
    if (s.speedEnabled && !state.manualSpeed) setSpeed(v, Number(s.speed));
    if (s.qualityEnabled && v === video()) void applyQuality();
    if (state.attempts === 0) {
      state.attempts++;
      for (const delay of [100, 500, 1500, 3000, 6000]) {
        const t = setTimeout(() => {
          state.timers.delete(t);
          if (v.isConnected && !state.manualVolume) volume(v, state);
          if (v.isConnected && delay <= 1500) applyPreviewMute(v);
          if (delay === 6000) state.initializing = false;
        }, delay);
        state.timers.add(t);
      }
    }
  }
  function userVolume(target: EventTarget | null) {
    const el = target instanceof Element ? target : null;
    if (el?.closest(".ytp-volume-area,.ytp-volume-panel,.ytp-volume-slider")) {
      const v = el.closest(".html5-video-player")?.querySelector("video");
      const state = v && states.get(v);
      if (state) state.manualVolume = true;
    }
  }
  const pendingPreviewMute = new Map<
    HTMLVideoElement,
    {
      before: boolean;
      timer: ReturnType<typeof setTimeout>;
      abort: AbortController;
    }
  >();
  function clearPreviewOperation(v: HTMLVideoElement) {
    const pending = pendingPreviewMute.get(v);
    if (!pending) return;
    clearTimeout(pending.timer);
    pending.abort.abort();
    pendingPreviewMute.delete(v);
  }
  document.addEventListener(
    "click",
    (event) => {
      const button = event
        .composedPath()
        .find(
          (node): node is Element =>
            node instanceof Element &&
            node.matches(
              ".ytp-mute-button, ytm-mute-button, yt-mute-toggle-button",
            ),
        );
      const preview =
        button?.closest("#inline-preview-player") ??
        button
          ?.closest("ytd-video-preview")
          ?.querySelector("#inline-preview-player");
      const v = preview?.querySelector<HTMLVideoElement>("video");
      if (!v || event.button !== 0) return;
      clearPreviewOperation(v);
      const before = v.muted;
      const operationAbort = new AbortController();
      const finish = () => {
        if (!pendingPreviewMute.has(v)) return;
        if (!v.isConnected || v.closest("#inline-preview-player") !== preview) {
          clearPreviewOperation(v);
          return;
        }
        if (v.muted === before) return;
        const muted = v.muted;
        clearPreviewOperation(v);
        s.hoverPreviewMuted = muted;
      };
      const timer = setTimeout(() => {
        finish();
        clearPreviewOperation(v);
      }, 500);
      pendingPreviewMute.set(v, { before, timer, abort: operationAbort });
      v.addEventListener("volumechange", finish, {
        signal: operationAbort.signal,
      });
      queueMicrotask(finish);
    },
    { capture: true, signal },
  );
  const previewVideos = new WeakSet<HTMLVideoElement>();
  function blockPreviewPlayback(v: HTMLVideoElement) {
    if (s.hoverPreviewPlayback || !v.closest("#inline-preview-player"))
      return false;
    if (!v.paused) v.pause();
    return true;
  }
  function applyPreviewMute(v: HTMLVideoElement) {
    if (!v.closest("#inline-preview-player") || pendingPreviewMute.has(v))
      return;
    try {
      const p = player(v);
      if (s.hoverPreviewMuted) p?.mute?.();
      else p?.unMute?.();
      v.muted = Boolean(s.hoverPreviewMuted);
    } catch {
      // Keep the native preview usable if its player is not ready.
    }
  }
  function connect(v: HTMLVideoElement) {
    if (states.has(v)) return;
    const controller = new AbortController(),
      opts = { signal: controller.signal };
    const state: MediaState = {
      abort: controller,
      id: "",
      manualVolume: false,
      manualSpeed: false,
      applying: false,
      attempts: 0,
      initializing: true,
      autoplayHandled: false,
      userAllowed: false,
      timers: new Set(),
    };
    states.set(v, state);
    if (framedEmbed || mobile) {
      for (const event of ["play", "pause", "ended", "emptied", "loadedmetadata"])
        v.addEventListener(event, schedule, opts);
    }
    applyPreviewMute(v);
    for (const event of ["loadstart", "loadedmetadata", "play", "playing"])
      v.addEventListener(event, () => applyPreviewMute(v), opts);
    v.addEventListener("playing", () => blockPreviewPlayback(v), opts);
    v.addEventListener(
      "play",
      () => {
        if (!v.closest("#inline-preview-player")) return;
        // YouTube resets mute after play while initializing its inline player.
        for (const delay of [100, 400, 1000]) {
          const timer = setTimeout(() => {
            state.timers.delete(timer);
            if (v.isConnected && !v.paused) applyPreviewMute(v);
          }, delay);
          state.timers.add(timer);
        }
      },
      opts,
    );
    v.addEventListener(
      "loadstart",
      () => {
        clearPreviewOperation(v);
        init(v, state, true);
      },
      opts,
    );
    v.addEventListener("loadedmetadata", () => init(v, state), opts);
    v.addEventListener(
      "durationchange",
      () => {
        if (state.id !== identity(v)) init(v, state, true);
      },
      opts,
    );
    v.addEventListener(
      "volumechange",
      () => {
        if (
          s.volumeEnabled &&
          !state.manualVolume &&
          !state.applying &&
          (state.initializing || mobile) &&
          Math.abs(v.volume - Number(s.volume) / 100) > 0.001
        )
          volume(v, state);
        ui.volume = Math.round(v.volume * 100);
      },
      opts,
    );
    v.addEventListener(
      "ye-manual-speed",
      () => {
        state.manualSpeed = true;
      },
      opts,
    );
    v.addEventListener(
      "ratechange",
      () => {
        if (
          state.initializing &&
          s.speedEnabled &&
          !state.manualSpeed &&
          !state.applying &&
          Math.abs(v.playbackRate - Number(s.speed)) > 0.001
        ) {
          state.applying = true;
          try {
            setSpeed(v, Number(s.speed));
          } finally {
            state.applying = false;
          }
        }
      },
      opts,
    );
    v.addEventListener(
      "ye-manual-volume",
      () => {
        state.manualVolume = true;
      },
      opts,
    );
    v.addEventListener(
      "play",
      () => {
        if (blockPreviewPlayback(v)) return;
        if (state.id !== identity(v)) init(v, state, true);
        else volume(v, state);
        const ignore =
          (s.ignorePlaylists &&
            new URL(location.href).searchParams.has("list")) ||
          (s.ignorePopup && isPopup());
        if (!ignore && !state.userAllowed) {
          state.autoplayHandled = true;
          if ((s.backgroundPause && document.hidden) || s.foregroundPause) {
            v.pause();
            player(v)?.pauseVideo?.();
            if (s.stopVideos) player(v)?.stopVideo?.();
          }
        }
        if (
          s.pauseOtherTabs &&
          !document.hidden &&
          !v.paused &&
          !(s.ignorePopup && isPopup())
        )
          GM_setValue("activePlayback", { at: Date.now(), id: tabId });
        if (ui.boost || s.autoBoost) void updateBoost(true);
      },
      opts,
    );
    v.addEventListener(
      "timeupdate",
      () => {
        if (v !== video()) return;
        if (
          ui.abLoop &&
          ui.loopEnd > ui.loopStart &&
          (v.currentTime >= ui.loopEnd || v.currentTime < ui.loopStart - 0.5)
        )
          v.currentTime = ui.loopStart;
        ui.speed = v.playbackRate;
        ui.volume = Math.round(v.volume * 100);
      },
      opts,
    );
    v.addEventListener(
      "ended",
      () => {
        if (ui.abLoop && ui.loopEnd > ui.loopStart) {
          v.currentTime = ui.loopStart;
          void v.play().catch(() => {});
        }
      },
      opts,
    );
    init(v, state, true);
  }
  const tabId = Math.random().toString(36).slice(2);
  const listener = GM_addValueChangeListener(
    "activePlayback",
    (_k, _o, n, remote) => {
      if (
        remote &&
        n?.id !== tabId &&
        s.pauseOtherTabs &&
        document.hidden &&
        !(s.ignorePopup && isPopup())
      )
        document.querySelectorAll("video").forEach((v) => v.pause());
    },
  );
  function watchToolbarAnchor(origin: HTMLElement | null) {
    if (!origin) return null;
    if (mobile) return origin.closest("#player-container-id")
      ? document.querySelector<HTMLElement>("ytm-watch .player-placeholder")
      : null;
    const watch = origin.closest("ytd-watch-flexy");
    if (!watch) return null;
    const usesFullBleed =
      watch.hasAttribute("theater") || watch.hasAttribute("full-bleed-player");
    const anchor = usesFullBleed
      ? origin.closest<HTMLElement>("#full-bleed-container") ??
        origin.closest<HTMLElement>("#player-full-bleed-container")
      : origin.closest<HTMLElement>("#primary-inner > #player");
    return anchor && watch.contains(anchor) ? anchor : null;
  }

  function refresh() {
    scheduled = false;
    if (disposed) return;
    const shortsId = /^\/shorts\/([A-Za-z0-9_-]+)\/?$/.exec(location.pathname)?.[1];
    if (s.convertShorts && shortsId) {
      const url = new URL(location.href);
      url.pathname = "/watch";
      url.searchParams.set("v", shortsId);
      location.replace(url);
      return;
    }
    document.querySelectorAll("video").forEach((v) => {
      connect(v);
      if (v.closest("#inline-preview-player")) {
        if (!previewVideos.has(v)) {
          previewVideos.add(v);
          blockPreviewPlayback(v);
          applyPreviewMute(v);
        }
      } else previewVideos.delete(v);
    });
    for (const [v, state] of states)
      if (!v.isConnected) {
        state.abort.abort();
        for (const t of state.timers) clearTimeout(t);
        releaseAudio(v);
        clearPreviewOperation(v);
        states.delete(v);
      }
    const params = new URL(location.href).searchParams;
    const route = mobile
      ? location.pathname + location.search
      : location.pathname +
        (location.pathname === "/watch"
          ? "?v=" + params.get("v")
          : location.pathname === "/results"
            ? "?search_query=" + params.get("search_query")
            : "");
    if (route !== lastRoute) {
      lastRoute = route;
      ui.cinema = !!s.autoCinema;
      ui.large = !!s.large;
      ui.filters = !!s.autoFilters;
      ui.miniClosed = false;
      ui.loop = false;
      ui.abLoop = false;
      ui.playlistReversed = false;
      restoreMini();
      for (const [v, state] of states) init(v, state, true);
    }
    const activeVideo = mobile ? video() : null;
    const p = mobile ? (activeVideo && player(activeVideo)) : player();
    if (mobile && activeVideo) {
      const state = states.get(activeVideo);
      if (state && state.id !== identity(activeVideo)) init(activeVideo, state);
    }
    if (isPopup() && p?.loadPlaylist) {
      const raw = sessionStorage.getItem("ye-popup-queue");
      if (raw) {
        sessionStorage.removeItem("ye-popup-queue");
        try {
          const queue = JSON.parse(raw);
          if (
            Array.isArray(queue.playlist) &&
            queue.playlist.every((id: unknown) => typeof id === "string")
          )
            p.loadPlaylist(queue);
        } catch {
          notify(t("弹出播放列表恢复失败"), "error", "toast");
        }
      }
    }
    const embed = isEmbed();
    const popup = isPopup();
    const fullscreen = document.fullscreenElement;
    const ordinaryPage = !popup && !embed && !fullscreen;
    const ordinaryWatch = ordinaryPage && location.pathname === "/watch";
    if (p && s.theater) {
      const watch = document.querySelector("ytd-watch-flexy");
      if (watch && !watch.hasAttribute("theater"))
        p.querySelector<HTMLButtonElement>(".ytp-size-button")?.click();
    }
    const watchAnchor =
      ordinaryWatch && p
        ? watchToolbarAnchor(p === miniPlayer && !mobile ? miniParent : p)
        : null;
    if (watchAnchor !== observedWatchAnchor) {
      if (observedWatchAnchor)
        toolbarLayoutObserver?.unobserve(observedWatchAnchor);
      observedWatchAnchor = watchAnchor;
      if (watchAnchor) toolbarLayoutObserver?.observe(watchAnchor);
    }
    const waitingForWatch =
      (ordinaryPage && watchNavigating) ||
      (ordinaryWatch &&
        (!watchAnchor ||
          !!watchAnchor.closest("[hidden]") ||
          watchAnchor.checkVisibility?.() === false));
    const hideToolbar = !s.toolbar || !p || waitingForWatch;
    if (toolbar.hidden !== hideToolbar) toolbar.hidden = hideToolbar;
    if (p && !waitingForWatch) {
      const shorts = mobile && location.pathname.startsWith("/shorts/");
      const shortViewport = mobile && ordinaryWatch && p.getBoundingClientRect().height + 100 > innerHeight;
      const place = fullscreen || embed
        ? "inside"
        : mobile && p === miniPlayer
          ? "mini"
          : (shorts || shortViewport) && s.toolbarPlace === "below"
            ? "fixed"
            : String(s.toolbarPlace);
      // Measure the flow height before data-place switches the dock to the
      // compact mini layout; the spacer must keep the original flow space.
      const miniFlowHeight =
        place === "mini" && toolbar.parentNode !== mini && !toolbar.hidden
          ? toolbar.getBoundingClientRect().height
          : 0;
      toolbar.dataset.place = place;
      if (place !== "mini" && toolbarSpacer.isConnected) toolbarSpacer.remove();
      toolbar.toggleAttribute("data-short-viewport", shortViewport && place === "fixed");
      if (framedEmbed) {
        const container = document.fullscreenElement ?? document.body;
        if (toolbar.parentNode !== container) container.append(toolbar);
        const media = p.querySelector("video");
        const hideOnPointerLeave =
          !s.controlsVisible && media && !media.paused && !media.ended;
        toolbar.toggleAttribute("data-embed-playing", !!hideOnPointerLeave);
        // The embed's native controls can be a sibling of the video player.
        toolbar.style.cssText = "position:fixed;left:0;right:0;z-index:60";
        if (!s.controlsVisible && !hideOnPointerLeave)
          toolbar.style.opacity = ".25";
      } else if (place === "inside") {
        const parent = fullscreen ?? p;
        if (toolbar.parentNode !== parent) parent.append(toolbar);
        const bottom = touch || fullscreen ? "74px" : "55px";
        toolbar.style.cssText = `position:absolute;bottom:${bottom};left:0;right:0;z-index:60;pointer-events:${touch ? "none" : "auto"};${s.controlsVisible || touch ? "" : "opacity:.25;"}`;
      } else if (place === "fixed") {
        if (toolbar.parentNode !== document.documentElement)
          document.documentElement.append(toolbar);
        const nav = mobile ? document.querySelector("ytm-pivot-bar-renderer")?.getBoundingClientRect() : null;
        const inset = nav && nav.top < innerHeight && nav.bottom >= innerHeight - 2
          ? innerHeight - nav.top : 0;
        toolbar.style.cssText = `position:fixed;bottom:max(${inset}px,env(safe-area-inset-bottom));left:0;right:0;z-index:2201;pointer-events:${touch ? "none" : "auto"}`;
      } else if (place === "mini") {
        if (toolbar.parentNode !== mini) {
          if (getComputedStyle(toolbar).position === "relative") {
            toolbarSpacer.style.height = `${miniFlowHeight}px`;
            if (toolbar.parentNode) toolbar.before(toolbarSpacer);
          }
          mini.append(toolbar);
        }
        toolbar.style.cssText = "position:relative;z-index:100";
      } else {
        const outer =
          watchAnchor ??
          document.querySelector("ytd-watch-flexy #primary-inner > #player") ??
          document.querySelector("#player-container-outer") ??
          p.parentElement;
        if (outer && toolbar.previousSibling !== outer) outer.after(toolbar);
        // Mobile YouTube pins the player; keep the toolbar below its visible
        // edge instead of letting the flow position slide over the video.
        const shift =
          mobile && !toolbar.hidden ? toolbarShift(p) : 0;
        toolbar.style.cssText = `position:relative;top:${shift}px;z-index:100`;
      }
    }
    style.textContent = appearanceCss();
    document.querySelectorAll("[data-ye-cinema]").forEach((el) => {
      if (el !== p) el.removeAttribute("data-ye-cinema");
    });
    if (ui.cinema) p?.setAttribute("data-ye-cinema", "");
    else p?.removeAttribute("data-ye-cinema");
    if (s.themeMode !== "native") {
      themeSnapshot ??= document.documentElement.hasAttribute(themeAttribute);
      const dark = themeIsDark(s);
      if (document.documentElement.hasAttribute(themeAttribute) !== dark)
        document.documentElement.toggleAttribute(themeAttribute, dark);
    } else if (themeSnapshot !== null) {
      document.documentElement.toggleAttribute(themeAttribute, themeSnapshot);
      themeSnapshot = null;
    }
    host.toggleAttribute("data-dark", document.documentElement.hasAttribute(themeAttribute));
    toolbar.toggleAttribute("data-dark", host.hasAttribute("data-dark"));
    if (s.disableAutoplay) {
      const toggle = mobile
        ? p?.closest("#player-container-id")?.querySelector<HTMLElement>(
            'player-autonav-toggle button[aria-pressed="true"]',
          )
        : p?.querySelector<HTMLElement>('.ytp-autonav-toggle-button[aria-checked="true"]');
      toggle?.click();
    }
    if (s.expandDescription && mobile && ordinaryWatch) {
      const id = p?.getVideoData?.()?.video_id;
      const trigger = document.querySelector<HTMLElement>(
        'ytm-watch yt-video-metadata-view-model[aria-haspopup="dialog"]',
      );
      if (trigger && id && id === params.get("v") && id !== lastDescriptionVideo) {
        lastDescriptionVideo = id;
        trigger.click();
      }
    } else if (s.expandDescription && !mobile)
      document
        .querySelector<HTMLButtonElement>(
          "ytd-watch-metadata #description:not([is-expanded]) #expand",
        )
        ?.click();
    if (s.newestComments) {
      if (mobile) {
        const newest = [...document.querySelectorAll<HTMLButtonElement>(
          '.engagement-panel-comments-section button[aria-pressed="false"],.engagement-panel-comments-section button[aria-selected="false"]',
        )].find((button) => /^(newest|最新|最新留言|最新评论|新着順)$/i.test(button.textContent?.trim() ?? ""));
        if (newest && !sortedComments.has(newest)) {
          sortedComments.add(newest);
          newest.click();
        }
      }
      for (const sort of document.querySelectorAll(
        "ytd-comments yt-sort-filter-sub-menu-renderer,ytd-comments ytd-sort-filter-sub-menu-renderer,ytm-engagement-panel-section-list-renderer ytm-sort-filter-sub-menu-renderer",
      )) {
        const menu = sort.querySelector("yt-dropdown-menu") as any;
        const items = menu?.data ?? (sort as any).data?.subMenuItems;
        if (!Array.isArray(items) || sortedComments.has(sort)) continue;
        const index = items.findIndex((item: any) =>
          /newest|最新|新着順/i.test(item.title),
        );
        const button =
          sort.querySelectorAll<HTMLElement>("tp-yt-paper-item")[index];
        if (index >= 0 && button) {
          sortedComments.add(sort);
          if (!items[index].selected) button.click();
        }
      }
    }

    layoutMini();
    subtitles.update();
    danmaku.update();
    if (s.autoScript && !ranScript && document.readyState !== "loading") {
      ranScript = true;
      runScript();
    }
  }
  function schedule() {
    if (!disposed && !scheduled) {
      scheduled = true;
      frame = requestAnimationFrame(refresh);
    }
  }
  const observer = new MutationObserver((records) => {
    if (
      records.some(
        (r) =>
          !subtitles.ownsNode(r.target) &&
          !danmaku.ownsNode(r.target) &&
          ![style, toolbar, mini, backdrop, host].some(
            (el) => el === r.target || el.contains(r.target),
          ),
      )
    )
      schedule();
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [themeAttribute, "hidden", "theater", "full-bleed-player"],
  });
  const stopWatch = watch(
    s,
    (_new, _old) => {
      schedule();
    },
    { deep: true },
  );
  const stopPreviewPlayback = watch(
    () => s.hoverPreviewPlayback,
    (enabled) => {
      if (enabled) return;
      document
        .querySelectorAll<HTMLVideoElement>("#inline-preview-player video")
        .forEach(blockPreviewPlayback);
    },
  );
  const stopPreviewMute = watch(
    () => s.hoverPreviewMuted,
    () =>
      document
        .querySelectorAll<HTMLVideoElement>("#inline-preview-player video")
        .forEach(applyPreviewMute),
  );
  const stopVol = watch(
    () => [s.volume, s.volumeEnabled],
    () => {
      for (const [v, state] of states) {
        state.manualVolume = false;
        volume(v, state);
      }
    },
  );
  const stopAutoLayout = watch(
    () => [s.large, s.autoCinema, s.autoFilters],
    (next, previous) => {
      if (next[0] !== previous[0]) ui.large = !!s.large;
      if (next[1] !== previous[1]) ui.cinema = !!s.autoCinema;
      if (next[2] !== previous[2]) ui.filters = !!s.autoFilters;
    },
  );
  const stopMini = watch(
    () => [s.miniPosition, s.miniSize],
    () => {
      delete mini.dataset.dragged;
      layoutMini();
    },
  );
  const stopSpeed = watch(
    () => [s.speed, s.speedEnabled],
    () => {
      if (s.speedEnabled)
        for (const v of states.keys()) setSpeed(v, Number(s.speed));
    },
  );
  const stopQuality = watch(
    () => [
      s.qualityEnabled, s.quality, s.qualityPlaylist, s.qualityEmbed,
      s.fullscreenQuality, s.qualityFullscreen, s.qualityPlaylistFullscreen,
      s.qualityEmbedFullscreen,
    ],
    () => {
      if (s.qualityEnabled) void applyQuality();
      else cancelQuality();
    },
  );
  const stopAudio = watch(
    () => [s.boost, s.bass, s.autoBoost],
    () => {
      void updateBoost(!!s.autoBoost || ui.boost);
    },
  );
  const stopUi = watch(
    () => [
      ui.cinema,
      ui.large,
      ui.filters,
      s.autoFilters,
      ui.loop,
      ui.danmakuRetry,
    ],
    () => {
      const v = video();
      if (v) v.loop = ui.loop;
      schedule();
    },
  );
  document.addEventListener(
    "yt-navigate-start",
    () => {
      watchNavigating = true;
      if (!isPopup() && !isEmbed() && !document.fullscreenElement)
        toolbar.hidden = true;
    },
    { signal },
  );
  document.addEventListener(
    "yt-navigate-finish",
    () => {
      watchNavigating = false;
      schedule();
    },
    { signal },
  );
  if (mobile) {
    window.addEventListener("popstate", schedule, { signal });
    (window as Window & { navigation?: EventTarget }).navigation?.addEventListener(
      "currententrychange",
      schedule,
      { signal },
    );
  }
  if (touch && window.visualViewport) {
    const viewport = window.visualViewport;
    const updateViewport = () => {
      if (viewport.height <= 0) return;
      host.style.setProperty("--ye-vv-height", `${viewport.height}px`);
      host.style.setProperty("--ye-vv-top", `${viewport.offsetTop}px`);
    };
    updateViewport();
    viewport.addEventListener("resize", updateViewport, { signal });
    viewport.addEventListener("scroll", updateViewport, { signal });
  }
  window.addEventListener("scroll", layoutMini, { signal, passive: true });
  if (mobile) window.addEventListener("scroll", schedulePin, { signal, passive: true });
  window.addEventListener("resize", () => { layoutMini(); schedule(); }, { signal });
  document.addEventListener(
    "fullscreenchange",
    () => {
      restoreMini();
      const full = !!document.fullscreenElement;
      (document.fullscreenElement ?? document.documentElement).append(host);
      if (full && !lastFullscreen) {
        qualityBeforeFullscreen = player()?.getPlaybackQuality?.() ?? "auto";
        if (s.qualityEnabled && s.fullscreenQuality) void applyQuality();
      }
      if (!full && lastFullscreen) {
        if (s.restoreQuality) void applyQuality(qualityBeforeFullscreen);
        else if (s.qualityEnabled && s.fullscreenQuality) cancelQuality();
      }
      lastFullscreen = full;
      schedule();
    },
    { signal },
  );
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.isTrusted && e.button === 0 && e.target instanceof Element) {
        const v = e.target
          .closest(".html5-video-player")
          ?.querySelector("video");
        const state = v && states.get(v);
        if (state) state.userAllowed = true;
      }
      if (e.button === 2) right = true;
      userVolume(e.target);
    },
    { capture: true, signal },
  );
  document.addEventListener(
    "pointerup",
    () => {
      right = false;
    },
    { signal },
  );
  window.addEventListener(
    "blur",
    () => {
      right = false;
    },
    { signal },
  );
  document.addEventListener(
    "contextmenu",
    (e) => {
      if (
        e.target instanceof Element &&
        e.target.closest(".html5-video-player") &&
        ((s.volumeRight && s.wheel) || (s.speedRight && s.wheelSpeed))
      )
        e.preventDefault();
    },
    { signal },
  );
  document.addEventListener(
    "wheel",
    (e) => {
      if (
        !(e.target instanceof Element) ||
        !e.target.closest(".html5-video-player")
      )
        return;
      const v = e.target.closest(".html5-video-player")?.querySelector("video");
      if (!v) return;
      const direction = (e.deltaY < 0 ? 1 : -1) * (s.reverseWheel ? -1 : 1);
      if (e.ctrlKey && s.wheelSpeed && (!s.speedRight || right)) {
        e.preventDefault();
        e.stopPropagation();
        const state = states.get(v);
        if (state) state.manualSpeed = true;
        setSpeed(v, v.playbackRate + direction * Number(s.speedStep));
      } else if (!e.ctrlKey && s.wheel && (!s.volumeRight || right)) {
        e.preventDefault();
        e.stopPropagation();
        const state = states.get(v);
        if (state) state.manualVolume = true;
        setVolume(v, v.volume * 100 + direction * Number(s.volumeStep));
      }
    },
    { capture: true, passive: false, signal },
  );
  document.addEventListener(
    "click",
    (e) => {
      if (!(e.target instanceof Element)) return;
      if (e.ctrlKey && e.target.closest("video")) {
        const v = video();
        if (v) {
          e.preventDefault();
          setSpeed(v, e.shiftKey ? 1 : Number(s.speed), true);
        }
      }
      if (e.target.closest(".ytp-progress-bar,.ytp-volume-panel"))
        player()?.focus();
    },
    { signal },
  );
  document.addEventListener(
    "keydown",
    (e) => {
      if (
        e
          .composedPath()
          .some(
            (t) =>
              t instanceof Element &&
              t.matches("input,textarea,select,[contenteditable=true]"),
          )
      )
        return;
      if (e.isTrusted && ["Space", "KeyK"].includes(e.code)) {
        const v = video(),
          state = v && states.get(v);
        if (state) state.userAllowed = true;
      }
      if (e.key === "Escape") {
        ui.cinema = false;
        ui.open = false;
        ui.loopOpen = false;
        return;
      }
      if (
        ["ArrowUp", "ArrowDown"].includes(e.code) &&
        !e.altKey &&
        !e.ctrlKey
      ) {
        const v = video(),
          state = v && states.get(v);
        if (state) state.manualVolume = true;
      }
      const combo = [
        e.ctrlKey ? "Ctrl" : "",
        e.altKey ? "Alt" : "",
        e.shiftKey ? "Shift" : "",
        e.metaKey ? "Meta" : "",
        e.code,
      ]
        .filter(Boolean)
        .join("+");
      try {
        const shortcuts = JSON.parse(String(s.shortcuts));
        const item = Object.entries(shortcuts).find(([, key]) => key === combo);
        if (item) {
          e.preventDefault();
          e.stopPropagation();
          void action(item[0]);
        }
      } catch {}
    },
    { capture: true, signal },
  );
  const focusPlay = () => {
    const v = video();
    if (v && !v.paused && s.pauseOtherTabs && !(s.ignorePopup && isPopup()))
      GM_setValue("activePlayback", { at: Date.now(), id: tabId });
  };
  document.addEventListener("visibilitychange", focusPlay, { signal });
  refresh();
  return {
    snapshot: () => ({
      version: VERSION,
      navigation: navigation.snapshot(),
      danmaku: danmaku.snapshot(),
      url: location.href,
      settings: { ...s },
      videos: [...states].map(([v, st]) => ({
        id: st.id,
        volume: v.volume,
        muted: v.muted,
        paused: v.paused,
        rate: v.playbackRate,
        manualVolume: st.manualVolume,
        initializing: st.initializing,
        attempts: st.attempts,
        autoplayHandled: st.autoplayHandled,
        userAllowed: st.userAllowed,
      })),
      audio: audioStatus(),
      quality: ui.qualityStatus,
      mini: ui.mini,
    }),
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(pinFrame);
      clearTimeout(embedPointerTimer);
      abort.abort();
      observer.disconnect();
      toolbarLayoutObserver?.disconnect();
      stopWatch();
      stopLabels();
      stopVol();
      stopPreviewPlayback();
      stopPreviewMute();
      stopSpeed();
      stopMini();
      stopAutoLayout();
      stopQuality();
      cancelQuality();
      stopAudio();
      stopUi();
      GM_removeValueChangeListener(listener);
      for (const [v, st] of states) {
        st.abort.abort();
        for (const t of st.timers) clearTimeout(t);
        v.loop = false;
      }
      for (const v of pendingPreviewMute.keys()) clearPreviewOperation(v);
      states.clear();
      restoreMini();
      cleanupAudio();
      style.remove();
      toolbar.remove();
      toolbarSpacer.remove();
      mini.remove();
      backdrop.remove();
      toolbarTarget.value = null;
      ui.pip = false;
      document
        .querySelectorAll("[data-ye-cinema]")
        .forEach((el) => el.removeAttribute("data-ye-cinema"));
      if (themeSnapshot !== null)
        document.documentElement.toggleAttribute(themeAttribute, themeSnapshot);
    },
  };
}
