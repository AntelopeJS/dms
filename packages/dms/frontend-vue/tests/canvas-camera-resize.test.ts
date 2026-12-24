// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { computed, createApp, nextTick, ref } from "vue";
import {
  useCanvasCamera,
  type CanvasViewport,
} from "../layers/dms-ui/app/entries/composables/block-preview/useCanvasCamera";
import type { OverviewFrame } from "../layers/dms-ui/app/entries/utils/mockupOverview";

const FRAMES: readonly OverviewFrame[] = [
  { id: "a", rect: { x: 0, y: 0, width: 400, height: 300 } },
];

function mountCamera() {
  vi.stubGlobal("useDmsState", <T>(_key: string, init: () => T) => ref(init()));
  const size = ref({ width: 800, height: 600 });
  const viewport: CanvasViewport = {
    size,
    hasSize: computed(() => size.value.width > 0 && size.value.height > 0),
    attach: () => undefined,
    covers: () => [],
    room: () => size.value,
    middle: () => ({ x: size.value.width / 2, y: size.value.height / 2 }),
    toViewport: (point: { x: number; y: number }) => point,
  };
  let camera!: ReturnType<typeof useCanvasCamera>;
  const app = createApp({
    setup() {
      camera = useCanvasCamera(
        {
          mockup: "m",
          canvas: "c",
          isOpen: ref(true),
          frames: ref(FRAMES),
          fitPadding: ref(0),
          revealPadding: 0,
        },
        viewport,
      );
      return () => null;
    },
  });
  app.mount(document.createElement("div"));
  return { camera, size, app };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a canvas whose viewport changes size", () => {
  it("refits a fitted camera (fails when the fit waits for the fit tool after a resize)", async () => {
    const { camera, size, app } = mountCamera();
    size.value = { width: 1600, height: 1200 };
    await nextTick();
    expect(camera.camera.value.zoom).toBe(1);

    size.value = { width: 200, height: 150 };
    await nextTick();

    expect(camera.camera.value.zoom).toBeLessThan(0.6);
    app.unmount();
  });

  it("keeps the camera a person moved (fails when a resize refits a moved camera)", async () => {
    const { camera, size, app } = mountCamera();
    camera.panBy(50, 20);
    const before = { ...camera.camera.value };

    size.value = { width: 1600, height: 1200 };
    await nextTick();

    expect(camera.camera.value).toEqual(before);
    app.unmount();
  });
});
