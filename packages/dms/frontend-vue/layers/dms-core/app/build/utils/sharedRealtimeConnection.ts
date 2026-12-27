import {
  isUnauthorizedStreamError,
  openSseStream,
  type SseEventHandler,
  SseRequestError,
  type SseStreamHandle,
} from "../../composables/realtime/useSseStream";
import { isString, isUndefined } from "../../utils/type-check";
import {
  browserCrossTabEnvironment,
  type CrossTabEnvironment,
  electLeader,
  holdLock,
  openTabBus,
  type TabBus,
  tabLockName,
  whenReleased,
} from "./crossTab";
import { isRecord } from "./record";
import { isJsonValue } from "./json";

const HELLO_EVENT = "hello";
const SESSION_EVENT = "session";
const LEADER_EVENT = "leader";
const SESSION_HEADER = "x-realtime-session";
const CONNECTION_HEADER = "x-realtime-connection";
const RECONNECT_INITIAL_DELAY_MS = 500;
const RECONNECT_MAX_DELAY_MS = 30_000;
const RECONNECT_MULTIPLIER = 2;

interface ConnectionMessage {
  kind: "connection";
  /** `null` while the leader has no stream open. */
  connectionId: string | null;
}

interface FrameMessage {
  kind: "frame";
  connectionId: string;
  /** Unset on a frame of the connection itself, which every tab receives. */
  sessionId?: string;
  event: string;
  data: Parameters<SseEventHandler>[1];
}

/** A tab joining asks the leader for the connection it holds. */
interface QueryMessage {
  kind: "query";
}

/** A tab's session on the connection, for the leader to end once it goes. */
interface SessionMessage {
  kind: "session";
  connectionId: string;
  sessionId: string;
  tabId: string;
}

/**
 * A tab whose session request the backend answered without knowing the
 * connection asks the leader to open a new one.
 */
interface ReopenMessage {
  kind: "reopen";
  connectionId: string;
}

type HubMessage =
  | ConnectionMessage
  | FrameMessage
  | QueryMessage
  | SessionMessage
  | ReopenMessage;

/** Whether `value` is a message of the hub, with the fields its `kind` has. */
function isHubMessage(value: unknown): value is HubMessage {
  if (!isRecord(value)) return false;
  switch (value.kind) {
    case "query":
      return true;
    case "connection":
      return value.connectionId === null || isString(value.connectionId);
    case "reopen":
      return isString(value.connectionId);
    case "session":
      return (
        isString(value.connectionId) &&
        isString(value.sessionId) &&
        isString(value.tabId)
      );
    case "frame":
      return (
        isString(value.connectionId) &&
        isString(value.event) &&
        (isUndefined(value.sessionId) || isString(value.sessionId)) &&
        isJsonValue(value.data)
      );
    default:
      return false;
  }
}

export interface StreamRecovery {
  refreshSession: () => Promise<boolean>;
}

export interface SharedRealtimeConnectionOptions extends StreamRecovery {
  /** Scopes the election and the relay: one connection per name. */
  name: string;
  streamUrl: string;
  sessionCloseUrl: string;
  /** The connection to open a session on; `undefined` while there is none. */
  onConnection: (connectionId: string | undefined) => void;
  /**
   * A frame of one tab's session, or of the connection itself (the dev
   * reload signal) when `sessionId` is unset.
   */
  onFrame: (
    sessionId: string | undefined,
    eventName: string,
    data: Parameters<SseEventHandler>[1],
  ) => void;
  /**
   * A frame of the connection meant for one tab of the browser, the one that
   * holds the stream: a `navigate_to_page` call moves that tab alone.
   */
  onLeaderFrame: (data: Parameters<SseEventHandler>[1]) => void;
  environment?: CrossTabEnvironment;
}

export interface SharedRealtimeConnection {
  /** Hands this tab's session to the leader, which ends it once the tab goes. */
  announceSession: (connectionId: string, sessionId: string) => void;
  /**
   * Asks the leader to replace `connectionId` with a new stream: the backend
   * answered a session request on it as a connection it does not know.
   */
  reopen: (connectionId: string) => void;
  leave: () => void;
}

export interface Reconnector {
  isCancelled(): boolean;
  /**
   * Waits the backoff delay, or `minDelayMs` when that is longer, in place of
   * an attempt already waiting.
   */
  schedule(open: () => void, minDelayMs?: number): void;
  resetDelay(): void;
  cancel(): void;
}

export const createReconnector = (): Reconnector => {
  let isCancelled = false;
  let delay = RECONNECT_INITIAL_DELAY_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    isCancelled: () => isCancelled,
    schedule: (open, minDelayMs = 0) => {
      if (isCancelled) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(
        () => {
          timer = undefined;
          open();
        },
        Math.max(delay, minDelayMs),
      );
      delay = Math.min(delay * RECONNECT_MULTIPLIER, RECONNECT_MAX_DELAY_MS);
    },
    resetDelay: () => {
      delay = RECONNECT_INITIAL_DELAY_MS;
    },
    cancel: () => {
      isCancelled = true;
      if (timer) clearTimeout(timer);
      timer = undefined;
    },
  };
};

/**
 * Retries after a failure, refreshing the browser session first on a 401. A
 * refresh that fails says nothing of the session, so it retries too; one the
 * backend refuses signs the browser out, which ends the connection.
 */
export const recoverFromError = (
  error: Parameters<typeof isUnauthorizedStreamError>[0],
  retry: (minDelayMs?: number) => void,
  recovery: StreamRecovery,
): void => {
  if (!isUnauthorizedStreamError(error)) {
    retry(error instanceof SseRequestError ? error.retryAfterMs : undefined);
    return;
  }
  void recovery.refreshSession().then(
    () => retry(),
    () => retry(),
  );
};

interface StreamCallbacks extends StreamRecovery {
  onEvent: (eventName: string, data: Parameters<SseEventHandler>[1]) => void;
  onDisconnected: () => void;
}

interface KeptStream {
  /** Drops the open stream and opens a new one. */
  reopen: () => void;
  stop: () => void;
}

/**
 * Keeps one stream open until cancelled. The server ends the stream when it
 * stops (a dev reload included), so a clean EOF reconnects just like an error
 * does: the stream has no business completion.
 */
const connectWithBackoff = (
  url: string,
  callbacks: StreamCallbacks,
): KeptStream => {
  const reconnector = createReconnector();
  let activeHandle: SseStreamHandle | undefined;
  const open = () => {
    if (reconnector.isCancelled()) return;
    activeHandle?.close();
    const handle: SseStreamHandle = openSseStream({
      url,
      onEvent: (eventName, data) => {
        if (handle !== activeHandle) return;
        reconnector.resetDelay();
        callbacks.onEvent(eventName, data);
      },
      onError: (error) => {
        if (!retire(handle)) return;
        recoverFromError(error, reconnect, callbacks);
      },
      onClose: (reason) => {
        if (reason !== "eof" || !retire(handle)) return;
        reconnect();
      },
    });
    activeHandle = handle;
  };
  const reconnect = (minDelayMs?: number) =>
    reconnector.schedule(open, minDelayMs);
  const retire = (handle: SseStreamHandle): boolean => {
    if (handle !== activeHandle || reconnector.isCancelled()) return false;
    activeHandle = undefined;
    callbacks.onDisconnected();
    return true;
  };
  open();
  return {
    reopen: () => {
      const handle = activeHandle;
      if (!handle || !retire(handle)) return;
      handle.close();
      reconnect();
    },
    stop: () => {
      reconnector.cancel();
      activeHandle?.close();
      activeHandle = undefined;
    },
  };
};

const readConnectionId = (
  data: Parameters<SseEventHandler>[1],
): string | null => {
  return isRecord(data) && isString(data.connectionId)
    ? data.connectionId
    : null;
};

interface LeaderContext {
  options: SharedRealtimeConnectionOptions;
  environment: CrossTabEnvironment;
  bus: TabBus;
  tabId: string;
}

const closeSession = (
  url: string,
  connectionId: string,
  sessionId: string,
): void => {
  void fetch(url, {
    method: "POST",
    headers: { [CONNECTION_HEADER]: connectionId, [SESSION_HEADER]: sessionId },
    credentials: "include",
  }).catch(() => {});
};

/**
 * The elected tab's share: the stream, relayed on the bus, and the sessions
 * of the other tabs, each ended once its tab is gone.
 */
const lead = ({ options, environment, bus, tabId }: LeaderContext) => {
  const watchers = new AbortController();
  const sessionsByTab = new Map<string, Set<string>>();
  let connectionId: string | null = null;

  const publish = (next: string | null) => {
    connectionId = next;
    bus.post({ kind: "connection", connectionId: next });
  };

  const endSessionsOf = (otherTabId: string) => {
    const sessionIds = sessionsByTab.get(otherTabId) ?? new Set<string>();
    sessionsByTab.delete(otherTabId);

    if (!connectionId) return;
    for (const sessionId of sessionIds) {
      closeSession(options.sessionCloseUrl, connectionId, sessionId);
    }
  };

  const watchSession = (message: SessionMessage) => {
    if (message.tabId === tabId || message.connectionId !== connectionId) {
      return;
    }
    const known = sessionsByTab.get(message.tabId);
    if (known) {
      known.add(message.sessionId);
      return;
    }
    sessionsByTab.set(message.tabId, new Set([message.sessionId]));
    whenReleased(
      tabLockName(options.name, message.tabId),
      environment,
      () => endSessionsOf(message.tabId),
      watchers.signal,
    );
  };

  const unlisten = bus.listen((message) => {
    if (!isHubMessage(message)) return;
    if (message.kind === "query")
      bus.post({ kind: "connection", connectionId });
    if (message.kind === "session") watchSession(message);
    if (message.kind === "reopen" && message.connectionId === connectionId) {
      stream.reopen();
    }
  });

  publish(null);
  const stream = connectWithBackoff(options.streamUrl, {
    onEvent: (eventName, data) => {
      if (eventName === HELLO_EVENT) {
        sessionsByTab.clear();
        publish(readConnectionId(data));
        return;
      }
      if (!connectionId) return;
      if (eventName === LEADER_EVENT) {
        options.onLeaderFrame(data);
        return;
      }
      if (eventName !== SESSION_EVENT) {
        bus.post({ kind: "frame", connectionId, event: eventName, data });
        return;
      }
      if (!isRecord(data)) return;
      if (!isString(data.sessionId)) return;
      if (!isString(data.event)) return;
      bus.post({
        kind: "frame",
        connectionId,
        sessionId: data.sessionId,
        event: data.event,
        data: data.data,
      });
    },
    onDisconnected: () => publish(null),
    refreshSession: options.refreshSession,
  });

  return () => {
    watchers.abort();
    unlisten();
    stream.stop();
    publish(null);
  };
};

const createTabId = (): string =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/**
 * The realtime connection one browser shares between its tabs: the elected tab
 * holds `GET /api/realtime/connection` and relays it, each tab opens its own
 * session on it. See `crossTab.ts` for why.
 *
 * Joins the browser's realtime connection for `options.name`, electing this
 * tab to hold it when no other tab does.
 *
 * @internal
 */
export function joinSharedRealtimeConnection(
  options: SharedRealtimeConnectionOptions,
): SharedRealtimeConnection {
  const environment = options.environment ?? browserCrossTabEnvironment();
  const tabId = createTabId();
  const bus = openTabBus(options.name, environment);

  const tabLock = holdLock(tabLockName(options.name, tabId), environment);
  let connectionId: string | undefined;

  const unlisten = bus.listen((message) => {
    if (!isHubMessage(message)) return;
    if (message.kind === "connection") {
      const next = message.connectionId ?? undefined;
      if (next === connectionId) return;
      connectionId = next;
      options.onConnection(next);
      return;
    }
    if (message.kind === "frame" && message.connectionId === connectionId) {
      options.onFrame(message.sessionId, message.event, message.data);
    }
  });

  const resign = electLeader(options.name, environment, () =>
    lead({ options, environment, bus, tabId }),
  );
  bus.post({ kind: "query" });

  return {
    announceSession: async (sessionConnectionId, sessionId) => {
      await tabLock.held;
      bus.post({
        kind: "session",
        connectionId: sessionConnectionId,
        sessionId,
        tabId,
      });
    },
    reopen: (reopenedConnectionId) =>
      bus.post({ kind: "reopen", connectionId: reopenedConnectionId }),
    leave: () => {
      resign();
      unlisten();
      tabLock.release();
      bus.close();
    },
  };
}
