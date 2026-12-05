// Local SVG paths only: no external icon/font requests and no HTML injection.
export const icons: Record<string, string[]> = {
  play: ["M9 5 19 12 9 19Z"],
  volume: ["M11 4 6 8H3v8h3l5 4Z", "M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"],
  monitor: [
    "M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z",
    "M8 21h8m-4-4v4",
  ],
  auto: ["M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z", "m10 8 6 4-6 4Z"],
  cinema: [
    "M5 4h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z",
    "M3 8h18M8 22h8m-4-3v3",
  ],
  grid: ["M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z"],
  sliders: [
    "M4 7h4m4 0h8M4 17h8m4 0h4",
    "M12 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm4 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  ],
  palette: [
    "M12 3a9 9 0 0 0 0 18h1a2 2 0 0 0 1.5-3.3 1.6 1.6 0 0 1 1.2-2.7H18a4 4 0 0 0 4-4c0-4.4-4.5-8-10-8Z",
    "M7 10h.1M9 6.5h.1M14 6h.1M18 9h.1",
  ],
  tools: [
    "M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z",
    "M8 7V4h8v3M3 12h7v3h4v-3h7",
  ],
  flask: [
    "M9 3h6m-5 0v6L4 19a1.3 1.3 0 0 0 1 2h14a1.3 1.3 0 0 0 1-2L14 9V3M7 15h10",
  ],
  code: ["m8 7-5 5 5 5m8-10 5 5-5 5M14 4l-4 16"],
  archive: ["M3 3h18v5H3ZM5 8v12h14V8m-10 4h6"],
  loop: [
    "m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3",
  ],
  reverse: ["M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4"],
  boost: ["M11 4 6 8H3v8h3l5 4ZM18 8v8m-4-4h8"],
  cards: [
    "M5 4h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z",
    "M7 9h10m-10 5h5m4-1 3 3m0-3-3 3",
  ],
  expand: ["M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"],
  external: [
    "M14 3h7v7m0-7L11 13M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5",
  ],
  minus: ["M5 12h14"],
  plus: ["M5 12h14M12 5v14"],
  speed: [
    "M4 18a9 9 0 1 1 16 0M12 3v3M4.8 6.8l2.1 2.1m12.3-2.1-2.1 2.1M3 13h3m12 0h3m-9 0 4-5",
    "M14 14a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  ],
  camera: [
    "m8 5 1-2h6l1 2h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z",
    "M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  ],
  settings: [
    "m10 3-.7 2.4-2 .9-2.3-.7-2 3.5 1.7 1.8v2.2L3 15l2 3.5 2.3-.7 2 .9L10 21h4l.7-2.4 2-.9 2.3.7 2-3.4-1.7-1.9v-2.2L21 9l-2-3.5-2.3.7-2-.9L14 3Z",
    "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  ],
  check: ["m5 12 4 4L19 6"],
  close: ["m6 6 12 12M18 6 6 18"],
  chevron: ["m8 10 4 4 4-4"],
  target: [
    "M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
    "M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
    "M12 2v3m0 14v3M2 12h3m14 0h3",
  ],
  mouse: ["M12 2a7 7 0 0 1 7 7v6a7 7 0 0 1-14 0V9a7 7 0 0 1 7-7ZM12 6v4"],
  stop: ["M5 5h14v14H5Z"],
  flip: ["M12 3v18M8 6 3 18h5ZM16 6l5 12h-5Z"],
  flipY: ["M3 12h18M6 8l12-5v5ZM6 16l12 5v-5Z"],
  pip: [
    "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM12 11h7v6h-7Z",
  ],
  comments: ["M4 4h16v12H8l-4 4ZM8 8h8m-8 4h5"],
  related: ["M3 4h10v7H3ZM3 15h10v6H3ZM17 6h4m-4 4h4m-4 7h4m-4 4h4"],
  keyboard: [
    "M3 5h18v14H3ZM6 9h1m3 0h1m3 0h1m3 0h.1M6 12h1m3 0h1m3 0h1m3 0h.1M7 16h10",
  ],
  moon: ["M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z"],
  download: ["M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"],
  upload: ["M12 17V3m-5 5 5-5 5 5M4 16v5h16v-5"],
  copy: ["M8 8h13v13H8ZM16 8V3H3v13h5"],
  refresh: ["M20 7a9 9 0 1 0 1 8M20 2v6h-6"],
  warning: ["m12 3 10 18H2ZM12 9v5m0 3h.1"],
};
