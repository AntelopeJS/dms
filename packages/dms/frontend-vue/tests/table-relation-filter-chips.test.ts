// @vitest-environment jsdom
/**
 * A relation filter holds the related rows' ids: its chip names the rows
 * ("Acme"), read once from the relation's `select` route as its picker does,
 * rather than the raw id ("cust-060"). An id the route does not answer is
 * named "Not found", with the id in the chip's tooltip.
 *
 * @packageDocumentation
 */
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
  type FunctionalComponent,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TableFiltersRow from "../layers/dms-ui/app/entries/components/table/FiltersRow";
import type { TableFilter } from "../layers/dms-ui/app/entries/components/table/TableRoot";
import { relationSelectSource } from "../layers/dms-ui/app/entries/composables/data-types/relationRows";
import { isString } from "../layers/dms-core/app/utils/type-check";
import { defined } from "./helpers/defined";

const SEARCH_URL = "/api/customers/select";

const RELATION_TYPE = {
  id: "relation",
  filterComponents: {
    default: {
      componentName: "dms-input-relation",
      options: {
        searchUrl: SEARCH_URL,
        keyMapping: { label: "name", value: "_id" },
      },
    },
  },
};

const ROWS = new Map<string, { _id: string; name: string | null }>(
  Object.entries({
    "cust-060": { _id: "cust-060", name: "Acme" },
    "cust-061": { _id: "cust-061", name: "Globex" },
    "cust-062": { _id: "cust-062", name: null },
  }),
);

const authFetch = vi.fn(
  async (_url: string, options: { params: { ids: string[] } }) => ({
    results: options.params.ids.flatMap((id) => {
      const row = ROWS.get(id);
      return row ? [row] : [];
    }),
  }),
);

let app: App | undefined;

const flush = async () => {
  for (let tick = 0; tick < 4; tick++) await nextTick();
};

async function mount(filters: TableFilter[]) {
  const Host = defineComponent({
    setup() {
      provide(
        "tableSharedData",
        shallowRef({
          columnFiltersState: ref(filters),
          labeledColumns: computed(() => [
            {
              column: { id: "customer", columnDef: { type: RELATION_TYPE } },
              label: "Customer",
            },
          ]),
          clearableFilters: computed(() => ({
            filters: false,
            search: false,
          })),
          urlFilters: [],
          emits: vi.fn(),
        }),
      );
      return () => h(TableFiltersRow);
    },
  });
  app = createApp(Host);
  const passthrough =
    (tag: string): FunctionalComponent =>
    (_props, { attrs, slots }) =>
      h(tag, attrs, slots.default?.());
  app.component("UPopover", passthrough("div"));
  app.component("UButton", passthrough("button"));
  app.component("UIcon", passthrough("i"));
  app.component("Suspense", passthrough("div"));
  const container = document.createElement("div");
  app.mount(container);
  await flush();
  return container;
}

const chipValues = (container: HTMLElement) =>
  [...container.querySelectorAll("li button[title]")].map((chip) =>
    chip.lastElementChild?.textContent?.trim(),
  );

beforeEach(() => {
  authFetch.mockClear();
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: ref("en"),
  }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
  vi.stubGlobal("useDmsAppConfig", () => ({
    ui: { icons: { close: "i-close", plus: "i-plus" } },
  }));

  vi.stubGlobal("useDataTypes", () => ({
    getDataType: (id: string) =>
      id === "relation"
        ? { id, selectSource: relationSelectSource }
        : undefined,
  }));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  vi.stubGlobal("isString", isString);
  vi.stubGlobal("resolveDmsComponent", () => undefined);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
});

describe("a relation filter chip", () => {
  it("leaves the id of a type that names no select source", async () => {
    vi.stubGlobal("useDataTypes", () => ({ getDataType: () => undefined }));
    const container = await mount([
      { accessorKey: "customer", mode: "is", value: "cust-060" },
    ]);
    expect(authFetch).not.toHaveBeenCalled();
    expect(chipValues(container)).toEqual(["cust-060"]);
  });

  it("names the related row instead of its id", async () => {
    const container = await mount([
      { accessorKey: "customer", mode: "is", value: "cust-060" },
    ]);
    expect(authFetch).toHaveBeenCalledWith(SEARCH_URL, {
      params: { ids: ["cust-060"], idKey: "_id", limit: 1 },
    });
    expect(chipValues(container)).toEqual(["Acme"]);
  });

  it("keeps the id of a row whose label is null (fails when the chip reads null)", async () => {
    const container = await mount([
      { accessorKey: "customer", mode: "is", value: "cust-062" },
    ]);
    expect(authFetch).toHaveBeenCalledTimes(1);
    expect(chipValues(container)).toEqual(["cust-062"]);
  });

  it("names each row of a multiple value, and an unknown id not found", async () => {
    const container = await mount([
      {
        accessorKey: "customer",
        mode: "is",
        value: ["cust-061", "cust-999"],
      },
    ]);
    expect(chipValues(container)).toEqual([
      "Globex, dms.form.relation.not_found",
    ]);
    const chip = defined(container.querySelector("li button[title]"));
    expect(chip.getAttribute("title")).toContain("cust-999");
    expect(chip.getAttribute("title")).not.toContain("cust-061");
    expect(authFetch).toHaveBeenCalledTimes(1);
  });
});

describe("the frame of a filter chip", () => {
  it("is the card's corners and border width, which the design themes (fails when the chip keeps rounded-md and border-thin)", async () => {
    const container = await mount([
      { accessorKey: "customer", mode: "is", value: "cust-060" },
    ]);
    const classes = defined(container.querySelector("li")).className.split(" ");
    expect(classes).toContain("rounded-(--dms-radius-card)");
    expect(classes).toContain("border-(length:--dms-card-border-width)");
    expect(classes).not.toContain("rounded-md");
    expect(classes).not.toContain("border-thin");
  });
});
