// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  computed,
  h,
  nextTick,
  reactive,
  ref,
  shallowRef,
  watch,
  watchEffect,
} from "vue";
import { useTable } from "../layers/dms-ui/app/entries/composables/table/useTable";
import { useTableColumns } from "../layers/dms-ui/app/entries/composables/table/useTableColumns";
import * as ruleEvaluator from "../layers/dms-core/app/utils/row-action-rule-evaluator";
import * as colors from "../layers/dms-core/app/types/color";
import { isFunction, isString } from "../layers/dms-core/app/utils/type-check";
import { modelRef } from "./fixtures/modelRef";
import { TABLE_STYLE_SLOTS } from "./fixtures/tableStyleSlots";
import { defined } from "./helpers/defined";

type Row = { _id: string; status?: boolean };

const PENDING = { field: "status", equals: true };
const EXPIRED = { field: "status", equals: false };

const NEVER_RUN = { type: "page", url: "/never-run" } as const;

const rowActions: NonNullable<
  Parameters<typeof useTableColumns<Row>>[0]["rowActions"]
> = {
  add: false,
  copyLink: false,
  delete: false,
  details: false,
  duplicate: false,
  edit: false,
  hasSelection: false,
  custom: [
    { label: "Resend", isVisible: true, showLabel: true, target: NEVER_RUN },
    {
      label: "Revoke",
      isVisible: true,
      showLabel: true,
      rule: PENDING,
      target: NEVER_RUN,
    },
    {
      label: "Remove",
      isVisible: true,
      showLabel: true,
      rule: EXPIRED,
      target: NEVER_RUN,
    },
  ],
};

beforeEach(() => {
  for (const [name, value] of Object.entries({ ...ruleEvaluator, ...colors })) {
    vi.stubGlobal(name, value);
  }
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("watchEffect", watchEffect);
  vi.stubGlobal("shallowRef", shallowRef);
  vi.stubGlobal("isFunction", isFunction);
  vi.stubGlobal("h", h);
  vi.stubGlobal("isString", isString);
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
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function actionsColumnSize(rows: Row[]): number | undefined {
  const { columns } = useTableColumns<Row>({
    data: computed(() => rows),
    columns: [{ accessorKey: "email", header: "Email" }],
    rowIdKey: "_id",
    rowActions,
    emits: () => undefined,
    ui: computed(() => TABLE_STYLE_SLOTS),
  });
  return columns.value.find((column) => column.id === "actions")?.size;
}

it("sizes an empty list's actions as a row with no values, through the rules", () => {
  const empty = actionsColumnSize([]);
  const pending = actionsColumnSize([{ _id: "1", status: true }]);

  expect(empty).toBeLessThan(defined(pending));
  expect(empty).toBe(actionsColumnSize([{ _id: "1" }]));
});

it("resizes the table's actions column once the rows arrive", async () => {
  const tableProps = reactive<{
    data: Row[];
    columns: { accessorKey: string; header: string }[];
    rowActions: typeof rowActions;
  }>({
    data: [],
    columns: [{ accessorKey: "email", header: "Email" }],
    rowActions,
  });
  const { table } = useTable<Row>({
    tableProps,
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
  const emptyWidth = defined(table.getColumn("actions")).getSize();

  tableProps.data = [{ _id: "1", status: true }];
  await nextTick();

  expect(defined(table.getColumn("actions")).getSize()).toBe(
    actionsColumnSize([{ _id: "1", status: true }]),
  );
  expect(defined(table.getColumn("actions")).getSize()).toBeGreaterThan(
    emptyWidth,
  );
});

function iconsColumnSize(actions: typeof rowActions): number | undefined {
  const { columns } = useTableColumns<Row>({
    data: computed(() => [{ _id: "1" }]),
    columns: [{ accessorKey: "email", header: "Email" }],
    rowIdKey: "_id",
    rowActions: actions,
    emits: () => undefined,
    ui: computed(() => TABLE_STYLE_SLOTS),
  });
  return columns.value.find((column) => column.id === "actions")?.size;
}

const ICONS_ONLY: typeof rowActions = {
  ...rowActions,
  details: true,
  edit: true,
  custom: [],
};

it("reserves the ⋯ button's room only when a row has a menu (fails when a details and edit table, whose actions are both icons, still reserves it)", () => {
  const icons = defined(iconsColumnSize(ICONS_ONLY));
  const withMenu = defined(iconsColumnSize({ ...ICONS_ONLY, delete: true }));
  const menuOnly = defined(
    iconsColumnSize({
      ...ICONS_ONLY,
      details: false,
      edit: false,
      delete: true,
    }),
  );

  expect(withMenu).toBeGreaterThan(icons);
  expect(menuOnly).toBe(55);
});

it("keeps the ⋯ button's room for a built-in action an author moved to the menu with isVisible false (fails when the room follows only the action's key)", () => {
  const menuEdit = iconsColumnSize({
    ...ICONS_ONLY,
    details: false,
    edit: { isEnabled: true, isVisible: false },
  });

  expect(menuEdit).toBe(55);
});

it("draws the actions column for copy link alone, and none for the toolbar's add button (fails when add counts as a row action, or copy link does not)", () => {
  const none = { ...ICONS_ONLY, details: false, edit: false };

  expect(iconsColumnSize({ ...none, copyLink: true })).toBe(55);
  expect(iconsColumnSize({ ...none, add: true })).toBeUndefined();
});
