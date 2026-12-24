// @vitest-environment jsdom
/**
 * Replays of the formal-realtime-tabs counterexamples against the real
 * browser code: useUserRealtime over the shared connection, and the page
 * renderer's usePageRealtime + usePageDataRefresh + useApiData on the real
 * data engine. The backend is the realtimeServer fixture; a write bumps the
 * record and publishes its event to the sessions subscribed to the page, as
 * routes/realtime.ts does.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  onScopeDispose,
  ref,
  toValue,
  watch,
  type App,
  type Ref,
} from "vue";
import {
  createFakeBrowser,
  type FakeBrowser,
  type FakeTab,
} from "./fixtures/fakeBrowser";
import {
  BASE_URL,
  createRealtimeServer,
  type FakeRealtimeServer,
  installRealtimeFetch,
} from "./fixtures/realtimeServer";
import type { UserRealtimeApi } from "../layers/dms-core/app/composables/realtime/useUserRealtime";
import { defined } from "./helpers/defined";

const USER_ID = "user-1";
const PAGE_ID = "shop.orders";
const LOCATION = "/api/orders";
const ROW_TOPIC = `tableview:row:${LOCATION}`;
const LIVE_RATE_SECONDS = 15;
const LAST_EVENT_AGE_MS = 60_000;
const SUBSCRIBE_PREFIX = `${BASE_URL}/api/realtime/subscribe/`;

interface Tab {
  api: UserRealtimeApi;
  loggedIn: Ref<boolean>;
  browserTab: FakeTab;
  shown: () => number | undefined;
  app?: App;
}

let browser: FakeBrowser;
let server: FakeRealtimeServer;
let stored = 0;
let writtenAt = 0;
let isOlderServer = false;
let pageReads: number[] = [];
let holdSubscribes = false;
let heldSubscribes: Array<() => void> = [];
let holdAnswers = false;
let tabs: Tab[] = [];
const realFetch = globalThis.fetch;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 10; round += 1) {
    await vi.advanceTimersByTimeAsync(20);
    await nextTick();
  }
};

/** The page each session is on, as the backend holds it. */
const pageOf = (sessionId: string): string | null =>
  server.pageCalls.filter((call) => call.sessionId === sessionId).at(-1)
    ?.pageId ?? null;

/** A write commits, then withRealtimeMutation publishes its event. */
const write = (): void => {
  stored += 1;
  writtenAt = Date.now();
  for (const session of server.sessions) {
    if (server.closedSessions.includes(session.id)) continue;
    if (pageOf(session.id) !== PAGE_ID) continue;
    server.send(session.id, ROW_TOPIC, {
      topic: ROW_TOPIC,
      type: "updated",
      payload: { ids: ["r1"] },
      ts: stored,
    });
  }
};

const releaseSubscribes = async (): Promise<void> => {
  holdSubscribes = false;
  holdAnswers = false;
  for (const release of heldSubscribes.splice(0)) release();
  await settle();
};

const sessionUser = (loggedIn: Ref<boolean>) => () => ({
  loggedIn,
  user: ref({ _id: USER_ID }),
});

/** A tab that only holds the realtime connection (it shows nothing of P). */
const openBareTab = async (): Promise<Tab> => {
  const browserTab = browser.openTab();
  browserTab.activate();
  const loggedIn = ref(true);
  vi.stubGlobal("useDmsUserSession", sessionUser(loggedIn));
  vi.resetModules();
  const module =
    await import("../layers/dms-core/app/composables/realtime/useUserRealtime");
  const api = module.useUserRealtime();
  const tab: Tab = { api, loggedIn, browserTab, shown: () => undefined };
  tabs.push(tab);
  await settle();
  return tab;
};

type RecordView = "page" | "card";

interface PageTabOptions {
  view?: RecordView;
  maxRate?: number;
  isHydrating?: boolean;
}

const openPageTab = async ({
  view = "page",
  maxRate,
  isHydrating = false,
}: PageTabOptions = {}): Promise<Tab> => {
  const browserTab = browser.openTab();
  browserTab.activate();
  const loggedIn = ref(true);
  vi.stubGlobal("useDmsUserSession", sessionUser(loggedIn));
  vi.resetModules();
  const { useRealDataEngine } = await import("./fixtures/dataEngine");
  useRealDataEngine();
  vi.stubGlobal("isDmsHydrating", () => isHydrating);
  vi.stubGlobal("useDmsState", <T>(_key: string, init: () => T) => ref(init()));
  const realtime =
    await import("../layers/dms-core/app/composables/realtime/useUserRealtime");
  const api = realtime.useUserRealtime();
  const { usePageRealtime } =
    await import("../layers/dms-core/app/composables/realtime/usePageRealtime");
  const { usePageDataRefresh } =
    await import("../layers/dms-ui/app/entries/composables/live/usePageDataRefresh");
  const { useApiData } =
    await import("../layers/dms-core/app/composables/auth/useApiData");
  const { useChartFetch } =
    await import("../layers/dms-ui/app/composables/chart/useChartFetch");
  const { createPageLiveController } =
    await import("../layers/dms-ui/app/entries/composables/live/pageLiveController");
  const { setCurrentPageLive } =
    await import("../layers/dms-ui/app/entries/composables/live/currentPageLive");
  if (maxRate !== undefined)
    setCurrentPageLive(createPageLiveController(PAGE_ID, { maxRate }));
  let data!: Ref<{ version: number } | null>;
  const Page = defineComponent({
    setup() {
      const page = usePageRealtime(PAGE_ID);
      usePageDataRefresh(page);
      data =
        view === "page"
          ? useApiData<{ version: number }>("/api/record").data
          : useChartFetch<{ version: number }>({
              fetchUrl: "/api/record",
              realtimeTopic: ROW_TOPIC,
            }).data;
      return () => h("div");
    },
  });
  const app = createApp(Page);
  app.mount(document.createElement("div"));
  const tab: Tab = {
    api,
    loggedIn,
    browserTab,
    shown: () => data.value?.version,
    app,
  };
  tabs.push(tab);
  await settle();
  return tab;
};

/** The browser closes the tab: its channel goes quiet, its locks and stream go. */
const closeTab = async (tab: Tab): Promise<void> => {
  tab.browserTab.cut();
  tab.loggedIn.value = false;
  tabs = tabs.filter((candidate) => candidate !== tab);
  await settle();
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.stubEnv("SSR", false);
  for (const [name, value] of Object.entries({
    ref,
    watch,
    computed,
    toValue,
    onScopeDispose,
  }))
    vi.stubGlobal(name, value);
  vi.stubGlobal("useDmsState", <T>(_key: string, init: () => T) => ref(init()));
  vi.stubGlobal("isDmsHydrating", () => false);
  vi.stubGlobal("useDmsRuntimeConfig", () => ({
    public: { dms: { baseURL: BASE_URL } },
  }));
  vi.stubGlobal("useSessionRecovery", () => ({
    refreshSession: async () => true,
    redirectToAuth: async () => {},
  }));
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: async () => {
      pageReads.push(stored);
      return { version: stored };
    },
  }));
  stored = 0;
  writtenAt = Date.now() - LAST_EVENT_AGE_MS;
  isOlderServer = false;
  pageReads = [];
  holdSubscribes = false;
  holdAnswers = false;
  heldSubscribes = [];
  tabs = [];
  browser = createFakeBrowser();
  server = createRealtimeServer();
  installRealtimeFetch(server);
  const backend = globalThis.fetch;
  globalThis.fetch = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.startsWith(SUBSCRIBE_PREFIX)) return backend(input, init);
      if (holdSubscribes) {
        await new Promise<void>((resolve) => heldSubscribes.push(resolve));
      }
      await backend(input, init);
      const answer = { ok: true, topics: [ROW_TOPIC] };
      const changedAgo = { [ROW_TOPIC]: Date.now() - writtenAt };
      if (holdAnswers) {
        await new Promise<void>((resolve) => heldSubscribes.push(resolve));
      }
      return Response.json(isOlderServer ? answer : { ...answer, changedAgo });
    },
  );
});

afterEach(async () => {
  for (const tab of tabs) {
    tab.loggedIn.value = false;
    tab.app?.unmount();
  }
  await settle();
  globalThis.fetch = realFetch;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("a save made while the page's subscription is not in place", () => {
  it("reaches a page that subscribed after its first read", async () => {
    holdSubscribes = true;
    const tab = await openPageTab();
    expect(tab.shown()).toBe(0);

    write();
    await releaseSubscribes();

    expect(tab.api.pageTopics.value).toEqual([ROW_TOPIC]);
    expect(tab.shown()).toBe(1);
  });

  it("reaches a page whose stream dropped and came back", async () => {
    const tab = await openPageTab();
    server.lastConnection().end();
    await settle();

    write();
    await vi.advanceTimersByTimeAsync(500);
    await settle();

    expect(pageOf(defined(tab.api.sessionId.value))).toBe(PAGE_ID);
    expect(tab.shown()).toBe(1);
  });

  it("reaches a page in the other tab when the leader tab closes", async () => {
    const leader = await openBareTab();
    const tab = await openPageTab();
    expect(tab.api.pageTopics.value).toEqual([ROW_TOPIC]);

    write();
    await closeTab(leader);

    expect(pageOf(defined(tab.api.sessionId.value))).toBe(PAGE_ID);
    expect(tab.shown()).toBe(1);
  });
});

describe.each<RecordView>(["page", "card"])(
  "the %s's reads beside the load",
  (view) => {
    it("reads an event that came before the subscription, once", async () => {
      holdSubscribes = true;
      const tab = await openPageTab({ view });

      write();
      await releaseSubscribes();

      expect(tab.shown()).toBe(1);
      expect(pageReads).toEqual([0, 1]);
    });

    it("reads an event that came between the subscription and its answer, once (fails when only the server's answer dates events)", async () => {
      holdAnswers = true;
      const tab = await openPageTab({ view });

      write();
      await settle();
      await releaseSubscribes();

      expect(tab.shown()).toBe(1);
      expect(pageReads).toEqual([0, 1]);
    });

    it("reads nothing more when no event came (fails when the subscription alone owes a read)", async () => {
      holdSubscribes = true;
      const tab = await openPageTab({ view });

      await releaseSubscribes();

      expect(tab.api.pageTopics.value).toEqual([ROW_TOPIC]);
      expect(pageReads).toEqual([0]);
    });

    it("reads nothing more when it read after the event (fails when only the page's opening counts as a read)", async () => {
      const { refreshPageBlocks } =
        await import("../layers/dms-ui/app/utils/blockRefresh");
      holdSubscribes = true;
      await openPageTab({ view });

      write();
      await settle();
      const refreshed = refreshPageBlocks();
      await settle();
      await refreshed;
      expect(pageReads).toEqual([0, 1]);
      await releaseSubscribes();

      expect(pageReads).toEqual([0, 1]);
    });

    it("reads an event within one interval on a live page, once (fails when it reads beside the load, or not at all)", async () => {
      holdSubscribes = true;
      const tab = await openPageTab({ view, maxRate: LIVE_RATE_SECONDS });

      write();
      await releaseSubscribes();
      expect(pageReads).toEqual([0]);

      await vi.advanceTimersByTimeAsync(LIVE_RATE_SECONDS * 1000);
      expect(tab.shown()).toBe(1);
      await vi.advanceTimersByTimeAsync(LIVE_RATE_SECONDS * 3000);
      expect(pageReads).toEqual([0, 1]);
    });

    it("reads nothing more on a live page when no event came", async () => {
      await openPageTab({ view, maxRate: LIVE_RATE_SECONDS });
      await vi.advanceTimersByTimeAsync(LIVE_RATE_SECONDS * 3000);
      expect(pageReads).toEqual([0]);
    });

    it("reads an event that came while the server rendered the page (fails when a hydrating page counts as read at hydration)", async () => {
      writtenAt = Date.now() + 1000;
      await vi.advanceTimersByTimeAsync(2000);
      await openPageTab({ view, isHydrating: true });
      expect(pageReads).toHaveLength(2);
    });

    it("reads nothing more as it hydrates when no event came", async () => {
      await openPageTab({ view, isHydrating: true });
      expect(pageReads).toEqual([0]);
    });

    it("reads nothing more for an event older than the page it navigated to", async () => {
      writtenAt = Date.now() + 1000;
      await vi.advanceTimersByTimeAsync(2000);
      await openPageTab({ view });
      expect(pageReads).toHaveLength(1);
    });

    it("reads once more under a server that does not say when its topics changed", async () => {
      isOlderServer = true;
      holdSubscribes = true;
      await openPageTab({ view });
      await releaseSubscribes();
      expect(pageReads).toHaveLength(2);
    });
  },
);
