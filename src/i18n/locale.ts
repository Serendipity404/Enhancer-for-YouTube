import { computed, ref } from "vue";

export const languageNames = {
  en: "English",
  "zh-Hans": "简体中文",
  "zh-Hant": "繁體中文",
  ja: "日本語",
};
export type Locale = keyof typeof languageNames;
const fallback: Locale = "zh-Hans";

export function resolveLocale(tag: string): Locale {
  if (!tag) return fallback;
  try {
    const { language, script, region } = new Intl.Locale(tag.replaceAll("_", "-"));
    if (language === "en" || language === "ja") return language;
    if (language === "zh" && (script === "Hant" || (!script && ["TW", "HK", "MO"].includes(region ?? ""))))
      return "zh-Hant";
  } catch {
    // A malformed or unsupported page language uses the same fallback.
  }
  return fallback;
}

const siteLocale = ref<Locale>(fallback);
export const languagePreference = ref("auto");
export const locale = computed(() =>
  languagePreference.value === "auto" ? siteLocale.value : resolveLocale(languagePreference.value),
);

// At document-start YouTube may not have populated its language or config yet.
export function followYouTube(page: Window & { ytcfg?: { get?: (key: string) => any } }) {
  const { document } = page;
  function update() {
    const tag = document.documentElement.lang || page.ytcfg?.get?.("HL") ||
      page.ytcfg?.get?.("INNERTUBE_CONTEXT")?.client?.hl || new URL(page.location.href).searchParams.get("hl");
    siteLocale.value = resolveLocale(tag);
  }
  const observer = new MutationObserver(update);
  observer.observe(document.documentElement, { attributeFilter: ["lang"] });
  const events = ["DOMContentLoaded", "yt-navigate-finish", "yt-page-data-updated"];
  for (const event of events) document.addEventListener(event, update);
  update();
  return () => {
    observer.disconnect();
    for (const event of events) document.removeEventListener(event, update);
  };
}
