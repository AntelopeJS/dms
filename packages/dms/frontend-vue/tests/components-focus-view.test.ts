// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDesign } from "./helpers/mockup-design-backend";
import { CANVAS_BLOCKS } from "./helpers/component-blocks";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const KPI_CARD_STAND_IN = { name: "KpiCardStandIn", render: () => null };
const COMPOSITION_ATOM = { name: "CompositionAtom", render: () => null };

const COMPOSITIONS = {
  compositions: [
    {
      name: "tier-pill",
      props: {},
      atoms: ["DmsCardPanel", "DmsStatusPill"],
      tree: { component: "DmsCardPanel", children: [] },
      usedIn: [{ mockup: "crm", places: 2 }],
    },
  ],
};

let viewer: MountedViewer;
let runtime: MockupRuntime;
const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const findAll = (selector: string) => [
  ...viewer.host.querySelectorAll<HTMLElement>(selector),
];

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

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

async function jump(text: string, init: KeyboardEventInit = {}): Promise<void> {
  window.dispatchEvent(
    new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }),
  );
  await settle();
  const field = find("[data-dms-quick-jump-input]");
  if (!(field instanceof HTMLInputElement)) throw new Error("no quick jump");
  field.focus();
  field.value = text;
  field.dispatchEvent(new Event("input"));
  await settle();
  field.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true, ...init }),
  );
  await settle();
}

const center = () =>
  find("[data-dms-focus-center]")?.dataset.dmsFocusCenter ?? null;
const column = (index: number) =>
  findAll(`[data-dms-focus-column="${index}"] [data-dms-focus-node]`).map(
    (node) => node.dataset.dmsFocusNode,
  );
const trail = () =>
  findAll("[data-dms-focus-step]").map((step) => step.dataset.dmsFocusStep);
const selectedCard = () =>
  find("[data-dms-component-card][data-selected]")?.dataset.dmsComponentCard ??
  null;

async function select(card: string): Promise<void> {
  find(`[data-dms-component-card="${card}"]`)?.click();
  await settle();
}

async function openComponents(query?: Record<string, string>) {
  runtime = stubMockupRuntime({
    blocks: CANVAS_BLOCKS,
    design: fakeDesign(),
    ...(query && { query }),
  });
  vi.stubGlobal("resolveDmsComponent", () => COMPOSITION_ATOM);
  runtime.intercept((url) =>
    url.endsWith("/api/mockup-components")
      ? Promise.resolve(COMPOSITIONS)
      : undefined,
  );
  viewer = await mountViewer({ DmsKpiCard: KPI_CARD_STAND_IN });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  find(
    '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_components"]',
  )?.click();
  await settle();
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
    expect(column(1)).toEqual(["mockup:crm"]);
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

  it("opens Focus from the outline with a double click and from the quick jump with Shift+Enter, and an outline click in Focus takes that card into focus (fails when the outline or the quick jump only select)", async () => {
    find('[data-dms-outline-item="composition:tier-pill"]')?.dispatchEvent(
      new MouseEvent("dblclick", { bubbles: true }),
    );
    await settle();
    expect(center()).toBe("composition:tier-pill");

    find('[data-dms-outline-item="block:KpiRow"]')?.click();
    await settle();
    expect(center()).toBe("block:KpiRow");
    expect(trail()).toEqual(["composition:tier-pill", "block:KpiRow"]);

    await inFocus("Escape");
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }),
    );
    await settle();
    const field = find("[data-dms-quick-jump-input]");
    if (!(field instanceof HTMLInputElement)) throw new Error("no quick jump");
    field.value = "Table view";
    field.dispatchEvent(new Event("input"));
    await settle();
    field.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        shiftKey: true,
        bubbles: true,
      }),
    );
    await settle();
    expect(center()).toBe("block:TableView");
  });

  it("keeps the keyboard in Focus through the quick jump: Escape gives it back to the stage, and a pick re-centres Focus with the keyboard on the stage (fails when a pick leaves the keyboard on the page or on the hidden canvas)", async () => {
    await select("block:TableView");
    await onCanvas("Enter");
    const stage = () => find("[data-dms-focus-stage]");
    stage()?.focus();
    const openJump = async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "k",
          metaKey: true,
          bubbles: true,
        }),
      );
      await settle();
      const field = find("[data-dms-quick-jump-input]");
      if (!(field instanceof HTMLInputElement))
        throw new Error("no quick jump");
      return field;
    };

    (await openJump()).dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await settle();
    expect(center()).toBe("block:TableView");
    expect(document.activeElement).toBe(stage());

    const field = await openJump();
    field.value = "Search toolbar";
    field.dispatchEvent(new Event("input"));
    await settle();
    field.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    await settle();
    expect(center()).toBe("block:SearchToolbar");
    expect(document.activeElement).toBe(stage());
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
    expect(center()).toBe("fields");
    await inFocus("ArrowDown");
    expect(center()).toBe("buttons");
    expect(trail()).toEqual(["block:SearchToolbar", "buttons"]);

    await inFocus("ArrowRight");
    expect(center()).toBe("block:SearchToolbar");
    await inFocus("ArrowRight");
    expect(center()).toBe("block:TableView");
    expect(trail()).toEqual(["block:SearchToolbar", "block:TableView"]);

    await inFocus("ArrowLeft", { altKey: true });
    expect(center()).toBe("block:SearchToolbar");
    await inFocus("ArrowRight", { altKey: true });
    expect(center()).toBe("block:TableView");
    expect(selectedCard()).toBe("block:TableView");
    expect(runtime.route.query.focus).toBe("block:TableView");
  });

  it("goes back and forward with the path's buttons", async () => {
    await inFocus("ArrowRight");
    find("[data-dms-focus-back]")?.click();
    await settle();
    expect(center()).toBe("block:SearchToolbar");
    find("[data-dms-focus-forward]")?.click();
    await settle();
    expect(center()).toBe("block:TableView");
  });

  it("returns to the Overview with Escape, the node it was on selected (fails when Escape leaves the URL in Focus)", async () => {
    await inFocus("ArrowRight");
    await inFocus("Escape");

    expect(find("[data-dms-focus-view]")).toBeNull();
    expect(selectedCard()).toBe("block:TableView");
    expect(runtime.route.query.focus).toBeUndefined();
  });

  it("shows a further step each way at depth 2 and every step with all (fails when the depth control does nothing)", async () => {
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
    expect(column(2)).toEqual([]);

    find('[data-dms-focus-depth="2"]')?.click();
    await settle();
    expect(column(2)).toEqual(["block:KpiRow", "page:orders", "mockup:crm"]);
    expect(column(3)).toEqual([]);

    find('[data-dms-focus-depth="all"]')?.click();
    await settle();
    expect(column(3)).toEqual(["block:Dashboard"]);
    expect(column(4)).toEqual([]);
  });
});

describe("the keyboard after each action in Focus", () => {
  beforeEach(async () => {
    await select("block:TableView");
    await onCanvas("Enter");
  });

  it("follows a link with the arrows after a click on a node, which the re-render removes (fails when the keyboard falls to the page)", async () => {
    await useButton(
      '[data-dms-focus-column="-1"] [data-dms-focus-node="block:SearchToolbar"]',
    );
    expect(center()).toBe("block:SearchToolbar");
    await pressWhereFocused("ArrowLeft");
    expect(center()).toBe("fields");
  });

  it("follows a link with the arrows after a click on a depth (fails when the bar's button swallows the arrows)", async () => {
    await useButton('[data-dms-focus-depth="2"]');
    await pressWhereFocused("ArrowLeft");
    expect(center()).toBe("block:SearchToolbar");
  });

  it("follows a link with the arrows after back and after a step of the path", async () => {
    await inFocus("ArrowLeft");
    await useButton("[data-dms-focus-back]");
    expect(center()).toBe("block:TableView");
    await pressWhereFocused("ArrowLeft");
    expect(center()).toBe("block:SearchToolbar");

    await useButton("[data-dms-focus-step]");
    expect(center()).toBe("block:TableView");
    await pressWhereFocused("ArrowLeft");
    expect(center()).toBe("block:SearchToolbar");
  });

  it("follows a link with the arrows after a pick in the quick jump, with Enter in Focus and with Shift+Enter from the Overview", async () => {
    await jump("KPI row");
    expect(center()).toBe("block:KpiRow");
    await pressWhereFocused("ArrowLeft");
    expect(center()).toBe("block:PeriodSelector");

    await inFocus("Escape");
    await jump("Table view", { shiftKey: true });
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
    const bar = () => find("[data-dms-focus-view] nav");

    it("passes the keyboard on to the stage when the browser gives it to the region, as a press on a greyed-out button does (fails when the arrows land on the region)", async () => {
      find("[data-dms-focus-view]")?.focus();
      await settle();
      expect(document.activeElement).toBe(find("[data-dms-focus-stage]"));
    });

    it.each([
      ["the greyed-out Back", () => find("[data-dms-focus-back]")],
      ["the greyed-out Forward", () => find("[data-dms-focus-forward]")],
      [
        "the Depth label",
        () =>
          [...(bar()?.querySelectorAll("span") ?? [])].find(
            (span) =>
              span.textContent?.trim() ===
              "dms.mockup.design_system.focus_depth",
          ),
      ],
      ["empty space in the bar", bar],
    ])(
      "gives the stage the keyboard after a press on %s, so Left still follows a link (fails when the keyboard falls to the page)",
      async (_name, target) => {
        await pressMouseOn(target());
        expect(document.activeElement).toBe(find("[data-dms-focus-stage]"));
        await pressWhereFocused("ArrowLeft");
        expect(center()).toBe("block:SearchToolbar");
      },
    );
  });
});

describe("the keyboard and the ring when Focus opens", () => {
  it("loads with Focus in the URL and the keyboard on its stage, so Left follows a link without a click (fails when the hidden canvas takes the keyboard on mount)", async () => {
    viewer.unmount();
    vi.unstubAllGlobals();
    const focus = "block:TableView";
    await openComponents({ name: "demo", page: "orders", focus });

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
  it.each(["pages", "design"])(
    "gives the stage the keyboard back after a round trip through %s, so Left follows a link (fails when the mode switch keeps the keyboard)",
    async (mode) => {
      await select("block:TableView");
      await onCanvas("Enter");
      const modeButton = (name: string) =>
        find(
          `[data-dms-mockup-mode-switch] [aria-label="dms.mockup.${name === "pages" ? "view" : "mode"}_${name}"]`,
        );
      for (const name of [mode, "components"]) {
        modeButton(name)?.focus();
        modeButton(name)?.click();
        await settle();
      }

      expect(center()).toBe("block:TableView");
      expect(document.activeElement).toBe(find("[data-dms-focus-stage]"));
      await pressWhereFocused("ArrowLeft");
      expect(center()).toBe("block:SearchToolbar");
    },
  );
});

describe("Space in Focus", () => {
  beforeEach(async () => {
    await select("block:TableView");
    await onCanvas("Enter");
  });

  const space = (target: Element | null, type = "keydown") => {
    const event = new KeyboardEvent(type, {
      key: " ",
      code: "Space",
      bubbles: true,
      cancelable: true,
    });
    target?.dispatchEvent(event);
    return event;
  };
  const grabbing = () =>
    find(
      "[data-dms-components-viewport] .cursor-grab, [data-dms-components-viewport] .cursor-grabbing",
    );

  it("never arms the hidden canvas's pan from the stage (fails when Space held over Focus drags the canvas underneath)", async () => {
    const pressed = space(find("[data-dms-focus-stage]"));
    await settle();
    expect(pressed.defaultPrevented).toBe(false);
    expect(grabbing()).toBeNull();
    space(find("[data-dms-focus-stage]"), "keyup");
    await settle();
  });

  it("leaves Space to a node or a step of the path, which it activates", async () => {
    const node = find('[data-dms-focus-node="block:SearchToolbar"]');
    node?.focus();
    expect(space(node).defaultPrevented).toBe(false);
    const step = find("[data-dms-focus-step]");
    step?.focus();
    expect(space(step).defaultPrevented).toBe(false);
    await settle();
    expect(grabbing()).toBeNull();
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
