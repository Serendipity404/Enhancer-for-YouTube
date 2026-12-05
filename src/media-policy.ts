export interface Format {
  fps?: number;
  mimeType?: string;
  [key: string]: unknown;
}
export function filterFormats(formats: Format[], hfr: boolean, webm: boolean) {
  const out = formats.filter(
    (f) =>
      (!hfr || !f.fps || f.fps <= 30) &&
      (!webm || !f.mimeType || !/webm|vp0?9|av01/i.test(f.mimeType)),
  );
  return out;
}
export function processResponse(data: any, hfr: boolean, webm: boolean) {
  if (!data || typeof data !== "object") return data;
  const stream = data.streamingData;
  if (stream) {
    for (const key of ["formats", "adaptiveFormats"])
      if (Array.isArray(stream[key]))
        stream[key] = filterFormats(stream[key], hfr, webm);
  }
  if (data.playerResponse) processResponse(data.playerResponse, hfr, webm);
  return data;
}
export function chooseQuality(preferred: string, available: string[]) {
  if (preferred === "auto" || available.includes(preferred)) return preferred;
  const order = [
    "highres",
    "hd2880",
    "hd2160",
    "hd1440",
    "hd1080",
    "hd720",
    "large",
    "medium",
    "small",
    "tiny",
  ];
  const n = order.indexOf(preferred);
  return (
    order.slice(Math.max(n, 0)).find((q) => available.includes(q)) ??
    available[0] ??
    "auto"
  );
}
export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}
