// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  provide,
  ref,
  shallowRef,
  type App,
  type Component,
} from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MenuDensity from "../layers/dms-ui/app/build/components/table/MenuDensity.vue";
import MenuRoot from "../layers/dms-ui/app/build/components/table/MenuRoot.vue";
import MenuSort from "../layers/dms-ui/app/build/components/table/MenuSort.vue";
import MenuViewMode from "../layers/dms-ui/app/build/components/table/MenuViewMode.vue";

let app: App | undefined;

beforeEach(() => {
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useDmsAppConfig", () => ({ ui: { icons: {} } }));
  vi.stubGlobal("useToast", () => ({ add: vi.fn() }));
});

afterEach(() => {
  app?.unmount();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function entriesOf(menu: Component): HTMLLIElement[] {
  const sharedData = {
    activeCapabilities: computed(() => ({ columnManagement: true })),
    hasDisplaySwitcher: true,
    customNavItems: [],
    hasCustomColumns: computed(() => false),
    densityState: ref("default"),
    sortingState: ref([]),
    isUsingDefaultSort: computed(() => false),
    hasCustomSort: computed(() => false),
    labeledColumns: computed(() => [
      {
        label: "Name",
        column: { id: "name", getCanSort: () => true, columnDef: {} },
      },
    ]),
    displays: [{ id: "table", label: "Table", icon: "i-table" }],
    activeDisplayState: ref("table"),
  };
  const Host = defineComponent({
    setup() {
      provide("tableSharedData", shallowRef(sharedData));
      return () => h(menu);
    },
  });
  const slotOnly = defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        slots.default?.(),
  });
  app = createApp(Host);
  app.component("Icon", defineComponent({ render: () => h("i") }));
  app.component("UChip", slotOnly);
  const host = document.createElement("div");
  document.body.append(host);
  app.mount(host);
  return [...host.querySelectorAll("li")];
}

it.each<[string, Component]>([
  ["options", MenuRoot],
  ["density", MenuDensity],
  ["sort", MenuSort],
  ["view mode", MenuViewMode],
])(
  "puts a button in every entry of the %s menu (fails when an entry is a bare list item)",
  (_name, menu) => {
    const entries = entriesOf(menu);
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      const button = entry.querySelector("button");
      button?.focus();
      expect(document.activeElement).toBe(button);
      expect(button?.textContent).toBe(entry.textContent);
    }
  },
);
