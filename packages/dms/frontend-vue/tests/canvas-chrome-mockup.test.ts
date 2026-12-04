// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { matchShortcuts } from "../layers/dms-ui/app/entries/utils/mockupShortcuts";
import { defined } from "./helpers/defined";
import { mountOverviewViewer, overviewDriver } from "./helpers/mockup-overview";
import { flush, type MountedViewer } from "./helpers/mockup-runtime";

let viewer: MountedViewer;

const driver = overviewDriver(() => viewer);
const { find, press, pointer, camera } = driver;

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

const FIT = { key: "!", code: "Digit1", shiftKey: true } as const;
const RESET = { key: ")", code: "Digit0", shiftKey: true } as const;
const SPACE = { key: " ", code: "Space" } as const;

const level = () =>
  find("[data-dms-canvas-zoom-level]")?.textContent?.trim() ?? "";
const pressed = (control: string) =>
  find(`[data-dms-${control}]`)?.getAttribute("aria-pressed");
const chosen = () =>
  ["canvas-tool-pointer", "canvas-tool-hand"].filter(
    (control) => pressed(control) === "true",
  );

async function click(selector: string): Promise<void> {
  defined(find(selector)).click();
  await flush();
}

/** Drags with the left button on `target`, from `from` to `to`, and lets go. */
async function drag(
  target: HTMLElement | null,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  target?.dispatchEvent(pointer("pointerdown", from, { button: 0 }));
  target?.dispatchEvent(pointer("pointermove", to));
  target?.dispatchEvent(pointer("pointerup", to));
  await flush();
}

interface View {
  name: string;
  mount: () => Promise<void>;
  /** The layer the Hand puts over the canvas to catch a drag. */
  grabLayer: string;
  /** Moves the view by a drag of the Hand: where it was, and where it is now. */
  moved: (act: () => Promise<void>) => Promise<{ dx: number; dy: number }>;
}

const VIEWS: readonly View[] = [
  {
    name: "the Overview",
    mount: async () => {
      ({ viewer } = await mountOverviewViewer(3, [], { name: "demo" }));
      await driver.measure();
    },
    grabLayer: "[data-dms-mockup-overview-pan]",
    moved: async (act) => {
      const before = camera();
      await act();
      const after = camera();
      return { dx: after.x - before.x, dy: after.y - before.y };
    },
  },
  {
    name: "a page",
    mount: async () => {
      ({ viewer } = await mountOverviewViewer(3));
      await driver.measure();
    },
    grabLayer: "[data-dms-mockup-page-pan]",
    moved: async (act) => {
      const canvas = defined(find("[data-dms-mockup-canvas]"));
      canvas.scrollTop = 200;
      canvas.scrollLeft = 200;
      await act();
      return { dx: 200 - canvas.scrollLeft, dy: 200 - canvas.scrollTop };
    },
  },
];

describe.each(VIEWS)("the keys of the canvas on $name", (view) => {
  it("choose Select on V and Hand on H (fails when a view does not read the tool keys)", async () => {
    await view.mount();

    await press("h");
    expect(chosen()).toEqual(["canvas-tool-hand"]);
    await press("v");
    expect(chosen()).toEqual(["canvas-tool-pointer"]);
  });

  it("fit on Shift+1 and reset the zoom to 100% on Shift+0 (fails when Shift+0 fits, or a key reaches the other view's camera)", async () => {
    await view.mount();
    const fitted = level();
    expect(fitted).not.toBe("100%");

    await click("[data-dms-canvas-zoom-in]");
    expect(level()).not.toBe(fitted);
    await press("!", FIT);
    expect(level()).toBe(fitted);

    await press(")", RESET);
    expect(level()).toBe("100%");
    await press("!", FIT);
    expect(level()).toBe(fitted);
  });

  it("hold the Hand while Space is down and drag the view with it (fails when Space does not turn the Hand on here, or the drag moves nothing)", async () => {
    await view.mount();

    const moved = await view.moved(async () => {
      await press(" ", SPACE);
      expect(chosen()).toEqual(["canvas-tool-hand"]);
      await drag(find(view.grabLayer), { x: 100, y: 300 }, { x: 160, y: 220 });
    });

    expect(moved).toEqual({ dx: 60, dy: -80 });
    window.dispatchEvent(new KeyboardEvent("keyup", SPACE));
    await flush();
    expect(chosen()).toEqual(["canvas-tool-pointer"]);
  });

  it("do nothing while the focus is in a field, Space included (fails when a key typed in a field is taken)", async () => {
    await view.mount();
    const field = document.createElement("input");
    viewer.host.append(field);
    field.focus();
    const fitted = level();

    const events = [
      { key: "h" },
      { key: "!", code: "Digit1", shiftKey: true },
      { key: ")", code: "Digit0", shiftKey: true },
      SPACE,
    ].map(
      (init) =>
        new KeyboardEvent("keydown", {
          ...init,
          bubbles: true,
          cancelable: true,
        }),
    );
    for (const event of events) field.dispatchEvent(event);
    await flush();

    expect(chosen()).toEqual(["canvas-tool-pointer"]);
    expect(level()).toBe(fitted);
    expect(events.map((event) => event.defaultPrevented)).toEqual([
      false,
      false,
      false,
      false,
    ]);
    field.remove();
  });
});

describe("the history keys", () => {
  it("do nothing on the Overview, which edits nothing (fails when ⌘Z reaches a spec the Overview shows read-only)", async () => {
    await VIEWS[0]?.mount();

    const undo = await press("z", { metaKey: true });
    const redo = await press("z", { metaKey: true, shiftKey: true });

    expect(undo).toBe(false);
    expect(redo).toBe(false);
    expect(find("[data-dms-canvas-undo]")?.hasAttribute("disabled")).toBe(true);
  });
});

describe("the reset key in the shortcuts table", () => {
  const fired = (
    view: Parameters<typeof matchShortcuts>[1],
    key: string,
    init: KeyboardEventInit,
  ) => matchShortcuts(new KeyboardEvent("keydown", { key, ...init }), view);

  it("resets the zoom on Shift and the 0 key in every view of the canvas and not in the DB explorer, whatever the layout types (fails when Shift+0 is read as the `)` a US keyboard types, a French one's `0` is missed, or the key reaches the explorer)", () => {
    for (const view of [
      "current",
      "version",
      "overview",
      "overview_version",
      "preview",
    ] as const) {
      for (const key of [")", "0"]) {
        expect(
          fired(view, key, { code: "Digit0", shiftKey: true }),
          `${view} ${key}`,
        ).toEqual(["reset_zoom"]);
      }
    }
    expect(fired("overview", "0", { code: "Digit0" })).toEqual([]);
    expect(fired("database", ")", { code: "Digit0", shiftKey: true })).toEqual(
      [],
    );
  });
});
