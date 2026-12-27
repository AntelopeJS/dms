import type {
  PublishMessageOptions,
  RealtimeMessageHandler,
} from "@antelopejs/interface-dms/realtime";
import {
  getRealtimeBroker,
  registerPageTopic,
  subscribeRealtime,
  unregisterPageTopic,
} from "../../realtime";
import type { Unsubscribe } from "../../realtime";

interface PageTopicBinding {
  pageId: string;
  topic: string;
}

const messageSubscriptions = new Map<string, Unsubscribe>();

const pageTopicBindings = new Map<string, PageTopicBinding>();

function isStillBound({ pageId, topic }: PageTopicBinding): boolean {
  return [...pageTopicBindings.values()].some(
    (binding) => binding.pageId === pageId && binding.topic === topic,
  );
}

export namespace internal {
  export const RegisterPageTopic = {
    register: (id: string, pageId: string, topic: string): void => {
      pageTopicBindings.set(id, { pageId, topic });
      registerPageTopic(pageId, topic);
    },
    unregister: (id: string): void => {
      const binding = pageTopicBindings.get(id);
      if (!binding) return;
      pageTopicBindings.delete(id);
      if (isStillBound(binding)) return;
      unregisterPageTopic(binding.pageId, binding.topic);
    },
  };

  export const SubscribeMessage = {
    register: (
      id: string,
      topic: string,
      handler: RealtimeMessageHandler,
    ): void => {
      messageSubscriptions.get(id)?.();
      messageSubscriptions.set(id, subscribeRealtime(topic, handler));
    },
    unregister: (id: string): void => {
      messageSubscriptions.get(id)?.();
      messageSubscriptions.delete(id);
    },
  };
}

export async function PublishMessage(
  topic: string,
  type: string,
  options?: PublishMessageOptions,
): Promise<void> {
  await getRealtimeBroker().publish({
    topic,
    type,
    payload: options?.payload,
    actorId: options?.actorId,
    tenantId: options?.tenantId,
    ts: Date.now(),
  });
}
