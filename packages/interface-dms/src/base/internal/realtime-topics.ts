import { RegisterPageTopic } from "../../realtime";
import type { CreatedPage } from "../../types";

/**
 * The topics a block's `realtimeTopic` option names, as a list.
 *
 * @internal
 */
export function normalizeRealtimeTopics(
  topic: string | string[] | undefined,
): string[] {
  if (!topic) return [];
  return Array.isArray(topic) ? topic : [topic];
}

/**
 * Bind the topics a block refetches on to the page it is placed on: they are
 * the allowlist a session's subscriptions are checked against. Registered from
 * the builder's own creation step, so the module whose page it is owns them.
 *
 * @internal
 */
export function attachRealtimeTopicsHook<
  TBuilder extends {
    blockCreated(callback: (page: CreatedPage) => void): TBuilder;
  },
>(builder: TBuilder, topic: string | string[] | undefined): TBuilder {
  const topics = normalizeRealtimeTopics(topic);
  if (topics.length === 0) return builder;
  return builder.blockCreated((parentPage) => {
    const parentInfo = parentPage.pageInfo;
    if (!parentInfo) return;
    for (const entry of topics) {
      RegisterPageTopic(parentInfo.fullId, entry);
    }
  });
}
