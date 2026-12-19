// Synthetic player contracts. No media identifiers, signed URLs or user data.
export const captions = {
  captionTracks: [
    { languageCode: "en", kind: "asr", vssId: "a.en", isTranslatable: true },
    { languageCode: "en", vssId: ".en", isTranslatable: true },
    { languageCode: "zh-Hant", vssId: ".zh-Hant" },
  ],
  translationLanguages: [{ languageCode: "zh-Hans" }],
};
export const noCaptions = { captionTracks: [] };
export const manual = {
  events: [
    { tStartMs: 500, dDurationMs: 2000, segs: [{ utf8: "Hello" }] },
    { tStartMs: 3000, dDurationMs: 1500, segs: [{ utf8: "World" }] },
  ],
};
export const rolling = {
  events: [
    {
      tStartMs: 0,
      dDurationMs: 5000,
      wWinId: 1,
      segs: [{ utf8: "One" }, { utf8: " two", tOffsetMs: 220 }],
    },
    {
      tStartMs: 800,
      dDurationMs: 4200,
      wWinId: 1,
      aAppend: 1,
      segs: [{ utf8: "\n" }],
    },
    { tStartMs: 810, dDurationMs: 2400, wWinId: 1, segs: [{ utf8: "Three" }] },
  ],
};
export const translated = {
  events: [{ tStartMs: 600, dDurationMs: 1800, segs: [{ utf8: "你好" }] }],
};
export const playerMarkup = `<div id="movie_player" class="html5-video-player"><video></video><button class="ytp-subtitles-button" aria-pressed="true"></button><div class="ytp-caption-window-container"><div class="caption-window"><span class="ytp-caption-segment">CC</span></div></div></div>`;
