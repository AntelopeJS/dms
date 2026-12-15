// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { ENTITIES } from "./helpers/mockup-database";
import { HEALTH_ITEM, MENU_ITEM, menuItem } from "./helpers/mockup-menu";
import type { MockupSpecPage } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import { defined } from "./helpers/defined";
import { fakeDesign } from "./helpers/mockup-design-backend";
import type { MockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import {
  flush,
  mockupPage,
  mockupSpec,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

let runtime: MockupRuntime;
let viewer: MountedViewer;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const findAll = (selector: string) => [
  ...viewer.host.querySelectorAll<HTMLElement>(selector),
];

async function settle(): Promise<void> {
  for (let round = 0; round < 6; round += 1) await flush();
}

const CUSTOMERS: MockupSpecPage = {
  id: "customers",
  title: "Customers",
  tree: [
    { type: "KpiCard", options: { title: "Clients" } },
    { type: "Sketch", options: { html: "<b>Loyalty</b>" } },
  ],
};

const WHITE_ON_PRIMARY_LIGHT = {
  theme: {},
  tokens: {
    base: {},
    light: {
      ui: {
        "on-primary": {
          $type: "color",
          $value: { colorSpace: "srgb", components: [1, 1, 1], hex: "#ffffff" },
        },
      },
    },
    dark: {},
  },
};

async function mount(
  design = fakeDesign(),
  issues: MockupState["issues"] = [],
  query?: Record<string, string>,
): Promise<void> {
  const spec = mockupSpec();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("useComponentEvent", () => ({ sendComponentEvent: vi.fn() }));
  vi.stubGlobal("useWatch", () => ({ state: ref({}) }));
  runtime = stubMockupRuntime({
    design,
    spec: { ...spec, pages: [...spec.pages, CUSTOMERS] },
    ...(query && { query }),
  });
  viewer = await mountViewer();
  await viewer.publish(
    "state",
    mockupState({
      pages: [
        mockupPage(),
        mockupPage({
          id: "customers",
          title: "Customers",
          tree: CUSTOMERS.tree,
          paths: { "block-0": "/pages/1/tree/0", "block-1": "/pages/1/tree/1" },
        }),
      ],
      issues,
      entities: ENTITIES,
      warnings: [
        {
          path: "/pages/1/tree/1/options/html",
          message: "#c47a3d is a hard colour: use var(--ui-primary)",
          title: "A hard colour in the html option",
          hint: "Use var(--ui-primary)",
        },
      ],
    }),
  );
  await viewer.say({ type: "ready" });
  await settle();
}

async function openHealth(): Promise<void> {
  find("[data-dms-mockup-health]")?.click();
  await settle();
}

/** The Health panels the user can see: a mode that is not shown keeps its own drawer mounted, hidden. */
const shownPanels = () =>
  findAll("[data-dms-mockup-health-panel]").filter(
    (panel) =>
      panel.closest<HTMLElement>("[data-dms-mockup-mode-view]")?.style
        .display !== "none",
  );

async function openTab(label: string): Promise<void> {
  find(
    `[data-dms-mockup-mode-switch] [aria-label="dms.mockup.${label}"]`,
  )?.click();
  await settle();
}

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the Health menu entry and panel", () => {
  it("floats over the canvas beside the Inspector, which keeps its drawer, and not in a dialog over the page (fails when the panel takes the Inspector's drawer, or stays a slideover teleported out of the page)", async () => {
    await mount();
    expect(find("[data-dms-mockup-inspector]")).not.toBeNull();

    await openHealth();

    const panel = defined(find("[data-dms-mockup-health-panel]"));
    expect(panel.closest('[data-dms-floating-panel="right"]')).not.toBeNull();
    expect(panel.closest("[data-dms-drawer]")).toBeNull();
    expect(find('[role="dialog"]')).toBeNull();
    expect(
      find('[data-dms-drawer="right"] [data-dms-mockup-inspector]'),
    ).not.toBeNull();
  });

  it("closes from its ✕, and the menu entry toggles it, naming it Hide health while it is open (fails when the ✕ or the entry cannot close it, or the entry keeps its opening name)", async () => {
    await mount();
    const entry = () =>
      find("[data-dms-mockup-health]")?.getAttribute("data-menu-item");
    expect(entry()).toBe(HEALTH_ITEM);
    await openHealth();
    expect(entry()).toBe("dms.mockup.health.hide");

    find("[data-dms-floating-panel-close]")?.click();
    await settle();
    expect(find("[data-dms-mockup-health-panel]")).toBeNull();
    expect(find("[data-dms-mockup-inspector]")).not.toBeNull();

    await openHealth();
    await openHealth();
    expect(find("[data-dms-mockup-health-panel]")).toBeNull();
    expect(find("[data-dms-mockup-inspector]")).not.toBeNull();
  });

  it("scrolls its list in the panel, apart from its header (fails when the rows grow the drawer past the window instead of scrolling)", async () => {
    await mount();
    await openHealth();

    const list = defined(
      find("[data-dms-health-finding]")?.closest(".overflow-y-auto"),
    );
    expect(list.closest("[data-dms-mockup-health-panel]")).not.toBeNull();
    expect(find("[data-dms-mockup-health-panel] header")?.contains(list)).toBe(
      false,
    );
  });

  it.each([
    ["the Diagram with a page open", undefined, "view_pages", "pages"],
    ["the Diagram's Overview", { name: "demo" }, "view_pages", "pages"],
    ["the Database", undefined, "view_database", "pages"],
    ["the Design system", undefined, "mode_design", "design"],
  ] as const)(
    "floats over the canvas of %s, next to its inspector (fails when a tab keeps Health out of its canvas, or in a drawer)",
    async (_name, query, tab, view) => {
      await mount(fakeDesign(), [], query);
      await openTab(tab);

      await openHealth();

      const [panel, ...others] = shownPanels();
      expect(others).toEqual([]);
      expect(
        panel?.closest('[data-dms-floating-panel="right"]'),
      ).not.toBeNull();
      expect(panel?.closest("[data-dms-drawer]")).toBeNull();
      expect(
        panel?.closest(`[data-dms-mockup-mode-view="${view}"]`),
      ).not.toBeNull();
      expect(findAll('[role="dialog"]')).toEqual([]);

      find("[data-dms-floating-panel-close]")?.click();
      await settle();
      expect(shownPanels()).toEqual([]);
    },
  );
});

describe("the Health panel and the history", () => {
  it("closes the history when Health opens, and Health when the history opens, the Inspector staying in its drawer throughout (fails when both panels float at once, or either takes the drawer)", async () => {
    await mount();
    runtime.intercept((url) =>
      url.endsWith("/history") ? Promise.resolve({ versions: [] }) : undefined,
    );
    defined(menuItem(viewer.host, MENU_ITEM.history)).click();
    await settle();
    expect(find("[data-dms-mockup-history-panel]")).not.toBeNull();

    await openHealth();

    expect(find("[data-dms-mockup-health-panel]")).not.toBeNull();
    expect(find("[data-dms-mockup-history-panel]")).toBeNull();
    expect(find("[data-dms-mockup-inspector]")).not.toBeNull();

    defined(menuItem(viewer.host, MENU_ITEM.history)).click();
    await settle();

    expect(find("[data-dms-mockup-history-panel]")).not.toBeNull();
    expect(find("[data-dms-mockup-health-panel]")).toBeNull();

    await openHealth();
    find("[data-dms-floating-panel-close]")?.click();
    await settle();

    expect(find("[data-dms-mockup-history-panel]")).toBeNull();
    expect(find("[data-dms-mockup-health-panel]")).toBeNull();
    expect(find("[data-dms-mockup-inspector]")).not.toBeNull();
  });

  it("leaves an Escape alone in the Design system while the only open panel is the history of the Pages canvas, which is out of view (fails when Escape closes a panel nobody sees)", async () => {
    await mount(fakeDesign());
    runtime.intercept((url) =>
      url.endsWith("/history") ? Promise.resolve({ versions: [] }) : undefined,
    );
    defined(menuItem(viewer.host, MENU_ITEM.history)).click();
    await settle();
    await openTab("mode_design");

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await settle();
    await openTab("view_pages");

    expect(find("[data-dms-mockup-history-panel]")).not.toBeNull();
  });

  it("drops a version being previewed when Health opens (fails when Health closes the history with a raw assignment that keeps its preview)", async () => {
    await mount();
    const at = new Date().toISOString();
    const older = { seq: 1, by: "ai", comments: 0, summary: "a", at };
    runtime.intercept((url) => {
      if (url.endsWith("/history")) {
        return Promise.resolve({
          versions: [{ ...older, seq: 2, by: "you", summary: "b" }, older],
        });
      }
      if (url.endsWith("/history/1")) {
        return Promise.resolve({
          ...older,
          spec: {},
          state: mockupState({ revision: 0 }),
          annotations: [],
        });
      }
      return undefined;
    });
    defined(menuItem(viewer.host, MENU_ITEM.history)).click();
    await settle();
    find('[data-dms-mockup-version-preview="1"]')?.click();
    await settle();
    expect(find("[data-dms-mockup-version-banner]")).not.toBeNull();

    await openHealth();

    expect(find("[data-dms-mockup-version-banner]")).toBeNull();
  });
});

describe("the Health findings", () => {
  it("turns the menu entry red with the error icon when the compiler reports an issue, counting it with the rest (fails when the colour and the icon disagree)", async () => {
    await mount(fakeDesign(), [
      {
        path: "/pages/0/title",
        message: "Required",
        title: 'Wrong kind of value for "title"',
        hint: "Write the kind of value it takes",
      },
    ]);

    const entry = find("[data-dms-mockup-health]");
    expect(entry?.getAttribute("data-menu-icon")).toBe("i-ph-x-circle");
    expect(entry?.getAttribute("data-menu-item")).toBe(HEALTH_ITEM);
    expect(
      find("[data-dms-mockup-more]")?.getAttribute(
        "data-dms-mockup-health-tone",
      ),
    ).toBe("error");
  });

  it("counts the spec's warning, lists it, and Go to opens its page with its block selected (fails when the count, the list or the go-to is wrong)", async () => {
    await mount();

    expect(find("[data-dms-mockup-health]")?.textContent).toContain(
      "dms.mockup.health.menu",
    );
    await openHealth();
    expect(
      findAll("[data-dms-health-finding]").map((row) =>
        row.getAttribute("data-dms-health-finding"),
      ),
    ).toEqual(["spec-warning"]);

    find("[data-dms-health-go]")?.click();
    await settle();

    expect(find("[data-dms-mockup-health-panel]")).toBeNull();
    expect(runtime.route.query.page).toBe("customers");
    expect(
      findAll("[data-dms-mockup-inspector] h2").at(-1)?.textContent,
    ).toContain("Sketch");
  });

  it("names the page and the block path of a spec error and a spec warning in words, not by JSON pointer (fails when a row shows /pages/0/... or leaves out the page name)", async () => {
    await mount(fakeDesign(), [
      {
        path: "/pages/0/tree/0/options/title",
        message: "Required",
        title: 'Wrong kind of value for "title"',
        hint: "Write the kind of value it takes",
      },
    ]);

    await openHealth();

    const text = (kind: string) =>
      find(`[data-dms-health-finding="${kind}"]`)?.textContent ?? "";
    expect(text("spec-issue")).toContain("Orders › Revenue · Required");
    expect(text("spec-warning")).toContain("Customers › Sketch · #c47a3d");
    expect(text("spec-issue") + text("spec-warning")).not.toContain("/pages/");
  });

  it("reports white the project sets on the primary fill, at normal and at increased contrast, counted once, with the contrast the compiler would reach, and marks the primary card (fails when a manual override goes unreported, a context goes unnamed or the badge counts each context)", async () => {
    const design = fakeDesign(WHITE_ON_PRIMARY_LIGHT);
    await mount(design);

    expect(find("[data-dms-mockup-health]")?.textContent).toContain(
      "dms.mockup.health.menu",
    );
    expect(design.previews.at(-1)?.tokens?.light).toEqual({
      ui: { "on-primary": null },
    });
    await openHealth();
    const row = find('[data-dms-health-finding="contrast"]');
    expect(row?.getAttribute("data-dms-health-severity")).toBe("error");
    expect(row?.textContent).toContain(
      "dms.mockup.health.contrast_own_ink_computed 1.69,",
    );
    expect(row?.textContent).toMatch(/,12\.38$/);
    expect(findAll("[data-dms-health-finding]")).toHaveLength(3);
    const [, increased] = findAll('[data-dms-health-finding="contrast"]');
    expect(increased?.textContent).toContain(
      "dms.mockup.health.scheme_increased",
    );
    expect(row?.textContent).not.toContain("scheme_increased");

    row?.querySelector<HTMLElement>("[data-dms-health-go]")?.click();
    await settle();

    expect(
      find('[data-dms-mockup-mode-view="design"]')?.style.display,
    ).not.toBe("none");
    const card = find('[data-dms-design-role-card="primary"]');
    expect(card?.hasAttribute("data-dms-design-focused")).toBe(true);
    expect(
      card
        ?.querySelector("[data-dms-design-health-mark]")
        ?.getAttribute("data-dms-design-health-mark"),
    ).toBe("1.69");
    expect(findAll("[data-dms-design-health-mark]")).toHaveLength(1);
  });
});

describe("the export", () => {
  it("saves design/ as a DTCG file named after the brand, and DESIGN.md (fails when a format saves the wrong file)", async () => {
    const design = fakeDesign({
      theme: { brand: { name: "Maison Ocre" } },
      tokens: { base: {}, light: {}, dark: {} },
    });
    await mount(design);
    const saved: { name: string; type: string }[] = [];
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) =>
      blob instanceof Blob ? `blob:${blob.type}` : "blob:",
    );
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push({ name: this.download, type: this.href });
    });
    find(
      '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_design"]',
    )?.click();
    await settle();

    for (const label of [
      "dms.mockup.design_system.export_dtcg",
      "dms.mockup.design_system.export_markdown",
    ]) {
      find(`[data-menu-item="${label}"]`)?.click();
      await settle();
    }

    expect(saved).toEqual([
      { name: "maison-ocre.tokens.json", type: "blob:application/json" },
      { name: "DESIGN.md", type: "blob:text/markdown" },
    ]);
  });
});
