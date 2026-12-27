// @vitest-environment jsdom
/**
 * A filter added without a value opens its chip's value editor at once, so
 * the chip never sits empty ("—") waiting for a second click. A mode that
 * takes no value (`is_empty`) opens nothing.
 *
 * @packageDocumentation
 */
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  shallowRef,
  provide,
  watch,
  type App,
  type FunctionalComponent,
} from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import TableFiltersRow from "../layers/dms-ui/app/entries/components/table/FiltersRow";
import type { TableFilter } from "../layers/dms-ui/app/entries/components/table/TableRoot";
import { isString } from "../layers/dms-core/app/utils/type-check";

const SELECT_TYPE = {
  id: "select",
  filterComponents: {
    default: {
      componentName: "dms-input-select",
      options: { items: [{ value: "agent", label: "Agent" }] },
    },
    is_empty: "noInput",
  },
};

let app: App | undefined;
const columnFilters = ref<TableFilter[]>([]);

const flush = async () => {
  for (let tick = 0; tick < 4; tick++) await nextTick();
};

async function mount(): Promise<HTMLElement> {
  const Host = defineComponent({
    setup() {
      provide(
        "tableSharedData",
        shallowRef({
          columnFiltersState: columnFilters,
          labeledColumns: computed(() => [
            {
              column: { id: "kind", columnDef: { type: SELECT_TYPE } },
              label: "By",
            },
          ]),
          clearableFilters: computed(() => ({ filters: false, search: false })),
          urlFilters: [],
          emits: vi.fn(),
          deleteFilter: vi.fn(),
        }),
      );
      return () => h(TableFiltersRow);
    },
  });
  app = createApp(Host);
  const passthrough =
    (tag: string): FunctionalComponent =>
    (_props, { slots }) =>
      h(tag, slots.default?.());
  app.component(
    "UPopover",
    defineComponent({
      props: { open: { type: Boolean, default: undefined } },
      setup(props, { slots }) {
        return () =>
          h("div", { "data-open": String(props.open) }, [
            slots.default?.(),
            props.open ? slots.content?.() : undefined,
          ]);
      },
    }),
  );
  const button: FunctionalComponent = (_props, { attrs, slots }) =>
    h("button", attrs, slots.default?.());
  app.component("UButton", button);
  app.component("UIcon", passthrough("i"));
  app.component("Suspense", passthrough("div"));
  const container = document.createElement("div");
  app.mount(container);
  await flush();
  return container;
}

/** Whether the value editor of the chip titled with `label` is open. */
const chipEditorOpen = (container: HTMLElement, label: string) =>
  [...container.querySelectorAll("li > [data-open]")]
    .find((popover) =>
      popover.querySelector("button[title]")?.textContent?.includes(label),
    )
    ?.getAttribute("data-open");

beforeEach(() => {
  columnFilters.value = [];
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("nextTick", nextTick);
  vi.stubGlobal("watch", watch);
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
  vi.stubGlobal("useDataTypes", () => ({ getDataType: () => undefined }));
  vi.stubGlobal("isString", isString);
  vi.stubGlobal("resolveDmsComponent", () => undefined);
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: vi.fn() }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
});

it("opens the value editor of a filter added without a value", async () => {
  const container = await mount();

  columnFilters.value = [{ accessorKey: "kind", mode: "is" }];
  await flush();

  expect(chipEditorOpen(container, "By")).toBe("true");
});

it("opens no editor for a mode that takes no value", async () => {
  const container = await mount();

  columnFilters.value = [{ accessorKey: "kind", mode: "is_empty", value: "" }];
  await flush();

  expect(chipEditorOpen(container, "By")).toBe("false");
});

it("reads a pinned filter restored with a null value as empty (fails when null is drawn as a value)", async () => {
  columnFilters.value = [
    { accessorKey: "kind", mode: "is", pinned: true, value: null },
  ];
  const container = await mount();

  const chip = container.querySelector("button[title]");
  expect(chip?.textContent).toContain("—");
  expect(chip?.textContent).not.toContain("null");
});

it("opens no editor for a filter that arrives with its value", async () => {
  const container = await mount();

  columnFilters.value = [{ accessorKey: "kind", mode: "is", value: "agent" }];
  await flush();

  expect(chipEditorOpen(container, "By")).toBe("false");
});
