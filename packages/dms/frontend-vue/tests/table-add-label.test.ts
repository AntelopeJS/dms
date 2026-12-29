// @vitest-environment jsdom
import { computed, defineComponent, h, ref, watch } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TableActions from "../layers/dms-ui/app/entries/components/table/TableActions";
import TableEmpty from "../layers/dms-ui/app/entries/components/table/TableEmpty";
import { FULL_TABLE_CHROME } from "../layers/dms-ui/app/entries/composables/table-view/utils/chrome";
import { mountTablePart, unmountTableParts } from "./helpers/table-part-mount";

const ButtonStub = defineComponent({
  props: { label: String },
  setup: (props) => () => h("button", props.label),
});

function mount(
  root: () => ReturnType<typeof h>,
  addLabel?: string,
  addIcon?: string,
) {
  return mountTablePart(
    root,
    {
      activeCapabilities: ref({
        search: false,
        filters: false,
        sorting: false,
      }),
      labeledColumns: ref([]),
      globalFilterState: ref(""),
      columnFiltersState: ref([]),
      paginationState: ref({ pageIndex: 0, pageSize: 10 }),
      filtersRowOpenState: ref(false),
      hasCustomSort: ref(false),
      displays: [],
      activeDisplayState: ref("table"),
      kanbanGroupByOptions: [],
      kanbanGroupByState: ref(undefined),
      onFiltersCleared: () => undefined,
      isFiltered: computed(() => false),
      clearableFilters: computed(() => ({ filters: false, search: false })),
      showArchivedState: ref(false),
      addLabel,
      addIcon,
    },
    { UButton: ButtonStub },
  );
}

const mountActions = (addLabel?: string, addIcon?: string) =>
  mount(
    () =>
      h(TableActions, {
        canAddRow: true,
        addLabel,
        addIcon,
        chrome: { ...FULL_TABLE_CHROME, refresh: false, menu: false },
      }),
    addLabel,
    addIcon,
  );

const buttonIcons = (container: HTMLElement) =>
  [...container.querySelectorAll("button")].map((button) =>
    button.getAttribute("icon"),
  );

const buttonTexts = (container: HTMLElement) =>
  [...container.querySelectorAll("button")].map((button) => ({
    text: button.textContent,
    ariaLabel: button.getAttribute("aria-label"),
  }));

beforeEach(() => {
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("defineShortcuts", () => undefined);
  vi.stubGlobal("useDmsAppConfig", () => ({
    ui: { icons: { close: "close", plus: "plus", ellipsis: "ellipsis" } },
  }));
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    te: () => false,
  }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (value: string) =>
      value.startsWith("$") ? `translated:${value.slice(1)}` : value,
  }));
});

afterEach(() => {
  unmountTableParts();
  vi.unstubAllGlobals();
});

describe("the table's add button", () => {
  it("reads the configured label on the toolbar, desktop and mobile", () => {
    const container = mountActions("$page.projects.add");
    expect(buttonTexts(container)).toEqual([
      { text: "translated:page.projects.add", ariaLabel: null },
      { text: "", ariaLabel: "translated:page.projects.add" },
    ]);
  });

  it("falls back to the default label", () => {
    const container = mountActions();
    expect(buttonTexts(container)).toEqual([
      { text: "dms.table.new_row", ariaLabel: null },
      { text: "", ariaLabel: "dms.table.new_row" },
    ]);
  });

  it("reads the configured label in the empty state", () => {
    const configured = mount(
      () => h(TableEmpty, { canAddRow: true }),
      "New project",
    );
    expect(configured.querySelector("button")?.textContent).toBe("New project");
    unmountTableParts();
    const fallback = mount(() => h(TableEmpty, { canAddRow: true }));
    expect(fallback.querySelector("button")?.textContent).toBe(
      "dms.table.new_row",
    );
  });

  it("draws the configured icon on the toolbar and the empty state", () => {
    expect(
      buttonIcons(mountActions("New project", "i-ph-folder-plus")),
    ).toEqual(["i-ph-folder-plus", "i-ph-folder-plus"]);
    unmountTableParts();
    expect(buttonIcons(mountActions())).toEqual(["plus", "plus"]);
    unmountTableParts();
    const configured = mount(
      () => h(TableEmpty, { canAddRow: true }),
      undefined,
      "i-ph-folder-plus",
    );
    expect(configured.querySelector("button")?.getAttribute("icon")).toBe(
      "i-ph-folder-plus",
    );
    unmountTableParts();
    const fallback = mount(() => h(TableEmpty, { canAddRow: true }));
    expect(fallback.querySelector("button")?.getAttribute("icon")).toBe(
      "i-ph-plus",
    );
  });
});
