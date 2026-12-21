// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://www.youtube.com/watch?v=one"}
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
vi.mock("$", () => ({
  unsafeWindow: window,
  GM_getValue: () => ({}),
  GM_setValue: vi.fn(),
  GM_addValueChangeListener: () => 1,
  GM_removeValueChangeListener: vi.fn(),
}));
import { installDanmaku } from "../src/danmaku";
import { settings, ui } from "../src/store";
import { defaults, normalize } from "../src/config";
import { watchData, commentPage, response } from "./danmaku-fixtures";
let control: ReturnType<typeof installDanmaku>,
  abort: AbortController,
  v: HTMLVideoElement,
  p: any;
let paused = false,
  id = "one",
  width = 640,
  hidden = false;
let fetcher: ReturnType<typeof vi.fn>;
const page = window as any;
let resizeCallback: () => void;
const disconnect = vi.fn();
async function flush() {
  await vi.advanceTimersByTimeAsync(0);
}
beforeEach(() => {
  vi.useFakeTimers();
  paused = false;
  id = "one";
  width = 640;
  hidden = false;
  history.replaceState({}, "", "/watch?v=one");
  document.body.innerHTML =
    '<div id="movie_player" class="html5-video-player"><video></video></div>';
  p = document.querySelector("#movie_player");
  v = document.querySelector("video")!;
  p.getVideoData = () => ({ video_id: id, isLive: false });
  vi.spyOn(p, "getBoundingClientRect").mockImplementation(
    () => ({ width, height: 360 }) as DOMRect,
  );
  vi.spyOn(v, "paused", "get").mockImplementation(() => paused);
  vi.spyOn(v, "readyState", "get").mockReturnValue(4);
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(cb: () => void) {
        resizeCallback = cb;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  page.ytInitialData = watchData();
  page.ytInitialPlayerResponse = undefined;
  page.ytcfg = {
    get: (key: string) =>
      key === "INNERTUBE_CONTEXT" ? { client: { clientVersion: "test" } } : 1,
  };
  fetcher = vi
    .fn()
    .mockImplementation(() => response(commentPage(["private-message"])));
  page.fetch = fetcher;
  Object.assign(settings, defaults, { danmakuEnabled: true });
  ui.danmakuRetry = 0;
  abort = new AbortController();
  control = installDanmaku(abort.signal);
});
afterEach(() => {
  abort.abort();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete page.ytcfg;
  delete page.ytInitialData;
  delete page.ytInitialPlayerResponse;
  document.body.innerHTML = "";
  vi.useRealTimers();
});
const host = () => document.querySelector<HTMLElement>("#ye-danmaku-host")!;
describe("弹幕播放器层与清理", () => {
  it("旧配置默认关闭，数值规范化且保留新标签页设置", () => {
    const d = normalize({
      openVideosInNewTab: true,
      danmakuFontSize: 100,
      danmakuOpacity: -1,
    });
    expect(defaults.danmakuEnabled).toBe(false);
    expect(d).toMatchObject({
      danmakuEnabled: false,
      danmakuFontSize: 22,
      danmakuOpacity: 75,
      openVideosInNewTab: true,
    });
  });
  it("关闭时零来源请求、零弹幕层、零调度器", async () => {
    settings.danmakuEnabled = false;
    control.update();
    await flush();
    expect(fetcher).not.toHaveBeenCalled();
    expect(host()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("主播放器内单 Shadow DOM 层，纯文本渲染且诊断不泄漏消息", async () => {
    const d = commentPage(["private"]);
    d.frameworkUpdates.entityBatchUpdate.mutations[0].payload.commentEntityPayload.properties.content.content =
      "<img src=x onerror=alert(1)>";
    fetcher.mockImplementation(() => response(d));
    control.update();
    await flush();
    const layer = host();
    expect(layer.parentElement).toBe(p);
    expect(layer.getAttribute("aria-hidden")).toBe("true");
    expect(layer.shadowRoot?.querySelector(".line")?.textContent).toBe(
      "<img src=x onerror=alert(1)>",
    );
    expect(layer.shadowRoot?.querySelector("img")).toBeNull();
    expect(layer.shadowRoot?.querySelector("style")?.textContent).toContain(
      "pointer-events:none",
    );
    expect(document.querySelectorAll("#ye-danmaku-host")).toHaveLength(1);
    expect(JSON.stringify(control.snapshot())).not.toContain("onerror");
    expect(control.snapshot()).toMatchObject({
      mode: "comments",
      rendered: 1,
      engine: { pool: 1, onscreen: 1 },
    });
    expect(control.ownsNode(layer)).toBe(true);
  });
  it("切换界面语言会更新现有弹幕计数，不重启来源", async () => {
    control.update();
    await flush();
    const count = fetcher.mock.calls.length;
    const layer = host();
    expect(ui.danmakuStatus).toContain("1 条主评论");
    settings.uiLanguage = "en";
    control.update();
    expect(ui.danmakuStatus).toBe("Video comments · Top-level comments: 1 · Looping");
    expect(control.snapshot().source?.message).toBe("Top-level comments: 1 · Looping");
    expect(host()).toBe(layer);
    expect(fetcher).toHaveBeenCalledTimes(count);
  });
  it("暂停冻结，不在暂停期间发射；恢复后继续", async () => {
    control.update();
    await flush();
    paused = true;
    v.dispatchEvent(new Event("pause"));
    expect(host().hasAttribute("data-paused")).toBe(true);
    const before = control.snapshot().rendered;
    await vi.advanceTimersByTimeAsync(12000);
    expect(control.snapshot().rendered).toBe(before);
    expect(control.snapshot().engine?.onscreen).toBe(1);
    paused = false;
    v.dispatchEvent(new Event("playing"));
    expect(host().hasAttribute("data-paused")).toBe(false);
  });
  it("缓冲、隐藏、广告时暂停并在结束后恢复", async () => {
    control.update();
    await flush();
    v.dispatchEvent(new Event("waiting"));
    expect(host().hasAttribute("data-paused")).toBe(true);
    v.dispatchEvent(new Event("playing"));
    expect(host().hasAttribute("data-paused")).toBe(false);
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(host().style.visibility).toBe("hidden");
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    p.classList.add("ad-showing");
    control.update();
    expect(host().style.visibility).toBe("hidden");
    p.classList.remove("ad-showing");
    control.update();
    expect(host().style.visibility).toBe("visible");
  });
  it("寻址清理在途，不把主评论当作时间轴回放", async () => {
    control.update();
    await flush();
    v.dispatchEvent(new Event("seeking"));
    expect(host().shadowRoot?.querySelectorAll(".line")).toHaveLength(0);
    expect(control.snapshot().engine?.pool).toBe(1);
  });
  it("尺寸与字号改变重建轨道，透明度改变不重新请求", async () => {
    control.update();
    await flush();
    const calls = fetcher.mock.calls.length;
    width = 800;
    resizeCallback();
    expect(control.snapshot().engine?.onscreen).toBe(0);
    settings.danmakuFontSize = 30;
    settings.danmakuOpacity = 45;
    control.update();
    expect(host().style.getPropertyValue("--font")).toBe("30px");
    expect(host().style.opacity).toBe("0.45");
    expect(fetcher).toHaveBeenCalledTimes(calls);
  });
  it("切视频取消旧请求，旧数据不能进入新视频", async () => {
    let resolve!: (r: Response) => void;
    fetcher
      .mockImplementationOnce(() => new Promise((r) => (resolve = r)))
      .mockImplementation((_url, init) => {
        const body = JSON.parse(init.body);
        return response(
          body.videoId ? watchData(body.videoId) : commentPage(["two"]),
        );
      });
    control.update();
    id = "two";
    history.replaceState({}, "", "/watch?v=two");
    control.update();
    await flush();
    resolve(response(commentPage(["old"])));
    await flush();
    expect(control.snapshot()).toMatchObject({
      videoId: "two",
      engine: { pool: 1 },
    });
    expect(host().shadowRoot?.querySelector(".line")?.textContent).toBe(
      "text-two",
    );
    expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
  });
  it("实际直播标志而不是 isLiveContent 决定模式", async () => {
    page.ytInitialPlayerResponse = {
      videoDetails: { videoId: "one", isLiveContent: true },
      microformat: {
        playerMicroformatRenderer: {
          liveBroadcastDetails: { isLiveNow: false },
        },
      },
    };
    control.update();
    await flush();
    expect(control.snapshot().mode).toBe("comments");
  });
  it("重试重新获取，关闭与 dispose 取消所有调度与 DOM", async () => {
    control.update();
    await flush();
    ui.danmakuRetry++;
    control.update();
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(2);
    settings.danmakuEnabled = false;
    control.update();
    expect(host()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    settings.danmakuEnabled = true;
    control.update();
    await flush();
    abort.abort();
    expect(host()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    expect(disconnect).toHaveBeenCalled();
  });
  it("主页预览、嵌入和独立 Shorts 页明确不启动采集", async () => {
    for (const path of ["/", "/embed/one", "/shorts/one"]) {
      history.replaceState({}, "", path);
      control.update();
      await flush();
      expect(host()).toBeNull();
      expect(control.snapshot().state).toBe("unavailable");
      expect(vi.getTimerCount()).toBe(0);
    }
    expect(fetcher).not.toHaveBeenCalled();
    expect(ui.danmakuStatus).toContain("Shorts");
  });
});
