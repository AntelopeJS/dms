// @vitest-environment jsdom
/**
 * A held data-controller table tells its routes when its rows were frozen.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  mountTableView,
  settleTable,
  tableViewRuntime,
} from "./helpers/table-view-runtime";
import {
  startTableRealtime,
  stopTableRealtime,
  publishTableEvent,
} from "./helpers/table-runtime";
import {
  createPageLiveController,
  type PageLiveController,
} from "../layers/dms-ui/app/entries/composables/live/pageLiveController";
import { setCurrentPageLive } from "../layers/dms-ui/app/entries/composables/live/currentPageLive";
import { refreshPageBlocks } from "../layers/dms-ui/app/utils/blockRefresh";
import { usePreferences } from "../layers/dms-core/app/composables/user/usePreferences";
import { CONTENT_LANGUAGE_HEADER } from "../layers/dms-core/app/composables/auth/useAuthFetch";
import type { TableCountQuery } from "../layers/dms-ui/app/entries/composables/table-view/useTableRows";

const TOPIC = "api:orders";
const NEW_ROWS = "liveHold:new";
type FetchOptions = { query?: TableCountQuery["query"] };

/** Whether each request sent carried the bound, by what it read. */
let sent: Array<[read: string, isBounded: boolean]> = [];
const apps: Array<{ unmount: () => void }> = [];
let live: PageLiveController;

function record(url: string, query: TableCountQuery["query"] = {}) {
  if (url.endsWith("/list")) sent.push(["list", "liveHeldAt" in query]);
  const entries = Array.isArray(query.query) ? query.query.map(String) : [];
  for (const entry of entries) {
    const [id = "", search] = entry.split("?");
    const name = decodeURIComponent(id);
    const read =
      name === NEW_ROWS ? NEW_ROWS : /^\d{4}-/.test(name) ? "day" : "tab";
    sent.push([read, new URLSearchParams(search).has("liveHeldAt")]);
  }
}

const reads = () =>
  [...new Set(sent.map(([read, isBounded]) => `${read} ${isBounded}`))].sort();

beforeEach(async () => {
  await tableViewRuntime(async (url: string, options?: FetchOptions) => {
    record(url, options?.query);
    if (url.endsWith("/count/batch")) return {};
    const results = [
      { _id: "r1", name: "Order", createdAt: "2026-10-11T08:00:00.000Z" },
    ];
    return { results, total: 1, offset: 0, limit: 10 };
  });
  usePreferences().removePreference("tables");
  vi.stubGlobal("CONTENT_LANGUAGE_HEADER", CONTENT_LANGUAGE_HEADER);
  await startTableRealtime();
  live = createPageLiveController("sales", {});
  setCurrentPageLive(live);
});

afterEach(async () => {
  apps.splice(0).forEach((app) => app.unmount());
  live.dispose();
  setCurrentPageLive(null);
  await stopTableRealtime();
  vi.unstubAllGlobals();
});

it("bounds a held controller table's list, tab and day-group counts, not its count of new rows (fails when a controller table, or its group counts, send no bound)", async () => {
  const { app } = await mountTableView({
    realtimeTopic: TOPIC,
    liveHold: { whileOnScreen: false },
    tabs: [{ id: "open", label: "Open" }],
    defaultDisplay: "grouped",
    displays: [
      { id: "table" },
      {
        id: "grouped",
        options: { groupByField: "createdAt", by: "day", count: true },
      },
    ],
  });
  apps.push(app);
  await vi.waitFor(() =>
    expect(reads()).toEqual(["day false", "list false", "tab false"]),
  );

  sent = [];
  live.pause();
  await settleTable();
  expect(sent).toEqual([]);

  await publishTableEvent(TOPIC);
  await vi.waitFor(() => expect(reads()).toEqual([`${NEW_ROWS} false`]), {
    timeout: 3000,
  });

  sent = [];
  await refreshPageBlocks();
  await settleTable();
  expect(reads()).toEqual(["day true", "list true", "tab true"]);

  await publishTableEvent(TOPIC);
  sent = [];
  live.resume();
  await settleTable();
  await settleTable();
  expect(reads()).toEqual(["day false", "list false", "tab false"]);
}, 20000);
