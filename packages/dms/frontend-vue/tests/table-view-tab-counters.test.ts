// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  mountTableView,
  settleTable,
  tableViewRuntime,
} from "./helpers/table-view-runtime";
import { defined } from "./helpers/defined";
import { useNavBadges } from "../layers/dms-ui/app/entries/composables/navigation/useNavBadges";
import { refreshPageBlocks } from "../layers/dms-ui/app/utils/blockRefresh";
import type { TableCountQuery } from "../layers/dms-ui/app/entries/composables/table-view/useTableRows";

const apps: Array<{ unmount: () => void }> = [];
const COUNTS_SETTLE_MS = 300;
const TABS = [
  {
    id: "open",
    label: "Open",
    filter: { accessorKey: "status", value: "open", mode: "is" },
  },
];

async function mount(answerCounts: () => Record<string, number>) {
  await tableViewRuntime(async (url: string) => {
    if (url.endsWith("/count/batch")) return answerCounts();
    return { results: [], total: 3, offset: 0, limit: 10 };
  });
  const result = await mountTableView({ tabs: TABS });
  apps.push(result.app);
  await settleTable();
  return result.container;
}

const placeholders = (host: HTMLElement) =>
  host.querySelectorAll('[aria-hidden="true"][aria-label]');

afterEach(() => {
  apps.splice(0).forEach((app) => app.unmount());
  vi.unstubAllGlobals();
});

it("writes each tab's count once the batch answers", async () => {
  const host = await mount(() => ({ all: 3, open: 2 }));
  expect(host.textContent).toMatch(/Open\s*2/);
  expect(placeholders(host)).toHaveLength(0);
}, 20000);

it("leaves no placeholder in a tab whose counters failed to load", async () => {
  const host = await mount(() => {
    throw { statusCode: 500, data: { message: "count failed" } };
  });
  expect(host.textContent).toContain("Open");
  expect(placeholders(host)).toHaveLength(0);
}, 20000);

it("keeps the menu badge on the active rows while the archive is listed (fails when it shows the archive's count)", async () => {
  await tableViewRuntime(
    async (url: string, options?: { query?: TableCountQuery["query"] }) => {
      if (!url.endsWith("/count/batch")) {
        return { results: [], total: 3, offset: 0, limit: 10 };
      }
      const entries = [options?.query?.query ?? []].flat().map(String);
      return Object.fromEntries(
        entries.map((entry) => {
          const [id = "", search] = entry.split("?");
          const isArchive =
            new URLSearchParams(search).get("showArchived") === "true";
          return [decodeURIComponent(id), isArchive ? 99 : 7];
        }),
      );
    },
  );
  const { app, container } = await mountTableView({
    archiveMode: true,
    rowActions: { showArchived: true },
    tabs: TABS.map((tab) => ({ ...tab, navBadge: true })),
  });
  apps.push(app);
  const { badges } = useNavBadges();
  await vi.waitFor(() => expect(badges.value.sales?.label).toBe("7"));

  defined(container.querySelector<HTMLElement>("#archive-toggle")).click();
  await vi.waitFor(() => expect(container.textContent).toMatch(/Open\s*99/));
  await new Promise((resolve) => setTimeout(resolve, COUNTS_SETTLE_MS));

  expect(badges.value.sales?.label).toBe("7");
}, 20000);

const LINK_TABS = [
  {
    id: "invites",
    label: "Invites",
    to: "/invites",
    countFrom: "/api/invites",
  },
];

const inviteCount = (host: HTMLElement) =>
  /Invites\s*(\d+)/.exec(host.textContent ?? "")?.[1];

it("counts the active rows a link tab's page lists (fails when the archived ones count too)", async () => {
  await tableViewRuntime(
    async (url: string, options?: { query?: TableCountQuery["query"] }) => {
      if (url !== "/api/invites/list") return { results: [], total: 0 };
      const isActiveOnly = String(options?.query?.showArchived) === "false";
      return { results: [], total: isActiveOnly ? 7 : 12 };
    },
  );
  const { app, container } = await mountTableView({ tabs: LINK_TABS });
  apps.push(app);
  await vi.waitFor(() => expect(inviteCount(container)).toBeDefined());
  expect(inviteCount(container)).toBe("7");
}, 20000);

it("keeps the newest count of a link tab (fails when an older answer lands last)", async () => {
  const held: Array<(total: number) => void> = [];
  let isHolding = false;
  await tableViewRuntime((url: string) => {
    if (url !== "/api/invites/list" || !isHolding) {
      return Promise.resolve({ results: [], total: 7 });
    }
    return new Promise((resolve) =>
      held.push((total) => resolve({ results: [], total })),
    );
  });
  const { app, container } = await mountTableView({ tabs: LINK_TABS });
  apps.push(app);
  await vi.waitFor(() => expect(inviteCount(container)).toBe("7"));

  isHolding = true;
  const refreshes = [refreshPageBlocks(), refreshPageBlocks()];
  await settleTable();
  const [answerOlder, answerNewer] = held;
  defined(answerNewer)(9);
  await settleTable();
  defined(answerOlder)(8);
  await Promise.all(refreshes);
  await settleTable();

  expect(inviteCount(container)).toBe("9");
}, 20000);
