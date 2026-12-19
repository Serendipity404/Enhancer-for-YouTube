import { describe, it, expect } from "vitest";
import { groups, commands } from "../src/config";
import { icons } from "../src/icons";
import {
  cardSpecs,
  cardsFor,
  commandIcons,
  commandHint,
  navigationGroups,
  tabMeta,
  optionLabel,
} from "../src/ui-meta";

describe("卡片展示元数据完整性", () => {
  it("字幕语言选择使用中文名称并区分简繁", () => {
    expect(optionLabel("subTarget", "zh-Hans")).toContain("简体");
    expect(optionLabel("subLanguage", "zh-Hant")).toContain("繁体");
    expect(optionLabel("subLanguage", "跟随 YouTube")).toBe("跟随 YouTube");
  });
  it.each(groups.map((group) => [group.title, group] as const))(
    "%s 的字段完整且不重复",
    (_title, group) => {
      const assigned = cardSpecs[group.title].flatMap(
        (section) => section.keys,
      );
      expect(new Set(assigned).size).toBe(assigned.length);
      expect([...assigned].sort()).toEqual(
        group.fields.map((f) => f.key).sort(),
      );
      expect(
        cardsFor(group.title, group.fields)
          .flatMap((section) => section.fields)
          .map((f) => f.key)
          .sort(),
      ).toEqual(group.fields.map((f) => f.key).sort());
    },
  );
  it("新增未映射字段回退到其他设置卡片，不会静默丢失", () => {
    const f = {
      key: "future",
      label: "未来字段",
      type: "check" as const,
      value: false,
    };
    expect(cardsFor("音量与倍速", [f]).at(-1)?.fields).toEqual([f]);
  });
  it("所有命令都有真实本地图标和中文提示", () => {
    expect(Object.keys(commandIcons).sort()).toEqual(
      Object.keys(commands).sort(),
    );
    for (const key of Object.keys(commands)) {
      expect(icons[commandIcons[key]]?.length).toBeGreaterThan(0);
      expect(commandHint(key)).toContain(commands[key]);
    }
  });
  it("导航包含所有分类，且图标存在", () => {
    const tabs = navigationGroups.flatMap((group) => group.tabs);
    expect(new Set(tabs).size).toBe(tabs.length);
    expect([...tabs].sort()).toEqual(
      [...groups.map((group) => group.title), "备份与诊断"].sort(),
    );
    for (const tab of tabs) expect(icons[tabMeta[tab].icon]).toBeDefined();
    for (const section of Object.values(cardSpecs).flat())
      expect(icons[section.icon]).toBeDefined();
  });
  it("展示名称不修改存储枚举", () => {
    expect(optionLabel("quality", "hd1080")).toBe("1080p");
    expect(optionLabel("qualityPlaylistFullscreen", "auto")).toBe("自动");
    expect(optionLabel("toolbarPlace", "inside")).toBe("播放器内");
    expect(optionLabel("unrecognized", "future")).toBe("future");
  });
});
