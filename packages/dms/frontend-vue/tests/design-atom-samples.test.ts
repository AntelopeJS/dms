// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  h,
  nextTick,
  ref,
  type App,
  type FunctionalComponent,
} from "vue";
import AtomVariants from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/AtomVariants";
import DesignAtomSample from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/DesignAtomSample";
import {
  REGISTRY_FAMILIES,
  type RegistryFamily,
  type RegistryVariant,
} from "../layers/dms-ui/app/entries/utils/designRegistry";
import { tunerTarget } from "../layers/dms-ui/app/entries/utils/designTuner";
import { defined } from "./helpers/defined";
import { UButton, UIcon } from "./helpers/mockup-runtime";

const family = (id: RegistryFamily["id"]): RegistryFamily =>
  defined(REGISTRY_FAMILIES.find((entry) => entry.id === id));

const UBadge: FunctionalComponent = (_props, { attrs }) => h("span", attrs);
const DmsStatusPill: FunctionalComponent = (_props, { attrs }) =>
  h("span", { "data-status": "", ...attrs });

const UTabs: FunctionalComponent = (_props, { attrs }) =>
  h("div", { "data-utabs": "", ...attrs });
const DmsSegmentedControl: FunctionalComponent<{ items?: unknown[] }> = (
  props,
  { attrs },
) =>
  h("div", {
    "data-segmented": "",
    items: JSON.stringify(props.items),
    ...attrs,
  });
DmsSegmentedControl.props = ["items"];
const DmsCardPanel: FunctionalComponent = (_props, { attrs, slots }) =>
  h("section", { "data-card": "", ...attrs }, [
    slots.default?.(),
    h("div", { "data-actions": "" }, slots.actions?.()),
    h("footer", slots.footer?.()),
  ]);
const DmsGridTable: FunctionalComponent = (_props, { slots }) =>
  h("table", { "data-grid": "" }, [
    h("thead", slots.thead?.()),
    h("tbody", slots.tbody?.()),
  ]);
const DmsEmptyState: FunctionalComponent = () => h("p", { "data-empty": "" });
const USkeleton: FunctionalComponent = () => h("i", { "data-skeleton": "" });
const DmsIconWell: FunctionalComponent<{ size?: string }> = (
  props,
  { attrs },
) => h("span", { "data-icon-well": props.size, ...attrs });
DmsIconWell.props = ["size"];
const UInput: FunctionalComponent = (_props, { attrs }) =>
  h("input", { "data-input": "", ...attrs });

let app: App | undefined;
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    te: () => true,
    locale: ref("en-GB"),
  }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host?.remove();
  vi.unstubAllGlobals();
});

async function mount(render: () => ReturnType<typeof h>): Promise<void> {
  host = document.createElement("div");
  document.body.append(host);
  app = createApp({ render });
  app.component("UButton", UButton);
  app.component("UBadge", UBadge);
  app.component("UIcon", UIcon);
  app.component("DmsStatusPill", DmsStatusPill);
  app.component("UTabs", UTabs);
  app.component("DmsSegmentedControl", DmsSegmentedControl);
  app.component("DmsCardPanel", DmsCardPanel);
  app.component("DmsGridTable", DmsGridTable);
  app.component("DmsEmptyState", DmsEmptyState);
  app.component("USkeleton", USkeleton);
  app.component("DmsIconWell", DmsIconWell);
  app.component("UInput", UInput);
  app.mount(host);
  await nextTick();
}

const sample = (atom: RegistryVariant["atom"], variant: string) =>
  h(DesignAtomSample, { sample: { atom, variant } });

describe("the atom cards' variants", () => {
  it("list the subtle and link buttons, an icon-only row and a size row, and the size row spans the states (fails when a variant the card draws is missing)", () => {
    const keys = family("buttons").variants.map((entry) => entry.variant);

    expect(keys).toEqual(
      expect.arrayContaining([
        "primary-subtle",
        "neutral-link",
        "primary-default-icon",
        "primary-default-sizes",
      ]),
    );
    expect(family("buttons").spanning).toEqual([
      "button:primary-default-sizes",
    ]);
  });

  it("list the soft and subtle badges and an icon row, and the info, live, outline and text statuses (fails when a badge or a status variant is missing)", () => {
    expect(family("badges").variants.map((entry) => entry.variant)).toEqual(
      expect.arrayContaining([
        "primary-soft",
        "neutral-subtle",
        "primary-default-icon",
      ]),
    );
    expect(family("statuses").variants.map((entry) => entry.variant)).toEqual(
      expect.arrayContaining([
        "info",
        "success-live",
        "warning-outline",
        "neutral-text",
      ]),
    );
  });

  it("keep the ids the mockup counts for a button, a badge and a status (fails when a counted id is renamed)", () => {
    const has = (id: RegistryFamily["id"], variant: string) =>
      family(id).variants.some((entry) => entry.variant === variant);

    expect(has("buttons", "neutral-ghost")).toBe(true);
    expect(has("badges", "success-solid")).toBe(true);
    expect(has("statuses", "success")).toBe(true);
  });

  it("tune a status on its tone, however its look is named (fails when a live-dot status is tuned as a role of its own)", () => {
    expect(tunerTarget("status", "success-live", {}).role).toBe("success");
    expect(tunerTarget("status", "success", {}).role).toBe("success");
  });
});

describe("an atom sample", () => {
  it("draws the link button as a link, not the default fill (fails when the link fill is not one the sample knows)", async () => {
    await mount(() => sample("button", "neutral-link"));

    expect(host.querySelector("button")?.getAttribute("variant")).toBe("link");
  });

  it("draws the icon-only button with no label and a name for the screen reader (fails when the icon row draws a labelled button)", async () => {
    await mount(() => sample("button", "primary-default-icon"));

    const button = defined(host.querySelector("button"));
    expect(button.hasAttribute("label")).toBe(false);
    expect(button.getAttribute("aria-label")).toBe(
      "dms.mockup.design_system.sample_button_neutral",
    );
  });

  it("draws the size row as one button per size, in order (fails when it draws a single size)", async () => {
    await mount(() => sample("button", "primary-default-sizes"));

    expect(
      [...host.querySelectorAll("button")].map((button) =>
        button.getAttribute("size"),
      ),
    ).toEqual(["xs", "sm", "md", "lg", "xl"]);
  });

  it("draws the badge icon row with an icon and the others without (fails when every badge has an icon, or none)", async () => {
    await mount(() =>
      h("div", [
        sample("badge", "primary-default-icon"),
        sample("badge", "primary-soft"),
      ]),
    );

    const [withIcon, without] = [...host.querySelectorAll("span")];
    expect(withIcon?.getAttribute("icon")).toBeTruthy();
    expect(without?.hasAttribute("icon")).toBe(false);
  });

  it.each([
    ["info", "info", "static", null],
    ["success-live", "success", "live", null],
    ["warning-outline", "warning", "static", "outline"],
    ["neutral-text", "neutral", "static", "text"],
  ])(
    "draws the %s status as tone %s with a %s dot and look %s (fails when the tone is read from the whole id, or the look is dropped)",
    async (variant, tone, dot, look) => {
      await mount(() => sample("status", variant));

      const pill = defined(host.querySelector("[data-status]"));
      expect(pill.getAttribute("tone")).toBe(tone);
      expect(pill.getAttribute("dot")).toBe(dot);
      expect(pill.getAttribute("variant")).toBe(look);
    },
  );
});

describe("a row that spans the states", () => {
  it("draws its sample once, across every state column, and selects at rest (fails when the size row repeats once per state)", async () => {
    const picks: string[] = [];
    await mount(() =>
      h(AtomVariants, {
        family: family("buttons"),
        selected: undefined,
        focused: undefined,
        onPick: (variant: RegistryVariant, state: string) =>
          picks.push(`${variant.variant}:${state}`),
      }),
    );

    const row = defined(
      host.querySelector(
        "[data-dms-workshop-row='button:primary-default-sizes']",
      ),
    );
    const cells = row.querySelectorAll("[data-dms-workshop-sample]");
    expect(cells).toHaveLength(1);
    expect(cells[0]?.classList.contains("col-end-[-1]")).toBe(true);
    defined(
      row.querySelector<HTMLElement>("[data-dms-workshop-sample]"),
    ).click();
    expect(picks).toEqual(["primary-default-sizes:rest"]);
    expect(
      host.querySelectorAll(
        "[data-dms-workshop-row='button:neutral-link'] [data-dms-workshop-sample]",
      ),
    ).toHaveLength(family("buttons").states.length);
  });
});

describe("the tab, segmented, card and table samples", () => {
  it("list a table's tab strip and an icon-and-count tab row, a mono and an icon-and-count segmented row, a selected card and the empty and loading tables (fails when a row is missing)", () => {
    const keys = (id: RegistryFamily["id"]) =>
      family(id).variants.map((entry) => entry.variant);

    expect(keys("tabs")).toEqual(["table", "icons"]);
    expect(keys("segmented")).toEqual(["default", "mono", "icons"]);
    expect(keys("cards")).toEqual(["default", "elevated", "selected"]);
    expect(keys("tables")).toEqual(["default", "empty", "loading"]);
  });

  it("draws the table tabs with TableTabs and their counts, and the icon row with UTabs (fails when the table variant draws UTabs)", async () => {
    await mount(() =>
      h("div", [sample("tabs", "table"), sample("tabs", "icons")]),
    );

    const strip = defined(host.querySelector("nav"));
    expect(strip.textContent).toContain("128");
    expect(strip.textContent).toContain("96");
    expect(host.querySelectorAll("[data-utabs]")).toHaveLength(1);
  });

  it("draws the mono segmented row in the mono variant and the icon row with an icon and a count per item (fails when the variants draw the default period control)", async () => {
    await mount(() =>
      h("div", [
        sample("segmented", "default"),
        sample("segmented", "mono"),
        sample("segmented", "icons"),
      ]),
    );

    const [plain, mono, icons] = [...host.querySelectorAll("[data-segmented]")];
    expect(plain?.getAttribute("variant")).toBe("default");
    expect(mono?.getAttribute("variant")).toBe("mono");
    expect(icons?.getAttribute("items")).toContain('"icon":"i-ph-list"');
    expect(icons?.getAttribute("items")).toContain('"count":12');
  });

  it("gives every card row a count, an action and a footer, and marks only the selected row selected (fails when a row lacks a slot or every card is selected)", async () => {
    await mount(() =>
      h("div", [
        sample("card", "default"),
        sample("card", "elevated"),
        sample("card", "selected"),
      ]),
    );

    const cards = [...host.querySelectorAll("[data-card]")];
    expect(cards.map((card) => card.getAttribute("selected"))).toEqual([
      "false",
      "false",
      "true",
    ]);
    expect(cards.map((card) => card.getAttribute("variant"))).toEqual([
      "default",
      "elevated",
      "default",
    ]);
    for (const card of cards) {
      expect(card.getAttribute("count")).toBe("14");
      expect(card.querySelector("[data-actions] button")).not.toBeNull();
      expect(card.querySelector("footer")?.textContent).toBeTruthy();
    }
  });

  it("draws the table on the DMS grid with a translated header for each column, a sorted column and a selected row (fails when it draws Nuxt UI's table or the raw keys)", async () => {
    await mount(() => sample("table", "default"));

    const grid = defined(host.querySelector("[data-grid]"));
    expect(
      [...grid.querySelectorAll("th")].map((cell) => cell.textContent?.trim()),
    ).toEqual([
      "dms.mockup.design_system.sample_col_client",
      "dms.mockup.design_system.sample_col_status",
      "dms.mockup.design_system.sample_col_total",
    ]);
    expect(grid.querySelectorAll("th[aria-sort]")).toHaveLength(1);
    expect(grid.querySelectorAll("tr[data-selected]")).toHaveLength(1);
  });

  it("draws the empty table as an empty body and the loading table as skeleton rows, neither with data rows (fails when either draws the rows of the default)", async () => {
    await mount(() =>
      h("div", [sample("table", "empty"), sample("table", "loading")]),
    );

    const [empty, loading] = [...host.querySelectorAll("[data-grid]")];
    expect(empty?.querySelector("[data-empty]")).not.toBeNull();
    expect(empty?.querySelectorAll("tr[data-selected]")).toHaveLength(0);
    expect(loading?.querySelectorAll("[data-skeleton]").length).toBeGreaterThan(
      0,
    );
    expect(loading?.querySelector("[data-empty]")).toBeNull();
  });

  it("gives a sample too wide for a tile a row of its own across the card: the tables, the tabs, the segmented controls and the cards, whose action would wrap in a tile (fails when one is a narrow tile beside another)", () => {
    const spanning = (id: RegistryFamily["id"]) => family(id).spanning;
    const keys = (id: RegistryFamily["id"], atom: string) =>
      family(id).variants.map((entry) => `${atom}:${entry.variant}`);

    expect(spanning("tables")).toEqual(keys("tables", "table"));
    expect(spanning("tabs")).toEqual(keys("tabs", "tabs"));
    expect(spanning("segmented")).toEqual(keys("segmented", "segmented"));
    expect(spanning("cards")).toEqual(keys("cards", "card"));
  });

  it("takes the whole row of a card of figures for a spanning variant only (fails when every figure spans, or none)", async () => {
    await mount(() =>
      h(AtomVariants, {
        family: { ...family("badges"), spanning: ["badge:primary-soft"] },
        selected: undefined,
        focused: undefined,
      }),
    );

    const spans = (key: string) =>
      defined(
        host.querySelector(`[data-dms-design-variant="${key}"]`),
      ).classList.contains("col-span-full");
    expect(spans("badge:primary-soft")).toBe(true);
    expect(spans("badge:primary-default")).toBe(false);
  });
});

describe("the sidebar and nav cards", () => {
  it("draw one panel of the sidebar atom and one menu item of each place, so a tuned choice is seen where it lands (fails when the nav card lacks its list or its bar)", () => {
    expect(family("sidebar").variants).toEqual([
      { atom: "sidebar", variant: "default" },
    ]);
    expect(family("nav").variants.map((entry) => entry.variant)).toEqual([
      "list",
      "bar",
    ]);
    expect(family("sidebar").spanning).toEqual(["sidebar:default"]);
    expect(family("nav").spanning).toEqual(["nav:list", "nav:bar"]);
  });

  it("draws the sidebar in the dms-sidebar class with three rows, the active one reading the nav's active variables (fails when a second row is current, or the active row names its own colour instead of the variables the style of the active item sets)", async () => {
    await mount(() => sample("sidebar", "default"));

    const panel = defined(host.querySelector(".dms-sidebar"));
    expect(
      panel.querySelectorAll("[data-dms-sidebar-sample-row]"),
    ).toHaveLength(3);
    expect(panel.querySelectorAll("[aria-current]")).toHaveLength(1);
    const active = defined(panel.querySelector("[aria-current]"));
    expect(active.className).toContain("bg-(--dms-nav-active-bg)");
    expect(active.className).toContain("text-(--dms-nav-active-text)");
    expect(active.className).toContain("ring-(--dms-nav-active-border)");
  });

  it("draws the nav as a list on the page's active variables and a bar on the bar's, one item active in each (fails when the bar reads the list's variables or either has two active items)", async () => {
    await mount(() => h("div", [sample("nav", "list"), sample("nav", "bar")]));

    const list = defined(host.querySelector('[data-dms-nav-sample="list"]'));
    const bar = defined(host.querySelector('[data-dms-nav-sample="bar"]'));
    expect(list.querySelectorAll("[aria-current]")).toHaveLength(1);
    expect(bar.querySelectorAll("[aria-current]")).toHaveLength(1);
    expect(defined(list.querySelector("[aria-current]")).className).toContain(
      "bg-(--dms-nav-active-bg)",
    );
    const barActive = defined(bar.querySelector("[aria-current]")).className;
    expect(barActive).toContain("bg-(--dms-nav-bar-active-bg)");
    expect(barActive).toContain("border-(--dms-nav-bar-active-underline)");
    expect(barActive).not.toContain("--dms-nav-active-");
  });
});

describe("the icon well and surface cards", () => {
  it("draw one sample each, across the row, since each shows what one setting reaches (fails when a card lacks its family or draws a tile beside another)", () => {
    expect(family("iconWell").variants).toEqual([
      { atom: "iconWell", variant: "default" },
    ]);
    expect(family("surface").variants).toEqual([
      { atom: "surface", variant: "default" },
    ]);
    expect(family("iconWell").spanning).toEqual(["iconWell:default"]);
    expect(family("surface").spanning).toEqual(["surface:default"]);
  });

  it("draws a large well, a small well and a rank tile on the small radius, so the corners setting reaches both sizes and the tile (fails when the tile keeps a step of the radius scale or a well is missing)", async () => {
    await mount(() => sample("iconWell", "default"));

    const wells = [...host.querySelectorAll("[data-icon-well]")];
    expect(wells.map((well) => well.getAttribute("data-icon-well"))).toEqual([
      "xl",
      "sm",
    ]);
    const rank = defined(
      host.querySelector("[data-dms-icon-well-sample-rank]"),
    );
    expect(rank.className).toContain("rounded-(--dms-icon-well-radius-sm)");
    expect(rank.className).not.toMatch(/(?:^|\s)rounded-(?:md|lg)(?:\s|$)/);
  });

  it("draws a card, an outline and a solid button, an input and a pill tab, so the border and each shadow lands on something (fails when the sample lacks the control a shadow reads)", async () => {
    await mount(() => sample("surface", "default"));

    const surface = defined(host.querySelector("[data-dms-surface-sample]"));
    expect(surface.querySelectorAll("[data-card]")).toHaveLength(1);
    expect(
      [...surface.querySelectorAll("button")].map((button) => [
        button.getAttribute("color"),
        button.getAttribute("variant"),
      ]),
    ).toEqual([
      ["neutral", "outline"],
      ["primary", null],
    ]);
    expect(surface.querySelectorAll("[data-input]")).toHaveLength(1);
    expect(
      defined(surface.querySelector("[data-utabs]")).getAttribute("variant"),
    ).toBe("pill");
    expect(surface.hasAttribute("inert")).toBe(true);
  });
});

describe("the chart card", () => {
  const DmsChartBlock: FunctionalComponent<{
    type?: string;
    staticDataset?: unknown[];
  }> = (props, { attrs }) =>
    h("div", {
      "data-chart": props.type,
      "data-series": props.staticDataset?.length,
      "data-extra-props": Object.keys(attrs).join(" "),
      "data-dms-chart-sample-part": attrs["data-dms-chart-sample-part"],
    });
  DmsChartBlock.props = ["type", "staticDataset"];
  const DmsSparklineChart: FunctionalComponent = () =>
    h("svg", { "data-sparkline": "" });
  const DmsMeterBar: FunctionalComponent<{ legend?: boolean }> = (
    props,
    { attrs },
  ) =>
    h("div", {
      "data-meter": props.legend ? "legend" : "",
      "data-dms-chart-sample-part": attrs["data-dms-chart-sample-part"],
    });
  DmsMeterBar.props = { legend: Boolean };

  async function mountChart(): Promise<void> {
    host = document.createElement("div");
    document.body.append(host);
    app = createApp({ render: () => sample("chart", "default") });
    app.component("DmsChartBlock", DmsChartBlock);
    app.component("DmsSparklineChart", DmsSparklineChart);
    app.component("DmsMeterBar", DmsMeterBar);
    app.mount(host);
    await nextTick();
  }

  const part = (name: string) =>
    defined(host.querySelector(`[data-dms-chart-sample-part="${name}"]`));

  it("is one card that spans every state column, tuned as a whole atom (fails when the chart card is split in variants a scope cannot reach)", () => {
    expect(family("charts").variants).toEqual([
      { atom: "chart", variant: "default" },
    ]);
    expect(family("charts").spanning).toEqual(["chart:default"]);
    expect(family("charts").states).toEqual(["rest"]);
  });

  it("draws what the choices style: a two-series column chart, a donut of three slices, a sparkline and a meter with its legend (fails when a part is missing, so a choice has nowhere to show)", async () => {
    await mountChart();

    expect(part("column").getAttribute("data-chart")).toBe("column");
    expect(part("column").getAttribute("data-series")).toBe("2");
    expect(part("donut").getAttribute("data-chart")).toBe("donut");
    expect(part("donut").getAttribute("data-series")).toBe("3");
    expect(part("sparkline").querySelector("[data-sparkline]")).not.toBeNull();
    expect(part("meter").getAttribute("data-meter")).toBe("legend");
  });

  it("styles the charts through the design system alone, with no prop that wins over it (fails when the sample pins a stroke width, a grid, rounded corners or an arc width)", async () => {
    await mountChart();

    const passed = [...host.querySelectorAll("[data-chart]")].flatMap((chart) =>
      (chart.getAttribute("data-extra-props") ?? "")
        .split(" ")
        .map((name) => name.replaceAll("-", "").toLowerCase()),
    );
    expect(passed).toEqual(expect.not.arrayContaining(["strokewidth"]));
    for (const name of ["showgrid", "roundedcorners", "arcwidth"])
      expect(passed).not.toContain(name);
  });
});
