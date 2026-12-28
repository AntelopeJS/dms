import {
  Context,
  Controller,
  Get,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import type {
  ActivityFeedItem,
  ActivityFeedResponse,
} from "@antelopejs/interface-dms/base";
import { AuthUser } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
import {
  PublishMessage,
  type RealtimeMessage,
  SubscribeMessage,
} from "@antelopejs/interface-dms/realtime";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";

export const REALTIME_DEMO_API = "/api/playground/realtime";
/** Bound to the realtime page with RegisterPageTopic, read by a Vue component. */
export const PINGS_TOPIC = "playground:pings";
/** Published by the backend subscriber, read by the page's activity feed. */
export const RECEIVED_TOPIC = "playground:pings-received";
const PING_TYPE = "ping";
const RECEIVED_SIZE = 20;

/** The pings the backend received, the latest first, by the workspace each came from. */
const received = new Map<string, ActivityFeedItem[]>();

function onPing(message: RealtimeMessage): void {
  const { tenantId } = message;
  if (tenantId === undefined) return;
  const item: ActivityFeedItem = {
    id: String(message.ts),
    icon: "i-ph-ear",
    title: `${message.type} on ${message.topic}`,
    detail: `actorId ${message.actorId ?? "none"}, payload ${JSON.stringify(message.payload ?? {})}`,
    date: new Date(message.ts).toISOString(),
  };
  const earlier = received.get(tenantId) ?? [];
  received.set(tenantId, [item, ...earlier].slice(0, RECEIVED_SIZE));
  fireAndForget(
    PublishMessage(RECEIVED_TOPIC, PING_TYPE, { tenantId }),
    "realtime demo refresh",
  );
}

SubscribeMessage(PINGS_TOPIC, onPing);

interface PingResult {
  published: boolean;
}

export class RealtimeDemoController extends Controller(REALTIME_DEMO_API) {
  @Post("ping")
  async ping(
    @Context() ctx: RequestContext,
    @AuthUser() user: User,
  ): Promise<PingResult> {
    await PublishMessage(PINGS_TOPIC, PING_TYPE, {
      payload: { at: Date.now(), from: user.name },
      actorId: user._id,
      tenantId: getRequestTenantId(ctx),
    });
    return { published: true };
  }

  @Get("received")
  list(
    @Context() ctx: RequestContext,
    @AuthUser() _user: User,
  ): ActivityFeedResponse {
    const items = received.get(getRequestTenantId(ctx)) ?? [];
    return { items, count: items.length };
  }
}
