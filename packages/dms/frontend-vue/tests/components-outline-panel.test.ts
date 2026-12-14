// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, h, nextTick, ref, type App } from "vue";
import ComponentsOutline from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/ComponentsOutline";
import type { OutlineComposition } from "../layers/dms-ui/app/entries/utils/componentsOutline";
import en from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import {
  UButton,
  UDropdownMenu,
  UIcon,
  UInput,
} from "./helpers/mockup-runtime";
import { MOCKUP_UI_STUBS } from "./helpers/mockup-ui-stubs";
import { buildCanvasCards } from "../layers/dms-ui/app/entries/utils/designComposition";
import { CANVAS_BLOCKS, MODULE_COMPONENTS } from "./helpers/component-blocks";

const CARDS = buildCanvasCards(CANVAS_BLOCKS, MODULE_COMPONENTS);

const SECTIONS_KEY = "dms-components-outline-sections";
const WIDTH_KEY = "dms-components-outline-width";

const row = (
  label: string,
  used: number,
  isInvalid = false,
): OutlineComposition => ({
  id: `composition:${label}`,
  label,
  used,
  isInvalid,
});

const KPI = [
  "aov",
  "churn",
  "conversion",
  "margin",
  "orders",
  "returns",
  "revenue",
  "sla",
  "visits",
].map((name, at) => row(`kpi-${name}-tile`, at));
const COMPOSITIONS = [
  ...KPI,
  row("order-status-strip", 5),
  row("order-refund-callout", 0),
  row("legacy-hero", 0, true),
];

let app: App | undefined;
let host: HTMLElement | undefined;

async function mount(
  selected?: string,
  onSelect = vi.fn(),
  onFocus = vi.fn(),
  module?: string,
  onModule = vi.fn(),
): Promise<HTMLElement> {
  app?.unmount();
  host?.remove();
  const root = document.createElement("div");
  host = root;
  document.body.append(root);
  app = createApp({
    render: () =>
      h(ComponentsOutline, {
        cards: CARDS,
        module,
        "onUpdate:module": onModule,
        compositions: COMPOSITIONS,
        selected,
        onSelect,
        onFocus,
      }),
  });
  app.component("UButton", UButton);
  app.component("UDropdownMenu", UDropdownMenu);
  app.component("UIcon", UIcon);
  app.component("UInput", UInput);
  app.component("UTooltip", MOCKUP_UI_STUBS.UTooltip);
  app.mount(root);
  await nextTick();
  await nextTick();
  return root;
}

const items = (root: HTMLElement) =>
  [...root.querySelectorAll("[data-dms-outline-item]")].map((item) =>
    item.getAttribute("data-dms-outline-item"),
  );

const find = (root: HTMLElement, selector: string): HTMLElement => {
  const found = root.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`nothing matches ${selector}`);
  return found;
};

async function type(root: HTMLElement, text: string): Promise<void> {
  const search = find(root, "input[data-dms-outline-search]");
  if (!(search instanceof HTMLInputElement)) throw new Error("no search");
  search.value = text;
  search.dispatchEvent(new Event("input"));
  await nextTick();
}

const press = async (key: string) => {
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true }),
  );
  await nextTick();
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("useI18n", () => ({
    t: (key: string, values?: Record<string, string | number>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
  }));
  vi.stubGlobal("useDmsState", (_key: string, init: () => string) =>
    ref(init()),
  );
  vi.stubGlobal("useDmsCookie", () => ref("other"));
  vi.stubGlobal("isDmsHydrating", () => false);
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host?.remove();
  vi.unstubAllGlobals();
});

describe("the outline's filter", () => {
  it("sits in a menu beside the search with each filter's count and the sorts, and once one is chosen shows it as a chip that removes it (fails when the filters wrap under the search as a row of chips)", async () => {
    const root = await mount();
    expect(root.querySelectorAll("[data-dms-outline-chip]")).toHaveLength(0);
    const menu = [...root.querySelectorAll("[data-dms-outline-filter-item]")];
    expect(
      menu.map((item) => item.getAttribute("data-dms-outline-filter-item")),
    ).toEqual([
      "all",
      "used",
      "unused",
      "invalid",
      "module:saas",
      "module:mailing",
      "name",
      "usage",
    ]);
    expect(root.querySelector("[data-dms-outline-active-filter]")).toBe(null);

    find(root, '[data-dms-outline-filter-item="invalid"]').click();
    await nextTick();
    expect(items(root).filter((id) => id?.startsWith("composition:"))).toEqual([
      "composition:legacy-hero",
    ]);
    const chip = find(root, "[data-dms-outline-active-filter]");
    expect(chip.textContent).toContain("outline_chip_invalid");
    expect(chip.textContent).toContain("1");

    chip.click();
    await nextTick();
    expect(root.querySelector("[data-dms-outline-active-filter]")).toBe(null);
    expect(items(root)).toContain("composition:order-status-strip");
  });

  it("lists one module's components alone once its filter is on, names it in a chip, and switches to another module from the menu (fails when the filter shows other cards, or none)", async () => {
    const onModule = vi.fn();
    const root = await mount(undefined, vi.fn(), vi.fn(), "saas", onModule);

    expect(items(root)).toEqual(["component:SeatQuotaBanner"]);
    expect(
      find(root, "[data-dms-outline-active-module]").textContent,
    ).toContain("SaaS");
    find(root, '[data-dms-outline-filter-item="module:mailing"]').click();
    await nextTick();
    expect(onModule).toHaveBeenCalledWith("mailing");
    find(root, "[data-dms-outline-active-module]").click();
    await nextTick();
    expect(onModule).toHaveBeenLastCalledWith(undefined);
  });

  it("sorts the rows of each group by usage once asked, the most used first (fails when the sort is ignored)", async () => {
    const root = await mount();
    find(root, '[data-dms-outline-group="order"]');
    find(root, '[data-dms-outline-filter-item="usage"]').click();
    await nextTick();
    expect(
      items(root).filter((id) => id?.startsWith("composition:order-")),
    ).toEqual([
      "composition:order-status-strip",
      "composition:order-refund-callout",
    ]);
  });
});

describe("the outline's rows", () => {
  it("draw the registry icon of a card, the layers icon of a composition, the whole name as a tooltip, a count, an unused count apart and a warning for a broken one (fails when a row is a bare name)", async () => {
    const root = await mount();
    const button = find(root, '[data-dms-outline-item="buttons"]');
    expect(button.querySelector("[name]")?.getAttribute("name")).toMatch(
      /^i-ph-/,
    );
    expect(button.getAttribute("title")).toBe(button.textContent?.trim());

    const used = find(
      root,
      '[data-dms-outline-item="composition:order-status-strip"]',
    );
    expect(used.querySelector("[name]")?.getAttribute("name")).toBe(
      "i-ph-stack",
    );
    expect(used.getAttribute("title")).toBe("order-status-strip");
    expect(
      used.querySelector("[data-dms-outline-count]")?.textContent?.trim(),
    ).toBe("5");
    expect(
      used
        .querySelector("[data-dms-outline-count]")
        ?.hasAttribute("data-unused"),
    ).toBe(false);

    const unused = find(
      root,
      '[data-dms-outline-item="composition:order-refund-callout"]',
    );
    expect(
      unused
        .querySelector("[data-dms-outline-count]")
        ?.hasAttribute("data-unused"),
    ).toBe(true);

    const broken = find(
      root,
      '[data-dms-outline-item="composition:legacy-hero"]',
    );
    expect(broken.querySelector("[name]")?.getAttribute("name")).toBe(
      "i-ph-warning-circle",
    );
    expect(broken.querySelector("[data-dms-outline-count]")).toBe(null);
  });

  it("highlight the part of each name the search matches, and say there is no match with a way to clear the search (fails when a search leaves an empty panel)", async () => {
    const root = await mount();
    await type(root, "STRIP");
    const strip = find(
      root,
      '[data-dms-outline-item="composition:order-status-strip"]',
    );
    expect(strip.querySelector("mark")?.textContent).toBe("strip");
    expect(strip.querySelector("[data-dms-outline-name]")?.textContent).toBe(
      "order-status-strip",
    );

    await type(root, "zzz");
    const empty = find(root, "[data-dms-outline-empty]");
    expect(empty.textContent).toContain("zzz");
    find(empty, "[data-dms-outline-clear]").click();
    await nextTick();
    expect(root.querySelector("[data-dms-outline-empty]")).toBe(null);
    expect(items(root)).toContain("composition:order-status-strip");
  });
});

describe("the outline's sections and groups", () => {
  it("fold a level from its header and remember it in this browser, and fold a group of more than eight compositions at first (fails when a long group floods the panel or a fold is forgotten)", async () => {
    let root = await mount();
    expect(
      find(root, '[data-dms-outline-group="kpi"]').getAttribute(
        "aria-expanded",
      ),
    ).toBe("false");
    expect(items(root)).not.toContain("composition:kpi-sla-tile");
    expect(
      find(root, '[data-dms-outline-group="order"]').getAttribute(
        "aria-expanded",
      ),
    ).toBe("true");

    find(root, '[data-dms-outline-section="atom"]').click();
    await nextTick();
    expect(items(root)).not.toContain("buttons");
    expect(localStorage.getItem(SECTIONS_KEY)).toBe('["atom"]');

    root = await mount();
    expect(
      find(root, '[data-dms-outline-section="atom"]').getAttribute(
        "aria-expanded",
      ),
    ).toBe("false");
    expect(items(root)).not.toContain("buttons");
  });

  it("are walked as a tree: the arrows move down and up, Right opens a group, Left climbs to it and closes it (fails when the keyboard cannot reach a folded composition)", async () => {
    const onSelect = vi.fn();
    const root = await mount(undefined, onSelect);
    find(root, '[data-dms-outline-group="kpi"]').focus();
    await press("ArrowRight");
    expect(
      find(root, '[data-dms-outline-group="kpi"]').getAttribute(
        "aria-expanded",
      ),
    ).toBe("true");
    await press("ArrowRight");
    expect(document.activeElement?.getAttribute("data-dms-outline-item")).toBe(
      "composition:kpi-aov-tile",
    );
    await press("ArrowDown");
    expect(document.activeElement?.getAttribute("data-dms-outline-item")).toBe(
      "composition:kpi-churn-tile",
    );
    await press("ArrowLeft");
    expect(document.activeElement?.getAttribute("data-dms-outline-group")).toBe(
      "kpi",
    );
    await press("ArrowLeft");
    expect(
      find(root, '[data-dms-outline-group="kpi"]').getAttribute(
        "aria-expanded",
      ),
    ).toBe("false");

    find(
      root,
      '[data-dms-outline-item="composition:order-status-strip"]',
    ).click();
    expect(onSelect).toHaveBeenCalledWith("composition:order-status-strip");
  });

  it("keeps one tab stop, the selected row or else the first, and moves it with the arrows; the tree itself takes no tab, so Shift+Tab leaves it (fails when the tree bounces the focus back to a row)", async () => {
    const root = await mount("composition:order-status-strip");
    const tree = find(root, '[role="tree"]');
    expect(tree.hasAttribute("tabindex")).toBe(false);
    const stops = (within: HTMLElement) =>
      [...within.querySelectorAll('[role="tree"] [tabindex="0"]')].map(
        (element) =>
          element.getAttribute("data-dms-outline-item") ??
          element.getAttribute("data-dms-outline-group") ??
          element.getAttribute("data-dms-outline-section"),
      );
    expect(stops(root)).toEqual(["composition:order-status-strip"]);

    find(
      root,
      '[data-dms-outline-item="composition:order-status-strip"]',
    ).focus();
    await press("ArrowDown");
    await nextTick();
    expect(stops(root)).toEqual(["*other"]);

    expect(stops(await mount())).toEqual(["atom"]);
  });
});

describe("the outline under a search", () => {
  it("drops the sections the search leaves empty, so the keyboard enters on the first row shown (fails when a hidden header takes the focus and the arrows stall)", async () => {
    const root = await mount();
    await type(root, "strip");
    expect(root.querySelector('[data-dms-outline-section="atom"]')).toBe(null);
    find(root, '[role="tree"] [tabindex="0"]').focus();
    expect(
      document.activeElement?.getAttribute("data-dms-outline-section"),
    ).toBe("compositions");
    await press("ArrowDown");
    expect(document.activeElement?.getAttribute("data-dms-outline-group")).toBe(
      "order",
    );
  });
});

describe("the outline's width", () => {
  it("is resized from its edge by the arrows between 220 and 360 pixels and remembered in this browser (fails when the width resets or leaves its bounds)", async () => {
    let root = await mount();
    const panel = () => find(root, "[data-dms-drawer-body]");
    expect(panel().style.width).toBe("256px");
    const edge = find(root, "[data-dms-drawer-resize]");
    edge.focus();
    for (let step = 0; step < 10; step += 1) await press("ArrowRight");
    expect(panel().style.width).toBe("360px");
    expect(localStorage.getItem(WIDTH_KEY)).toBe("360");

    root = await mount();
    expect(panel().style.width).toBe("360px");
    find(root, "[data-dms-drawer-resize]").focus();
    for (let step = 0; step < 20; step += 1) await press("ArrowLeft");
    expect(panel().style.width).toBe("220px");
  });
});

describe("the outline as a tree (verifier v3)", () => {
  it("climbs on Left from a folded group to its section, and from a group a search holds open (fails when Left stays on the group)", async () => {
    let root = await mount();
    find(root, '[data-dms-outline-group="kpi"]').focus();
    await press("ArrowLeft");
    expect(
      document.activeElement?.getAttribute("data-dms-outline-section"),
    ).toBe("compositions");

    root = await mount();
    await type(root, "tile");
    find(root, '[data-dms-outline-group="kpi"]').focus();
    await press("ArrowLeft");
    expect(
      document.activeElement?.getAttribute("data-dms-outline-section"),
    ).toBe("compositions");
    expect(
      find(root, '[data-dms-outline-group="kpi"]').getAttribute(
        "aria-expanded",
      ),
    ).toBe("true");
  });

  it("gives each row its level: sections 1, registry rows and groups 2, compositions 3, the sections themselves out of the tree's roles (fails when the headers read as buttons a level off)", async () => {
    const root = await mount();
    expect(
      [...root.querySelectorAll('[role="tree"] section')].every(
        (section) => section.getAttribute("role") === "none",
      ),
    ).toBe(true);
    const level = (selector: string) =>
      find(root, selector).getAttribute("aria-level");
    expect(level('[data-dms-outline-section="atom"]')).toBe("1");
    expect(level('[data-dms-outline-section="compositions"]')).toBe("1");
    expect(level('[data-dms-outline-item="buttons"]')).toBe("2");
    expect(level('[data-dms-outline-group="order"]')).toBe("2");
    expect(
      level('[data-dms-outline-item="composition:order-status-strip"]'),
    ).toBe("3");
  });

  it("puts the focus back in the search after Clear (fails when the focus drops on the page)", async () => {
    const root = await mount();
    await type(root, "zzz");
    find(root, "[data-dms-outline-clear]").click();
    await nextTick();
    await nextTick();
    expect(
      document.activeElement?.hasAttribute("data-dms-outline-search"),
    ).toBe(true);
  });

  it("keeps no fold the search hides: a section clicked while a search holds it open stays open and nothing is saved (fails when a fold is saved unseen)", async () => {
    const root = await mount();
    await type(root, "button");
    find(root, '[data-dms-outline-section="atom"]').click();
    await nextTick();
    expect(localStorage.getItem(SECTIONS_KEY)).toBe(null);
    await type(root, "");
    expect(
      find(root, '[data-dms-outline-section="atom"]').getAttribute(
        "aria-expanded",
      ),
    ).toBe("true");
  });

  it("ends a drag of its edge on pointercancel (fails when a cancelled drag keeps resizing)", async () => {
    const root = await mount();
    const edge = find(root, "[data-dms-drawer-resize]");
    const at = (type: string, clientX: number) =>
      edge.dispatchEvent(new MouseEvent(type, { clientX, bubbles: true }));
    at("pointerdown", 100);
    at("pointermove", 140);
    await nextTick();
    expect(find(root, "[data-dms-drawer-body]").style.width).toBe("296px");
    at("pointercancel", 140);
    at("pointermove", 200);
    await nextTick();
    expect(find(root, "[data-dms-drawer-body]").style.width).toBe("296px");
    expect(localStorage.getItem(WIDTH_KEY)).toBe("296");
  });

  it("filters compositions only: with a filter on, the registry's levels leave the list, and the menu titles its filters Compositions (fails when Used still lists every atom)", async () => {
    const root = await mount();
    expect(
      root.querySelector(
        '[data-menu-label="dms.mockup.design_system.outline_compositions"]',
      ),
    ).not.toBe(null);
    find(root, '[data-dms-outline-filter-item="used"]').click();
    await nextTick();
    expect(root.querySelector('[data-dms-outline-section="atom"]')).toBe(null);
    expect(root.querySelector('[data-dms-outline-section="organism"]')).toBe(
      null,
    );
    expect(
      root.querySelector('[data-dms-outline-section="compositions"]'),
    ).not.toBe(null);
  });

  it("asks Focus for a row on a double click, a card's or a composition's (fails when the double click only selects)", async () => {
    const onFocus = vi.fn();
    const root = await mount(undefined, vi.fn(), onFocus);
    find(root, '[data-dms-outline-item="buttons"]').dispatchEvent(
      new MouseEvent("dblclick", { bubbles: true }),
    );
    find(
      root,
      '[data-dms-outline-item="composition:order-status-strip"]',
    ).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(onFocus.mock.calls).toEqual([
      ["buttons"],
      ["composition:order-status-strip"],
    ]);
  });

  it("says Search in its field, short enough for its narrowest width (fails when the placeholder is cut)", () => {
    expect(en.dms.mockup.design_system.outline_search).toBe("Search");
  });
});
