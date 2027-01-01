// @vitest-environment jsdom
/**
 * The mockup event streams ride the realtime connection the browser's tabs
 * share: the created-mockups stream of every dashboard tab and the stream of
 * each open mockup editor open no connection of their own. Chrome opens six
 * HTTP/1.1 connections per host, and a few tabs holding a stream each left
 * none for the requests of the assistant panel, which then never loaded.
 *
 * @packageDocumentation
 */
import {
  nextTick,
  reactive,
  ref,
  shallowRef,
  watch,
  type Ref,
  type ShallowRef,
} from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { FeedPayload } from "../layers/dms-core/app/entries/utils/realtimeFeeds";
import type { MockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import type { MockupPresence } from "../layers/dms-ui/app/entries/utils/mockupPresence";
import { dmsAppContext, emptyApp } from "./fixtures/dmsAppContext";
import { createFakeBrowser, type FakeBrowser } from "./fixtures/fakeBrowser";
import {
  BASE_URL,
  createRealtimeServer,
  type FakeRealtimeServer,
  type FeedCall,
  installRealtimeFetch,
} from "./fixtures/realtimeServer";
import { defined } from "./helpers/defined";

const TAB_COUNT = 8;
const MOCKUP = "desk";
const CREATED_FEED = `${BASE_URL}/api/mockup/events/created/feed`;
const MOCKUP_FEED = `${BASE_URL}/api/mockup/${MOCKUP}/events/feed`;
const FEED_RETRY_MS = 2000;

/** Fails the test on any stream a tab opens of its own. */
class RefusedEventSource {
  static opened: string[] = [];

  constructor(readonly url: string) {
    RefusedEventSource.opened.push(url);
  }

  addEventListener(): void {}

  close(): void {}
}

interface EditorTab {
  sessionId: () => string;
  state: Readonly<ShallowRef<MockupState | undefined>>;
  presence: Readonly<ShallowRef<MockupPresence>>;
  isConnected: Ref<boolean>;
  toasts: string[];
  unmount: () => void;
  loggedIn: Ref<boolean>;
}

const realFetch = globalThis.fetch;
let browser: FakeBrowser;
let server: FakeRealtimeServer;
let tabs: EditorTab[];

const settle = async (): Promise<void> => {
  for (let round = 0; round < 8; round += 1) {
    await vi.advanceTimersByTimeAsync(0);
    await nextTick();
  }
};

const stateOf = (revision: number, title: string) => ({
  name: MOCKUP,
  title,
  revision,
  pages: [],
  issues: [],
});

const send = (call: FeedCall, type: string, payload: FeedPayload): void =>
  server.send(call.sessionId, "feed", {
    topic: call.feed,
    type,
    payload,
    ts: 0,
  });

/**
 * A dashboard tab on the editor of the mockup `desk`: its realtime engine,
 * the created-mockups plugin every dashboard page runs, and the stream the
 * editor follows the mockup with, each module its own instance as a tab's are.
 */
const openEditorTab = async (): Promise<EditorTab> => {
  const browserTab = browser.openTab();
  browserTab.activate();
  const loggedIn = ref(true);
  const toasts: string[] = [];
  vi.stubGlobal("useDmsUserSession", () => ({
    loggedIn,
    user: ref({ _id: "owner" }),
  }));
  vi.stubGlobal("useToast", () => ({
    add: (toast: { title: string }) => toasts.push(toast.title),
  }));
  vi.resetModules();
  const realtime =
    await import("../layers/dms-core/app/composables/realtime/useUserRealtime");
  vi.stubGlobal("useUserRealtime", realtime.useUserRealtime);
  const api = realtime.useUserRealtime();
  const { default: createdToast } =
    await import("../layers/dms-layout/app/entries/mockups/created-toast");
  await createdToast(dmsAppContext(emptyApp()));
  const { openMockupStream } =
    await import("../layers/dms-ui/app/entries/utils/mockupStream");
  const { applyStatePatch } =
    await import("../layers/dms-ui/app/entries/utils/mockupStatePatch");
  const state = shallowRef<MockupState>();
  const presence = shallowRef<MockupPresence>({ viewers: [], locks: [] });
  const isConnected = ref(false);
  const stream = openMockupStream(api, MOCKUP_FEED, `viewer-${tabs.length}`, {
    onState: (next) => {
      state.value = next;
    },
    onPatch: (patch) => {
      state.value = state.value && applyStatePatch(state.value, patch);
    },
    onAnnotations: () => undefined,
    onBuild: () => undefined,
    onPresence: (next) => {
      presence.value = next;
    },
    onQuestions: () => undefined,
    onDrawing: () => undefined,
    onConnection: (connected) => {
      isConnected.value = connected;
    },
  });
  await settle();
  const tab: EditorTab = {
    sessionId: () => defined(api.sessionId.value),
    state,
    presence,
    isConnected,
    toasts,
    unmount: () => stream.close(),
    loggedIn,
  };
  tabs.push(tab);
  return tab;
};

const feedOf = (tab: EditorTab, url: string): FeedCall =>
  defined(
    server.feedCalls.findLast(
      (call) => call.url === url && call.sessionId === tab.sessionId(),
    ),
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubEnv("SSR", false);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("defineDmsPlugin", <T>(setup: T) => setup);
  vi.stubGlobal("useDmsState", <T>(_key: string, init: () => T) => ref(init()));
  vi.stubGlobal("useDmsRuntimeConfig", () => ({
    public: { dms: { baseURL: BASE_URL } },
  }));
  vi.stubGlobal("useSessionRecovery", () => ({
    refreshSession: async () => true,
    redirectToAuth: async () => {},
  }));
  vi.stubGlobal("useDmsRoute", () => reactive({ path: "/orders", query: {} }));
  vi.stubGlobal("useDmsRouter", () => ({ push: async () => undefined }));
  vi.stubGlobal("useIsOwner", () => ref(true));
  vi.stubGlobal("getAppTranslation", () => ({
    t: (_key: string, params?: { title?: string }) => params?.title ?? "",
  }));
  vi.stubGlobal("EventSource", RefusedEventSource);
  RefusedEventSource.opened = [];
  browser = createFakeBrowser();
  server = createRealtimeServer();
  server.onFeed = (call) => {
    if (call.url === MOCKUP_FEED) send(call, "state", stateOf(1, "Home"));
  };
  installRealtimeFetch(server);
  tabs = [];
});

afterEach(async () => {
  for (const tab of tabs) {
    tab.unmount();
    tab.loggedIn.value = false;
  }
  await settle();
  globalThis.fetch = realFetch;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("holds one connection for eight dashboard tabs on a mockup editor, and opens no stream of its own (fails when the created-mockups or the mockup stream opens a connection per tab, which leaves the sixth tab's requests queued forever)", async () => {
  for (let index = 0; index < TAB_COUNT; index += 1) await openEditorTab();

  expect(RefusedEventSource.opened).toEqual([]);
  expect(server.maxOpenConnections).toBe(1);
  for (const tab of tabs) {
    expect(feedOf(tab, CREATED_FEED).sessionId).toBe(tab.sessionId());
    expect(feedOf(tab, MOCKUP_FEED).body.viewer).toEqual(expect.any(String));
    expect(tab.state.value?.revision).toBe(1);
    expect(tab.isConnected.value).toBe(true);
  }
});

it("delivers each tab's events on its own session, in the order the backend sent them (fails when one tab's feed reaches another, or a patch lands before the state it applies to)", async () => {
  for (let index = 0; index < 3; index += 1) await openEditorTab();
  const last = defined(tabs.at(-1));
  const feed = feedOf(last, MOCKUP_FEED);

  send(feed, "patch", {
    from: 1,
    revision: 2,
    set: { title: "Desk 2" },
  });
  send(feed, "presence", { viewers: [{ name: "Ada", mine: true }], locks: [] });
  send(feedOf(last, CREATED_FEED), "created", {
    name: "fresh",
    title: "Fresh",
  });
  await settle();

  expect(last.state.value?.revision).toBe(2);
  expect(last.state.value?.title).toBe("Desk 2");
  expect(last.presence.value.viewers).toHaveLength(1);
  expect(last.toasts).toEqual(["Fresh"]);
  for (const other of tabs.slice(0, -1)) {
    expect(other.state.value?.revision).toBe(1);
    expect(other.toasts).toEqual([]);
  }
});

it("attaches the feeds again on the session a dropped connection reopens, the state sent whole, and reports the editor offline meanwhile (fails when a reconnect leaves the editor on a stale state, or shows it connected while it is not)", async () => {
  const tab = await openEditorTab();
  const firstSession = tab.sessionId();
  server.onFeed = (call) => {
    if (call.url === MOCKUP_FEED) send(call, "state", stateOf(5, "Again"));
  };

  server.lastConnection().end();
  await settle();
  expect(tab.isConnected.value).toBe(false);
  await vi.advanceTimersByTimeAsync(1000);
  await settle();

  expect(tab.sessionId()).not.toBe(firstSession);
  expect(feedOf(tab, CREATED_FEED).sessionId).toBe(tab.sessionId());
  expect(tab.state.value?.revision).toBe(5);
  expect(tab.isConnected.value).toBe(true);
});

it("asks a route that refused the feed again while the session lasts, and closes the feed once the editor goes (fails when a backend restart leaves the editor without events, or a closed editor keeps its viewer on the mockup)", async () => {
  server.feedStatus = 503;
  const tab = await openEditorTab();
  const refused = server.feedCalls.filter((call) => call.url === MOCKUP_FEED);
  expect(tab.isConnected.value).toBe(false);

  server.feedStatus = undefined;
  await vi.advanceTimersByTimeAsync(FEED_RETRY_MS);
  await settle();
  expect(tab.isConnected.value).toBe(true);
  expect(
    server.feedCalls.filter((call) => call.url === MOCKUP_FEED).length,
  ).toBe(refused.length + 1);

  const feed = feedOf(tab, MOCKUP_FEED).feed;
  tab.unmount();
  await settle();
  expect(server.closedFeeds).toEqual([feed]);
});
