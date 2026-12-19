export interface Cue {
  start: number;
  end: number;
  text: string;
}
export interface Row extends Cue {
  second: string;
}
export const maxBytes = 5 * 1024 * 1024;
const maxCues = 30000;
function plain(text: string) {
  return text
    .replace(/<[^>\n]*>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .trim();
}
function validate(cues: Cue[]) {
  if (cues.length > maxCues) throw Error("字幕超过 30000 条");
  const result = cues
    .filter(
      (c) =>
        c.text &&
        Number.isFinite(c.start) &&
        Number.isFinite(c.end) &&
        c.start >= 0 &&
        c.end > c.start,
    )
    .sort((a, b) => a.start - b.start);
  if (!result.length) throw Error("没有可用的时间轴，请检查字幕格式或重试");
  return result;
}
function timestamp(str: string) {
  if (!/^(?:\d+:)?[0-5]\d:[0-5]\d[.,]\d{3}$/.test(str)) return NaN;
  return Math.round(
    str
      .replace(",", ".")
      .split(":")
      .reduce((n, x) => 60 * n + Number(x), 0) * 1000,
  );
}
export function parseFile(raw: string) {
  if (raw.length > maxBytes || raw.includes("\0"))
    throw Error("请使用不超过 5 MB 的 UTF-8 字幕");
  const cues: Cue[] = [];
  for (const block of raw
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n[ \t]*\n+/)) {
    if (/^(WEBVTT|NOTE|STYLE|REGION)(\s|$)/.test(block)) continue;
    const lines = block.split("\n");
    if (!lines[0].includes("-->")) lines.shift();
    const m = lines
      .shift()
      ?.trim()
      .match(/^(\S+)\s+-->\s+(\S+)/);
    if (m)
      cues.push({
        start: timestamp(m[1]),
        end: timestamp(m[2]),
        text: plain(lines.join("\n")),
      });
  }
  return validate(cues);
}
interface CaptionEvent {
  tStartMs: number;
  dDurationMs: number;
  wWinId?: number;
  aAppend?: number;
  segs?: { utf8: string }[];
}
export function parseJson(data: { events?: CaptionEvent[] }) {
  const cues: Cue[] = [],
    windows = new Map<number, Cue>();
  for (const e of data.events || []) {
    const text = e.segs
      ?.map((seg) => seg.utf8)
      .join("")
      .trim();
    if (!text) continue;
    const start = e.tStartMs,
      end = start + e.dDurationMs;
    const last = e.wWinId === undefined ? undefined : windows.get(e.wWinId);
    if (last && last.end >= start) {
      if (e.aAppend) {
        last.text += " " + text;
        last.end = Math.max(end, last.end);
        continue;
      }
      last.end = start;
    }
    const cue = { start, end, text };
    cues.push(cue);
    if (e.wWinId !== undefined) windows.set(e.wWinId, cue);
  }
  return validate(cues);
}
export function fromTrack(track: TextTrack) {
  return validate(
    Array.from(track.cues || [], (c) => ({
      start: Math.round(c.startTime * 1000),
      end: Math.round(c.endTime * 1000),
      text: plain((c as VTTCue).text || ""),
    })),
  );
}
// Split only at cue boundaries, preserving gaps and overlapping speakers.
export function align(a: Cue[], b: Cue[]): Row[] {
  const events = [a, b]
    .flatMap((list, i) =>
      list.flatMap((c) => [
        { time: c.start, i, c, add: true },
        { time: c.end, i, c, add: false },
      ]),
    )
    .sort((x, y) => x.time - y.time);
  const active = [new Set<Cue>(), new Set<Cue>()],
    rows: Row[] = [];
  let start = 0,
    size = 0;
  for (const { time, i, c, add } of events) {
    if (time > start && (active[0].size || active[1].size)) {
      const [text, second] = active.map((set) =>
        [...new Set(Array.from(set, (x) => x.text))].join("\n"),
      );
      size += text.length + second.length;
      if (size > maxBytes * 4) throw Error("字幕重叠过多");
      const prev = rows.at(-1);
      if (
        prev &&
        prev.end === start &&
        prev.text === text &&
        prev.second === second
      )
        prev.end = time;
      else rows.push({ start, end: time, text, second });
    }
    if (add) active[i].add(c);
    else active[i].delete(c);
    start = time;
  }
  return rows;
}
export function indexAt(rows: Row[], ms: number) {
  let l = 0,
    r = rows.length;
  while (l < r) {
    const mid = (l + r) >>> 1;
    if (rows[mid].start <= ms) l = mid + 1;
    else r = mid;
  }
  return l && rows[l - 1].end > ms ? l - 1 : -1;
}
export function clock(ms: number) {
  const pad = (n: number, width = 2) =>
    String(Math.floor(n)).padStart(width, "0");
  return `${pad(ms / 3600000)}:${pad((ms / 60000) % 60)}:${pad((ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}
export function serialize(cues: Cue[], format: "srt" | "txt", offset = 0) {
  return cues
    .filter((c) => c.end + offset > 0 && c.text)
    .map((c, i) =>
      format === "txt"
        ? c.text
        : `${i + 1}\n${clock(Math.max(0, c.start + offset))} --> ${clock(c.end + offset)}\n${c.text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}`,
    )
    .join(format === "txt" ? "\n" : "\n\n");
}
