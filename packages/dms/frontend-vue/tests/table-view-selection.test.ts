// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  mountTableView,
  settleTable,
  tableViewRuntime,
} from "./helpers/table-view-runtime";
import {
  publishTableEvent,
  startTableRealtime,
  stopTableRealtime,
} from "./helpers/table-runtime";
import type { MountConfig } from "./table-view-paging-display";
import { CONTENT_LANGUAGE_HEADER } from "../layers/dms-core/app/composables/auth/useAuthFetch";
import { usePreferences } from "../layers/dms-core/app/composables/user/usePreferences";
import { setCurrentPageLive } from "../layers/dms-ui/app/entries/composables/live/currentPageLive";
import { createPageLiveController } from "../layers/dms-ui/app/entries/composables/live/pageLiveController";

const apps: Array<{ unmount: () => void }> = [];
const reruns: string[] = [];
let rows = [
  { _id: "r1", name: "First" },
  { _id: "r2", name: "Second" },
];

const RERUN_CONFIG: MountConfig = {
  rowActions: {
    hasSelection: true,
    custom: [
      {
        label: "Re-run",
        bulk: { allMatching: true },
        target: { type: "api", url: "/api/rerun", successMessage: "Done" },
      },
    ],
  },
};

beforeEach(async () => {
  reruns.length = 0;
  rows = [
    { _id: "r1", name: "First" },
    { _id: "r2", name: "Second" },
  ];
  await tableViewRuntime(async (url: string) => {
    if (url.includes("/rerun")) reruns.push(url);
    return url.endsWith("/list")
      ? { results: rows, total: 40, offset: 0, limit: 2 }
      : {};
  });
  usePreferences().removePreference("tables");
  vi.stubGlobal("CONTENT_LANGUAGE_HEADER", CONTENT_LANGUAGE_HEADER);
  await startTableRealtime();
});

afterEach(async () => {
  apps.splice(0).forEach((app) => app.unmount());
  await stopTableRealtime();
  vi.unstubAllGlobals();
});

async function mount(config: MountConfig) {
  const { app, container } = await mountTableView(config);
  apps.push(app);
  await settleTable();
  await settleTable();
  return container;
}

async function toggleRow(host: HTMLElement, id: string) {
  const box = host.querySelector(`tr[data-row-id="${id}"] [role="checkbox"]`);
  if (!(box instanceof HTMLElement)) throw new Error(`Missing row ${id}`);
  box.click();
  await settleTable();
}

async function clickText(host: HTMLElement, label: string) {
  const button = [...host.querySelectorAll("button")].find(
    (element) =>
      (element.textContent?.trim() || element.getAttribute("label")) === label,
  );
  if (!button) throw new Error(`Missing ${label}`);
  button.click();
  await settleTable();
  await settleTable();
}

it("leaves a row unticked after 'Select all matching' out of the bulk action (fails when the action still runs on every matching row)", async () => {
  const host = await mount({ ...RERUN_CONFIG, pageSize: 2 });
  await toggleRow(host, "r1");
  await toggleRow(host, "r2");
  await clickText(host, "dms.table.select_all_matching");
  await toggleRow(host, "r2");
  await clickText(host, "Re-run");
  expect(reruns).toEqual(["/api/rerun?ids=r1"]);
});

it("drops a row another tab archives from the selection (fails when the bulk action still names it)", async () => {
  const host = await mount(RERUN_CONFIG);
  await toggleRow(host, "r1");
  await toggleRow(host, "r2");
  rows = [{ _id: "r1", name: "First" }];
  await publishTableEvent("tableview:row:/api/orders", false, {
    type: "updated",
    payload: { ids: ["r2"], archived: true },
    ts: 1,
  });
  await settleTable();
  await settleTable();
  await clickText(host, "Re-run");
  expect(reruns).toEqual(["/api/rerun?ids=r1"]);
});

it("drops a row deleted during a pause from the selection once the page resumes (fails when the bulk action still names it)", async () => {
  const live = createPageLiveController("sales", {});
  setCurrentPageLive(live);
  try {
    const host = await mount(RERUN_CONFIG);
    await toggleRow(host, "r1");
    await toggleRow(host, "r2");
    live.pause();
    await settleTable();
    rows = [{ _id: "r1", name: "First" }];
    await publishTableEvent("tableview:row:/api/orders", false, {
      type: "deleted",
      payload: { ids: ["r2"] },
      ts: 1,
    });
    live.resume();
    await settleTable();
    await settleTable();
    await clickText(host, "Re-run");
    expect(reruns).toEqual(["/api/rerun?ids=r1"]);
  } finally {
    live.dispose();
    setCurrentPageLive(null);
  }
});
