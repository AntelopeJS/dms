import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref, watch } from "vue";
import type { UserRealtimeApi } from "../layers/dms-core/app/composables/realtime/useUserRealtime";
import { createFakeBrowser } from "./fixtures/fakeBrowser";
import {
  BASE_URL,
  createRealtimeServer,
  type FakeRealtimeServer,
  installRealtimeFetch,
} from "./fixtures/realtimeServer";

const PAGE_ID = "orders";
const INITIAL_DELAY_MS = 500;
const SECOND_DELAY_MS = 1000;
const RETRY_AFTER_SECONDS = 10;
const LONG_WAIT_MS = 120_000;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 3; round += 1) {
    await vi.advanceTimersByTimeAsync(0);
    await nextTick();
  }
};

const realFetch = globalThis.fetch;
let loggedIn = ref(false);
let session = ref<{ accountId?: string; activeTenantId?: string } | null>(null);
let user = ref<{ _id: string }>({ _id: "user-1" });
let server: FakeRealtimeServer;

const loadApi = async (): Promise<UserRealtimeApi> => {
  const module =
    await import("../layers/dms-core/app/composables/realtime/useUserRealtime");
  return module.useUserRealtime();
};

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubEnv("SSR", false);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("useDmsState", <State>(_key: string, init: () => State) =>
    ref(init()),
  );
  vi.stubGlobal("useDmsRuntimeConfig", () => ({
    public: { dms: { baseURL: BASE_URL } },
  }));
  vi.stubGlobal("useDmsUserSession", () => ({ loggedIn, user, session }));
  vi.stubGlobal("useSessionRecovery", () => ({
    refreshSession: async () => true,
    redirectToAuth: async () => {},
  }));
  createFakeBrowser().openTab().activate();
  server = createRealtimeServer();
  installRealtimeFetch(server);

  loggedIn = ref(true);
  session = ref({ accountId: "account-1", activeTenantId: "tenant-1" });
  user = ref({ _id: "user-1" });
});

afterEach(async () => {
  loggedIn.value = false;
  await settle();
  globalThis.fetch = realFetch;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("useUserRealtime reconnection", () => {
  registerRealtimeSessionSwitchTests();
  registerRealtimeStreamRecoveryTests();
  registerRealtimeRequestRecoveryTests();
  registerRealtimeAuthRefreshTests();
});

function registerRealtimeSessionSwitchTests() {
  it("opens a new session on the same connection in the workspace the session switched to, and resubscribes the page", async () => {
    const api = await loadApi();
    await settle();
    await api.setPage(PAGE_ID);

    session.value = { accountId: "account-1", activeTenantId: "tenant-2" };
    await settle();

    expect(server.connections).toHaveLength(1);
    expect(server.lastConnection().isOpen()).toBe(true);
    expect(server.closedSessions).toEqual(["session-1"]);
    expect(api.sessionId.value).toBe("session-2");
    expect(server.pageCalls).toEqual([
      { pageId: PAGE_ID, sessionId: "session-1" },
      { pageId: PAGE_ID, sessionId: "session-2" },
    ]);
  });

  it("keeps its session when the browser session is read again unchanged", async () => {
    const api = await loadApi();
    await settle();

    session.value = { accountId: "account-1", activeTenantId: "tenant-1" };
    await settle();

    expect(server.sessions).toHaveLength(1);
    expect(api.sessionId.value).toBe("session-1");
  });

  it("opens a new session for the account the browser switched to", async () => {
    const api = await loadApi();
    await settle();

    session.value = { accountId: "account-2", activeTenantId: "tenant-1" };
    await settle();

    expect(server.closedSessions).toEqual(["session-1"]);
    expect(api.sessionId.value).toBe("session-2");
  });

  it("follows an account switch after the page that first asked for it closed (fails when that page owns the watchers)", async () => {
    const { useUserRealtime } =
      await import("../layers/dms-core/app/composables/realtime/useUserRealtime");
    const firstPage = effectScope();
    const api = firstPage.run(useUserRealtime);
    await settle();
    firstPage.stop();

    session.value = { accountId: "account-2", activeTenantId: "tenant-1" };
    await settle();

    expect(server.closedSessions).toEqual(["session-1"]);
    expect(api?.sessionId.value).toBe("session-2");
  });

  it("opens a connection of its own for the user an account switch brought", async () => {
    await loadApi();
    await settle();

    user.value = { _id: "user-2" };
    session.value = { accountId: "account-2", activeTenantId: "tenant-1" };
    await settle();

    expect(server.connections).toHaveLength(2);
    expect(server.maxOpenConnections).toBe(1);
  });

  it("opens a new session when the server ends its own, leaving the connection open", async () => {
    const api = await loadApi();
    await settle();
    await api.setPage(PAGE_ID);

    server.send("session-1", "session-ended", { sessionId: "session-1" });
    await settle();

    expect(server.connections).toHaveLength(1);
    expect(api.sessionId.value).toBe("session-2");
    expect(server.pageCalls).toEqual([
      { pageId: PAGE_ID, sessionId: "session-1" },
      { pageId: PAGE_ID, sessionId: "session-2" },
    ]);
  });

  it("reconnects with backoff when the server ends the stream, then resubscribes the page", async () => {
    const api = await loadApi();
    await settle();
    await api.setPage(PAGE_ID);
    expect(api.sessionId.value).toBe("session-1");
    expect(server.pageCalls).toEqual([
      { pageId: PAGE_ID, sessionId: "session-1" },
    ]);

    server.lastConnection().end();
    await settle();
    expect(api.sessionId.value).toBeUndefined();
    await vi.advanceTimersByTimeAsync(INITIAL_DELAY_MS - 1);
    expect(server.connections).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1);
    await settle();
    expect(server.connections).toHaveLength(2);
    expect(api.sessionId.value).toBe("session-2");
    expect(server.pageCalls).toEqual([
      { pageId: PAGE_ID, sessionId: "session-1" },
      { pageId: PAGE_ID, sessionId: "session-2" },
    ]);
  });

  it("holds the page's topics its subscription answered, until the stream drops", async () => {
    const api = await loadApi();
    await settle();
    await api.setPage(PAGE_ID);
    expect(api.pageTopics.value).toEqual([`table:${PAGE_ID}`]);

    server.lastConnection().end();
    await settle();
    expect(api.pageTopics.value).toEqual([]);
    await vi.advanceTimersByTimeAsync(INITIAL_DELAY_MS);
    await settle();
    expect(api.pageTopics.value).toEqual([`table:${PAGE_ID}`]);
  });
}

function registerRealtimeStreamRecoveryTests() {
  it("names the dev reload topic its session carries, while it is open", async () => {
    server.devReloadTopic = "dms:dev-reload";
    const api = await loadApi();
    await settle();
    expect(api.devReloadTopic.value).toBe("dms:dev-reload");

    server.lastConnection().end();
    await settle();
    expect(api.devReloadTopic.value).toBeUndefined();

    server.devReloadTopic = undefined;
    await vi.advanceTimersByTimeAsync(INITIAL_DELAY_MS);
    await settle();
    expect(api.sessionId.value).toBe("session-2");
    expect(api.devReloadTopic.value).toBeUndefined();
  });

  it("backs off further while the server stays unreachable", async () => {
    await loadApi();
    await settle();
    server.isDown = true;

    server.lastConnection().end();
    await settle();
    await vi.advanceTimersByTimeAsync(INITIAL_DELAY_MS);
    await settle();
    expect(server.streamAttempts).toBe(2);

    server.isDown = false;
    await vi.advanceTimersByTimeAsync(SECOND_DELAY_MS - 1);
    expect(server.connections).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await settle();
    expect(server.connections).toHaveLength(2);
    expect(server.lastConnection().isOpen()).toBe(true);
  });

  it("waits the Retry-After of a 429 before it reconnects, even when the backoff is shorter", async () => {
    await loadApi();
    await settle();
    server.refusal = { status: 429, retryAfterSeconds: RETRY_AFTER_SECONDS };

    server.lastConnection().end();
    await settle();
    await vi.advanceTimersByTimeAsync(INITIAL_DELAY_MS);
    await settle();
    expect(server.streamAttempts).toBe(2);

    await vi.advanceTimersByTimeAsync(RETRY_AFTER_SECONDS * 1000 - 1);
    expect(server.streamAttempts).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    await settle();
    expect(server.streamAttempts).toBe(3);
    expect(server.connections).toHaveLength(2);
  });

  it("does not reconnect after an intentional close", async () => {
    await loadApi();
    await settle();
    const connection = server.lastConnection();

    loggedIn.value = false;
    await settle();
    expect(connection.signal.aborted).toBe(true);

    await vi.advanceTimersByTimeAsync(LONG_WAIT_MS);
    await settle();
    expect(server.connections).toHaveLength(1);
  });

  it("never holds more than one stream at a time", async () => {
    await loadApi();
    await settle();

    for (let cycle = 0; cycle < 3; cycle += 1) {
      server.lastConnection().end();
      await settle();
      await vi.advanceTimersByTimeAsync(INITIAL_DELAY_MS);
      await settle();
    }
    loggedIn.value = false;
    await settle();
    loggedIn.value = true;
    await settle();

    expect(server.connections).toHaveLength(5);
    expect(server.maxOpenConnections).toBe(1);
    expect(server.openConnections()).toHaveLength(1);
  });

  it("dispatches its session's frames, and only its own", async () => {
    const api = await loadApi();
    await settle();
    const received: unknown[] = [];
    api.subscribe("table:orders", (event) => received.push(event));
    const event = { topic: "table:orders", type: "row:updated", ts: 1 };

    server.send("session-1", "table:orders", event);
    server.lastConnection().write("session", {
      sessionId: "another-tab",
      event: "table:orders",
      data: { ...event, ts: 2 },
    });
    await settle();

    expect(received).toEqual([event]);
  });

  it("ends a session answered after it stopped waiting for one", async () => {
    server.beforeSessionAnswer = () => {
      server.beforeSessionAnswer = undefined;
      loggedIn.value = false;
    };
    await loadApi();
    await settle();

    expect(server.closedSessions).toEqual(["session-1"]);
  });

  it("keeps the frames that come before the answer naming its session", async () => {
    const snapshot = { topic: "presence:orders", entries: [] };
    server.beforeSessionAnswer = (session) =>
      server.send(session.id, "snapshot", snapshot);
    const api = await loadApi();
    const received: unknown[] = [];
    api.subscribe("presence:orders", (event) => received.push(event));
    await settle();

    expect(api.sessionId.value).toBe("session-1");
    expect(received).toEqual([snapshot]);
  });
}

function registerRealtimeRequestRecoveryTests() {
  it("gets a session on a new connection that refuses its first request while a retry of the old one waits", async () => {
    server.sessionStatus = 500;
    const api = await loadApi();
    await settle();
    await vi.advanceTimersByTimeAsync(INITIAL_DELAY_MS);
    server.lastConnection().end();
    await vi.advanceTimersByTimeAsync(INITIAL_DELAY_MS);
    await settle();
    expect(server.connections).toHaveLength(2);

    server.sessionStatus = undefined;
    await vi.advanceTimersByTimeAsync(LONG_WAIT_MS);
    await settle();
    expect(api.sessionId.value).toBe("session-1");
  });

  it("tells a new reader of a topic who took and left its rows since the snapshot", async () => {
    const topic = "tableview:presence:/api/orders";
    const editor = (id: string) => ({
      rowId: `order-${id}`,
      actor: { id },
      sessionId: `tab-${id}`,
      since: 1,
    });
    const api = await loadApi();
    await settle();
    server.send("session-1", "snapshot", {
      topic,
      entries: [{ ...editor("ada"), topic, instanceId: "instance" }],
    });
    for (const [type, payload] of [
      ["released", editor("ada")],
      ["acquired", editor("bob")],
    ] as const) {
      server.send("session-1", topic, { topic, type, payload, ts: 1 });
    }
    await settle();

    const read = vi.fn();
    api.subscribe(topic, read);
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith({
      topic,
      entries: [expect.objectContaining({ rowId: "order-bob" })],
    });
  });

  it("subscribes the page again after the backend failed to", async () => {
    const api = await loadApi();
    await settle();
    server.pageStatus = 500;
    await api.setPage(PAGE_ID).catch(() => undefined);
    expect(api.pageTopics.value).toEqual([]);

    server.pageStatus = undefined;
    await api.setPage(PAGE_ID);
    expect(api.pageTopics.value).toEqual([`table:${PAGE_ID}`]);
  });
}

function registerRealtimeAuthRefreshTests() {
  it("refreshes the browser session when a session is refused with a 401", async () => {
    const refreshSession = vi.fn(async () => {
      server.sessionStatus = undefined;
      return true;
    });
    vi.stubGlobal("useSessionRecovery", () => ({
      refreshSession,
      redirectToAuth: async () => {},
    }));
    server.sessionStatus = 401;
    const api = await loadApi();
    await settle();
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(api.sessionId.value).toBeUndefined();

    await vi.advanceTimersByTimeAsync(INITIAL_DELAY_MS);
    await settle();
    expect(api.sessionId.value).toBe("session-1");
  });
}
