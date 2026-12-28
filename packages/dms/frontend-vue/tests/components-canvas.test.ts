// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COMPONENTS_CANVAS_KEYS } from "../layers/dms-ui/app/entries/utils/componentsCanvasWalk";
import { FOCUS_KEYS } from "../layers/dms-ui/app/entries/utils/componentsFocus";
import {
  type FakeDesign,
  fakeComponentsCss,
  fakeDesign,
} from "./helpers/mockup-design-backend";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { USlider } from "./helpers/mockup-ui-stand-ins";
import { pressKey, tabStops } from "./helpers/radio-groups";

const KPI_CARD_STAND_IN = { name: "KpiCardStandIn", render: () => null };

let viewer: MountedViewer;
let isMounted = false;
let design: FakeDesign;
const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
/** The undo button of the toolbar over the Design system canvas, which the other tab has its own of. */
const UNDO = '[data-dms-mockup-mode-view="design"] [data-dms-canvas-undo]';

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

async function press(key: string, init: KeyboardEventInit = {}) {
  find("[data-dms-components-viewport]")?.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, ...init }),
  );
  await settle();
}

const focusedCell = () =>
  find("[data-dms-canvas-mark=focus]")?.dataset.dmsCanvasMarkFor ?? null;
const selectedCard = () =>
  find("[data-dms-component-card][data-selected]")?.dataset.dmsComponentCard ??
  null;
const selectedRow = () =>
  find("[data-dms-workshop-row][aria-current]")?.dataset.dmsWorkshopRow ?? null;
const focusedColumn = () =>
  find("[data-dms-workshop-state][data-focused]")?.textContent?.trim() ?? null;

beforeEach(async () => {
  design = fakeDesign();
  stubMockupRuntime({ design });
  viewer = await mountViewer({ DmsKpiCard: KPI_CARD_STAND_IN, USlider });
  isMounted = true;
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  find(
    '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_design"]',
  )?.click();
  await settle();
  find("[data-dms-workshop-sample='button:neutral-outline:rest']")?.click();
  await settle();
});

afterEach(() => {
  if (isMounted) viewer.unmount();
  vi.unstubAllGlobals();
});

describe("a click on the Design system canvas", () => {
  it("selects the variant's row, the row the only mark, and heads the inspector with it (fails when a click selects the card alone, or rings a cell inside the selected row)", () => {
    expect(selectedCard()).toBe("buttons");
    expect(selectedRow()).toBe("button:neutral-outline");
    expect(focusedCell()).toBeNull();
    expect(focusedColumn()).toBeNull();
    expect(
      find(
        "[data-dms-components-variant='button:neutral-outline']",
      )?.getAttribute("aria-checked"),
    ).toBe("true");
  });
});

const press0 = async (target: Element | null, init: PointerEventInit = {}) => {
  target?.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, button: 0, ...init }),
  );
  await settle();
};

describe("a press on the Design system canvas that lands on no card", () => {
  it("lets go of the selection when it lands in the gap between two cards of a lane (fails when only a press on the bare viewport or the world deselects)", async () => {
    expect(selectedCard()).toBe("buttons");
    const chunk = find("[data-dms-components-lane='atom'] > div");
    expect(chunk?.querySelector("[data-dms-component-card]")).not.toBeNull();

    await press0(chunk);

    expect(selectedCard()).toBeNull();
  });

  it("lets go of the selection on the lane's own column, the world and the viewport (fails when one of the canvas's bare surfaces keeps it)", async () => {
    for (const selector of [
      "[data-dms-components-lane='atom']",
      "[data-dms-components-world]",
      "[data-dms-components-viewport]",
    ]) {
      find("[data-dms-workshop-sample='button:neutral-outline:rest']")?.click();
      await settle();
      expect(selectedCard()).toBe("buttons");

      await press0(find(selector));

      expect(selectedCard(), selector).toBeNull();
    }
  });

  it("keeps the selection when it lands on a card or on a control inside one (fails when a press on a card or its button deselects)", async () => {
    await press0(find("[data-dms-component-card='buttons']"));
    expect(selectedCard()).toBe("buttons");

    await press0(find("[data-dms-component-card='buttons'] button"));
    expect(selectedCard()).toBe("buttons");
  });

  it("keeps the selection when the press starts a pan, the middle button (fails when a pan drag over the gap deselects)", async () => {
    await press0(find("[data-dms-components-lane='atom'] > div"), {
      button: 1,
    });

    expect(selectedCard()).toBe("buttons");
  });
});

describe("the cards of the Design system canvas with one selected", () => {
  it("fade none and outline only the selected one, whatever its chain (fails when a card outside the chain of the selected one takes an opacity class, or a card of its chain a data-linked outline)", () => {
    const cards = [
      ...(viewer.host.querySelectorAll<HTMLElement>(
        "[data-dms-component-card]",
      ) ?? []),
    ];
    expect(cards.length).toBeGreaterThan(1);
    for (const card of cards) {
      expect(card.className, card.dataset.dmsComponentCard).not.toMatch(
        /opacity/,
      );
      expect(card.hasAttribute("data-linked")).toBe(false);
    }
    expect(
      cards.filter((card) => card.hasAttribute("data-selected")),
    ).toHaveLength(1);
  });
});

describe("the keyboard on the Design system canvas", () => {
  it("shows the state the keyboard is on by its column's header, and a click lets that mark go (fails when the keyboard's state goes unseen, or a click leaves a cell marked)", async () => {
    await press("Escape");
    await press("Enter");
    expect(focusedCell()).toBe("button:neutral-outline:rest");
    expect(focusedColumn()).toBe("dms.mockup.design_system.tuner.state_rest");

    find("[data-dms-workshop-sample='button:primary-default:focus']")?.click();
    await settle();
    expect(selectedRow()).toBe("button:primary-default");
    expect(focusedCell()).toBeNull();
    expect(focusedColumn()).toBeNull();
  });

  it("climbs with Escape from the cell to its card, then lets go of the card (fails when the first Escape drops the whole selection)", async () => {
    await press("Escape");
    expect(selectedCard()).toBe("buttons");
    expect(focusedCell()).toBeNull();

    await press("Escape");
    expect(selectedCard()).toBeNull();
  });

  it("goes back into the card with Enter, on the variant the inspector tunes, and climbs with Shift+Enter (fails when Enter does nothing once the focus is on the card)", async () => {
    await press("Escape");
    await press("Enter");
    expect(focusedCell()).toBe("button:neutral-outline:rest");

    await press("Enter", { shiftKey: true });
    expect(focusedCell()).toBeNull();
    expect(selectedCard()).toBe("buttons");
  });
});

describe("tuning through Apply to", () => {
  it("writes the corner of every neutral button into theme.json as one change, and the canvas tools undo it (fails when Apply to writes the variant's scope, or the write never reaches design/)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    find("[data-dms-tuner-rung='role']")?.click();
    await settle();
    const slider = find("[data-dms-tuner-radius] input[type=range]");
    if (!(slider instanceof HTMLInputElement)) throw new Error("no radius");
    slider.value = String(Number(slider.max));
    slider.dispatchEvent(new Event("input"));
    vi.runAllTimers();
    vi.useRealTimers();
    await settle();

    expect(design.document.theme).toEqual({
      components: { button: { neutral: { radius: "full" } } },
    });

    find(UNDO)?.click();
    await settle();
    expect(design.document.theme).toEqual({});
  });
});

function radiusSlider(): HTMLInputElement {
  const slider = find("[data-dms-tuner-radius] input[type=range]");
  if (!(slider instanceof HTMLInputElement)) throw new Error("no radius");
  return slider;
}

async function dragTo(slider: HTMLInputElement, steps: readonly number[]) {
  slider.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  for (const step of steps) {
    slider.value = String(step);
    slider.dispatchEvent(new Event("input"));
    vi.runAllTimers();
    await settle();
  }
}

async function release(slider: HTMLInputElement) {
  slider.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
  vi.runAllTimers();
  await settle();
}

const surfaceRules = () =>
  document.head.querySelector("style[data-dms-design-surface-rules]")
    ?.textContent ?? null;

describe("a drag of a control", () => {
  it("draws each step on the canvas without writing, then writes the value it ends on once, one undo (fails when every resting step of a drag is a write of its own)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const slider = radiusSlider();
    await dragTo(slider, [2, Number(slider.max) - 1, Number(slider.max)]);
    expect(design.writes).toHaveLength(0);
    expect(design.previews.length).toBeGreaterThan(0);

    await release(slider);
    vi.useRealTimers();
    await settle();

    expect(design.writes).toHaveLength(1);
    expect(design.document.theme).toEqual({
      components: { button: { "neutral-outline": { radius: "full" } } },
    });

    find(UNDO)?.click();
    await settle();
    expect(design.document.theme).toEqual({});
    expect(
      find(UNDO)?.hasAttribute("disabled") ||
        find(UNDO)?.getAttribute("aria-disabled") === "true",
    ).toBe(true);
  });

  it("ends when the pointer is let go outside the slider (fails when a release off the control leaves the drag open and nothing written)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const slider = radiusSlider();
    await dragTo(slider, [Number(slider.max)]);
    document.body.dispatchEvent(
      new PointerEvent("pointerup", { bubbles: true }),
    );
    vi.runAllTimers();
    vi.useRealTimers();
    await settle();

    expect(design.writes).toHaveLength(1);
  });
});

describe("a pick of the fill or the role", () => {
  it("is written after a Tab out of a slider, which moves the focus without a value (fails when Tab opens a gesture that never ends, holding every later write)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const slider = radiusSlider();
    slider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", bubbles: true }),
    );
    find("[data-dms-tuner-fill-value='ghost']")?.click();
    vi.runAllTimers();
    vi.useRealTimers();
    await settle();

    expect(design.writes).toHaveLength(1);
    expect(design.document.theme).toEqual({
      components: { button: { "*": { fill: "ghost" } } },
    });
  });

  it("is written on its own and at once while a slider's drag is still open, which writes when it ends (fails when a pick joins the gesture and waits for its release)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const slider = radiusSlider();
    await dragTo(slider, [Number(slider.max)]);
    find("[data-dms-tuner-role-value='success']")?.click();
    vi.runAllTimers();
    await settle();
    expect(design.writes).toHaveLength(1);
    expect(design.document.theme).toEqual({
      components: { button: { "*": { color: "success" } } },
    });

    await release(slider);
    vi.useRealTimers();
    await settle();
    expect(design.writes).toHaveLength(2);
  });
});

describe("a slider moved with the keys", () => {
  it("writes its value once the focus leaves it, even with no keyup on it (fails when the keyboard's gesture ends only on the slider's own keyup)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const slider = radiusSlider();
    slider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    slider.value = String(Number(slider.max));
    slider.dispatchEvent(new Event("input"));
    vi.runAllTimers();
    await settle();
    expect(design.writes).toHaveLength(0);

    slider.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    vi.runAllTimers();
    vi.useRealTimers();
    await settle();
    expect(design.writes).toHaveLength(1);
    expect(design.document.theme).toEqual({
      components: { button: { "neutral-outline": { radius: "full" } } },
    });
  });
});

function space(target: Element | null | undefined): boolean {
  const event = new KeyboardEvent("keydown", {
    key: " ",
    code: "Space",
    bubbles: true,
    cancelable: true,
  });
  target?.dispatchEvent(event);
  target?.dispatchEvent(
    new KeyboardEvent("keyup", { key: " ", code: "Space", bubbles: true }),
  );
  return event.defaultPrevented;
}

describe("Space on the Design system tab", () => {
  it("is left to a focused button of the inspector, which it presses, and pans only on the canvas itself (fails when Space-to-pan swallows the Space of a fill or role button)", () => {
    expect(space(find("[data-dms-tuner-fill-value='ghost']"))).toBe(false);
    expect(space(find("[data-dms-tuner-role-value='success']"))).toBe(false);
    expect(space(find("[data-dms-components-viewport]"))).toBe(true);
  });

  it("pans when the focus is on a sample of the canvas, which a click leaves there, and neither presses it nor writes (fails when a sample's button inside the canvas keeps Space as a control of the inspector does)", () => {
    const sample = find(
      "[data-dms-workshop-sample='button:neutral-outline:rest'] button",
    );
    expect(sample).not.toBeNull();
    expect(space(sample)).toBe(true);
    expect(design.writes).toHaveLength(0);
  });
});

describe("a drag on the spacing pad", () => {
  it("writes both axes it moved as one change, one undo (fails when the pad's inline and block padding are written one after the other)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const pad = find("[data-dms-tuner-pad]");
    if (!pad) throw new Error("no pad");
    pad.setPointerCapture = () => undefined;
    pad.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
    const pointer = (type: string, x: number, y: number) =>
      pad.dispatchEvent(
        new PointerEvent(type, { clientX: x, clientY: y, bubbles: true }),
      );
    pointer("pointerdown", 0, 100);
    pointer("pointermove", 100, 0);
    pointer("pointerup", 100, 0);
    vi.runAllTimers();
    vi.useRealTimers();
    await settle();

    expect(design.writes).toHaveLength(1);
    const written = JSON.stringify(design.writes[0]?.theme);
    expect(written).toContain('"neutral-outline":{"padX"');
    expect(written).toContain('"padY"');
    expect(design.document.theme).toEqual(design.writes[0]?.theme);

    find(UNDO)?.click();
    await settle();
    expect(design.document.theme).toEqual({});
  });
});

describe("the canvas's atom settings", () => {
  it("are the rules of the design the editor shows: a drag's preview while it lasts, then the design as written (fails when the canvas draws only what the dashboard's stylesheet holds)", async () => {
    expect(surfaceRules()).toBe("");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const slider = radiusSlider();
    await dragTo(slider, [Number(slider.max)]);
    const dragged = {
      theme: {
        components: { button: { "neutral-outline": { radius: "full" } } },
      },
      tokens: { base: {}, light: {}, dark: {} },
    };
    expect(surfaceRules()).toBe(fakeComponentsCss(dragged));

    await release(slider);
    vi.useRealTimers();
    await settle();
    expect(surfaceRules()).toBe(fakeComponentsCss(design.document));
    expect(surfaceRules()).toBe(fakeComponentsCss(dragged));
  });

  it("leave the page once the editor is closed (fails when the surface rules outlive the mode that drew them)", () => {
    viewer.unmount();
    isMounted = false;
    expect(surfaceRules()).toBeNull();
  });
});

describe("the shape of a card", () => {
  it("offers its corner alone, the one setting a card takes (fails when the spacing and text controls show for an atom they cannot change)", async () => {
    find("[data-dms-design-variant='card:default']")?.click();
    await settle();
    expect(find("[data-dms-tuner-radius]")).not.toBeNull();
    expect(find("[data-dms-tuner-text]")).toBeNull();
    expect(find("[data-dms-tuner-spacing]")).toBeNull();
  });
});

describe("a dark canvas", () => {
  it("draws the cards in the dark scheme and leaves the ground and the lane titles in the user's preference (fails when the whole canvas darkens, which puts light titles on a dark ground the user's preference did not ask for)", async () => {
    find(
      "[data-dms-mockup-mode-view=design] [data-dms-canvas-scheme]",
    )?.click();
    await settle();

    const ground = find("[data-dms-components-viewport]");
    const title = find("[data-dms-components-lane-title]");
    const cards = [
      ...viewer.host.querySelectorAll("[data-dms-component-card-body]"),
    ];
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.map((card) => card.classList.contains("dark"))).toEqual(
      cards.map(() => true),
    );
    expect(ground?.classList.contains("dark")).toBe(false);
    expect(title?.closest(".dark")).toBeNull();
  });
});

describe("the shortcuts sheet", () => {
  it("lists the Design system canvas's keys, then Focus's, as this keyboard has them (fails when the canvas's keys are missing from the sheet, or read ⌘ on a PC)", async () => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "?", shiftKey: true, bubbles: true }),
    );
    await settle();

    expect(
      [...viewer.host.querySelectorAll("[data-dms-components-key]")].map(
        (row) => row.getAttribute("data-dms-components-key"),
      ),
    ).toEqual([...COMPONENTS_CANVAS_KEYS, ...FOCUS_KEYS].map((key) => key.id));
    expect(find("[data-dms-components-key=zoom] dd")?.textContent).toBe("Ctrl");
    expect(
      find("[data-dms-components-key=focus_history] dd")?.textContent,
    ).toBe("Alt←→");
  });
});

describe("the radio groups of the inspector", () => {
  it.each([
    ["the variants", "[data-dms-components-variants]"],
    ["Apply to", "[data-dms-tuner-reach]"],
    ["the fill", "[data-dms-tuner-fill]"],
    ["the role", "[data-dms-tuner-role]"],
  ])(
    "%s: one tab stop on the checked radio, and an arrow checks the next, the canvas still on its component (fails when every radio is a tab stop, or the arrow does nothing or walks the canvas)",
    async (_name, selector) => {
      const group = () => {
        const found = find(selector);
        if (!found) throw new Error(`nothing matches ${selector}`);
        return found;
      };
      const radios = () => [
        ...group().querySelectorAll<HTMLElement>("[role=radio]"),
      ];
      const checked = () =>
        radios().findIndex(
          (radio) => radio.getAttribute("aria-checked") === "true",
        );
      const from = checked();
      const radio = radios()[from];
      if (!radio) throw new Error("no radio is checked");
      expect(tabStops(group())).toEqual([radio]);

      radio.focus();
      pressKey(radio, "ArrowRight");
      await settle();

      expect(checked()).toBe((from + 1) % radios().length);
      expect(document.activeElement).toBe(radios()[checked()]);
      expect(tabStops(group())).toEqual([document.activeElement]);
      expect(selectedCard()).toBe("buttons");
    },
  );

  it("has a name on each (fails when a screen reader reaches the roles with no word for what they are)", () => {
    const names = [
      ...viewer.host.querySelectorAll(
        "[data-dms-tuner-defaults] [role=radiogroup]",
      ),
    ].map((group) => group.getAttribute("aria-label"));
    expect(names).toEqual([
      "dms.mockup.design_system.tuner.fill",
      "dms.mockup.design_system.tuner.role",
    ]);
  });
});
