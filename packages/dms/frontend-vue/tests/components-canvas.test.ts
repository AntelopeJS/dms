// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COMPONENTS_CANVAS_KEYS } from "../layers/dms-ui/app/entries/utils/componentsCanvasWalk";
import { type FakeDesign, fakeDesign } from "./helpers/mockup-design-backend";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const KPI_CARD_STAND_IN = { name: "KpiCardStandIn", render: () => null };

let viewer: MountedViewer;
let design: FakeDesign;
const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);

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
  viewer = await mountViewer({ DmsKpiCard: KPI_CARD_STAND_IN });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  find(
    '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_components"]',
  )?.click();
  await settle();
  find("[data-dms-workshop-sample='button:neutral-outline:rest']")?.click();
  await settle();
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("a click on the Components canvas", () => {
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

describe("the keyboard on the Components canvas", () => {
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

    find("[data-dms-mockup-undo]")?.click();
    await settle();
    expect(design.document.theme).toEqual({});
  });
});

describe("a drag of a control", () => {
  it("writes each value it rests on and undoes them all at once (fails when every write of one drag is an undo of its own)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const slider = find("[data-dms-tuner-radius] input[type=range]");
    if (!(slider instanceof HTMLInputElement)) throw new Error("no radius");
    slider.dispatchEvent(new PointerEvent("pointerdown"));
    for (const step of [2, Number(slider.max)]) {
      slider.value = String(step);
      slider.dispatchEvent(new Event("input"));
      vi.runAllTimers();
      await settle();
    }
    slider.dispatchEvent(new PointerEvent("pointerup"));
    vi.useRealTimers();
    await settle();

    expect(design.writes).toHaveLength(2);
    expect(design.document.theme).toEqual({
      components: { button: { "neutral-outline": { radius: "full" } } },
    });

    find("[data-dms-mockup-undo]")?.click();
    await settle();
    expect(design.document.theme).toEqual({});
    expect(
      find("[data-dms-mockup-undo]")?.hasAttribute("disabled") ||
        find("[data-dms-mockup-undo]")?.getAttribute("aria-disabled") ===
          "true",
    ).toBe(true);
  });
});

describe("a dark canvas", () => {
  it("draws the ground under the lane and card titles in the dark scheme, as the titles are (fails when light titles sit on the editor's light ground)", async () => {
    find(
      "[data-dms-mockup-mode-view=components] [data-dms-canvas-scheme]",
    )?.click();
    await settle();

    const ground = find("[data-dms-components-viewport]");
    const title = find("[data-dms-components-lane-title]");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(ground?.classList.contains("dark")).toBe(true);
    expect(title?.closest(".dark")).toBe(ground);
  });
});

describe("the shortcuts sheet", () => {
  it("lists the Components canvas's keys, the ones its hint shows (fails when the canvas's keys are missing from the sheet)", async () => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "?", shiftKey: true, bubbles: true }),
    );
    await settle();

    expect(
      [...viewer.host.querySelectorAll("[data-dms-components-key]")].map(
        (row) => row.getAttribute("data-dms-components-key"),
      ),
    ).toEqual(COMPONENTS_CANVAS_KEYS.map((key) => key.id));
  });
});
