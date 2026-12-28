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
import { detach } from "../layers/dms-ui/app/entries/composables/detach";
import { refreshPageBlocks } from "../layers/dms-ui/app/utils/blockRefresh";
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
import type { FieldCondition } from "../layers/dms-ui/app/composables/form/types/field";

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

  it("keeps the saved value over a list read that left before the save (fails when the older list lands over it)", async () => {
    const host = await mount();
    backend.heldLists = [];
    detach(refreshPageBlocks());
    await vi.waitFor(() => expect(backend.heldLists).toHaveLength(1));
    const price = await openCell(host, "p1", "price");
    await type(price, "150");
    await press(price, "Enter");
    await vi.waitFor(() =>
      expect(textOf(host, "p1", "price")).toContain("150"),
    );
    await settleTable();
    for (const answer of backend.heldLists) answer();
    await settleTable();
    expect(textOf(host, "p1", "price")).toContain("150");
  });
});

const mountPriceLockedWhen = (disabledWhen: FieldCondition) =>
  mount({
    formComponents: {
      edit: editForm(
        EDIT_FIELDS.map((entry) =>
          entry.id === "price"
            ? field("price", "dms-input-number", {
                type: "number",
                disabledWhen,
              })
            : entry,
        ),
      ),
    },
  });

describe("a condition the listed row cannot answer", () => {
  it.each<{ condition: FieldCondition }>([
    { condition: { field: "archivedAt", in: [true] } },
    {
      condition: {
        any: [
          { field: "active", in: [false] },
          { not: { field: "archivedAt", empty: true } },
        ],
      },
    },
  ])(
    "keeps the display of a field whose condition reads an unlisted field, at any depth: $condition (fails when the server drops the edit and the cell silently reverts)",
    async ({ condition }) => {
      const host = await mountPriceLockedWhen(condition);
      expect(cellOf(host, "p1", "price")).toBeNull();
      expect(cellOf(host, "p1", "name")).not.toBeNull();
    },
  );

  it("reads a listed column the row holds no value for as empty (fails when a value the list leaves out locks the cell)", async () => {
    Reflect.deleteProperty(defined(backend.rows[0]), "stock");
    const host = await mountPriceLockedWhen({ field: "stock", filled: true });
    expect(cellOf(host, "p1", "price")).not.toBeNull();
    expect(cellOf(host, "p2", "price")).toBeNull();
  });
});
