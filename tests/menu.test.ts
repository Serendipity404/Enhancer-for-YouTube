// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { nextTick } from "vue";
const gm = vi.hoisted(() => ({
  register: vi.fn(() => 42),
  unregister: vi.fn(),
}));
vi.mock("$", () => ({
  unsafeWindow: window,
  GM_getValue: () => ({}),
  GM_setValue: vi.fn(),
  GM_addValueChangeListener: () => 1,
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
    "YouTube 增强设置",
    expect.any(Function),
  );
  const callback = (
    gm.register.mock.calls[0] as unknown as [string, () => void]
  )[1];
  callback();
  await nextTick();
  expect(root.querySelector(".panel")).not.toBeNull();
  (window as any).__YE.dispose();
  expect(gm.unregister).toHaveBeenCalledWith(42);
  expect(document.querySelector("#youtube-enhancer")).toBeNull();
});
