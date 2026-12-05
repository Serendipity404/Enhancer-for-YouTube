// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
vi.mock("$", () => ({
  unsafeWindow: window,
  GM_getValue: () => ({}),
  GM_setValue: vi.fn(),
  GM_addValueChangeListener: () => 1,
  GM_removeValueChangeListener: vi.fn(),
}));
import { applyQuality } from "../src/player";
import { ui } from "../src/store";
afterEach(() => vi.useRealTimers());
it("实际媒体确认后才报告画质成功，后一次请求覆盖前一次", async () => {
  vi.useFakeTimers();
  document.body.innerHTML =
    '<div id="movie_player" class="html5-video-player"><video></video></div>';
  const p = document.querySelector("#movie_player") as any,
    v = document.querySelector("video")!;
  p.getAvailableQualityLevels = () => ["hd720", "medium"];
  p.setPlaybackQualityRange = vi.fn();
  p.setPlaybackQuality = vi.fn();
  let actual = "hd1080";
  p.getPlaybackQuality = () => actual;
  Object.defineProperty(v, "videoHeight", {
    configurable: true,
    get: () => (actual === "hd720" ? 720 : 1080),
  });
  const first = applyQuality("medium");
  expect(ui.qualityStatus).toContain("正在");
  const second = applyQuality("hd720");
  actual = "hd720";
  await vi.advanceTimersByTimeAsync(500);
  await Promise.all([first, second]);
  expect(ui.qualityStatus).toBe("当前画质：hd720");
});
