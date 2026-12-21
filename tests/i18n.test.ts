// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fields, commands, normalize, parseBackup } from "../src/config";
import { label, locale, messages, t } from "../src/i18n";
import { followYouTube, languagePreference, resolveLocale } from "../src/i18n/locale";
import { cardSpecs, commandHint, fieldHints, navigationGroups, optionLabel, tabMeta } from "../src/ui-meta";

let stop: (() => void) | undefined;
afterEach(() => {
  stop?.();
  stop = undefined;
  document.documentElement.removeAttribute("lang");
  history.replaceState({}, "", "/");
  languagePreference.value = "auto";
  vi.unstubAllGlobals();
});

describe("脚本界面语言", () => {
  it.each([
    ["en-GB", "en"], ["EN_us", "en"], ["ja-JP", "ja"],
    ["zh", "zh-Hans"], ["zh-CN", "zh-Hans"], ["zh-SG", "zh-Hans"],
    ["zh-TW", "zh-Hant"], ["zh_HK", "zh-Hant"], ["zh-MO", "zh-Hant"],
    ["zh-Hant-CN", "zh-Hant"], ["zh-Hans-TW", "zh-Hans"],
    ["fr-FR", "zh-Hans"], ["", "zh-Hans"], ["en-?", "zh-Hans"],
  ])("解析 YouTube 语言 %s 为 %s", (tag, expected) => {
    expect(resolveLocale(tag)).toBe(expected);
  });

  it("从网址和延迟加载的配置识别语言，优先页面语言，手动选择不受导航影响", async () => {
    history.replaceState({}, "", "/watch?hl=ja");
    stop = followYouTube(window);
    expect(locale.value).toBe("ja");
    const config: Record<string, unknown> = { INNERTUBE_CONTEXT: { client: { hl: "zh-HK" } } };
    vi.stubGlobal("ytcfg", { get: (key: string) => config[key] });
    document.dispatchEvent(new Event("DOMContentLoaded"));
    expect(locale.value).toBe("zh-Hant");
    config.HL = "en";
    document.dispatchEvent(new Event("yt-navigate-finish"));
    expect(locale.value).toBe("en");
    document.documentElement.lang = "fr";
    await Promise.resolve();
    expect(locale.value).toBe("zh-Hans");
    languagePreference.value = "ja";
    document.documentElement.lang = "zh-TW";
    await Promise.resolve();
    expect(locale.value).toBe("ja");
    languagePreference.value = "auto";
    expect(locale.value).toBe("zh-Hant");
    stop();
    document.documentElement.lang = "en";
    document.dispatchEvent(new Event("yt-page-data-updated"));
    await Promise.resolve();
    expect(locale.value).toBe("zh-Hant");
  });

  it("旧备份保持自动识别，手动选择可还原，非法设置用当前语言提示", () => {
    const old = { subLanguage: "ja", subTarget: "en", subMode: "自定义" };
    const backup = (settings: object) => JSON.stringify({ version: 1, settings });
    expect(parseBackup(backup(old))).toMatchObject({ ...old, uiLanguage: "auto" });
    const next = { ...old, uiLanguage: "zh-Hant" };
    expect(parseBackup(backup(next))).toMatchObject(next);
    expect(normalize({ uiLanguage: "other" }).uiLanguage).toBe("auto");
    languagePreference.value = "en";
    expect(() => parseBackup(backup({ uiLanguage: "other" }))).toThrow("Invalid setting: Interface language");
    expect(() => parseBackup("{")).toThrow("The backup contains invalid JSON");
  });

  it("所有译文均非空并保留原文的参数", () => {
    const params = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const [key, translations] of Object.entries(messages)) {
      expect(translations, key).toHaveLength(3);
      for (const text of translations) {
        expect(text.trim(), key).not.toBe("");
        expect(params(text), key).toEqual(params(key));
      }
    }
    languagePreference.value = "ja";
    expect(t("已加载 {count} 段。", { count: 3 })).toBe("3 件の字幕を読み込みました。");
    expect(t("截图失败：{error}", { error: "{error}$&" })).toContain("{error}$&");
  });

  it("导航、字段、选项和工具栏的动态标签都能翻译，原始值保持不变", () => {
    languagePreference.value = "en";
    const labels = [
      ...navigationGroups.flatMap((nav) => [nav.title, ...nav.tabs]),
      ...Object.values(tabMeta).map((item) => item.description),
      ...Object.values(cardSpecs).flat().map((item) => item.title),
      ...Object.values(fieldHints),
      ...fields.flatMap((field) => [field.label, field.hint || ""]),
    ];
    for (const key of labels) expect(label(key), key).not.toMatch(/\p{Script=Han}/u);
    for (const key of Object.keys(commands)) expect(commandHint(key), key).not.toMatch(/\p{Script=Han}/u);
    for (const field of fields) {
      for (const opt of field.options ?? []) {
        expect(optionLabel(field.key, opt), field.key).not.toMatch(/\p{Script=Han}/u);
      }
    }
    expect(optionLabel("subTarget", "ja")).toBe("Japanese");
    languagePreference.value = "zh-Hant";
    expect(optionLabel("subTarget", "ja")).toContain("日文");
    expect(optionLabel("subMode", "自定义")).toBe("自訂");
    expect(label("hd1080")).toBe("hd1080");
  });
});
