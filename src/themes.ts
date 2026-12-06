// Independent palettes: names describe inspiration, not bundled third-party CSS.
export const enhancedPresets = [
  ["Aqua", "#00ffff"],
  ["Blue Violet", "#8a2be2"],
  ["Brown", "#a52a2a"],
  ["Burly Wood", "#deb887"],
  ["Chartreuse", "#7fff00"],
  ["Chocolate", "#d2691e"],
  ["Coral", "#ff7f50"],
  ["Cornflower Blue", "#6495ed"],
  ["Crimson", "#dc143c"],
  ["Deep Pink", "#ff1493"],
  ["Deep Sky Blue", "#00bfff"],
  ["Dodger Blue", "#1e90ff"],
  ["Fire Brick", "#b22222"],
  ["Forest Green", "#228b22"],
  ["Fuchsia", "#ff00ff"],
  ["Gold", "#ffd700"],
  ["Goldenrod", "#daa520"],
  ["Green", "#008000"],
  ["Green Yellow", "#adff2f"],
  ["Hot Pink", "#ff69b4"],
  ["Indian red", "#cd5c5c"],
  ["Khaki", "#f0e68c"],
  ["Lawn Green", "#7cfc00"],
  ["Lime", "#00ff00"],
  ["Lime Green", "#32cd32"],
  ["Olive", "#808000"],
  ["Orange", "#ffa500"],
  ["Dark Orange", "#ff8c00"],
  ["Orange Red", "#ff4500"],
  ["Orchid", "#da70d6"],
  ["Dark Orchid", "#9932cc"],
  ["Peru", "#cd853f"],
  ["Purple", "#800080"],
  ["Rebecca Purple", "#663399"],
  ["Red", "#ff0000"],
  ["Royal Blue", "#4169e1"],
  ["Saddle Brown", "#8b4513"],
  ["Salmon", "#fa8072"],
  ["Sandy Brown", "#f4a460"],
  ["Sea Green", "#2e8b57"],
  ["Sienna", "#a0522d"],
  ["Silver", "#c0c0c0"],
  ["Sky Blue", "#87ceeb"],
  ["Slate Blue", "#6a5acd"],
  ["Slate Grey", "#708090"],
  ["Spring Green", "#00ff7f"],
  ["Steel Blue", "#4682b4"],
  ["Tan", "#d2b48c"],
  ["Teal", "#008080"],
  ["Tomato", "#ff6347"],
  ["Turquoise", "#40e0d0"],
  ["Violet", "#ee82ee"],
  ["Dark Violet", "#9400d3"],
  ["Wheat", "#f5deb3"],
  ["Yellow", "#ffff00"],
  ["Yellow Green", "#9acd32"],
] as const;

export const deepPresets = [
  ["9anime", "#a970ff", "#121017", "#1d1826"],
  ["Arc Dark", "#5294e2", "#2f343f", "#383e4a"],
  ["Deep Dark", "#ff0033", "#101010", "#191919"],
  ["Discord", "#8892ff", "#232428", "#313338"],
  ["Firefox Alpenglow Dark", "#e494ff", "#20123a", "#321c50"],
  ["Firefox Dark", "#00ddff", "#1c1b22", "#2b2a33"],
  ["Firefox Quantum Dark", "#45a1ff", "#0c0c0d", "#202023"],
  ["Green Dark", "#68c77b", "#101a14", "#1a2920"],
  ["KDE", "#3daee9", "#1b1e20", "#2a2e32"],
  ["Mint-Y-Dark", "#9bc779", "#202320", "#2b302b"],
  ["Orange Dark", "#ff9d42", "#1c1712", "#2b2119"],
  ["Pink Dark", "#ff83b5", "#1e141b", "#30202c"],
  ["Purple Dark", "#bb86fc", "#18121f", "#281e33"],
  ["Red Dark", "#ff6577", "#1d1214", "#2d1c20"],
  ["Ubuntu Grey", "#ef7946", "#252525", "#353535"],
  ["Ubuntu Purple", "#ed7950", "#2c152b", "#40203c"],
  ["Vertex Dark", "#80b6e8", "#25282c", "#34383e"],
  ["Yellow Dark", "#edcf68", "#1c1b12", "#2c291b"],
] as const;

export interface Palette {
  accent: string;
  background: string;
  surface: string;
  hoverColor: string;
  textColor: string;
  mutedColor: string;
  shadowColor: string;
}
export const customColorDefaults: Palette = {
  accent: "#ff0033",
  background: "#111111",
  surface: "#181818",
  hoverColor: "#232323",
  textColor: "#eff0f1",
  mutedColor: "#cccccc",
  shadowColor: "#000000",
};
type ThemeSettings = Record<string, string | number | boolean>;
export function resolvePalette(s: ThemeSettings): Palette | null {
  if (s.themeMode === "native" || s.themeMode === "dark") return null;
  const p = { ...customColorDefaults };
  if (s.themeMode === "custom") {
    for (const key of Object.keys(p) as (keyof Palette)[])
      if (/^#[\da-f]{6}$/i.test(String(s[key]))) p[key] = String(s[key]);
    return p;
  }
  p.accent = `hsl(${Number(s.themeHue ?? 350)} 85% 58%)`;
  p.background =
    s.themeVariant === "oled"
      ? "#000000"
      : s.themeVariant === "midnight"
        ? "#0b1020"
        : s.themeVariant === "dim"
          ? "#202126"
          : "#111111";
  if (s.themeMode === "deep") {
    const preset = deepPresets.find(([name]) => name === s.deepPreset);
    if (preset) {
      p.accent = preset[1];
      p.background = preset[2];
      p.surface = preset[3];
      p.hoverColor = `color-mix(in srgb, ${p.surface}, white 8%)`;
    } else p.background = "#000000"; // Legacy deep/OLED configuration.
  } else {
    const preset = enhancedPresets.find(([name]) => name === s.enhancedPreset);
    if (preset) {
      p.accent = preset[1];
      p.background = "#111111";
    }
  }
  return p;
}

export function themeIsDark(s: ThemeSettings): boolean {
  if (s.themeMode !== "custom") return true;
  const bg = resolvePalette(s)!.background;
  const rgb = [1, 3, 5].map((i) => {
    const c = parseInt(bg.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return rgb[0]! * 0.2126 + rgb[1]! * 0.7152 + rgb[2]! * 0.0722 < 0.179;
}

export function themeCss(s: ThemeSettings): string {
  const p = resolvePalette(s);
  if (!p) return "";
  const variables: Record<string, string> = {
    "base-background": p.background,
    "raised-background": p.surface,
    "menu-background": p.surface,
    "general-background-a": p.background,
    "general-background-b": p.surface,
    "general-background-c": p.surface,
    "brand-background-primary": p.background,
    "brand-background-solid": p.background,
    "text-primary": p.textColor,
    "text-secondary": p.mutedColor,
    "text-disabled": p.mutedColor,
    "icon-active-other": p.textColor,
    "icon-inactive": p.mutedColor,
    "call-to-action": p.accent,
    "suggested-action": p.hoverColor,
    "badge-chip-background": p.hoverColor,
    "10-percent-layer": p.hoverColor,
    "additive-background": p.hoverColor,
    outline: `color-mix(in srgb, ${p.textColor}, transparent 75%)`,
    "wordmark-text": p.textColor,
  };
  const vars = Object.entries(variables)
    .map(([key, value]) => `--yt-spec-${key}:${value}!important`)
    .join(";");
  return `html{color-scheme:${themeIsDark(s) ? "dark" : "light"};${vars};background:${p.background}!important;color:${p.textColor}!important}
ytd-app,ytd-page-manager,ytd-masthead,#background.ytd-masthead,ytd-mini-guide-renderer,ytd-guide-renderer,tp-yt-app-drawer #contentContainer,ytm-app,ytm-mobile-topbar-renderer,ytm-watch,ytm-browse,ytm-search{background:${p.background}!important;color:${p.textColor}!important}
ytd-menu-popup-renderer,tp-yt-paper-dialog,yt-confirm-dialog-renderer,ytd-multi-page-menu-renderer,yt-sheet-view-model,ytm-engagement-panel-section-list-renderer,.ytSpecBottomSheetLayoutBottomSheetContent{background:${p.surface}!important;color:${p.textColor}!important;box-shadow:0 8px 30px ${p.shadowColor}8a}
ytd-searchbox #container,yt-searchbox #center-group{background:${p.surface}!important;color:${p.textColor}!important}
ytd-searchbox input,yt-searchbox input,tp-yt-paper-input input,yt-formatted-string[contenteditable]{color:${p.textColor}!important;caret-color:${p.accent}!important}
ytd-guide-entry-renderer:hover,ytd-mini-guide-entry-renderer:hover{background:${p.hoverColor}!important}
ytd-comments,ytd-comment-thread-renderer,ytd-rich-item-renderer,ytm-comment-thread-renderer,ytm-rich-item-renderer{color:${p.textColor}!important}
.ytp-play-progress,.ytp-scrubber-button,.ytp-volume-slider-handle{background:${p.accent}!important}`;
}
