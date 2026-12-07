// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MockupSpecPage } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import { fakeDesign } from "./helpers/mockup-design-backend";
import { FOLD_RAIL_WIDTH, mountFoldedRail } from "./helpers/side-rail";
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
): Promise<void> {
  const spec = mockupSpec();
  runtime = stubMockupRuntime({
    design,
    spec: { ...spec, pages: [...spec.pages, CUSTOMERS] },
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

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the Health badge and panel", () => {
  it("marks the panel it teleports out of the workbench as editor chrome (fails when the attributes stay on the slideover, which draws no element of its own)", async () => {
    await mount();
    await openHealth();

    const panel = find('[role="dialog"]');
    expect(panel?.hasAttribute("data-dms-chrome")).toBe(true);
    expect(panel?.hasAttribute("data-dms-mockup-health-panel")).toBe(true);
  });

  it("stops short of the assistant's folded bar, so the bar covers none of the panel (fails when the panel keeps the window's right edge under the bar)", async () => {
    const { remove } = mountFoldedRail();
    try {
      await mount();
      await openHealth();
      const panel = find("[data-dms-mockup-health-panel]");
      expect(panel?.style.getPropertyValue("--dms-side-rail-width")).toBe(
        `${FOLD_RAIL_WIDTH}px`,
      );
      expect(panel?.className).toContain(
        "right-[var(--dms-side-rail-width,0px)]",
      );
    } finally {
      remove();
    }
  });

  it("turns red with the error icon when the compiler reports an issue, counting it with the rest (fails when the colour and the icon disagree)", async () => {
    await mount(fakeDesign(), [
      {
        path: "/pages/0/title",
        message: "Required",
        title: 'Wrong kind of value for "title"',
        hint: "Write the kind of value it takes",
      },
    ]);

    const badge = find("[data-dms-mockup-health]");
    expect(badge?.getAttribute("color")).toBe("error");
    expect(badge?.getAttribute("icon")).toBe("i-ph-x-circle");
    expect(badge?.textContent).toContain("dms.mockup.health.count 2");
  });

  it("counts the spec's warning, lists it, and Go to opens its page with its block selected (fails when the count, the list or the go-to is wrong)", async () => {
    await mount();

    expect(find("[data-dms-mockup-health]")?.textContent).toContain(
      "dms.mockup.health.count 1",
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

  it("reports white the project sets on the primary fill, at normal and at increased contrast, counted once, with the contrast the compiler would reach, and marks the primary card (fails when a manual override goes unreported, a context goes unnamed or the badge counts each context)", async () => {
    const design = fakeDesign(WHITE_ON_PRIMARY_LIGHT);
    await mount(design);

    expect(find("[data-dms-mockup-health]")?.textContent).toContain(
      "dms.mockup.health.count 2",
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
