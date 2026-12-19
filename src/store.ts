import { reactive, watch } from "vue";
import {
  GM_getValue,
  GM_setValue,
  GM_addValueChangeListener,
  GM_removeValueChangeListener,
} from "$";
import { defaults, normalize, parseBackup, type Settings } from "./config";
import pkg from "../package.json";
export const VERSION = pkg.version;
let initial: Settings;
try {
  initial = normalize(
    GM_getValue<{ version: number; settings: Settings } | null>("config", null)
      ?.settings ?? GM_getValue("settings", {}),
  );
} catch {
  initial = { ...defaults };
}
export type FeedbackLevel = "success" | "info" | "error";
export type FeedbackPlace = "toolbar" | "settings" | "loop" | "toast";
export const settings = reactive(initial);
export const ui = reactive({
  open: false,
  tab: "音量与倍速",
  message: "",
  messageLevel: "info" as FeedbackLevel,
  messagePlace: "toolbar" as FeedbackPlace,
  pip: false,
  cinema: false,
  large: false,
  filters: false,
  loopOpen: false,
  loop: false,
  loopStart: 0,
  loopEnd: 0,
  abLoop: false,
  boost: false,
  miniClosed: false,
  mini: false,
  diagnostics: false,
  qualityStatus: "",
  danmakuStatus: "弹幕已关闭",
  danmakuRetry: 0,
  speed: 1,
  volume: 0,
  playlistReversed: false,
});
let remote = false;
const stopPersistence = watch(
  settings,
  () => {
    if (!remote)
      GM_setValue("config", {
        version: 1,
        settings: JSON.parse(JSON.stringify(settings)),
      });
  },
  { deep: true, flush: "sync" },
);
const configListener = GM_addValueChangeListener(
  "config",
  (_key, _old, value, isRemote) => {
    if (isRemote && value) {
      try {
        const next = normalize(value.settings);
        remote = true;
        Object.assign(settings, next);
      } catch (e) {
        notify(`同步配置失败：${String(e)}`, "error", "toast");
      } finally {
        remote = false;
      }
    }
  },
);
let messageTimer: ReturnType<typeof setTimeout>;
let disposed = false;
export function clearNotice() {
  clearTimeout(messageTimer);
  ui.message = "";
}
export function notify(
  message: string,
  level: FeedbackLevel,
  place: FeedbackPlace,
) {
  if (disposed) return;
  clearNotice();
  ui.messageLevel = level;
  ui.messagePlace = place;
  ui.message = message;
  messageTimer = setTimeout(clearNotice, level === "error" ? 5000 : 2500);
}
export function importSettings(text: string) {
  Object.assign(settings, parseBackup(text));
  notify("配置已导入", "success", "settings");
}
export function exportSettings() {
  return JSON.stringify({ version: 1, settings: settings }, null, 2);
}
export function resetSettings() {
  Object.assign(settings, defaults);
  notify("已恢复默认设置", "success", "settings");
}

export function disposeStore() {
  disposed = true;
  clearNotice();
  stopPersistence();
  GM_removeValueChangeListener(configListener);
}
