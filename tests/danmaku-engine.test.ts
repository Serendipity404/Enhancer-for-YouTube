import { describe, it, expect } from "vitest";
import { DanmakuEngine } from "../src/danmaku-engine";
const options = { fontSize: 22, speed: 120, density: "dense", area: "half" };
const messages = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: String(i),
    text: "text-" + i,
  }));
function engine(live = false) {
  const e = new DanmakuEngine(live);
  e.configure(640, 360, options);
  return e;
}
describe("有界弹幕调度与轨道", () => {
  it("普通评论池去重且最多一百条", () => {
    const e = engine();
    e.add(messages(120), 100000);
    e.add(messages(120), 100000);
    expect(e.snapshot().pool).toBe(100);
  });
  it("同条主评论至少二十秒后循环，不在小池中刷屏", () => {
    const e = engine();
    e.add(messages(1), 100000);
    expect(e.step(0, 100000, () => 20).started).toHaveLength(1);
    expect(e.step(19999, 119999, () => 20).started).toHaveLength(0);
    expect(e.step(1, 120000, () => 20).started).toHaveLength(1);
  });
  it("所有同轨消息保持安全间距、最多十六条在屏幕", () => {
    const e = engine();
    e.add(messages(100), 100000);
    let clock = 0;
    for (let i = 0; i < 1000; i++) {
      e.step(100, 100000 + clock, (text) => text.length * 10);
      clock += 100;
      expect(e.active.size).toBeLessThanOrEqual(16);
      const all = [...e.active.values()];
      for (const lane of new Set(all.map((f) => f.lane))) {
        const flights = all
          .filter((f) => f.lane === lane)
          .sort((a, b) => a.start - b.start);
        for (let j = 1; j < flights.length; j++) {
          const prev = flights[j - 1],
            next = flights[j];
          const right = 640 + prev.width - (clock - prev.start) * 0.12;
          const left = 640 - (clock - next.start) * 0.12;
          expect(left - right).toBeGreaterThanOrEqual(31.99);
        }
      }
    }
  });
  it("轨道上限八，区域与字号改变会清理在途但保留池", () => {
    const e = engine();
    e.configure(1920, 1080, { ...options, fontSize: 14, area: "safe" });
    expect(e.snapshot().lanes).toBe(8);
    e.add(messages(2), 100000);
    e.step(0, 100000, () => 50);
    expect(e.active.size).toBe(1);
    expect(e.configure(320, 180, { ...options, area: "quarter" })).toBe(true);
    expect(e.active.size).toBe(0);
    expect(e.snapshot().pool).toBe(2);
  });
  it("保持原配置不会清空在途弹幕", () => {
    const e = engine();
    e.add(messages(1), 100000);
    e.step(0, 100000, () => 50);
    expect(e.configure(640, 360, options)).toBe(false);
    expect(e.active.size).toBe(1);
  });
  it("直播缓存最多八十条，优先丢弃旧条目", () => {
    const e = engine(true);
    e.add(messages(100), 100000);
    expect(e.snapshot()).toMatchObject({ queued: 80, dropped: 20 });
    expect(e.step(0, 100000, () => 10).started[0].message.id).toBe("20");
  });
  it("暂停三十秒后旧聊天过期，不追播历史", () => {
    const e = engine(true);
    e.add(messages(3), 100000);
    expect(e.step(0, 131001, () => 10).started).toEqual([]);
    expect(e.snapshot()).toMatchObject({ queued: 0, dropped: 3 });
  });
  it("真实消息时间戳过旧时立即丢弃", () => {
    const e = engine(true);
    e.add([{ id: "old", text: "old", at: 0 }], 100000);
    expect(e.snapshot().queued).toBe(0);
  });
  it("直播不会循环且不重复入队", () => {
    const e = engine(true);
    e.add(messages(1), 100000);
    e.add(messages(1), 100000);
    expect(e.step(0, 100000, () => 10).started).toHaveLength(1);
    expect(e.step(30000, 130000, () => 10).started).toHaveLength(0);
    expect(e.hasWork()).toBe(false);
  });
  it("删除单条与作者撤回会同时清理队列和屏幕", () => {
    const e = engine(true);
    e.add(
      [
        { id: "a", text: "a", authorId: "x" },
        { id: "b", text: "b", authorId: "x" },
        { id: "c", text: "c", authorId: "y" },
      ],
      100000,
    );
    e.step(0, 100000, () => 10);
    expect(e.remove(undefined, "x")).toHaveLength(1);
    expect(e.snapshot().queued).toBe(1);
    e.remove("c");
    expect(e.hasWork()).toBe(false);
  });
  it("零尺寸播放器不发射", () => {
    const e = engine();
    e.configure(0, 0, options);
    e.add(messages(1), 100000);
    expect(e.step(0, 100000, () => 10).started).toEqual([]);
  });
});
