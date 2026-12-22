// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { nextTick } from "vue";
const gm = vi.hoisted(() => ({
  register: vi.fn(() => 42),
  unregister: vi.fn(),
  listen: vi.fn((_name: string, _callback: (...args: unknown[]) => void) => 1),
  save: vi.fn(),
}));
vi.mock("$", () => ({
  unsafeWindow: window,
  GM_getValue: () => ({}),
  GM_setValue: gm.save,
  GM_addValueChangeListener: gm.listen,
  GM_removeValueChangeListener: vi.fn(),
  GM_registerMenuCommand: gm.register,
  GM_unregisterMenuCommand: gm.unregister,
}));
vi.mock("../src/runtime", async () => {
  const { shallowRef } = await import("vue");
  return {
    toolbarTarget: shallowRef(null),
    startRuntime: () => ({ snapshot: vi.fn(), dispose: vi.fn() }),
  };
});
vi.mock("../src/layout", () => ({ installLayout: () => vi.fn() }));
vi.mock("../src/codecs", () => ({ installCodecs: () => vi.fn() }));
vi.mock("../src/experiments", () => ({ installExperiments: () => vi.fn() }));
it("工具栏不可用时仍可通过 GM 菜单打开设置，释放时注销菜单", async () => {
  await import("../src/main");
  const host = document.querySelector("#youtube-enhancer")!;
  const root = host.shadowRoot!;
  expect(root.querySelector(".launcher")).toBeNull();
  expect(root.querySelector(".panel")).toBeNull();
  expect(gm.register).toHaveBeenCalledWith(
    "TubeCue 设置",
    expect.any(Function),
  );
  const callback = (
    gm.register.mock.calls[0] as unknown as [string, () => void]
  )[1];
  callback();
  await nextTick();
  expect(root.querySelector(".panel")).not.toBeNull();
  document.documentElement.lang = "en-US";
  await Promise.resolve();
  await nextTick();
  expect(host.getAttribute("lang")).toBe("en");
  expect(gm.register).toHaveBeenLastCalledWith("TubeCue settings", expect.any(Function));
  expect(gm.unregister).toHaveBeenCalledTimes(1);
  const sync = gm.listen.mock.calls.find(([name]) => name === "config")![1];
  sync("config", null, { version: 1, settings: { uiLanguage: "ja" } }, true);
  await nextTick();
  expect(gm.register).toHaveBeenLastCalledWith("TubeCue の設定", expect.any(Function));
  expect(host.getAttribute("lang")).toBe("ja");
  expect(root.querySelector(".header h2")?.textContent).toBe("TubeCue");
  expect(root.querySelector(".panel")?.getAttribute("aria-label")).toBe("TubeCue の設定");
  expect(gm.save).not.toHaveBeenCalled();
  (window as any).__YE.dispose();
  expect(gm.unregister).toHaveBeenCalledTimes(3);
  expect(gm.unregister).toHaveBeenCalledWith(42);
  document.documentElement.removeAttribute("lang");
  expect(document.querySelector("#youtube-enhancer")).toBeNull();
});
