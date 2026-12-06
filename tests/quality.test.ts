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
});

it("移动自动画质等待画质列表并只写入一次，手动选择保留到下一个视频", async () => {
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
  expect(p.setPlaybackQualityRange).not.toHaveBeenCalled();
  formats = ["hd1080", "hd720"];
  await vi.advanceTimersByTimeAsync(1000);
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
  cancelQuality();
  await waiting;
  expect(vi.getTimerCount()).toBe(0);
  expect(p.setPlaybackQualityRange).not.toHaveBeenCalled();
});
