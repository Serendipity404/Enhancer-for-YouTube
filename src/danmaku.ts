import { unsafeWindow } from "$";
import { settings, statusText, ui } from "./store";
import { t, type MessageKey } from "./i18n";
import { player, video, identity, isMobileSite } from "./player";
import { record, type ChatAction } from "./danmaku-data";
import { DanmakuSource, sourceMessage, type SourceStatus } from "./danmaku-source";
import { DanmakuEngine, type Flight } from "./danmaku-engine";
const page = unsafeWindow as unknown as Window & Record<string, any>;
const css = `:host{all:initial;position:absolute;inset:0;display:block;overflow:hidden;pointer-events:none!important;z-index:35;contain:layout style paint;font-family:Arial,"Microsoft YaHei",sans-serif;font-size:var(--font,22px);line-height:1.25;color:white}
.line,.measure{position:absolute;left:0;white-space:nowrap;font:inherit;color:#fff;text-shadow:0 1px 2px #000,1px 0 2px #000,-1px 0 2px #000;-webkit-text-stroke:.35px #000;pointer-events:none!important}
.measure{visibility:hidden;top:0}.line{will-change:transform;animation:ye-flight var(--duration) linear both}
:host([data-paused]) .line{animation-play-state:paused}@keyframes ye-flight{from{transform:translateX(var(--start))}to{transform:translateX(var(--end))}}`;
interface Session {
  id: string;
  live: boolean;
  v: HTMLVideoElement;
  p: HTMLElement;
  abort: AbortController;
  host: HTMLElement;
  root: ShadowRoot;
  measure: HTMLElement;
  engine: DanmakuEngine;
  source: DanmakuSource;
  nodes: Map<number, HTMLElement>;
  sizes: Map<string, number>;
  resize: ResizeObserver | null;
  timer: ReturnType<typeof setTimeout> | null;
  last: number | null;
  waiting: boolean;
  rendered: number;
  font: number;
  speed: number;
  area: string;
}
export function installDanmaku(signal: AbortSignal) {
  const document = page.document;
  let session: Session | null = null,
    watchdog: ReturnType<typeof setInterval> | null = null,
    disposed = false;
  let lastRetry = ui.danmakuRetry;
  let state = "disabled";
  let message: MessageKey | (() => string) | undefined;
  const publish = (value: MessageKey | (() => string), next = state) => {
    state = next;
    if (message === value) return;
    message = value;
    statusText.danmaku = typeof value === "string" ? () => t(value) : value;
  };
  const current = (s: Session) =>
    !disposed && session === s && !s.abort.signal.aborted;
  function clearNodes(s: Session) {
    for (const node of s.nodes.values()) node.remove();
    s.nodes.clear();
  }
  function stop() {
    const s = session;
    session = null;
    if (!s) return;
    s.abort.abort();
    s.source.stop();
    s.resize?.disconnect();
    if (s.timer) clearTimeout(s.timer);
    s.host.remove();
    s.nodes.clear();
    s.sizes.clear();
  }
  function options() {
    return {
      fontSize: Number(settings.danmakuFontSize),
      speed:
        settings.danmakuSpeed === "slow"
          ? 80
          : settings.danmakuSpeed === "fast"
            ? 180
            : 120,
      density: String(settings.danmakuDensity),
      area: String(settings.danmakuArea),
    };
  }
  function configure(s: Session) {
    const opt = options(),
      rect = s.p.getBoundingClientRect();
    if (s.engine.configure(rect.width, rect.height, opt)) {
      clearNodes(s);
      s.last = null;
    }
    if (s.font !== opt.fontSize) {
      s.sizes.clear();
      s.host.style.setProperty("--font", opt.fontSize + "px");
    }
    s.font = opt.fontSize;
    s.speed = opt.speed;
    s.area = opt.area;
    s.host.style.opacity = String(Number(settings.danmakuOpacity) / 100);
  }
  function runnable(s: Session) {
    return (
      !s.v.paused &&
      !s.v.ended &&
      !s.v.seeking &&
      !s.waiting &&
      !document.hidden &&
      !s.p.classList.contains("ad-showing") &&
      document.pictureInPictureElement !== s.v
    );
  }
  function paused(s: Session) {
    const run = runnable(s);
    s.host.toggleAttribute("data-paused", !run);
    s.host.style.visibility =
      document.hidden ||
      s.p.classList.contains("ad-showing") ||
      document.pictureInPictureElement === s.v
        ? "hidden"
        : "visible";
    if (!run) {
      if (s.timer) clearTimeout(s.timer);
      s.timer = null;
      s.last = null;
    }
    return !run;
  }
  function measure(s: Session, text: string) {
    const cached = s.sizes.get(text);
    if (cached !== undefined) return cached;
    s.measure.textContent = text;
    const width =
      s.measure.getBoundingClientRect().width ||
      Array.from(text).length * s.font;
    if (s.sizes.size >= 200) s.sizes.delete(s.sizes.keys().next().value!);
    s.sizes.set(text, width);
    return width;
  }
  function draw(s: Session, flight: Flight) {
    const line = document.createElement("span");
    line.className = "line";
    line.textContent = flight.message.text;
    line.style.top = 8 + flight.lane * (s.font + 8) + "px";
    line.style.setProperty("--start", s.p.getBoundingClientRect().width + "px");
    line.style.setProperty("--end", -flight.width + "px");
    line.style.setProperty("--duration", flight.duration + "ms");
    s.root.append(line);
    s.nodes.set(flight.serial, line);
    s.rendered++;
  }
  function tick(s: Session) {
    s.timer = null;
    if (!current(s) || paused(s)) return;
    const now = performance.now(),
      delta = s.last === null ? 0 : now - s.last;
    s.last = now;
    const result = s.engine.step(delta, Date.now(), (text) => measure(s, text));
    for (const id of result.removed) {
      s.nodes.get(id)?.remove();
      s.nodes.delete(id);
    }
    for (const f of result.started) draw(s, f);
    if (s.engine.hasWork()) s.timer = setTimeout(() => tick(s), 100);
    else s.last = null;
  }
  function wake(s: Session) {
    if (current(s) && !paused(s) && !s.timer) tick(s);
  }
  function begin(
    v: HTMLVideoElement,
    p: HTMLElement,
    id: string,
    live: boolean,
  ) {
    stop();
    const abort = new AbortController(),
      host = document.createElement("div");
    host.id = "ye-danmaku-host";
    host.setAttribute("aria-hidden", "true");
    host.setAttribute("data-paused", "");
    const root = host.attachShadow({ mode: "open" }),
      style = document.createElement("style"),
      measureNode = document.createElement("span");
    style.textContent = css;
    measureNode.className = "measure";
    root.append(style, measureNode);
    p.append(host);
    const s: Session = {
      id,
      live,
      v,
      p,
      abort,
      host,
      root,
      measure: measureNode,
      engine: new DanmakuEngine(live),
      source: null as unknown as DanmakuSource,
      nodes: new Map(),
      sizes: new Map(),
      resize: null,
      timer: null,
      last: null,
      waiting: v.readyState < 2,
      rendered: 0,
      font: 0,
      speed: 120,
      area: "half",
    };
    session = s;
    const onStatus = (status: SourceStatus) => {
      if (!current(s)) return;
      const source =
        status.kind === "live-dom"
          ? "原生聊天"
          : status.kind === "live-api"
            ? "聊天轮询"
            : "普通评论";
      publish(() => {
        const count = live && status.count ? t("（{count} 条新消息）", { count: status.count }) : "";
        return `${t(source)} · ${sourceMessage(status)}${count}`;
      }, status.state);
    };
    s.source = new DanmakuSource({
      videoId: id,
      live,
      signal: abort.signal,
      data: () => [
        (
          document.querySelector("ytd-watch-flexy") as
            (Element & { data?: unknown }) | null
        )?.data,
        page.ytInitialData,
      ],
      context: () => page.ytcfg?.get?.("INNERTUBE_CONTEXT"),
      clientName: () => page.ytcfg?.get?.("INNERTUBE_CONTEXT_CLIENT_NAME") || 1,
      allowDesktopLiveChat: isMobileSite(),
      frame: () =>
        document.querySelector<HTMLIFrameElement>("ytd-live-chat-frame iframe,ytm-live-chat-frame iframe"),
      preferDom: () => !settings.hideChat,
      fetch: (input, init) => page.fetch(input, init),
      messages: (messages) => {
        if (current(s)) {
          s.engine.add(messages, Date.now());
          wake(s);
        }
      },
      remove: (action: Exclude<ChatAction, { type: "add" }>) => {
        if (current(s))
          for (const id of s.engine.remove(
            action.type === "remove" ? action.id : undefined,
            action.type === "remove-author" ? action.authorId : undefined,
          )) {
            s.nodes.get(id)?.remove();
            s.nodes.delete(id);
          }
      },
      status: onStatus,
    });
    configure(s);
    if (typeof ResizeObserver !== "undefined") {
      s.resize = new ResizeObserver(() => {
        if (current(s)) {
          configure(s);
          wake(s);
        }
      });
      s.resize.observe(p);
    }
    const events = [
      "play",
      "playing",
      "canplay",
      "pause",
      "ended",
      "waiting",
      "stalled",
      "seeking",
      "seeked",
      "loadedmetadata",
      "emptied",
    ] as const;
    for (const name of events)
      v.addEventListener(
        name,
        () => {
          if (!current(s)) return;
          if (name === "waiting" || name === "stalled" || name === "emptied")
            s.waiting = true;
          if (name === "playing" || name === "canplay" || name === "seeked")
            s.waiting = v.readyState < 2;
          if (name === "seeking" || name === "ended" || name === "emptied") {
            s.engine.clearActive();
            clearNodes(s);
            s.last = null;
          }
          if (name === "loadedmetadata" || name === "emptied") update();
          wake(s);
        },
        { signal: abort.signal },
      );
    document.addEventListener("visibilitychange", () => wake(s), {
      signal: abort.signal,
    });
    document.addEventListener("enterpictureinpicture", () => wake(s), {
      capture: true,
      signal: abort.signal,
    });
    document.addEventListener("leavepictureinpicture", () => wake(s), {
      capture: true,
      signal: abort.signal,
    });
    void s.source.start();
  }
  function update() {
    if (disposed) return;
    if (!settings.danmakuEnabled) {
      stop();
      if (watchdog) clearInterval(watchdog);
      watchdog = null;
      publish("弹幕已关闭", "disabled");
      return;
    }
    if (
      page.top !== page.self ||
      !["www.youtube.com", "youtube.com", "m.youtube.com"].includes(
        page.location.hostname,
      ) ||
      page.location.pathname !== "/watch"
    ) {
      stop();
      if (watchdog) clearInterval(watchdog);
      watchdog = null;
      publish(
        page.location.pathname.startsWith("/shorts/")
          ? "独立 Shorts 页暂不支持弹幕，可启用「将 Shorts 转为普通视频」"
          : "当前页面不提供可读取的评论弹幕；请在普通观看页或直播中使用",
        "unavailable",
      );
      return;
    }
    if (!watchdog) watchdog = setInterval(update, 500);
    const v = video(),
      p = player(v),
      id = v ? identity(v) : "",
      expected = new URL(page.location.href).searchParams.get("v");
    if (!v || !p || !id || !v.isConnected || (expected && id !== expected)) {
      stop();
      publish("正在等待当前播放器和视频数据…", "loading");
      return;
    }
    const info = record(p.getVideoData?.()),
      initial = record(page.ytInitialPlayerResponse);
    const live =
      info.isLive === true ||
      (initial.videoDetails?.videoId === id &&
        initial.microformat?.playerMicroformatRenderer?.liveBroadcastDetails
          ?.isLiveNow === true);
    const retry = lastRetry !== ui.danmakuRetry;
    lastRetry = ui.danmakuRetry;
    if (
      !session ||
      session.v !== v ||
      session.p !== p ||
      session.id !== id ||
      session.live !== live ||
      retry
    )
      begin(v, p, id, live);
    else {
      configure(session);
      wake(session);
    }
  }
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    stop();
    if (watchdog) clearInterval(watchdog);
    watchdog = null;
    signal.removeEventListener("abort", dispose);
  };
  signal.addEventListener("abort", dispose, { once: true });
  if (signal.aborted) dispose();
  return {
    update,
    dispose,
    ownsNode: (node: Node) =>
      !!session && (node === session.host || session.host.contains(node)),
    snapshot: () => ({
      state,
      message: ui.danmakuStatus,
      videoId: session?.id || "",
      mode: session ? (session.live ? "live" : "comments") : "none",
      source: session?.source.snapshot() || null,
      engine: session?.engine.snapshot() || null,
      rendered: session?.rendered || 0,
      layer: !!session,
      watching: !!watchdog,
    }),
  };
}
