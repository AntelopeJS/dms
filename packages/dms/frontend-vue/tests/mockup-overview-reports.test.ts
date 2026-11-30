// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { computed, createApp, ref, shallowRef, type App } from "vue";
import {
  useMockupOverview,
  type MockupOverview,
} from "../layers/dms-ui/app/build/composables/block-preview/useMockupOverview";
import type { PreviewBlockRect } from "../layers/dms-ui/app/entries/utils/blockPreview";
import { clearMockupCaptures } from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { overviewPages } from "./helpers/mockup-overview";

let app: App | undefined;
let host: HTMLElement | undefined;

afterEach(() => {
  app?.unmount();
  host?.remove();
  clearMockupCaptures("demo");
  vi.unstubAllGlobals();
});

/** The overview of two pages, as the viewer builds it, hosted by a component so its hooks have an instance. */
function mountOverview(): MockupOverview {
  vi.stubGlobal("useDmsState", (_key: string, init: () => JsonValue) =>
    shallowRef(init()),
  );
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: vi.fn(async () => ({})),
  }));
  let overview: MockupOverview | undefined;
  host = document.createElement("div");
  app = createApp({
    setup() {
      overview = useMockupOverview({
        name: "demo",
        isOpen: ref(true),
        pages: computed(() => overviewPages(2)),
        categories: computed(() => []),
        dataMode: ref(undefined),
      });
      return () => null;
    },
  });
  app.mount(host);
  if (!overview) throw new Error("The overview was not built");
  return overview;
}

const blocks = (height: number): PreviewBlockRect[] => [
  { path: "block-0", rect: { x: 0, y: 0, width: 400, height } },
];

describe("what a live frame reports to the Overview", () => {
  it("keeps the pins' pages as they were when a frame reports the layout it already reported, and replaces them when a block moved (fails when every report replaces the layouts, or equal is read by length alone)", () => {
    const overview = mountOverview();
    overview.report("p1", { blocks: blocks(100) });
    const first = overview.canvases.value;

    overview.report("p1", { blocks: blocks(100) });
    const repeated = overview.canvases.value;
    overview.report("p1", { blocks: blocks(120) });
    const moved = overview.canvases.value;

    expect(first[0]?.blocks).toEqual(blocks(100));
    expect(repeated).toBe(first);
    expect(moved).not.toBe(first);
    expect(moved[0]?.blocks).toEqual(blocks(120));
  });

  it("keeps the frames where they were when a frame reports the height it already reported (fails when a repeated height lays the canvas out again)", () => {
    const overview = mountOverview();
    overview.report("p1", { height: 1400 });
    const first = overview.frames.value;

    overview.report("p1", { height: 1400 });
    const repeated = overview.frames.value;
    overview.report("p1", { height: 1500 });

    expect(repeated).toBe(first);
    expect(overview.frames.value).not.toBe(first);
    expect(overview.frames.value[0]?.rect.height).toBe(1500);
  });
});
