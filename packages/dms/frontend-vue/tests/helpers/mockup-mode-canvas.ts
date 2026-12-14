import { vi } from "vitest";
import type { CameraReading } from "./canvas-input";
import { defined } from "./defined";
import type { DesignDocument } from "../../layers/dms-ui/app/entries/utils/designSystem";
import type { MockupBlockType } from "../../layers/dms-ui/app/entries/utils/mockupCatalog";
import { fakeDesign, type FakeDesign } from "./mockup-design-backend";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./mockup-runtime";
import { UColorPicker, USlider } from "./mockup-ui-stand-ins";

/** The size the browser reports for the viewport of a tab's canvas. */
export const CANVAS_SIZE = { width: 1200, height: 800 };

/** The size the Design system's board lays out at, in the world's own pixels. */
export const BOARD_SIZE = { width: 1088, height: 1600 };

/** Where the board's role cards lie in the world: the first one well below the first screen of the canvas at 100%. */
export const ROLE_CARD = {
  primary: { left: 24, top: 1450, width: 240, height: 120 },
} as const;

/** The box of Focus's middle column and its node in the world's own pixels, taller than the canvas so that a fit zooms out: the columns sit {@link FOCUS_GAP} apart. */
export const FOCUS_COLUMN = { left: 600, top: 100, width: 224, height: 1200 };

export const FOCUS_GAP = 300;

const KPI_CARD_STAND_IN = { name: "KpiCardStandIn", render: () => null };

type SizeCallback = (entries: unknown[]) => void;

const sizeCallbacks: SizeCallback[] = [];

class FakeResizeObserver {
  private readonly callback: SizeCallback;

  constructor(callback: SizeCallback) {
    this.callback = callback;
    sizeCallbacks.push(callback);
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {
    const at = sizeCallbacks.indexOf(this.callback);
    if (at >= 0) sizeCallbacks.splice(at, 1);
  }
}

const LAYOUT = [
  "offsetWidth",
  "offsetHeight",
  "offsetLeft",
  "offsetTop",
] as const;

type Layout = { left: number; top: number; width: number; height: number };

/** Whether the cards of the Design system canvas are given a box each, far apart along one row, which they have nowhere else. */
let isCardLayout = false;

/** The box each card of the canvas is given when {@link isCardLayout}: one row, `gap` between the cards' left edges. */
export const CARD_BOX = { width: 640, height: 400, gap: 1500 } as const;

/** The layout box the page gives an element, which jsdom lays out nowhere: the board's frame and its role cards, and the cards when {@link isCardLayout}. */
function layoutOf(element: HTMLElement): Layout | undefined {
  const world = element.closest("[data-dms-components-world]");
  if (isCardLayout && world && element.dataset.dmsComponentCard) {
    const cards = [...world.querySelectorAll("[data-dms-component-card]")];
    return {
      left: cards.indexOf(element) * CARD_BOX.gap,
      top: 0,
      width: CARD_BOX.width,
      height: CARD_BOX.height,
    };
  }
  if (element.hasAttribute("data-dms-design-frame")) {
    return { left: 0, top: 0, ...BOARD_SIZE };
  }
  if (element.dataset.dmsFocusColumn !== undefined) {
    const at = Number(element.dataset.dmsFocusColumn);
    return { ...FOCUS_COLUMN, left: FOCUS_COLUMN.left + at * FOCUS_GAP };
  }
  if (element.hasAttribute("data-dms-focus-center")) {
    return FOCUS_COLUMN;
  }
  const role = element.dataset.dmsDesignRoleCard;
  return role === "primary" ? ROLE_CARD.primary : undefined;
}

function stubLayout(): () => void {
  const originals = LAYOUT.map((name) => ({
    name,
    descriptor: Object.getOwnPropertyDescriptor(HTMLElement.prototype, name),
  }));
  const key = {
    offsetWidth: "width",
    offsetHeight: "height",
    offsetLeft: "left",
    offsetTop: "top",
  } as const;
  for (const name of LAYOUT) {
    Object.defineProperty(HTMLElement.prototype, name, {
      configurable: true,
      get(this: HTMLElement) {
        return layoutOf(this)?.[key[name]] ?? 0;
      },
    });
  }
  return () => {
    for (const { name, descriptor } of originals) {
      if (descriptor) {
        Object.defineProperty(HTMLElement.prototype, name, descriptor);
      }
    }
  };
}

/** A tab of the editor that draws a canvas besides Pages. */
export type CanvasTab = "design";

/** The editor on a canvas tab, its viewport measured and its camera readable. */
export interface MountedTab {
  viewer: MountedViewer;
  design: FakeDesign;
  /** The viewport of the tab's canvas. */
  canvas: HTMLElement;
  /** Where the canvas looks from, as its world's transform says. */
  camera: () => CameraReading;
  /** Where Focus's canvas looks from, while Focus is open. */
  focusCamera: () => CameraReading;
  /** Opens Focus on the card `id` of the Design system tab, and has the browser report its sizes. */
  openFocus: (id: string) => Promise<void>;
  find: (selector: string) => HTMLElement | null;
  findAll: (selector: string) => HTMLElement[];
  /** Has the browser report every size again, as it does once the canvas is drawn, the canvas at `size`. */
  measure: (size?: { width: number; height: number }) => Promise<void>;
  /** Opens a tab of the editor from its mode switch. */
  open: (tab: CanvasTab | "pages") => Promise<void>;
  unmount: () => void;
}

const CANVAS_SELECTOR: Record<CanvasTab, string> = {
  design: "[data-dms-design-canvas]",
};

const FOCUS_STAGE = "[data-dms-focus-stage]";

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

const CAMERA = /translate\(([\d.e-]+)px, ([\d.e-]+)px\) scale\(([\d.e-]+)\)/;

/**
 * Mounts the editor on a mockup of one page with the design backend, motion
 * reduced so the camera jumps where it is sent, opens `tab`, and gives the
 * canvas its box on the screen, the browser's sizes and the board's layout;
 * `configure` sets up the fake design routes before the editor reads them.
 */
export async function mountTab(
  tab: CanvasTab,
  document?: DesignDocument,
  blocks?: MockupBlockType[],
  configure?: (design: FakeDesign) => void,
  options: {
    /** The project's named compositions the backend lists. */
    compositions?: readonly object[];
    /** Gives each card of the Design system canvas a box of its own, so the camera has something to fit. */
    cardLayout?: boolean;
  } = {},
): Promise<MountedTab> {
  const { compositions = [], cardLayout = false } = options;
  isCardLayout = cardLayout;
  sizeCallbacks.length = 0;
  const design = fakeDesign(document);
  configure?.(design);
  const runtime = stubMockupRuntime({ design, ...(blocks && { blocks }) });
  if (compositions.length > 0) {
    runtime.intercept((url) =>
      url.endsWith("/api/mockup-components")
        ? Promise.resolve({ compositions })
        : undefined,
    );
  }
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.stubGlobal("CSS", { escape: String });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduce"),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const restoreLayout = stubLayout();
  const viewer = await mountViewer({
    DmsKpiCard: KPI_CARD_STAND_IN,
    UColorPicker,
    USlider,
  });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  const find = (selector: string) =>
    viewer.host.querySelector<HTMLElement>(selector);
  const findAll = (selector: string) => [
    ...viewer.host.querySelectorAll<HTMLElement>(selector),
  ];
  async function measure(size = CANVAS_SIZE): Promise<void> {
    for (const callback of sizeCallbacks) {
      callback([{ contentRect: size }]);
    }
    await flush();
  }
  async function open(next: CanvasTab | "pages"): Promise<void> {
    find(
      `[data-dms-mockup-mode-switch] [aria-label="dms.mockup.${next === "pages" ? "view_pages" : `mode_${next}`}"]`,
    )?.click();
    for (let round = 0; round < 5; round += 1) await flush();
    await measure();
  }
  await open(tab);
  const canvas = defined(find(CANVAS_SELECTOR[tab]));
  canvas.getBoundingClientRect = () =>
    new DOMRect(0, 0, CANVAS_SIZE.width, CANVAS_SIZE.height);
  const cameraOf = (selector: string): CameraReading => {
    const style = find(`${selector} [data-dms-canvas-world]`)?.style.transform;
    const [, x, y, zoom] = CAMERA.exec(style ?? "") ?? [];
    return { x: Number(x), y: Number(y), zoom: Number(zoom) };
  };
  async function openFocus(id: string): Promise<void> {
    find(`[data-dms-component-card="${id}"]`)?.click();
    await settle();
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    await settle();
    const stage = defined(find(FOCUS_STAGE));
    stage.getBoundingClientRect = () =>
      new DOMRect(0, 0, CANVAS_SIZE.width, CANVAS_SIZE.height);
    await measure();
  }
  return {
    viewer,
    design,
    canvas,
    camera: () => cameraOf(CANVAS_SELECTOR[tab]),
    focusCamera: () => cameraOf(FOCUS_STAGE),
    openFocus,
    find,
    findAll,
    measure,
    open,
    unmount: () => {
      viewer.unmount();
      isCardLayout = false;
      restoreLayout();
      vi.unstubAllGlobals();
    },
  };
}
