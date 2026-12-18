// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  ref,
  type App,
  type Ref,
  type VNode,
} from "vue";
import type { NavigationMenuItem } from "@nuxt/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyPreviewEntryStates,
  type PermissionPreviewResult,
  type PreviewEntryState,
  type PreviewLockableEntry,
  resolvePreviewEntryState,
} from "#dms-core/app/entries/utils/permission-preview";
import { MENU_STATUS_TEXT_CLASSES } from "#dms-core/app/utils/menu";
import NavigationMenu from "../layers/dms-layout/app/components/navigation/NavigationMenu.vue";
import { stubDmsState } from "./helpers/dms-state-stub";
import { defined } from "./helpers/defined";

const HIDDEN = new Set(["pages.sales.invoices"]);
const PARTIAL = new Set(["pages.sales", "pages.sales.orders", "settings"]);

describe("resolvePreviewEntryState", () => {
  it("draws refused and partial entries only while a preview runs", () => {
    expect(resolvePreviewEntryState(true, HIDDEN, PARTIAL, "settings")).toBe(
      "partial",
    );
    expect(
      resolvePreviewEntryState(true, HIDDEN, PARTIAL, "pages.sales.invoices"),
    ).toBe("hidden");
    expect(resolvePreviewEntryState(true, HIDDEN, PARTIAL, "modules")).toBe(
      null,
    );
    expect(resolvePreviewEntryState(true, HIDDEN, PARTIAL, undefined)).toBe(
      null,
    );
    expect(resolvePreviewEntryState(false, HIDDEN, PARTIAL, "settings")).toBe(
      null,
    );
  });

  it("never draws a refused entry as partial", () => {
    const both = new Set(["pages.sales.invoices"]);
    expect(
      resolvePreviewEntryState(true, both, both, "pages.sales.invoices"),
    ).toBe("hidden");
  });
});

describe("applyPreviewEntryStates", () => {
  interface Entry extends PreviewLockableEntry {
    label: string;
    state?: PreviewEntryState;
    children?: Entry[];
  }
  const MENU: Entry[] = [
    {
      label: "Sales",
      fullId: "pages.sales",
      children: [
        { label: "Orders", fullId: "pages.sales.orders" },
        { label: "Invoices", fullId: "pages.sales.invoices" },
      ],
    },
    { label: "Settings", fullId: "settings" },
    { label: "Modules", fullId: "modules" },
  ];
  const statesOf = (entries: Entry[]): string[] =>
    entries.flatMap((entry) => [
      ...(entry.state ? [`${entry.label}:${entry.state}`] : []),
      ...statesOf(entry.children ?? []),
    ]);

  it("passes each entry its state, nested entries included", () => {
    const drawn = applyPreviewEntryStates(
      MENU,
      (fullId) => resolvePreviewEntryState(true, HIDDEN, PARTIAL, fullId),
      (entry, state) => ({ ...entry, state }),
    );
    expect(statesOf(drawn)).toEqual([
      "Sales:partial",
      "Orders:partial",
      "Invoices:hidden",
      "Settings:partial",
    ]);
  });

  it("draws nothing outside a preview", () => {
    const drawn = applyPreviewEntryStates(
      MENU,
      (fullId) => resolvePreviewEntryState(false, HIDDEN, PARTIAL, fullId),
      (entry, state) => ({ ...entry, state }),
    );
    expect(statesOf(drawn)).toEqual([]);
  });
});

describe("NavigationMenu in a role preview", () => {
  const fixture = createPermissionPreviewPartialFixture();
  registerPreviewMenuTests(fixture);
});

describe("PermissionVeil partial state (settings overview cards)", () => {
  let app: App | undefined;
  let host: HTMLDivElement;

  afterEach(() => {
    app?.unmount();
    app = undefined;
    host.remove();
  });

  it("keeps the card usable under an orange hatch with the lock badge", async () => {
    const { default: PermissionVeil } =
      await import("../layers/dms-ui/app/entries/components/permission/PermissionVeil");
    host = document.createElement("div");
    document.body.append(host);
    const Stub = defineComponent({
      props: { name: { type: String, default: undefined } },
      setup:
        (props, { slots }) =>
        () =>
          h("span", { "data-icon": props.name }, slots.default?.()),
    });
    app = createApp(() =>
      h(
        PermissionVeil,
        { state: "partial", label: "Partial access", persistent: true },
        () => h("a", { class: "card", href: "/settings/workspace/members" }),
      ),
    );
    app.component("UTooltip", Stub);
    app.component("UIcon", Stub);
    app.mount(host);

    const root = defined(host.querySelector("[data-permission-veil]"));
    expect(root.getAttribute("data-permission-veil")).toBe("partial");
    expect(root.querySelector("[inert]")).toBeNull();
    const veil = defined(root.querySelector(".absolute.inset-0"));
    expect(veil.className).toContain("pointer-events-none");
    expect(veil.className).toContain("bg-(image:--dms-veil-partial-image)");
    expect(veil.className).not.toContain("backdrop-blur");
    expect(root.querySelector('[data-icon="i-ph-lock-simple"]')).not.toBeNull();
    expect(root.textContent).toContain("Partial access");
  });

  it("blurs a hidden card through the themed veil blur and paints the themed hatch (fails when the hidden veil drops its blur or the partial one keeps it)", async () => {
    const { default: PermissionVeil } =
      await import("../layers/dms-ui/app/entries/components/permission/PermissionVeil");
    host = document.createElement("div");
    document.body.append(host);
    const Stub = defineComponent({
      props: { name: { type: String, default: undefined } },
      setup:
        (props, { slots }) =>
        () =>
          h("span", { "data-icon": props.name }, slots.default?.()),
    });
    app = createApp(() =>
      h(
        PermissionVeil,
        { state: "hidden", label: "Hidden", persistent: true },
        () => h("a", { class: "card", href: "/settings/workspace/members" }),
      ),
    );
    app.component("UTooltip", Stub);
    app.component("UIcon", Stub);
    app.mount(host);

    const veil = defined(host.querySelector(".absolute.inset-0"));
    expect(veil.className).toContain("backdrop-blur-(--dms-blur-veil)");
    expect(veil.className).toContain("bg-(image:--dms-veil-hidden-image)");
    expect(veil.className).not.toContain("--dms-veil-partial-image");
  });
});

function createPermissionPreviewPartialFixture() {
  const WARNING_HATCH = "dms-hatch-partial";
  const ERROR_HATCH = "dms-hatch-locked";
  const ITEMS: NavigationMenuItem[] = [
    {
      label: "Sales",
      fullId: "pages.sales",
      icon: "i-ph-chart-line",
      children: [
        { label: "Orders", fullId: "pages.sales.orders", to: "/orders" },
        { label: "Invoices", fullId: "pages.sales.invoices", to: "/invoices" },
      ],
    },
    { label: "Reports", fullId: "pages.reports", to: "/reports" },
  ];
  const RESULT: PermissionPreviewResult = {
    page: null,
    blocks: {},
    hiddenEntries: ["pages.sales.invoices"],
    partialEntries: ["pages.sales", "pages.sales.orders"],
    hiddenHeaderActions: [],
    hiddenQuickActions: [],
    outOfScope: 0,
  };

  let app: App | undefined;
  let host: HTMLDivElement;
  let state: Map<string, Ref<unknown>>;

  const MenuStub = defineComponent(
    (props: { items: NavigationMenuItem[][] }) => {
      const renderItem = (item: NavigationMenuItem): VNode => {
        const entry: unknown = item.fullId;
        const previewState: unknown = item.previewState;
        const trailing: unknown = item.trailingIcon;
        return h("div", { "data-entry": entry }, [
          h(
            "a",
            {
              class: item.class,
              title: item.title,
              "data-state": previewState,
              "data-trailing": trailing,
              "data-trailing-class": item.ui?.linkTrailingIcon,
            },
            item.label,
          ),
          ...(item.children ?? []).map(renderItem),
        ]);
      };
      return () => h("nav", props.items.flat().map(renderItem));
    },
    { props: { items: { type: Array, required: true } } },
  );

  function mount(previewing: boolean) {
    state.set(
      "dms-permission-preview-session",
      ref(
        previewing
          ? {
              id: "p1",
              roleId: "r1",
              roleName: "Support",
              permissions: [],
              unsaved: false,
              returnTo: "/settings/roles",
              updatedAt: 0,
            }
          : null,
      ),
    );

    state.set("dms-permission-preview-result", ref(RESULT));
    app = createApp(NavigationMenu, { items: ITEMS });
    app.component("UNavigationMenu", MenuStub);
    app.mount(host);
  }

  const entry = (fullId: string): HTMLAnchorElement =>
    defined(host.querySelector(`[data-entry="${fullId}"] > a`));

  beforeEach(() => {
    state = new Map();
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("useI18n", () => ({
      t: (key: string, values?: { role?: string }) =>
        values?.role ? `${key}(${values.role})` : key,
    }));
    vi.stubGlobal("useTranslation", () => ({
      processI18n: (value: string) => value,
    }));
    stubDmsState(state);
    vi.stubGlobal("MENU_STATUS_TEXT_CLASSES", MENU_STATUS_TEXT_CLASSES);
    host = document.createElement("div");
    document.body.append(host);
  });

  afterEach(() => {
    app?.unmount();
    app = undefined;
    host.remove();
    vi.unstubAllGlobals();
  });
  return { mount, entry, WARNING_HATCH, ERROR_HATCH };
}

function registerPreviewMenuTests(
  fixture: ReturnType<typeof createPermissionPreviewPartialFixture>,
) {
  it("draws a partial entry and its group orange, a refused one red", () => {
    fixture.mount(true);
    const orders = fixture.entry("pages.sales.orders");
    expect(orders.dataset.state).toBe("partial");
    expect(orders.className).toContain(fixture.WARNING_HATCH);
    expect(orders.className).not.toContain(fixture.ERROR_HATCH);
    expect(orders.dataset.trailing).toBe("i-ph-lock-simple");
    expect(orders.dataset.trailingClass).toContain("text-warning");
    expect(orders.title).toBe(
      "page.settings.roles.preview.menu_partial(Support)",
    );

    const sales = fixture.entry("pages.sales");
    expect(sales.dataset.state).toBe("partial");
    expect(sales.className).toContain(fixture.WARNING_HATCH);

    const invoices = fixture.entry("pages.sales.invoices");
    expect(invoices.dataset.state).toBe("hidden");
    expect(invoices.className).toContain(fixture.ERROR_HATCH);
    expect(invoices.dataset.trailingClass).toContain("text-error");

    const reports = fixture.entry("pages.reports");
    expect(reports.dataset.state).toBeUndefined();
    expect(reports.className).not.toContain(fixture.WARNING_HATCH);
  });

  it("draws no partial state outside a preview", () => {
    fixture.mount(false);
    for (const fullId of [
      "pages.sales",
      "pages.sales.orders",
      "pages.sales.invoices",
      "pages.reports",
    ]) {
      const link = fixture.entry(fullId);
      expect(link.dataset.state).toBeUndefined();
      expect(link.className).not.toContain(fixture.WARNING_HATCH);
      expect(link.className).not.toContain(fixture.ERROR_HATCH);
      expect(link.dataset.trailing).toBeUndefined();
    }
  });
}
