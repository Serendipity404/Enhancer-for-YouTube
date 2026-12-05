import { describe, it, expect } from "vitest";
import { defaults, normalize, parseBackup } from "../src/config";
import {
  filterFormats,
  processResponse,
  chooseQuality,
} from "../src/media-policy";
describe("配置安全与兼容", () => {
  it("前台新标签页默认关闭，旧配置补默认值，开启状态可备份往返", () => {
    expect(defaults.openVideosInNewTab).toBe(false);
    expect(normalize({ volume: 20 }).openVideosInNewTab).toBe(false);
    const settings = normalize({ openVideosInNewTab: true });
    expect(
      parseBackup(JSON.stringify({ version: 1, settings })).openVideosInNewTab,
    ).toBe(true);
  });
  it("迁移旧配置且丢弃未知键", () => {
    const c = normalize({
      volume: 20,
      filter: 150,
      stopAutoplay: true,
      unknown: 2,
    });
    expect(c.volume).toBe(20);
    expect(c.brightness).toBe(150);
    expect(c.foregroundPause).toBe(true);
    expect(c).not.toHaveProperty("unknown");
  });
  it("持久化完整配置可往返", () =>
    expect(
      parseBackup(JSON.stringify({ version: 1, settings: defaults })),
    ).toEqual(defaults));
  it.each([
    { volume: 101 },
    { volume: -1 },
    { speed: Infinity },
    { speed: 0 },
    { boost: 11 },
    { volume: "20" },
    { openVideosInNewTab: "true" },
    { openVideosInNewTab: 1 },
    { accent: "red" },
    { speeds: "1,20" },
    { shortcuts: "[]" },
    { shortcuts: '{"shot":"Alt+KeyS","loop":"Alt+KeyS"}' },
    { shortcuts: '{"bogus":"KeyA"}' },
  ])("拒绝无效配置 %o", (raw) => expect(() => normalize(raw, true)).toThrow());
  it("拒绝未知配置版本及原型污染", () => {
    expect(() => parseBackup('{"version":9,"settings":{}}')).toThrow();
    const c = parseBackup('{"__proto__":{"polluted":true},"volume":80}');
    expect(({} as any).polluted).toBeUndefined();
    expect(c.volume).toBe(80);
  });
});
describe("实际格式选择策略", () => {
  const formats = [
    { fps: 60, mimeType: 'video/mp4; codecs="avc1"' },
    { fps: 30, mimeType: 'video/mp4; codecs="avc1"' },
    { fps: 30, mimeType: 'video/webm; codecs="vp9"' },
    { mimeType: "audio/mp4" },
  ];
  it("帧率限制保留音频和低帧率视频", () =>
    expect(filterFormats(formats, true, false)).toEqual(formats.slice(1)));
  it("编码限制拒绝 VP9/AV1/WebM", () =>
    expect(
      filterFormats(
        [...formats, { mimeType: 'video/mp4; codecs="av01"' }],
        false,
        true,
      ),
    ).toEqual([formats[0], formats[1], formats[3]]));
  it("处理播放器响应而不破坏其他响应", () => {
    const unrelated = { ok: true };
    expect(processResponse(unrelated, true, true)).toBe(unrelated);
    expect(
      processResponse(
        { streamingData: { adaptiveFormats: formats } },
        true,
        true,
      ).streamingData.adaptiveFormats,
    ).toEqual([formats[1], formats[3]]);
  });
  it("首选画质不可用时只选择实际可用画质", () => {
    expect(chooseQuality("hd1080", ["hd720", "medium"])).toBe("hd720");
    expect(chooseQuality("auto", ["hd720"])).toBe("auto");
    expect(chooseQuality("hd1080", [])).toBe("auto");
  });
});
