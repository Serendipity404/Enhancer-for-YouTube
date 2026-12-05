import { describe, it, expect } from "vitest";
import { defaults, normalize, parseBackup } from "../src/config";
import {
  enhancedPresets,
  deepPresets,
  resolvePalette,
  themeCss,
  themeIsDark,
  customColorDefaults,
} from "../src/themes";

describe("独立网站主题", () => {
  it("预设完整、名称唯一、颜色合法", () => {
    expect(enhancedPresets).toHaveLength(56);
    expect(deepPresets).toHaveLength(18);
    for (const presets of [enhancedPresets, deepPresets]) {
      expect(new Set(presets.map(([name]) => name)).size).toBe(presets.length);
      for (const preset of presets)
        for (const color of preset.slice(1))
          expect(color).toMatch(/^#[\da-f]{6}$/i);
    }
  });
  it.each(enhancedPresets)("增强 %s 使用具名色 %s", (name, color) => {
    const s = { ...defaults, themeMode: "enhanced", enhancedPreset: name };
    expect(resolvePalette(s)?.accent).toBe(color);
    expect(themeCss(s)).toContain(
      `--yt-spec-call-to-action:${color}!important`,
    );
    expect(themeCss(s)).not.toMatch(/filter:|--ye-/);
  });
  it.each(deepPresets)(
    "DeepDark %s 生成完整配色",
    (name, accent, background, surface) => {
      const s = { ...defaults, themeMode: "deep", deepPreset: name };
      expect(resolvePalette(s)).toMatchObject({ accent, background, surface });
      for (const selector of [
        "ytd-masthead",
        "ytd-guide-renderer",
        "ytd-searchbox",
        "ytd-comments",
        "tp-yt-paper-dialog",
        ".ytp-play-progress",
      ])
        expect(themeCss(s)).toContain(selector);
    },
  );
  it("原生与官方深色不注入增强 CSS", () => {
    for (const mode of ["native", "dark"]) {
      expect(resolvePalette({ ...defaults, themeMode: mode })).toBeNull();
      expect(themeCss({ ...defaults, themeMode: mode })).toBe("");
    }
  });
  it("旧字段回退，新的默认使用 Red / Deep Dark", () => {
    expect(normalize({}).enhancedPreset).toBe("Red");
    expect(normalize({}).deepPreset).toBe("Deep Dark");
    const old = normalize({
      themeMode: "enhanced",
      themeHue: 120,
      themeVariant: "midnight",
    });
    expect(old.enhancedPreset).toBe("free");
    expect(resolvePalette(old)).toMatchObject({
      accent: "hsl(120 85% 58%)",
      background: "#0b1020",
    });
    expect(resolvePalette(normalize({ themeMode: "deep" }))?.background).toBe(
      "#000000",
    );
    expect(resolvePalette({ ...old, themeVariant: "dim" })?.background).toBe(
      "#202126",
    );
    expect(resolvePalette({ ...old, themeVariant: "oled" })?.background).toBe(
      "#000000",
    );
  });
  it("自定义七色、明暗判断和非法颜色回退", () => {
    const s = {
      ...defaults,
      themeMode: "custom",
      background: "#ffffff",
      textColor: "#111111",
    };
    expect(themeIsDark(s)).toBe(false);
    expect(themeCss(s)).toContain("color-scheme:light");
    expect(themeIsDark({ ...s, background: "#000000" })).toBe(true);
    expect(resolvePalette({ ...s, background: "bad" })?.background).toBe(
      customColorDefaults.background,
    );
    expect(resolvePalette({ ...defaults, themeMode: "custom" })).toEqual(
      customColorDefaults,
    );
  });
  it("配置拒绝无效预设，备份可往返且不改自定义颜色", () => {
    expect(() => normalize({ enhancedPreset: "missing" }, true)).toThrow();
    expect(() => normalize({ deepPreset: "missing" }, true)).toThrow();
    const settings = normalize({
      ...defaults,
      themeMode: "deep",
      deepPreset: "Discord",
      accent: "#123456",
    });
    expect(parseBackup(JSON.stringify({ version: 1, settings }))).toEqual(
      settings,
    );
    expect(settings.accent).toBe("#123456");
  });
});
