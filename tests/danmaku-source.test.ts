// @vitest-environment jsdom
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { DanmakuSource } from "../src/danmaku-source";
import { watchData, commentPage, chatPage, response } from "./danmaku-fixtures";
let sources: DanmakuSource[] = [];
function setup(overrides: Record<string, unknown> = {}) {
  const callbacks = { messages: vi.fn(), remove: vi.fn(), status: vi.fn() };
  const fetcher = vi.fn().mockResolvedValue(response(commentPage()));
  const abort = new AbortController();
  const source = new DanmakuSource({
    videoId: "one",
    live: false,
    signal: abort.signal,
    data: () => [watchData()],
    context: () => ({ client: { clientVersion: "test" } }),
    frame: () => null,
    preferDom: () => true,
    fetch: fetcher,
    ...callbacks,
    ...overrides,
  });
  sources.push(source);
  return { source, fetcher, abort, ...callbacks };
}
function frameFixture() {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  vi.spyOn(frame, "getBoundingClientRect").mockReturnValue({
    width: 300,
    height: 500,
  } as DOMRect);
  frame.contentDocument!.body.innerHTML =
    '<yt-live-chat-item-list-renderer><div id="items"><yt-live-chat-text-message-renderer id="old"><span id="message">history</span></yt-live-chat-text-message-renderer></div></yt-live-chat-item-list-renderer>';
  const items = frame.contentDocument!.querySelector("#items")!;
  const add = (id: string, text = "new") => {
    const e = frame.contentDocument!.createElement(
      "yt-live-chat-text-message-renderer",
    );
    e.id = id;
    const span = frame.contentDocument!.createElement("span");
    span.id = "message";
    span.textContent = text;
    e.append(span);
    items.append(e);
    return e;
  };
  return { frame, items, add };
}
beforeEach(() => {
  vi.useFakeTimers();
  sources = [];
});
afterEach(() => {
  sources.forEach((s) => s.stop());
  document.body.innerHTML = "";
  vi.useRealTimers();
});
describe("评论与直播来源生命周期", () => {
  it("零评论 DOM 时利用页面种子读取主评论", async () => {
    const x = setup();
    await x.source.start();
    expect(x.fetcher).toHaveBeenCalledTimes(1);
    expect(x.messages.mock.calls[0][0][0].id).toBe("a");
    expect(JSON.parse(x.fetcher.mock.calls[0][1].body)).toMatchObject({
      continuation: "seed-one",
    });
    expect(x.source.snapshot()).toMatchObject({ count: 1, state: "ready" });
  });
  it("SPA 的旧全局数据不能当作当前种子，按 videoId 重取", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(response(watchData("two")))
      .mockResolvedValueOnce(response(commentPage(["new"])));
    const x = setup({ videoId: "two", fetch: fetcher });
    await x.source.start();
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({
      videoId: "two",
    });
    expect(JSON.parse(fetcher.mock.calls[1][1].body)).toMatchObject({
      continuation: "seed-two",
    });
    expect(x.messages.mock.calls[0][0][0].id).toBe("new");
  });
  it("移动直播没有原生种子时用站点桌面客户端获取并轮询", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(response(watchData("one", true)))
      .mockResolvedValueOnce(response(chatPage([])));
    const x = setup({
      live: true,
      allowDesktopLiveChat: true,
      context: () => ({ client: { clientName: "MWEB", clientVersion: "test" } }),
      clientName: () => 2,
      fetch: fetcher,
    });
    await x.source.start();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0][0]).toContain("/next");
    expect(fetcher.mock.calls[1][0]).toContain("/live_chat/get_live_chat");
    for (const [, request] of fetcher.mock.calls) {
      expect(request.headers["X-Youtube-Client-Name"]).toBe("1");
      expect(JSON.parse(request.body).context.client.clientName).toBe("WEB");
    }
  });
  it("服务端返回其他视频时拒绝继续", async () => {
    const x = setup({
      data: () => [],
      fetch: vi.fn().mockResolvedValue(response(watchData("wrong"))),
    });
    await x.source.start();
    expect(x.messages).not.toHaveBeenCalled();
    expect(x.source.snapshot().state).toBe("error");
  });
  it("最多五次评论请求和一百条，不继续追回复或无限续页", async () => {
    let page = 0;
    const fetcher = vi.fn().mockImplementation(() =>
      response(
        commentPage(
          Array.from({ length: 20 }, (_, i) => String(page * 20 + i)),
          "page-" + ++page,
        ),
      ),
    );
    const x = setup({ fetch: fetcher });
    const task = x.source.start();
    await vi.advanceTimersByTimeAsync(3000);
    await task;
    expect(fetcher).toHaveBeenCalledTimes(5);
    expect(x.source.snapshot().count).toBe(100);
  });
  it("重复顶层 token 不会无限请求", async () => {
    const x = setup({
      fetch: vi
        .fn()
        .mockImplementation(() => response(commentPage(["a"], "seed-one"))),
    });
    const task = x.source.start();
    await vi.advanceTimersByTimeAsync(600);
    await task;
    expect(x.source.snapshot().count).toBe(1);
  });
  it("评论关闭或空格式有明确状态，不生成样例", async () => {
    const x = setup({
      data: () => [
        { currentVideoEndpoint: { watchEndpoint: { videoId: "one" } } },
      ],
    });
    await x.source.start();
    expect(x.fetcher).not.toHaveBeenCalled();
    expect(x.source.snapshot()).toMatchObject({
      state: "unavailable",
      count: 0,
    });
    expect(x.messages).not.toHaveBeenCalled();
  });
  it("关闭后即使 fetch 不支持取消，迟到结果也不写入", async () => {
    let resolve!: (r: Response) => void;
    const fetcher = vi
      .fn()
      .mockImplementation(() => new Promise((r) => (resolve = r)));
    const x = setup({ fetch: fetcher });
    const task = x.source.start();
    x.abort.abort();
    resolve(response(commentPage(["late"])));
    await task;
    expect(x.messages).not.toHaveBeenCalled();
    expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
  });
  it("无客户端上下文显示错误，不发出请求", async () => {
    const x = setup({ context: () => undefined });
    await x.source.start();
    expect(x.fetcher).not.toHaveBeenCalled();
    expect(x.source.snapshot().lastError).toContain("上下文");
  });
  it("API 首批只建立基线，遵守十秒间隔并去重后续聊天", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(response(chatPage(["old"])))
      .mockImplementation(() => response(chatPage(["old", "new"])));
    const x = setup({
      live: true,
      data: () => [watchData("one", true)],
      fetch: fetcher,
    });
    await x.source.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(x.messages).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(9999);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(x.messages.mock.calls.flatMap((c) => c[0]).map((m) => m.id)).toEqual(
      ["new"],
    );
    expect(x.source.snapshot().duplicates).toBeGreaterThan(0);
  });
  it("连续失败三次后停止 API 重试，不忙轮询", async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error("offline"));
    const x = setup({
      live: true,
      data: () => [watchData("one", true)],
      fetch: fetcher,
    });
    await x.source.start();
    await vi.advanceTimersByTimeAsync(65000);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(x.source.snapshot()).toMatchObject({ state: "error", retries: 3 });
    x.source.stop();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("直播未提供聊天时明确不可用", async () => {
    const x = setup({ live: true });
    await x.source.start();
    expect(x.source.snapshot().state).toBe("unavailable");
    expect(x.fetcher).not.toHaveBeenCalled();
  });
  it("DOM 先建立基线，再接收新增，重挂旧节点不会重放", async () => {
    const f = frameFixture();
    const x = setup({
      live: true,
      data: () => [watchData("one", true)],
      frame: () => f.frame,
    });
    await x.source.start();
    expect(x.source.snapshot().kind).toBe("live-dom");
    expect(x.fetcher).not.toHaveBeenCalled();
    const fresh = f.add("fresh");
    await vi.advanceTimersByTimeAsync(0);
    expect(x.messages.mock.calls.flatMap((c) => c[0]).map((m) => m.id)).toEqual(
      ["fresh"],
    );
    f.items.append(fresh);
    await vi.advanceTimersByTimeAsync(0);
    expect(x.messages).toHaveBeenCalledTimes(1);
    fresh.remove();
    await vi.advanceTimersByTimeAsync(0);
    expect(x.remove).not.toHaveBeenCalled();
  });
  it("新节点延迟填充正文仍被接收，既有空历史节点不重放", async () => {
    const f = frameFixture();
    const old = f.add("old-empty", "");
    const x = setup({
      live: true,
      data: () => [watchData("one", true)],
      frame: () => f.frame,
    });
    await x.source.start();
    old.querySelector("#message")!.textContent = "hydrated history";
    const fresh = f.add("fresh-empty", "");
    await vi.advanceTimersByTimeAsync(0);
    fresh.querySelector("#message")!.textContent = "new text";
    await vi.advanceTimersByTimeAsync(0);
    expect(x.messages.mock.calls.flatMap((c) => c[0]).map((m) => m.id)).toEqual(
      ["fresh-empty"],
    );
  });
  it("可识别的撤回被转发，普通 DOM 淘汰不当作撤回", async () => {
    const f = frameFixture();
    const x = setup({
      live: true,
      data: () => [watchData("one", true)],
      frame: () => f.frame,
    });
    await x.source.start();
    const e = f.add("fresh");
    await vi.advanceTimersByTimeAsync(0);
    e.setAttribute("is-deleted", "");
    await vi.advanceTimersByTimeAsync(0);
    expect(x.remove).toHaveBeenCalledWith({ type: "remove", id: "fresh" });
  });
  it("DOM 与 API 只运行一种，切换时保留 ID 去重，停止后无计时器", async () => {
    const f = frameFixture();
    let prefer = true;
    const fetcher = vi
      .fn()
      .mockImplementation(() => response(chatPage(["old", "fresh"])));
    const x = setup({
      live: true,
      data: () => [watchData("one", true)],
      frame: () => f.frame,
      preferDom: () => prefer,
      fetch: fetcher,
    });
    await x.source.start();
    f.add("fresh");
    await vi.advanceTimersByTimeAsync(0);
    prefer = false;
    await vi.advanceTimersByTimeAsync(1000);
    expect(x.source.snapshot()).toMatchObject({
      kind: "live-api",
      observing: false,
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    prefer = true;
    await vi.advanceTimersByTimeAsync(1000);
    expect(x.source.snapshot()).toMatchObject({
      kind: "live-dom",
      observing: true,
    });
    f.add("fresh");
    await vi.advanceTimersByTimeAsync(0);
    expect(x.messages).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(11000);
    expect(fetcher).toHaveBeenCalledTimes(1);
    x.source.stop();
    expect(vi.getTimerCount()).toBe(0);
    f.add("after-stop");
    await vi.advanceTimersByTimeAsync(0);
    expect(x.messages).toHaveBeenCalledTimes(1);
  });
  it("同一批新增后立即撤回不会交付给弹幕队列", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(response(chatPage([])))
      .mockImplementation(() =>
        response(
          chatPage(["new"], 10000, [
            { removeChatItemAction: { targetItemId: "new" } },
          ]),
        ),
      );
    const x = setup({
      live: true,
      data: () => [watchData("one", true)],
      fetch: fetcher,
    });
    await x.source.start();
    await vi.advanceTimersByTimeAsync(10000);
    expect(x.messages).not.toHaveBeenCalled();
    expect(x.remove).toHaveBeenCalledWith({ type: "remove", id: "new" });
  });
});
