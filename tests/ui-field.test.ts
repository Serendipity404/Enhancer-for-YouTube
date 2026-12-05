// @vitest-environment jsdom
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { createApp, h, reactive, nextTick, type App } from "vue";
import UiField from "../src/components/UiField.vue";
import { fields, type Field, type Value } from "../src/config";
let app: App, host: HTMLElement, state: { field: Field; value: Value };
let accept: boolean;
const changes = vi.fn();
function getField(key: string) {
  return { ...fields.find((f) => f.key === key)! };
}
function range() {
  return host.querySelector<HTMLInputElement>('input[type="range"]')!;
}
function number() {
  return host.querySelector<HTMLInputElement>('input[type="number"]')!;
}
async function input(value: number) {
  range().value = String(value);
  range().dispatchEvent(new Event("input", { bubbles: true }));
  await nextTick();
}
async function selectField(key: string, value: number) {
  state.field = getField(key);
  state.value = value;
  await nextTick();
}
beforeEach(() => {
  changes.mockClear();
  accept = true;
  state = reactive({ field: getField("volume"), value: 50 as Value });
  host = document.createElement("div");
  document.body.append(host);
  app = createApp({
    setup: () => () =>
      h(UiField, {
        field: state.field,
        value: state.value,
        onChange: (event: Event) => {
          changes(event);
          const el = event.target as HTMLInputElement;
          if (accept) state.value = el.valueAsNumber;
          else el.value = String(state.value);
        },
      }),
  });
  app.mount(host);
});
afterEach(() => {
  app.unmount();
  host.remove();
});

describe("滑条实时显示草稿", () => {
  it("多个 input 即时更新数值、滑条和填充，不提交", async () => {
    for (const value of [15, 72, 33]) {
      await input(value);
      expect(number().value).toBe(String(value));
      expect(range().value).toBe(String(value));
      expect(range().style.getPropertyValue("--range-fill")).toBe(`${value}%`);
      expect(state.value).toBe(50);
      expect(changes).not.toHaveBeenCalled();
    }
  });
  it.each([0, 100])("边界值 %s 不被空草稿判断吞掉", async (value) => {
    await input(value);
    expect(number().value).toBe(String(value));
    expect(range().style.getPropertyValue("--range-fill")).toBe(`${value}%`);
  });
  it.each([
    { key: "blur", initial: 0, value: 1.5, fill: "7.5%" },
    { key: "rotation", initial: 0, value: -90, fill: "25%" },
  ])("正确显示 $key 的小数／负数", async ({ key, initial, value, fill }) => {
    await selectField(key, initial);
    await input(value);
    expect(number().value).toBe(String(value));
    expect(range().style.getPropertyValue("--range-fill")).toBe(fill);
    expect(state.value).toBe(initial);
  });
  it("change 通过原事件只提交一次", async () => {
    await input(70);
    const event = new Event("change", { bubbles: true });
    range().dispatchEvent(event);
    await nextTick();
    expect(changes).toHaveBeenCalledExactlyOnceWith(event);
    expect(state.value).toBe(70);
    expect(number().value).toBe("70");
    expect(range().value).toBe("70");
  });
  it("提交失败时回到真实属性值，不残留草稿", async () => {
    accept = false;
    await input(70);
    range().dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    expect(state.value).toBe(50);
    expect(number().value).toBe("50");
    expect(range().value).toBe("50");
    expect(range().style.getPropertyValue("--range-fill")).toBe("50%");
  });
  it.each(["blur", "pointercancel"])("%s 清理尚未提交的草稿", async (event) => {
    await input(70);
    range().dispatchEvent(new Event(event));
    await nextTick();
    expect(number().value).toBe("50");
    expect(range().value).toBe("50");
    expect(changes).not.toHaveBeenCalled();
  });
  it("Escape 清理尚未提交的草稿", async () => {
    await input(70);
    range().dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await nextTick();
    expect(number().value).toBe("50");
    expect(changes).not.toHaveBeenCalled();
  });
  it("外部属性更新后放弃旧草稿", async () => {
    await input(70);
    state.value = 25;
    await nextTick();
    expect(number().value).toBe("25");
    expect(range().value).toBe("25");
    expect(changes).not.toHaveBeenCalled();
  });
  it("同一组件切换字段时清理草稿，即使数值没有变化", async () => {
    await input(70);
    state.field = getField("brightness");
    await nextTick();
    expect(number().value).toBe("50");
    expect(range().value).toBe("50");
    expect(number().dataset.setting).toBe("brightness");
  });
  it("无关字段元信息更新不打断拖动", async () => {
    await input(70);
    state.field = { ...state.field, hint: "更新说明" };
    await nextTick();
    expect(number().value).toBe("70");
    expect(changes).not.toHaveBeenCalled();
  });
  it("数值框提交后反向同步滑条和填充", async () => {
    number().value = "65";
    number().dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    expect(state.value).toBe(65);
    expect(range().value).toBe("65");
    expect(range().style.getPropertyValue("--range-fill")).toBe("65%");
  });
  it("键盘产生的 input 和 change 使用同一预览与提交路径", async () => {
    range().dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    await input(51);
    expect(number().value).toBe("51");
    expect(changes).not.toHaveBeenCalled();
    range().dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    expect(state.value).toBe(51);
  });
  it("未提交时卸载不会保存，重挂载不携带旧草稿", async () => {
    await input(70);
    app.unmount();
    expect(changes).not.toHaveBeenCalled();
    app = createApp({
      setup: () => () => h(UiField, { field: state.field, value: state.value }),
    });
    app.mount(host);
    expect(number().value).toBe("50");
    expect(range().value).toBe("50");
  });
});
