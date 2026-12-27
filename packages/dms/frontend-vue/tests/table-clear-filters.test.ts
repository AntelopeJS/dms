// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  provide,
  ref,
  shallowRef,
  type App,
  type Ref,
  type ExtractPropTypes,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PaginationState } from "@tanstack/vue-table";
import type { TableFilter } from "../layers/dms-ui/app/entries/components/table/TableRoot";
import {
  clearTableColumnFilters,
  clearTableFilters,
  clearTableFiltersLabelKey,
  clearTableSearch,
  clearableTableFilters,
  isTableNarrowed,
  resetColumnFilters,
  type TableNarrowingState,
} from "../layers/dms-ui/app/entries/composables/table/utils/clearTableFilters";
import TableEmpty from "../layers/dms-ui/app/entries/components/table/TableEmpty";
import { useTableViewEmptyState } from "../layers/dms-ui/app/composables/table-view/useTableViewEmptyState";
import type { TableViewEmptyStatesConfig } from "../layers/dms-ui/app/composables/table-view/types";
import { defined } from "./helpers/defined";

const pinnedStatus = (value: TableFilter["value"]): TableFilter => ({
  accessorKey: "status",
  mode: "is",
  value,
  pinned: true,
  initialValue: "open",
});
const dueDate: TableFilter = {
  accessorKey: "dueDate",
  mode: "before",
  value: "2026-01-01",
  pinned: false,
};

interface Harness extends TableNarrowingState {
  columnFilters: Ref<TableFilter[]>;
  globalFilter: Ref<string | undefined>;
  pagination: Ref<PaginationState>;
}

const quickPriority = (value: string): TableFilter => ({
  accessorKey: "priority",
  mode: "is",
  value,
  pinned: false,
});

const createState = (
  overrides: Partial<{
    columnFilters: TableFilter[];
    globalFilter: string;
    pageIndex: number;
  }> = {},
): Harness => ({
  columnFilters: ref(overrides.columnFilters ?? []),
  globalFilter: ref(overrides.globalFilter ?? ""),
  pagination: ref({ pageIndex: overrides.pageIndex ?? 0, pageSize: 25 }),
});

describe("clearTableFilters", () => {
  it("clears the chips, the search and the quick filters, back to page 1", () => {
    const state = createState({
      columnFilters: [pinnedStatus("done"), dueDate, quickPriority("high")],
      globalFilter: "dfgdf",
      pageIndex: 3,
    });

    clearTableFilters(state);

    expect(state.columnFilters.value).toEqual([pinnedStatus("open")]);
    expect(state.globalFilter.value).toBe("");
    expect(state.pagination.value).toEqual({ pageIndex: 0, pageSize: 25 });
  });

  it("keeps the page size", () => {
    const state = createState({ globalFilter: "x", pageIndex: 2 });
    state.pagination.value = { pageIndex: 2, pageSize: 50 };
    clearTableFilters(state);
    expect(state.pagination.value).toEqual({ pageIndex: 0, pageSize: 50 });
  });

  it("drops the added chips and resets the default ones", () => {
    expect(resetColumnFilters([dueDate, pinnedStatus("done")])).toEqual([
      pinnedStatus("open"),
    ]);
  });

  it("offers to clear a default filter whose compare mode alone changed, and gives it back its own (fails when only its value counts)", () => {
    const status = { ...pinnedStatus("open"), initialMode: "is" };
    const state = createState({
      columnFilters: [{ ...status, mode: "is_not" }],
    });
    expect(clearableTableFilters(state).filters).toBe(true);
    clearTableFilters(state);
    expect(state.columnFilters.value).toEqual([status]);
  });

  it("names what a clear would change", () => {
    expect(clearableTableFilters(createState())).toEqual({
      filters: false,
      search: false,
    });

    expect(
      clearableTableFilters(
        createState({ columnFilters: [pinnedStatus("open")] }),
      ),
    ).toEqual({ filters: false, search: false });
    expect(clearableTableFilters(createState({ globalFilter: "abc" }))).toEqual(
      { filters: false, search: true },
    );
    expect(
      clearableTableFilters(
        createState({ columnFilters: [quickPriority("high")] }),
      ),
    ).toEqual({ filters: true, search: false });
    expect(
      clearableTableFilters(
        createState({ columnFilters: [dueDate], globalFilter: "abc" }),
      ),
    ).toEqual({ filters: true, search: true });
  });

  it("picks the label of what it clears", () => {
    expect(clearTableFiltersLabelKey({ filters: true, search: false })).toBe(
      "dms.table.clear_filters",
    );
    expect(clearTableFiltersLabelKey({ filters: false, search: true })).toBe(
      "dms.table.clear_search",
    );
    expect(clearTableFiltersLabelKey({ filters: true, search: true })).toBe(
      "dms.table.clear_filters_and_search",
    );
  });

  it("tells when the rows are narrowed", () => {
    expect(isTableNarrowed(createState())).toBe(false);

    expect(
      isTableNarrowed(
        createState({ columnFilters: [{ ...dueDate, value: undefined }] }),
      ),
    ).toBe(false);
    expect(isTableNarrowed(createState({ globalFilter: "a" }))).toBe(true);
    expect(isTableNarrowed(createState({ columnFilters: [dueDate] }))).toBe(
      true,
    );
    expect(
      isTableNarrowed(createState({ columnFilters: [quickPriority("low")] })),
    ).toBe(true);
  });

  it("counts the hidden filters of the page URL as filters", () => {
    const state = { ...createState(), hiddenFiltersApply: ref(true) };
    expect(isTableNarrowed(state)).toBe(true);

    expect(clearableTableFilters(state)).toEqual({
      filters: false,
      search: false,
    });
    state.hiddenFiltersApply.value = false;
    expect(isTableNarrowed(state)).toBe(false);
  });

  it("ignores a search the active display does not apply", () => {
    const state = {
      ...createState({ globalFilter: "a" }),
      searchApplies: ref(false),
    };
    expect(isTableNarrowed(state)).toBe(false);
    expect(clearableTableFilters(state)).toEqual({
      filters: false,
      search: false,
    });
  });
});

describe("clearing the search or the filters alone", () => {
  it("empties the search, the chips kept, back to page 1", () => {
    const state = createState({
      columnFilters: [dueDate],
      globalFilter: "late",
      pageIndex: 2,
    });
    clearTableSearch(state);
    expect(state.globalFilter.value).toBe("");
    expect(state.columnFilters.value).toEqual([dueDate]);
    expect(state.pagination.value.pageIndex).toBe(0);
  });

  it("clears the chips, the search kept, back to page 1", () => {
    const state = createState({
      columnFilters: [pinnedStatus("closed"), dueDate],
      globalFilter: "late",
      pageIndex: 2,
    });
    clearTableColumnFilters(state);
    expect(state.globalFilter.value).toBe("late");
    expect(state.columnFilters.value).toEqual([pinnedStatus("open")]);
    expect(state.pagination.value.pageIndex).toBe(0);
  });
});

describe("table empty state", () => {
  const fixture = createTableClearFiltersFixture();
  registerEmptyStateClearTests(fixture);
  registerEmptyStateCustomTests(fixture);
});

function createTableClearFiltersFixture() {
  let app: App | undefined;

  const mountEmpty = (
    state: Harness,
    emptyStates?: TableViewEmptyStatesConfig,
  ) => {
    const sharedData = shallowRef({
      resetFilters: () => clearTableFilters(state),
      clearSearch: () => clearTableSearch(state),
      clearFilters: () => clearTableColumnFilters(state),
      globalFilterState: state.globalFilter,
      emptyStates,
      clearableFilters: computed(() => clearableTableFilters(state)),
      isFiltered: computed(() => isTableNarrowed(state)),
      showArchivedState: ref(false),
      emits: vi.fn(),
    });
    const Host = defineComponent({
      setup() {
        provide("tableSharedData", sharedData);
        return () => h(TableEmpty);
      },
    });
    app = createApp(Host);
    app.component(
      "UButton",
      defineComponent({
        props: { label: String, onClick: Function },
        setup: (props) => () =>
          h("button", { onClick: props.onClick }, props.label),
      }),
    );
    app.component("UIcon", defineComponent({ setup: () => () => h("i") }));
    const container = document.createElement("div");
    app.mount(container);
    return container;
  };

  beforeEach(() => {
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("useTranslation", () => ({
      processI18n: (text: string) => text,
    }));
    vi.stubGlobal("useI18n", () => ({
      t: (key: string) => key,
      te: () => false,
    }));
  });

  afterEach(() => {
    app?.unmount();
    app = undefined;
    vi.unstubAllGlobals();
  });
  return { mountEmpty };
}

function registerEmptyStateClearTests(
  fixture: ReturnType<typeof createTableClearFiltersFixture>,
) {
  it("clears the filters and the search from the no-results state", async () => {
    const state = createState({
      columnFilters: [dueDate],
      globalFilter: "dfgdf",
      pageIndex: 1,
    });
    const container = fixture.mountEmpty(state);

    expect(container.textContent).toContain("dms.table.no_results_title");
    const button = defined(container.querySelector("button"));
    expect(button.textContent).toBe("dms.table.clear_filters_and_search");

    button.click();
    await nextTick();

    expect(state.globalFilter.value).toBe("");
    expect(state.columnFilters.value).toEqual([]);
    expect(state.pagination.value.pageIndex).toBe(0);

    expect(container.textContent).toContain("dms.table.empty_title");
    expect(container.querySelector("button")).toBeNull();
  });

  it("offers to clear a search alone", async () => {
    const state = createState({ globalFilter: "dfgdf" });
    const container = fixture.mountEmpty(state);

    const button = defined(container.querySelector("button"));
    expect(button.textContent).toBe("dms.table.clear_search");
    button.click();
    await nextTick();
    expect(state.globalFilter.value).toBe("");
  });

  it("says no row matches, not that there are none yet, under hidden filters", () => {
    const container = fixture.mountEmpty({
      ...createState(),
      hiddenFiltersApply: ref(true),
    });
    expect(container.textContent).toContain("dms.table.no_results_title");
    expect(container.textContent).not.toContain("dms.table.empty_title");
    expect(container.querySelector("button")).toBeNull();
  });

  it("hands a custom state a clear for the search and one for the filters", async () => {
    const customProps = {
      state: String,
      clearSearch: Function,
      clearFilters: Function,
    };
    const received: ExtractPropTypes<typeof customProps>[] = [];
    vi.stubGlobal("resolveDmsComponent", () =>
      defineComponent({
        props: customProps,
        setup: (props) => () => {
          received.push({ ...props });
          return h("p", "custom");
        },
      }),
    );
    const state = createState({
      columnFilters: [dueDate],
      globalFilter: "late",
    });
    fixture.mountEmpty(state, {
      filtered: { title: "", component: { componentName: "LogsEmpty" } },
    });
    const props = defined(received.at(-1));
    expect(props.state).toBe("filtered");
    defined(props.clearSearch)();
    await nextTick();
    expect(state.globalFilter.value).toBe("");
    expect(state.columnFilters.value).toEqual([dueDate]);
    expect(defined(received.at(-1)).clearSearch).toBeUndefined();
    defined(defined(received.at(-1)).clearFilters)();
    expect(state.columnFilters.value).toEqual([]);
  });
}

function registerEmptyStateCustomTests(
  fixture: ReturnType<typeof createTableClearFiltersFixture>,
) {
  it("lets a component inside the table clear through useTableViewEmptyState", async () => {
    const state = createState({
      columnFilters: [dueDate],
      globalFilter: "late",
    });
    let controls: ReturnType<typeof useTableViewEmptyState> | undefined;
    vi.stubGlobal("resolveDmsComponent", () =>
      defineComponent({
        setup: () => {
          controls = useTableViewEmptyState();
          return () => h("p");
        },
      }),
    );
    fixture.mountEmpty(state, {
      filtered: { title: "", component: { componentName: "LogsEmpty" } },
    });
    expect(defined(controls).search.value).toBe("late");
    expect(defined(controls).isFiltered.value).toBe(true);
    expect(defined(controls).canClearSearch.value).toBe(true);
    expect(defined(controls).canClearFilters.value).toBe(true);
    defined(controls).clearFilters();
    expect(defined(controls).canClearFilters.value).toBe(false);
    expect(state.globalFilter.value).toBe("late");
    defined(controls).clearSearch();
    expect(defined(controls).isFiltered.value).toBe(false);
  });

  it("offers no clear action when only default filters narrow the rows", () => {
    const container = fixture.mountEmpty(
      createState({ columnFilters: [pinnedStatus("open")] }),
    );
    expect(container.textContent).toContain("dms.table.no_results_title");
    expect(container.querySelector("button")).toBeNull();
  });
}
