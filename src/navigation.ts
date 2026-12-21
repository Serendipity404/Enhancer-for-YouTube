import { GM_openInTab } from "$";
import { t } from "./i18n";
import { settings, notify } from "./store";

type SkipReason =
  | "disabled"
  | "already-handled"
  | "modified-click"
  | "no-link"
  | "player"
  | "download"
  | "editing"
  | "control"
  | "not-video";
type Attempt = {
  reason: SkipReason | "opened" | "open-error";
  target: string;
  url?: string;
  error?: string;
};

function videoLink(
  event: MouseEvent,
): { url: string } | { reason: SkipReason } {
  const path = event.composedPath();
  const anchor = path.find(
    (node): node is HTMLAnchorElement =>
      node instanceof HTMLAnchorElement && node.hasAttribute("href"),
  );
  if (!anchor)
    return {
      reason: path.some((node) => node instanceof HTMLVideoElement)
        ? "player"
        : "no-link",
    };
  if (anchor.hasAttribute("download")) return { reason: "download" };
  if (
    path.some(
      (node) =>
        node instanceof Element &&
        node.matches(
          'input,textarea,select,[contenteditable]:not([contenteditable="false"])',
        ),
    )
  )
    return { reason: "editing" };
  // A linked inline preview is navigation, not the main player's playback surface.
  // Only actual controls inside that link should keep their native behavior.
  if (
    path
      .slice(0, path.indexOf(anchor))
      .some(
        (node) =>
          node instanceof Element &&
          node.matches('button,[role="button"],[role="menuitem"]'),
      )
  )
    return { reason: "control" };
  try {
    const url = new URL(anchor.href);
    if (url.origin !== "https://www.youtube.com" && url.origin !== "https://m.youtube.com")
      return { reason: "not-video" };
    const id = url.searchParams.get("v");
    if (
      (url.pathname === "/watch" && id && /^[A-Za-z0-9_-]+$/.test(id)) ||
      /^\/shorts\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)
    )
      return { url: url.href };
  } catch {
    // Invalid or non-web URLs remain native links.
  }
  return { reason: "not-video" };
}

export function installVideoNavigation(signal: AbortSignal) {
  let lastAttempt: Attempt | null = null;
  let clicks = 0,
    opened = 0,
    errors = 0;
  document.addEventListener(
    "click",
    (event) => {
      clicks++;
      const first = event
        .composedPath()
        .find((node) => node instanceof Element);
      const target = first instanceof Element ? first.tagName : "unknown";
      const skip = (reason: SkipReason) => {
        lastAttempt = { reason, target };
      };
      if (!settings.openVideosInNewTab) return skip("disabled");
      if (event.defaultPrevented) return skip("already-handled");
      if (
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return skip("modified-click");
      const link = videoLink(event);
      if ("reason" in link) return skip(link.reason);
      const { url } = link;
      try {
        GM_openInTab(url, { active: true });
      } catch (error) {
        errors++;
        lastAttempt = {
          reason: "open-error",
          target,
          url,
          error: String(error).slice(0, 320),
        };
        notify(
          t("无法在新标签页打开视频，将使用原页面；请检查脚本管理器权限"),
          "error",
          "toast",
        );
        return;
      }
      opened++;
      lastAttempt = { reason: "opened", target, url };
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    { capture: true, signal },
  );
  return {
    snapshot: () => ({
      installed: !signal.aborted,
      enabled: !!settings.openVideosInNewTab,
      apiAvailable: typeof GM_openInTab === "function",
      clicks,
      opened,
      errors,
      lastAttempt: lastAttempt ? { ...lastAttempt } : null,
    }),
  };
}
