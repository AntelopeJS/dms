// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  inject,
  nextTick,
  provide,
  reactive,
  ref,
  shallowRef,
  unref,
  watch,
  type App,
  type FunctionalComponent,
  type Ref,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DialogRoot } from "reka-ui";
import TableFiltersRow from "../layers/dms-ui/app/entries/components/table/FiltersRow";
import type { TableFilter } from "../layers/dms-ui/app/entries/components/table/TableRoot";
import DynamicDrawer from "../layers/dms-ui/app/entries/components/containers/drawer/DynamicDrawer";
import DynamicModal from "../layers/dms-ui/app/entries/components/containers/modal/DynamicModal";
import { DMS_CONTAINER_KEY } from "../layers/dms-ui/app/entries/composables/containers/context";
import { saveDownload } from "../layers/dms-ui/app/entries/utils/fileDownload";
import { parseMockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import {
  mockupNavigation,
  sidebarExtras,
} from "../layers/dms-ui/app/entries/utils/mockupFrame";
import { isObject, isString } from "../layers/dms-core/app/utils/type-check";
import { defined } from "./helpers/defined";
import { mockupState } from "./helpers/mockup-runtime";
import { Passthrough } from "./helpers/passthrough";

let app: App | undefined;
let host: HTMLDivElement | undefined;

const flush = async () => {
  for (let i = 0; i < 6; i++) await nextTick();
};

function mountHost(): HTMLDivElement {
  host?.remove();
  host = document.createElement("div");
  document.body.append(host);
  return host;
}

afterEach(() => {
  app?.unmount();
  app = undefined;
  host?.remove();
  host = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const TEXT_TYPE = {
  id: "text",
  compareModes: ["contains", "equals", "is_empty"],
  defaultCompareMode: "equals",
  filterComponents: {
    default: { componentName: "dms-input-text", options: {} },
    is_empty: "noInput",
  },
};

const PopoverStub = defineComponent({
  props: { open: { type: Boolean, default: false } },
  emits: ["update:open"],
  setup(props, { slots, emit }) {
    return () =>
      h("div", { "data-popover-open": String(props.open) }, [
        h(
          "div",
          {
            "data-popover-trigger": "",
            onClick: () => emit("update:open", !props.open),
          },
          slots.default?.(),
        ),
        props.open ? slots.content?.() : undefined,
      ]);
  },
});

const SelectStub = defineComponent({
  props: {
    id: { type: String, default: undefined },
    modelValue: { type: String, default: "" },
    items: { type: Array, default: () => [] },
    disabled: { type: Boolean, default: false },
  },
  emits: ["update:modelValue"],
  setup(props, { emit }) {
    return () =>
      h(
        "select",
        {
          id: props.id,
          value: props.modelValue,
          disabled: props.disabled,
          onChange: (event: Event) => {
            if (event.target instanceof HTMLSelectElement) {
              emit("update:modelValue", event.target.value);
            }
          },
        },
        [
          h("option", { value: "" }, ""),
          ...props.items.flatMap((item) =>
            isObject(item) &&
            item !== null &&
            "value" in item &&
            "label" in item &&
            isString(item.value) &&
            isString(item.label)
              ? [h("option", { value: item.value }, item.label)]
              : [],
          ),
        ],
      );
  },
});

const FilterButtonStub: FunctionalComponent<{
  label?: string;
  type?: string;
  disabled?: boolean;
}> = (props, { attrs, slots }) =>
  h(
    "button",
    {
      ...attrs,
      type: props.type ?? "button",
      disabled: props.disabled,
    },
    slots.default?.() ?? props.label,
  );

async function mountFiltersRow(columnFilters: Ref<TableFilter[]>) {
  const Host = defineComponent({
    setup() {
      provide(
        "tableSharedData",
        shallowRef({
          columnFiltersState: columnFilters,
          labeledColumns: computed(() => [
            {
              column: {
                id: "name",
                getCanFilter: () => true,
                columnDef: { type: TEXT_TYPE },
              },
              label: "Name",
            },
            {
              column: {
                id: "secret",
                getCanFilter: () => false,
                columnDef: { type: TEXT_TYPE },
              },
              label: "Secret",
            },
          ]),
          clearableFilters: computed(() => ({
            filters: false,
            search: false,
          })),
          urlFilters: [],
          emits: vi.fn(),
          deleteFilter: vi.fn(),
          resetFilters: vi.fn(),
        }),
      );
      return () => h(TableFiltersRow);
    },
  });
  app = createApp(Host);
  app.component("UPopover", PopoverStub);
  app.component("USelect", SelectStub);
  app.component("UButton", FilterButtonStub);
  app.component("UIcon", Passthrough);
  const container = mountHost();
  app.mount(container);
  await flush();
  return container;
}

describe("S07-1: table FiltersRow add-filter form", () => {
  const columnFilters = ref<TableFilter[]>([]);

  beforeEach(() => {
    columnFilters.value = [];
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("ref", ref);
    vi.stubGlobal("unref", unref);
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
    vi.stubGlobal("useAuthFetch", () => ({ $authFetch: vi.fn() }));
    vi.stubGlobal("resolveDmsComponent", () => Passthrough);
    vi.stubGlobal("isString", isString);
  });

  it("picks default compare mode for a column, appends the filter, resets, and closes the add-filter popover", async () => {
    const container = await mountFiltersRow(columnFilters);

    defined(
      container.querySelector<HTMLElement>("[data-popover-trigger]"),
    ).click();
    await flush();

    const keySelect = defined(
      container.querySelector<HTMLSelectElement>("#filter-key"),
    );
    const modeSelect = defined(
      container.querySelector<HTMLSelectElement>("#filter-comparator"),
    );
    expect([...keySelect.options].map((o) => o.value)).toEqual(["", "name"]);

    keySelect.value = "name";
    keySelect.dispatchEvent(new Event("change"));
    await flush();

    expect(modeSelect.value).toBe("equals");

    defined(container.querySelector("form")).dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await flush();

    expect(columnFilters.value).toEqual([
      { accessorKey: "name", mode: "equals", value: undefined, pinned: false },
    ]);
    expect(
      [...container.querySelectorAll("[data-popover-open]")]
        .at(-1)
        ?.getAttribute("data-popover-open"),
    ).toBe("false");
  });
});

interface ContainerApi {
  id: string;
  close: () => Promise<void>;
  isOpen: Ref<boolean>;
}

interface CloseOutcome {
  saved: boolean;
}

const ContainerOverlayStub = defineComponent({
  props: { open: { type: Boolean, default: true } },
  emits: ["update:open", "close:prevent"],
  setup(props, { slots, emit }) {
    return () =>
      h(DialogRoot, { open: props.open }, () =>
        h("div", { "data-overlay": "" }, [
          h("button", {
            "data-prevent-close": "",
            onClick: () => emit("close:prevent"),
          }),
          slots.header?.(),
          slots.body?.(),
        ]),
      );
  },
});

const ContainerButtonStub = defineComponent({
  props: { disabled: { type: Boolean, default: false } },
  setup(props, { attrs, slots }) {
    return () =>
      h("button", { ...attrs, disabled: props.disabled }, slots.default?.());
  },
});

async function mountContainer(
  ComponentUnderTest: typeof DynamicDrawer | typeof DynamicModal,
  pending?: Promise<void>,
) {
  const onClose = vi.fn();
  let injected: ContainerApi | undefined;
  let triggerSuccess: ((result?: CloseOutcome) => void) | undefined;

  const Body = defineComponent({
    emits: ["success"],
    async setup(_, { emit }) {
      injected = inject<ContainerApi>(DMS_CONTAINER_KEY);
      triggerSuccess = (result) => emit("success", result);
      if (pending) await pending;
      return () => h("div", { "data-body": "" }, "body");
    },
  });

  const container = mountHost();
  app = createApp({
    render: () =>
      h(ComponentUnderTest, {
        title: "Edit",
        containerId: "cid-1",
        component: Body,
        onClose,
      }),
  });
  app.component("UDrawer", ContainerOverlayStub);
  app.component("UModal", ContainerOverlayStub);
  app.component("UContainer", Passthrough);
  app.component("DmsIconWell", Passthrough);
  app.component("USkeleton", Passthrough);
  app.component("UButton", ContainerButtonStub);
  app.mount(container);
  await flush();
  return {
    container,
    onClose,
    injected: () => injected,
    triggerSuccess: (result?: CloseOutcome) => triggerSuccess?.(result),
  };
}

describe("S06-1: DynamicDrawer and DynamicModal shared closing lifecycle", () => {
  let route: { path: string };
  let executeGuards: ReturnType<typeof vi.fn<(id: string) => Promise<boolean>>>;
  let clearGuards: ReturnType<typeof vi.fn<(id: string) => void>>;

  beforeEach(() => {
    route = reactive({ path: "/items" });
    executeGuards = vi.fn(async () => true);
    clearGuards = vi.fn();
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("ref", ref);
    vi.stubGlobal("watch", watch);
    vi.stubGlobal("provide", provide);
    vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
    vi.stubGlobal("useLeaveGuard", () => ({ executeGuards, clearGuards }));
    vi.stubGlobal("useDmsRoute", () => route);
    vi.stubGlobal("useDmsCookie", () => ref({}));
  });

  it.each([
    ["DynamicDrawer", DynamicDrawer],
    ["DynamicModal", DynamicModal],
  ] as const)(
    "%s blocks close while loading, honours leave guards, closes on route change, and emits result on success",
    async (_name, Target) => {
      let release!: () => void;
      const pending = new Promise<void>((resolve) => {
        release = resolve;
      });
      const mounted = await mountContainer(Target, pending);

      defined(
        mounted.container.querySelector<HTMLButtonElement>(
          "[data-prevent-close]",
        ),
      ).click();
      await flush();
      expect(executeGuards).not.toHaveBeenCalled();

      release();
      await flush();
      expect(mounted.injected()?.id).toBe("cid-1");

      executeGuards.mockResolvedValueOnce(false);
      await mounted.injected()?.close();
      expect(executeGuards).toHaveBeenCalledWith("cid-1");
      expect(mounted.onClose).not.toHaveBeenCalled();

      executeGuards.mockResolvedValueOnce(true);
      await mounted.injected()?.close();
      expect(clearGuards).toHaveBeenCalledWith("cid-1");
      expect(mounted.onClose).toHaveBeenCalledTimes(1);

      mounted.triggerSuccess({ saved: true });
      expect(mounted.onClose).toHaveBeenLastCalledWith({ saved: true });

      route.path = "/other";
      await flush();
      expect(clearGuards).toHaveBeenCalledTimes(3);
      expect(mounted.onClose).toHaveBeenCalledTimes(3);
    },
  );
});

describe("S03-5: blob download lifecycle", () => {
  it("creates an object URL, clicks a download anchor with the resolved name, and revokes the URL", async () => {
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:test-download");
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => undefined);
    const clicked: Array<{ href: string; download: string }> = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push({ href: this.href, download: this.download });
    });

    await saveDownload({ url: "/api/reports/q1.csv" }, async () => ({
      _data: new Blob(["a,b\n1,2"], { type: "text/csv" }),
      headers: new Headers({
        "content-disposition": 'attachment; filename="report.csv"',
      }),
    }));

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clicked).toEqual([
      { href: "blob:test-download", download: "report.csv" },
    ]);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test-download");
  });
});

describe("S13-1 & S13-2: top bar and dock chrome validation and forwarding", () => {
  const VALID_STATE = {
    ...mockupState({ name: "crm", title: "CRM" }),
    topBar: {
      actions: [
        {
          id: "alerts",
          icon: "i-ph-bell",
          label: "Alerts",
          badge: 3,
          popover: { html: "<p>Hi</p>", css: "p{color:red}", height: 180 },
        },
        {
          id: "inbox",
          icon: "i-ph-tray",
          label: "Inbox",
          badge: "dot" as const,
          page: "home",
        },
      ],
    },
    dock: {
      widgets: [
        {
          id: "status",
          icon: "i-ph-pulse",
          label: "Status",
          badge: "dot" as const,
          html: "<div>OK</div>",
          height: 120,
          popover: { html: "<p>Details</p>", height: 200 },
        },
      ],
    },
  };

  it("accepts valid topBar/dock state and rejects invalid badge or non-finite height", () => {
    const parsed = parseMockupState(VALID_STATE);
    expect(parsed?.topBar).toEqual(VALID_STATE.topBar);
    expect(parsed?.dock).toEqual(VALID_STATE.dock);

    expect(
      parseMockupState({
        ...VALID_STATE,
        topBar: {
          actions: [{ id: "x", icon: "i-ph-a", label: "X", badge: 0 }],
        },
      }),
    ).toBeUndefined();
    expect(
      parseMockupState({
        ...VALID_STATE,
        dock: {
          widgets: [
            {
              id: "x",
              icon: "i-ph-a",
              label: "X",
              html: "<p/>",
              height: Number.POSITIVE_INFINITY,
            },
          ],
        },
      }),
    ).toBeUndefined();
  });

  it("forwards topBarActions and dockWidgets unchanged through sidebarExtras and mockupNavigation", () => {
    const extras = sidebarExtras({
      topBarActions: VALID_STATE.topBar.actions,
      dockWidgets: VALID_STATE.dock.widgets,
    });
    expect(extras.topBarActions).toEqual(VALID_STATE.topBar.actions);
    expect(extras.dockWidgets).toEqual(VALID_STATE.dock.widgets);

    const nav = mockupNavigation({
      title: "CRM",
      categories: [],
      pages: [{ id: "home", title: "Home", place: { kind: "app" } }],
      active: "home",
      topBarActions: VALID_STATE.topBar.actions,
      dockWidgets: VALID_STATE.dock.widgets,
    });
    expect(nav.topBarActions).toEqual(VALID_STATE.topBar.actions);
    expect(nav.dockWidgets).toEqual(VALID_STATE.dock.widgets);
  });
});
