import { unsafeWindow } from "$";
import { settings } from "./store";
export function installExperiments() {
  const page = unsafeWindow as any;
  const originals = new Map<object, Function>();
  function patch() {
    const config = page.ytcfg?.data_ ?? page.yt?.config_;
    if (!config) return;
    const flags = config.EXPERIMENT_FLAGS;
    if (flags) {
      if (settings.blockModern)
        for (const key of Object.keys(flags))
          if (key.includes("delhi_modern_web_player")) flags[key] = false;
      if (settings.blockUltraWide) {
        flags.kevlar_watch_max_player_width = 1280;
        flags.kevlar_watch_two_column_width_threshold = 1000;
      }
    }
    if (settings.blockModern)
      for (const context of Object.values(
        config.WEB_PLAYER_CONTEXT_CONFIGS ?? {},
      ) as any[]) {
        if (typeof context?.serializedExperimentFlags === "string") {
          const params = new URLSearchParams(context.serializedExperimentFlags);
          for (const key of [...params.keys()])
            if (key.includes("delhi_modern_web_player"))
              params.set(key, "false");
          context.serializedExperimentFlags = params.toString();
        }
      }
  }
  function wrap(value: any) {
    if (value?.set && !originals.has(value)) {
      const set = value.set;
      originals.set(value, set);
      value.set = function (...args: unknown[]) {
        const result = set.apply(this, args);
        patch();
        return result;
      };
    }
    return value;
  }
  const descriptor = Object.getOwnPropertyDescriptor(page, "ytcfg");
  let current = wrap(page.ytcfg);
  if (!descriptor || descriptor.configurable)
    Object.defineProperty(page, "ytcfg", {
      configurable: true,
      enumerable: true,
      get: () => current,
      set: (value) => {
        current = wrap(value);
        patch();
      },
    });
  document.addEventListener("load", patch, true);
  document.addEventListener("DOMContentLoaded", patch);
  patch();
  return () => {
    document.removeEventListener("load", patch, true);
    document.removeEventListener("DOMContentLoaded", patch);
    for (const [obj, set] of originals) (obj as any).set = set;
    if (!descriptor || descriptor.configurable)
      Object.defineProperty(
        page,
        "ytcfg",
        descriptor ?? { configurable: true, writable: true, value: current },
      );
  };
}
