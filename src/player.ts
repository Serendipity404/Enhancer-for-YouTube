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
  setPlaybackQualityRange?: (q: string) => void;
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
export function player(v?: HTMLVideoElement | null): Player | null {
  return (v?.closest(".html5-video-player") ??
    document.querySelector("#movie_player") ??
    document.querySelector(".html5-video-player")) as Player | null;
}
export function video(): HTMLVideoElement | null {
  const active = document.querySelector<HTMLVideoElement>(
    "ytd-reel-video-renderer[is-active] video",
  );
  if (active) return active;
  const main = document.querySelector<HTMLVideoElement>("#movie_player video");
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
async function nativeQuality(p: Player, quality: string) {
  const button = p.querySelector<HTMLButtonElement>(".ytp-settings-button");
  if (!button || button.getAttribute("aria-expanded") === "true") return;
  button.click();
  await new Promise((r) => setTimeout(r, 80));
  const row = [
    ...p.querySelectorAll<HTMLElement>(".ytp-menuitem[aria-haspopup=true]"),
  ].find((el) => /quality|画质|畫質/i.test(el.innerText));
  if (row) {
    row.click();
    await new Promise((r) => setTimeout(r, 80));
    const target =
      quality === "auto"
        ? /auto|自动|自動/i
        : new RegExp(
            "(^|\\s)" +
              (
                {
                  hd1080: 1080,
                  hd720: 720,
                  hd1440: 1440,
                  hd2160: 2160,
                  medium: 360,
                  large: 480,
                  small: 240,
                  tiny: 144,
                } as Record<string, number>
              )[quality] +
              "p",
          );
    [...p.querySelectorAll<HTMLElement>(".ytp-menuitem")]
      .find((el) => target.test(el.innerText) && !/premium/i.test(el.innerText))
      ?.click();
  }
  if (button.getAttribute("aria-expanded") === "true") button.click();
}
let qualityRequest = 0;
export async function applyQuality(force?: string) {
  const request = ++qualityRequest;
  const v = video(),
    p = player(v);
  if (!p) {
    if (force)
      notify("当前页面没有播放器", "error", ui.open ? "settings" : "toast");
    return;
  }
  const embed = isEmbed(),
    list = new URL(location.href).searchParams.has("list"),
    full = !!document.fullscreenElement;
  const key = embed ? "qualityEmbed" : list ? "qualityPlaylist" : "quality";
  const q =
    force ??
    String(
      settings[full && settings.fullscreenQuality ? key + "Fullscreen" : key],
    );
  const available = p.getAvailableQualityLevels?.() ?? [];
  if (!available.length) {
    ui.qualityStatus = "播放器尚未提供可选画质";
    if (force) notify(ui.qualityStatus, "info", ui.open ? "settings" : "toast");
    return;
  }
  const chosen = chooseQuality(q, available);
  try {
    p.setPlaybackQualityRange?.(chosen);
    p.setPlaybackQuality?.(chosen);
    ui.qualityStatus = `正在切换至 ${chosen}`;
    for (let attempt = 0; attempt < 30; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      if (request !== qualityRequest || !v?.isConnected) return;
      const actual = p.getPlaybackQuality?.();
      if (attempt === 9 && actual !== chosen) await nativeQuality(p, chosen);
      const heights: Record<string, number> = {
        tiny: 144,
        small: 240,
        medium: 360,
        large: 480,
        hd720: 720,
        hd1080: 1080,
        hd1440: 1440,
        hd2160: 2160,
      };
      if (
        chosen === "auto" ||
        (actual === chosen && v.videoHeight === heights[chosen])
      ) {
        ui.qualityStatus = `当前画质：${chosen}`;
        if (force)
          notify(ui.qualityStatus, "success", ui.open ? "settings" : "toolbar");
        return;
      }
    }
    ui.qualityStatus = `首选 ${chosen}，实际 ${p.getPlaybackQuality?.() ?? "未知"}；媒体切换尚未确认`;
    if (force) notify(ui.qualityStatus, "info", ui.open ? "settings" : "toast");
  } catch {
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
