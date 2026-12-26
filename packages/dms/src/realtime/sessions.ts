import type { RequestContext } from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { z } from "zod";
import type { RealtimeEvent, Unsubscribe } from "./broker";
import type { SseStream } from "./sse";

export type SessionSend = SseStream["send"];
export type SessionClose = () => Promise<void>;

export interface SessionInfo {
  user?: User;
  tenantId?: string;
  pageId?: string;
  /**
   * Whether `pageId` is a platform page (a module's, owner-only): it lists the
   * data of every tenant, so its topics bring the session every tenant's
   * events, whichever tenant the session was opened in.
   */
  isOnPlatformPage?: boolean;
  /** The sign-in session of the request that opened this one. */
  signInSessionId?: string;
  /** The browser connection the session rides on, shared by its tabs. */
  connectionId: string;
  send: SessionSend;
  /**
   * Ends this session alone: it leaves the registry, and its tab is told on
   * the shared stream to open a new one. The connection and the other tabs'
   * sessions on it stay open.
   */
  close: SessionClose;
}

/**
 * One browser's stream, shared by the sessions of its tabs: a session per tab
 * keeps its own page, topics and presence, and only the transport is shared.
 */
export interface ConnectionInfo {
  userId: string;
  /** The sign-in session of the request that opened the stream. */
  signInSessionId?: string;
  send: SessionSend;
  /** Ends the stream; its close handlers end the sessions riding on it. */
  close: SessionClose;
}

interface SessionState {
  info: SessionInfo;
  subscriptions: Map<string, Unsubscribe>;
  feeds: Map<string, Unsubscribe>;
}

interface ConnectionState {
  info: ConnectionInfo;
  sessionIds: Set<string>;
}

const sessions = new Map<string, SessionState>();
const connections = new Map<string, ConnectionState>();

export function registerSession(sessionId: string, info: SessionInfo): void {
  sessions.set(sessionId, {
    info,
    subscriptions: new Map(),
    feeds: new Map(),
  });
  connections.get(info.connectionId)?.sessionIds.add(sessionId);
}

export function unregisterSession(sessionId: string): Map<string, Unsubscribe> {
  const state = sessions.get(sessionId);
  sessions.delete(sessionId);
  if (state) {
    connections.get(state.info.connectionId)?.sessionIds.delete(sessionId);
    for (const stop of state.feeds.values()) stop();
  }
  return state?.subscriptions ?? new Map<string, Unsubscribe>();
}

/** The frame a session feed sends: a realtime event under the feed's id. */
const FEED_EVENT = "feed";

/**
 * What a route sends the session's tab on a feed it attached: `type` and
 * `payload` arrive as a realtime event whose topic is the feed's id.
 */
export type FeedSend = (
  type: string,
  payload: RealtimeEvent["payload"],
) => void;

/** Sends on `feed` of the session `info`, as {@link FeedSend} says. */
function feedSender(info: SessionInfo, feed: string): FeedSend {
  return (type, payload) =>
    info.send(FEED_EVENT, { topic: feed, type, payload, ts: Date.now() });
}

/**
 * Keeps a feed open on the session under `feed` until the session ends or
 * {@link detachSessionFeed} ends it: `stop` then ends it. A feed attached
 * again under the same id ends the one it replaces. Answers false, and stops
 * the feed, when the session has gone meanwhile.
 */
export function attachSessionFeed(
  sessionId: string,
  feed: string,
  stop: Unsubscribe,
): boolean {
  const state = sessions.get(sessionId);
  if (!state) {
    stop();
    return false;
  }
  state.feeds.get(feed)?.();
  state.feeds.set(feed, stop);
  return true;
}

/** The body of a request that attaches or closes a feed: the feed's id, chosen by the tab. */
export const feedRequestSchema = z.object({
  feed: z.string().regex(/^[\w:-]{1,128}$/),
});

/** A feed a request names on one of its user's sessions. */
export interface FeedTarget {
  sessionId: string;
  feed: string;
  send: FeedSend;
}

/** The header a tab names its realtime session in. */
export const SESSION_HEADER = "x-realtime-session";

/**
 * The tab's session named in the `x-realtime-session` header, read as
 * `@Parameter(SESSION_HEADER, "header")` reads it: the first value of a
 * repeated header.
 */
export function requestSessionId(context: RequestContext): string | undefined {
  const value = context.rawRequest.headers[SESSION_HEADER];
  return Array.isArray(value) ? value[0] : value;
}

/**
 * The feed `feed` on the session the request names: undefined when it names
 * none, or the session is not `userId`'s.
 */
export function feedTargetOf(
  context: RequestContext,
  feed: string,
  userId: string,
): FeedTarget | undefined {
  const sessionId = requestSessionId(context);
  const info = sessionId ? getSessionInfo(sessionId) : undefined;
  if (!sessionId || !info || info.user?._id !== userId) return undefined;
  return { sessionId, feed, send: feedSender(info, feed) };
}

/** Ends the feed `feed` of the session; false when it has none. */
export function detachSessionFeed(sessionId: string, feed: string): boolean {
  const state = sessions.get(sessionId);
  const stop = state?.feeds.get(feed);
  if (!state || !stop) return false;
  state.feeds.delete(feed);
  stop();
  return true;
}

export function getSessionInfo(sessionId: string): SessionInfo | undefined {
  return sessions.get(sessionId)?.info;
}

export function setSessionPage(
  sessionId: string,
  pageId: string | undefined,
  isPlatformPage = false,
): boolean {
  const state = sessions.get(sessionId);
  if (!state) return false;
  state.info.pageId = pageId;
  state.info.isOnPlatformPage = pageId !== undefined && isPlatformPage;
  return true;
}

export function getSessionSubscriptions(
  sessionId: string,
): Map<string, Unsubscribe> | undefined {
  return sessions.get(sessionId)?.subscriptions;
}

export function registerConnection(
  connectionId: string,
  info: ConnectionInfo,
): void {
  connections.set(connectionId, { info, sessionIds: new Set() });
}

/** Forgets the connection and returns the sessions still riding on it. */
export function unregisterConnection(connectionId: string): string[] {
  const state = connections.get(connectionId);
  connections.delete(connectionId);
  return state ? [...state.sessionIds] : [];
}

/** The sessions riding on the connection, by id. */
export function getConnectionSessionIds(connectionId: string): string[] {
  return [...(connections.get(connectionId)?.sessionIds ?? [])];
}

/** The `dms:navigate` event a leader tab routes to. */
export interface NavigateEvent {
  topic: "dms:navigate";
  type: "navigate";
  payload: { path: string };
  ts: number;
}

/**
 * Sends `event` on every connection of this instance as a `leader` event,
 * which only the browser tab holding that connection acts on. Returns how
 * many connections it reached.
 */
export function sendToLeaderTabs(event: NavigateEvent): number {
  for (const state of connections.values()) state.info.send("leader", event);
  return connections.size;
}

export function getConnectionInfo(
  connectionId: string,
): ConnectionInfo | undefined {
  return connections.get(connectionId)?.info;
}

/**
 * Ends every open connection, and with it the sessions riding on it. A stream
 * left open across a stop stays bound to a broker that no longer delivers
 * anything: the client keeps receiving keepalives but never another event,
 * and has no reason to reconnect.
 */
export async function closeAllSessions(): Promise<void> {
  await Promise.allSettled(
    [...connections.values()].map((state) => state.info.close()),
  );
}
