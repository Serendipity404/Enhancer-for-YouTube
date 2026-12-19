import { expect, it } from "vitest";
import { defaults, parseBackup } from "../src/config";
import { applyPreset, nativeCss } from "../src/subtitle-style";
import { preferred } from "../src/subtitle-source";
import { captions, noCaptions } from "./subtitle-fixtures";
it("keeps v1 backups opt-in and resets only subtitle styling", () => {
  const s = parseBackup('{"version":1,"settings":{"speed":1}}');
  expect(nativeCss(s)).toBe("");
  s.subEnabled = true;
  s.subDual = true;
  applyPreset(s, "白字黑边");
  expect(nativeCss(s)).toContain("1.5px");
  applyPreset(s);
  expect(s).toEqual({ ...defaults, subEnabled: true, subDual: true });
  expect(() => parseBackup('{"subAColor":"red;"}')).toThrow();
});
it("prefers manual tracks without mixing Chinese scripts", () => {
  expect(preferred(captions.captionTracks, "en-US")?.vssId).toBe(".en");
  expect(preferred(captions.captionTracks, "zh-TW")?.vssId).toBe(".zh-Hant");
  expect(preferred(captions.captionTracks, "zh-Hans")).toBeUndefined();
  expect(preferred(noCaptions.captionTracks, "en")).toBeUndefined();
});
