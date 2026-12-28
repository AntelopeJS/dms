// @vitest-environment jsdom
/**
 * A TableView with `inlineEdit`, mounted whole: what a user sees and types
 * in its cells, and the requests the server receives.
 *
 * @packageDocumentation
 */
import { describe, expect, it, vi } from "vitest";
import { settleTable } from "./helpers/table-view-runtime";
import { defined } from "./helpers/defined";
import {
  backend,
  cellOf,
  display,
  inputOf,
  mount,
  OPEN_ROW_ACTION,
  openCell,
  plainCell,
  press,
  textOf,
  type,
  useInlineEditTable,
  writes,
} from "./helpers/inline-edit-table";

useInlineEditTable();
describe("which cells are edited in place", () => {
  it("draws a read-only grid when the edit form is missing (fails when the option alone turns cells editable)", async () => {
    const host = await mount({ formComponents: {} });
    expect(host.querySelector("[data-inline-edit-cell]")).toBeNull();
    expect(host.querySelector("tr[data-row-id] td input")).toBeNull();
    expect(host.textContent).toContain("120");
  });

  it("draws a read-only grid when the edit action is off (fails when the edit form alone turns cells editable)", async () => {
    const host = await mount({
      rowActions: { ...OPEN_ROW_ACTION, edit: false },
    });
    expect(host.querySelector("[data-inline-edit-cell]")).toBeNull();
    expect(host.textContent).toContain("120");
  });

  it("keeps the display of a localized field and of a relation (fails when every listed column turns editable)", async () => {
    const host = await mount();
    expect(cellOf(host, "p1", "price")).not.toBeNull();
    expect(cellOf(host, "p1", "title")).toBeNull();
    expect(cellOf(host, "p1", "category")).toBeNull();
    expect(plainCell(host, "p1", "Title")).toBeDefined();
    expect(plainCell(host, "p1", "Furniture")).toBeDefined();
  });

  it("leaves a row the edit rule refuses and a field its condition locks as they are (fails when the row rule or disabledWhen is ignored)", async () => {
    const host = await mount({
      rowActions: {
        ...OPEN_ROW_ACTION,
        edit: { rule: { field: "locked", notEquals: true } },
      },
    });
    expect(cellOf(host, "p1", "price")).not.toBeNull();
    expect(cellOf(host, "p3", "price")).toBeNull();
    expect(cellOf(host, "p1", "stock")).not.toBeNull();
    expect(cellOf(host, "p2", "stock")).toBeNull();
  });
});

describe("a cell reached by keyboard", () => {
  it.each(["Enter", " "])(
    "opens from the keyboard on '%s' (fails when only the mouse opens a cell)",
    async (key) => {
      const host = await mount();
      const shown = display(host, "p1", "price");
      shown.focus();
      await press(shown, key);
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(inputOf(host, "p1", "price")),
      );
    },
  );
});

describe("a cell edited by click", () => {
  it("opens on a click with its text selected, and saves the one field on Enter (fails when the save sends the row, sends twice, or does not give the keyboard back)", async () => {
    const host = await mount();
    const input = await openCell(host, "p1", "price");
    expect(input.value).toBe("120");
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 3]);

    await type(input, "150");
    await press(input, "Enter");
    await vi.waitFor(() => expect(textOf(host, "p1", "price")).toBe("150"));

    expect(writes()).toEqual([
      {
        url: "/api/products/edit",
        method: "PUT",
        query: { id: "p1" },
        body: { price: 150 },
      },
    ]);
    expect(cellOf(host, "p1", "price")?.querySelector("input")).toBeNull();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(display(host, "p1", "price")),
    );
  });

  it("sends nothing when the value did not change (fails when every close saves)", async () => {
    const host = await mount();
    const input = await openCell(host, "p1", "price");
    await type(input, "120");
    await press(input, "Enter");
    expect(writes()).toEqual([]);
    expect(cellOf(host, "p1", "price")?.querySelector("input")).toBeNull();
    expect(textOf(host, "p1", "price")).toBe("120");
  });

  it("puts the value back on Escape and sends nothing (fails when Escape saves)", async () => {
    const host = await mount();
    const input = await openCell(host, "p1", "price");
    await type(input, "999");
    await press(input, "Escape");
    expect(writes()).toEqual([]);
    expect(textOf(host, "p1", "price")).toBe("120");
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(display(host, "p1", "price")),
    );
  });

  it("keeps a refused value open and marked invalid (fails when the cell closes on a refusal)", async () => {
    const host = await mount();
    backend.refusal = Object.assign(new Error("refused"), {
      statusCode: 400,
      data: { code: "missing_mandatory_fields", fields: ["price"] },
    });
    const input = await openCell(host, "p1", "price");
    await type(input, "-5");
    await press(input, "Enter");
    await vi.waitFor(() => expect(writes()).toHaveLength(1));
    await settleTable();

    const stillOpen = inputOf(host, "p1", "price");
    expect(stillOpen.value).toBe("-5");
    expect(stillOpen.getAttribute("aria-invalid")).toBe("true");
    await press(stillOpen, "Escape");
    expect(writes()).toHaveLength(1);
    expect(textOf(host, "p1", "price")).toBe("120");
  });

  it("saves a pick at once and closes the cell (fails when a pick waits for Enter)", async () => {
    const host = await mount();
    display(host, "p1", "status").click();
    await settleTable();
    const select = defined(
      cellOf(host, "p1", "status")?.querySelector("select"),
    );
    select.value = "published";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.body).toEqual({ status: "published" });
    await vi.waitFor(() =>
      expect(cellOf(host, "p1", "status")?.querySelector("select")).toBeNull(),
    );
  });

  it("saves a switch as it toggles, without opening an editor (fails when a switch needs a click to open first)", async () => {
    const host = await mount();
    const toggle = inputOf(host, "p1", "active");
    expect(toggle.type).toBe("checkbox");
    expect(toggle.checked).toBe(true);
    toggle.click();
    await vi.waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      query: { id: "p1" },
      body: { active: false },
    });
    expect(cellOf(host, "p1", "active")?.querySelector("input")).toBe(toggle);
    expect(host.querySelector('[data-inline-edit="display"]')).not.toBeNull();
  });

  it("saves the cell and opens the same column on the next row on ArrowDown (fails when the arrow steps the number or stays in the row)", async () => {
    const host = await mount();
    const input = await openCell(host, "p1", "price");
    await type(input, "125");
    await press(input, "ArrowDown");
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(inputOf(host, "p2", "price")),
    );
    await vi.waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.body).toEqual({ price: 125 });
    expect(inputOf(host, "p2", "price").value).toBe("35");
  });

  it("stays in the cell on ArrowUp in the first row (fails when the arrow leaves the grid)", async () => {
    const host = await mount();
    const input = await openCell(host, "p1", "price");
    await press(input, "ArrowUp");
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(display(host, "p1", "price")),
    );
    expect(writes()).toEqual([]);
  });
});

describe("the click on an editable cell and on the rest of the row", () => {
  const openRowOn = async (host: HTMLElement, cell: Element | undefined) => {
    const target = defined(cell);
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    target.dispatchEvent(
      new MouseEvent("dblclick", { bubbles: true, detail: 2 }),
    );
    await settleTable();
    return host;
  };

  it("opens the row on a double-click outside the editable cells, and not on an editable one (fails when the cell lets the click reach the row)", async () => {
    const host = await mount();
    await openRowOn(host, display(host, "p1", "price"));
    expect(backend.openedRows).toHaveLength(0);
    expect(inputOf(host, "p1", "price")).toBeDefined();
    await openRowOn(host, plainCell(host, "p1", "Title"));
    expect(backend.openedRows).toHaveLength(1);
  });

  it("opens no row with rowClick none, whichever cell is clicked (fails when none still opens the row outside the editable cells)", async () => {
    const host = await mount({ rowClick: "none" });
    await openRowOn(host, plainCell(host, "p1", "Title"));
    await openRowOn(host, plainCell(host, "p2", "Furniture"));
    expect(backend.openedRows).toHaveLength(0);
    expect(host.querySelector("tr[data-row-id]")).not.toBeNull();
    await openRowOn(host, display(host, "p1", "price"));
    expect(backend.openedRows).toHaveLength(0);
    expect(inputOf(host, "p1", "price")).toBeDefined();
  });
});

describe("inputs drawn at rest", () => {
  const mountAlways = () => mount({ inlineEdit: { inputs: "always" } });

  it("draws every editable cell as its input holding the row's value (fails when inputs wait for a click)", async () => {
    const host = await mountAlways();
    expect(inputOf(host, "p1", "price").value).toBe("120");
    expect(inputOf(host, "p3", "price").value).toBe("80");
    expect(host.querySelector('[data-inline-edit="display"]')).toBeNull();
    expect(cellOf(host, "p1", "title")).toBeNull();
  });

  it("saves a typed cell on ArrowDown and moves the focus to the same column on the next row, its text selected (fails when the arrow does not save, does not move, or leaves typing to append)", async () => {
    const host = await mountAlways();
    const input = inputOf(host, "p1", "price");
    input.focus();
    await type(input, "130");
    await press(input, "ArrowDown");
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(inputOf(host, "p2", "price")),
    );
    await vi.waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      query: { id: "p1" },
      body: { price: 130 },
    });
    const next = inputOf(host, "p2", "price");
    expect(next.value).toBe("35");
    expect([next.selectionStart, next.selectionEnd]).toEqual([0, 2]);
  });

  it("saves on Enter and keeps the keyboard in the input (fails when Enter drops the focus)", async () => {
    const host = await mountAlways();
    const input = inputOf(host, "p2", "price");
    input.focus();
    await type(input, "40");
    await press(input, "Enter");
    await vi.waitFor(() => expect(writes()).toHaveLength(1));
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(inputOf(host, "p2", "price")),
    );
    expect(writes()[0]?.body).toEqual({ price: 40 });
  });

  it("puts the value back on Escape without a request (fails when Escape saves)", async () => {
    const host = await mountAlways();
    const input = inputOf(host, "p1", "price");
    input.focus();
    await type(input, "7");
    await press(input, "Escape");
    expect(writes()).toEqual([]);
    expect(inputOf(host, "p1", "price").value).toBe("120");
  });
});
