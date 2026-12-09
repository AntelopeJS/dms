// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, h, nextTick, ref, shallowRef, type App } from "vue";
import {
  type CanvasCamera,
  useCanvasCamera,
  useCanvasViewport,
} from "../layers/dms-ui/app/entries/composables/block-preview/useCanvasCamera";
import {
  OPENING_ZOOM,
  projectOpening,
} from "../layers/dms-ui/app/entries/composables/block-preview/useComponentsCanvas";
import type { PreviewRect } from "../layers/dms-ui/app/entries/utils/blockPreview";
import {
  fitCamera,
  framesBounds,
} from "../layers/dms-ui/app/entries/utils/mockupOverview";
import { useRealDataEngine } from "./fixtures/dataEngine";
import { stubObservers } from "./helpers/fake-observers";
import { buildCanvasCards } from "../layers/dms-ui/app/entries/utils/designComposition";
import { COMPONENT_BLOCKS } from "./helpers/component-blocks";

const CARDS = buildCanvasCards(COMPONENT_BLOCKS, []);

const ROOM = { width: 1000, height: 800 };
const PADDING = 72;
const OPENING: PreviewRect = { x: 2000, y: 0, width: 1800, height: 1600 };
const FRAMES = [
  { id: "buttons", rect: { x: 0, y: 0, width: 640, height: 600 } },
  { id: "composition:a", rect: { x: 2000, y: 0, width: 544, height: 320 } },
  { id: "composition:b", rect: { x: 2000, y: 5000, width: 544, height: 320 } },
];

let apps: App[] = [];

function open(options: { opening?: () => PreviewRect | undefined }) {
  const frames = shallowRef(FRAMES);
  let camera: CanvasCamera | undefined;
  const app = createApp({
    setup() {
      const viewport = useCanvasViewport();
      camera = useCanvasCamera(
        {
          mockup: "shop",
          canvas: "components",
          isOpen: ref(true),
          frames,
          fitPadding: ref(PADDING),
          revealPadding: 48,
          ...options,
        },
        viewport,
      );
      viewport.size.value = ROOM;
      return () => h("div");
    },
  });
  app.mount(document.createElement("div"));
  apps.push(app);
  if (!camera) throw new Error("no camera");
  return { camera, frames };
}

beforeEach(() => {
  stubObservers();
  useRealDataEngine();
});

afterEach(() => {
  for (const app of apps) app.unmount();
  apps = [];
  vi.unstubAllGlobals();
});

describe("where the Components canvas opens", () => {
  it("shows the opening view, never past 100%, the first time the canvas opens, and every frame when it gives none (fails when it opens on every frame)", async () => {
    const { camera } = open({ opening: () => OPENING });
    await nextTick();
    expect(camera.camera.value).toEqual(fitCamera(OPENING, ROOM, PADDING, 1));

    useRealDataEngine();
    const plain = open({});
    await nextTick();
    const bounds = framesBounds(FRAMES);
    expect(bounds && plain.camera.camera.value).toEqual(
      bounds && fitCamera(bounds, ROOM, PADDING),
    );
  });

  it("keeps where the person moved it, through new frames and the next open, and fits every frame once asked (fails when the opening view comes back after a move)", async () => {
    const first = open({ opening: () => OPENING });
    await nextTick();
    first.camera.panBy(120, 40);
    const moved = { ...first.camera.camera.value };
    first.frames.value = [
      ...FRAMES,
      { id: "composition:c", rect: { x: 2600, y: 0, width: 544, height: 320 } },
    ];
    await nextTick();
    expect(first.camera.camera.value).toEqual(moved);

    const again = open({ opening: () => OPENING });
    await nextTick();
    expect(again.camera.camera.value).toEqual(moved);

    again.camera.fitAll();
    again.frames.value = [...FRAMES];
    await nextTick();
    expect(again.camera.camera.value).not.toEqual(
      fitCamera(OPENING, ROOM, PADDING, 1),
    );
  });
});

describe("the opening view of the Components canvas", () => {
  const card = (id: string, x: number, y = 0, width = 544) => ({
    id,
    rect: { x, y, width, height: 400 },
  });
  const frames = [
    card("buttons", 0, 0, 640),
    card("block:TableView", 1900, 0, 640),
    ...[0, 1, 2, 3, 4].map((column) =>
      card(`composition:c${column}`, 2740 + column * 608),
    ),
    card("compositions", 2740, 0, 384),
  ];

  it("shows the first rows of the project's lane at half size or closer, with the organisms at its left edge when they fit (fails when it opens on name tiles or leaves the organisms out)", () => {
    const room = { width: 1024, height: 946 };
    const rect = projectOpening(frames, room, PADDING, CARDS);
    const zoom = rect && fitCamera(rect, room, PADDING, 1).zoom;

    expect(rect?.x).toBe(1900);
    expect(rect?.y).toBe(0);
    expect(zoom).toBeGreaterThanOrEqual(OPENING_ZOOM);
  });

  it("starts at the project's lane when the organisms do not fit beside its first column at that zoom (fails when it zooms out to show them)", () => {
    const room = { width: 600, height: 946 };
    const rect = projectOpening(frames, room, PADDING, CARDS);

    expect(rect?.x).toBe(2740);
    expect(
      rect && fitCamera(rect, room, PADDING, 1).zoom,
    ).toBeGreaterThanOrEqual(OPENING_ZOOM);
    expect(projectOpening([card("buttons", 0)], room, PADDING, CARDS)).toBe(
      undefined,
    );
  });
});
