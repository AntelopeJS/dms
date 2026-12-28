// @vitest-environment jsdom
/**
 * Every control a table draws (its toolbar, its bulk bar, its pager, a row's
 * actions) is findable by `closest()`, so "Tune from a page" picks it: a
 * button carries the `button` marker on exactly the elements `ui.button`
 * reaches, and any other control sits in the DMS atom whose config draws it.
 *
 * @packageDocumentation
 */
import {
  computed,
  createApp,
  defineComponent,
  h,
  isVNode,
  nextTick,
  provide,
  ref,
  shallowRef,
  watch,
  watchEffect,
  type App,
  type Component,
  type VNode,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defu } from "defu";
import { createTable, getCoreRowModel } from "@tanstack/vue-table";
import UApp from "@nuxt/ui/components/App.vue";
import UButton from "@nuxt/ui/components/Button.vue";
import { useAppConfig } from "@nuxt/ui/runtime/vue/composables/useAppConfig.js";
import dmsAppConfig from "../layers/dms-layout/app/app.config";
import TableActions from "../layers/dms-ui/app/entries/components/table/TableActions";
import TablePagination from "../layers/dms-ui/app/entries/components/table/TablePagination";
import TableRowSelection from "../layers/dms-ui/app/entries/components/table/RowSelection";
import { FULL_TABLE_CHROME } from "../layers/dms-ui/app/entries/composables/table-view/utils/chrome";
import { useTableColumns } from "../layers/dms-ui/app/entries/composables/table/useTableColumns";
import { atomAt, atomMarks } from "../layers/dms-ui/app/entries/utils/atoms";
import * as ruleEvaluator from "../layers/dms-core/app/utils/row-action-rule-evaluator";
import * as colors from "../layers/dms-core/app/types/color";
import * as buttons from "../layers/dms-core/app/types/button";
import * as sizes from "../layers/dms-core/app/types/size";
import {
  isFunction,
  isObject,
  isString,
} from "../layers/dms-core/app/utils/type-check";
import { TABLE_STYLE_SLOTS } from "./fixtures/tableStyleSlots";
import { pressKey, tabStops } from "./helpers/radio-groups";

const REACHED = "v4p-button";

const PassThrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
});

function nuxtUiAppConfig(): object {
  const config: unknown = useAppConfig();
  if (!isObject(config)) throw new Error("Nuxt UI draws without an app config");
  return config;
}

function configFromLayers() {
  return defu(
    { ui: { button: { compoundVariants: [{ class: { base: REACHED } }] } } },
    structuredClone(dmsAppConfig),
  );
}

let app: App | undefined;

type SharedDataStub = NonNullable<Parameters<typeof provide>[1]>;

function mounted(
  render: () => VNode,
  shared: SharedDataStub = {},
): HTMLElement {
  const Host = defineComponent({
    setup() {
      provide(
        "tableSharedData",
        shallowRef({ emits: () => undefined, ...shared }),
      );
      return () => h(UApp, null, render);
    },
  });
  app = createApp(Host);
  for (const [name, component] of Object.entries<Component>({
    UButton,
    UPopover: PassThrough,
    UDropdownMenu: PassThrough,
    UTooltip: PassThrough,
    UKbd: PassThrough,
    UIcon: PassThrough,
    UCheckbox: PassThrough,
    USelect: PassThrough,
    USkeleton: PassThrough,
    I18nT: PassThrough,
    DmsDisabledReason: PassThrough,
    DmsSearchInput: PassThrough,
  }))
    app.component(name, component);
  const host = document.createElement("div");
  document.body.append(host);
  app.mount(host);
  return host;
}

const toolbar = () =>
  mounted(
    () =>
      h(TableActions, {
        chrome: FULL_TABLE_CHROME,
        canAddRow: true,
        archiveToggle: true,
        customButtons: [
          {
            label: "Sync",
            icon: "i-ph-arrows-clockwise",
            target: { type: "external", url: "https://example.com" },
          },
        ],
      }),
    {
      activeCapabilities: ref({ search: true, filters: true, sorting: true }),
      labeledColumns: ref([{ column: { getCanSort: () => true } }]),
      globalFilterState: ref(""),
      columnFiltersState: ref([]),
      paginationState: ref({ pageIndex: 0, pageSize: 10 }),
      filtersRowOpenState: ref(false),
      hasCustomSort: ref(false),
      displays: [
        { id: "table", label: "Table", icon: "i-ph-table" },
        { id: "kanban", label: "Kanban", icon: "i-ph-kanban" },
      ],
      activeDisplayState: ref("table"),
      kanbanGroupByOptions: [],
      kanbanGroupByState: ref(undefined),
      onFiltersCleared: () => undefined,
      isFiltered: computed(() => false),
      clearableFilters: computed(() => ({ filters: false, search: false })),
      showArchivedState: ref(false),
    },
  );

const bulkBar = () =>
  mounted(
    () =>
      h(TableRowSelection, {
        rowSelection: { r0: true, r1: true },
        allMatching: false,
        rowActions: { delete: true, archive: true },
        bulkActions: [
          {
            label: "Tag",
            bulk: true,
            target: { type: "api", url: "/tag", successMessage: "ok" },
          },
        ],
        total: 40,
        canExport: true,
      }),
    {
      table: {
        getRowModel: () => ({ rows: [{ id: "r0" }, { id: "r1" }] }),
        getIsAllPageRowsSelected: () => true,
        toggleAllPageRowsSelected: () => undefined,
      },
    },
  );

const pager = () =>
  mounted(() => h(TablePagination), {
    rowCount: 32,
    firstPageLoading: false,
    paginationState: ref({ pageIndex: 1, pageSize: 10 }),
    chrome: computed(() => ({ pageSize: true })),
    table: { getCanPreviousPage: () => true, getCanNextPage: () => true },
  });

type Row = { _id: string; name: string };

function rowActions(): HTMLElement {
  const row: Row = { _id: "r0", name: "Ada" };
  const { columns } = useTableColumns<Row>({
    data: computed(() => [row]),
    columns: [{ accessorKey: "name", header: "Name" }],
    rowIdKey: "_id",
    rowActions: {
      add: false,
      copyLink: false,
      details: false,
      duplicate: true,
      edit: true,
      delete: true,
      custom: [
        {
          label: "Refund",
          isVisible: true,
          showLabel: true,
          target: { type: "external", url: "https://example.com" },
        },
      ],
    },
    emits: () => undefined,
    ui: computed(() => TABLE_STYLE_SLOTS),
  });
  const table = createTable<Row>({
    data: [row],
    columns: columns.value,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (entry) => entry._id,
    state: {},
    onStateChange: () => undefined,
    renderFallbackValue: null,
  });
  const context = table
    .getRowModel()
    .rows[0]?.getAllCells()
    .find((entry) => entry.column.id === "actions")
    ?.getContext();
  const cell = columns.value.find((entry) => entry.id === "actions")?.cell;
  if (!context || !isFunction(cell))
    throw new Error("the table has no actions cell");
  const rendered: unknown = cell(context);
  if (!isVNode(rendered)) throw new Error("the actions cell is not a VNode");
  return mounted(() => rendered);
}

beforeEach(() => {
  for (const [name, value] of Object.entries({
    ...ruleEvaluator,
    ...colors,
    ...buttons,
    ...sizes,
  }))
    vi.stubGlobal(name, value);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("watchEffect", watchEffect);
  vi.stubGlobal("shallowRef", shallowRef);
  vi.stubGlobal("h", h);
  vi.stubGlobal("isFunction", isFunction);
  vi.stubGlobal("isString", isString);
  vi.stubGlobal("defineShortcuts", () => undefined);
  vi.stubGlobal("resolveDmsComponent", () => undefined);
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    te: () => false,
    locale: ref("en-GB"),
  }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
  vi.stubGlobal("useDmsRouter", () => ({ push: () => undefined }));
  vi.stubGlobal("useToast", () => ({ add: () => undefined }));
  vi.stubGlobal("useConfirm", () => ({ confirm: () => undefined }));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: () => undefined }));
  vi.stubGlobal("useDataTypes", () => ({ getDataType: () => undefined }));
  const config = configFromLayers();
  vi.stubGlobal("useDmsAppConfig", () => config);
  Object.assign(nuxtUiAppConfig(), structuredClone(config));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe.each([
  ["toolbar", toolbar],
  ["bulk bar", bulkBar],
  ["pager", pager],
  ["row actions", rowActions],
])("a table's %s", (_name, draw) => {
  it("marks as buttons exactly the elements ui.button reaches (fails when a button loses its marker or names another atom)", () => {
    const elements = [...draw().querySelectorAll("*")];
    const reached = elements.filter((element) =>
      element.classList.contains(REACHED),
    );

    expect(reached.length).toBeGreaterThan(0);
    expect(
      elements.filter((element) =>
        atomMarks(element).some((mark) => mark.atom === "button"),
      ),
    ).toEqual(reached);
  });

  it("names an atom for every control a click lands on (fails when a control is drawn outside ui.button and outside its table atom)", () => {
    const controls = [...draw().querySelectorAll("button, a, input")];

    expect(controls.length).toBeGreaterThan(0);
    expect(controls.filter((control) => !atomAt(control))).toEqual([]);
  });
});

it("switches the display with an arrow, one tab stop to the switch (fails when each display is a tab stop and the arrow does nothing)", async () => {
  const host = toolbar();
  const [table, kanban] = host.querySelectorAll<HTMLElement>("[role=radio]");
  if (!table || !kanban) throw new Error("the toolbar has no display switch");
  expect(tabStops(host)).toEqual([table]);

  table.focus();
  pressKey(table, "ArrowRight");
  await nextTick();

  expect(document.activeElement).toBe(kanban);
  expect(kanban.getAttribute("aria-checked")).toBe("true");
  expect(tabStops(host)).toEqual([kanban]);
});
