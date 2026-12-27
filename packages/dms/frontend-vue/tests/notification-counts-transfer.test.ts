// @vitest-environment jsdom
/**
 * The header bell's counts as the dashboard frame reads them with the page,
 * through the runtime's real async data: a server render shows the badge,
 * and the browser's bell, and whatever else shows the counts, start from the
 * same counts without asking again. A signed-out visit reads nothing. The page
 * beside the bell reads its own data again on each event of its topics; the
 * bell reads again only after an action of the user.
 *
 * @packageDocumentation
 */
import { defineComponent, h, nextTick, ref, type App } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RealtimeTopicHandler } from "../layers/dms-core/app/composables/realtime/useUserRealtime";
import type { FeedCounts } from "../layers/dms-layout/app/composables/notification/useNotifications";
import { refreshPageBlocks } from "../layers/dms-ui/app/utils/blockRefresh";
import { usePageDataRefresh } from "../layers/dms-ui/app/entries/composables/live/usePageDataRefresh";
import {
  hydrate,
  mountInBrowser,
  serverRender,
  stubApiData,
} from "./helpers/api-data-runtime";

const COUNTS: FeedCounts = { all: 5, unread: 3, unreadTone: "warning" };
const COUNTS_URL = "/dms/pages/settings/user/notifications/counts";
const ROWS_URL = "/api/orders";
const ROW_TOPIC = `tableview:row:${ROWS_URL}`;
let feed = COUNTS;
const authFetch = vi.fn(async (_url: string) => ({ ...feed }));
const loggedIn = ref(true);
const mounted: App[] = [];

stubApiData(authFetch);
vi.stubGlobal("useDmsUserSession", () => ({ loggedIn }));
vi.stubGlobal("useComponentEvent", () => ({ sendComponentEvent: vi.fn() }));
const { useNotifications, useRenderedBellCounts } =
  await import("../layers/dms-layout/app/composables/notification/useNotifications");
vi.stubGlobal("useNotifications", useNotifications);

/** The bell's badge, or the profile's summary: the shared counts. */
const Counts = defineComponent({
  setup() {
    const { unreadCount, unreadTone, areCountsLoaded } = useNotifications();
    return () =>
      h(
        "span",
        areCountsLoaded.value
          ? `${unreadCount.value}:${unreadTone.value}`
          : "unknown",
      );
  },
});

const Frame = defineComponent({
  setup() {
    useRenderedBellCounts();
    return () => h("div", [h(Counts), h(Counts)]);
  },
});

let publish: RealtimeTopicHandler;
const Page = defineComponent({
  setup() {
    usePageDataRefresh({
      pageTopics: ref([ROW_TOPIC]),
      subscribe(_topic, handler) {
        publish = handler;
        return () => {};
      },
    });
    const { status } = useApiData(ROWS_URL);
    return () => h("main", { "data-status": status.value });
  },
});

const readsOf = (url: string) =>
  authFetch.mock.calls.filter(([read]) => read === url).length;
const settle = () => new Promise((done) => setTimeout(done, 40));

async function openPage(): Promise<HTMLElement> {
  vi.stubEnv("SSR", false);
  const { app, container } = mountInBrowser(
    defineComponent({ setup: () => () => h("div", [h(Frame), h(Page)]) }),
  );
  mounted.push(app);
  await settle();
  expect(container.textContent).toBe("3:warning3:warning");
  expect([readsOf(ROWS_URL), readsOf(COUNTS_URL)]).toEqual([1, 1]);
  return container;
}

beforeEach(() => {
  loggedIn.value = true;
  feed = COUNTS;
  authFetch.mockClear();
});

afterEach(() => {
  mounted.splice(0).forEach((app) => app.unmount());
  vi.unstubAllEnvs();
});

it("renders the bell's counts on the server, and the browser starts from them without asking", async () => {
  vi.stubEnv("SSR", true);
  const { html, payload } = await serverRender(Frame);
  vi.stubEnv("SSR", false);
  expect(html).toBe("<div><span>3:warning</span><span>3:warning</span></div>");
  expect(authFetch).toHaveBeenCalledTimes(1);

  authFetch.mockClear();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { app, container } = hydrate(Frame, html, payload);
  mounted.push(app);
  await nextTick();
  await new Promise((done) => setTimeout(done, 0));
  expect(authFetch).not.toHaveBeenCalled();
  expect(container.innerHTML).toBe(html);
  expect(warn.mock.calls.flat().join(" ")).not.toMatch(/hydration/i);
  warn.mockRestore();
});

it("reads nothing for a signed-out visit", async () => {
  loggedIn.value = false;
  const { app, container } = mountInBrowser(Frame);
  mounted.push(app);
  await nextTick();
  expect(authFetch).not.toHaveBeenCalled();
  expect(container.textContent).toBe("unknownunknown");
});

it("leaves the counts alone when a row of the page is saved (fails when the bell reads with the page, which asks for them in every open tab)", async () => {
  await openPage();

  publish({ topic: ROW_TOPIC, type: "updated", ts: Date.now() });
  await settle();

  expect([readsOf(ROWS_URL), readsOf(COUNTS_URL)]).toEqual([2, 1]);
});

it("shows the new count after an action of the user, with no event for it, and reads it once (fails when the bell follows only the realtime stream, which leaves the old number while the stream is down)", async () => {
  const container = await openPage();

  feed = { all: 0, unread: 0 };
  await refreshPageBlocks();
  await nextTick();

  expect(container.textContent).toBe("0:undefined0:undefined");
  expect([readsOf(ROWS_URL), readsOf(COUNTS_URL)]).toEqual([2, 2]);
});
