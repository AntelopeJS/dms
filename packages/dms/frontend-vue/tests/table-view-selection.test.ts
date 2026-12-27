// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  mountTableView,
  settleTable,
  tableViewRuntime,
} from "./helpers/table-view-runtime";
import type { MountConfig } from "./table-view-paging-display";
import { usePreferences } from "../layers/dms-core/app/composables/user/usePreferences";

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
});

afterEach(() => {
  apps.splice(0).forEach((app) => app.unmount());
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
