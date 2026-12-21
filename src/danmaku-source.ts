import { errorText, label, t, type MessageKey } from "./i18n";
import {
  commentSeed,
  dataVideoId,
  domChatAction,
  liveSeed,
  parseChat,
  parseComments,
  record,
  type ChatAction,
  type DanmakuMessage,
} from "./danmaku-data";
export interface SourceStatus {
  kind: "comments" | "live-dom" | "live-api" | "none";
  state: "loading" | "ready" | "waiting" | "error" | "unavailable";
  message: MessageKey;
  count: number;
  duplicates: number;
  retries: number;
  lastError: string;
}
export function sourceMessage(status: SourceStatus) {
  return t(status.message, { count: status.count, error: label(status.lastError) });
}
interface Options {
  videoId: string;
  live: boolean;
  signal: AbortSignal;
  data: () => unknown[];
  context: () => unknown;
  clientName?: () => number;
  allowDesktopLiveChat?: boolean;
  frame: () => HTMLIFrameElement | null;
  preferDom: () => boolean;
  fetch: typeof fetch;
  messages: (messages: DanmakuMessage[]) => void;
  remove: (action: Exclude<ChatAction, { type: "add" }>) => void;
  status: (status: SourceStatus) => void;
}
const rendererSelector =
  "yt-live-chat-text-message-renderer,yt-live-chat-paid-message-renderer";
function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const cancel = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    signal.addEventListener("abort", cancel, { once: true });
  });
}
export class DanmakuSource {
  private abort = new AbortController();
  private transport: AbortController | null = null;
  private observer: MutationObserver | null = null;
  private monitor: ReturnType<typeof setInterval> | null = null;
  private observed: Element | null = null;
  private frameElement: HTMLIFrameElement | null = null;
  private seen = new Set<string>();
  private seed = "";
  private desktopLiveChat = false;
  private state: SourceStatus = {
    kind: "none",
    state: "loading",
    message: "正在读取评论来源…",
    count: 0,
    duplicates: 0,
    retries: 0,
    lastError: "",
  };
  constructor(private options: Options) {
    options.signal.addEventListener("abort", this.stop, { once: true });
    if (options.signal.aborted) this.stop();
  }
  private active() {
    return !this.abort.signal.aborted;
  }
  private publish(state: Partial<SourceStatus>) {
    if (this.active()) {
      Object.assign(this.state, state);
      this.options.status({ ...this.state });
    }
  }
  snapshot() {
    return {
      ...this.state,
      message: sourceMessage(this.state),
      lastError: label(this.state.lastError),
      observing: !!this.observer,
      monitoring: !!this.monitor,
    };
  }
  private remember(id: string): boolean {
    if (this.seen.has(id)) {
      this.state.duplicates++;
      return false;
    }
    this.seen.add(id);
    if (this.seen.size > 2000)
      this.seen.delete(this.seen.values().next().value!);
    return true;
  }
  private consume(actions: ChatAction[], baseline = false) {
    const messages: DanmakuMessage[] = [];
    for (const action of actions) {
      if (action.type === "add") {
        if (this.remember(action.message.id) && !baseline) {
          messages.push(action.message);
          this.state.count++;
        }
      } else {
        // A deletion later in the same batch must also remove a not-yet-delivered add.
        for (let i = messages.length - 1; i >= 0; i--)
          if (
            action.type === "remove"
              ? messages[i].id === action.id
              : messages[i].authorId === action.authorId
          )
            messages.splice(i, 1);
        this.options.remove(action);
      }
    }
    if (messages.length) this.options.messages(messages);
    this.publish({
      state: baseline ? "waiting" : "ready",
      message: baseline ? "已连接直播，等待新消息" : "直播聊天已连接",
    });
  }
  private async post(
    path: string,
    body: Record<string, unknown>,
    signal = this.abort.signal,
    desktop = this.desktopLiveChat,
  ) {
    const context = record(this.options.context());
    const client = record(context.client);
    if (!client.clientVersion)
      throw new Error("页面没有可用的 YouTube 客户端上下文");
    const response = await this.options.fetch(path + "?prettyPrint=false", {
      method: "POST",
      credentials: "same-origin",
      signal,
      headers: {
        "Content-Type": "application/json",
        "X-Youtube-Client-Name": String(desktop ? 1 : this.options.clientName?.() || 1),
        "X-Youtube-Client-Version": String(client.clientVersion),
      },
      body: JSON.stringify({
        context: desktop ? { ...context, client: { ...client, clientName: "WEB" } } : context,
        ...body,
      }),
    });
    if (!response.ok)
      throw new Error(`HTTP ${response.status}`);
    return response.json() as Promise<unknown>;
  }
  async start() {
    if (!this.active()) return;
    this.publish({
      kind: this.options.live ? "live-api" : "comments",
      state: "loading",
    });
    try {
      let data = this.options
        .data()
        .find((d) => dataVideoId(d) === this.options.videoId);
      if (!data) {
        data = await this.post("/youtubei/v1/next", {
          videoId: this.options.videoId,
        });
        if (!this.active()) return;
        if (dataVideoId(data) !== this.options.videoId)
          throw new Error("当前视频数据尚未就绪，请重试");
      }
      if (!this.active()) return;
      if (this.options.live) {
        this.seed = liveSeed(data) || "";
        if (!this.seed && this.options.allowDesktopLiveChat) {
          const desktopData = await this.post(
            "/youtubei/v1/next",
            { videoId: this.options.videoId },
            this.abort.signal,
            true,
          );
          if (!this.active()) return;
          if (dataVideoId(desktopData) === this.options.videoId) {
            this.seed = liveSeed(desktopData) || "";
            this.desktopLiveChat = !!this.seed;
          }
        }
        this.checkTransport();
        this.monitor = setInterval(() => this.checkTransport(), 1000);
      } else await this.comments(commentSeed(data));
    } catch (error) {
      if (this.active())
        this.publish({
          state: "error",
          message: "YouTube 读取失败（{error}）",
          lastError: errorText(error),
        });
    }
  }
  private async comments(token: string | null) {
    if (!token) {
      this.publish({
        state: "unavailable",
        message: "此视频未提供评论（可能已关闭或受限）",
      });
      return;
    }
    const tokens = new Set<string>();
    for (
      let page = 0;
      page < 5 && token && this.state.count < 100 && this.active();
      page++
    ) {
      if (tokens.has(token)) break;
      tokens.add(token);
      const data = await this.post("/youtubei/v1/next", {
        continuation: token,
      });
      if (!this.active()) return;
      const batch = parseComments(data),
        messages: DanmakuMessage[] = [];
      for (const message of batch.messages)
        if (
          this.state.count + messages.length < 100 &&
          this.remember(message.id)
        )
          messages.push(message);
      this.state.count += messages.length;
      if (messages.length) this.options.messages(messages);
      this.publish({
        state: this.state.count ? "ready" : "loading",
        message: this.state.count
          ? "{count} 条主评论 · 循环播放"
          : "正在读取主评论…",
      });
      token = batch.next;
      if (token && page < 4 && this.state.count < 100)
        await delay(500, this.abort.signal);
    }
    this.publish({
      state: this.state.count ? "ready" : "unavailable",
      message: this.state.count
        ? "{count} 条主评论 · 循环播放"
        : "暂无可用主评论，或当前评论格式不支持",
    });
  }
  private domItems(): Element | null {
    if (!this.options.preferDom()) return null;
    const frame = this.options.frame();
    if (!frame) return null;
    try {
      const rect = frame.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      return (
        frame.contentDocument?.querySelector(
          "yt-live-chat-item-list-renderer #items",
        ) || null
      );
    } catch {
      return null;
    }
  }
  private onFrameLoad = () => this.checkTransport();
  private checkTransport() {
    if (!this.active()) return;
    const frame = this.options.frame();
    if (frame !== this.frameElement) {
      this.frameElement?.removeEventListener("load", this.onFrameLoad);
      this.frameElement = frame;
      frame?.addEventListener("load", this.onFrameLoad);
    }
    const items = this.domItems();
    if (items) {
      if (this.observed === items) return;
      this.resetTransport();
      this.observed = items;
      for (const node of items.querySelectorAll(rendererSelector))
        if (node.id) this.remember(node.id);
      const Observer =
        items.ownerDocument.defaultView?.MutationObserver || MutationObserver;
      this.observer = new Observer((records) => {
        if (!this.active() || this.observed !== items) return;
        const candidates = new Set<Element>();
        const collect = (node: Node) => {
          const el =
            node.nodeType === 1 ? (node as Element) : node.parentElement;
          if (!el) return;
          const closest = el.closest(rendererSelector);
          if (closest) candidates.add(closest);
          // Only new subtrees, never rescan the full chat history on each mutation.
          if (node.nodeType === 1)
            for (const child of el.querySelectorAll(rendererSelector))
              if (candidates.size < 500) candidates.add(child);
        };
        for (const r of records) {
          const el =
            r.target.nodeType === 1
              ? (r.target as Element)
              : r.target.parentElement;
          const closest = el?.closest(rendererSelector);
          if (closest) candidates.add(closest);
          r.addedNodes.forEach(collect);
        }
        const actions = [...candidates]
          .map(domChatAction)
          .filter((x): x is ChatAction => !!x);
        if (actions.length) this.consume(actions);
      });
      this.observer.observe(items, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["is-deleted", "id"],
      });
      this.publish({
        kind: "live-dom",
        state: "waiting",
        message: "已连接原生直播聊天，等待新消息",
        lastError: "",
        retries: 0,
      });
    } else if (
      this.state.kind !== "live-api" ||
      (!this.transport && this.state.state === "loading")
    ) {
      this.resetTransport();
      if (!this.seed) {
        this.publish({
          kind: "live-api",
          state: "unavailable",
          message: "此直播未提供可读取的聊天（可能已关闭或受限）",
        });
        return;
      }
      const transport = new AbortController();
      this.transport = transport;
      this.publish({
        kind: "live-api",
        state: "loading",
        message: "正在连接直播聊天（站点轮询）…",
        lastError: "",
        retries: 0,
      });
      void this.poll(this.seed, transport);
    }
  }
  private async poll(token: string, transport: AbortController) {
    let baseline = true,
      failures = 0,
      wait = 10000;
    const current = () =>
      this.active() &&
      this.transport === transport &&
      !transport.signal.aborted;
    while (current()) {
      try {
        const data = await this.post(
          "/youtubei/v1/live_chat/get_live_chat",
          { continuation: token },
          transport.signal,
        );
        if (!current()) return;
        const batch = parseChat(data);
        if (!batch.next)
          throw new Error("直播聊天已结束或续接格式不可用，请重试");
        this.consume(batch.actions, baseline);
        baseline = false;
        failures = 0;
        this.publish({ lastError: "", retries: 0 });
        token = batch.next.token;
        wait = batch.next.delay;
        await delay(wait, transport.signal);
      } catch (error) {
        if (!current()) return;
        failures++;
        const message = errorText(error);
        this.publish({
          state: failures >= 3 ? "error" : "loading",
          message:
            failures >= 3
              ? "直播聊天读取失败，请重试"
              : "连接中断，正在退避重试…",
          lastError: message,
          retries: failures,
        });
        if (failures >= 3) return;
        try {
          await delay(
            Math.max(wait, 2000 * 2 ** (failures - 1)),
            transport.signal,
          );
        } catch {
          return;
        }
      }
    }
  }
  private resetTransport() {
    this.transport?.abort();
    this.transport = null;
    this.observer?.disconnect();
    this.observer = null;
    this.observed = null;
  }
  stop = () => {
    this.abort.abort();
    this.resetTransport();
    if (this.monitor) clearInterval(this.monitor);
    this.monitor = null;
    this.frameElement?.removeEventListener("load", this.onFrameLoad);
    this.frameElement = null;
    this.options.signal.removeEventListener("abort", this.stop);
    this.seen.clear();
  };
}
