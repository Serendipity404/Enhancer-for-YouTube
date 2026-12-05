export function continuation(token: string) {
  return {
    continuationItemRenderer: {
      continuationEndpoint: { continuationCommand: { token } },
    },
  };
}
export function watchData(id = "one", live = false) {
  return {
    currentVideoEndpoint: { watchEndpoint: { videoId: id } },
    contents: {
      twoColumnWatchNextResults: {
        results: {
          results: {
            contents: [
              {
                itemSectionRenderer: {
                  targetId: "comments-section",
                  contents: [continuation("seed-" + id)],
                },
              },
            ],
          },
        },
        ...(live
          ? {
              conversationBar: {
                liveChatRenderer: {
                  continuations: [
                    { reloadContinuationData: { continuation: "live-seed" } },
                  ],
                },
              },
            }
          : {}),
      },
    },
  };
}
export function commentPage(ids = ["a"], next?: string) {
  return {
    onResponseReceivedEndpoints: [
      {
        reloadContinuationItemsCommand: {
          targetId: "comments-section",
          continuationItems: [
            ...ids.map((id) => ({
              commentThreadRenderer: {
                commentViewModel: {
                  commentViewModel: { commentKey: "key-" + id, commentId: id },
                },
                replies: { contents: [continuation("reply-" + id)] },
              },
            })),
            ...(next ? [continuation(next)] : []),
          ],
        },
      },
    ],
    frameworkUpdates: {
      entityBatchUpdate: {
        mutations: ids.map((id) => ({
          payload: {
            commentEntityPayload: {
              key: "key-" + id,
              properties: {
                commentId: id,
                replyLevel: 0,
                content: { content: "text-" + id },
              },
            },
          },
        })),
      },
    },
  };
}
export function chatPage(
  ids = ["a"],
  timeoutMs = 10000,
  extra: unknown[] = [],
) {
  return {
    continuationContents: {
      liveChatContinuation: {
        actions: [
          ...ids.map((id) => ({
            addChatItemAction: {
              item: {
                liveChatTextMessageRenderer: {
                  id,
                  message: { runs: [{ text: "text-" + id }] },
                  timestampUsec: String(Date.now() * 1000),
                },
              },
            },
          })),
          ...extra,
        ],
        continuations: [
          {
            invalidationContinuationData: {
              continuation: "live-next",
              timeoutMs,
            },
          },
        ],
      },
    },
  };
}
export const response = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
