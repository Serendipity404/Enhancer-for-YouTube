// @vitest-environment jsdom
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { createApp, nextTick, type App as VueApp } from "vue";
import { GM_setValue } from "$";
vi.mock("$", () => ({
  unsafeWindow: window,
  GM_getValue: () => ({}),
  GM_setValue: vi.fn(),
  GM_addValueChangeListener: () => 1,
  GM_removeValueChangeListener: vi.fn(),
}));
vi.mock("../src/runtime", async () => {
  const { shallowRef } = await import("vue");
  return { toolbarTarget: shallowRef(null) };
});
import App from "../src/App.vue";
import { toolbarTarget } from "../src/runtime";
import { defaults, groups } from "../src/config";
import { settings, ui, statusText, notify, clearNotice } from "../src/store";
import {subtitles} from '../src/subtitles'
import {action} from '../src/actions'
import * as actions from '../src/actions'
let app: VueApp, root: ShadowRoot, toolbar: ShadowRoot;
let v: HTMLVideoElement, p: any;
function button(key: string) {
  return toolbar.querySelector<HTMLButtonElement>(`[data-action="${key}"]`)!;
}
async function flush() {
  await nextTick();
  await Promise.resolve();
  await nextTick();
}

beforeEach(() => {
  vi.useFakeTimers();
  clearNotice();
  Object.assign(settings, defaults, {
    controls:
      "comments,flip,speed,shot,pip,reverse,theme,deep,customTheme,loop",
  });
  Object.assign(ui, {
    open: false,
    loopOpen: false,
    abLoop: false,
    loop: false,
    speed: 1,
    pip: false,
    playlistReversed: false,
    tab: "音量与倍速",
  });
  document.body.innerHTML =
    '<div id="movie_player" class="html5-video-player"><video></video></div>';
  p = document.querySelector("#movie_player");
  v = document.querySelector("video")!;
  for (const kind of ["root", "toolbar"]) {
    const host = document.createElement("div");
    document.body.append(host);
    const shadow = host.attachShadow({ mode: "open" });
    const mount = document.createElement("div");
    shadow.append(mount);
    if (kind === "root") root = shadow;
    else {
      toolbar = shadow;
      toolbarTarget.value = mount;
    }
  }
  app = createApp(App);
  app.mount(root.firstElementChild!);
});
afterEach(() => {
  if (root.firstElementChild?.hasChildNodes()) app.unmount();
  toolbarTarget.value = null;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("界面与操作反馈", () => {
  it("切换四种界面语言即时更新字幕、工具栏和无障碍名称，保留页面与字幕偏好", async () => {
    const old = { ...subtitles };
    try {
      Object.assign(ui, { tab: "字幕", open: true });
      Object.assign(settings, { subMode: "自定义", subTarget: "ja", subLanguage: "en" });
      Object.assign(subtitles, { mode: "原生 CC", status: "", loadedCount: 7 });
      await flush();
      const picker = root.querySelector<HTMLSelectElement>('[data-setting="uiLanguage"]')!;
      expect(picker.value).toBe("auto");
      expect([...picker.options].map((item) => item.text)).toEqual([
        "跟随 YouTube", "English", "简体中文", "繁體中文", "日本語",
      ]);
      for (const [code, title, mode, shot, count] of [
        ["en", "Interface language", "Custom", "Take screenshot", "Subtitles loaded: 7."],
        ["ja", "表示言語", "カスタム", "スクリーンショットを撮る", "7 件の字幕を読み込みました。"],
        ["zh-Hant", "介面語言", "自訂", "擷取畫面", "已載入 7 段。"],
        ["zh-Hans", "界面语言", "自定义", "截图", "已加载 7 段。"],
      ]) {
        picker.value = code;
        picker.dispatchEvent(new Event("change"));
        await flush();
        expect(ui.tab).toBe("字幕");
        expect(picker.getAttribute("aria-label")).toBe(title);
        expect(root.querySelector("#ye-subMode option:checked")?.textContent).toBe(mode);
        expect(root.querySelector('.subtitle-panel [role="status"]')?.textContent).toContain(count);
        expect(button("shot").getAttribute("aria-label")).toBe(shot);
        expect(settings).toMatchObject({ uiLanguage: code, subMode: "自定义", subLanguage: "en", subTarget: "ja" });
        expect(GM_setValue).toHaveBeenLastCalledWith("config", expect.objectContaining({
          settings: expect.objectContaining({ uiLanguage: code }),
        }));
      }
    } finally {
      Object.assign(subtitles, old);
    }
  });
  it("切换语言后操作提示使用新语言", async () => {
    v.remove();
    settings.uiLanguage = "en";
    await action("speed");
    expect(ui.message).toBe("No video on this page");
    settings.uiLanguage = "ja";
    expect(ui.message).toBe("");
    await action("speed");
    expect(ui.message).toBe("このページに動画はありません");
  });
  it("字幕预览响应拖动，应用预设及重置不更改播放选项", async () => {
    Object.assign(ui, { tab: "字幕", open: true });
    settings.subDual = true;
    await flush();
    const slider = root
      .querySelector<HTMLInputElement>("#ye-subASize")!
      .closest(".range-controls")!
      .querySelector("input")!;
    slider.value = "37";
    slider.dispatchEvent(new Event("input"));
    await flush();
    expect(
      root.querySelector<HTMLElement>(".subtitle-preview span")!.style.fontSize,
    ).toBe("37px");
    expect(settings.subASize).toBe(defaults.subASize);
    slider.dispatchEvent(new Event("change"));
    await flush();
    expect(settings.subASize).toBe(37);
    const click = (text: string) =>
      [...root.querySelectorAll("button")]
        .find((b) => b.textContent.trim() === text)!
        .click();
    click("白字黑边");
    expect(settings.subAStroke).toBe(1.5);
    click("重置字幕样式");
    expect(settings.subDual).toBe(true);
    expect(settings.subAStroke).toBe(0);
  });
  it("搜索并按偏移跳转，默认下载使用未偏移时间", async () => {
    const save = vi.spyOn(actions, "download").mockImplementation(() => {});
    const old = { ...subtitles };
    p.getVideoData = () => ({ video_id: "fixture" });
    const a = [
      { start: 500, end: 2000, text: "one" },
      { start: 3000, end: 4000, text: "two" },
    ];
    try {
      Object.assign(subtitles, {
        id: "fixture",
        a,
        rows: a.map((c) => ({ ...c, second: "" })),
        offset: 200,
      });
      Object.assign(ui, { tab: "字幕", open: true });
      await flush();
      const search = root.querySelector<HTMLInputElement>(
        '[aria-label="搜索字幕"]',
      )!;
      search.value = "two";
      search.dispatchEvent(new Event("input"));
      await flush();
      expect(root.querySelectorAll(".subtitle-list button")).toHaveLength(1);
      root.querySelector<HTMLButtonElement>(".subtitle-list button")!.click();
      expect(v.currentTime).toBe(3.2);
      const download = [...root.querySelectorAll("button")].find(
        (b) => b.textContent.trim() === "下载 SRT",
      )!;
      download.click();
      expect(save).toHaveBeenCalledWith(
        expect.stringContaining("00:00:03,000"),
        "fixture-原文.srt",
      );
      root
        .querySelector<HTMLInputElement>(
          ".subtitle-actions select + label input",
        )!
        .click();
      await flush();
      download.click();
      expect(save).toHaveBeenLastCalledWith(
        expect.stringContaining("00:00:03,200"),
        "fixture-原文.srt",
      );
    } finally {
      Object.assign(subtitles, old);
    }
  });
  it("纯图标工具栏保持用户顺序、中文可访问名称和 SVG", async () => {
    const order = ["settings", "speed", "flip", "comments", "loop"];
    settings.controls = order.join(",");
    await flush();
    const buttons = [
      ...toolbar.querySelectorAll<HTMLButtonElement>("[data-action]"),
    ];
    expect(buttons.map((b) => b.dataset.action)).toEqual(order);
    for (const b of buttons) {
      expect(b.textContent?.trim()).toBe("");
      expect(b.getAttribute("aria-label")).toBeTruthy();
      expect(b.querySelector("svg path")).not.toBeNull();
    }
  });
  it.each(groups.map((group) => [group.title, group] as const))(
    "卡片页面 %s 不漏项、不重复且保留输入类型",
    async (_title, group) => {
      ui.tab = group.title;
      ui.open = true;
      await flush();
      const seen = new Set<string>();
      const collect = () => {
        const keys = [
          ...root.querySelectorAll<HTMLElement>(".content [data-setting]"),
        ].map((f) => f.dataset.setting!);
        expect(new Set(keys).size).toBe(keys.length);
        keys.forEach((key) => seen.add(key));
      };
      collect();
      if (group.title === "主题") {
        for (const mode of ["enhanced", "deep", "custom"]) {
          Object.assign(settings, {
            themeMode: mode,
            enhancedPreset: "free",
            deepPreset: "legacy-oled",
            customCssEnabled: true,
          });
          await flush();
          collect();
        }
      }
      expect([...seen].sort()).toEqual(group.fields.map((f) => f.key).sort());
      expect(root.querySelectorAll(".settings-card").length).toBeGreaterThan(0);
      expect(
        root.querySelector('.tabs [aria-current="page"]')?.textContent,
      ).toContain(group.title);
    },
  );
  it("网站主题按模式显示选项，预览和重置不影响其他配置", async () => {
    Object.assign(ui, { tab: "主题", open: true });
    await flush();
    expect(root.querySelector('[data-setting="enhancedPreset"]')).toBeNull();
    expect(root.querySelector('[data-setting="accent"]')).toBeNull();
    settings.themeMode = "enhanced";
    await flush();
    const select = root.querySelector<HTMLSelectElement>(
      '[data-setting="enhancedPreset"]',
    )!;
    expect(select.options).toHaveLength(57);
    expect(select.value).toBe("Red");
    select.value = "Aqua";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await flush();
    expect(settings.enhancedPreset).toBe("Aqua");
    expect(
      root.querySelector<HTMLElement>(".site-theme-preview")?.style
        .backgroundColor,
    ).toBe("rgb(17, 17, 17)");
    settings.themeMode = "deep";
    await flush();
    expect(
      root.querySelector<HTMLSelectElement>('[data-setting="deepPreset"]')!
        .options,
    ).toHaveLength(19);
    Object.assign(settings, {
      themeMode: "custom",
      accent: "#123456",
      speed: 1.5,
      theme: "body{}",
      customCssEnabled: true,
    });
    await flush();
    root
      .querySelector<HTMLButtonElement>('[data-action="reset-theme-colors"]')!
      .click();
    await flush();
    expect(settings.accent).toBe(defaults.accent);
    expect(settings.speed).toBe(1.5);
    expect(settings.theme).toBe("body{}");
    expect(settings.enhancedPreset).toBe("Aqua");
    expect(root.querySelector('[data-setting="theme"]')).not.toBeNull();
    settings.customCssEnabled = false;
    await flush();
    expect(root.querySelector('[data-setting="theme"]')).toBeNull();
  });
  it("开关保留原生输入、关联名称与其他设置值", async () => {
    ui.open = true;
    await flush();
    const input = root.querySelector<HTMLInputElement>(
      '[data-setting="volumeEnabled"]',
    )!;
    const original = { ...settings };
    input.click();
    await flush();
    expect(input.type).toBe("checkbox");
    expect(input.getAttribute("role")).toBe("switch");
    expect(root.querySelector(`label[for="${input.id}"]`)).not.toBeNull();
    expect(settings.volumeEnabled).toBe(!original.volumeEnabled);
    for (const key of Object.keys(original).filter(
      (k) => k !== "volumeEnabled",
    ))
      expect(settings[key]).toEqual(original[key]);
  });
  it("拖动默认音量实时显示草稿，松手才保存一次", async () => {
    ui.open = true;
    await flush();
    const range = root.querySelector<HTMLInputElement>(
      '[aria-label="默认音量滑条"]',
    )!;
    const number = root.querySelector<HTMLInputElement>(
      '[data-setting="volume"]',
    )!;
    const original = settings.volume;
    vi.mocked(GM_setValue).mockClear();
    for (const value of [30, 65, 0, 100]) {
      range.value = String(value);
      range.dispatchEvent(new Event("input", { bubbles: true }));
      await flush();
      expect(number.value).toBe(String(value));
      expect(range.style.getPropertyValue("--range-fill")).toBe(`${value}%`);
      expect(settings.volume).toBe(original);
      expect(GM_setValue).not.toHaveBeenCalled();
    }
    range.dispatchEvent(new Event("change", { bubbles: true }));
    await flush();
    expect(settings.volume).toBe(100);
    expect(number.value).toBe("100");
    expect(GM_setValue).toHaveBeenCalledExactlyOnceWith(
      "config",
      expect.objectContaining({
        version: 1,
        settings: expect.objectContaining({ volume: 100 }),
      }),
    );
    expect(root.querySelector(".toast")).toBeNull();
  });
  it("滑条与数值框共享校验和持久化字段", async () => {
    ui.open = true;
    await flush();
    const range = root.querySelector<HTMLInputElement>(
      '[aria-label="默认音量滑条"]',
    )!;
    range.value = "65";
    range.dispatchEvent(new Event("change", { bubbles: true }));
    await flush();
    const input = root.querySelector<HTMLInputElement>(
      '[data-setting="volume"]',
    )!;
    expect(settings.volume).toBe(65);
    expect(input.value).toBe("65");
    input.value = "101";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await flush();
    expect(settings.volume).toBe(65);
    expect(input.value).toBe("65");
    expect(root.querySelector('[role="alert"]')?.textContent).toBe("配置项无效：默认音量 (%)");
    settings.uiLanguage = "ja";
    await flush();
    expect(root.querySelector('[role="alert"]')).toBeNull();
    input.value = "101";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await flush();
    expect(root.querySelector('[role="alert"]')?.textContent).toBe("設定が無効です：既定の音量 (%)");
  });
  it("枚举显示中文但保存原始值", async () => {
    ui.open = true;
    ui.tab = "工具栏";
    await flush();
    const select = root.querySelector<HTMLSelectElement>(
      '[data-setting="toolbarPlace"]',
    )!;
    expect(select.querySelector('option[value="inside"]')?.textContent).toBe(
      "播放器内",
    );
    select.value = "inside";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await flush();
    expect(settings.toolbarPlace).toBe("inside");
  });
  it("倍速菜单立即应用预设并同步当前值，不出现成功浮层", async () => {
    const trigger = toolbar.querySelector<HTMLButtonElement>(".speed-trigger")!;
    trigger.click();
    await flush();
    expect(
      toolbar.querySelector('[aria-checked="true"]')?.textContent?.trim(),
    ).toBe("1×");
    const preset = [
      ...toolbar.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'),
    ].find((option) => option.textContent?.trim() === "1.5×")!;
    preset.click();
    await flush();
    expect(settings.speed).toBe(1.5);
    expect(ui.speed).toBe(1.5);
    expect(
      trigger.querySelector('[data-testid="current-speed"]')?.textContent,
    ).toBe("1.50×");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(toolbar.activeElement).toBe(trigger);
    expect(root.querySelector(".toast")).toBeNull();
  });
  it("倍速菜单支持方向键、Escape 和非预设倍速", async () => {
    const trigger = toolbar.querySelector<HTMLButtonElement>(".speed-trigger")!;
    const press = (key: string) =>
      toolbar.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, composed: true }),
      );
    ui.speed = 1.13;
    await flush();
    expect(trigger.textContent).toContain("1.13×");
    trigger.focus();
    press("ArrowDown");
    await flush();
    const options = [...toolbar.querySelectorAll('[role="menuitemradio"]')];
    expect(options).toHaveLength(String(settings.speeds).split(",").length);
    expect(toolbar.querySelector('[aria-checked="true"]')).toBeNull();
    await vi.waitFor(() => expect(toolbar.activeElement).toBe(options[0]));
    press("ArrowUp");
    expect(toolbar.activeElement).toBe(options.at(-1));
    press("ArrowDown");
    expect(toolbar.activeElement).toBe(options[0]);
    press("Escape");
    await flush();
    expect(toolbar.querySelector('[role="menu"]')).toBeNull();
    expect(toolbar.activeElement).toBe(trigger);
    expect(ui.speed).toBe(1.13);
  });
  it("跨 Shadow DOM 点击关闭倍速菜单并让出焦点", async () => {
    const trigger = toolbar.querySelector<HTMLButtonElement>(".speed-trigger")!;
    const pointerDown = (element: Element) =>
      element.dispatchEvent(
        new MouseEvent("pointerdown", { bubbles: true, composed: true }),
      );
    trigger.click();
    await flush();
    pointerDown(toolbar.querySelector('[role="menuitemradio"]')!);
    await flush();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const outside = button("flip");
    pointerDown(outside);
    outside.focus();
    await flush();
    expect(toolbar.querySelector('[role="menu"]')).toBeNull();
    expect(toolbar.activeElement).toBe(outside);
  });
  it("悬停和键盘聚焦显示中文提示，离开、滚动和 Escape 清理", async () => {
    button("speed").dispatchEvent(new MouseEvent("mouseenter"));
    await vi.advanceTimersByTimeAsync(160);
    await flush();
    expect(root.querySelector('[role="tooltip"]')?.textContent).toContain(
      "右键恢复 1 倍",
    );
    button("speed").dispatchEvent(new MouseEvent("mouseleave"));
    await flush();
    expect(root.querySelector('[role="tooltip"]')).toBeNull();
    button("speed").focus();
    await vi.advanceTimersByTimeAsync(160);
    await flush();
    expect(root.querySelector('[role="tooltip"]')).not.toBeNull();
    window.dispatchEvent(new Event("scroll"));
    await flush();
    expect(root.querySelector('[role="tooltip"]')).toBeNull();
    button("flip").focus();
    await vi.advanceTimersByTimeAsync(160);
    await flush();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await flush();
    expect(root.querySelector('[role="tooltip"]')).toBeNull();
  });
  it("切换分类关闭提示并保留高级 JSON 和快捷键录入", async () => {
    ui.open = true;
    ui.tab = "脚本与快捷键";
    await flush();
    const details = root.querySelector<HTMLDetailsElement>("details")!;
    expect(details.open).toBe(false);
    expect(details.querySelector('[data-setting="shortcuts"]')).not.toBeNull();
    const input = root.querySelector<HTMLInputElement>("#key-shot")!;
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        code: "KeyP",
        key: "p",
        altKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    await flush();
    expect(JSON.parse(String(settings.shortcuts)).shot).toBe("Alt+KeyP");
    details.open = true;
    expect(
      details.querySelector<HTMLTextAreaElement>("textarea")?.value,
    ).toContain("Alt+KeyP");
  });
  it("外观与布局提供默认关闭且即时保存的前台新标签页开关", async () => {
    ui.open = true;
    ui.tab = "外观与布局";
    await flush();
    const checkbox = root.querySelector<HTMLInputElement>(
      '[data-setting="openVideosInNewTab"]',
    )!;
    expect(checkbox.checked).toBe(false);
    checkbox.click();
    await flush();
    expect(settings.openVideosInNewTab).toBe(true);
    expect(checkbox.checked).toBe(true);
    expect(ui.message).toBe("");
  });
  it("没有右下角入口，通过共享打开状态访问设置并支持 Esc", async () => {
    expect(root.querySelector(".launcher")).toBeNull();
    expect(root.querySelector(".panel")).toBeNull();
    ui.open = true;
    await flush();
    const panel = root.querySelector(".panel")!;
    expect(panel.getAttribute("aria-modal")).toBe("true");
    expect(root.activeElement).toBe(
      root.querySelector('[data-testid="close-settings"]'),
    );
    panel.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await flush();
    expect(ui.open).toBe(false);
  });
  it("设置内 Tab 循环，关闭后回到原工具栏焦点", async () => {
    button("comments").focus();
    ui.open = true;
    await flush();
    const close = root.querySelector<HTMLButtonElement>(
      '[data-testid="close-settings"]',
    )!;
    const first = root.querySelector<HTMLSelectElement>('.language-picker')!;
    const done = root.querySelector<HTMLButtonElement>(".footer > button")!;
    first.focus();
    first.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Tab",
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(root.activeElement).toBe(done);
    done.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Tab",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(root.activeElement).toBe(first);
    close.click();
    await flush();
    expect(toolbar.activeElement).toBe(button("comments"));
  });
  it("无视频时不默默失败，弹出窗口被拦截时给出轻量错误", async () => {
    v.remove();
    await action("speed");
    await flush();
    expect(root.querySelector(".toast")?.textContent).toContain(
      "当前页面没有视频",
    );
    p.getVideoData = () => ({ video_id: "test" });
    p.append(v);
    vi.spyOn(window, "open").mockReturnValue(null);
    await action("popup");
    await flush();
    expect(root.querySelector(".toast")?.textContent).toContain(
      "弹出窗口被浏览器拦截",
    );
  });
  it("开关只更新按钮高亮与 aria-pressed，不弹通知", async () => {
    button("comments").click();
    await flush();
    expect(button("comments").getAttribute("aria-pressed")).toBe("true");
    expect(button("comments").classList.contains("active")).toBe(true);
    expect(ui.message).toBe("");
    expect(root.querySelector(".toast")).toBeNull();
    button("comments").click();
    await flush();
    expect(button("comments").getAttribute("aria-pressed")).toBe("false");
  });
  it("倍速同步显示数值，保留滚轮和右键恢复", async () => {
    settings.speed = 1.25;
    button("speed").click();
    await flush();
    expect(button("speed").textContent?.trim()).toBe("");
    expect(
      toolbar.querySelector('[data-testid="current-speed"]')?.textContent,
    ).toBe("1.25×");
    expect(button("speed").getAttribute("aria-label")).toContain("1.25");
    button("speed").dispatchEvent(
      new WheelEvent("wheel", { deltaY: -1, cancelable: true }),
    );
    await flush();
    expect(ui.speed).toBeCloseTo(1.27);
    button("speed").dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
    );
    await flush();
    expect(ui.speed).toBe(1);
    expect(ui.message).toBe("");
  });
  it("反转与主题按钮保持准确的开关状态", async () => {
    p.getPlaylist = () => ["a", "b"];
    p.getPlaylistIndex = () => 0;
    p.loadPlaylist = vi.fn();
    button("reverse").click();
    button("theme").click();
    await flush();
    expect(button("reverse").getAttribute("aria-pressed")).toBe("true");
    expect(button("theme").getAttribute("aria-pressed")).toBe("true");
    expect(ui.message).toBe("");
  });
  it("截图完成前不报告成功，真实生成 blob 后仅就地反馈", async () => {
    Object.defineProperty(v, "videoWidth", { configurable: true, value: 640 });
    Object.defineProperty(v, "videoHeight", { configurable: true, value: 360 });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as any);
    let finish!: BlobCallback;
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
      function (callback) {
        finish = callback;
      },
    );
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:test"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    button("shot").click();
    await flush();
    expect(ui.message).toBe("");
    finish(new Blob(["image"], { type: "image/png" }));
    await flush();
    expect(toolbar.querySelector(".inline-feedback")?.textContent).toContain(
      "交给浏览器下载",
    );
    expect(root.querySelector(".toast")).toBeNull();
    vi.advanceTimersByTime(2500);
    await flush();
    expect(ui.message).toBe("");
  });
  it("截图失败提示可见，可手动关闭，不抢焦点", async () => {
    button("shot").focus();
    button("shot").click();
    await flush();
    expect(root.querySelector(".toast")?.textContent).toContain("截图失败");
    expect(toolbar.activeElement).toBe(button("shot"));
    root.querySelector<HTMLButtonElement>('[aria-label="关闭提示"]')!.click();
    await flush();
    expect(root.querySelector(".toast")).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("画中画权限失败不误显示开启", async () => {
    Object.defineProperty(v, "requestPictureInPicture", {
      configurable: true,
      value: vi.fn().mockRejectedValue(new Error("permission")),
    });
    await action("pip");
    await flush();
    expect(button("pip").getAttribute("aria-pressed")).toBe("false");
    expect(root.querySelector(".toast")?.textContent).toContain(
      "无法开启画中画",
    );
  });
  it("循环非法范围仅在功能面板显示，不启动循环", async () => {
    ui.loopOpen = true;
    ui.loopStart = 10;
    ui.loopEnd = 5;
    await flush();
    const start = [
      ...root.querySelectorAll<HTMLButtonElement>(".loop button"),
    ].find((b) => b.textContent?.includes("开始区间"))!;
    start.click();
    await flush();
    expect(ui.abLoop).toBe(false);
    expect(root.querySelector(".loop .inline-feedback")?.textContent).toContain(
      "终点必须大于起点",
    );
    expect(root.querySelector(".toast")).toBeNull();
    ui.loopEnd = 15;
    start.click();
    await flush();
    expect(ui.abLoop).toBe(true);
    expect(v.currentTime).toBe(10);
    expect(ui.message).toBe("");
  });
  it("设置成功提示只在设置内显示，关闭后清理", async () => {
    ui.open = true;
    await flush();
    notify("配置已导入", "success", "settings");
    await flush();
    expect(root.querySelector(".footer .inline-feedback")?.textContent).toBe(
      "配置已导入",
    );
    expect(root.querySelector(".toast")).toBeNull();
    ui.open = false;
    await flush();
    expect(ui.message).toBe("");
  });
  it("弹幕三卡设置、状态和重试入口复用现有设置保存", async () => {
    ui.open = true;
    ui.tab = "评论弹幕";
    statusText.danmaku = () => "原生聊天 · 已连接直播";
    await flush();
    expect(root.querySelectorAll(".settings-card")).toHaveLength(3);
    expect(root.textContent).toContain("原生聊天 · 已连接直播");
    const retry = [...root.querySelectorAll<HTMLButtonElement>("button")].find(
      (b) => b.textContent?.includes("重新读取弹幕来源"),
    )!;
    expect(retry.disabled).toBe(true);
    const toggle = root.querySelector<HTMLInputElement>(
      '[data-setting="danmakuEnabled"]',
    )!;
    toggle.checked = true;
    toggle.dispatchEvent(new Event("change", { bubbles: true }));
    await flush();
    expect(settings.danmakuEnabled).toBe(true);
    const before = ui.danmakuRetry;
    retry.click();
    expect(ui.danmakuRetry).toBe(before + 1);
    const font = root.querySelector<HTMLInputElement>(
      'input[type="range"][aria-label="字号滑条"]',
    )!;
    font.value = "30";
    font.dispatchEvent(new Event("input", { bubbles: true }));
    await flush();
    expect(settings.danmakuFontSize).toBe(22);
    font.dispatchEvent(new Event("change", { bubbles: true }));
    await flush();
    expect(settings.danmakuFontSize).toBe(30);
  });
  it("卸载界面清理通知定时器", async () => {
    notify("无法播放", "error", "toast");
    await flush();
    app.unmount();
    expect(ui.message).toBe("");
    expect(vi.getTimerCount()).toBe(0);
  });
});
