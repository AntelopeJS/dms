import {
  computed,
  createApp,
  h,
  nextTick,
  ref,
  shallowRef,
  type App,
  type ShallowUnwrapRef,
} from "vue";
import type { VueFlowStore } from "@vue-flow/core";
import { vi } from "vitest";
import {
  CANVAS_ZOOM,
  ZOOM_STEP,
  zoomAt,
  type CanvasCamera,
  type CanvasView,
} from "../../layers/dms-ui/app/components/flow-canvas/canvasCamera";
import FlowCanvas from "../../layers/dms-ui/app/components/flow-canvas/FlowCanvas.vue";
import { useCanvasInput } from "../../layers/dms-ui/app/components/flow-canvas/useCanvasInput";
import { useCanvasTool } from "../../layers/dms-ui/app/components/flow-canvas/useCanvasTool";
import { LINE_PX, type Box, type CanvasHarness } from "./canvas-input";
import { defined } from "./defined";
import { flush, stubMockupRuntime } from "./mockup-runtime";
import { CANVAS_SIZE, mountTab, type CanvasTab } from "./mockup-mode-canvas";
import { MOCKUP_UI_STUBS } from "./mockup-ui-stubs";
import {
  mountOverviewViewer,
  overviewDriver,
  VIEWPORT,
} from "./mockup-overview";

/** Where the chrome of a canvas is: the shared toolbar and minimap, and Vue Flow's own minimap. */
const CHROME = ["[data-dms-canvas-chrome]", ".vue-flow__minimap"].join(", ");

/** The toolbar and the minimap inside `host`. */
function chromeOf(host: HTMLElement): HTMLElement[] {
  return [...host.querySelectorAll<HTMLElement>(CHROME)];
}

function wheelEvent(init: WheelEventInit): WheelEvent {
  return new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init });
}

/** A mounted canvas, driven through its harness. */
export interface MountedCanvas {
  harness: CanvasHarness;
}

type ExposedFlowStore = ShallowUnwrapRef<VueFlowStore>;

/** A mounted Vue Flow canvas: its element, the host around it, and the harness. */
export interface MountedFlowCanvas extends MountedCanvas {
  host: HTMLElement;
  canvasRoot: HTMLElement;
  /** What the component exposes: Vue Flow's store, as a component's `ref` reads it, its refs unwrapped. */
  store: () => ExposedFlowStore;
}

/** What a test sets on the canvas, with the Vue Flow attributes it passes through. */
type FlowCanvasProps = Partial<InstanceType<typeof FlowCanvas>["$props"]> &
  Readonly<{
    minZoom?: number;
    maxZoom?: number;
    nodesDraggable?: boolean;
    panOnDrag?: boolean;
  }>;

/** The slots a test fills, each with a marker element. */
type FlowCanvasSlot = "toolbar" | "bottom-center" | "bottom-left";

/** The zoom the mockup's canvases and the Vue Flow canvases may be at. */
const ZOOM_BOUNDS = { min: 0.02, max: 2 } as const;

/** The Overview of a mockup, read through the transform of its world. */
export async function mountOverviewCanvas(): Promise<MountedCanvas> {
  const mounted = await mountOverviewViewer(3, [], { name: "demo" });
  const driver = overviewDriver(() => mounted.viewer);
  await driver.measure();
  const box = {
    left: 0,
    top: 0,
    width: VIEWPORT.width,
    height: VIEWPORT.height,
  };
  const canvas = defined(driver.overview());
  canvas.getBoundingClientRect = () =>
    new DOMRect(box.left, box.top, box.width, box.height);
  return {
    harness: {
      name: "overview",
      box,
      bounds: ZOOM_BOUNDS,
      chrome: () => chromeOf(mounted.viewer.host),
      wheel: async (init, target = canvas) => {
        const event = wheelEvent(init);
        target.dispatchEvent(event);
        await flush();
        return event;
      },
      camera: driver.camera,
      unmount: () => {
        mounted.viewer.unmount();
        vi.unstubAllGlobals();
      },
    },
  };
}

/** The zoom the Design system's canvas keeps: no input takes it under 25%. */
const DESIGN_BOUNDS = { min: 0.25, max: 2 } as const;

async function mountTabCanvas(
  tab: CanvasTab,
  name: string,
  bounds: { min: number; max: number },
): Promise<MountedCanvas> {
  const mounted = await mountTab(tab);
  const box = { left: 0, top: 0, ...CANVAS_SIZE };
  return {
    harness: {
      name,
      box,
      bounds,
      chrome: () => chromeOf(mounted.viewer.host),
      wheel: async (init, target = mounted.canvas) => {
        const event = wheelEvent(init);
        target.dispatchEvent(event);
        await flush();
        return event;
      },
      camera: mounted.camera,
      unmount: mounted.unmount,
    },
  };
}

/** The Components tab's canvas of cards, read through the transform of its world. */
export const mountComponentsCanvas = (): Promise<MountedCanvas> =>
  mountTabCanvas("components", "components", ZOOM_BOUNDS);

/** The Design system tab's canvas, whose zoom floor is 25%. */
export const mountDesignCanvas = (): Promise<MountedCanvas> =>
  mountTabCanvas("design", "design system", DESIGN_BOUNDS);

/** The canvas of the page's frame in its box on the screen, and the padding around the frame. */
const PAGE_BOX: Box = {
  left: 100,
  top: 50,
  width: VIEWPORT.width,
  height: VIEWPORT.height,
};
const PAGE_FRAME_WIDTH = 1280;
const PAGE_PADDING = 24;
const PAGE_HEIGHT = 30000;

/**
 * A single page of a mockup, zoomed in once so the frame is wider than the
 * canvas and scrolls both ways. jsdom lays nothing out, so the canvas gets the
 * scroll box of a browser: offsets clamped to the content, the frame centred
 * while it is narrower than the canvas, and the scrolling of a wheel event
 * nobody prevented, down the canvas and sideways only where it is not clipped.
 */
export async function mountPageCanvas(): Promise<MountedCanvas> {
  const mounted = await mountOverviewViewer(1, [], {
    name: "demo",
    page: "p1",
  });
  const { viewer } = mounted;
  const driver = overviewDriver(() => viewer);
  await driver.measure();
  const canvas = defined(
    viewer.host.querySelector<HTMLElement>("[data-dms-mockup-canvas]"),
  );
  const stage = defined(viewer.iframe.parentElement);
  const scaleNow = () =>
    Number(/scale\(([\d.e-]+)\)/.exec(stage.style.transform)?.[1]);
  const scroll = { left: 0, top: 0 };
  const range = () => ({
    left: Math.max(
      0,
      PAGE_FRAME_WIDTH * scaleNow() + PAGE_PADDING * 2 - PAGE_BOX.width,
    ),
    top: Math.max(
      0,
      PAGE_HEIGHT * scaleNow() + PAGE_PADDING * 2 - PAGE_BOX.height,
    ),
  });
  const clamped = (value: number, max: number) =>
    Math.min(max, Math.max(0, value));
  Object.defineProperty(canvas, "scrollLeft", {
    configurable: true,
    get: () => scroll.left,
    set: (value: number) => {
      scroll.left = clamped(value, range().left);
    },
  });
  Object.defineProperty(canvas, "scrollTop", {
    configurable: true,
    get: () => scroll.top,
    set: (value: number) => {
      scroll.top = clamped(value, range().top);
    },
  });
  canvas.getBoundingClientRect = () =>
    new DOMRect(PAGE_BOX.left, PAGE_BOX.top, PAGE_BOX.width, PAGE_BOX.height);
  stage.getBoundingClientRect = () => {
    const width = PAGE_FRAME_WIDTH * scaleNow();
    const centring = Math.max(0, (PAGE_BOX.width - width) / 2);
    return new DOMRect(
      PAGE_BOX.left + PAGE_PADDING + centring - scroll.left,
      PAGE_BOX.top + PAGE_PADDING - scroll.top,
      width,
      0,
    );
  };
  defined(
    viewer.host.querySelector<HTMLElement>("[data-dms-canvas-zoom-in]"),
  ).click();
  await flush();
  const room = range();
  scroll.left = room.left / 2;
  scroll.top = room.top / 2;
  return {
    harness: {
      name: "page",
      box: PAGE_BOX,
      bounds: ZOOM_BOUNDS,
      chrome: () => chromeOf(viewer.host),
      wheel: async (init, target = canvas) => {
        const event = wheelEvent(init);
        target.dispatchEvent(event);
        await flush();
        if (target === canvas && !event.defaultPrevented) {
          const unit =
            init.deltaMode === 1
              ? LINE_PX
              : init.deltaMode === 2
                ? PAGE_BOX.height
                : 1;
          canvas.scrollTop += (init.deltaY ?? 0) * unit;
          if (!canvas.classList.contains("overflow-x-hidden")) {
            canvas.scrollLeft += (init.deltaX ?? 0) * unit;
          }
        }
        return event;
      },
      camera: () => {
        const origin = stage.getBoundingClientRect();
        return {
          x: origin.left - PAGE_BOX.left,
          y: origin.top - PAGE_BOX.top,
          zoom: scaleNow(),
        };
      },
      unmount: () => {
        viewer.unmount();
        vi.unstubAllGlobals();
      },
    },
  };
}

const MAC_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";

/** The box a Vue Flow canvas is measured in: jsdom lays nothing out. */
const FLOW_BOX: Box = { left: 0, top: 0, width: 1200, height: 800 };

/**
 * `FlowCanvas` as the mockup's DB diagram uses it, with its viewport read
 * through `useVueFlow`'s store; on a Mac's user agent when `isMac`, which
 * Vue Flow reads to scale a pinch. The component's `ref` is the way in for a
 * test that drives its toolbar and keys, and `host` its chrome.
 */
export async function mountFlowCanvas(
  options: {
    isMac?: boolean;
    props?: FlowCanvasProps;
    slots?: readonly FlowCanvasSlot[];
  } = {},
): Promise<MountedFlowCanvas> {
  stubMockupRuntime();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  if (options.isMac === true) {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(
      MAC_USER_AGENT,
    );
  }
  const canvasRef = shallowRef<ExposedFlowStore>();
  const app: App = createApp({
    render: () =>
      h(
        FlowCanvas,
        {
          ref: canvasRef,
          nodes: [
            { id: "users", position: { x: 40, y: 40 }, data: {} },
            { id: "orders", position: { x: 400, y: 200 }, data: {} },
          ],
          fitViewOnInit: false,
          nodesConnectable: false,
          elementsSelectable: false,
          ...options.props,
        },
        Object.fromEntries(
          (options.slots ?? []).map((name) => [
            name,
            () => h("span", { [`data-test-${name}`]: "" }),
          ]),
        ),
      ),
  });
  app.config.globalProperties.$t = (key: string) => key;
  for (const [name, component] of Object.entries(MOCKUP_UI_STUBS)) {
    app.component(name, component);
  }
  const host = document.createElement("div");
  document.body.append(host);
  app.mount(host);
  await nextTick();
  const canvasRoot = defined(
    host.querySelector<HTMLElement>(".dms-flow-canvas"),
  );
  for (const element of [
    canvasRoot,
    defined(host.querySelector<HTMLElement>(".vue-flow")),
    defined(host.querySelector<HTMLElement>(".vue-flow__viewport")),
  ]) {
    element.getBoundingClientRect = () =>
      new DOMRect(FLOW_BOX.left, FLOW_BOX.top, FLOW_BOX.width, FLOW_BOX.height);
  }
  await nextTick();
  const surface = defined(host.querySelector<HTMLElement>(".vue-flow__pane"));
  return {
    host,
    canvasRoot,
    store: () => defined(canvasRef.value),
    harness: {
      name: options.isMac === true ? "vue-flow (macOS)" : "vue-flow",
      box: FLOW_BOX,
      bounds: ZOOM_BOUNDS,
      chrome: () => chromeOf(host),
      wheel: async (init, target = surface) => {
        const event = wheelEvent(init);
        target.dispatchEvent(event);
        await nextTick();
        return event;
      },
      camera: () => {
        const { x, y, zoom } = defined(canvasRef.value).viewport;
        return { x, y, zoom };
      },
      unmount: () => {
        app.unmount();
        host.remove();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
      },
    },
  };
}

/** The box the fake canvas is measured in, away from the screen's corner so a client point is not a viewport point. */
const FAKE_BOX: Box = { left: 40, top: 20, width: 1200, height: 800 };

/** A camera that is only a view, which a canvas of {@link CanvasCamera}'s contract moves the way every engine does. */
function fakeCamera(box: Box) {
  const view = ref<CanvasView>({ x: 120, y: 80, zoom: 1 });
  const middle = { x: box.width / 2, y: box.height / 2 };
  const zoomTo = (zoom: number, at = middle) => {
    view.value = zoomAt(view.value, zoom, at, CANVAS_ZOOM.min);
  };
  const camera: CanvasCamera = {
    zoom: computed(() => view.value.zoom),
    panBy: (dx, dy) => {
      view.value = {
        ...view.value,
        x: view.value.x + dx,
        y: view.value.y + dy,
      };
    },
    zoomBy: (factor, at) => {
      zoomTo(
        view.value.zoom * factor,
        at && { x: at.x - box.left, y: at.y - box.top },
      );
    },
    step: (direction) => zoomTo(view.value.zoom * ZOOM_STEP ** direction),
    fit: () => {
      view.value = { x: 0, y: 0, zoom: 0.5 };
    },
    reset: () => zoomTo(1),
  };
  return { view, camera };
}

/** The shared input handler on a fake camera and a fake toolbar: the core, apart from any engine. */
export function mountSharedHandlerCanvas(): MountedCanvas {
  const { view, camera } = fakeCamera(FAKE_BOX);
  const tool = useCanvasTool();
  const host = document.createElement("div");
  document.body.append(host);
  const app: App = createApp({
    setup() {
      const target = ref<HTMLElement>();
      useCanvasInput({ target, camera, tool });
      return () =>
        h("div", { ref: target, tabindex: 0 }, [
          h("div", { "data-dms-canvas-chrome": "" }),
        ]);
    },
  });
  app.mount(host);
  const surface = defined(host.firstElementChild);
  if (!(surface instanceof HTMLElement)) throw new Error("no canvas");
  surface.getBoundingClientRect = () =>
    new DOMRect(FAKE_BOX.left, FAKE_BOX.top, FAKE_BOX.width, FAKE_BOX.height);
  return {
    harness: {
      name: "shared handler",
      box: FAKE_BOX,
      bounds: ZOOM_BOUNDS,
      chrome: () => [...host.querySelectorAll<HTMLElement>(CHROME)],
      wheel: async (init, target = surface) => {
        const event = wheelEvent(init);
        target.dispatchEvent(event);
        await nextTick();
        return event;
      },
      camera: () => ({
        x: view.value.x,
        y: view.value.y,
        zoom: view.value.zoom,
      }),
      unmount: () => {
        app.unmount();
        host.remove();
      },
    },
  };
}
