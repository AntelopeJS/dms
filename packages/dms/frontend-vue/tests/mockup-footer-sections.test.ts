// @vitest-environment jsdom
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { defineComponent, h, type App } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockupMenu } from "../layers/dms-layout/app/entries/components/layout/mockupMenu";
import {
  parsePreviewMessage,
  PREVIEW_CHANNEL,
  type PreviewNavigation,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import { parseMockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import { applyMockupEdit } from "../layers/dms-ui/app/entries/utils/mockupEdit";
import { mockupNavigation } from "../layers/dms-ui/app/entries/utils/mockupFrame";
import { specCategories } from "../layers/dms-ui/app/entries/utils/mockupSections";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import { mockupState } from "./helpers/mockup-runtime";
import { flush, posted, stubMenuRuntime } from "./helpers/mockup-sidebar";
import {
  mountSidebar,
  stubSidebarRuntime,
} from "./helpers/mockup-sidebar-mount";

const SALES = { id: "sales", title: "Sales" };
const ACCOUNT = {
  id: "account",
  title: "Account",
  icon: "i-ph-user",
  placement: "footer" as const,
};
const EMPTY_FOOTER = {
  id: "later",
  title: "Later",
  placement: "footer" as const,
};

const OPTIONS = {
  defaultSection: "Pages",
  settingsSection: "Settings",
  emptySection: "No page yet",
  select: () => {},
};

/** Home in the default section, Orders under Sales, Profile in the footer section Account, and the empty footer section Later. */
function navigation(
  overrides: Partial<PreviewNavigation> = {},
): PreviewNavigation {
  return {
    sections: [
      { items: [{ id: "home", label: "Home" }] },
      { category: SALES, items: [{ id: "orders", label: "Orders" }] },
      { category: ACCOUNT, items: [{ id: "profile", label: "Profile" }] },
      { category: EMPTY_FOOTER, items: [] },
    ],
    active: "orders",
    ...overrides,
  };
}

const headers = (groups: { label?: unknown }[][]) =>
  groups.map((group) => String(group[0]?.label));

describe("the footer sections of the mockup's menu", () => {
  it("puts a section whose category is placed in the footer in `footer` and out of `groups`, its entries kept at its own section index (fails when the footer section stays in the scrolling groups or loses its entries)", () => {
    const { groups, footer, entries } = mockupMenu(navigation(), OPTIONS);

    expect(headers(groups)).toEqual(["Pages", "Sales"]);
    expect(headers(footer)).toEqual(["Account"]);
    expect(footer[0]?.map((item) => item.label)).toEqual([
      "Account",
      "Profile",
    ]);
    expect(entries.get("mockup-section:2")).toMatchObject({
      kind: "section",
      section: 2,
      category: ACCOUNT,
    });
    expect(entries.get("mockup-page:profile")).toMatchObject({
      kind: "page",
      section: 2,
      index: 0,
    });
  });

  it("lists a footer section with no page only while editing, as every other category (fails when an empty footer section shows in Preview mode or is lost while editing)", () => {
    expect(
      headers(mockupMenu(navigation({ editable: true }), OPTIONS).footer),
    ).toEqual(["Account", "Later"]);
    expect(headers(mockupMenu(navigation(), OPTIONS).footer)).toEqual([
      "Account",
    ]);
  });

  it("has no footer when no category is placed there (fails when a scrolling section lands in the footer)", () => {
    const { footer, groups } = mockupMenu(
      { sections: [{ category: SALES, items: [{ id: "a", label: "A" }] }] },
      OPTIONS,
    );

    expect(footer).toEqual([]);
    expect(headers(groups)).toEqual(["Sales"]);
  });

  it("keeps the footer sections while a module page is current, beside the module's pages and none of the app's sections (fails when module mode drops the footer or lists an app section)", () => {
    const inModule = navigation({
      module: {
        id: "fleet",
        title: "Fleet",
        icon: "i-ph-truck",
        items: [{ id: "vehicles", label: "Vehicles" }],
      },
      active: "vehicles",
    });
    const { groups, footer, entries } = mockupMenu(inModule, OPTIONS);

    expect(groups.map((group) => group.map((item) => item.label))).toEqual([
      ["Vehicles"],
    ]);
    expect(headers(footer)).toEqual(["Account"]);
    expect([...entries.keys()]).toEqual([
      "mockup-section:2",
      "mockup-page:profile",
    ]);
  });
});

describe("the footer sections of a mockup's navigation", () => {
  it("carries the placement of a category from the spec to the preview's sections (fails when mockupNavigation drops it)", () => {
    const { sections } = mockupNavigation({
      title: "Shop",
      categories: [SALES, ACCOUNT],
      pages: [
        {
          id: "profile",
          title: "Profile",
          category: "account",
          place: { kind: "app" },
        },
      ],
      active: undefined,
    });

    expect(sections.map((section) => section.category?.placement)).toEqual([
      undefined,
      undefined,
      "footer",
    ]);
  });
});

let app: App | undefined;
let host: HTMLDivElement;

function useSidebarHost(): void {
  beforeEach(() => {
    stubMenuRuntime();
    host = document.createElement("div");
    document.body.append(host);
  });

  afterEach(() => {
    app?.unmount();
    app = undefined;
    host.remove();
    vi.unstubAllGlobals();
  });
}

const UDashboardSidebar = defineComponent({
  inheritAttrs: false,
  setup:
    (_, { slots, attrs }) =>
    () =>
      h("aside", attrs, [
        h("div", { "data-body": "" }, slots.default?.({ collapsed: false })),
        h(
          "footer",
          { "data-sidebar-footer": "" },
          slots.footer?.({ collapsed: false }),
        ),
      ]),
});

async function mount(navigationProp: PreviewNavigation): Promise<void> {
  stubSidebarRuntime();
  app = await mountSidebar(host, {
    navigation: navigationProp,
    extraComponents: { UDashboardSidebar },
  });
}

const footerOf = () => host.querySelector<HTMLElement>("[data-sidebar-footer]");
const bodyOf = () => host.querySelector<HTMLElement>("[data-body]");
const labels = (root: Element | null) =>
  [
    ...(root?.querySelectorAll(
      "[data-dms-preview-page], [data-dms-preview-modules], [data-dms-preview-back]",
    ) ?? []),
  ].map((button) => button.textContent?.trim());

describe("the sidebar around a mockup with a footer section", () => {
  useSidebarHost();

  it("draws the footer section in the sidebar's footer, below the scrolling menu and above the Modules entry, and keeps it out of the scrolling menu (fails when it is drawn in the body, before the scrolling menu, or after Modules)", async () => {
    await mount(navigation());

    expect(labels(bodyOf())).toEqual(["Home", "Orders"]);
    expect(labels(footerOf())).toEqual(["Profile", "menu.modules"]);
    expect(footerOf()?.textContent).toContain("Account");
    const body = bodyOf();
    const footer = footerOf();
    if (!body || !footer) throw new Error("no sidebar");
    expect(
      body.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("draws no footer menu when no category is placed there (fails when an empty footer menu or a scrolling section shows in the footer)", async () => {
    await mount(
      navigation({
        sections: navigation().sections.filter(
          (section) => section.category?.placement !== "footer",
        ),
      }),
    );

    expect(labels(footerOf())).toEqual(["menu.modules"]);
    expect(footerOf()?.textContent).not.toContain("Account");
  });

  it("keeps the footer section in the sidebar's footer inside a module, above Back (fails when module mode drops it)", async () => {
    await mount(
      navigation({
        module: {
          id: "fleet",
          title: "Fleet",
          icon: "i-ph-truck",
          items: [{ id: "vehicles", label: "Vehicles" }],
        },
        active: "vehicles",
      }),
    );

    expect(labels(bodyOf())).toEqual(["Vehicles"]);
    expect(labels(footerOf())).toEqual([
      "Profile",
      "menu.back",
      "menu.modules",
    ]);
  });

  it("while editing, offers the new-section button once, in the scrolling menu and not in the footer's (fails when the footer menu adds a second button)", async () => {
    await mount(navigation({ editable: true }));
    await flush();

    expect(
      bodyOf()?.querySelectorAll("[data-dms-preview-section-new]"),
    ).toHaveLength(1);
    expect(
      footerOf()?.querySelector("[data-dms-preview-section-new]"),
    ).toBeNull();
    expect(
      footerOf()?.querySelector('[data-dms-preview-section="account"]'),
    ).not.toBeNull();
  });
});

describe("editing across the scrolling and the footer menus of a mockup's sidebar", () => {
  useSidebarHost();

  it("while editing, moves a page dragged from the scrolling menu onto a page of the footer section (fails when each menu keeps its own drag state)", async () => {
    await mount(navigation({ editable: true }));
    await flush();
    const orders = bodyOf()?.querySelector<HTMLElement>(
      '[data-dms-preview-page="orders"] [draggable="true"]',
    );
    const profile = footerOf()?.querySelector<HTMLElement>(
      '[data-dms-preview-page="profile"] [draggable="true"]',
    );
    if (!orders || !profile) throw new Error("no draggable rows");

    orders.dispatchEvent(new MouseEvent("dragstart", { bubbles: true }));
    profile.dispatchEvent(
      new MouseEvent("dragover", { bubbles: true, cancelable: true }),
    );
    await flush();
    profile.dispatchEvent(
      new MouseEvent("drop", { bubbles: true, cancelable: true }),
    );

    expect(posted("section-edit")).toEqual([
      {
        channel: PREVIEW_CHANNEL,
        type: "section-edit",
        edit: {
          kind: "movePageTo",
          page: "orders",
          category: "account",
          index: 0,
        },
      },
    ]);
  });
});

describe("a section edit of a footer category", () => {
  function spec(): MockupSpecDocument {
    return {
      version: 1,
      categories: [
        SALES,
        { id: "account", title: "Account", placement: "footer" },
      ],
      pages: [
        { id: "profile", title: "Profile", category: "account", tree: [] },
      ],
    };
  }

  const accountOf = (next: MockupSpecDocument) =>
    specCategories(next).find((category) => category.id === "account");

  it("keeps `placement` in the written spec when the section is renamed, re-iconed, moved, or another section is added or removed (fails when an edit rebuilds the category without it)", () => {
    const edits = [
      { kind: "updateCategory", category: "account", title: "Me" },
      { kind: "updateCategory", category: "account", icon: "i-ph-gear" },
      { kind: "moveCategory", category: "account", to: 0 },
      { kind: "addCategory", title: "Reports" },
      { kind: "removeCategory", category: "sales" },
    ] as const;

    for (const edit of edits) {
      expect(accountOf(applyMockupEdit(spec(), edit).spec)).toMatchObject({
        id: "account",
        placement: "footer",
      });
    }
    expect(
      accountOf(
        applyMockupEdit(spec(), {
          kind: "updateCategory",
          category: "account",
          title: "Me",
        }).spec,
      ),
    ).toEqual({ id: "account", title: "Me", placement: "footer" });
  });
});

describe("the guards of a footer category", () => {
  const render = (category: Record<string, JsonValue>) =>
    parsePreviewMessage({
      channel: PREVIEW_CHANNEL,
      type: "render",
      tree: [],
      navigation: { sections: [{ category, items: [] }] },
    });
  const state = (category: Record<string, JsonValue>) =>
    parseMockupState({ ...mockupState(), categories: [category] });
  const base = { id: "account", title: "Account" };

  it("accepts a category with no placement or `footer` and refuses another value, in a render's navigation and in the mockup's state (fails when a guard skips the field or accepts a placement it does not know)", () => {
    expect(render(base)).toBeDefined();
    expect(render({ ...base, placement: "footer" })).toBeDefined();
    expect(render({ ...base, placement: "header" })).toBeUndefined();
    expect(render({ ...base, placement: 1 })).toBeUndefined();

    expect(state(base)).toBeDefined();
    expect(state({ ...base, placement: "footer" })).toBeDefined();
    expect(state({ ...base, placement: "header" })).toBeUndefined();
    expect(state({ ...base, placement: null })).toBeUndefined();
  });
});
