import type { NavigationMenuItem } from "@nuxt/ui";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { describe, expect, it, vi } from "vitest";
import { mockupMenu } from "../layers/dms-layout/app/entries/components/layout/mockupMenu";
import {
  parsePreviewMessage,
  PREVIEW_CHANNEL,
  type PreviewNavigation,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import type {
  MockupModule,
  MockupPageState,
} from "../layers/dms-ui/app/entries/utils/mockup";
import { mockupNavigation } from "../layers/dms-ui/app/entries/utils/mockupFrame";
import {
  customModule,
  installedModule,
} from "./helpers/mockup-module-fixtures";

const SALES = { id: "sales", title: "Sales" };

const SAAS: MockupModule = installedModule({
  id: "saas",
  title: "SaaS",
  icon: "i-ph-buildings",
  package: "@antelopejs/dms-saas",
});
const FLEET: MockupModule = customModule({
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
});

type NavigationPage = Pick<
  MockupPageState,
  "id" | "title" | "icon" | "category" | "menu" | "parent" | "place"
>;

const PAGES: NavigationPage[] = [
  { id: "home", title: "Home", place: { kind: "app" } },
  {
    id: "orders",
    title: "Orders",
    category: "sales",
    icon: "i-ph-cart",
    place: { kind: "app" },
  },
  {
    id: "vehicles",
    title: "Vehicles",
    icon: "i-ph-truck",
    place: { kind: "module", module: "fleet" },
  },
  {
    id: "drivers",
    title: "Drivers",
    place: { kind: "module", module: "fleet" },
  },
  {
    id: "billing-extra",
    title: "Invoice notes",
    icon: "i-ph-note",
    place: {
      kind: "extension",
      target: "saas.billing",
      menu: { module: "saas" },
    },
  },
  {
    id: "members-extra",
    title: "Seat quota",
    place: {
      kind: "extension",
      target: "settings.workspace.members",
      menu: "settings",
    },
  },
  {
    id: "orders-extra",
    title: "Order tags",
    place: { kind: "extension", target: "orders.list", menu: "app" },
  },
];

function navigationOf(
  active: string | undefined,
  modules: readonly MockupModule[] = [SAAS, FLEET],
  pages: readonly NavigationPage[] = PAGES,
): PreviewNavigation {
  return mockupNavigation({
    title: "Fleet CRM",
    categories: [SALES],
    pages,
    active,
    modules,
  });
}

describe("the preview's navigation of a mockup with modules", () => {
  it("lists only the app's pages and the pages that extend an app page under the sections, and never a module page (fails when a module page stays in the app's menu or an extended app page is lost)", () => {
    const navigation = navigationOf("home");

    expect(navigation.sections).toEqual([
      {
        items: [
          { id: "home", label: "Home", icon: "i-ph-house-light" },
          { id: "orders-extra", label: "Order tags", icon: undefined },
        ],
      },
      {
        category: SALES,
        items: [{ id: "orders", label: "Orders", icon: "i-ph-cart" }],
      },
    ]);
    expect(navigation.module).toBeUndefined();
  });

  it("lists the pages that extend a Settings page in no section and in no list of the sidebar (fails when a settings extension joins the sections or a Settings list comes back)", () => {
    const navigation = navigationOf("home");

    expect(navigation).not.toHaveProperty("settings");
    expect(
      navigation.sections.flatMap((section) =>
        section.items.map((item) => item.id),
      ),
    ).not.toContain("members-extra");
  });

  it("draws the sidebar as inside the module the current page belongs to, with that module's pages: its own and the ones that extend one of its pages (fails when a page of another module is listed or the module is only a root)", () => {
    expect(navigationOf("drivers").module).toEqual({
      id: "fleet",
      title: "Fleet",
      icon: "i-ph-truck",
      items: [
        { id: "vehicles", label: "Vehicles", icon: "i-ph-truck" },
        { id: "drivers", label: "Drivers", icon: undefined },
      ],
    });
    expect(navigationOf("billing-extra").module).toEqual({
      id: "saas",
      title: "SaaS",
      icon: "i-ph-buildings",
      items: [
        { id: "billing-extra", label: "Invoice notes", icon: "i-ph-note" },
      ],
    });
  });

  it("derives module mode from the current page alone: another page of the app, a Settings extension, no page and an open store leave it (fails when module mode sticks after leaving the module)", () => {
    expect(navigationOf("orders").module).toBeUndefined();
    expect(navigationOf("members-extra").module).toBeUndefined();
    expect(navigationOf(undefined).module).toBeUndefined();
    const store = mockupNavigation({
      title: "Fleet CRM",
      categories: [SALES],
      pages: PAGES,
      active: "drivers",
      modules: [SAAS, FLEET],
      isStoreOpen: true,
    });
    expect(store.module).toBeUndefined();
    expect(store.active).toBeUndefined();
    expect(store.store).toBe(true);
  });

  it("keeps a module page with menu false out of the module's pages, and its listed parent lit (fails when a hidden page is listed)", () => {
    const hidden = PAGES.map((page) =>
      page.id === "drivers" ? { ...page, menu: false as const } : page,
    );
    const navigation = navigationOf("drivers", [SAAS, FLEET], hidden);

    expect(navigation.module?.items.map((item) => item.id)).toEqual([
      "vehicles",
    ]);
  });

  it("hands the store one card per installed module, in the spec's order, with the pages each adds (fails when a module with no page has no card or a card lists another module's pages)", () => {
    const { modules } = navigationOf("home", [SAAS, FLEET]);

    expect(modules?.map((entry) => entry.id)).toEqual(["saas", "fleet"]);
    expect(modules?.[0]?.pages.map((item) => item.id)).toEqual([
      "billing-extra",
    ]);
    expect(modules?.[1]?.pages.map((item) => item.id)).toEqual([
      "vehicles",
      "drivers",
    ]);
    expect(modules?.[0]?.package).toBe("@antelopejs/dms-saas");
    expect(modules?.[1]?.package).toBeUndefined();
    expect(navigationOf("home", []).modules).toBeUndefined();
  });

  it("accepts a module, the installed modules and the store flag in a render and refuses a malformed one (fails when the guard skips them)", () => {
    const render = (navigation: Record<string, JsonValue>) =>
      parsePreviewMessage({
        channel: PREVIEW_CHANNEL,
        type: "render",
        tree: [],
        navigation: { sections: [], ...navigation },
      });
    const module = {
      id: "fleet",
      title: "Fleet",
      icon: "i-ph-truck",
      items: [{ id: "vehicles", label: "Vehicles" }],
    };
    const card = {
      id: "fleet",
      title: "Fleet",
      icon: "i-ph-truck",
      installed: true,
      pages: [],
      settings: [],
    };

    expect(render({ module, modules: [card], store: true })).toEqual(
      expect.objectContaining({ type: "render" }),
    );
    expect(render({ module: "fleet" })).toBeUndefined();
    expect(
      render({ module: { ...module, items: [{ id: "x" }] } }),
    ).toBeUndefined();
    expect(render({ module: { ...module, icon: 3 } })).toBeUndefined();
    expect(render({ modules: [{ ...card, pages: "all" }] })).toBeUndefined();
    expect(render({ store: false })).toBeUndefined();
  });
});

describe("the module store's cards", () => {
  it("refuses a card whose installed flag, command or settings are malformed (fails when the guard reads a card as it did before a module could be missing)", () => {
    const render = (card: Record<string, JsonValue>) =>
      parsePreviewMessage({
        channel: PREVIEW_CHANNEL,
        type: "render",
        tree: [],
        navigation: { sections: [], modules: [card] },
      });
    const card = {
      id: "fleet",
      title: "Fleet",
      icon: "i-ph-truck",
      installed: true,
      pages: [],
      settings: [],
    };

    expect(render(card)).toEqual(expect.objectContaining({ type: "render" }));
    expect(render({ ...card, installed: "yes" })).toBeUndefined();
    expect(render({ ...card, command: 3 })).toBeUndefined();
    expect(render({ ...card, settings: [{ icon: "i-ph-x" }] })).toBeUndefined();
  });
});

describe("the module store's pages", () => {
  it("marks a page owner only when the module's root holds it, not when it extends a page the module has elsewhere (fails when every page of a card is owner only)", () => {
    const { modules } = navigationOf("home", [SAAS, FLEET]);

    expect(modules?.[0]?.pages.map((item) => item.ownerOnly)).toEqual([false]);
    expect(modules?.[1]?.pages.map((item) => item.ownerOnly)).toEqual([
      true,
      true,
    ]);
  });

  it("refuses a render whose store page carries no owner-only flag (fails when the guard reads a page as a bare sidebar entry)", () => {
    const render = (page: Record<string, JsonValue>) =>
      parsePreviewMessage({
        channel: PREVIEW_CHANNEL,
        type: "render",
        tree: [],
        navigation: {
          sections: [],
          modules: [
            {
              id: "fleet",
              title: "Fleet",
              icon: "i-ph-truck",
              installed: true,
              pages: [page],
              settings: [],
            },
          ],
        },
      });

    expect(
      render({ id: "vehicles", label: "Vehicles", ownerOnly: true }),
    ).toEqual(expect.objectContaining({ type: "render" }));
    expect(render({ id: "vehicles", label: "Vehicles" })).toBeUndefined();
  });
});

/** Each group's entries: `#` before a label. */
function rows(groups: NavigationMenuItem[][]): string[][] {
  return groups.map((group) =>
    group.map(
      (item) => `${item.type === "label" ? "#" : ""}${String(item.label)}`,
    ),
  );
}

const OPTIONS = {
  defaultSection: "Pages",
  emptySection: "No page yet",
};

const BILLING_MODULE: MockupModule = installedModule({
  id: "saas",
  title: "SaaS",
  icon: "i-ph-buildings",
  package: "@antelopejs/dms-saas",
  categories: [
    { id: "saas.customers", title: "Customers" },
    { id: "saas.billing", title: "$page.saas.billing.title" },
  ],
  pages: [
    { id: "saas.overview", title: "Overview", blocks: [] },
    {
      id: "saas.workspaces",
      title: "Workspaces",
      category: "saas.customers",
      blocks: [],
    },
    {
      id: "saas.credit-notes",
      title: "Credit notes",
      category: "saas.billing",
      blocks: [],
    },
    {
      id: "saas.invoices",
      title: "Invoices",
      category: "saas.billing",
      blocks: [],
    },
  ],
});

describe("the mockup's menu inside an installed module with categories", () => {
  it("groups the module's pages under its categories in menu order, the uncategorised ones first, as /modules/<id> does (fails when the pages stay one flat list)", () => {
    const pages: NavigationPage[] =
      BILLING_MODULE.kind === "catalog" && BILLING_MODULE.installed
        ? BILLING_MODULE.pages.map(({ id, title }) => ({
            id,
            title,
            place: { kind: "module" as const, module: "saas" },
          }))
        : [];
    const { groups } = mockupMenu(
      navigationOf("saas.invoices", [BILLING_MODULE], pages),
      {
        ...OPTIONS,
        select: () => {},
        translate: (title) =>
          title.replace("$page.saas.billing.title", "Billing"),
      },
    );

    expect(rows(groups)).toEqual([
      ["Overview"],
      ["#Customers", "Workspaces"],
      ["#Billing", "Credit notes", "Invoices"],
    ]);
  });
});

describe("the mockup's menu with modules", () => {
  it("draws the sections alone, with no Settings group while a Settings extension is open, and no module root (fails when a module header comes back under the app's menu or a Settings group returns)", () => {
    const { groups } = mockupMenu(navigationOf("members-extra"), {
      ...OPTIONS,
      select: () => {},
    });

    expect(rows(groups)).toEqual([
      ["#Pages", "Home", "Order tags"],
      ["#Sales", "Orders"],
    ]);
    expect(groups.flat().some((item) => item.slot === "mockup-settings")).toBe(
      false,
    );
  });

  it("draws the current module's pages alone as one group of read-only rows, the active one marked, with no header and no app section (fails when the app's sections stay beside a module's pages)", () => {
    const select = vi.fn<(id: string) => void>();
    const { groups, entries } = mockupMenu(
      { ...navigationOf("drivers"), editable: true },
      { ...OPTIONS, select },
    );

    expect(rows(groups)).toEqual([["Vehicles", "Drivers"]]);
    expect(groups[0]?.map((item) => item.active)).toEqual([false, true]);
    groups[0]?.[0]?.onSelect?.(new Event("select"));
    expect(select).toHaveBeenCalledWith("vehicles");
    expect(entries.size).toBe(0);
  });

  it("has no editing entry for a Settings page while the spec's rows stay entries (fails when a settings page is drawn in the editing menu like a spec page)", () => {
    const { entries } = mockupMenu(
      { ...navigationOf("home"), editable: true },
      { ...OPTIONS, select: () => {} },
    );

    expect([...entries.keys()].filter((id) => id.includes("members"))).toEqual(
      [],
    );
    expect(entries.has("mockup-page:orders")).toBe(true);
  });

  it("lists nothing for a mockup that only extends Settings pages: the default section is left out and no Settings header stands in its place (fails when an empty Pages header or a Settings header shows)", () => {
    const { groups } = mockupMenu(
      navigationOf(
        "members-extra",
        [],
        PAGES.filter((page) => page.id === "members-extra"),
      ),
      { ...OPTIONS, select: () => {} },
    );

    expect(rows(groups)).toEqual([]);
  });
});
