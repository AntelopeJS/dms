// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { App } from "vue";
import {
  mountTableView,
  settleTable,
  tableViewRuntime,
} from "./helpers/table-view-runtime";
import { defined } from "./helpers/defined";

const ORDERS = ["r1", "r2"].map((id) => ({
  _id: id,
  name: `Order ${id}`,
  secret: "s",
}));

let requests: string[] = [];
let app: App | undefined;

beforeEach(async () => {
  requests = [];
  localStorage.clear();
  await tableViewRuntime(async (url: string) => {
    requests.push(url);
    return url.endsWith("/list")
      ? { results: ORDERS, total: 5, offset: 0, limit: 2 }
      : { count: 1 };
  });
});

afterEach(() => {
  app?.unmount();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mountOrders() {
  const mounted = await mountTableView({
    pageSize: 2,
    rowActions: {
      hasSelection: true,
      delete: true,
      custom: [
        {
          label: "Rerun",
          bulk: { allMatching: true },
          target: { type: "api", url: "/api/rerun", successMessage: "ok" },
        },
      ],
    },
  });
  app = mounted.app;
  document.body.append(mounted.container);
  await settleTable();
  return mounted.container;
}

async function press(host: HTMLElement, text: string) {
  defined(
    [...host.querySelectorAll("button")].find((button) =>
      `${button.textContent} ${button.getAttribute("label")}`.includes(text),
    ),
  ).click();
  await settleTable();
}

async function toggleRow(host: HTMLElement, id: string) {
  defined(
    host.querySelector<HTMLElement>(
      `tr[data-row-id="${id}"] button[role="checkbox"]`,
    ),
  ).click();
  await settleTable();
}

const rerunUrl = () => requests.find((url) => url.startsWith("/api/rerun"));

describe("a bulk action after Select all matching", () => {
  it("runs on the rows still ticked once one is unticked (fails when only an empty selection ends all matching)", async () => {
    const host = await mountOrders();
    await toggleRow(host, "r1");
    await toggleRow(host, "r2");
    await press(host, "select_all_matching");
    await toggleRow(host, "r2");
    await press(host, "Rerun");
    await vi.waitFor(() => expect(rerunUrl()).toBe("/api/rerun?ids=r1"));
  });
});
