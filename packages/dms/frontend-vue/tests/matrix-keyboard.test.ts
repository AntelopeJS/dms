// @vitest-environment jsdom
import { getCoreRowModel, useVueTable } from "@tanstack/vue-table";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineComponent, h } from "vue";
import {
  cellAt,
  COLUMNS,
  fakeRoute,
  matrixColumn,
  matrixRuntime,
  matrixTeardown,
  mountMatrix,
  press,
  settle,
  type FakeRoute,
} from "./helpers/matrix-runtime";
import { mountInBrowser } from "./helpers/api-data-runtime";
import { defined } from "./helpers/defined";
import { useMatrix } from "../layers/dms-ui/app/entries/composables/matrix/useMatrix";
import type { Data } from "../layers/dms-ui/app/types/table/base";

let route: FakeRoute;
const apps: { unmount: () => void }[] = [];

async function mount(overrides: Parameters<typeof mountMatrix>[0] = {}) {
  const mounted = await mountMatrix(overrides);
  apps.push(mounted.app);
  return mounted.container;
}

/** Presses `key` on the cell at `from` and answers where the keyboard is now. */
async function moveFrom(
  host: HTMLElement,
  from: [string, string],
  key: string,
  init: KeyboardEventInit = {},
) {
  const event = press(cellAt(host, ...from), key, init);
  await settle();
  const active = document.activeElement;
  return {
    event,
    at:
      active instanceof HTMLElement
        ? [active.dataset.rowId, active.dataset.columnId]
        : undefined,
  };
}

const tabStops = (host: HTMLElement) =>
  [...host.querySelectorAll('[data-matrix-cell][tabindex="0"]')].map(
    (cell) =>
      cell instanceof HTMLElement && [
        cell.dataset.rowId,
        cell.dataset.columnId,
      ],
  );

beforeEach(async () => {
  window.history.replaceState(null, "", "/");
  localStorage.clear();
  document.cookie = "dms-preferences=; path=/; max-age=0";
  route = fakeRoute();
  await matrixRuntime(route);
});

afterEach(() => {
  apps.splice(0).forEach((app) => app.unmount());
  document.body.replaceChildren();
  matrixTeardown();
});

describe("the keyboard of the grid", () => {
  it("gives the Tab key to one cell at a time and moves it with the arrows (fails when several cells take the Tab key, or an arrow leaves the Tab stop behind)", async () => {
    const host = await mount();
    expect(tabStops(host)).toEqual([["r1", "name"]]);
    expect((await moveFrom(host, ["r1", "name"], "ArrowRight")).at).toEqual([
      "r1",
      "price",
    ]);
    expect(tabStops(host)).toEqual([["r1", "price"]]);
    expect((await moveFrom(host, ["r1", "price"], "ArrowDown")).at).toEqual([
      "r2",
      "price",
    ]);
    expect((await moveFrom(host, ["r2", "price"], "ArrowLeft")).at).toEqual([
      "r2",
      "name",
    ]);
    expect((await moveFrom(host, ["r2", "name"], "ArrowUp")).at).toEqual([
      "r1",
      "name",
    ]);
    expect((await moveFrom(host, ["r1", "name"], "ArrowUp")).at).toEqual([
      "r1",
      "name",
    ]);
    expect(tabStops(host)).toEqual([["r1", "name"]]);
  });

  it("goes to the edges with Home, End and Ctrl, and by pages with PageDown and PageUp (fails when a key is unbound or leaves the grid)", async () => {
    const host = await mount();
    expect((await moveFrom(host, ["r2", "price"], "End")).at).toEqual([
      "r2",
      "added",
    ]);
    expect((await moveFrom(host, ["r2", "added"], "Home")).at).toEqual([
      "r2",
      "name",
    ]);
    expect(
      (await moveFrom(host, ["r2", "name"], "ArrowDown", { ctrlKey: true })).at,
    ).toEqual(["r3", "name"]);
    expect(
      (await moveFrom(host, ["r3", "name"], "End", { ctrlKey: true })).at,
    ).toEqual(["r3", "added"]);
    expect((await moveFrom(host, ["r3", "added"], "PageUp")).at).toEqual([
      "r1",
      "added",
    ]);
    expect((await moveFrom(host, ["r1", "added"], "PageDown")).at).toEqual([
      "r3",
      "added",
    ]);
  });

  it("moves over the columns the table shows (fails when a hidden column takes the focus or the move goes nowhere)", async () => {
    const host = await mount({
      columns: [
        matrixColumn("name", "string", "dms-input-text", { header: "Name" }),
        matrixColumn("price", "price", "dms-input-number", {
          header: "Price",
          isVisible: false,
        }),
        ...COLUMNS.slice(2),
      ],
    });
    expect(host.querySelector('[data-column-id="price"]')).toBeNull();
    expect((await moveFrom(host, ["r1", "name"], "ArrowRight")).at).toEqual([
      "r1",
      "stock",
    ]);
    expect((await moveFrom(host, ["r1", "stock"], "ArrowLeft")).at).toEqual([
      "r1",
      "name",
    ]);
    expect((await moveFrom(host, ["r1", "name"], "Tab")).at).toEqual([
      "r1",
      "added",
    ]);
  });

  it("goes to the next editable cell with Tab and the previous with Shift+Tab, and leaves the grid after the last (fails when Tab stops on a read-only cell, or traps the focus)", async () => {
    const host = await mount();
    const next = await moveFrom(host, ["r1", "name"], "Tab");
    expect(next.at).toEqual(["r1", "price"]);
    expect(next.event.defaultPrevented).toBe(true);
    expect((await moveFrom(host, ["r1", "price"], "Tab")).at).toEqual([
      "r1",
      "added",
    ]);
    expect((await moveFrom(host, ["r1", "added"], "Tab")).at).toEqual([
      "r2",
      "name",
    ]);
    expect(
      (await moveFrom(host, ["r2", "name"], "Tab", { shiftKey: true })).at,
    ).toEqual(["r1", "added"]);
    const last = press(cellAt(host, "r3", "added"), "Tab");
    expect(last.defaultPrevented).toBe(false);
  });
});

describe("the keyboard of a grid with pinned columns", () => {
  it("follows the columns as a row draws them once one is pinned (fails when a pinned column keeps its old place in the moves or the Tab stop)", () => {
    const ids = COLUMNS.map(({ id }) => id);
    const drawn = mountInBrowser(
      defineComponent({
        setup() {
          const matrix = useMatrix({
            columns: () => COLUMNS,
            rowIdKey: () => undefined,
            labelKey: () => undefined,
            saveUrl: () => undefined,
            saveMode: () => undefined,
            conflicts: () => undefined,
            review: () => undefined,
            undoSeconds: () => undefined,
          });
          const table = useVueTable<Data>({
            data: [{ _id: "r1" }],
            columns: ids.map((id) => ({ id, accessorKey: id })),
            getRowId: (row) => String(row._id),
            getCoreRowModel: getCoreRowModel(),
            state: { columnPinning: { left: ["added"], right: ["name"] } },
          });
          const cells = defined(table.getRowModel().rows[0]).getVisibleCells();
          expect(matrix.focusOrderOf(table).columnIds).toEqual(
            cells.map((cell) => cell.column.id),
          );
          expect(ids.filter((id) => matrix.isTabStop(table, "r1", id))).toEqual(
            ["added"],
          );
          return () => h("div");
        },
      }),
    );
    apps.push(drawn.app);
    expect.assertions(2);
  });
});
