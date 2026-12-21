// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
vi.mock("$", () => ({
  unsafeWindow: window,
  GM_getValue: () => ({}),
  GM_setValue: vi.fn(),
  GM_addValueChangeListener: () => 1,
  GM_removeValueChangeListener: vi.fn(),
}));
import { applyQuality, cancelQuality } from "../src/player";
import { settings, ui } from "../src/store";
import { defaults } from "../src/config";
afterEach(() => {
  cancelQuality();
  vi.unstubAllGlobals();
  Object.assign(settings, defaults);
  vi.useRealTimers();
});

function qualityFixture() {
  vi.useFakeTimers();
  document.body.innerHTML =
    '<div id="movie_player" class="html5-video-player"><video></video></div>';
  const p = document.querySelector("#movie_player") as any;
  const v = document.querySelector("video")!;
  p.setPlaybackQualityRange = vi.fn();
  p.setPlaybackQuality = vi.fn();
  return { p, v };
}

it("实际媒体确认后才报告画质成功，后一次请求覆盖前一次", async () => {
  const { p, v } = qualityFixture();
  p.getAvailableQualityLevels = () => ["hd720", "medium"];
  let actual = "hd1080";
  p.getPlaybackQuality = () => actual;
  Object.defineProperty(v, "videoHeight", {
    configurable: true,
    get: () => (actual === "hd720" ? 720 : 1080),
  });
  let ready: number = 1;
  Object.defineProperty(v, "readyState", { get: () => ready });
  const first = applyQuality("medium");
  expect(ui.qualityStatus).toContain("正在");
  const second = applyQuality("hd720");
  actual = "hd720";
  await vi.advanceTimersByTimeAsync(500);
  expect(ui.qualityStatus).toBe("正在切换至 hd720");
  ready = 2;
  await vi.advanceTimersByTimeAsync(500);
  await Promise.all([first, second]);
  expect(ui.qualityStatus).toBe("当前画质：hd720");
  const changes = p.setPlaybackQualityRange.mock.calls.length;
  settings.uiLanguage = "ja";
  expect(ui.qualityStatus).toBe("現在の画質：hd720");
  expect(p.setPlaybackQualityRange).toHaveBeenCalledTimes(changes);
});

it("移动自动画质在列表之前应用，手动选择保留到下一个视频", async () => {
  const { p, v } = qualityFixture();
  const url = new URL("https://m.youtube.com/watch?v=first");
  vi.stubGlobal("location", url);
  settings.qualityEnabled = true;
  settings.quality = "hd1080";
  let formats: string[] = [];
  let videoId = "first";
  p.getVideoData = () => ({ video_id: videoId });
  p.getAvailableQualityLevels = () => formats;
  let actual = "hd1080";
  p.getPlaybackQuality = () => actual;
  Object.defineProperty(v, "readyState", { value: 4 });
  Object.defineProperty(v, "videoHeight", { get: () => actual === "hd1080" ? 1080 : 720 });

  const initial = applyQuality();
  await applyQuality();
  expect(p.setPlaybackQualityRange.mock.calls).toEqual([["hd1080", "hd1080"]]);
  formats = ["hd1080", "hd720"];
  v.dispatchEvent(new Event("loadedmetadata"));
  await vi.advanceTimersByTimeAsync(500);
  await initial;
  await applyQuality();
  expect(p.setPlaybackQualityRange.mock.calls).toEqual([["hd1080", "hd1080"]]);
  expect(p.setPlaybackQuality).not.toHaveBeenCalled();

  actual = "hd720";
  const manual = applyQuality("hd720");
  await applyQuality();
  await vi.advanceTimersByTimeAsync(500);
  await manual;
  url.search = "?v=second";
  const next = applyQuality();
  expect(p.setPlaybackQualityRange.mock.calls).toEqual([["hd1080", "hd1080"], ["hd720", "hd720"]]);
  videoId = "second";
  actual = "hd1080";
  await vi.advanceTimersByTimeAsync(1000);
  await next;
  expect(p.setPlaybackQualityRange.mock.calls).toEqual([["hd1080", "hd1080"], ["hd720", "hd720"], ["hd1080", "hd1080"]]);
  expect(ui.qualityStatus).toBe("当前画质：hd1080");
});

it("取消等待时立即清除画质确认定时器", async () => {
  const { p } = qualityFixture();
  p.getAvailableQualityLevels = () => [];
  const waiting = applyQuality("hd1080");
  expect(vi.getTimerCount()).toBe(1);
  expect(p.setPlaybackQualityRange).toHaveBeenCalledExactlyOnceWith("hd1080");
  cancelQuality();
  await waiting;
  expect(vi.getTimerCount()).toBe(0);
  expect(p.setPlaybackQualityRange).toHaveBeenCalledTimes(1);
});

it.each([
  { available: ["hd1080", "hd720"], chosen: "hd1080" },
  { available: ["hd720", "medium"], chosen: "hd720" },
])("新媒体事件唤醒画质请求，列表就绪后纠正至 $chosen", async ({ available, chosen }) => {
  const { p, v } = qualityFixture();
  vi.stubGlobal("location", new URL("https://www.youtube.com/watch?v=next"));
  settings.qualityEnabled = true;
  settings.quality = "hd1080";
  let loadedId = "previous";
  let ready = 0;
  let formats = ["medium"];
  Object.defineProperty(v, "readyState", { get: () => ready });
  p.getVideoData = () => ({ video_id: loadedId });
  p.getAvailableQualityLevels = () => formats;
  p.getPlaybackQuality = () => "medium";

  const request = applyQuality();
  expect(p.setPlaybackQualityRange).not.toHaveBeenCalled();
  loadedId = "next";
  formats = [];
  v.dispatchEvent(new Event("loadstart"));
  await vi.advanceTimersByTimeAsync(0);
  expect(p.setPlaybackQualityRange).toHaveBeenCalledExactlyOnceWith("hd1080");
  formats = available;
  ready = 1;
  v.dispatchEvent(new Event("loadedmetadata"));
  await vi.advanceTimersByTimeAsync(0);
  expect(p.setPlaybackQualityRange.mock.calls).toEqual([["hd1080"], [chosen]]);
  cancelQuality();
  await request;
});

it("画质列表先就绪时保留一次新媒体就绪后的纠正", async () => {
  const { p, v } = qualityFixture();
  p.getAvailableQualityLevels = () => ["hd1080", "medium"];
  p.getPlaybackQuality = () => "medium";
  let ready = 0;
  Object.defineProperty(v, "readyState", { get: () => ready });
  const request = applyQuality("hd1080");
  expect(p.setPlaybackQualityRange).toHaveBeenCalledExactlyOnceWith("hd1080");
  v.dispatchEvent(new Event("loadstart"));
  await vi.advanceTimersByTimeAsync(0);
  expect(p.setPlaybackQualityRange).toHaveBeenCalledTimes(1);
  ready = 1;
  v.dispatchEvent(new Event("loadedmetadata"));
  await vi.advanceTimersByTimeAsync(1000);
  expect(p.setPlaybackQualityRange.mock.calls).toEqual([["hd1080"], ["hd1080"]]);
  cancelQuality();
  await request;
});

function nativeMenuFixture(expanded = false) {
  const { p } = qualityFixture();
  p.getAvailableQualityLevels = () => ["hd1080", "medium"];
  p.getPlaybackQuality = () => "medium";
  const button = document.createElement("button");
  button.className = "ytp-settings-button";
  button.setAttribute("aria-expanded", String(expanded));
  const click = vi.fn(() => {
    button.setAttribute("aria-expanded", String(button.getAttribute("aria-expanded") === "false"));
  });
  button.addEventListener("click", click);
  p.append(button);
  return { p, button, click };
}

it.each([undefined, "hd1080"])("自动画质超时不会打开原生设置（%s）", async (forcedQuality) => {
  const { click } = nativeMenuFixture();
  settings.qualityEnabled = true;
  settings.quality = "hd1080";
  const request = applyQuality(forcedQuality);
  await vi.advanceTimersByTimeAsync(15000);
  await request;
  expect(click).not.toHaveBeenCalled();
  expect(ui.qualityStatus).toContain("尚未确认");
});

it("手动选档在 API 超时后使用原生菜单", async () => {
  const { p, button, click } = nativeMenuFixture();
  const row = document.createElement("button");
  row.className = "ytp-menuitem";
  row.setAttribute("aria-haspopup", "true");
  row.innerText = "Quality";
  const option = document.createElement("button");
  option.className = "ytp-menuitem";
  option.innerText = "1080p";
  const select = vi.fn();
  option.addEventListener("click", select);
  row.addEventListener("click", () => row.replaceWith(option));
  p.append(row);

  const request = applyQuality("hd1080", "manual");
  await vi.advanceTimersByTimeAsync(5160);
  expect(select).toHaveBeenCalledOnce();
  expect(click).toHaveBeenCalledTimes(2);
  expect(button.getAttribute("aria-expanded")).toBe("false");
  cancelQuality();
  await request;
});

it.each([false, true])("取消手动选档只关闭脚本打开的菜单（原先开放：%s）", async (alreadyOpen) => {
  const { button, click } = nativeMenuFixture(alreadyOpen);
  const request = applyQuality("hd1080", "manual");
  await vi.advanceTimersByTimeAsync(5000);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  cancelQuality();
  await request;
  expect(button.getAttribute("aria-expanded")).toBe(String(alreadyOpen));
  expect(click).toHaveBeenCalledTimes(alreadyOpen ? 0 : 2);
});
