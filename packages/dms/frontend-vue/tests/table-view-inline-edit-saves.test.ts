// @vitest-environment jsdom
/**
 * The saves of a TableView with `inlineEdit` that overlap, and a condition
 * the listed row cannot answer.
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
  EDIT_FIELDS,
  editForm,
  field,
  inputOf,
  mount,
  openCell,
  press,
  textOf,
  type,
  useInlineEditTable,
  writes,
} from "./helpers/inline-edit-table";

useInlineEditTable();

/** Resolves the held `get` answers in the order given. */
async function release(order: number[]) {
  const held = defined(backend.heldReads);
  for (const index of order) {
    defined(held[index])();
    await settleTable();
  }
}

describe("saves that overlap", () => {
  it("reopens a cell on the value being saved (fails when it opens on the row's old value)", async () => {
    const host = await mount();
    backend.heldReads = [];
    const price = await openCell(host, "p1", "price");
    await type(price, "150");
    display(host, "p2", "price").click();
    await vi.waitFor(() => expect(writes()).toHaveLength(1));
    display(host, "p1", "price").click();
    await settleTable();
    expect(inputOf(host, "p1", "price").value).toBe("150");
  });

  it("keeps the latest read of a row when an older one answers last (fails when an earlier save's read reverts a later one)", async () => {
    const host = await mount();
    backend.heldReads = [];
    inputOf(host, "p1", "active").click();
    await vi.waitFor(() => expect(writes()).toHaveLength(1));
    const price = await openCell(host, "p1", "price");
    await type(price, "150");
    await press(price, "Enter");
    await vi.waitFor(() => expect(backend.heldReads).toHaveLength(2));
    await release([1, 0]);
    await vi.waitFor(() =>
      expect(textOf(host, "p1", "price")).toContain("150"),
    );
    expect(inputOf(host, "p1", "active").checked).toBe(false);
  });
});

describe("a condition the listed row cannot answer", () => {
  it("keeps the display of a field whose condition reads an unlisted field (fails when the server drops the edit and the cell silently reverts)", async () => {
    const fields = EDIT_FIELDS.map((entry) =>
      entry.id === "price"
        ? field("price", "dms-input-number", {
            type: "number",
            disabledWhen: { field: "archivedAt", in: [true] },
          })
        : entry,
    );
    const host = await mount({ formComponents: { edit: editForm(fields) } });
    expect(cellOf(host, "p1", "price")).toBeNull();
    expect(cellOf(host, "p1", "name")).not.toBeNull();
  });
});
