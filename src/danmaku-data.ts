import { t } from "./i18n";

// Site payload parsing only. Never render server strings as HTML.
export interface DanmakuMessage {
  id: string;
  text: string;
  authorId?: string;
  at?: number;
}
export type ChatAction =
  | { type: "add"; message: DanmakuMessage }
  | { type: "remove"; id: string }
  | { type: "remove-author"; authorId: string };
export const record = (value: unknown): Record<string, any> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, any>)
    : {};
export const list = (value: unknown): any[] =>
  Array.isArray(value) ? value : [];
export function cleanText(value: string): string {
  return Array.from(
    value
      .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  )
    .slice(0, 120)
    .join("");
}
export function textOf(value: unknown): string {
  if (typeof value === "string") return cleanText(value);
  const data = record(value);
  if (typeof data.simpleText === "string") return cleanText(data.simpleText);
  if (typeof data.content === "string") return cleanText(data.content);
  return cleanText(
    list(data.runs)
      .map((run) =>
        typeof run.text === "string"
          ? run.text
          : run.emoji
            ? list(run.emoji.shortcuts)[0] ||
              run.emoji.image?.accessibility?.accessibilityData?.label ||
              t("[表情]")
            : "",
      )
      .join(""),
  );
}
function* objects(root: unknown): Generator<Record<string, any>> {
  const queue: unknown[] = [root],
    seen = new WeakSet<object>();
  let visited = 0;
  while (visited < queue.length && visited < 50000) {
    const x = queue[visited++];
    if (!x || typeof x !== "object" || seen.has(x)) continue;
    seen.add(x);
    if (Array.isArray(x)) queue.push(...x);
    else {
      const item = record(x);
      yield item;
      queue.push(
        ...Object.values(item).filter((v) => v && typeof v === "object"),
      );
    }
  }
}
export function dataVideoId(data: unknown): string {
  return String(
    record(data).currentVideoEndpoint?.watchEndpoint?.videoId || "",
  );
}
export function commentSeed(data: unknown): string | null {
  for (const node of objects(data)) {
    const section = record(node.itemSectionRenderer);
    if (!isCommentsTarget(section.targetId)) continue;
    const token = list(section.contents).find((i) => i.continuationItemRenderer)
      ?.continuationItemRenderer?.continuationEndpoint?.continuationCommand
      ?.token;
    if (typeof token === "string") return token;
  }
  return null;
}
export function liveSeed(data: unknown): string | null {
  for (const node of objects(data)) {
    const chat = record(node.liveChatRenderer);
    if (chat.isReplay) continue;
    const next = chatContinuation(chat.continuations);
    if (next) return next.token;
  }
  return null;
}
function isCommentsTarget(target: unknown) {
  return target === "comments-section" || target === "engagement-panel-comments-section";
}
export function parseComments(data: unknown): {
  messages: DanmakuMessage[];
  next: string | null;
} {
  const root = record(data),
    entities = new Map<string, Record<string, any>>();
  for (const mutation of list(
    root.frameworkUpdates?.entityBatchUpdate?.mutations,
  )) {
    const e = record(mutation.payload?.commentEntityPayload);
    if (typeof e.key === "string") entities.set(e.key, e);
  }
  const messages: DanmakuMessage[] = [];
  let next: string | null = null;
  for (const endpoint of [
    ...list(root.onResponseReceivedEndpoints),
    ...list(root.onResponseReceivedActions),
  ]) {
    const action = record(
      endpoint.reloadContinuationItemsCommand ||
        endpoint.appendContinuationItemsAction,
    );
    if (!isCommentsTarget(action.targetId)) continue;
    for (const item of list(action.continuationItems)) {
      const thread = record(item.commentThreadRenderer);
      const model = record(
        thread.commentViewModel?.commentViewModel ||
          thread.comment?.commentViewModel?.commentViewModel,
      );
      const entity = entities.get(model.commentKey),
        props = record(entity?.properties);
      const legacy = record(
        thread.comment?.commentRenderer || thread.commentRenderer,
      );
      let id = "",
        text = "";
      if (
        entity &&
        Number(props.replyLevel) === 0 &&
        typeof props.commentId === "string" &&
        props.commentId === model.commentId
      ) {
        id = props.commentId;
        text = textOf(props.content);
      } else if (typeof legacy.commentId === "string") {
        id = legacy.commentId;
        text = textOf(legacy.contentText);
      }
      if (id && text) messages.push({ id, text });
      const token =
        item.continuationItemRenderer?.continuationEndpoint?.continuationCommand
          ?.token;
      if (typeof token === "string") next = token;
    }
  }
  return { messages, next };
}
export function chatContinuation(
  value: unknown,
): { token: string; delay: number } | null {
  for (const item of list(value))
    for (const key of [
      "invalidationContinuationData",
      "timedContinuationData",
      "reloadContinuationData",
    ]) {
      const c = record(item[key]);
      if (typeof c.continuation === "string")
        return {
          token: c.continuation,
          delay: Number.isFinite(c.timeoutMs)
            ? Math.min(2147483647, Math.max(1000, c.timeoutMs))
            : 10000,
        };
    }
  return null;
}
export function chatMessage(value: unknown): DanmakuMessage | null {
  const r = record(value);
  if (typeof r.id !== "string" || r.isDeleted) return null;
  const text = textOf(r.message);
  if (!text) return null;
  const at = Number(r.timestampUsec) / 1000;
  return {
    id: r.id,
    text,
    ...(typeof r.authorExternalChannelId === "string"
      ? { authorId: r.authorExternalChannelId }
      : {}),
    ...(Number.isFinite(at) && at > 0 ? { at } : {}),
  };
}
export function parseChat(data: unknown): {
  actions: ChatAction[];
  next: ReturnType<typeof chatContinuation>;
} {
  const chat = record(record(data).continuationContents?.liveChatContinuation),
    actions: ChatAction[] = [];
  for (const a of list(chat.actions)) {
    const item =
      a.addChatItemAction?.item || a.replaceChatItemAction?.replacementItem;
    const message = chatMessage(
      item?.liveChatTextMessageRenderer || item?.liveChatPaidMessageRenderer,
    );
    if (message) actions.push({ type: "add", message });
    const id =
      a.markChatItemAsDeletedAction?.targetItemId ||
      a.removeChatItemAction?.targetItemId;
    if (typeof id === "string") actions.push({ type: "remove", id });
    const authorId = a.markChatItemsByAuthorAsDeletedAction?.externalChannelId;
    if (typeof authorId === "string")
      actions.push({ type: "remove-author", authorId });
  }
  return { actions, next: chatContinuation(chat.continuations) };
}
export function domChatAction(element: Element): ChatAction | null {
  const data = record((element as Element & { data?: unknown }).data),
    id = element.id || data.id;
  if (!id) return null;
  if (element.hasAttribute("is-deleted") || data.isDeleted)
    return { type: "remove", id };
  const parsed = chatMessage({ ...data, id });
  if (parsed) return { type: "add", message: parsed };
  const container = element.querySelector("#message");
  if (!container) return null;
  function read(node: Node): string {
    if (node.nodeType === 3) return node.textContent || "";
    if (node.nodeType === 1 && (node as Element).tagName === "IMG")
      return (
        (node as Element).getAttribute("alt") ||
        (node as Element).getAttribute("aria-label") ||
        t("[表情]")
      );
    return [...node.childNodes].map(read).join("");
  }
  const text = cleanText(read(container));
  return text ? { type: "add", message: { id, text } } : null;
}
