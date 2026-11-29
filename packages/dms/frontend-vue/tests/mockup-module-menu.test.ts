import type { NavigationMenuItem } from "@nuxt/ui";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { describe, expect, it, vi } from "vitest";
import {
  MOCKUP_MODULE_SLOT,
  MOCKUP_PAGE_SLOT,
  mockupMenu,
} from "../layers/dms-layout/app/entries/components/layout/mockupMenu";
import {
  parsePreviewMessage,
  PREVIEW_CHANNEL,
  type PreviewNavigation,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import type { MockupModule } from "../layers/dms-ui/app/entries/utils/mockup";
import { mockupNavigation } from "../layers/dms-ui/app/entries/utils/mockupFrame";

const SALES = { id: "sales", title: "Sales" };
const CATALOG = { id: "saas-catalog", title: "Catalog", icon: "i-ph-stack" };

const SAAS: MockupModule = {
  id: "saas",
  title: "SaaS",
  icon: "i-ph-buildings",
  package: "@antelopejs/dms-saas",
  categories: [CATALOG, { id: "saas-settings", title: "Settings" }],
  pages: ["saas-overview", "saas-plans", "saas-configuration"],
};
const FLEET: MockupModule = {
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
  categories: [],
  pages: ["vehicles"],
};

const PAGES = [
  { id: "home", title: "Home" },
  { id: "orders", title: "Orders", category: "sales", icon: "i-ph-cart" },
  { id: "vehicles", title: "Vehicles", icon: "i-ph-truck" },
  { id: "saas-overview", title: "Overview", icon: "i-ph-gauge" },
  {
    id: "saas-plans",
    title: "Plans",
    category: "saas-catalog",
    icon: "i-ph-stack",
  },
  {
    id: "saas-configuration",
    title: "Configuration",
    category: "saas-settings",
  },
];

function navigationOf(
  modules: readonly MockupModule[],
  active = "saas-plans",
  pages = PAGES,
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
  it("takes every page a module lists out of the spec's sections and lists it under its module, in the spec's module order, root pages first and then each category holding a page (fails when a module page stays in the default section or a category keeps an empty section)", () => {
    const navigation = navigationOf([SAAS, FLEET]);

    expect(navigation.sections).toEqual([
      { items: [{ id: "home", label: "Home", icon: "i-ph-house-light" }] },
      {
        category: SALES,
        items: [{ id: "orders", label: "Orders", icon: "i-ph-cart" }],
      },
    ]);
    expect(navigation.modules).toEqual([
      {
        id: "saas",
        title: "SaaS",
        icon: "i-ph-buildings",
        sections: [
          {
            items: [
              { id: "saas-overview", label: "Overview", icon: "i-ph-gauge" },
            ],
          },
          {
            category: CATALOG,
            items: [{ id: "saas-plans", label: "Plans", icon: "i-ph-stack" }],
          },
          {
            category: { id: "saas-settings", title: "Settings" },
            items: [
              {
                id: "saas-configuration",
                label: "Configuration",
                icon: undefined,
              },
            ],
          },
        ],
      },
      {
        id: "fleet",
        title: "Fleet",
        icon: "i-ph-truck",
        sections: [
          {
            items: [{ id: "vehicles", label: "Vehicles", icon: "i-ph-truck" }],
          },
        ],
      },
    ]);
    expect(navigation.active).toBe("saas-plans");
  });

  it("leaves a module's page with menu false out and a module without a listed page empty, and adds no modules key for none (fails when a hidden page is listed or an empty module key stays)", () => {
    const hidden = PAGES.map((page) =>
      page.id === "vehicles" ? { ...page, menu: false as const } : page,
    );

    expect(navigationOf([FLEET], "home", hidden).modules).toEqual([
      { id: "fleet", title: "Fleet", icon: "i-ph-truck", sections: [] },
    ]);
    expect(navigationOf([]).modules).toBeUndefined();
    expect(navigationOf([]).sections[0]?.items.map((item) => item.id)).toEqual([
      "home",
      "vehicles",
      "saas-overview",
      "saas-plans",
      "saas-configuration",
    ]);
  });

  it("accepts modules in a render and refuses one whose sections hold a malformed entry (fails when the guard skips the modules)", () => {
    const render = (modules: JsonValue) =>
      parsePreviewMessage({
        channel: PREVIEW_CHANNEL,
        type: "render",
        tree: [],
        navigation: { sections: [], modules },
      });
    const module = {
      id: "fleet",
      title: "Fleet",
      icon: "i-ph-truck",
      sections: [{ items: [{ id: "vehicles", label: "Vehicles" }] }],
    };

    expect(render([module])).toEqual(
      expect.objectContaining({ type: "render" }),
    );
    expect(render("fleet")).toBeUndefined();
    expect(
      render([
        { id: module.id, title: module.title, sections: module.sections },
      ]),
    ).toBeUndefined();
    expect(render([{ ...module, title: 3 }])).toBeUndefined();
    expect(
      render([{ id: module.id, title: module.title, icon: module.icon }]),
    ).toBeUndefined();
    expect(
      render([{ ...module, sections: [{ items: [{ id: "vehicles" }] }] }]),
    ).toBeUndefined();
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

describe("the mockup's menu with modules", () => {
  it("draws one group per module after the spec's sections: a header, the root pages, then each category as a label over its pages, the active page marked (fails when a module comes before the sections or loses its sub-section labels)", () => {
    const select = vi.fn<(id: string) => void>();
    const { groups } = mockupMenu(navigationOf([SAAS, FLEET]), {
      defaultSection: "Pages",
      select,
    });

    expect(rows(groups)).toEqual([
      ["#Pages", "Home"],
      ["#Sales", "Orders"],
      ["#SaaS", "Overview", "#Catalog", "Plans", "#Settings", "Configuration"],
      ["#Fleet", "Vehicles"],
    ]);
    const saas = groups[2] ?? [];
    expect(saas[0]?.icon).toBe("i-ph-buildings");
    expect(saas[0]?.slot).toBe(MOCKUP_MODULE_SLOT);
    expect(saas.map((item) => item.active)).toEqual([
      undefined,
      false,
      undefined,
      true,
      undefined,
      false,
    ]);
    saas[1]?.onSelect?.(new Event("select"));
    expect(select).toHaveBeenCalledWith("saas-overview");
  });

  it("keeps module rows out of the editing entries and gives them no draggable page slot, while the spec's rows stay entries (fails when a module page can be dragged or renamed like a spec page)", () => {
    const { groups, entries } = mockupMenu(
      { ...navigationOf([SAAS, FLEET]), editable: true },
      { defaultSection: "Pages", select: () => {} },
    );

    const moduleItems = groups.slice(2).flat();
    expect(moduleItems.length).toBeGreaterThan(0);
    for (const item of moduleItems) {
      expect(entries.has(String(item.id))).toBe(false);
      expect(item.slot).not.toBe(MOCKUP_PAGE_SLOT);
    }
    expect([...entries.keys()].filter((id) => id.includes("saas"))).toEqual([]);
    const spec = groups.slice(0, 2).flat();
    expect(spec.filter((item) => item.slot === MOCKUP_PAGE_SLOT)).toHaveLength(
      2,
    );
    expect(spec.every((item) => entries.has(String(item.id)))).toBe(true);
  });

  it("lists a mockup of modules alone, with an empty default section left out (fails when an empty Pages header shows above the modules)", () => {
    const { groups } = mockupMenu(
      navigationOf(
        [FLEET],
        "vehicles",
        PAGES.filter((page) => page.id === "vehicles"),
      ),
      { defaultSection: "Pages", select: () => {} },
    );

    expect(rows(groups)).toEqual([["#Fleet", "Vehicles"]]);
  });
});
