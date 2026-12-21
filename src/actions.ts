import { unsafeWindow } from "$";
import { errorText, t } from "./i18n";
import { settings, ui, notify, type FeedbackPlace } from "./store";
import { video, player, setSpeed, setVolume, applyQuality, isMobileSite } from "./player";
import { updateBoost } from "./audio";
export function download(text: string | Blob, name: string) {
  const url = URL.createObjectURL(
    typeof text === "string"
      ? new Blob([text], { type: "application/json" })
      : text,
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
let scriptPolicy: any;
export function runScript(place: FeedbackPlace = "toolbar") {
  try {
    const page = unsafeWindow as any;
    const tt = page.trustedTypes;
    if (tt && !scriptPolicy)
      scriptPolicy = tt.createPolicy("youtube-enhancer-script-" + Date.now(), {
        createScript: (source: string) => source,
      });
    const script = page.document.createElement("script");
    const source =
      "try{(function(){\n" +
      String(settings.customScript) +
      '\n}).call(window);document.currentScript.dataset.result="ok";}catch(error){document.currentScript.dataset.result=String(error);}';
    script.text = scriptPolicy ? scriptPolicy.createScript(source) : source;
    const nonce = page.document.querySelector("script[nonce]")?.nonce;
    if (nonce) script.nonce = nonce;
    page.document.documentElement.append(script);
    const result = script.dataset.result;
    script.remove();
    if (result !== "ok")
      throw new Error(result || t("脚本被页面策略阻止或存在语法错误"));
    notify(t("自定义脚本执行完成"), "success", place);
  } catch (e) {
    notify(
      t("脚本执行失败：{error}", { error: errorText(e) }),
      "error",
      place === "settings" ? "settings" : "toast",
    );
  }
}

function playlistQueue(p: ReturnType<typeof player>) {
  const native = p?.getPlaylist?.();
  if (native?.length) return { ids: native, index: p?.getPlaylistIndex?.() ?? 0 };
  if (!isMobileSite()) return null;
  const route = new URL(location.href);
  const list = route.searchParams.get("list");
  if (!list) return null;
  const ids = [...document.querySelectorAll("ytm-playlist-panel-video-renderer")]
    .flatMap((row) => {
      const link = row.querySelector<HTMLAnchorElement>("a[href]");
      if (!link) return [];
      const url = new URL(link.href);
      const id = url.searchParams.get("v");
      return url.searchParams.get("list") === list && id ? [id] : [];
    });
  const index = ids.indexOf(p?.getVideoData?.()?.video_id ?? route.searchParams.get("v") ?? "");
  return index >= 0 ? { ids, index } : null;
}

function popup() {
  const v = video(),
    p = player(v);
  const id =
    p?.getVideoData?.().video_id ??
    new URL(location.href).searchParams.get("v");
  if (!id) {
    notify(t("未识别到视频"), "error", "toast");
    return;
  }
  const [width, height] = String(settings.popupSize).split("x");
  const origin = isMobileSite() ? location.origin : "https://www.youtube.com";
  const url = new URL("/watch", origin);
  url.searchParams.set("v", id);
  url.searchParams.set("t", `${Math.floor(v?.currentTime ?? 0)}s`);
  url.searchParams.set("ye-popup", "1");
  const list = new URL(location.href).searchParams.get("list");
  if (list) url.searchParams.set("list", list);
  const w = window.open(
    url,
    "youtube-enhancer-popup",
    `popup=yes,width=${width},height=${height}`,
  );
  if (w) {
    const queue = playlistQueue(p);
    if (queue) {
      try {
        w.sessionStorage.setItem(
          "ye-popup-queue",
          JSON.stringify({
            playlist: queue.ids,
            index: queue.index,
            startSeconds: v?.currentTime ?? 0,
          }),
        );
      } catch {}
    }
    v?.pause();
  } else notify(t("弹出窗口被浏览器拦截，请允许此站点弹出窗口"), "error", "toast");
}
export function reversePlaylist() {
  const v = video();
  const p = player(v);
  const queue = playlistQueue(p);
  if (!p || !queue) {
    notify(t("请先打开播放列表中的视频"), "error", "toast");
    return;
  }
  const { ids, index } = queue;
  const reversed = [...ids].reverse();
  const start = p.getCurrentTime?.() ?? v?.currentTime ?? 0;
  const load = isMobileSite() && v?.paused && p.cuePlaylist ? p.cuePlaylist : p.loadPlaylist;
  if (load) {
    load.call(p, { playlist: reversed, index: ids.length - 1 - index, startSeconds: start });
    ui.playlistReversed = !ui.playlistReversed;
    const panel = document.querySelector("ytd-playlist-panel-renderer") as any;
    const contents = panel?.data?.contents;
    if (Array.isArray(contents)) {
      panel.set?.("data.contents", [...contents].reverse());
    }
  } else notify(t("当前播放器不支持播放列表控制"), "error", "toast");
}
export async function action(name: string, place: FeedbackPlace = "toolbar") {
  if (name === "settings") {
    ui.open = !ui.open;
    return;
  }
  if (name === "shortcuts") {
    ui.tab = "脚本与快捷键";
    ui.open = true;
    return;
  }
  if (name === "experiments") {
    ui.tab = "实验设置";
    ui.open = true;
    return;
  }
  if (name === "script") {
    runScript(place);
    return;
  }
  if (name === "theme") {
    settings.themeMode =
      settings.themeMode === "native" ? "enhanced" : "native";
    return;
  }
  if (name === "deep") {
    settings.themeMode = settings.themeMode === "deep" ? "native" : "deep";
    return;
  }
  if (name === "customTheme") {
    settings.customCssEnabled = !settings.customCssEnabled;
    return;
  }
  if (name === "comments") {
    settings.hideComments = !settings.hideComments;
    return;
  }
  if (name === "related") {
    settings.hideRelated = !settings.hideRelated;
    return;
  }
  if (name === "cards") {
    settings.hideCards = !settings.hideCards;
    return;
  }
  if (name === "cinema") {
    ui.cinema = !ui.cinema;
    if (settings.cinemaResize) ui.large = ui.cinema;
    return;
  }
  if (name === "size") {
    ui.large = !ui.large;
    return;
  }
  if (name === "filters") {
    ui.filters = !ui.filters;
    return;
  }
  if (name === "flip") {
    settings.flip = !settings.flip;
    return;
  }
  if (name === "flipY") {
    settings.flipY = !settings.flipY;
    return;
  }
  if (name === "filtersPanel") {
    ui.tab = "滤镜";
    ui.open = true;
    return;
  }
  if (name === "reversePopup") {
    reversePlaylist();
    popup();
    return;
  }
  if (name === "reverse") {
    reversePlaylist();
    return;
  }
  if (name.startsWith("quality:")) {
    applyQuality(name.slice(8), "manual");
    return;
  }
  const v = video(),
    p = player(v);
  if (!v) {
    notify(t("当前页面没有视频"), "error", "toast");
    return;
  }
  switch (name) {
    case "loop":
      ui.loop = !ui.loop;
      ui.abLoop = false;
      ui.loopOpen = ui.loop;
      break;
    case "stop":
      v.pause();
      if (p?.stopVideo) p.stopVideo();
      else {
        v.removeAttribute("src");
        v.load();
      }
      notify(t("已停止加载，点击播放器可重新播放"), "info", place);
      break;
    case "boost":
      await updateBoost(!ui.boost);
      break;
    case "slower":
      setSpeed(v, v.playbackRate - Number(settings.speedStep), true);
      break;
    case "faster":
      setSpeed(v, v.playbackRate + Number(settings.speedStep), true);
      break;
    case "speed":
      setSpeed(v, Number(settings.speed), true);
      break;
    case "normal":
      setSpeed(v, 1, true);
      break;
    case "focus":
      p?.focus();
      break;
    case "center":
      p?.scrollIntoView({ block: "center", behavior: "smooth" });
      break;
    case "popup":
      popup();
      break;
    case "pip":
      if (typeof v.requestPictureInPicture !== "function") {
        notify(t("当前浏览器未向网页开放原生画中画，可在设置中启用滚动小窗"), "info", "toast");
        break;
      }
      try {
        if (document.pictureInPictureElement)
          await document.exitPictureInPicture();
        else await v.requestPictureInPicture();
      } catch (e) {
        notify(t("无法开启画中画：{error}", { error: errorText(e) }), "error", "toast");
      }
      break;
    case "shot":
      try {
        if (!v.videoWidth) throw new Error(t("视频画面尚未加载"));
        const canvas = document.createElement("canvas");
        canvas.width = v.videoWidth;
        canvas.height = v.videoHeight;
        canvas.getContext("2d")!.drawImage(v, 0, 0);
        canvas.toBlob((blob) => {
          if (blob) {
            download(
              blob,
              `youtube-${p?.getVideoData?.().video_id ?? "video"}-${Math.floor(v.currentTime)}.png`,
            );
            notify(t("截图已交给浏览器下载"), "success", place);
          } else notify(t("截图失败：未生成图片"), "error", "toast");
        }, "image/png");
      } catch (e) {
        notify(t("截图失败：{error}", { error: errorText(e) }), "error", "toast");
      }
      break;
  }
}
export function manualVolume(delta: number) {
  const v = video();
  if (v) {
    v.dispatchEvent(new Event("ye-manual-volume"));
    setVolume(v, v.volume * 100 + delta);
  }
}
