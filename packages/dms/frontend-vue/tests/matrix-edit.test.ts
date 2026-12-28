// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as vue from "vue";
import { refreshPageBlocks } from "../layers/dms-ui/app/utils/blockRefresh";
import {
  cellAt,
  fakeRoute,
  matrixRuntime,
  matrixTeardown,
  mountMatrix,
  press,
  ROWS,
  settle,
  typeInto,
  words,
  type FakeRoute,
  type Outputs,
  type SaveAnswer,
  type ToastCall,
} from "./helpers/matrix-runtime";
import { buttonLabelled, saveBarOf } from "./helpers/matrix-assertions";
import { deferred } from "./helpers/block-save-harness";
import { defined } from "./helpers/defined";

let route: FakeRoute;
let outputs: Outputs;
const apps: { unmount: () => void }[] = [];

async function mount(overrides: Parameters<typeof mountMatrix>[0] = {}) {
  const mounted = await mountMatrix(overrides);
  apps.push(mounted.app);
  return mounted.container;
}

const actionOf = (toast: ToastCall | undefined, label: string) =>
  defined(defined(toast).actions?.find((action) => action.label === label));

const change = (
  columnId: string,
  value: number,
  previous: number,
  rowId = "r1",
) => ({
  rowId,
  columnId,
  value,
  previous,
});

beforeEach(async () => {
  window.history.replaceState(null, "", "/");
  localStorage.clear();
  document.cookie = "dms-preferences=; path=/; max-age=0";
  route = fakeRoute();
  outputs = await matrixRuntime(route);
});

afterEach(() => {
  apps.splice(0).forEach((app) => app.unmount());
  document.body.replaceChildren();
  matrixTeardown();
});

describe("an immediate edit", () => {
  it("posts one change with the value it started from, and keeps the value it saved (fails when previous is lost or the cell falls back to the listed value)", async () => {
    const host = await mount();
    await typeInto(host, "r1", "price", "700");
    expect(route.saves()).toEqual([
      { changes: [change("price", 700, 649)], conflicts: "overwrite" },
    ]);
    expect(cellAt(host, "r1", "price").textContent).toBe("€700.00");
    expect(cellAt(host, "r1", "price").dataset.state).toBeUndefined();
  });

  it("draws the rows the route answered, until the table lists its rows again (fails when an answered row is dropped, or hides a newer listing)", async () => {
    route.onSave = () => ({
      rows: [
        {
          _id: "r1",
          name: "Oak standing desk",
          price: 700,
          stock: 11,
          added: "2026-03-12",
          $cells: { stock: { tone: "warning" } },
        },
      ],
    });
    const host = await mount();
    await typeInto(host, "r1", "price", "700");
    expect(cellAt(host, "r1", "stock").textContent).toBe("11");
    expect(cellAt(host, "r1", "stock").className).toContain("bg-warning/12");
    route.rows = [{ ...ROWS[0], price: 705, stock: 9 }, ...route.rows.slice(1)];
    await refreshPageBlocks();
    await settle();
    expect(cellAt(host, "r1", "price").textContent).toBe("€705.00");
    expect(cellAt(host, "r1", "stock").textContent).toBe("9");
  });

  it("goes back to its cell with the keyboard, and Escape records nothing (fails when a cancelled edit is saved)", async () => {
    const host = await mount();
    const cell = cellAt(host, "r1", "price");
    press(cell, "Enter");
    await settle();
    const input = defined(host.querySelector("[data-cell-editor] input"));
    press(input, "Escape");
    await settle();
    expect(route.saves()).toEqual([]);
    expect(document.activeElement).toBe(cellAt(host, "r1", "price"));
    expect(cellAt(host, "r1", "price").textContent).toBe("€649.00");
  });

  it("saves on ArrowDown and moves the focus to the cell below (fails when the edit is lost or the focus stays)", async () => {
    const host = await mount();
    press(cellAt(host, "r1", "price"), "Enter");
    await settle();
    const input = defined(host.querySelector("[data-cell-editor] input"));
    if (!(input instanceof HTMLInputElement)) throw new Error("No input");
    input.value = "650";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    press(input, "ArrowDown");
    await settle();
    expect(route.saves()[0]?.changes).toEqual([change("price", 650, 649)]);
    expect(document.activeElement).toBe(cellAt(host, "r2", "price"));
  });

  it("saves when the focus leaves the cell and leaves the focus where it went (fails when the edit is lost, or the edited cell takes the focus back)", async () => {
    const host = await mount();
    press(cellAt(host, "r1", "price"), "Enter");
    await settle();
    const input = defined(host.querySelector("[data-cell-editor] input"));
    if (!(input instanceof HTMLInputElement)) throw new Error("No input");
    input.focus();
    input.value = "660";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const elsewhere = cellAt(host, "r3", "name");
    elsewhere.focus();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle();
    expect(route.saves()[0]?.changes).toEqual([change("price", 660, 649)]);
    expect(document.activeElement).toBe(cellAt(host, "r3", "name"));
  });

  it.each([
    ["Enter", "Enter"],
    ["Space", " "],
  ])(
    "flips a switch cell on %s with no editor opened (fails when the key does nothing, or the switch opens an editor or records another value)",
    async (_name, key) => {
      route.rows = ROWS.map((row, index) => ({ ...row, active: index === 0 }));
      const host = await mount({
        columns: [
          ...(await import("./helpers/matrix-runtime")).COLUMNS,
          (await import("./helpers/matrix-runtime")).matrixColumn(
            "active",
            "boolean",
            "dms-input-switch",
          ),
        ],
      });
      const event = press(cellAt(host, "r1", "active"), key);
      await settle();
      expect(event.defaultPrevented).toBe(true);
      expect(host.querySelector("[data-cell-editor]")).toBeNull();
      expect(route.saves()[0]?.changes).toEqual([
        { rowId: "r1", columnId: "active", value: false, previous: true },
      ]);
    },
  );
});

describe("an edit open while another user's value arrives", () => {
  async function openPriceThenListed(price: number) {
    const host = await mount({ conflicts: "detect" });
    press(cellAt(host, "r1", "price"), "Enter");
    await settle();
    const input = defined(
      host.querySelector<HTMLInputElement>("[data-cell-editor] input"),
    );
    input.focus();
    route.rows = [{ ...ROWS[0], price }, ...route.rows.slice(1)];
    await refreshPageBlocks();
    await settle();
    return { host, input };
  }

  async function leave(host: HTMLElement) {
    cellAt(host, "r3", "name").focus();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle();
  }

  it("saves nothing when the user typed nothing (fails when the untouched value is written over the new one)", async () => {
    const { host } = await openPriceThenListed(705);
    await leave(host);
    expect(route.saves()).toEqual([]);
    expect(cellAt(host, "r1", "price").textContent).toBe("€705.00");
  });

  it("sends the value the edit started from (fails when previous is the new one, which hides the conflict)", async () => {
    const { host, input } = await openPriceThenListed(705);
    input.value = "700";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await leave(host);
    expect(route.saves()[0]?.changes).toEqual([change("price", 700, 649)]);
  });
});

describe("an edit made while the last one of its cell saves", () => {
  it("writes the first value back over the one being saved (fails when the cell keeps a value the user undid)", async () => {
    const first = deferred<SaveAnswer>();
    route.onSave = () => (route.saves().length === 1 ? first.promise : {});
    const host = await mount();
    await typeInto(host, "r1", "price", "700");
    await typeInto(host, "r1", "price", "649");
    first.resolve({});
    await settle();
    expect(route.saves().map((save) => save.changes)).toEqual([
      [change("price", 700, 649)],
      [change("price", 649, 700)],
    ]);
    expect(cellAt(host, "r1", "price").textContent).toBe("€649.00");
  });
});

describe("a refused edit", () => {
  it("keeps the value where the user put it with the route's message on the cell, and Retry posts it again (fails when the edit vanishes, the message is not on the cell, or Retry sends nothing)", async () => {
    route.onSave = () => ({
      errors: [{ index: 0, message: "Price is below cost" }],
    });
    const host = await mount();
    await typeInto(host, "r1", "price", "1");
    const cell = cellAt(host, "r1", "price");
    expect(cell.dataset.state).toBe("refused");
    expect(cell.textContent).toContain("€1.00");
    expect(cell.title).toContain("Price is below cost");
    const note = defined(
      host.querySelector(`[id="${cell.getAttribute("aria-describedby")}"]`),
    );
    expect(note.textContent).toContain("Price is below cost");
    expect(note.className).toContain("sr-only");
    const toast = outputs.toasts.at(-1);
    expect(toast?.color).toBe("warning");
    route.onSave = () => ({});
    actionOf(toast, "dms.block_save.retry").onClick();
    await settle();
    expect(route.saves().map((request) => request.changes)).toEqual([
      [change("price", 1, 649)],
      [change("price", 1, 649)],
    ]);
    expect(cellAt(host, "r1", "price").dataset.state).toBeUndefined();
  });
});

describe("a conflict", () => {
  it("offers Overwrite under conflicts: detect, which posts the change over what the route stores with overwrite: true (fails when the conflicts mode is not sent, or Overwrite keeps the old previous)", async () => {
    route.onSave = (request) =>
      request.overwrite ? {} : { conflicts: [{ index: 0, current: 655 }] };
    const host = await mount({ conflicts: "detect" });
    await typeInto(host, "r1", "price", "700");
    expect(route.saves()[0]).toEqual({
      changes: [change("price", 700, 649)],
      conflicts: "detect",
    });
    expect(cellAt(host, "r1", "price").dataset.state).toBe("conflict");
    const toast = defined(outputs.toasts.at(-1));
    expect(toast.actions?.map((action) => action.label)).toEqual([
      "dms.block_save.overwrite",
      "dms.block_save.discard",
    ]);
    actionOf(toast, "dms.block_save.overwrite").onClick();
    await settle();
    expect(route.saves()[1]).toEqual({
      changes: [change("price", 700, 655)],
      conflicts: "detect",
      overwrite: true,
    });
    expect(cellAt(host, "r1", "price").textContent).toBe("€700.00");
    expect(cellAt(host, "r1", "price").dataset.state).toBeUndefined();
  });

  it("shows what the route stores when the user discards the edit (fails when Discard keeps the edit or shows the listed value)", async () => {
    route.onSave = () => ({ conflicts: [{ index: 0, current: 655 }] });
    const host = await mount({ conflicts: "detect" });
    await typeInto(host, "r1", "price", "700");
    actionOf(outputs.toasts.at(-1), "dms.block_save.discard").onClick();
    await settle();
    expect(cellAt(host, "r1", "price").textContent).toBe("€655.00");
    expect(cellAt(host, "r1", "price").dataset.state).toBeUndefined();
    expect(route.saves()).toHaveLength(1);
  });
});

describe("Undo", () => {
  it("posts the written changes back as they were (fails when the inverse swaps nothing, or the cell keeps the undone value)", async () => {
    const host = await mount();
    await typeInto(host, "r1", "price", "700");
    actionOf(outputs.toasts.at(-1), "dms.block_save.undo").onClick();
    await settle();
    expect(route.saves()[1]?.changes).toEqual([change("price", 649, 700)]);
    expect(cellAt(host, "r1", "price").textContent).toBe("€649.00");
  });
});

describe("staged mode", () => {
  it("keeps edits until Save, merges two edits of one cell from the first value, and shows the old value struck through (fails when an edit is sent at once, the later previous wins, or the old value is not struck)", async () => {
    const host = await mount({ saveMode: "staged" });
    expect(saveBarOf(host)).toBeNull();
    await typeInto(host, "r1", "price", "700");
    await typeInto(host, "r1", "price", "720");
    await typeInto(host, "r2", "name", "Maple bookshelf");
    expect(route.saves()).toEqual([]);
    const price = cellAt(host, "r1", "price");
    expect(price.dataset.state).toBe("staged");
    expect(defined(price.querySelector("s")).textContent).toBe("€649.00");
    expect(price.textContent).toContain("€720.00");
    expect(defined(saveBarOf(host)).textContent).toContain(
      "dms.block_save.edits_count",
    );
    buttonLabelled(
      host,
      words("dms.block_save.save_label", { count: 2 }),
    ).click();
    await settle();
    expect(route.saves()).toEqual([
      {
        changes: [
          change("price", 720, 649),
          {
            rowId: "r2",
            columnId: "name",
            value: "Maple bookshelf",
            previous: "Pine bookshelf",
          },
        ],
        conflicts: "overwrite",
      },
    ]);
    expect(saveBarOf(host)).toBeNull();
    expect(cellAt(host, "r1", "price").textContent).toBe("€720.00");
  });

  it("keeps the first value an edit started from when a refresh moves the stored one between two edits (fails when the later edit's previous replaces the first)", async () => {
    const host = await mount({ saveMode: "staged", conflicts: "detect" });
    await typeInto(host, "r1", "price", "700");
    route.rows = [{ ...ROWS[0], price: 655 }, ...route.rows.slice(1)];
    await refreshPageBlocks();
    await settle();
    await typeInto(host, "r1", "price", "720");
    buttonLabelled(
      host,
      words("dms.block_save.save_label", { count: 1 }),
    ).click();
    await settle();
    expect(route.saves()[0]?.changes).toEqual([change("price", 720, 649)]);
  });

  it("keeps an empty first value too, so a value someone else stored meanwhile is a conflict (fails when an empty previous counts as none)", async () => {
    route.rows = [{ ...ROWS[0], price: null }, ...route.rows.slice(1)];
    const host = await mount({ saveMode: "staged", conflicts: "detect" });
    await typeInto(host, "r1", "price", "700");
    route.rows = [{ ...ROWS[0], price: 655 }, ...route.rows.slice(1)];
    await refreshPageBlocks();
    await settle();
    await typeInto(host, "r1", "price", "720");
    buttonLabelled(
      host,
      words("dms.block_save.save_label", { count: 1 }),
    ).click();
    await settle();
    expect(route.saves()[0]?.changes).toEqual([
      { rowId: "r1", columnId: "price", value: 720, previous: null },
    ]);
  });

  it("drops the edit of a cell put back as it was (fails when an unchanged cell still counts as an edit)", async () => {
    const host = await mount({ saveMode: "staged" });
    await typeInto(host, "r1", "price", "700");
    expect(saveBarOf(host)).not.toBeNull();
    await typeInto(host, "r1", "price", "649");
    expect(cellAt(host, "r1", "price").dataset.state).toBeUndefined();
    expect(saveBarOf(host)).toBeNull();
  });

  it("discards every edit from the bar (fails when Discard all leaves an edit)", async () => {
    const host = await mount({ saveMode: "staged" });
    await typeInto(host, "r1", "price", "700");
    await typeInto(host, "r3", "name", "Ash stool");
    buttonLabelled(host, "dms.block_save.discard_all").click();
    await settle();
    expect(cellAt(host, "r1", "price").textContent).toBe("€649.00");
    expect(cellAt(host, "r3", "name").textContent).toBe("Walnut stool");
    expect(route.saves()).toEqual([]);
  });
});

describe("saving staged edits", () => {
  it("saves on Ctrl+S, the cell being edited first (fails when the shortcut is not bound or leaves the typed value out)", async () => {
    const host = await mount({ saveMode: "staged" });
    await typeInto(host, "r1", "price", "700");
    press(cellAt(host, "r2", "price"), "Enter");
    await settle();
    const input = defined(host.querySelector("[data-cell-editor] input"));
    if (!(input instanceof HTMLInputElement)) throw new Error("No input");
    input.focus();
    input.value = "200";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const shortcut = defined(
      outputs.shortcuts.find((config) => "meta_s" in config),
    );
    defined(shortcut.meta_s).handler();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle();
    expect(route.saves()[0]?.changes).toEqual([
      change("price", 700, 649),
      change("price", 200, 189, "r2"),
    ]);
  });

  it("lists the edits in a dialog before they are saved when review is on (fails when the dialog is skipped, or names the row, the column or the values wrongly)", async () => {
    const host = await mount({ saveMode: "staged", review: true });
    await typeInto(host, "r1", "price", "700");
    await typeInto(host, "r2", "name", "Maple bookshelf");
    buttonLabelled(
      host,
      words("dms.block_save.save_label", { count: 2 }),
    ).click();
    await settle();
    expect(route.saves()).toEqual([]);
    const dialog = defined(outputs.dialogs[0]);
    const listing = document.createElement("div");
    const body = vue.createApp({ render: () => defined(dialog.body?.()) });
    body.component(
      "UBadge",
      vue.defineComponent({ render: () => vue.h("span") }),
    );
    body.mount(listing);
    expect(listing.textContent).toContain("Oak standing desk");
    expect(listing.textContent).toContain("Price");
    expect(listing.textContent).toContain("€649.00");
    expect(listing.textContent).toContain("€700.00");
    expect(listing.textContent).toContain("Pine bookshelf");
    expect(listing.textContent).toContain("Maple bookshelf");
    body.unmount();
    await defined(dialog.onConfirm)({});
    await settle();
    expect(route.saves()).toHaveLength(1);
    expect(route.saves()[0]?.changes).toHaveLength(2);
  });
});
