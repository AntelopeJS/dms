// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockupRuntime, MountedViewer } from "./helpers/mockup-runtime";
import {
  openComponents as mountComponents,
  settle,
} from "./helpers/components-focus";
import { openSearch, pickInSearch } from "./helpers/mockup-search-pick";

let viewer: MountedViewer;
let runtime: MockupRuntime;
const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const findAll = (selector: string) => [
  ...viewer.host.querySelectorAll<HTMLElement>(selector),
];

async function press(
  target: string,
  key: string,
  init: KeyboardEventInit = {},
): Promise<void> {
  find(target)?.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, ...init }),
  );
  await settle();
}
const onCanvas = (key: string, init?: KeyboardEventInit) =>
  press("[data-dms-components-viewport]", key, init);
const inFocus = (key: string, init?: KeyboardEventInit) =>
  press("[data-dms-focus-stage]", key, init);

async function pressWhereFocused(key: string): Promise<void> {
  (document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true }),
  );
  await settle();
}

async function useButton(selector: string): Promise<void> {
  const button = find(selector);
  button?.focus();
  button?.click();
  await settle();
}

async function jump(text: string): Promise<void> {
  await pickInSearch(viewer.host, await openSearch(viewer.host), text);
}

const center = () =>
  find("[data-dms-focus-center]")?.dataset.dmsFocusCenter ?? null;
const column = (index: number) =>
  findAll(`[data-dms-focus-column="${index}"] [data-dms-focus-node]`).map(
    (node) => node.dataset.dmsFocusNode,
  );
const selectedCard = () =>
  find("[data-dms-component-card][data-selected]")?.dataset.dmsComponentCard ??
  null;

async function select(card: string): Promise<void> {
  find(`[data-dms-component-card="${card}"]`)?.click();
  await settle();
}

async function openComponents(query?: Record<string, string>) {
  ({ viewer, runtime } = await mountComponents(query));
}

beforeEach(async () => {
  await openComponents();
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("entering Focus", () => {
  it("opens on the selected card with Enter, its parts on the left and its users on the right, and keeps it in the URL (fails when Enter does nothing on an organism, or a reload loses Focus)", async () => {
    await select("block:TableView");
    await onCanvas("Enter");

    expect(center()).toBe("block:TableView");
    expect(column(-1)).toEqual([
      "block:SearchToolbar",
      "tabs",
      "tables",
      "statuses",
      "buttons",
    ]);
    expect(runtime.route.query.focus).toBe("block:TableView");
  });

  it("opens on a card with a double click, a composition included (fails when a double click only selects)", async () => {
    find('[data-dms-component-card="composition:tier-pill"]')?.dispatchEvent(
      new MouseEvent("dblclick", { bubbles: true }),
    );
    await settle();

    expect(center()).toBe("composition:tier-pill");
    expect(column(-1)).toEqual(["cards", "statuses"]);
    expect(column(1)).toEqual([]);
  });

  it("goes into an atom's card with Enter, and opens Focus on it with Enter from a cell (fails when Enter skips the cells of an atom)", async () => {
    await select("buttons");
    find("[data-dms-workshop-sample='button:neutral-outline:rest']")?.click();
    await settle();
    await onCanvas("Escape");
    await onCanvas("Enter");
    expect(find("[data-dms-focus-view]")).toBeNull();

    await onCanvas("Enter");
    expect(center()).toBe("buttons");
  });

  it("opens Focus with Enter from the sample button a click on a cell gave the keyboard to (fails when Enter presses the sample, which only picks its cell again)", async () => {
    const cell = "[data-dms-workshop-sample='button:neutral-outline:rest']";
    await useButton(`${cell} button`);
    find(`${cell} button`)?.focus();

    await pressWhereFocused("Enter");

    expect(center()).toBe("buttons");
  });

  it("leaves Focus on a pick in the search and gives the keyboard to the canvas, where Enter opens Focus on the card picked (fails when Focus keeps the card it was on, or the keyboard falls to the page)", async () => {
    await select("block:TableView");
    await onCanvas("Enter");
    expect(center()).toBe("block:TableView");

    await jump("Search toolbar");

    expect(find("[data-dms-focus-view]")).toBeNull();
    expect(selectedCard()).toBe("block:SearchToolbar");
    expect(document.activeElement).toBe(find("[data-dms-components-viewport]"));
    await pressWhereFocused("Enter");
    expect(center()).toBe("block:SearchToolbar");
  });

  it("restores Focus from the URL once the compositions are read (fails when a reload drops a composition in focus)", async () => {
    viewer.unmount();
    vi.unstubAllGlobals();
    await openComponents({
      name: "demo",
      page: "orders",
      focus: "composition:tier-pill",
    });

    expect(center()).toBe("composition:tier-pill");
    expect(selectedCard()).toBe("composition:tier-pill");
  });
});

describe("the keys in Focus", () => {
  beforeEach(async () => {
    await select("block:SearchToolbar");
    await onCanvas("Enter");
  });

  it("follows links with Left and Right, steps through the column with Down, comes back a step the way it went, and walks the path with Alt (fails when a key moves the camera in place of following a link)", async () => {
    await inFocus("ArrowLeft");
    expect(center()).toBe("inputs");
    await inFocus("ArrowDown");
    expect(center()).toBe("buttons");

    await inFocus("ArrowRight");
    expect(center()).toBe("block:SearchToolbar");
    await inFocus("ArrowRight");
    expect(center()).toBe("block:TableView");

    await inFocus("ArrowLeft", { altKey: true });
    expect(center()).toBe("block:SearchToolbar");
    await inFocus("ArrowRight", { altKey: true });
    expect(center()).toBe("block:TableView");
    expect(selectedCard()).toBe("block:TableView");
    expect(runtime.route.query.focus).toBe("block:TableView");
  });

  it("steps back along the path with Alt+Left and draws no round Back arrow over the stage (fails when the arrow is drawn again, or the path can no longer be walked back)", async () => {
    await inFocus("ArrowRight");
    expect(find("[data-dms-focus-back]")).toBeNull();
    await inFocus("ArrowLeft", { altKey: true });
    expect(center()).toBe("block:SearchToolbar");
    expect(find("[data-dms-focus-back]")).toBeNull();
  });

  it("has no bar over the stage: no trail, no forward arrow, no depth control (fails when the visited steps, the forward arrow or the depth choice are still drawn)", async () => {
    await inFocus("ArrowRight");
    await inFocus("ArrowLeft", { altKey: true });

    expect(find("[data-dms-focus-view] nav")).toBeNull();
    expect(find("[data-dms-focus-step]")).toBeNull();
    expect(find("[data-dms-focus-forward]")).toBeNull();
    expect(find("[data-dms-focus-depth]")).toBeNull();
  });

  it("returns to the Overview with Escape, the node it was on selected (fails when Escape leaves the URL in Focus)", async () => {
    await inFocus("ArrowRight");
    await inFocus("Escape");

    expect(find("[data-dms-focus-view]")).toBeNull();
    expect(selectedCard()).toBe("block:TableView");
    expect(runtime.route.query.focus).toBeUndefined();
  });

  it("shows every step each way with no control (fails when the view stops at the nearest step)", async () => {
    find('[data-dms-component-card="cards"]')?.dispatchEvent(
      new MouseEvent("dblclick", { bubbles: true }),
    );
    await settle();
    expect(column(1)).toEqual([
      "block:KpiCard",
      "block:Form",
      "block:ChartCard",
      "composition:tier-pill",
    ]);
    expect(column(2)).toEqual(["block:KpiRow"]);
    expect(column(3)).toEqual(["block:Dashboard"]);
    expect(column(4)).toEqual([]);
  });

  it("draws components only, no page and no other mockup in any column (fails when a page or a mockup is a node of Focus)", async () => {
    find('[data-dms-component-card="cards"]')?.dispatchEvent(
      new MouseEvent("dblclick", { bubbles: true }),
    );
    await settle();

    const nodes = [...viewer.host.querySelectorAll("[data-dms-focus-node]")];
    expect(nodes.length).toBeGreaterThan(1);
    for (const node of nodes) {
      expect(node.getAttribute("data-dms-focus-node")).not.toMatch(
        /^(page|mockup):/,
      );
    }
  });
});

describe("the keyboard after each action in Focus", () => {
  beforeEach(async () => {
    await select("block:TableView");
    await onCanvas("Enter");
  });

  it("follows a link with the arrows after a click on a node, which the re-render removes (fails when the keyboard falls to the page)", async () => {
    await useButton(
      '[data-dms-focus-column="-1"] [data-dms-focus-node="block:SearchToolbar"] [data-dms-component-card]',
    );
    expect(center()).toBe("block:SearchToolbar");
    await pressWhereFocused("ArrowLeft");
    expect(center()).toBe("inputs");
  });

  it("follows a link with the arrows after a pick in the search, with Enter on the canvas it hands the keyboard to (fails when the keyboard stays off the canvas after a pick)", async () => {
    await jump("KPI row");
    await pressWhereFocused("Enter");
    expect(center()).toBe("block:KpiRow");
    await pressWhereFocused("ArrowLeft");
    expect(center()).toBe("block:PeriodSelector");

    await inFocus("Escape");
    await jump("Table view");
    await pressWhereFocused("Enter");
    expect(center()).toBe("block:TableView");
    await pressWhereFocused("ArrowLeft");
    expect(center()).toBe("block:SearchToolbar");
  });

  describe("a mouse press on what cannot take the keyboard", () => {
    async function pressMouseOn(target: Element | null | undefined) {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      target?.dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
      );
      await settle();
    }

    it("passes the keyboard on to the stage when the browser gives it to the region, as a press on a greyed-out button does (fails when the arrows land on the region)", async () => {
      find("[data-dms-focus-view]")?.focus();
      await settle();
      expect(document.activeElement).toBe(find("[data-dms-focus-stage]"));
    });

    it("gives the stage the keyboard after a press on the view's empty space, so Left still follows a link (fails when the keyboard falls to the page)", async () => {
      await pressMouseOn(find("[data-dms-focus-view]"));
      expect(document.activeElement).toBe(find("[data-dms-focus-stage]"));
      await pressWhereFocused("ArrowLeft");
      expect(center()).toBe("block:SearchToolbar");
    });
  });
});

describe("the ways out of Focus", () => {
  const canvasLink = () => find('[data-dms-mockup-crumb="design"]');

  beforeEach(async () => {
    await select("block:TableView");
    await onCanvas("Enter");
  });

  it("ends the header's path with Design system, a link, then the node in Focus, and with the mockup once Focus is left (fails when the path names no way back to the canvas, or keeps the node after it)", async () => {
    expect(canvasLink()?.textContent).toBe("dms.mockup.mode_design");
    expect(find("[data-dms-mockup-place]")?.textContent?.trim()).toBe(
      "Table view",
    );

    await inFocus("Escape");
    expect(canvasLink()).toBeNull();
    expect(find("[data-dms-mockup-place]")).toBeNull();
  });

  it.each([
    ["Escape", () => inFocus("Escape")],
    [
      "Design system in the header's path",
      async () => {
        canvasLink()?.click();
        await settle();
      },
    ],
  ])(
    "leaves Focus with %s, the node selected, and gives the keyboard to the canvas (fails when only Escape hands the keyboard back)",
    async (_name, leave) => {
      await leave();

      expect(find("[data-dms-focus-view]")).toBeNull();
      expect(selectedCard()).toBe("block:TableView");
      expect(runtime.route.query.focus).toBeUndefined();
      expect(document.activeElement).toBe(
        find("[data-dms-components-viewport]"),
      );
    },
  );

  it("draws no round ✕ over the stage: Escape and the header's path are the ways out (fails when the round exit button is drawn again)", () => {
    expect(find("[data-dms-focus-exit]")).toBeNull();
  });
});

describe("the keyboard and the ring when Focus opens", () => {
  it("loads with Focus in the URL and the keyboard on its stage, so Left follows a link without a click (fails when the hidden canvas takes the keyboard on mount)", async () => {
    viewer.unmount();
    vi.unstubAllGlobals();
    const focus = "block:TableView";
    await openComponents({ page: "orders", focus });

    expect(center()).toBe("block:TableView");
    expect(document.activeElement).toBe(find("[data-dms-focus-stage]"));
    await pressWhereFocused("ArrowLeft");
    expect(center()).toBe("block:SearchToolbar");
  });

  it("asks for no focus ring when a pointer gives the canvas or the stage the keyboard (fails when a mouse entry leaves Focus ringed)", async () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    find("[data-dms-components-viewport]")?.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
    );
    await settle();
    find('[data-dms-component-card="block:TableView"]')?.dispatchEvent(
      new MouseEvent("dblclick", { bubbles: true }),
    );
    await settle();
    find("[data-dms-focus-stage]")?.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );
    await settle();

    const pointerFocus = focus.mock.contexts.flatMap((element, index) =>
      element instanceof HTMLElement &&
      (element.hasAttribute("data-dms-focus-stage") ||
        element.hasAttribute("data-dms-components-viewport"))
        ? [focus.mock.calls[index]?.[0]]
        : [],
    );
    expect(pointerFocus.length).toBeGreaterThan(2);
    for (const options of pointerFocus) {
      expect(options).toMatchObject({ focusVisible: false });
    }
  });
});

describe("Focus across a change of mode", () => {
  it("gives the stage the keyboard back after a round trip through Pages, so Left follows a link (fails when the mode switch keeps the keyboard)", async () => {
    await select("block:TableView");
    await onCanvas("Enter");
    const modeButton = (label: string) =>
      find(`[data-dms-mockup-mode-switch] [aria-label="dms.mockup.${label}"]`);
    for (const label of ["view_pages", "mode_design"]) {
      modeButton(label)?.focus();
      modeButton(label)?.click();
      await settle();
    }

    expect(center()).toBe("block:TableView");
    expect(document.activeElement).toBe(find("[data-dms-focus-stage]"));
    await pressWhereFocused("ArrowLeft");
    expect(center()).toBe("block:SearchToolbar");
  });
});

describe("Space held while Focus opens", () => {
  const space = (target: Element | null, type: string) =>
    target?.dispatchEvent(
      new KeyboardEvent(type, {
        key: " ",
        code: "Space",
        bubbles: true,
        cancelable: true,
      }),
    );
  const grabLayer = () =>
    find(
      "[data-dms-components-viewport] .cursor-grab, [data-dms-components-viewport] .cursor-grabbing",
    );

  it("drops the grab layer when Space is released over Focus, so Focus and then the Overview take clicks again (fails when the covered canvas ignores the keyup that ends its press)", async () => {
    await select("block:TableView");
    space(find("[data-dms-components-viewport]"), "keydown");
    await settle();
    expect(grabLayer()).not.toBeNull();
    await onCanvas("Enter");
    expect(find("[data-dms-focus-stage]")).not.toBeNull();
    space(find("[data-dms-focus-stage]"), "keyup");
    await settle();
    expect(grabLayer()).toBeNull();
    await inFocus("Escape");
    expect(find("[data-dms-focus-stage]")).toBeNull();
    expect(grabLayer()).toBeNull();
  });
});

describe("Focus on a sketch converted, which no file defines yet", () => {
  it("says it waits to be composed (fails when Focus draws an empty box)", async () => {
    viewer.unmount();
    ({ viewer, runtime } = await mountComponents(
      { focus: "composition:vip-card" },
      [],
      [{ name: "vip-card", props: {}, atoms: [], pending: true, usedIn: [] }],
    ));

    expect(center()).toBe("composition:vip-card");
    expect(
      find("[data-dms-focus-center] [data-dms-design-surface]")?.textContent,
    ).toContain("dms.mockup.design_system.to_compose_hint");
  });
});
