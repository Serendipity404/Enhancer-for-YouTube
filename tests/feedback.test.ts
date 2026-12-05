// @vitest-environment jsdom
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
vi.mock("$", () => ({
  unsafeWindow: window,
  GM_getValue: () => ({}),
  GM_setValue: vi.fn(),
  GM_addValueChangeListener: () => 1,
  GM_removeValueChangeListener: vi.fn(),
}));
import {
  settings,
  ui,
  notify,
  clearNotice,
  disposeStore,
  importSettings,
  exportSettings,
  resetSettings,
} from "../src/store";
import { defaults } from "../src/config";
import { active } from "../src/feedback";

beforeEach(() => {
  vi.useFakeTimers();
  clearNotice();
  Object.assign(settings, defaults);
  Object.assign(ui, {
    pip: false,
    playlistReversed: false,
    loop: false,
    abLoop: false,
  });
});
afterEach(() => {
  clearNotice();
  vi.useRealTimers();
});

describe("显式、轻量的反馈", () => {
  it("不按关键词吞掉错误或未经确认的提示", () => {
    for (const message of [
      "截图失败",
      "无法开启画中画",
      "媒体切换尚未确认",
      "当前页面没有视频",
    ]) {
      notify(message, "error", "toast");
      expect(ui.message).toBe(message);
      expect(ui.messageLevel).toBe("error");
      expect(ui.messagePlace).toBe("toast");
    }
  });
  it("一次性成功就地显示并自动收起", () => {
    notify("截图已交给浏览器下载", "success", "toolbar");
    expect(ui.messagePlace).toBe("toolbar");
    vi.advanceTimersByTime(2500);
    expect(ui.message).toBe("");
  });
  it("相同消息重发也会替换旧计时器，不提前收起", () => {
    notify("无法播放", "error", "toast");
    vi.advanceTimersByTime(4500);
    notify("无法播放", "error", "loop");
    vi.advanceTimersByTime(500);
    expect(ui.message).toBe("无法播放");
    expect(ui.messagePlace).toBe("loop");
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(4500);
    expect(ui.message).toBe("");
  });
  it("手动关闭同时清理计时器", () => {
    notify("无法访问", "error", "settings");
    clearNotice();
    expect(ui.message).toBe("");
    expect(vi.getTimerCount()).toBe(0);
  });
  it("备份导入、恢复默认值均反馈到设置内", () => {
    const text = exportSettings();
    settings.volume = 9;
    importSettings(text);
    expect(ui.message).toBe("配置已导入");
    expect(ui.messagePlace).toBe("settings");
    resetSettings();
    expect(ui.message).toBe("已恢复默认设置");
    expect(ui.messagePlace).toBe("settings");
  });
});

describe("开关状态映射", () => {
  it("播放列表反转、主题、自定义主题和画中画使用真实状态", () => {
    expect(active("reverse")).toBe(false);
    ui.playlistReversed = true;
    expect(active("reverse")).toBe(true);
    settings.themeMode = "enhanced";
    expect(active("theme")).toBe(true);
    expect(active("deep")).toBe(false);
    settings.themeMode = "deep";
    expect(active("theme")).toBe(false);
    expect(active("deep")).toBe(true);
    settings.customCssEnabled = true;
    expect(active("customTheme")).toBe(true);
    ui.pip = true;
    expect(active("pip")).toBe(true);
    ui.abLoop = true;
    expect(active("loop")).toBe(true);
    expect(active("shot")).toBeUndefined();
  });
});

it("释放后清空提示，异步回调不再遗留通知定时器", () => {
  notify("无法执行", "error", "toast");
  disposeStore();
  expect(ui.message).toBe("");
  expect(vi.getTimerCount()).toBe(0);
  notify("迟到的结果", "success", "toolbar");
  expect(ui.message).toBe("");
  expect(vi.getTimerCount()).toBe(0);
});
