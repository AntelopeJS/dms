// @vitest-environment jsdom
/**
 * A list growing by "Load more", which asks for every row it shows again with
 * each page: which rows it draws, by the components updated inside them.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { App, ComponentPublicInstance } from "vue";
import {
  mountTableView,
  settleTable,
  tableViewRuntime,
} from "./helpers/table-view-runtime";
import { defined } from "./helpers/defined";
import { EDIT_FIELDS, editForm } from "./helpers/inline-edit-table";
import { scrollAllIntoView, stubObservers } from "./helpers/fake-observers";

const PAGE_SIZE = 2;

const listedOrders = Array.from({ length: 20 }, (_, index) => ({
  _id: `r${index + 1}`,
  name: `Order ${index + 1}`,
  secret: "kept",
}));
let orders = listedOrders;
let routeCap = Infinity;
let onListed: (() => void) | undefined;
let names = new Map<string, string>();
let held: Array<() => void> | undefined;
let updatedRows: string[] = [];
let mounted: App | undefined;

beforeEach(async () => {
  orders = listedOrders;
  routeCap = Infinity;
  onListed = undefined;
  names = new Map();
  held = undefined;
  updatedRows = [];
  localStorage.clear();
  await tableViewRuntime(
    (
      _url: string,
      options?: { query?: { offset?: number; limit?: number } },
    ) => {
      const offset = options?.query?.offset ?? 0;
      const limit = Math.min(options?.query?.limit ?? PAGE_SIZE, routeCap);
      const answer = {
        results: orders.slice(offset, offset + limit).map((order) => ({
          ...order,
          name: names.get(order._id) ?? order.name,
        })),
        total: orders.length,
        offset,
        limit,
      };
      onListed?.();
      const waiting = held;
      if (!waiting) return Promise.resolve(answer);
      return new Promise((resolve) => waiting.push(() => resolve(answer)));
    },
  );
});

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

/** Notes the row each updated component is drawn in. */
function watchRows(app: App): void {
  app.mixin({
    updated(this: ComponentPublicInstance) {
      const root: unknown = this.$el;
      if (!(root instanceof Node)) return;
      const [row] = [root, root.parentNode, root.nextSibling].flatMap((node) =>
        node instanceof Element ? (node.closest("tr[data-row-id]") ?? []) : [],
      );
      if (row) updatedRows.push(row.getAttribute("data-row-id") ?? "");
    },
  });
}

async function mountList(
  options: Parameters<typeof mountTableView>[0] = {},
): Promise<HTMLElement> {
  const { app, container } = await mountTableView(
    { pagination: "loadMore", pageSize: PAGE_SIZE, ...options },
    watchRows,
  );
  mounted = app;
  document.body.append(container);
  await settleTable();
  return container;
}

const rowsOf = (host: HTMLElement) =>
  [...host.querySelectorAll("tr[data-row-id]")].map((row) =>
    row.getAttribute("data-row-id"),
  );

function loadMore(host: HTMLElement): void {
  defined(
    host.querySelector<HTMLElement>('button[label="dms.pagination.load_more"]'),
  ).click();
}

describe("Load more", () => {
  it.each([
    ["plain cells", {}],
    [
      "cells edited in place",
      {
        inlineEdit: true,
        formComponents: { edit: editForm(EDIT_FIELDS.slice(0, 1)) },
        rowActions: { edit: true },
      },
    ],
    ["detail bands to open", { expandable: { fields: [{ key: "secret" }] } }],
  ])(
    "draws none of the rows on screen again, with %s (fails when a row follows the loading state, the new object of an equal record, or a render of the table view)",
    async (_cells, options) => {
      const host = await mountList(options);
      const seen = [...rowsOf(host)];
      expect(seen).toEqual(["r1", "r2"]);
      for (const pages of [2, 3]) {
        updatedRows = [];
        const waiting: Array<() => void> = (held = []);
        loadMore(host);
        await settleTable();
        expect(waiting).toHaveLength(1);
        waiting.forEach((answer) => answer());
        await settleTable();
        expect(rowsOf(host)).toHaveLength(pages * PAGE_SIZE);
        expect(updatedRows.filter((id) => seen.includes(id))).toEqual([]);
        seen.push(...rowsOf(host).slice(seen.length));
      }
    },
  );

  it("shows the rows as loading when their answer takes over 200 ms, and only then (fails when every click marks the table, which styles every row on screen twice)", async () => {
    const host = await mountList();
    const isMarked = () =>
      host.querySelector("table[data-rows-loading]") !== null;
    const waiting: Array<() => void> = (held = []);
    loadMore(host);
    await settleTable();
    expect(isMarked()).toBe(false);
    await vi.waitFor(() => expect(isMarked()).toBe(true));
    waiting.forEach((answer) => answer());
    await settleTable();
    expect(isMarked()).toBe(false);
  });

  it("draws again the one row whose record changed meanwhile (fails when a row on screen keeps its first record)", async () => {
    const host = await mountList();
    names = new Map([["r2", "Order 2, renamed"]]);
    updatedRows = [];
    loadMore(host);
    await settleTable();
    expect(rowsOf(host)).toEqual(["r1", "r2", "r3", "r4"]);
    expect(host.querySelector('tr[data-row-id="r2"]')?.textContent).toContain(
      "Order 2, renamed",
    );
    expect(updatedRows).toContain("r2");
    expect(updatedRows).not.toContain("r1");
  });
});

describe("a list route that caps its page", () => {
  const CAP = 3;
  const idsUpTo = (count: number) =>
    Array.from({ length: count }, (_, index) => `r${index + 1}`);

  it("loads the rows past the cap (fails when the list stops at the first answer)", async () => {
    routeCap = CAP;
    const host = await mountList();
    for (const pages of [2, 3, 4]) {
      loadMore(host);
      await settleTable();
      expect(rowsOf(host)).toEqual(idsUpTo(pages * PAGE_SIZE));
    }
  });

  it("loads them as the footer scrolls into view", async () => {
    stubObservers();
    routeCap = CAP;
    const host = await mountList({ pagination: "infinite" });
    for (const pages of [2, 3, 4]) {
      scrollAllIntoView();
      await settleTable();
      expect(rowsOf(host)).toEqual(idsUpTo(pages * PAGE_SIZE));
    }
  });

  it("lists a row once when a new one pushes it into the next read (fails when it is drawn twice)", async () => {
    routeCap = CAP;
    const host = await mountList();
    onListed = () => {
      onListed = undefined;
      orders = [{ _id: "new", name: "New order", secret: "kept" }, ...orders];
    };
    loadMore(host);
    await settleTable();
    expect(rowsOf(host)).toEqual(["r1", "r2", "r3"]);
  });
});
