// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  createSSRApp,
  ref,
  shallowRef,
  type App,
} from "vue";
import { renderToString } from "vue/server-renderer";
import {
  useMockupOverview,
  type MockupOverview,
} from "../layers/dms-ui/app/entries/composables/block-preview/useMockupOverview";
import type { PreviewBlockRect } from "../layers/dms-ui/app/entries/utils/blockPreview";
import {
  clearMockupCaptures,
  storePageCapture,
} from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { currentSketchScheme } from "../layers/dms-ui/app/entries/utils/sketch";
import { overviewPages } from "./helpers/mockup-overview";

let app: App | undefined;
let host: HTMLElement | undefined;

afterEach(() => {
  app?.unmount();
  host?.remove();
  clearMockupCaptures("demo");
  vi.unstubAllGlobals();
});

/** What the dashboard hands the overview: the shared state, and the request it reads the server's captures with. */
function stubRuntime(request = vi.fn(async () => ({}))) {
  vi.stubGlobal("useDmsState", (_key: string, init: () => JsonValue) =>
    shallowRef(init()),
  );
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: request }));
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-GB") }));
  return request;
}

/** What a component built. */
interface Built {
  overview?: MockupOverview;
}

/** The component of the overview of two pages, as the viewer builds it, with what it built. */
function overviewComponent() {
  const built: Built = {};
  const component = {
    setup() {
      built.overview = useMockupOverview({
        name: "demo",
        isOpen: ref(true),
        pages: computed(() => overviewPages(2)),
        categories: computed(() => []),
        dataMode: ref(undefined),
        sidebars: ref(new Map()),
        modules: computed(() => []),
        isReadOnly: ref(false),
        state: shallowRef(undefined),
      });
      return () => null;
    },
  };
  return { built, component };
}

function mountOverview(): MockupOverview {
  stubRuntime();
  const { built, component } = overviewComponent();
  host = document.createElement("div");
  app = createApp(component);
  app.mount(host);
  if (!built.overview) throw new Error("The overview was not built");
  return built.overview;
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

describe("the height of a frame that takes over from its capture", () => {
  it("keeps the captured height through the transient heights the live frame reports while it lays out, and takes the one it settles on (fails when the first live report resizes the frame)", () => {
    vi.useFakeTimers();
    try {
      const overview = mountOverview();
      storePageCapture("demo", {
        page: "p1",
        scheme: currentSketchScheme(),
        key: "k",
        image: new Blob(["x"]),
        height: 1400,
      });
      const heightOf = () =>
        overview.frames.value.find((frame) => frame.id === "p1")?.rect.height;
      const heights = [heightOf() ?? 0];

      for (const reported of [1200, 1300, 1400]) {
        overview.report("p1", { height: reported });
        vi.advanceTimersByTime(100);
        heights.push(heightOf() ?? 0);
      }
      vi.advanceTimersByTime(400);
      heights.push(heightOf() ?? 0);
      overview.report("p1", { height: 1600 });

      expect(new Set(heights.slice(0, -1)).size).toBe(1);
      expect(heightOf()).not.toBe(heights.at(-1));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the Overview rendered on the server, where the viewer mounts it before any state arrived", () => {
  it("reads nothing of the server while it renders, and attaches no element, where there is no DOM to be one (fails when the captures are read in setup, or the element is tested against a class the server lacks)", async () => {
    const request = stubRuntime();
    vi.stubGlobal("HTMLElement", undefined);
    const { built, component } = overviewComponent();
    const serverApp = createSSRApp(component);

    await renderToString(serverApp);

    expect(built.overview).toBeDefined();
    expect(() => built.overview?.attach(null)).not.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
});
