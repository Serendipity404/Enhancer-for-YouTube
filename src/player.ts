import { unsafeWindow } from "$";
const document = unsafeWindow.document;
import { chooseQuality, clamp } from "./media-policy";
import { settings, ui, notify } from "./store";
export interface Player extends HTMLElement {
  setVolume?: (n: number) => void;
  getVolume?: () => number;
  setPlaybackRate?: (n: number) => void;
  getAvailablePlaybackRates?: () => number[];
  getAvailableQualityLevels?: () => string[];
  getPlaybackQuality?: () => string;
  setPlaybackQualityRange?: (min: string, max?: string) => void;
  setPlaybackQuality?: (q: string) => void;
  getVideoData?: () => { video_id?: string };
  pauseVideo?: () => void;
  stopVideo?: () => void;
  playVideo?: () => void;
  mute?: () => void;
  unMute?: () => void;
  isMuted?: () => boolean;
  getPlaylist?: () => string[];
  loadPlaylist?: (data: unknown) => void;
  cuePlaylist?: (data: unknown) => void;
  getPlaylistIndex?: () => number;
  getCurrentTime?: () => number;
  getPlayerState?: () => number;
  getVideoUrl?: () => string;
}
export function isMobileSite() {
  return location.hostname === "m.youtube.com";
}

export function player(v?: HTMLVideoElement | null): Player | null {
  return (v?.closest(".html5-video-player") ??
    document.querySelector("#movie_player") ??
    document.querySelector(".html5-video-player")) as Player | null;
}
export function video(): HTMLVideoElement | null {
  const mobile = isMobileSite();
  const active = document.querySelector<HTMLVideoElement>(
    "ytd-reel-video-renderer[is-active] video",
  );
  if (active) return active;
  const main = document.querySelector<HTMLVideoElement>("#movie_player video");
  if (mobile) {
    if (/^\/(watch$|embed\/)/.test(location.pathname)) return main;
    const visible = [...document.querySelectorAll<HTMLVideoElement>("video")]
      .filter((candidate) => candidate.checkVisibility?.() !== false);
    return visible.find((candidate) => !candidate.paused) ??
      (location.pathname.startsWith("/shorts/") ? (visible[0] ?? null) : null);
  }
  if (main && location.pathname !== "/") return main;
  return (
    [...document.querySelectorAll<HTMLVideoElement>("video")].find(
      (v) => !v.paused && v.isConnected,
    ) ??
    main ??
    document.querySelector("video")
  );
}
export function identity(v: HTMLVideoElement) {
  return (
    player(v)?.getVideoData?.().video_id ||
    v.currentSrc ||
    v.src ||
    new URL(location.href).searchParams.get("v") ||
    ""
  );
}
export function setVolume(v: HTMLVideoElement, n: number) {
  n = clamp(n, 0, 100);
  const muted = v.muted;
  const p = player(v);
  try {
    p?.setVolume?.(n);
  } catch {}
  if (Math.abs(v.volume - n / 100) > 0.001) v.volume = n / 100;
  if (muted && !v.muted) {
    p?.mute?.();
    v.muted = true;
  }
}
export function setSpeed(v: HTMLVideoElement, n: number, manual = false) {
  if (manual) v.dispatchEvent(new Event("ye-manual-speed"));
  n = clamp(Math.round(n * 100) / 100, 0.07, 16);
  try {
    player(v)?.setPlaybackRate?.(n);
  } catch {}
  v.playbackRate = n;
  ui.speed = n;
}
const qualityHeights: Record<string, number> = {
  tiny: 144, small: 240, medium: 360, large: 480,
  hd720: 720, hd1080: 1080, hd1440: 1440, hd2160: 2160,
};
function qualityLabel(quality: string) {
  return quality === "auto"
    ? /auto|自动|自動/i
    : new RegExp(`(^|\\s)${qualityHeights[quality]}p`, "i");
}

function waitForQuality(signal: AbortSignal, ms: number) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish, { once: true });
  });
}

async function nativeMobileQuality(p: Player, quality: string, current: () => boolean, signal: AbortSignal) {
  const root = p.closest("#player-container-id");
  const button = root?.querySelector<HTMLButtonElement>(".player-settings-icon");
  if (!button || document.querySelector("player-settings-menu")) return;
  button.click();
  await waitForQuality(signal, 150);
  if (!current()) return;
  const sheet = document.querySelector("player-settings-menu")?.closest("bottom-sheet-container");
  const row = [...(sheet?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    .find((item) => /quality|画质|畫質/i.test(item.innerText));
  if (row) {
    row.click();
    await waitForQuality(signal, 150);
    if (!current()) return;
    const target = qualityLabel(quality);
    const option = [...(sheet?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]') ?? [])]
      .find((item) => target.test(item.innerText) && !/premium/i.test(item.innerText));
    if (option) {
      option.click();
      return;
    }
  }
  sheet?.querySelector<HTMLButtonElement>(".close-button,.ytWebScrimHiddenButton")?.click();
}

async function nativeQuality(p: Player, quality: string, current: () => boolean, signal: AbortSignal) {
  const button = p.querySelector<HTMLButtonElement>(".ytp-settings-button");
  if (!button || button.getAttribute("aria-expanded") === "true") return;
  button.click();
  await waitForQuality(signal, 80);
  if (!current()) return;
  const row = [
    ...p.querySelectorAll<HTMLElement>(".ytp-menuitem[aria-haspopup=true]"),
  ].find((el) => /quality|画质|畫質/i.test(el.innerText));
  if (row) {
    row.click();
    await waitForQuality(signal, 80);
    if (!current()) return;
    const target = qualityLabel(quality);
    [...p.querySelectorAll<HTMLElement>(".ytp-menuitem")]
      .find((el) => target.test(el.innerText) && !/premium/i.test(el.innerText))
      ?.click();
  }
  if (button.getAttribute("aria-expanded") === "true") button.click();
}
function qualityContext(v: HTMLVideoElement, p: Player) {
  const url = new URL(location.href);
  const routeId = url.pathname === "/watch"
    ? url.searchParams.get("v")
    : /^\/(?:shorts|embed)\/([^/]+)/.exec(url.pathname)?.[1];
  const policy = isEmbed() ? "qualityEmbed" : url.searchParams.has("list") ? "qualityPlaylist" : "quality";
  const key = document.fullscreenElement && settings.fullscreenQuality ? `${policy}Fullscreen` : policy;
  return {
    videoId: routeId || p.getVideoData?.()?.video_id || identity(v),
    routeId,
    key,
    preference: String(settings[key]),
  };
}

let qualityRequest: {
  player: Player;
  videoId: string;
  key: string;
  preference: string;
  abort: AbortController;
  unavailable: boolean;
} | null = null;

export function cancelQuality() {
  qualityRequest?.abort.abort();
  qualityRequest = null;
}

export async function applyQuality(force?: string) {
  const v = video();
  const p = player(v);
  if (!p || !v) {
    cancelQuality();
    if (force)
      notify("当前页面没有播放器", "error", ui.open ? "settings" : "toast");
    return;
  }
  if (!force && !settings.qualityEnabled) return;

  const context = qualityContext(v, p);
  const { videoId, routeId, key, preference } = context;
  if (!force && qualityRequest?.player === p && qualityRequest.videoId === videoId &&
      qualityRequest.key === key && qualityRequest.preference === preference &&
      (!qualityRequest.unavailable || !p.getAvailableQualityLevels?.()?.length)) return;
  cancelQuality();
  const abort = new AbortController();
  const request = { player: p, videoId, key, preference, abort, unavailable: false };
  qualityRequest = request;
  const { signal } = abort;
  const currentMedia = () => {
    if (signal.aborted || qualityRequest !== request) return null;
    const media = video();
    return media?.isConnected && player(media) === p &&
      qualityContext(media, p).videoId === videoId ? media : null;
  };
  const current = () => !!currentMedia();

  try {
    let available: string[] = [];
    for (let attempt = 0; attempt <= 12; attempt++) {
      if (!current()) return;
      const loadedId = p.getVideoData?.()?.video_id;
      if (!routeId || !loadedId || loadedId === routeId) {
        available = p.getAvailableQualityLevels?.() ?? [];
        if (available.length) break;
      }
      if (attempt < 12) await waitForQuality(signal, 500);
    }
    if (!available.length) {
      request.unavailable = true;
      ui.qualityStatus = "播放器尚未提供可选画质";
      if (force) notify(ui.qualityStatus, "info", ui.open ? "settings" : "toast");
      return;
    }

    const chosen = chooseQuality(force ?? preference, available);
    const mobile = isMobileSite();
    if (mobile) {
      if (p.setPlaybackQualityRange) p.setPlaybackQualityRange(chosen, chosen);
      else p.setPlaybackQuality?.(chosen);
    } else {
      p.setPlaybackQualityRange?.(chosen);
      p.setPlaybackQuality?.(chosen);
    }
    ui.qualityStatus = `正在切换至 ${chosen}`;
    for (let attempt = 0; attempt < 30; attempt++) {
      await waitForQuality(signal, 500);
      const media = currentMedia();
      if (!media) return;
      const actual = p.getPlaybackQuality?.();
      if (
        chosen === "auto" ||
        (media.readyState >= 2 && actual === chosen && media.videoHeight === qualityHeights[chosen])
      ) {
        ui.qualityStatus = `当前画质：${chosen}`;
        if (force)
          notify(ui.qualityStatus, "success", ui.open ? "settings" : "toolbar");
        return;
      }
      if (attempt === 9 && actual !== chosen) {
        if (!mobile) await nativeQuality(p, chosen, current, signal);
        else if (force) await nativeMobileQuality(p, chosen, current, signal);
      }
    }
    if (!current()) return;
    ui.qualityStatus = `首选 ${chosen}，实际 ${p.getPlaybackQuality?.() ?? "未知"}；媒体切换尚未确认`;
    if (force) notify(ui.qualityStatus, "info", ui.open ? "settings" : "toast");
  } catch {
    if (current())
      notify("当前播放器未开放画质控制", "error", ui.open ? "settings" : "toast");
  }
}
export function isPopup() {
  return (
    window.name === "youtube-enhancer-popup" ||
    location.search.includes("ye-popup=1")
  );
}
export function isEmbed() {
  return location.pathname.startsWith("/embed/") || isPopup();
}
