// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { computed, ref } from "vue";
import { useTableColumns } from "../layers/dms-ui/app/entries/composables/table/useTableColumns";
import * as ruleEvaluator from "../layers/dms-core/app/utils/row-action-rule-evaluator";
import { isString } from "../layers/dms-core/app/utils/type-check";
import { TABLE_STYLE_SLOTS } from "./fixtures/tableStyleSlots";

type Row = { _id: string };

type RowActions = NonNullable<
  Parameters<typeof useTableColumns<Row>>[0]["rowActions"]
>;

const target = { type: "page", url: "/never-run" } as const;

beforeEach(() => {
  for (const [name, value] of Object.entries(ruleEvaluator))
    vi.stubGlobal(name, value);
  vi.stubGlobal("computed", computed);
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
  vi.unstubAllGlobals();
});

function columnIds(custom: RowActions["custom"]) {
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
  return columns.value.map((column) => column.id);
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
