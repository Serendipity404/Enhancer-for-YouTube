import { expect, it } from "vitest";
import {
  align,
  indexAt,
  parseFile,
  parseJson,
  serialize,
} from "../src/subtitle-data";
import { manual, translated, rolling } from "./subtitle-fixtures";
it("aligns overlapping cues and preserves untranslated text", () => {
  const rows = align(parseJson(manual), parseJson(translated));
  expect(rows.map((r) => [r.start, r.text, r.second])).toEqual([
    [500, "Hello", ""],
    [600, "Hello", "你好"],
    [2400, "Hello", ""],
    [3000, "World", ""],
  ]);
  expect(indexAt(rows, 2500)).toBe(-1);
  expect(indexAt(rows, 600)).toBe(1);
  expect(parseJson(rolling)[0]).toEqual({
    start: 0,
    end: 810,
    text: "One two",
  });
});
it("round trips VTT and SRT and clips negative offsets", () => {
  const cues = parseFile(
    "WEBVTT\n\n1\n00:00.500 --> 00:02.000 align:start\n<i>A</i> &amp; B\nline 2",
  );
  expect(parseFile(serialize(cues, "srt"))).toEqual(cues);
  expect(serialize(cues, "txt")).toBe("A & B\nline 2");
  expect(parseFile(serialize(cues, "srt", -1000))[0]).toMatchObject({
    start: 0,
    end: 1000,
  });
  expect(serialize(cues, "srt", -2000)).toBe("");
  expect(() => parseFile("broken")).toThrow();
  expect(() => parseFile("00:02.000 --> 00:01.000\ninvalid")).toThrow();
});
