// @vitest-environment jsdom
import { createApp, defineComponent, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMockupViewerTool } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupViewerTool";
import { matchShortcuts } from "../layers/dms-ui/app/entries/utils/mockupShortcuts";
import { defined } from "./helpers/defined";
import {
  flush,
  mockupSpec,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { flushLoaded } from "./helpers/mockup-viewer-parts";
import { CUSTOMERS } from "./helpers/mockup-entities";
import {
  mountOverviewViewer,
  overviewDriver,
  overviewPages,
} from "./helpers/mockup-overview";

let viewer: MountedViewer;

const { find, overview, press, pointer, openOverview, camera, click } =
  overviewDriver(() => viewer);

const pressed = (control: string) =>
  find(`[data-dms-${control}]`)?.getAttribute("aria-pressed");

/** Which of Select, Hand and Comment the toolbar shows as chosen. */
const chosen = () =>
  ["canvas-tool-pointer", "canvas-tool-hand", "mockup-comment"].filter(
    (control) => pressed(control) === "true",
  );

async function mountPage(): Promise<void> {
  stubMockupRuntime({ spec: mockupSpec() });
  viewer = await mountViewer();
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
}

/** Drags with the left button on `target`, from `from` to `to`. */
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

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the Select and Hand tools of the toolbar", () => {
  it("come first, before undo, with Select chosen (fails when a button is missing, misplaced, or no tool shows as chosen)", async () => {
    await mountPage();
    const buttons = [
      ...defined(
        find("[data-dms-canvas-toolbar]"),
      ).querySelectorAll<HTMLElement>("button"),
    ];
    expect(buttons[0]?.hasAttribute("data-dms-canvas-tool-pointer")).toBe(true);
    expect(buttons[1]?.hasAttribute("data-dms-canvas-tool-hand")).toBe(true);
    expect(buttons[2]?.hasAttribute("data-dms-canvas-undo")).toBe(true);
    expect(chosen()).toEqual(["canvas-tool-pointer"]);
  });

  it("is one exclusive set with Comment (fails when two tools show as chosen, or a tool leaves Comment armed)", async () => {
    await mountPage();

    await click("[data-dms-canvas-tool-hand]");
    expect(chosen()).toEqual(["canvas-tool-hand"]);

    await click("[data-dms-mockup-comment]");
    expect(chosen()).toEqual(["mockup-comment"]);
    expect(find('[data-dms-mockup-banner="comment"]')).not.toBeNull();

    await click("[data-dms-canvas-tool-hand]");
    expect(chosen()).toEqual(["canvas-tool-hand"]);
    expect(find('[data-dms-mockup-banner="comment"]')).toBeNull();

    await click("[data-dms-mockup-comment]");
    await click("[data-dms-canvas-tool-pointer]");
    expect(chosen()).toEqual(["canvas-tool-pointer"]);
    expect(find('[data-dms-mockup-banner="comment"]')).toBeNull();
  });

  it("chooses Hand on H and Select on V, but not while typing in a field (fails when the keys are not wired, or reach a text field)", async () => {
    await mountPage();

    await press("h");
    expect(chosen()).toEqual(["canvas-tool-hand"]);
    await press("v");
    expect(chosen()).toEqual(["canvas-tool-pointer"]);

    const field = document.createElement("input");
    viewer.host.append(field);
    field.focus();
    await press("h");
    expect(chosen()).toEqual(["canvas-tool-pointer"]);
    field.remove();
  });

  it("covers the page with a grab layer while the Hand is on, so a click edits nothing (fails when the Hand still lets clicks reach the page)", async () => {
    await mountPage();
    expect(find("[data-dms-mockup-page-pan]")).toBeNull();

    await press("h");
    const layer = find("[data-dms-mockup-page-pan]");
    expect(layer).not.toBeNull();
    expect(
      find("[data-dms-mockup-canvas]")?.classList.contains("cursor-grab"),
    ).toBe(true);

    const canvas = defined(find("[data-dms-mockup-canvas]"));
    canvas.scrollTop = 200;
    await drag(layer, { x: 100, y: 300 }, { x: 100, y: 220 });
    expect(canvas.scrollTop).toBe(280);
  });
});

describe("the Hand in the Overview", () => {
  async function mountOverview(): Promise<void> {
    ({ viewer } = await mountOverviewViewer(5));
    await openOverview();
  }

  it("pans the camera with a left drag, which Select does not (fails when the Hand does not pan, or a plain drag does)", async () => {
    await mountOverview();
    const start = camera();

    await drag(overview(), { x: 100, y: 100 }, { x: 160, y: 130 });
    expect(camera()).toMatchObject({ x: start.x, y: start.y });

    await click("[data-dms-canvas-tool-hand]");
    const grab = find("[data-dms-mockup-overview-pan]");
    expect(grab).not.toBeNull();
    await drag(grab, { x: 100, y: 100 }, { x: 160, y: 130 });
    expect(camera()).toMatchObject({ x: start.x + 60, y: start.y + 30 });
  });

  it("shows the Hand while Space is held, on the Overview, whatever the tool (fails when Space pans without the toolbar saying so)", async () => {
    await mountOverview();

    await press(" ", { code: "Space" });
    expect(chosen()).toEqual(["canvas-tool-hand"]);
    window.dispatchEvent(
      new KeyboardEvent("keyup", { key: " ", code: "Space" }),
    );
    await flush();
    expect(chosen()).toEqual(["canvas-tool-pointer"]);
  });

  it("drops the Hand when Space is released after a page or the DB explorer took the Overview's place (fails when the release is ignored while the Overview is hidden, so the Hand sticks on)", async () => {
    const release = async () => {
      window.dispatchEvent(
        new KeyboardEvent("keyup", { key: " ", code: "Space" }),
      );
      await flush();
    };
    await mountOverview();

    await press(" ", { code: "Space" });
    find('[data-dms-mockup-overview-frame="p2"]')?.dispatchEvent(
      new MouseEvent("dblclick", { bubbles: true }),
    );
    await flush();
    expect(overview()).toBeNull();
    await release();
    await press("Escape");
    expect(overview()).not.toBeNull();
    expect(chosen()).toEqual(["canvas-tool-pointer"]);

    await viewer.publish(
      "state",
      mockupState({ pages: overviewPages(5), entities: [CUSTOMERS] }),
    );
    await press(" ", { code: "Space" });
    await click(
      '[data-dms-mockup-view] [aria-label="dms.mockup.view_database"]',
    );
    await flushLoaded();
    expect(find("[data-dms-mockup-database]")).not.toBeNull();
    await release();
    await press("Escape");
    expect(find("[data-dms-mockup-database]")).toBeNull();
    expect(chosen()).toEqual(["canvas-tool-pointer"]);
  });

  it("leaves Space to a focused button, which it presses (fails when holding Space swallows the key of a button)", async () => {
    await mountOverview();
    const button = defined(find("[data-dms-canvas-undo]"));
    button.removeAttribute("disabled");
    button.focus();
    const down = new KeyboardEvent("keydown", {
      key: " ",
      code: "Space",
      bubbles: true,
      cancelable: true,
    });
    button.dispatchEvent(down);
    await flush();
    expect(down.defaultPrevented).toBe(false);
    expect(chosen()).toEqual(["canvas-tool-pointer"]);
  });

  it("keeps the tool when a page opens and the Overview shows again (fails when switching resets the tool)", async () => {
    await mountOverview();
    await press("h");

    find('[data-dms-mockup-overview-frame="p2"]')?.dispatchEvent(
      new MouseEvent("dblclick", { bubbles: true }),
    );
    await flush();
    expect(overview()).toBeNull();
    expect(chosen()).toEqual(["canvas-tool-hand"]);
  });
});

describe("the tool keys in the shortcuts table", () => {
  const fired = (view: Parameters<typeof matchShortcuts>[1], key: string) =>
    matchShortcuts(new KeyboardEvent("keydown", { key }), view);

  it("choose Select on V and Hand on H in every view of the canvas, and not in the DB explorer (fails when a view misses a tool key, or the keys reach the explorer)", () => {
    for (const view of [
      "current",
      "version",
      "overview",
      "overview_version",
      "preview",
    ] as const) {
      expect(fired(view, "v"), view).toEqual(["pointer_tool"]);
      expect(fired(view, "h"), view).toEqual(["hand_tool"]);
    }
    expect(fired("database", "v")).toEqual([]);
    expect(fired("database", "h")).toEqual([]);
    expect(
      matchShortcuts(
        new KeyboardEvent("keydown", { key: "v", ctrlKey: true }),
        "current",
      ),
    ).toEqual([]);
  });
});

describe("the viewer tool's Space on its own", () => {
  async function holdSpaceThenDeactivate() {
    const isActive = ref(true);
    const host = document.createElement("div");
    let tool: ReturnType<typeof useMockupViewerTool> | undefined;
    const app = createApp(
      defineComponent({
        setup() {
          tool = useMockupViewerTool({ isPlacing: ref(false), isActive });
          return () => null;
        },
      }),
    );
    app.mount(host);
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: " ", code: "Space" }),
    );
    expect(tool?.isHand.value).toBe(true);
    isActive.value = false;
    return { tool: defined(tool), unmount: () => app.unmount() };
  }

  it("drops the Hand when Space is released after the view went inactive (fails when the release is ignored while inactive, so the Hand sticks on)", async () => {
    const { tool, unmount } = await holdSpaceThenDeactivate();

    window.dispatchEvent(
      new KeyboardEvent("keyup", { key: " ", code: "Space" }),
    );

    expect(tool.isHand.value).toBe(false);
    unmount();
  });
});
