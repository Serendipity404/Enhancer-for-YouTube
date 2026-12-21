import { locale } from "./locale";
import { settingsMessages } from "./settings";
import { controlMessages } from "./controls";
import { panelMessages } from "./panel";
import { runtimeMessages } from "./runtime";
import { subtitleMessages } from "./subtitles";

export { locale, languageNames } from "./locale";

// The original Simplified Chinese text doubles as the fallback. Keep the other
// three translations together so missing languages fail at compile time.
export const messages = {
  ...settingsMessages,
  ...controlMessages,
  ...panelMessages,
  ...runtimeMessages,
  ...subtitleMessages,
} satisfies Record<string, readonly [en: string, zhHant: string, ja: string]>;
export type MessageKey = keyof typeof messages;
type Params = Record<string, string | number>;
const column = { en: 0, "zh-Hant": 1, ja: 2 } as const;

export function t(key: MessageKey, params?: Params): string {
  const lang = locale.value;
  const text = lang === "zh-Hans" ? key : messages[key][column[lang]];
  return params
    ? text.replace(/\{(\w+)\}/g, (token, name) => String(params[name] ?? token))
    : text;
}

// Validation errors already contain a localized message.
export function errorText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error);
}

// Field metadata and select values also include literal names, sizes and IDs.
export function label(key: string, params?: Params): string {
  return Object.hasOwn(messages, key) ? t(key as MessageKey, params) : key;
}
