// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  shallowRef,
  type App,
} from "vue";
import { useMockupFrameSize } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupFrameSize";
import { fillingHeight } from "../layers/dms-ui/app/entries/utils/mockupFrame";

type SizeCallback = (entries: unknown[]) => void;

let resize: SizeCallback | undefined;

class FakeResizeObserver {
  constructor(callback: SizeCallback) {
    resize = callback;
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

let app: App | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
});

describe("the page frame while a side panel is resized", () => {
  it("keeps the height that fills the canvas while a drag holds it, and takes the new one once it ends (fails when every step of a drag lays the page out again, or the height stays stale after it)", async () => {
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    const isHeld = ref(false);
    let size: ReturnType<typeof useMockupFrameSize> | undefined;
    app = createApp(
      defineComponent({
        setup() {
          const canvas = shallowRef<HTMLElement | null>(null);
          size = useMockupFrameSize({
            canvas,
            width: ref("desktop"),
            reportedHeight: ref(undefined),
            isHeld,
          });
          return () => h("div", { ref: canvas });
        },
      }),
    );
    app.mount(document.createElement("div"));
    await nextTick();
    const canvasAt = async (width: number) => {
      resize?.([{ contentRect: { width, height: 700 } }]);
      await nextTick();
    };

    await canvasAt(1000);
    const settled = size?.fillHeight.value;
    expect(settled).toBe(fillingHeight(700, 1000 / 1280));

    isHeld.value = true;
    await canvasAt(900);
    await canvasAt(800);
    expect(size?.fillHeight.value).toBe(settled);

    isHeld.value = false;
    await nextTick();
    expect(size?.fillHeight.value).toBe(fillingHeight(700, 800 / 1280));
  });
});
