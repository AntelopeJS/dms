// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineAsyncComponent,
  h,
  nextTick,
  onMounted,
  provide,
  ref,
  Suspense,
  useTemplateRef,
  watch,
  type App,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREVIEW_CHANNEL } from "../layers/dms-ui/app/entries/utils/blockPreview";
import type { PreviewBlockTypes } from "../layers/dms-ui/app/entries/utils/blockPreview";
import { useRealDataEngine } from "./fixtures/dataEngine";

const BLOCK_TYPES: PreviewBlockTypes = {
  Heavy: { componentName: "dms-heavy" },
};

const parentWindow = {
  postMessage: vi.fn<(message: { channel: string; type: string }) => void>(),
};
let app: App | undefined;
let host: HTMLElement;
let chunkRequested = false;

class FakeResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

/** A block whose chunk is still on its way, as the lazy blocks of the registry are until their file lands. */
const Heavy = defineAsyncComponent(() => {
  chunkRequested = true;
  return new Promise<never>(() => undefined);
});

const sent = () =>
  parentWindow.postMessage.mock.calls.map(([message]) => message);

async function mountUnderSuspense(): Promise<void> {
  const { default: BlockPreview } =
    await import("../layers/dms-ui/app/components/block-preview/BlockPreview.vue");
  const { default: RecursiveComponent } =
    await import("../layers/dms-ui/app/components/RecursiveComponent.vue");
  app = createApp({
    render: () =>
      h(Suspense, null, {
        default: () =>
          h(BlockPreview, { embed: true, blockTypes: BLOCK_TYPES }),
      }),
  });
  app.component("DmsRecursiveComponent", RecursiveComponent);
  app.mount(host);
  await nextTick();
}

beforeEach(() => {
  useRealDataEngine();
  for (const [name, value] of Object.entries({
    computed,
    onMounted,
    provide,
    ref,
    useTemplateRef,
    watch,
  })) {
    vi.stubGlobal(name, value);
  }
  vi.stubGlobal("useI18n", () => ({
    t: String,
    locale: ref("en"),
    locales: ref([]),
    setLocale: vi.fn(),
  }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("useDmsRoute", () => ({ query: {} }));
  vi.stubGlobal("resolveDmsComponent", (name: string) =>
    name === "dms-heavy" ? Heavy : undefined,
  );
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  Object.defineProperty(window, "parent", {
    value: parentWindow,
    configurable: true,
  });
  parentWindow.postMessage.mockClear();
  chunkRequested = false;
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  Object.defineProperty(window, "parent", {
    value: window,
    configurable: true,
  });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the preview page announces itself to its parent", () => {
  it("posts ready while a block's chunk has not landed, so the docs playground goes live before the heaviest block's code arrives (fails when ready waits for every lazy block of the tree)", async () => {
    const state = btoa(JSON.stringify({ tree: [{ type: "Heavy" }] }));
    vi.stubGlobal("useDmsRoute", () => ({ query: { state } }));
    await mountUnderSuspense();

    expect(chunkRequested).toBe(true);
    expect(sent()).toContainEqual({ channel: PREVIEW_CHANNEL, type: "ready" });
  });
});
