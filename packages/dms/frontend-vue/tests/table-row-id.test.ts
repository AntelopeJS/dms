// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, reactive } from "vue";
import { useTable } from "../layers/dms-ui/app/entries/composables/table/useTable";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { modelRef } from "./fixtures/modelRef";
import { TABLE_STYLE_SLOTS } from "./fixtures/tableStyleSlots";
import { stubTableColumns } from "./helpers/table-columns";

type Row = Record<string, JsonValue>;

beforeEach(() => {
  stubTableColumns({ useDmsAppConfig: () => ({}) });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function rowIdsOf(rowIdKey: string, data: Row[]): string[] {
  const { table } = useTable<Row>({
    tableProps: reactive({
      data,
      rowIdKey,
      columns: [{ accessorKey: "label", header: "Label" }],
    }),
    emits: () => undefined,
    ui: computed(() => TABLE_STYLE_SLOTS),
    states: {
      globalFilterState: modelRef(""),
      columnFiltersState: modelRef([]),
      columnOrderState: modelRef([]),
      columnVisibilityState: modelRef({}),
      columnPinningState: modelRef({}),
      columnSizingState: modelRef({}),
      rowSelectionState: modelRef({}),
      sortingState: modelRef([]),
      expandedState: modelRef({}),
      paginationState: modelRef({ pageIndex: 0, pageSize: 10 }),
    },
  });
  return table.getRowModel().rows.map((row) => row.id);
}

describe("the id of a table row", () => {
  it("reads a string id as it is", () => {
    expect(rowIdsOf("id", [{ id: "inv-1" }])).toEqual(["inv-1"]);
  });

  it("reads a nested id by its path", () => {
    expect(rowIdsOf("meta.key", [{ meta: { key: "a-7" } }])).toEqual(["a-7"]);
  });

  it("reads a numeric id as the string every row action takes", () => {
    expect(rowIdsOf("id", [{ id: 42 }])).toEqual(["42"]);
  });

  it("falls back to the row index when a row carries no id", () => {
    expect(rowIdsOf("id", [{}, { id: null }, { id: "c" }])).toEqual([
      "0",
      "1",
      "c",
    ]);
  });
});
