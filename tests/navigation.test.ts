// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://www.youtube.com/"}
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
const gm = vi.hoisted(() => ({
  open: vi.fn(),
  set: vi.fn(),
  remote: undefined as ((...args: any[]) => void) | undefined,
}));
vi.mock("$", () => ({
  GM_openInTab: gm.open,
  GM_getValue: () => ({}),
  GM_setValue: gm.set,
  GM_addValueChangeListener: (
    _key: string,
    callback: (...args: any[]) => void,
  ) => {
    gm.remote = callback;
    return 1;
  },
  GM_removeValueChangeListener: vi.fn(),
}));
import {
  settings,
  ui,
  exportSettings,
  importSettings,
  clearNotice,
} from "../src/store";
import { defaults } from "../src/config";
import { installVideoNavigation } from "../src/navigation";
let controller: AbortController;
let navigation: ReturnType<typeof installVideoNavigation>;
const native = vi.fn((event: Event) => event.preventDefault());
function link(href: string, inner = '<span id="child">video</span>') {
  const anchor = document.createElement("a");
  anchor.setAttribute("href", href);
  anchor.innerHTML = inner;
  document.body.append(anchor);
  return anchor;
}
function click(target: Element, options: MouseEventInit = {}) {
  const event = new MouseEvent("click", {
    button: 0,
    bubbles: true,
    composed: true,
    cancelable: true,
    ...options,
  });
  target.dispatchEvent(event);
  return event;
}
beforeEach(() => {
  vi.clearAllMocks();
  gm.open.mockReset();
  Object.assign(settings, defaults, { openVideosInNewTab: true });
  document.body.innerHTML = "";
  controller = new AbortController();
  navigation = installVideoNavigation(controller.signal);
  document.addEventListener("click", native, { signal: controller.signal });
});
afterEach(() => {
  controller.abort();
  clearNotice();
});

describe("前台视频标签页", () => {
  it.each([
    "/watch?v=aqz-KE-bpKQ",
    "/watch?v=aqz-KE-bpKQ&list=PLdemo&index=2&t=42s#test",
    "/shorts/jNQXAC9IVRw?feature=share",
    "https://www.youtube.com/watch?v=jNQXAC9IVRw",
    "https://m.youtube.com/watch?v=jNQXAC9IVRw&list=PLdemo&t=20s",
    "https://m.youtube.com/shorts/jNQXAC9IVRw?feature=share",
    "/shorts/jNQXAC9IVRw/",
  ])("只打开一次并明确激活新标签页：%s", (href) => {
    const anchor = link(href);
    const pageHandler = vi.fn();
    anchor.addEventListener("click", pageHandler);
    const event = click(anchor.querySelector("span")!);
    expect(gm.open).toHaveBeenCalledExactlyOnceWith(anchor.href, {
      active: true,
    });
    expect(event.defaultPrevented).toBe(true);
    expect(native).not.toHaveBeenCalled();
    expect(pageHandler).not.toHaveBeenCalled();
  });
  it.each([
    { ctrlKey: true },
    { metaKey: true },
    { shiftKey: true },
    { altKey: true },
    { button: 1 },
    { button: 2 },
  ])("保留修饰键与其他鼠标按钮：%o", (options) => {
    click(link("/watch?v=aqz-KE-bpKQ"), options);
    expect(gm.open).not.toHaveBeenCalled();
    expect(native).toHaveBeenCalledOnce();
  });
  it.each([
    "/",
    "/@YouTube",
    "/playlist?list=PLdemo",
    "/watch",
    "/watch?v=",
    "/watch?v=bad%20id",
    "/shorts",
    "/shorts/",
    "/shorts/test/extra",
    "https://example.com/watch?v=aqz-KE-bpKQ",
    "https://www.youtube.com.evil.example/watch?v=test",
    "http://www.youtube.com/watch?v=test",
    "javascript:void(0)",
    "mailto:help@example.com",
  ])("不接管非视频、外部或无效链接：%s", (href) => {
    click(link(href));
    expect(gm.open).not.toHaveBeenCalled();
    expect(native).toHaveBeenCalledOnce();
  });
  it("开关关闭即时恢复原生导航，重新开启无需重装监听器", () => {
    const anchor = link("/watch?v=aqz-KE-bpKQ");
    settings.openVideosInNewTab = false;
    click(anchor);
    expect(gm.open).not.toHaveBeenCalled();
    settings.openVideosInNewTab = true;
    click(anchor);
    expect(gm.open).toHaveBeenCalledOnce();
    expect(native).toHaveBeenCalledOnce();
  });
  it("键盘 Enter 产生的无修饰点击也激活新标签页", () => {
    click(link("/watch?v=aqz-KE-bpKQ"), { detail: 0 });
    expect(gm.open).toHaveBeenCalledOnce();
  });
  it("下载链接和无 href 的锚点保持原样", () => {
    const anchor = link("/watch?v=aqz-KE-bpKQ");
    anchor.setAttribute("download", "");
    click(anchor);
    anchor.removeAttribute("href");
    click(anchor);
    expect(gm.open).not.toHaveBeenCalled();
    expect(native).toHaveBeenCalledTimes(2);
  });
  it.each([
    "<button>menu</button>",
    '<span role="button">later</span>',
    '<span role="menuitem">menu</span>',
    "<input>",
    "<textarea></textarea>",
    "<select></select>",
    '<span contenteditable="true">edit</span>',
  ])("卡片内交互控件不被当成链接：%s", (html) => {
    click(link("/watch?v=aqz-KE-bpKQ", html).firstElementChild!);
    expect(gm.open).not.toHaveBeenCalled();
    expect(native).toHaveBeenCalledOnce();
  });
  it("编辑区域的祖先也不被接管", () => {
    const anchor = link("/watch?v=aqz-KE-bpKQ");
    const editor = document.createElement("div");
    editor.contentEditable = "true";
    editor.setAttribute("contenteditable", "true");
    document.body.append(editor);
    editor.append(anchor);
    click(anchor);
    expect(gm.open).not.toHaveBeenCalled();
  });
  it("SVG 图标与 Shadow DOM 内链接通过 composedPath 正常识别", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const shadow = host.attachShadow({ mode: "open" });
    const anchor = link("/shorts/jNQXAC9IVRw", "<svg><path></path></svg>");
    shadow.append(anchor);
    click(anchor.querySelector("path")!);
    expect(gm.open).toHaveBeenCalledExactlyOnceWith(anchor.href, {
      active: true,
    });
  });
  it("已被取消的点击不重复接管", () => {
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    event.preventDefault();
    link("/watch?v=aqz-KE-bpKQ").dispatchEvent(event);
    expect(gm.open).not.toHaveBeenCalled();
  });
  it("GM API 抛错时允许原生处理，不让点击失效", () => {
    gm.open.mockImplementationOnce(() => {
      throw new Error("permission");
    });
    click(link("/watch?v=aqz-KE-bpKQ"));
    expect(native).toHaveBeenCalledOnce();
    expect(ui.message).toContain("无法在新标签页打开视频");
    expect(navigation.snapshot()).toMatchObject({
      errors: 1,
      opened: 0,
      lastAttempt: { reason: "open-error", error: "Error: permission" },
    });
  });
  it("动态节点和 SPA 导航后仍然生效，不需要重扫链接", () => {
    click(link("/watch?v=aqz-KE-bpKQ"));
    history.pushState({}, "", "/results?search_query=video");
    document.dispatchEvent(new Event("yt-navigate-finish"));
    click(link("/shorts/jNQXAC9IVRw"));
    expect(gm.open).toHaveBeenCalledTimes(2);
  });
  it("Shorts 转换由新页面处理，本页只打开原始链接一次", () => {
    settings.convertShorts = true;
    click(link("/shorts/jNQXAC9IVRw?feature=share"));
    expect(gm.open).toHaveBeenCalledExactlyOnceWith(
      "https://www.youtube.com/shorts/jNQXAC9IVRw?feature=share",
      { active: true },
    );
  });
  it("配置持久化、备份和远程同步沿用 store", () => {
    settings.openVideosInNewTab = false;
    importSettings(exportSettings());
    expect(gm.set).toHaveBeenCalled();
    expect(settings.openVideosInNewTab).toBe(false);
    const writes = gm.set.mock.calls.length;
    gm.remote!(
      "config",
      null,
      { settings: { ...defaults, openVideosInNewTab: true } },
      true,
    );
    click(link("/watch?v=aqz-KE-bpKQ"));
    expect(gm.open).toHaveBeenCalledOnce();
    expect(gm.set.mock.calls.length).toBe(writes);
  });
  it.each(["video", ".html5-video-container", "#inline-preview-player"])(
    "首页悬停预览的真实结构可以导航：%s",
    (selector) => {
      const anchor = link(
        "/watch?v=2YEDO5YZy9w",
        '<div class="ytdVideoPreviewPlayerContainerWrapper"><ytd-player><div id="container"><div id="inline-preview-player" class="html5-video-player"><div class="html5-video-container"><video class="video-stream html5-main-video"></video></div><button aria-label="静音"><span>静音</span></button></div></div></ytd-player></div>',
      );
      anchor.className = "yt-simple-endpoint ytdVideoPreviewMediaContainerLink";
      const pageHandler = vi.fn();
      anchor.addEventListener("click", pageHandler);
      click(anchor.querySelector(selector)!);
      expect(gm.open).toHaveBeenCalledExactlyOnceWith(anchor.href, {
        active: true,
      });
      expect(native).not.toHaveBeenCalled();
      expect(pageHandler).not.toHaveBeenCalled();
      expect(navigation.snapshot()).toMatchObject({
        opened: 1,
        errors: 0,
        lastAttempt: {
          reason: "opened",
          target: selector === "video" ? "VIDEO" : "DIV",
          url: anchor.href,
        },
      });
    },
  );
  it("Shorts 链接内的预览 video 同样在前台打开", () => {
    const anchor = link("/shorts/jNQXAC9IVRw?feature=share", "<video></video>");
    click(anchor.querySelector("video")!);
    expect(gm.open).toHaveBeenCalledExactlyOnceWith(anchor.href, {
      active: true,
    });
  });
  it("真正主播放器的 video 没有导航锚点，保留原生播放暂停", () => {
    const player = document.createElement("div");
    player.id = "movie_player";
    player.innerHTML =
      '<div class="html5-video-container"><video></video></div>';
    document.body.append(player);
    click(player.querySelector("video")!);
    expect(gm.open).not.toHaveBeenCalled();
    expect(native).toHaveBeenCalledOnce();
    expect(navigation.snapshot().lastAttempt?.reason).toBe("player");
  });
  it.each([
    { inner: "<button><span>静音</span></button>", reason: "control" },
    { inner: '<span role="button">稍后观看</span>', reason: "control" },
    { inner: "<input>", reason: "editing" },
  ])("预览中的操作控件仍受保护且记录原因：$reason", ({ inner, reason }) => {
    const anchor = link("/watch?v=2YEDO5YZy9w", inner);
    click(anchor.firstElementChild!);
    expect(gm.open).not.toHaveBeenCalled();
    expect(navigation.snapshot().lastAttempt?.reason).toBe(reason);
  });
  it("诊断记录关闭、修饰键、已取消、下载和无效链接原因，并与内部状态隔离", () => {
    const anchor = link("/watch?v=2YEDO5YZy9w");
    settings.openVideosInNewTab = false;
    click(anchor);
    expect(navigation.snapshot().lastAttempt?.reason).toBe("disabled");
    settings.openVideosInNewTab = true;
    click(anchor, { ctrlKey: true });
    expect(navigation.snapshot().lastAttempt?.reason).toBe("modified-click");
    const cancelled = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
    });
    cancelled.preventDefault();
    anchor.dispatchEvent(cancelled);
    expect(navigation.snapshot().lastAttempt?.reason).toBe("already-handled");
    anchor.download = "video";
    click(anchor);
    expect(navigation.snapshot().lastAttempt?.reason).toBe("download");
    anchor.removeAttribute("download");
    anchor.href = "/playlist?list=test";
    click(anchor);
    const snapshot = navigation.snapshot();
    expect(snapshot).toMatchObject({
      installed: true,
      enabled: true,
      apiAvailable: true,
      clicks: 5,
      lastAttempt: { reason: "not-video" },
    });
    snapshot.lastAttempt!.reason = "opened";
    expect(navigation.snapshot().lastAttempt?.reason).toBe("not-video");
  });
  it("abort 后不再接管点击", () => {
    controller.abort();
    expect(navigation.snapshot().installed).toBe(false);
    const anchor = link("/watch?v=aqz-KE-bpKQ");
    anchor.addEventListener("click", (event) => event.preventDefault());
    click(anchor);
    expect(gm.open).not.toHaveBeenCalled();
  });
});
