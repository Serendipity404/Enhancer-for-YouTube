import { subtitleCards, type Settings } from "./config";
const fonts: Record<string, string> = {
  无衬线: "sans-serif",
  衬线: "serif",
  等宽: "monospace",
  微软雅黑: '"Microsoft YaHei",sans-serif',
  宋体: "SimSun,serif",
  楷体: "KaiTi,serif",
};
export const presets = ["经典黑底", "白字黑边", "电影字幕", "透明背景"];
export function applyPreset(s: Settings, name = "") {
  for (const card of subtitleCards.slice(2))
    for (const f of card.fields) s[f.key] = f.value;
  for (const p of ["subA", "subB"]) {
    if (name && name !== "经典黑底") s[p + "Alpha"] = 0;
    if (name === "白字黑边") {
      s[p + "Stroke"] = 1.5;
      s[p + "Bold"] = true;
    }
    if (name === "电影字幕") {
      s[p + "Shadow"] = true;
      s[p + "Font"] = "衬线";
      s[p + "Stroke"] = 0.5;
      s.subWidth = 80;
    }
  }
}
export function lineStyle(s: Settings, p = "subA") {
  const val = (k: string) => s[p + k],
    px = (k: string) => val(k) + "px";
  const rgba = (key: string, opacity: string) =>
    String(val(key)) +
    Math.round(Number(val(opacity)) * 2.55)
      .toString(16)
      .padStart(2, "0");
  return {
    fontFamily: fonts[String(val("Font"))],
    fontSize: px("Size"),
    fontWeight: val("Bold") ? "bold" : "normal",
    fontStyle: val("Italic") ? "italic" : "normal",
    color: rgba("Color", "Opacity"),
    backgroundColor: rgba("Background", "Alpha"),
    borderRadius: px("Radius"),
    padding: px("Padding"),
    lineHeight: val("Height") + "%",
    letterSpacing: px("Spacing"),
    textShadow: val("Shadow") ? "0 2px 4px #000" : "none",
    webkitTextStroke: `${px("Stroke")} ${val("Outline")}`,
    paintOrder: "stroke fill",
  };
}
export function layoutStyle(s: Settings, safe = 0) {
  const margin = `max(${s.subMargin}%, ${safe}px)`;
  return {
    position: "absolute",
    width: s.subWidth + "%",
    left: (100 - Number(s.subWidth)) / 2 + "%",
    top: s.subPosition === "顶部" ? margin : "auto",
    bottom: s.subPosition === "底部" ? margin : "auto",
    textAlign:
      s.subAlign === "左对齐"
        ? "left"
        : s.subAlign === "右对齐"
          ? "right"
          : "center",
  } as const;
}
export function nativeCss(s: Settings) {
  if (!s.subEnabled) return "";
  const rules = Object.entries(lineStyle(s))
    .map(
      ([k, v]) =>
        `${k.replace(/^webkit/, "-webkit").replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}:${v}!important`,
    )
    .join(";");
  return `[data-ye-cc] .ytp-caption-segment{${rules}} [data-ye-cc] .caption-window{background:transparent!important} [data-ye-cc-overlay] .ytp-caption-window-container,[data-ye-cc-overlay] .caption-window{visibility:hidden!important}`;
}
