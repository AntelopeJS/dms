// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCanvasTool } from "../layers/dms-ui/app/components/flow-canvas/useCanvasTool";
import { pointerOn } from "./helpers/canvas-input";
import {
  mountFlowCanvas,
  type MountedFlowCanvas,
} from "./helpers/canvas-input-engines";
import { defined } from "./helpers/defined";
import { drag } from "./helpers/flow-drag";
import { flush } from "./helpers/mockup-runtime";

let mounted: MountedFlowCanvas | undefined;

afterEach(() => {
  mounted?.harness.unmount();
  mounted = undefined;
});

async function mount(options: Parameters<typeof mountFlowCanvas>[0] = {}) {
  mounted = await mountFlowCanvas(options);
  return mounted;
}

function find(host: HTMLElement, selector: string): HTMLElement {
  return defined(host.querySelector<HTMLElement>(selector));
}

function press(target: HTMLElement, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

const isPressed = (host: HTMLElement, selector: string) =>
  find(host, selector).getAttribute("aria-pressed") === "true";

const POINTER_TOOL = "[data-dms-canvas-tool-pointer]";
const HAND_TOOL = "[data-dms-canvas-tool-hand]";

describe("the chrome of a flow canvas", () => {
  it("draws the shared toolbar and minimap and none of Vue Flow's stock controls (fails when the stock Controls stay or the toolbar is left out)", async () => {
    const { host } = await mount();

    expect(host.querySelector(".vue-flow__controls")).toBeNull();
    expect(host.querySelectorAll("[data-dms-canvas-toolbar]")).toHaveLength(1);
    expect(
      find(host, ".vue-flow__minimap").hasAttribute("data-dms-canvas-chrome"),
    ).toBe(true);
  });

  it("draws neither on request (fails when minimap or controls ignore their prop)", async () => {
    const { host } = await mount({
      props: { minimap: false, controls: false },
    });

    expect(host.querySelector("[data-dms-canvas-toolbar]")).toBeNull();
    expect(host.querySelector(".vue-flow__minimap")).toBeNull();
  });

  it("draws the toolbar without the minimap when only the minimap is off (fails when the minimap follows controls)", async () => {
    const { host } = await mount({ props: { minimap: false } });

    expect(host.querySelector("[data-dms-canvas-toolbar]")).not.toBeNull();
    expect(host.querySelector(".vue-flow__minimap")).toBeNull();
  });

  it("draws the toolbar slot inside the pill and the bottom-center slot nowhere (fails when the slot lands beside the pill or bottom-center still renders)", async () => {
    const { host } = await mount({
      slots: ["toolbar", "bottom-center", "bottom-left"],
    });

    expect(
      find(host, "[data-dms-canvas-toolbar]").querySelector(
        "[data-test-toolbar]",
      ),
    ).not.toBeNull();
    expect(host.querySelector("[data-test-bottom-center]")).toBeNull();
    expect(
      find(host, "[data-test-bottom-left]").closest(".vue-flow__panel"),
    ).not.toBeNull();
  });

  it("draws the bottom-center slot as a panel while the controls are off, so a consumer's own toolbar stays (fails when bottom-center is dropped with the toolbar off)", async () => {
    const { host } = await mount({
      props: { controls: false },
      slots: ["bottom-center"],
    });

    expect(
      find(host, "[data-test-bottom-center]").closest(".vue-flow__panel"),
    ).not.toBeNull();
    expect(host.querySelector("[data-dms-canvas-toolbar]")).toBeNull();
  });

  it("shows undo and redo only when the owner gives a history, and emits them (fails when they always show or never reach the owner)", async () => {
    const plain = await mount();
    expect(plain.host.querySelector("[data-dms-canvas-undo]")).toBeNull();
    plain.harness.unmount();

    const undo = vi.fn<() => void>();
    const redo = vi.fn<() => void>();
    const { host } = await mount({
      props: { canUndo: true, canRedo: true, onUndo: undo, onRedo: redo },
    });
    find(host, "[data-dms-canvas-undo]").click();
    find(host, "[data-dms-canvas-redo]").click();

    expect([undo.mock.calls.length, redo.mock.calls.length]).toEqual([1, 1]);
  });
});

describe("the zoom of a flow canvas's toolbar", () => {
  it("drives the viewport through its buttons and shows its level (fails when a button zooms around the corner, not the middle, or the level does not follow)", async () => {
    const { host, harness } = await mount();
    const middle = { x: harness.box.width / 2, y: harness.box.height / 2 };
    const worldAtMiddle = () => {
      const { x, y, zoom } = harness.camera();
      return { x: (middle.x - x) / zoom, y: (middle.y - y) / zoom };
    };
    const before = worldAtMiddle();

    find(host, "[data-dms-canvas-zoom-in]").click();
    await flush();

    expect(harness.camera().zoom).toBeCloseTo(1.5);
    expect(find(host, "[data-dms-canvas-zoom-level]").textContent).toContain(
      "150%",
    );
    expect(worldAtMiddle().x).toBeCloseTo(before.x);
    expect(worldAtMiddle().y).toBeCloseTo(before.y);

    find(host, "[data-dms-canvas-zoom-out]").click();
    find(host, "[data-dms-canvas-zoom-out]").click();
    await flush();
    expect(harness.camera().zoom).toBeCloseTo(1 / 1.5);

    find(host, "[data-dms-canvas-zoom-level]").click();
    await flush();
    expect(harness.camera().zoom).toBe(1);
    expect(worldAtMiddle().x).toBeCloseTo(before.x);
  });

  it("stops at the bounds the consumer set on Vue Flow, not the shared ones (fails when the camera clamps to the shared zoom range)", async () => {
    const { host, harness } = await mount({
      props: { minZoom: 0.5, maxZoom: 4 },
    });

    for (let step = 0; step < 6; step += 1) {
      find(host, "[data-dms-canvas-zoom-out]").click();
    }
    await flush();
    expect(harness.camera().zoom).toBe(0.5);

    for (let step = 0; step < 12; step += 1) {
      find(host, "[data-dms-canvas-zoom-in]").click();
    }
    await flush();
    expect(harness.camera().zoom).toBe(4);
  });

  it("fits the graph through Vue Flow's own fit, never above 100%, from its button (fails when fit is not Vue Flow's or lets a small graph zoom past 100%)", async () => {
    const { host, store } = await mount();
    const fit = vi.spyOn(store(), "fitView").mockResolvedValue(true);

    find(host, "[data-dms-canvas-fit]").click();

    expect(fit).toHaveBeenCalledExactlyOnceWith({ maxZoom: 1, padding: 0.15 });
  });
});

describe("the fit of a flow canvas the owner frames", () => {
  it("runs the owner's fit on the Fit button and on Shift+1 in place of Vue Flow's (fails when the prop is ignored or Vue Flow's fit still runs)", async () => {
    const ownFit = vi.fn<() => void>();
    const { host, canvasRoot, store } = await mount({ props: { fit: ownFit } });
    const stockFit = vi.spyOn(store(), "fitView").mockResolvedValue(true);

    find(host, "[data-dms-canvas-fit]").click();
    press(canvasRoot, { key: "&", code: "Digit1", shiftKey: true });

    expect(ownFit).toHaveBeenCalledTimes(2);
    expect(stockFit).not.toHaveBeenCalled();
  });
});

describe("the keys of a flow canvas", () => {
  it("picks the tools with V and H and takes Space for the Hand while it is down (fails when the keys are not read on the canvas or Space sticks)", async () => {
    const { host, canvasRoot } = await mount();
    expect(isPressed(host, POINTER_TOOL)).toBe(true);

    expect(press(canvasRoot, { key: "h", code: "KeyH" }).defaultPrevented).toBe(
      true,
    );
    await flush();
    expect(isPressed(host, HAND_TOOL)).toBe(true);

    press(canvasRoot, { key: "v", code: "KeyV" });
    await flush();
    expect(isPressed(host, POINTER_TOOL)).toBe(true);

    press(canvasRoot, { key: " ", code: "Space" });
    await flush();
    expect(isPressed(host, HAND_TOOL)).toBe(true);
    window.dispatchEvent(new KeyboardEvent("keyup", { code: "Space" }));
    await flush();
    expect(isPressed(host, POINTER_TOOL)).toBe(true);
  });

  it("resets to 100% with Shift+0 and fits with Shift+1, both by the place of the key (fails when a key reaches no camera, or is read by its character, which a French keyboard types differently)", async () => {
    const { host, canvasRoot, harness, store } = await mount();
    const fit = vi.spyOn(store(), "fitView").mockResolvedValue(true);
    find(host, "[data-dms-canvas-zoom-in]").click();
    await flush();

    press(canvasRoot, { key: ")", code: "Digit0", shiftKey: true });
    await flush();
    expect(harness.camera().zoom).toBe(1);

    press(canvasRoot, { key: "&", code: "Digit1", shiftKey: true });
    expect(fit).toHaveBeenCalledExactlyOnceWith({ maxZoom: 1, padding: 0.15 });
  });

  it("undoes with ⌘Z and redoes with ⌘⇧Z only when the owner gives a history (fails when a key fires with no history or the shift is ignored)", async () => {
    const undo = vi.fn<() => void>();
    const redo = vi.fn<() => void>();
    const { canvasRoot } = await mount({
      props: { canUndo: true, canRedo: true, onUndo: undo, onRedo: redo },
    });

    press(canvasRoot, { key: "z", code: "KeyZ", metaKey: true });
    press(canvasRoot, {
      key: "z",
      code: "KeyZ",
      metaKey: true,
      shiftKey: true,
    });

    expect([undo.mock.calls.length, redo.mock.calls.length]).toEqual([1, 1]);
  });

  it("leaves ⌘Z to the owner while nothing is to be undone (fails when the key emits undo with canUndo false)", async () => {
    const undo = vi.fn<() => void>();
    const { canvasRoot } = await mount({
      props: { canUndo: false, canRedo: false, onUndo: undo },
    });

    press(canvasRoot, { key: "z", code: "KeyZ", metaKey: true });

    expect(undo).not.toHaveBeenCalled();
  });

  it("leaves ⌘Z and ⌘⇧Z alone when the owner gives no history, so its own handler gets them (fails when the canvas prevents the key with canUndo unset)", async () => {
    const { canvasRoot } = await mount();

    const undo = press(canvasRoot, { key: "z", code: "KeyZ", metaKey: true });
    const redo = press(canvasRoot, {
      key: "z",
      code: "KeyZ",
      metaKey: true,
      shiftKey: true,
    });

    expect([undo.defaultPrevented, redo.defaultPrevented]).toEqual([
      false,
      false,
    ]);
  });

  it("takes no key typed in a field (fails when H in a name field switches the tool)", async () => {
    const { host, canvasRoot } = await mount();
    const field = document.createElement("input");
    canvasRoot.append(field);

    const event = press(field, { key: "h", code: "KeyH" });
    await flush();

    expect(event.defaultPrevented).toBe(false);
    expect(isPressed(host, POINTER_TOOL)).toBe(true);
  });

  it("takes focus when the canvas is pressed, where the keys are read (fails when the pane is pressed and the root stays unfocused)", async () => {
    const { canvasRoot, host } = await mount();

    find(host, ".vue-flow__pane").dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
    );

    expect(document.activeElement).toBe(canvasRoot);
  });
});

describe("a drag on the pane of a flow canvas", () => {
  async function dragged(
    setup: (mountedCanvas: MountedFlowCanvas) => Promise<void> | void,
    button = 0,
  ) {
    const canvas = await mount();
    await setup(canvas);
    await flush();
    const before = canvas.harness.camera();
    await drag(find(canvas.host, ".vue-flow__viewport"), button, 300, 80);
    await flush();
    const after = canvas.harness.camera();
    return { x: after.x - before.x, y: after.y - before.y };
  }

  it("does not move the view with Select, the default tool (fails when a left drag pans with Select)", async () => {
    expect(await dragged(() => undefined)).toEqual({ x: 0, y: 0 });
  });

  it("lets the consumer's pan-on-drag decide the Select drag, and the Hand pan anyway (fails when the canvas overwrites the consumer's value)", async () => {
    const open = await mount({ props: { panOnDrag: true } });
    await flush();
    const before = open.harness.camera();
    await drag(find(open.host, ".vue-flow__viewport"), 0, 300, 80);
    await flush();
    expect(open.harness.camera().x - before.x).toBe(80);
    open.harness.unmount();

    const shut = await mount({ props: { panOnDrag: false } });
    find(shut.host, HAND_TOOL).click();
    await flush();
    const rest = shut.harness.camera();
    await drag(find(shut.host, ".vue-flow__viewport"), 0, 300, 80);
    await flush();
    expect(shut.harness.camera().x - rest.x).toBe(80);
  });

  it("moves the view with the middle button whatever the tool (fails when only the Hand pans on a middle drag)", async () => {
    expect(await dragged(() => undefined, 1)).toEqual({ x: 80, y: 80 });
  });

  it("moves the view with the Hand chosen in the toolbar (fails when the Hand tool only changes its look)", async () => {
    const moved = await dragged(({ host }) => {
      find(host, HAND_TOOL).click();
    });

    expect(moved).toEqual({ x: 80, y: 80 });
  });

  it("reads the tool it is given, which another canvas shares: the Hand chosen there pans here, and the toolbar here chooses on it (fails when the canvas keeps a tool of its own)", async () => {
    const shared = useCanvasTool();
    shared.choose("hand");
    const { host, harness } = await mount({ props: { tool: shared } });
    await flush();
    expect(isPressed(host, HAND_TOOL)).toBe(true);
    const before = harness.camera();
    await drag(find(host, ".vue-flow__viewport"), 0, 300, 80);
    await flush();
    expect(harness.camera().x - before.x).toBe(80);

    find(host, POINTER_TOOL).click();
    await flush();
    expect(shared.tool.value).toBe("pointer");
  });

  it("moves the view while Space is held and stops when it is let go (fails when Space does not reach the pan or sticks)", async () => {
    const space = await mount();
    press(space.canvasRoot, { key: " ", code: "Space" });
    await flush();
    const before = space.harness.camera();
    await drag(find(space.host, ".vue-flow__viewport"), 0, 300, 80);
    await flush();
    expect(space.harness.camera().x - before.x).toBe(80);

    window.dispatchEvent(new KeyboardEvent("keyup", { code: "Space" }));
    await flush();
    const rest = space.harness.camera();
    await drag(find(space.host, ".vue-flow__viewport"), 0, 300, 80);
    await flush();
    expect(space.harness.camera()).toEqual(rest);
  });

  it("lets nodes drag under Select and not under the Hand, unless the consumer fixed them (fails when the tool never reaches nodesDraggable)", async () => {
    const { host, store } = await mount();
    expect(store().nodesDraggable).toBe(true);

    find(host, HAND_TOOL).click();
    await flush();
    expect(store().nodesDraggable).toBe(false);

    find(host, POINTER_TOOL).click();
    await flush();
    expect(store().nodesDraggable).toBe(true);

    const fixed = await mount({ props: { nodesDraggable: false } });
    await flush();
    expect(fixed.store().nodesDraggable).toBe(false);
  });

  it("keeps the wheel with the shared handler even when the pane is pointed at (fails when Vue Flow's own wheel zoom is on)", async () => {
    const { harness } = await mount();
    const pointer = pointerOn(harness.box);

    const event = await harness.wheel({
      deltaY: 40,
      clientX: pointer.x,
      clientY: pointer.y,
    });

    expect(event.defaultPrevented).toBe(true);
    expect(harness.camera().zoom).toBe(1);
  });
});

it("opens a small graph at 100%, as the Fit button frames it (fails when the first fit goes up to the canvas's largest zoom)", async () => {
  const sizeOf = (viewport: number, node: number) =>
    function (this: HTMLElement) {
      return this.classList.contains("vue-flow__node") ? node : viewport;
    };
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
    sizeOf(1200, 150),
  );
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(
    sizeOf(800, 40),
  );
  const { host, harness, store } = await mount({
    props: {
      fitViewOnInit: true,
      nodes: [{ id: "users", position: { x: 40, y: 40 }, data: {} }],
    },
  });
  vi.stubGlobal(
    "DOMMatrixReadOnly",
    class {
      m22 = 1;
    },
  );
  store().updateNodeDimensions([
    {
      id: "users",
      nodeElement: defined(
        host.querySelector<HTMLDivElement>(".vue-flow__node"),
      ),
      forceUpdate: true,
    },
  ]);
  await flush();
  expect(harness.camera()).toEqual({ x: 485, y: 340, zoom: 1 });
});
