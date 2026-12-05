import { settings as s, ui } from "./store";
export function active(key: string): boolean | undefined {
  const states: Record<string, boolean> = {
    loop: ui.loop || ui.abLoop,
    boost: ui.boost,
    cinema: ui.cinema,
    size: ui.large,
    filters: ui.filters,
    cards: !!s.hideCards,
    flip: !!s.flip,
    flipY: !!s.flipY,
    comments: !!s.hideComments,
    related: !!s.hideRelated,
    reverse: ui.playlistReversed,
    theme: s.themeMode === "enhanced" || s.themeMode === "dark",
    deep: s.themeMode === "deep",
    customTheme: !!s.customCssEnabled,
    pip: ui.pip,
  };
  return states[key];
}
