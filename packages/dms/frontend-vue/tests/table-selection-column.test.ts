// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTable, getCoreRowModel } from "@tanstack/vue-table";
import { computed, createApp, h, isVNode, ref, type App } from "vue";
import { useTableColumns } from "../layers/dms-ui/app/entries/composables/table/useTableColumns";
import * as ruleEvaluator from "../layers/dms-core/app/utils/row-action-rule-evaluator";
import { isFunction, isString } from "../layers/dms-core/app/utils/type-check";
import { TABLE_STYLE_SLOTS } from "./fixtures/tableStyleSlots";
import { defined } from "./helpers/defined";

type Row = { _id: string };

type RowActions = NonNullable<
  Parameters<typeof useTableColumns<Row>>[0]["rowActions"]
>;

let app: App | undefined;

const target = { type: "page", url: "/never-run" } as const;

beforeEach(() => {
  for (const [name, value] of Object.entries(ruleEvaluator))
    vi.stubGlobal(name, value);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("h", h);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useDmsRouter", () => ({ push: vi.fn() }));
  vi.stubGlobal("useToast", () => ({ add: vi.fn() }));
  vi.stubGlobal("useDmsAppConfig", () => ({}));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (key: string) => key,
  }));
  vi.stubGlobal("useConfirm", () => ({ confirm: vi.fn() }));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: vi.fn() }));
  vi.stubGlobal("useDataTypes", () => ({ getDataType: () => undefined }));
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("isString", isString);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
});

function columnsWith(custom: RowActions["custom"]) {
  const { columns } = useTableColumns<Row>({
    data: computed(() => [{ _id: "a" }]),
    columns: [{ accessorKey: "_id", header: "Id" }],
    rowIdKey: "_id",
    rowActions: {
      add: false,
      copyLink: false,
      delete: false,
      details: false,
      duplicate: false,
      edit: false,
      hasSelection: true,
      custom,
    },
    emits: vi.fn(),
    ui: computed(() => TABLE_STYLE_SLOTS),
  });
  return columns.value;
}

const columnIds = (custom: RowActions["custom"]) =>
  columnsWith(custom).map((column) => column.id);

/** The accessible names of the select column's checkboxes, header first. */
function checkboxNames(custom: RowActions["custom"]) {
  const table = createTable<Row>({
    data: [{ _id: "a" }],
    columns: columnsWith(custom),
    getCoreRowModel: getCoreRowModel(),
    state: {
      columnPinning: {},
      rowSelection: {},
      pagination: { pageIndex: 0, pageSize: 10 },
    },
    onStateChange: () => undefined,
    renderFallbackValue: null,
  });
  const header = defined(
    table.getFlatHeaders().find(({ column }) => column.id === "select"),
  );
  const cell = defined(
    defined(table.getRowModel().rows[0])
      .getAllCells()
      .find(({ column }) => column.id === "select"),
  );
  const { header: drawHeader, cell: drawCell } = header.column.columnDef;
  if (!isFunction(drawHeader) || !isFunction(drawCell))
    throw new Error("the select column draws no checkbox");
  const checkboxes: unknown[] = [
    drawHeader(header.getContext()),
    drawCell(cell.getContext()),
  ];
  app = createApp({ render: () => h("div", checkboxes.filter(isVNode)) });
  const container = document.createElement("div");
  app.mount(container);
  return [...container.querySelectorAll('[role="checkbox"]')].map((checkbox) =>
    checkbox.getAttribute("aria-label"),
  );
}

it("draws the checkbox column when the only bulk action is a custom one (fails when only the built-in actions and the export count)", () => {
  expect(columnIds([{ label: "Replay", bulk: true, target }])).toContain(
    "select",
  );
});

it("draws no checkbox column without a bulk action, one the server dropped for this user included (fails when any custom action counts, or hasSelection alone)", () => {
  expect(columnIds([{ label: "Replay", target }])).not.toContain("select");
  expect(columnIds([])).not.toContain("select");
});

it("names the header's and each row's checkbox in the reader's language (fails when a row's has no name, or the header's is fixed in English)", () => {
  expect(checkboxNames([{ label: "Replay", bulk: true, target }])).toEqual([
    "dms.table.select_page",
    "dms.table.select_row",
  ]);
});
