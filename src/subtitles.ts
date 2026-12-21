import { shallowReactive, watch } from "vue";
import type { MessageKey } from "./i18n";
import { settings as s } from "./store";
import { video, player, identity, type Player } from "./player";
import {
  catalog,
  applyNative,
  choose,
  ccVisible,
  currentTrack,
  SubtitleSource,
} from "./subtitle-source";
import { align, indexAt, type Cue, type Row } from "./subtitle-data";
import { layoutStyle, lineStyle } from "./subtitle-style";

type Local = { name: string; cues: Cue[] };
function initial() {
  return {
    id: "",
    primary: null as Local | null,
    secondary: null as Local | null,
    offset: 0,
    demand: false,
    retry: 0,
    rows: [] as Row[],
    a: [] as Cue[],
    b: [] as Cue[],
    index: -1,
    status: "选择读取字幕以使用列表和下载。" as MessageKey | "",
    loadedCount: null as number | null,
    mode: "" as MessageKey | "",
    busy: false,
  };
}
export const subtitles = shallowReactive(initial());
const state = subtitles;
function setStatus(message: MessageKey | "", loadedCount: number | null = null) {
  state.status = message;
  state.loadedCount = loadedCount;
}
export function seekSubtitle(row: Row) {
  const v = video();
  if (
    v &&
    identity(v) === state.id &&
    !player(v)?.classList.contains("ad-showing")
  )
    v.currentTime = Math.max(0, (row.start + state.offset) / 1000);
}
export function customMode() {
  return !!(
    s.subEnabled &&
    (s.subMode === "自定义" ||
      s.subDual ||
      state.offset ||
      state.primary ||
      state.secondary)
  );
}
function makeSession(
  v: HTMLVideoElement,
  p: Player,
  id: string,
  onChange: () => void,
) {
  const controller = new AbortController(),
    { signal } = controller;
  let source = new SubtitleSource(signal, p, id),
    policy = "",
    appliedPolicy = "",
    request = "",
    generation = 0,
    attempts = 0;
  let host: HTMLElement | undefined,
    lines: HTMLElement[] = [],
    box: HTMLElement,
    shown = -2,
    styleKey = "",
    trackKey = "",
    manual = false;
  let timer: ReturnType<typeof setInterval> | undefined,
    oldRetry = state.retry,
    cc = ccVisible(p);
  state.id = id;
  let browserTrack: TextTrack | undefined;
  function clear() {
    if (browserTrack?.mode === "hidden") browserTrack.mode = "showing";
    browserTrack = undefined;
    p.removeAttribute("data-ye-cc-overlay");
    host?.remove();
    host = undefined;
    shown = -2;
    styleKey = "";
  }
  function paint() {
    if (signal.aborted) return;
    const ad =
      p.classList.contains("ad-showing") ||
      p.classList.contains("ad-interrupting");
    const idx = ad
      ? -1
      : indexAt(state.rows, Math.round(v.currentTime * 1000) - state.offset);
    state.index = idx;
    const full = p.ownerDocument.fullscreenElement;
    const system =
      (full && !full.contains(p) && !p.contains(full)) ||
      full === v ||
      (v as HTMLVideoElement & { webkitDisplayingFullscreen?: boolean })
        .webkitDisplayingFullscreen;
    const parent = full && p.contains(full) ? full : p;
    const custom = customMode();
    const off =
      (cc === false || (s.subPolicy === "自动关闭" && cc === undefined)) &&
      !state.primary &&
      !state.secondary;
    const unavailable =
      !s.subEnabled || !custom || system || !state.rows.length || off;
    const mode = !s.subEnabled
      ? "跟随 YouTube"
      : !custom
        ? "原生 CC"
        : system
          ? "系统全屏无法叠加，恢复原生 CC"
          : !state.rows.length
            ? "等待时间轴，保留原生 CC"
            : off
              ? "CC 已关闭"
              : "自定义";
    state.mode = mode;
    if (unavailable || ad || !p.isConnected) {
      if (host) clear();
      return;
    }
    if (!host) {
      browserTrack = Array.from(v.textTracks || []).find(
        (t) =>
          t.mode === "showing" && ["captions", "subtitles"].includes(t.kind),
      );
      if (browserTrack) browserTrack.mode = "hidden";
      host = p.ownerDocument.createElement("div");
      host.setAttribute("data-ye-subtitles", "");
      host.setAttribute("aria-hidden", "true");
      host.style.cssText =
        "position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:36;contain:layout paint;";
      const root = host.attachShadow({ mode: "open" });
      box = p.ownerDocument.createElement("div");
      root.append(box);
      lines = ["subA", "subB"].map(() => {
        const line = p.ownerDocument.createElement("div"),
          span = p.ownerDocument.createElement("span");
        span.style.cssText =
          "display:inline-block;box-sizing:border-box;white-space:pre-wrap;overflow-wrap:anywhere;max-width:100%;";
        line.append(span);
        box.append(line);
        return span;
      });
    }
    if (host.parentElement !== parent) parent.append(host);
    const safe = p.classList.contains("ytp-autohide")
      ? 0
      : Math.min(p.clientHeight * 0.22, full ? 76 : 54);
    // On mobile landscape YouTube can extend the player below the viewport.
    const view = p.ownerDocument.defaultView;
    let clipped = 0;
    if (!full && view && view.innerHeight < p.clientHeight) {
      const rect = p.getBoundingClientRect();
      clipped = Math.max(
        0,
        Math.min(rect.height / 2, rect.bottom - view.innerHeight),
      );
    }
    const nextStyle = `${safe}/${clipped}/${host.clientWidth}/${host.clientHeight}`;
    const fit = styleKey !== nextStyle || idx !== shown;
    if (styleKey !== nextStyle) {
      host.style.bottom = `${clipped}px`;
      styleKey = nextStyle;
      Object.assign(box.style, layoutStyle(s, safe));
      lines.forEach((line, i) =>
        Object.assign(line.style, lineStyle(s, i ? "subB" : "subA")),
      );
    }
    if (idx !== shown) {
      shown = idx;
      const row = state.rows[idx];
      lines.forEach((line, i) => {
        const text = (i ? row?.second : row?.text) || "";
        line.textContent = text;
        line.parentElement!.hidden = !text;
      });
    }
    if (fit && idx >= 0 && host.clientHeight) {
      // Fit a wrapped bilingual cue into short players without changing preferences.
      const margin = Math.max(
        safe,
        (host.clientHeight * Number(s.subMargin)) / 100,
      );
      const space = Math.max(1, host.clientHeight - margin - 3);
      const scale = Math.min(1, space / Math.max(1, box.offsetHeight));
      box.style.transformOrigin = `${box.style.textAlign} ${s.subPosition === "顶部" ? "top" : "bottom"}`;
      box.style.transform = scale < 1 ? `scale(${scale})` : "";
    }
    if (!p.hasAttribute("data-ye-cc-overlay"))
      p.setAttribute("data-ye-cc-overlay", "");
  }
  async function load(data: ReturnType<typeof catalog>, token: number) {
    state.busy = true;
    setStatus("正在读取字幕…");
    const { primary, translation, current } = choose(data, p, s);
    const main = manual && current ? current : primary;
    const target =
      manual && current
        ? choose(data, p, { ...s, subLanguage: current.languageCode })
            .translation
        : translation;
    const dual = s.subDual || !!state.secondary;
    const wantSecond = dual || s.subTranslate;
    const localA = state.primary,
      localB = state.secondary;
    const active = () =>
      !signal.aborted && token === generation && identity(v) === id;
    try {
      const read = async (local: Local | null, t: typeof main | undefined) => {
        if (local) return local.cues;
        if (!t || data.live) return [];
        try {
          return await source.read(t);
        } catch (err) {
          const fallback = data.tracks.find(
            (other) =>
              other.textTrack &&
              other.languageCode ===
                (t.translationLanguage?.languageCode || t.languageCode),
          );
          if (fallback && fallback !== t) return source.read(fallback);
          throw err;
        }
      };
      const [a, b] = await Promise.allSettled([
        read(localA, main),
        wantSecond ? read(localB, target) : Promise.resolve([] as Cue[]),
      ]);
      if (!active()) return;
      const first = a.status === "fulfilled" ? a.value : [],
        second = b.status === "fulfilled" ? b.value : [];
      const translatedOnly =
        !dual && s.subTranslate && second.length && !localA;
      const rows = align(translatedOnly ? second : first, dual ? second : []);
      const error =
        a.status === "rejected" || b.status === "rejected"
          ? "部分字幕请求失败，请重试。"
          : data.live
            ? "直播仅支持即时 CC 和本地轨。"
            : !first.length
              ? "未找到原文字幕。"
              : wantSecond && !second.length
                ? "没有可用译文，保留原文。"
                : "";
      Object.assign(state, { a: first, b: second, rows });
      setStatus(error, rows.length);
    } catch {
      if (active()) setStatus("时间轴无法处理，请更换字幕或重试。");
    } finally {
      if (active()) {
        state.busy = false;
        shown = -2;
        paint();
        queueMicrotask(refresh);
      }
    }
  }
  function refresh() {
    if (signal.aborted) return;
    if (p.classList.contains("ad-showing")) {
      paint();
      return;
    }
    p.toggleAttribute("data-ye-cc", !!s.subEnabled);
    if (source.selecting && s.subEnabled && state.retry === oldRetry) return;
    const data = catalog(p, v, id);
    const preference = JSON.stringify([
      s.subPolicy,
      s.subLanguage,
      s.subTranslate,
      s.subDual,
      s.subTarget,
    ]);
    if (s.subEnabled && policy !== preference) {
      try {
        const preferences =
          appliedPolicy === s.subPolicy
            ? { ...s, subPolicy: "跟随 YouTube" }
            : s;
        if (applyNative(p, data, preferences)) {
          appliedPolicy = String(s.subPolicy);
          policy = preference;
          manual = false;
          trackKey = "";
        }
      } catch {
        setStatus("原生 CC 暂不可用，请重试。");
      }
    } else if (!s.subEnabled) policy = appliedPolicy = "";
    cc = ccVisible(p);
    const active = currentTrack(p),
      key = active?.vssId || active?.languageCode || "";
    if (key && trackKey && key !== trackKey) manual = true;
    if (key) trackKey = key;
    const needed = state.demand || customMode();
    if (!needed)
      setStatus(
        !data.tracks.length
          ? "尚未找到字幕轨，可读取重试或加载本地文件。"
          : "选择读取字幕以使用列表和下载。",
      );
    if (
      !needed &&
      s.subTranslate &&
      data.tracks.length &&
      !choose(data, p, s).translation
    )
      setStatus("没有单独的目标语言轨或可用翻译，保留原文。");
    if (oldRetry !== state.retry) {
      source = new SubtitleSource(signal, p, id);
      oldRetry = state.retry;
      attempts = 0;
    }
    const signature = needed
      ? JSON.stringify([
          preference,
          state.retry,
          key,
          data.tracks.map((t) => [t.languageCode, t.vssId, !!t.baseUrl]),
          !!state.primary,
          !!state.secondary,
        ])
      : "";
    if (signature !== request) {
      request = signature;
      generation++;
      clear();
      Object.assign(state, { rows: [], a: [], b: [], index: -1, busy: false });
      if (needed) void load(data, generation);
    }
    styleKey = "";
    paint();
  }
  let interval = 0;
  function update() {
    refresh();
    const delay = customMode() ? 50 : 500;
    if (interval === delay) return;
    interval = delay;
    clearInterval(timer);
    let ticks = 0;
    timer = setInterval(() => {
      if (++ticks % (500 / delay) === 0) {
        if (identity(v) !== id || !v.isConnected) {
          onChange();
          return;
        }
        const next = currentTrack(p),
          track = next?.vssId || next?.languageCode;
        if (
          ccVisible(p) !== cc ||
          (track && track !== trackKey) ||
          (!state.rows.length && attempts++ < 20)
        )
          refresh();
      }
      if (state.rows.length) paint();
    }, delay);
  }
  for (const event of ["seeking", "seeked", "timeupdate", "pause", "playing"])
    v.addEventListener(event, paint, { signal });
  return {
    v,
    p,
    id,
    update,
    ownsNode: (n: Node) => n === host,
    stop() {
      controller.abort();
      clearInterval(timer);
      clear();
      p.removeAttribute("data-ye-cc");
    },
  };
}
export function installSubtitles(signal: AbortSignal) {
  let session: ReturnType<typeof makeSession> | undefined;
  function stop() {
    session?.stop();
    session = undefined;
    Object.assign(state, initial());
  }
  function update() {
    if (signal.aborted) return;
    const v = video(),
      p = v && player(v),
      id = v && identity(v);
    if (session && (v !== session.v || p !== session.p || id !== session.id))
      stop();
    if (!v || !p || !id) {
      if (state.demand) setStatus("请在视频播放页读取字幕。");
      return;
    }
    if (!s.subEnabled && !state.demand) {
      if (session) stop();
      return;
    }
    session ??= makeSession(v, p, id, update);
    session.update();
  }
  const unwatch = watch(
    () => [
      state.retry,
      state.offset,
      state.demand,
      state.primary,
      state.secondary,
    ],
    update,
  );
  signal.addEventListener(
    "abort",
    () => {
      unwatch();
      stop();
    },
    { once: true },
  );
  return { update, ownsNode: (node: Node) => session?.ownsNode(node) || false };
}
