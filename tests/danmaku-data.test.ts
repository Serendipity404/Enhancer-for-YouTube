// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import {
  cleanText,
  textOf,
  commentSeed,
  liveSeed,
  dataVideoId,
  parseComments,
  parseChat,
  domChatAction,
  chatContinuation,
} from "../src/danmaku-data";
import {
  watchData,
  commentPage,
  chatPage,
  continuation,
} from "./danmaku-fixtures";
describe("弹幕数据安全解析", () => {
  it("读取当前视频和主评论种子，不使用回复 token", () => {
    const d = watchData();
    expect(dataVideoId(d)).toBe("one");
    expect(commentSeed(d)).toBe("seed-one");
    expect(parseComments(commentPage(["a"], "top-next")).next).toBe("top-next");
  });
  it("移动站从评论面板种子读取主评论及下一页", () => {
    const targetId = "engagement-panel-comments-section";
    const watch = { engagementPanels: [{
      engagementPanelSectionListRenderer: { content: { sectionListRenderer: {
        contents: [{ itemSectionRenderer: { targetId, contents: [continuation("mobile-seed")] } }],
      } } },
    }] };
    expect(commentSeed(watch)).toBe("mobile-seed");
    const page = commentPage(["mobile-comment"], "mobile-next");
    page.onResponseReceivedEndpoints[0].reloadContinuationItemsCommand.targetId = targetId;
    expect(parseComments(page)).toEqual({
      messages: [{ id: "mobile-comment", text: "text-mobile-comment" }],
      next: "mobile-next",
    });
  });
  it("按 commentKey 和 commentId 关联当前主线程的现代实体", () => {
    const d = commentPage(["a", "b"]);
    d.frameworkUpdates.entityBatchUpdate.mutations.reverse();
    expect(parseComments(d).messages.map((x) => x.id)).toEqual(["a", "b"]);
  });
  it("丢弃回复实体和线程 ID 不匹配的实体", () => {
    const d = commentPage(["a", "b"]);
    d.frameworkUpdates.entityBatchUpdate.mutations[0].payload.commentEntityPayload.properties.replyLevel = 1;
    d.frameworkUpdates.entityBatchUpdate.mutations[1].payload.commentEntityPayload.properties.commentId =
      "other";
    expect(parseComments(d).messages).toEqual([]);
  });
  it("忽略不被主线程引用的实体", () => {
    const d = commentPage(["a", "reply"]);
    d.onResponseReceivedEndpoints[0].reloadContinuationItemsCommand.continuationItems.splice(
      1,
      1,
    );
    expect(parseComments(d).messages.map((x) => x.id)).toEqual(["a"]);
  });
  it("兼容旧 commentRenderer，不递归采集回复", () => {
    const d = {
      onResponseReceivedActions: [
        {
          appendContinuationItemsAction: {
            targetId: "comments-section",
            continuationItems: [
              {
                commentThreadRenderer: {
                  comment: {
                    commentRenderer: {
                      commentId: "old",
                      contentText: { runs: [{ text: "旧评论" }] },
                    },
                  },
                  replies: {
                    commentRenderer: {
                      commentId: "reply",
                      contentText: { simpleText: "不采集" },
                    },
                  },
                },
              },
              continuation("top"),
            ],
          },
        },
      ],
    };
    expect(parseComments(d)).toEqual({
      messages: [{ id: "old", text: "旧评论" }],
      next: "top",
    });
  });
  it("不采集无关 targetId 的 continuation", () => {
    const d = commentPage(["a"], "next");
    d.onResponseReceivedEndpoints[0].reloadContinuationItemsCommand.targetId =
      "reply-section";
    expect(parseComments(d)).toEqual({ messages: [], next: null });
  });
  it("保留纯文本 HTML，不执行或创建 HTML", () => {
    expect(textOf({ runs: [{ text: "<img onerror=alert(1)>" }] })).toBe(
      "<img onerror=alert(1)>",
    );
  });
  it("去除双向控制符并按 Unicode 字符限长，不截断代理对", () => {
    expect(cleanText(" 你好\n世界\u202e! ")).toBe("你好 世界 !");
    expect(Array.from(cleanText("😀".repeat(140)))).toHaveLength(120);
  });
  it("表情转换为可读文字", () => {
    expect(
      textOf({
        runs: [
          { text: "hi " },
          { emoji: { shortcuts: [":wave:"] } },
          {
            emoji: {
              image: {
                accessibility: { accessibilityData: { label: "微笑" } },
              },
            },
          },
        ],
      }),
    ).toBe("hi :wave:微笑");
  });
  it("提取直播种子，跳过官方聊天回放", () => {
    const d = watchData("live", true);
    expect(liveSeed(d)).toBe("live-seed");
    const chat =
      d.contents.twoColumnWatchNextResults.conversationBar!.liveChatRenderer;
    (chat as any).isReplay = true;
    expect(liveSeed(d)).toBeNull();
  });
  it("直播只接受有文本的消息，解析删除与作者撤回", () => {
    const d = chatPage(["a"], 10000, [
      {
        addChatItemAction: {
          item: {
            liveChatPaidMessageRenderer: {
              id: "paid",
              message: { simpleText: "谢谢" },
            },
          },
        },
      },
      {
        addChatItemAction: {
          item: { liveChatMembershipItemRenderer: { id: "system" } },
        },
      },
      { removeChatItemAction: { targetItemId: "a" } },
      { markChatItemsByAuthorAsDeletedAction: { externalChannelId: "author" } },
    ]);
    expect(parseChat(d).actions.map((a) => a.type)).toEqual([
      "add",
      "add",
      "remove",
      "remove-author",
    ]);
  });
  it("未知响应返回空数据，不捏造消息", () => {
    expect(parseComments(null)).toEqual({ messages: [], next: null });
    expect(parseChat({})).toEqual({ actions: [], next: null });
    expect(commentSeed(null)).toBeNull();
  });
  it("尊重服务端间隔并设置最小一秒", () => {
    expect(
      chatContinuation([
        { timedContinuationData: { continuation: "x", timeoutMs: 5 } },
      ])?.delay,
    ).toBe(1000);
    expect(
      chatContinuation([
        {
          invalidationContinuationData: {
            continuation: "x",
            timeoutMs: 180000,
          },
        },
      ])?.delay,
    ).toBe(180000);
  });
  it("DOM 读取消息正文和图片 alt，不包含作者名", () => {
    const e = document.createElement("yt-live-chat-text-message-renderer");
    e.id = "id";
    e.innerHTML =
      '<span id="author">not included</span><span id="message">hello <img alt=":wave:"></span>';
    expect(domChatAction(e)).toEqual({
      type: "add",
      message: { id: "id", text: "hello :wave:" },
    });
    e.setAttribute("is-deleted", "");
    expect(domChatAction(e)).toEqual({ type: "remove", id: "id" });
  });
});
