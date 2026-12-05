import { watch, shallowRef } from "vue";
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
  isEmbed,
  isPopup,
} from "./player";
import { action, runScript } from "./actions";
import { appearanceCss } from "./appearance";
import { themeIsDark } from "./themes";
import { installVideoNavigation } from "./navigation";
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
  const navigation = installVideoNavigation(signal);
  const danmaku = installDanmaku(signal);
  let frame = 0;
  let disposed = false,
    scheduled = false,
    right = false;
  // Snapshot only when taking control; native-mode site changes remain untouched.
  let themeSnapshot: boolean | null = null;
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
  const mini = document.createElement("div");
  mini.id = "ye-mini";
  mini.style.cssText =
    "display:none;position:fixed;z-index:2200;background:#000;box-shadow:0 8px 40px #0009;";
  const miniHandle = document.createElement("div");
  miniHandle.textContent = "拖动小窗";
  miniHandle.style.cssText =
    "height:24px;background:#202027;color:#fff;cursor:move;font:12px system-ui;padding:4px;box-sizing:border-box;";
  const miniClose = document.createElement("button");
  miniClose.textContent = "×";
  miniClose.title = "关闭小窗";
  miniClose.style.cssText =
    "float:right;background:transparent;color:#fff;border:0;cursor:pointer";
  miniHandle.append(miniClose);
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
  miniHandle.addEventListener(
    "pointerup",
    () => {
      drag = undefined;
    },
    { signal },
  );
  function restoreMini() {
    if (miniPlayer) {
      if (miniParent?.isConnected)
        miniParent.insertBefore(
          miniPlayer,
          miniNext?.parentNode === miniParent ? miniNext : null,
        );
      miniPlayer.style.cssText = miniStyle;
      miniPlayer.removeAttribute("data-ye-mini");
      miniPlayer = null;
      window.dispatchEvent(new Event("resize"));
    }
    mini.style.display = "none";
    ui.mini = false;
  }
  function layoutMini() {
    const p = player();
    if (
      !p ||
      isEmbed() ||
      !location.pathname.startsWith("/watch") ||
      document.fullscreenElement ||
      !s.mini ||
      ui.miniClosed
    ) {
      restoreMini();
      return;
    }
    const outer =
      document.querySelector("#player-container-outer") ??
      document.querySelector("#player");
    if (!outer) return;
    const rect = outer.getBoundingClientRect();
    if (rect.bottom >= 0) {
      restoreMini();
      return;
    }
    if (!miniPlayer) {
      miniPlayer = p;
      miniParent = p.parentElement;
      miniNext = p.nextSibling;
      miniStyle = p.style.cssText;
      mini.append(p);
      p.setAttribute("data-ye-mini", "");
      p.style.cssText =
        "width:100%!important;height:calc(100% - 24px)!important;position:relative!important";
      mini.style.cssText += "display:block;";
      ui.mini = true;
      window.dispatchEvent(new Event("resize"));
    }
    const [width, height] = String(s.miniSize).split("x").map(Number);
    mini.style.width = `${Math.min(width, innerWidth - 24)}px`;
    mini.style.height = `${Math.min(height, innerHeight - 70) + 24}px`;
    if (!drag && !mini.dataset.dragged) {
      const [vertical, horizontal] = String(s.miniPosition).split("-");
      mini.style.top = vertical === "top" ? "80px" : "auto";
      mini.style.bottom = vertical === "bottom" ? "20px" : "auto";
      mini.style.left =
        horizontal === "left"
          ? "20px"
          : horizontal === "center"
            ? `${Math.max(12, (innerWidth - width) / 2)}px`
            : "auto";
      mini.style.right = horizontal === "right" ? "20px" : "auto";
    }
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
    if (s.qualityEnabled) applyQuality();
    if (state.attempts === 0) {
      state.attempts++;
      for (const delay of [100, 500, 1500, 3000, 6000]) {
        const t = setTimeout(() => {
          state.timers.delete(t);
          if (v.isConnected && !state.manualVolume) volume(v, state);
          if (v.isConnected && delay <= 1500) applyPreviewMute(v);
          if (v.isConnected && s.qualityEnabled) applyQuality();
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
    if (framedEmbed) {
      for (const event of ["play", "pause", "ended", "emptied"])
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
          state.initializing &&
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
    if (s.convertShorts && location.pathname.startsWith("/shorts/")) {
      location.replace(
        "/watch?v=" + encodeURIComponent(location.pathname.split("/")[2]),
      );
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
    const route =
      location.pathname +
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
      if (s.convertShorts && location.pathname.startsWith("/shorts/")) {
        location.replace(
          "/watch?v=" + encodeURIComponent(location.pathname.split("/")[2]),
        );
        return;
      }
      for (const [v, state] of states) init(v, state, true);
    }
    const p = player();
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
          notify("弹出播放列表恢复失败", "error", "toast");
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
        ? watchToolbarAnchor(p === miniPlayer ? miniParent : p)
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
    if (p && !waitingForWatch) {
      const place = fullscreen || embed ? "inside" : String(s.toolbarPlace);
      toolbar.dataset.place = place;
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
        if (toolbar.parentNode !== p) p.append(toolbar);
        toolbar.style.cssText = `position:absolute;bottom:55px;left:0;right:0;z-index:60;pointer-events:auto;${s.controlsVisible ? "" : "opacity:.25;"}`;
      } else if (place === "fixed") {
        if (toolbar.parentNode !== document.documentElement)
          document.documentElement.append(toolbar);
        toolbar.style.cssText =
          "position:fixed;bottom:0;left:0;right:0;z-index:2201";
      } else {
        const outer =
          watchAnchor ??
          document.querySelector("ytd-watch-flexy #primary-inner > #player") ??
          document.querySelector("#player-container-outer") ??
          p.parentElement;
        if (outer && toolbar.previousSibling !== outer) outer.after(toolbar);
        toolbar.style.cssText = "position:relative;z-index:100";
      }
    }
    const hideToolbar = !s.toolbar || !p || waitingForWatch;
    if (toolbar.hidden !== hideToolbar) toolbar.hidden = hideToolbar;
    style.textContent = appearanceCss();
    document.querySelectorAll("[data-ye-cinema]").forEach((el) => {
      if (el !== p) el.removeAttribute("data-ye-cinema");
    });
    if (ui.cinema) p?.setAttribute("data-ye-cinema", "");
    else p?.removeAttribute("data-ye-cinema");
    if (s.themeMode !== "native") {
      themeSnapshot ??= document.documentElement.hasAttribute("dark");
      const dark = themeIsDark(s);
      if (document.documentElement.hasAttribute("dark") !== dark)
        document.documentElement.toggleAttribute("dark", dark);
    } else if (themeSnapshot !== null) {
      document.documentElement.toggleAttribute("dark", themeSnapshot);
      themeSnapshot = null;
    }
    if (s.disableAutoplay) {
      const toggle = p?.querySelector<HTMLElement>(
        '.ytp-autonav-toggle-button[aria-checked="true"]',
      );
      toggle?.click();
    }
    if (s.expandDescription)
      document
        .querySelector<HTMLButtonElement>(
          "ytd-watch-metadata #description:not([is-expanded]) #expand",
        )
        ?.click();
    if (s.newestComments) {
      for (const sort of document.querySelectorAll(
        "ytd-comments yt-sort-filter-sub-menu-renderer,ytd-comments ytd-sort-filter-sub-menu-renderer",
      )) {
        const menu = sort.querySelector("yt-dropdown-menu") as any;
        const items = menu?.data ?? (sort as any).data?.subMenuItems;
        if (!Array.isArray(items) || sortedComments.has(sort)) continue;
        const index = items.findIndex((item: any) =>
          /newest|最新/i.test(item.title),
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
    attributeFilter: ["dark", "hidden", "theater", "full-bleed-player"],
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
    () => [s.qualityEnabled, s.quality, s.qualityPlaylist, s.qualityEmbed],
    () => {
      if (s.qualityEnabled) applyQuality();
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
  window.addEventListener("scroll", layoutMini, { signal, passive: true });
  window.addEventListener("resize", layoutMini, { signal });
  document.addEventListener(
    "fullscreenchange",
    () => {
      restoreMini();
      const full = !!document.fullscreenElement;
      (document.fullscreenElement ?? document.documentElement).append(host);
      if (full && !lastFullscreen)
        qualityBeforeFullscreen = player()?.getPlaybackQuality?.() ?? "auto";
      if (s.qualityEnabled && full && s.fullscreenQuality) applyQuality();
      if (!full && lastFullscreen && s.restoreQuality)
        applyQuality(qualityBeforeFullscreen);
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
      clearTimeout(embedPointerTimer);
      abort.abort();
      observer.disconnect();
      toolbarLayoutObserver?.disconnect();
      stopWatch();
      stopVol();
      stopPreviewPlayback();
      stopPreviewMute();
      stopSpeed();
      stopMini();
      stopAutoLayout();
      stopQuality();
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
      mini.remove();
      backdrop.remove();
      toolbarTarget.value = null;
      ui.pip = false;
      document
        .querySelectorAll("[data-ye-cinema]")
        .forEach((el) => el.removeAttribute("data-ye-cinema"));
      if (themeSnapshot !== null)
        document.documentElement.toggleAttribute("dark", themeSnapshot);
    },
  };
}
