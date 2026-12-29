// @vitest-environment jsdom
/**
 * Every control a table draws (its toolbar, its bulk bar, its pager, a row's
 * actions) is findable by `closest()`, so "Tune from a page" picks it: a
 * button carries the `button` marker on exactly the elements `ui.button`
 * reaches, and any other control sits in the DMS atom whose config draws it.
 *
 * @packageDocumentation
 */
import { computed, h, nextTick, ref, type VNode } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defu } from "defu";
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
import { isObject } from "../layers/dms-core/app/utils/type-check";
import { TABLE_STYLE_SLOTS } from "./fixtures/tableStyleSlots";
import { defined } from "./helpers/defined";
import { Passthrough } from "./helpers/passthrough";
import { pressKey, tabStops } from "./helpers/radio-groups";
import { actionsCellOf, stubTableColumns } from "./helpers/table-columns";
import {
  mountTablePart,
  unmountTableParts,
  type TableSharedStub,
} from "./helpers/table-part-mount";

const REACHED = "v4p-button";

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

function mounted(
  render: () => VNode,
  shared: TableSharedStub = {},
): HTMLElement {
  return mountTablePart(() => h(UApp, null, render), shared, {
    UButton,
    UCheckbox: Passthrough,
    USelect: Passthrough,
    USkeleton: Passthrough,
    I18nT: Passthrough,
    DmsDisabledReason: Passthrough,
    DmsSearchInput: Passthrough,
  });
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
  const rendered = defined(actionsCellOf(row, columns.value));
  return mounted(() => rendered);
}

beforeEach(() => {
  const config = configFromLayers();
  stubTableColumns({
    defineShortcuts: () => undefined,
    resolveDmsComponent: () => undefined,
    useI18n: () => ({
      t: (key: string) => key,
      te: () => false,
      locale: ref("en-GB"),
    }),
    useDmsAppConfig: () => config,
  });
  Object.assign(nuxtUiAppConfig(), structuredClone(config));
});

afterEach(() => {
  unmountTableParts();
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
