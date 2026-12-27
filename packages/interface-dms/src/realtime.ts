import { randomUUID } from "node:crypto";
import {
  GetResponsibleModule,
  InterfaceFunction,
  RegisteringProxy,
} from "@antelopejs/interface-core";

/** What {@link PublishMessage} sends with a message besides its type. */
export interface PublishMessageOptions {
  /**
   * Data for the subscribers. A paused live page reads `ids`, else `count`, to
   * count what it missed.
   */
  payload?: Record<string, unknown>;
  /**
   * Id of the user who caused the message, so a client can ignore its own. An
   * open form does not warn its user about a change they made themselves.
   */
  actorId?: string;
  /**
   * The tenant (workspace) the message is about. A message published with it
   * reaches only the page sessions of that tenant; without it, the message is
   * global and reaches every session subscribed to the topic, whatever their
   * tenant.
   *
   * Pass it whenever the topic carries one workspace's data — a row changed, a
   * send finished, a run completed — so the other workspaces' pages neither
   * refetch nor count the message as missed.
   */
  tenantId?: string;
}

/** One message delivered to a {@link SubscribeMessage} handler. */
export interface RealtimeMessage {
  topic: string;
  /** Tells apart a topic's events, as given to {@link PublishMessage}. */
  type: string;
  payload?: NonNullable<PublishMessageOptions["payload"]>;
  /** Id of the user who caused the message, when the publisher named one. */
  actorId?: string;
  /**
   * The tenant the message was published for, absent on a global message. A
   * {@link SubscribeMessage} handler receives the messages of every tenant
   * and filters on this field itself when it serves one.
   */
  tenantId?: string;
  /** When it was published, in milliseconds since the epoch. */
  ts: number;
}

/**
 * Receives each message of a {@link SubscribeMessage} subscription. A throw or
 * a rejected promise is logged and never reaches the publisher.
 */
export type RealtimeMessageHandler = (message: RealtimeMessage) => void;

/** Ends the subscription; calling it again is a no-op. */
export type UnsubscribeMessage = () => void;

/**
 * @internal
 */
export namespace internal {
  export const RegisterPageTopic = new RegisteringProxy<
    (id: string, pageId: string, topic: string) => void
  >();

  export const SubscribeMessage = new RegisteringProxy<
    (id: string, topic: string, handler: RealtimeMessageHandler) => void
  >();
}

/** Names the binding module, so one that unloads leaves another's binding of the topic. */
function pageTopicId(pageId: string, topic: string): string {
  return JSON.stringify([pageId, topic, GetResponsibleModule()]);
}

/**
 * Bind `topic` to the page `pageId`, so the sessions on that page receive what
 * is published on it. `pageId` is the page's `fullId`, not its slug. Binding
 * the same topic to a page twice has no further effect.
 *
 * The binding belongs to the module that registers it: it is removed when that
 * module is unloaded, and it outlives a reload of the DMS module. A topic that
 * several modules bind to a page stays bound until the last of them unloads.
 */
export const RegisterPageTopic = (pageId: string, topic: string): void => {
  internal.RegisterPageTopic.register(
    pageTopicId(pageId, topic),
    pageId,
    topic,
  );
};

/**
 * Publish a message on `topic`. The page sessions bound to the topic refetch
 * on it; with `options.tenantId` only those of that tenant do, without it the
 * message is global. A session on a module's page, which only platform owners
 * open, receives the messages of every tenant.
 *
 * Resolves once the broker has the message, without saying who received it. A
 * message on a topic no page registered still reaches backend subscribers.
 */
export const PublishMessage =
  InterfaceFunction<
    (
      topic: string,
      type: string,
      options?: PublishMessageOptions,
    ) => Promise<void>
  >();

/**
 * Receive every message published on `topic`, whichever instance published it
 * and whichever tenant it names (see {@link RealtimeMessage.tenantId}):
 * the subscription rides the same broker as {@link PublishMessage}, so what one
 * instance publishes reaches the subscribers of every other.
 *
 * The read half of the message interface. {@link PublishMessage} alone lets a
 * module feed the DMS's own streams; paired with this, a module can serve
 * realtime channels of its own — its endpoint subscribes here, the DMS carries
 * the messages — instead of bringing a second broker for the same job.
 *
 * Handlers are called on the delivering instance's event loop and must not
 * throw. Delivery is fire-and-forget: there is no replay, a message published
 * while nobody was subscribed is gone.
 *
 * The subscription is removed automatically when the registering module is
 * unloaded.
 */
export function SubscribeMessage(
  topic: string,
  handler: RealtimeMessageHandler,
): UnsubscribeMessage {
  const id = randomUUID();
  internal.SubscribeMessage.register(id, topic, handler);
  return () => internal.SubscribeMessage.unregister(id);
}
