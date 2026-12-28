import { randomUUID } from "node:crypto";
import {
  Context,
  Controller,
  Get,
  HTTPResult,
  JSONBody,
  Parameter,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import { Logging } from "@antelopejs/interface-core/logging";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { TenantScopedModel } from "@antelopejs/interface-dms/tenant-scoped-model";
import { AuthRawUser } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";
import { belongsToTenant } from "../implementations/dms-auth/services";
import { isPlatformPage, userCanAccessPage } from "../implementations/dms/page";
import { extractSessionClaims } from "../pages/account";
import {
  addDevReloadListener,
  DEV_RELOAD_TOPIC,
  isDevReloadEnabled,
} from "../store/frontend";
import {
  detachSessionFeed,
  feedRequestSchema,
  feedTargetOf,
  requestSessionId,
  SESSION_HEADER,
  buildMemberMenuTopic,
  buildMenuTopic,
  buildUserNotificationTopic,
  EVERY_TENANT,
  getPageTopics,
  getPresenceTracker,
  getRealtimeBroker,
  isEventForTenant,
  MENU_BROADCAST_TOPIC,
  openSseStream,
  type PresenceActor,
  subscribeRealtime,
  type TenantView,
  viewedPresenceEntry,
  getConnectionInfo,
  getSessionInfo,
  getSessionSubscriptions,
  registerConnection,
  registerSession,
  type SessionInfo,
  setSessionPage,
  unregisterConnection,
  unregisterSession,
} from "../realtime";
import { isTableViewPresenceTopic } from "../realtime/table-view/index";
import { endSessionWithoutAccess, watchStreamAccess } from "./realtime-access";

const REALTIME_BASE = "/api/realtime";
const HELLO_EVENT = "hello";
const SNAPSHOT_EVENT = "snapshot";
/** A session's frame on a shared connection, enveloped with its session id. */
const SESSION_EVENT = "session";
/** Tells a tab its session on a shared connection was ended. */
const SESSION_ENDED_EVENT = "session-ended";
/** The browser connection a tab opens its session on. */
const CONNECTION_HEADER = "x-realtime-connection";

type RealtimeAck = { ok: boolean };

/** A tab's session opened on its browser's connection. */
interface SessionGreeting extends RealtimeAck {
  sessionId?: string;
  menuTopics?: string[];
  /**
   * The topic the connection carries the backend's reload signal under,
   * outside production: the browser follows it rather than a reload stream
   * of its own.
   */
  devReloadTopic?: string;
}

/**
 * A page subscription's answer: the page's topics whose events the browser
 * reads its page's data again on, so not the presence on its tables' rows.
 */
interface PageSubscriptionAck extends RealtimeAck {
  topics: string[];
  /**
   * How long ago each topic last had an event the session would have received
   * (ms): the browser reads again what it last read before that. A topic the
   * server cannot tell is left out. Durations, since clocks differ.
   */
  changedAgo?: Record<string, number>;
}

/** Who a page request was made as: the stream it names must be theirs. */
export interface RealtimeRequester {
  userId: string;
  tenantId: string;
}

interface PresenceRequestBody {
  pageId?: string;
  topic?: string;
  key?: string;
}

const buildActor = (user: User): PresenceActor => ({
  id: user._id,
  displayName: user.name || user.email,
});

const isValidPresenceBody = (
  body: unknown,
): body is { pageId: string; topic: string; key: string } => {
  if (!body || typeof body !== "object") return false;
  const candidate: PresenceRequestBody = body;
  return (
    typeof candidate.pageId === "string" &&
    typeof candidate.topic === "string" &&
    typeof candidate.key === "string"
  );
};

export const menuTopicsFor = (
  tenantId: string | undefined,
  userId: string | undefined,
): string[] => {
  if (!tenantId) return [MENU_BROADCAST_TOPIC];
  const topics = [MENU_BROADCAST_TOPIC, buildMenuTopic(tenantId)];
  if (userId) topics.push(buildMemberMenuTopic(tenantId, userId));
  return topics;
};

const computeDesiredTopics = (sessionId: string): Set<string> => {
  const info = getSessionInfo(sessionId);
  const topics = new Set<string>();
  if (!info) return topics;
  if (info.user) topics.add(buildUserNotificationTopic(info.user._id));
  for (const topic of menuTopicsFor(info.tenantId, info.user?._id))
    topics.add(topic);
  if (info.pageId) {
    for (const topic of getPageTopics(info.pageId)) topics.add(topic);
  }
  return topics;
};

/**
 * The tenants whose events the session receives on `topic`: its own, or every
 * tenant on the topics of a platform page, which lists every tenant's data
 * whichever workspace the owner has open.
 */
const tenantViewOn = (info: SessionInfo, topic: string): TenantView =>
  info.isOnPlatformPage && info.pageId && getPageTopics(info.pageId).has(topic)
    ? EVERY_TENANT
    : info.tenantId;

const topicAges = (sessionId: string, topics: string[]) => {
  const info = getSessionInfo(sessionId);
  if (!info) return undefined;
  const broker = getRealtimeBroker();
  return Object.fromEntries(
    topics.flatMap((topic): Array<[string, number]> => {
      const since = broker.unchangedSince(topic, tenantViewOn(info, topic));
      return since === undefined ? [] : [[topic, Date.now() - since]];
    }),
  );
};

const applySessionTopics = async (
  sessionId: string,
  refreshSnapshots = false,
): Promise<void> => {
  const info = getSessionInfo(sessionId);
  const subscriptions = getSessionSubscriptions(sessionId);
  if (!info || !subscriptions) return;
  const desired = computeDesiredTopics(sessionId);
  for (const [topic, unsubscribe] of subscriptions) {
    if (desired.has(topic)) continue;
    unsubscribe();
    subscriptions.delete(topic);
  }
  const accessTopics = new Set(menuTopicsFor(info.tenantId, info.user?._id));
  const added = [...desired].filter((topic) => !subscriptions.has(topic));
  for (const topic of added) {
    subscriptions.set(
      topic,
      subscribeRealtime(topic, (event) => {
        if (!isEventForTenant(event, tenantViewOn(info, topic))) return;
        info.send(event.topic, event);
        if (!accessTopics.has(topic)) return;
        fireAndForget(
          endSessionWithoutAccess(sessionId),
          "realtime access check",
        );
      }),
    );
  }
  const presence = getPresenceTracker();
  for (const topic of refreshSnapshots ? desired : added) {
    const entries = await presence.snapshotForTopic(
      topic,
      tenantViewOn(info, topic),
    );
    info.send(SNAPSHOT_EVENT, {
      topic,
      entries: entries.map(viewedPresenceEntry),
    });
  }
};

const cleanupSession = async (sessionId: string): Promise<void> => {
  const subscriptions = unregisterSession(sessionId);
  for (const unsubscribe of subscriptions.values()) unsubscribe();
  await getPresenceTracker().releaseAllForSession(sessionId);
};

/**
 * Puts the session on `pageId`, once it is known to be the requester's own.
 * Another user's session is left as it is. Answers false too when the session
 * ended meanwhile.
 *
 * A session keeps the tenant it was opened with, while the browser may have
 * switched workspace since, in this tab or another: its page requests then
 * carry the new tenant. Subscribing the old session would deliver the previous
 * workspace's events to the new one's page, so the session is ended instead,
 * and the client opens one in the current workspace.
 */
export const ensureSessionOnPage = async (
  sessionId: string,
  pageId: string,
  requester: RealtimeRequester,
): Promise<boolean> => {
  const info = getSessionInfo(sessionId);
  if (!info || info.user?._id !== requester.userId) return false;
  if (info.tenantId !== requester.tenantId) {
    await info.close();
    return false;
  }
  if (info.pageId === pageId) return true;
  if (info.pageId) {
    await getPresenceTracker().releaseAllForSession(sessionId);
  }
  setSessionPage(sessionId, pageId, isPlatformPage(pageId));
  await applySessionTopics(sessionId, true);
  return getSessionInfo(sessionId) !== undefined;
};

export class RealtimeController extends Controller(REALTIME_BASE) {
  /**
   * One stream per browser, shared by its tabs: a tab opens its session on it
   * with `POST /session`, and the stream carries each session's frames inside
   * a `session` event that names it. Ending the stream ends its sessions. The
   * server ends it once the sign-in session it was opened with is gone.
   */
  @Get("/connection")
  async connectionStream(
    @Context() ctx: RequestContext,
    @AuthRawUser() user: User,
  ): Promise<void> {
    const connectionId = randomUUID();
    const stream = openSseStream(ctx);
    registerConnection(connectionId, {
      userId: user._id,
      signInSessionId: extractSessionClaims(ctx).sessionId,
      send: stream.send,
      close: stream.close,
    });
    stream.send(HELLO_EVENT, { connectionId, ts: Date.now() });

    const stopDevReload = addDevReloadListener((type) =>
      stream.send(DEV_RELOAD_TOPIC, {
        topic: DEV_RELOAD_TOPIC,
        type,
        ts: Date.now(),
      }),
    );
    const stopWatching = watchStreamAccess(connectionId, user._id);
    stream.onClose(async () => {
      stopDevReload();
      stopWatching();
      const sessionIds = unregisterConnection(connectionId);
      await Promise.all(
        sessionIds.map((sessionId) =>
          cleanupSession(sessionId).catch((error: unknown) =>
            Logging.Warn("Realtime: cleanupSession failed", error),
          ),
        ),
      );
    });
  }

  /**
   * Opens a tab's session on a shared connection. The session takes this
   * request's tenant, so tabs on different workspaces share one connection.
   * Its frames may reach the browser before this answer does. The connection
   * comes in the `x-realtime-connection` header, which the dashboard's proxy
   * relays by name, like `x-realtime-session`. A connection this instance does
   * not know answers `ok: false`: the browser then reopens its connection. A
   * user who does not belong to the tenant is refused with 403.
   */
  @Post("/session")
  async openSession(
    @Context() ctx: RequestContext,
    @Parameter(CONNECTION_HEADER, "header") connectionId: string | undefined,
    @AuthRawUser() user: User,
  ): Promise<SessionGreeting> {
    const connection = connectionId
      ? getConnectionInfo(connectionId)
      : undefined;
    if (!connectionId || !connection) return { ok: false };

    assert(connection.userId === user._id, 403, "error.forbidden");
    const sessionId = randomUUID();
    const tenantId = getRequestTenantId(ctx);
    const send: SessionInfo["send"] = (eventName, data) =>
      connection.send(SESSION_EVENT, { sessionId, event: eventName, data });
    registerSession(sessionId, {
      user,
      tenantId,
      signInSessionId: extractSessionClaims(ctx).sessionId,
      connectionId,
      send,
      close: async () => {
        send(SESSION_ENDED_EVENT, { sessionId });
        await cleanupSession(sessionId);
      },
    });
    if (!(await belongsToTenant(user, tenantId))) {
      await cleanupSession(sessionId);
      throw new HTTPResult(403, "error.not_a_member");
    }
    void applySessionTopics(sessionId).catch((error: unknown) => {
      if (!getSessionInfo(sessionId)) return;
      Logging.Warn("Realtime: applySessionTopics failed", error);
    });
    return {
      ok: true,
      sessionId,
      menuTopics: menuTopicsFor(tenantId, user._id),
      devReloadTopic: isDevReloadEnabled() ? DEV_RELOAD_TOPIC : undefined,
    };
  }

  /**
   * Ends a session of a shared connection: its tab is gone, or opened another.
   * The connection and the other sessions on it stay open. Like
   * `POST /session`, it names the connection in `x-realtime-connection`: only
   * a session on that connection is ended.
   */
  @Post("/session/close")
  async closeSession(
    @Parameter(CONNECTION_HEADER, "header") connectionId: string | undefined,
    @Parameter(SESSION_HEADER, "header") sessionId: string | undefined,
    @AuthRawUser() user: User,
  ): Promise<RealtimeAck> {
    const info = sessionId ? getSessionInfo(sessionId) : undefined;
    if (!sessionId || !info || info.user?._id !== user._id)
      return { ok: false };
    if (!connectionId || info.connectionId !== connectionId) {
      return { ok: false };
    }
    await cleanupSession(sessionId);
    return { ok: true };
  }

  /**
   * Ends a feed a route attached to the tab's session (see
   * `attachSessionFeed`): its tab no longer follows it. The session and its
   * other feeds stay.
   */
  @Post("/feed/close")
  closeFeed(
    @Context() ctx: RequestContext,
    @JSONBody() body: unknown,
    @AuthRawUser() user: User,
  ): RealtimeAck {
    const request = feedRequestSchema.safeParse(body);
    const target =
      request.success && feedTargetOf(ctx, request.data.feed, user._id);
    return { ok: !!target && detachSessionFeed(target.sessionId, target.feed) };
  }

  @Post("/subscribe/:pageId")
  async subscribePage(
    @Context() ctx: RequestContext,
    @Parameter("pageId", "param") pageId: string,
    @TenantScopedModel(RoleModel) roleModel: RoleModel,
    @TenantScopedModel(TenantMemberModel) memberModel: TenantMemberModel,
    @AuthRawUser() user: User,
  ): Promise<PageSubscriptionAck> {
    const sessionId = requestSessionId(ctx);
    if (!sessionId || !getSessionInfo(sessionId)) {
      return { ok: false, topics: [] };
    }
    const tenantId = getRequestTenantId(ctx);
    const canAccess = await userCanAccessPage(
      user,
      pageId,
      memberModel,
      roleModel,
      tenantId,
    );
    assert(canAccess, 403, "error.forbidden");
    if (
      !(await ensureSessionOnPage(sessionId, pageId, {
        userId: user._id,
        tenantId,
      }))
    ) {
      return { ok: false, topics: [] };
    }
    const topics = [...getPageTopics(pageId)].filter(
      (topic) => !isTableViewPresenceTopic(topic),
    );
    return { ok: true, topics, changedAgo: topicAges(sessionId, topics) };
  }

  @Post("/unsubscribe")
  async unsubscribePage(
    @Parameter(SESSION_HEADER, "header") sessionId: string | undefined,
    @AuthRawUser() user: User,
  ): Promise<RealtimeAck> {
    const info = sessionId ? getSessionInfo(sessionId) : undefined;
    if (!sessionId || !info || info.user?._id !== user._id)
      return { ok: false };
    if (info.pageId) {
      await getPresenceTracker().releaseAllForSession(sessionId);
    }
    setSessionPage(sessionId, undefined);
    await applySessionTopics(sessionId);
    return { ok: true };
  }

  @Post("/acquire")
  async acquire(
    @Context() ctx: RequestContext,
    @JSONBody() body: unknown,
    @TenantScopedModel(RoleModel) roleModel: RoleModel,
    @TenantScopedModel(TenantMemberModel) memberModel: TenantMemberModel,
    @AuthRawUser() user: User,
  ): Promise<RealtimeAck> {
    const sessionId = requestSessionId(ctx);
    if (!sessionId || !isValidPresenceBody(body)) return { ok: false };
    if (!getPageTopics(body.pageId).has(body.topic)) return { ok: false };
    const tenantId = getRequestTenantId(ctx);
    const canAccess = await userCanAccessPage(
      user,
      body.pageId,
      memberModel,
      roleModel,
      tenantId,
    );
    if (!canAccess) return { ok: false };
    if (
      !(await ensureSessionOnPage(sessionId, body.pageId, {
        userId: user._id,
        tenantId,
      }))
    ) {
      return { ok: false };
    }
    await getPresenceTracker().acquire(sessionId, body.topic, body.key, {
      actor: buildActor(user),
      tenantId,
    });
    return { ok: true };
  }

  @Post("/release")
  async release(
    @Context() ctx: RequestContext,
    @JSONBody() body: unknown,
    @TenantScopedModel(RoleModel) roleModel: RoleModel,
    @TenantScopedModel(TenantMemberModel) memberModel: TenantMemberModel,
    @AuthRawUser() user: User,
  ): Promise<RealtimeAck> {
    const sessionId = requestSessionId(ctx);
    if (!sessionId || !isValidPresenceBody(body)) return { ok: false };
    if (!getPageTopics(body.pageId).has(body.topic)) return { ok: false };
    const canAccess = await userCanAccessPage(
      user,
      body.pageId,
      memberModel,
      roleModel,
      getRequestTenantId(ctx),
    );
    if (!canAccess) return { ok: false };
    await getPresenceTracker().release(
      sessionId,
      body.topic,
      body.key,
      user._id,
    );
    return { ok: true };
  }
}
