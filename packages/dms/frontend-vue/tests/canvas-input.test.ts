// @vitest-environment jsdom
import { createApp, h, nextTick, ref, type App } from "vue";
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import type { CanvasCamera } from "../layers/dms-ui/app/components/flow-canvas/canvasCamera";
import { wheelIntent } from "../layers/dms-ui/app/components/flow-canvas/canvasWheel";
import {
  useCanvasInput,
  type CanvasInputOptions,
} from "../layers/dms-ui/app/components/flow-canvas/useCanvasInput";
import {
  useCanvasTool,
  type CanvasTool,
} from "../layers/dms-ui/app/components/flow-canvas/useCanvasTool";
import { defined } from "./helpers/defined";

/** A camera that records what the handler asked of it. */
function recordingCamera() {
  return {
    zoom: ref(1),
    step: vi.fn<CanvasCamera["step"]>(),
    fit: vi.fn<CanvasCamera["fit"]>(),
    reset: vi.fn<CanvasCamera["reset"]>(),
    panBy: vi.fn<CanvasCamera["panBy"]>(),
    zoomBy: vi.fn<CanvasCamera["zoomBy"]>(),
  };
}

interface Mounted {
  host: HTMLElement;
  surface: HTMLElement;
  camera: ReturnType<typeof recordingCamera>;
  tool: CanvasTool;
  undo: Mock<() => void>;
  redo: Mock<() => void>;
}

const apps: App[] = [];

afterEach(() => {
  for (const mounted of apps.splice(0)) mounted.unmount();
  document.body.replaceChildren();
});

/** Mounts a canvas with `markup` inside it, whose camera records what the handler asked of it. */
async function mountCanvas(
  options: Partial<Pick<CanvasInputOptions, "pansItself" | "hasKeys">> = {},
  markup = "",
): Promise<Mounted> {
  const camera = recordingCamera();
  const tool = useCanvasTool();
  const undo = vi.fn<() => void>();
  const redo = vi.fn<() => void>();
  const host = document.createElement("div");
  document.body.append(host);
  const app = createApp({
    setup() {
      const target = ref<HTMLElement>();
      useCanvasInput({
        target,
        camera,
        tool,
        onUndo: undo,
        onRedo: redo,
        ...options,
      });
      return () => h("div", { ref: target, tabindex: 0, innerHTML: markup });
    },
  });
  apps.push(app);
  app.mount(host);
  await nextTick();
  const surface = defined(host.firstElementChild);
  if (!(surface instanceof HTMLElement)) throw new Error("no canvas");
  surface.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 600);
  return { host, surface, camera, tool, undo, redo };
}

function key(
  on: Element,
  init: KeyboardEventInit,
  type: "keydown" | "keyup" = "keydown",
): KeyboardEvent {
  const event = new KeyboardEvent(type, {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  on.dispatchEvent(event);
  return event;
}

function pointer(
  on: Element,
  type: string,
  init: MouseEventInit & { pointerId?: number } = {},
): void {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  Object.defineProperty(event, "pointerId", { value: init.pointerId ?? 1 });
  on.dispatchEvent(event);
}

function wheel(on: Element, init: WheelEventInit): WheelEvent {
  const event = new WheelEvent("wheel", {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  on.dispatchEvent(event);
  return event;
}

function gesture(
  on: Element,
  type: string,
  fields: { scale: number; clientX: number; clientY: number },
): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, fields);
  on.dispatchEvent(event);
  return event;
}

describe("a wheel event read as an intent", () => {
  const size = { width: 1000, height: 600 };
  const base = {
    deltaX: 0,
    deltaY: 0,
    deltaMode: 0,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    clientX: 300,
    clientY: 200,
  };

  it("reads a real wheel event's deltas, which are not its own properties (fails when the event is spread into a plain object)", () => {
    const event = new WheelEvent("wheel", {
      deltaX: 4,
      deltaY: -8,
      ctrlKey: true,
      clientX: 10,
      clientY: 20,
    });

    expect(wheelIntent(event, size)).toEqual({
      kind: "zoom",
      factor: Math.exp(0.08),
      at: { x: 10, y: 20 },
    });
  });

  it("zooms on Ctrl and on ⌘ by the vertical delta alone, even with Shift (fails when Shift turns a pinch sideways and it stops zooming)", () => {
    const ctrl = wheelIntent({ ...base, ctrlKey: true, deltaY: 10 }, size);
    const shifted = wheelIntent(
      { ...base, metaKey: true, shiftKey: true, deltaY: 10 },
      size,
    );

    expect(ctrl).toMatchObject({ kind: "zoom", factor: Math.exp(-0.1) });
    expect(shifted).toMatchObject({ kind: "zoom", factor: Math.exp(-0.1) });
  });

  it("hands panBy the way the fingers move, which is against the scroll's delta (fails when a scroll down carries the content down)", () => {
    expect(wheelIntent({ ...base, deltaX: 5, deltaY: 12 }, size)).toEqual({
      kind: "pan",
      dx: -5,
      dy: -12,
    });
  });
});

describe("the wheel", () => {
  it("pans a plain wheel and zooms around the pointer on Ctrl, and always keeps the browser from scrolling or zooming its page (fails when a wheel is left to the browser)", async () => {
    const { surface, camera } = await mountCanvas();

    const scrolled = wheel(surface, { deltaY: 40, clientX: 5, clientY: 6 });
    const pinched = wheel(surface, {
      ctrlKey: true,
      deltaY: -10,
      clientX: 300,
      clientY: 200,
    });

    expect(scrolled.defaultPrevented).toBe(true);
    expect(pinched.defaultPrevented).toBe(true);
    expect(camera.panBy).toHaveBeenCalledWith(0, -40);
    expect(camera.zoomBy).toHaveBeenCalledWith(Math.exp(0.1), {
      x: 300,
      y: 200,
    });
  });

  it("measures a page-counting wheel against the canvas's own height (fails when the height is the window's or zero)", async () => {
    const { surface, camera } = await mountCanvas();

    wheel(surface, { deltaY: 1, deltaMode: 2 });

    expect(camera.panBy).toHaveBeenCalledWith(0, -600);
  });

  it("holds back the browser's page zoom over the toolbar and the minimap and moves no camera (fails when a pinch over the chrome zooms the canvas or the page)", async () => {
    const { surface, camera } = await mountCanvas(
      {},
      '<div data-dms-canvas-chrome><button id="inside"></button></div>',
    );
    const chrome = defined(surface.querySelector("#inside"));

    const pinched = wheel(chrome, { ctrlKey: true, deltaY: -20 });
    wheel(chrome, { deltaY: 20 });

    expect(pinched.defaultPrevented).toBe(true);
    expect(camera.zoomBy).not.toHaveBeenCalled();
    expect(camera.panBy).not.toHaveBeenCalled();
  });

  it("leaves a plain wheel over a scrollable node to the node, and still holds back the page zoom (fails when a node's own scroll pans the canvas)", async () => {
    const { surface, camera } = await mountCanvas(
      {},
      '<div class="nowheel"><span id="inside"></span></div>',
    );
    const inside = defined(surface.querySelector("#inside"));

    const scrolled = wheel(inside, { deltaY: 30 });
    const pinched = wheel(inside, { ctrlKey: true, deltaY: 30 });

    expect(scrolled.defaultPrevented).toBe(false);
    expect(pinched.defaultPrevented).toBe(true);
    expect(camera.panBy).not.toHaveBeenCalled();
    expect(camera.zoomBy).not.toHaveBeenCalled();
  });
});

describe("a Safari pinch", () => {
  it("zooms by the change of the gesture's scale since the last event, around the gesture (fails when the absolute scale is applied at every event)", async () => {
    const { surface, camera } = await mountCanvas();

    const started = gesture(surface, "gesturestart", {
      scale: 1,
      clientX: 400,
      clientY: 250,
    });
    gesture(surface, "gesturechange", {
      scale: 1.2,
      clientX: 400,
      clientY: 250,
    });
    gesture(surface, "gesturechange", {
      scale: 1.5,
      clientX: 410,
      clientY: 255,
    });
    const ended = gesture(surface, "gestureend", {
      scale: 1.5,
      clientX: 410,
      clientY: 255,
    });

    expect(started.defaultPrevented).toBe(true);
    expect(ended.defaultPrevented).toBe(true);
    expect(camera.zoomBy).toHaveBeenCalledTimes(2);
    expect(camera.zoomBy.mock.calls[0]).toEqual([1.2, { x: 400, y: 250 }]);
    expect(camera.zoomBy.mock.calls[1]?.[0]).toBeCloseTo(1.25);
  });

  it("starts from scale 1 again for the next gesture (fails when the last scale is kept between gestures)", async () => {
    const { surface, camera } = await mountCanvas();
    const at = { clientX: 1, clientY: 2 };

    gesture(surface, "gesturestart", { scale: 1, ...at });
    gesture(surface, "gesturechange", { scale: 2, ...at });
    gesture(surface, "gesturestart", { scale: 1, ...at });
    gesture(surface, "gesturechange", { scale: 1.5, ...at });

    expect(camera.zoomBy.mock.calls.map(([factor]) => factor)).toEqual([
      2, 1.5,
    ]);
  });
});

describe("dragging the view", () => {
  it("pans with the middle button whatever the tool, and never with a left drag under Select (fails when a left drag pans while Select is chosen)", async () => {
    const { surface, camera } = await mountCanvas();

    pointer(surface, "pointerdown", { button: 0, clientX: 10, clientY: 10 });
    pointer(surface, "pointermove", { clientX: 40, clientY: 30 });
    pointer(surface, "pointerup", {});
    expect(camera.panBy).not.toHaveBeenCalled();

    pointer(surface, "pointerdown", { button: 1, clientX: 100, clientY: 100 });
    pointer(surface, "pointermove", { clientX: 130, clientY: 90 });
    pointer(surface, "pointermove", { clientX: 135, clientY: 95 });
    pointer(surface, "pointerup", {});
    pointer(surface, "pointermove", { clientX: 200, clientY: 200 });

    expect(camera.panBy.mock.calls).toEqual([
      [30, -10],
      [5, 5],
    ]);
  });

  it("pans with a left drag while the Hand is chosen or Space is held (fails when either is ignored)", async () => {
    const { surface, camera, tool } = await mountCanvas();
    tool.choose("hand");

    pointer(surface, "pointerdown", { button: 0, clientX: 0, clientY: 0 });
    pointer(surface, "pointermove", { clientX: 7, clientY: 9 });
    pointer(surface, "pointerup", {});
    tool.choose("pointer");
    tool.isSpaceHeld.value = true;
    pointer(surface, "pointerdown", { button: 0, clientX: 0, clientY: 0 });
    pointer(surface, "pointermove", { clientX: 3, clientY: 4 });

    expect(camera.panBy.mock.calls).toEqual([
      [7, 9],
      [3, 4],
    ]);
  });

  it("focuses the canvas when a drag begins, so the keys of the page read there after it (fails when a Hand drag leaves the focus where it was)", async () => {
    const { surface, tool } = await mountCanvas();
    tool.choose("hand");
    expect(document.activeElement).not.toBe(surface);

    pointer(surface, "pointerdown", { button: 0, clientX: 0, clientY: 0 });

    expect(document.activeElement).toBe(surface);
  });

  it("binds no drag for an engine that pans itself (fails when Vue Flow would pan twice)", async () => {
    const { surface, camera, tool } = await mountCanvas({ pansItself: true });
    tool.choose("hand");

    pointer(surface, "pointerdown", { button: 1, clientX: 0, clientY: 0 });
    pointer(surface, "pointermove", { clientX: 7, clientY: 9 });

    expect(camera.panBy).not.toHaveBeenCalled();
  });

  it("does not start a drag on the toolbar or the minimap (fails when a press on the chrome pans the canvas)", async () => {
    const { surface, camera } = await mountCanvas(
      {},
      '<div data-dms-canvas-chrome><button id="inside"></button></div>',
    );
    const inside = defined(surface.querySelector("#inside"));

    pointer(inside, "pointerdown", { button: 1, clientX: 0, clientY: 0 });
    pointer(surface, "pointermove", { clientX: 7, clientY: 9 });

    expect(camera.panBy).not.toHaveBeenCalled();
  });
});

describe("the keys", () => {
  it("choose the tool, fit, reset and call the owner's undo and redo (fails when a key is not wired to its action)", async () => {
    const { surface, camera, tool, undo, redo } = await mountCanvas();

    key(surface, { key: "h" });
    expect(tool.tool.value).toBe("hand");
    key(surface, { key: "v" });
    expect(tool.tool.value).toBe("pointer");
    key(surface, { key: "!", code: "Digit1", shiftKey: true });
    key(surface, { key: ")", code: "Digit0", shiftKey: true });
    key(surface, { key: "z", metaKey: true });
    key(surface, { key: "z", metaKey: true, shiftKey: true });

    expect(camera.fit).toHaveBeenCalledOnce();
    expect(camera.reset).toHaveBeenCalledOnce();
    expect(undo).toHaveBeenCalledOnce();
    expect(redo).toHaveBeenCalledOnce();
  });

  it("are never taken from a field or a dialog (fails when typing H in an input switches to the Hand)", async () => {
    const { surface, tool } = await mountCanvas(
      {},
      '<input id="field"><div role="dialog"><span id="dialog"></span></div>',
    );

    const typed = key(defined(surface.querySelector("#field")), { key: "h" });
    const inDialog = key(defined(surface.querySelector("#dialog")), {
      key: "h",
    });

    expect(typed.defaultPrevented).toBe(false);
    expect(inDialog.defaultPrevented).toBe(false);
    expect(tool.tool.value).toBe("pointer");
  });

  it("are read on a canvas a dialog holds, and still not in a dialog over that canvas (fails when a canvas in a modal ignores its keys)", async () => {
    const { host, surface, tool } = await mountCanvas(
      {},
      '<div role="dialog"><span id="dialog"></span></div>',
    );
    host.setAttribute("role", "dialog");

    key(defined(surface.querySelector("#dialog")), { key: "h" });
    expect(tool.tool.value).toBe("pointer");
    key(surface, { key: "h" });
    expect(tool.tool.value).toBe("hand");
    key(surface, { key: " ", code: "Space" });
    expect(tool.isSpaceHeld.value).toBe(true);
  });

  it("leave undo and redo to the browser when the owner gave none (fails when ⌘Z is swallowed with nothing to undo)", async () => {
    const { surface } = await mountCanvas();
    const withoutOwner = await mountCanvasWithoutHistory();

    expect(key(surface, { key: "z", metaKey: true }).defaultPrevented).toBe(
      true,
    );
    expect(
      key(withoutOwner, { key: "z", metaKey: true }).defaultPrevented,
    ).toBe(false);
  });

  it("read the owner's undo at every press, so a history that comes later is taken from then on (fails when the owner's undo is read once at setup)", async () => {
    const undo = ref<(() => void) | undefined>();
    const host = document.createElement("div");
    document.body.append(host);
    const app = createApp({
      setup() {
        const target = ref<HTMLElement>();
        useCanvasInput({
          target,
          camera: recordingCamera(),
          tool: useCanvasTool(),
          onUndo: undo,
        });
        return () => h("div", { ref: target, tabindex: 0 });
      },
    });
    apps.push(app);
    app.mount(host);
    await nextTick();
    const surface = defined(host.querySelector<HTMLElement>("div"));

    const before = key(surface, { key: "z", metaKey: true });
    const called = vi.fn<() => void>();
    undo.value = called;
    const after = key(surface, { key: "z", metaKey: true });

    expect([before.defaultPrevented, after.defaultPrevented]).toEqual([
      false,
      true,
    ]);
    expect(called).toHaveBeenCalledOnce();
  });

  it("are not read at all for a canvas whose owner has its own handler (fails when hasKeys false still switches the tool or holds Space)", async () => {
    const { surface, tool } = await mountCanvas({ hasKeys: false });

    key(surface, { key: "h" });
    key(surface, { key: " ", code: "Space" });

    expect(tool.tool.value).toBe("pointer");
    expect(tool.isSpaceHeld.value).toBe(false);
  });
});

async function mountCanvasWithoutHistory(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const tool = useCanvasTool();
  const camera = recordingCamera();
  const second = createApp({
    setup() {
      const target = ref<HTMLElement>();
      useCanvasInput({ target, camera, tool });
      return () => h("div", { ref: target, tabindex: 0 });
    },
  });
  apps.push(second);
  second.mount(host);
  await nextTick();
  return defined(host.querySelector<HTMLElement>("div"));
}

describe("holding Space", () => {
  it("turns the Hand on while it is down and off when it comes up, even if it comes up outside the canvas (fails when the Hand sticks)", async () => {
    const { surface, tool } = await mountCanvas();

    const down = key(surface, { key: " ", code: "Space" });
    expect(tool.isSpaceHeld.value).toBe(true);
    expect(tool.isHand.value).toBe(true);
    expect(down.defaultPrevented).toBe(true);
    key(document.body, { key: " ", code: "Space" }, "keyup");
    await nextTick();

    expect(tool.isSpaceHeld.value).toBe(false);
    expect(tool.isHand.value).toBe(false);
  });

  it("lets go when the window loses the focus (fails when Alt-tabbing with Space down leaves the Hand on)", async () => {
    const { surface, tool } = await mountCanvas();
    key(surface, { key: " ", code: "Space" });

    window.dispatchEvent(new Event("blur"));

    expect(tool.isSpaceHeld.value).toBe(false);
  });

  it("is a button's, a link's and a field's own and does not hold the Hand there (fails when Space on the focused toolbar button holds the Hand)", async () => {
    const { surface, tool } = await mountCanvas(
      {},
      '<button id="button"></button><a href="/x" id="link"></a><input id="field">',
    );

    for (const id of ["#button", "#link", "#field"]) {
      const pressed = key(defined(surface.querySelector(id)), {
        key: " ",
        code: "Space",
      });
      expect(pressed.defaultPrevented, id).toBe(false);
    }

    expect(tool.isSpaceHeld.value).toBe(false);
  });
});
