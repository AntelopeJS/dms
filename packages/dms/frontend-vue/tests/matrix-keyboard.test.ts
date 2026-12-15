// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
