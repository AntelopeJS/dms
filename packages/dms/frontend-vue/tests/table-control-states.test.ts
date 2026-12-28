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
  watch,
  type App,
  type FunctionalComponent,
  type VNode,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FiltersRow from "../layers/dms-ui/app/entries/components/table/FiltersRow";
import MenuSort from "../layers/dms-ui/app/entries/components/table/MenuSort";
import TableActions from "../layers/dms-ui/app/entries/components/table/TableActions";
import type { TableFilter } from "../layers/dms-ui/app/entries/components/table/TableRoot";
import { clearableTableFilters } from "../layers/dms-ui/app/entries/composables/table/utils/clearTableFilters";
import { FULL_TABLE_CHROME } from "../layers/dms-ui/app/entries/composables/table-view/utils/chrome";
import { defined } from "./helpers/defined";

const PassThrough: FunctionalComponent = (_props, { slots }) =>
  h("div", slots.default?.());

/** Draws its content while open, and opens when its trigger is pressed. */
const Popover: FunctionalComponent<
  { open?: boolean },
  { "update:open": (open: boolean) => void }
> = (props, { emit, slots }) =>
  h("div", [
    h("div", { onClick: () => emit("update:open", true) }, slots.default?.()),
    props.open ? slots.content?.() : undefined,
  ]);
Popover.props = ["open"];
Popover.emits = ["update:open"];

const Input: FunctionalComponent<{ modelValue?: string }> = (props) =>
  h("input", { value: props.modelValue });
Input.props = ["modelValue"];

const Select: FunctionalComponent<
  { modelValue?: string; items?: { value: string; label: string }[] },
  { "update:modelValue": (value: string) => void }
> = (props, { emit }) =>
  h(
    "select",
    {
      value: props.modelValue,
      onChange: ({ target }: Event) => {
        if (target instanceof HTMLSelectElement)
          emit("update:modelValue", target.value);
      },
    },
    props.items?.map((item) => h("option", { value: item.value }, item.label)),
  );
Select.props = ["modelValue", "items"];
Select.emits = ["update:modelValue"];

const Button: FunctionalComponent = (_props, { attrs, slots }) =>
  h("button", attrs, slots.default?.());

const search = ref("");
const filters = ref<TableFilter[]>([]);
let app: App | undefined;
let host: HTMLElement;

async function mount(draw: () => VNode) {
  const shared = {
    activeCapabilities: ref({ search: true, filters: true, sorting: true }),
    labeledColumns: ref([
      {
        label: "Name",
        column: {
          id: "name",
          getCanSort: () => true,
          getCanFilter: () => true,
          columnDef: { type: { id: "string", compareModes: ["contains"] } },
        },
      },
    ]),
    globalFilterState: search,
    columnFiltersState: filters,
    clearableFilters: computed(() =>
      clearableTableFilters({ columnFilters: filters, globalFilter: search }),
    ),
    onFiltersCleared: () => undefined,
    paginationState: ref({ pageIndex: 0, pageSize: 10 }),
    filtersRowOpenState: ref(false),
    sortingState: ref([{ id: "name", desc: false }]),
    hasCustomSort: ref(false),
    isUsingDefaultSort: ref(false),
    displays: [],
    activeDisplayState: ref("table"),
    kanbanGroupByOptions: [],
    kanbanGroupByState: ref(undefined),
  };
  app = createApp(
    defineComponent({
      setup() {
        provide("tableSharedData", shallowRef(shared));
        return draw;
      },
    }),
  );
  for (const name of ["UKbd", "UDropdownMenu", "UTooltip", "UIcon"])
    app.component(name, PassThrough);
  app.component("Icon", PassThrough);
  app.component("UPopover", Popover);
  app.component("UButton", Button);
  app.component("UInput", Input);
  app.component("USelect", Select);
  app.mount(host);
  await nextTick();
}

const toolbar = () =>
  h(TableActions, {
    chrome: { ...FULL_TABLE_CHROME, refresh: false, menu: false },
  });

beforeEach(() => {
  search.value = "";
  filters.value = [];
  host = document.createElement("div");
  document.body.append(host);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("nextTick", nextTick);
  vi.stubGlobal("defineShortcuts", () => undefined);
  vi.stubGlobal("useDmsAppConfig", () => ({ ui: { icons: {} } }));
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: ref("en-GB"),
  }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: vi.fn() }));
  vi.stubGlobal("useDataTypes", () => ({ getDataType: () => undefined }));
});

afterEach(() => {
  app?.unmount();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("keeps the form of a new filter, emptied, when its bin is pressed (fails when the popover goes blank)", async () => {
  await mount(() => h(FiltersRow));
  defined(
    host.querySelector<HTMLElement>('button[label="dms.table.add_filter"]'),
  ).click();
  await nextTick();
  const column = () => defined(host.querySelector("select"));
  column().value = "name";
  column().dispatchEvent(new Event("change"));
  await nextTick();
  expect(column().value).toBe("name");

  defined(host.querySelector<HTMLElement>("button[type=reset]")).click();
  await nextTick();

  expect(column().value).toBe("");
});

it("reads the sort as a sentence (fails on a space before its comma)", async () => {
  await mount(() => h(MenuSort));
  expect(host.querySelector("p")?.textContent?.trim()).toMatch(
    /^dms\.sort\.sorted_by Name, dms\.\S+$/,
  );
});

describe("the filter button of the toolbar", () => {
  const DEFAULT_FILTER: TableFilter = {
    accessorKey: "name",
    mode: "contains",
    value: "a",
    pinned: true,
    initialMode: "contains",
    initialValue: "a",
  };

  it.each([
    ["is lit when only the compare mode of a default filter changed", "is", 1],
    ["is not lit by a default filter as it was given", "contains", 0],
  ])("%s", async (_name, mode, dots) => {
    filters.value = [{ ...DEFAULT_FILTER, mode }];
    await mount(toolbar);
    expect(host.querySelectorAll("#filter-trigger > span")).toHaveLength(dots);
  });
});

describe("the search box of the toolbar", () => {
  it("closes when its text is cleared from elsewhere (fails when Escape on the page leaves an empty box open)", async () => {
    search.value = "ada";
    await mount(toolbar);
    expect(host.querySelector("input")).not.toBeNull();

    search.value = "";
    await nextTick();

    expect(host.querySelector("input")).toBeNull();
  });

  it("stays open while the person empties it (fails when the box closes under the caret)", async () => {
    search.value = "ada";
    await mount(toolbar);
    defined(host.querySelector("input")).focus();
    await nextTick();

    search.value = "";
    await nextTick();

    expect(host.querySelector("input")).not.toBeNull();
  });
});
