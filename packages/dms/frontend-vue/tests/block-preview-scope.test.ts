// @vitest-environment jsdom
/**
 * What a `render` message does to the blocks of `/dms-preview`: the same scope
 * patches them in place and reads fixtures that changed again; another scope
 * remounts them; a render with no scope remounts them, as every render did.
 *
 * @packageDocumentation
 */
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  useTemplateRef,
  watch,
  type App,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { answerFetchLocally } from "../layers/dms-core/app/utils/localFetchAnswers";
import { detach } from "../layers/dms-ui/app/entries/composables/detach";
import {
  PREVIEW_CHANNEL,
  type PreviewBlockTypes,
  type PreviewRenderMessage,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import { onPageBlocksRefresh } from "../layers/dms-ui/app/utils/blockRefresh";
import { useRealDataEngine } from "./fixtures/dataEngine";
import { stubDmsState } from "./helpers/dms-state-stub";

const REVENUE = "/api/mockup/desk/pages/home/fixtures/revenue";
const BLOCK_TYPES: PreviewBlockTypes = {
  Probe: { componentName: "dms-probe" },
};

const parentWindow = { postMessage: vi.fn() };
let app: App | undefined;
let host: HTMLElement;
let mounts = 0;

class FakeResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

/** A block that reads the revenue fixture on mount and each time the page asks its blocks to refresh. */
const Probe = defineComponent({
  setup() {
    mounts += 1;
    const text = ref("");
    const read = async () => {
      const answer = await answerFetchLocally(REVENUE, {});
      text.value = JSON.stringify(answer);
    };
    onMounted(() => detach(read()));
    const stop = onPageBlocksRefresh(() => detach(read()));
    onBeforeUnmount(stop);
    return () => h("div", { "data-probe": "" }, text.value);
  },
});

function stubRuntime(): void {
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
    name === "dms-probe" ? Probe : undefined,
  );
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  stubDmsState(new Map());
}

function render(
  data: Pick<PreviewRenderMessage, "scope" | "fixtures"> & {
    tree?: PreviewRenderMessage["tree"];
  },
): Promise<void> {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: {
        channel: PREVIEW_CHANNEL,
        type: "render",
        tree: [{ type: "Probe" }],
        ...data,
      },
      source: window.parent,
    }),
  );
  return flush();
}

async function flush(): Promise<void> {
  for (let tick = 0; tick < 6; tick += 1) await nextTick();
}

const revenue = (value: JsonValue) => ({ [REVENUE]: { value } });
const shown = () => host.querySelector("[data-probe]")?.textContent;

beforeEach(async () => {
  useRealDataEngine();
  stubRuntime();
  mounts = 0;
  Object.defineProperty(window, "parent", {
    value: parentWindow,
    configurable: true,
  });
  host = document.createElement("div");
  document.body.append(host);
  const { default: BlockPreview } =
    await import("../layers/dms-ui/app/components/block-preview/BlockPreview.vue");
  const { default: RecursiveComponent } =
    await import("../layers/dms-ui/app/components/RecursiveComponent.vue");
  app = createApp(BlockPreview, { embed: true, blockTypes: BLOCK_TYPES });
  app.component("DmsRecursiveComponent", RecursiveComponent);
  app.component("UAlert", defineComponent({ render: () => h("div") }));
  app.mount(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  Object.defineProperty(window, "parent", {
    value: window,
    configurable: true,
  });
  vi.unstubAllGlobals();
});

describe("the blocks of a preview frame across renders", () => {
  it("draws the fixtures of a render from the batch it carries, with no request (fails when the frame reads them from the network)", async () => {
    await render({ scope: "home", fixtures: revenue(9) });

    expect(shown()).toBe('{"value":9}');
  });

  it("keeps the blocks mounted across renders of one scope, and reads fixtures that changed again (fails when every render remounts the blocks, or a changed batch is not read)", async () => {
    await render({ scope: "home", fixtures: revenue(9) });
    const probe = host.querySelector("[data-probe]");

    await render({ scope: "home", fixtures: revenue(9) });
    await render({ scope: "home", fixtures: revenue(10) });

    expect(mounts).toBe(1);
    expect(host.querySelector("[data-probe]")).toBe(probe);
    expect(shown()).toBe('{"value":10}');
  });

  it("does not read again for a render whose fixtures did not change (fails when each render refreshes the blocks)", async () => {
    await render({ scope: "home", fixtures: revenue(9) });
    const refreshed = vi.fn();
    const stop = onPageBlocksRefresh(refreshed);

    await render({ scope: "home", fixtures: revenue(9) });
    await render({ scope: "home" });
    stop();

    expect(refreshed).not.toHaveBeenCalled();
  });

  it("remounts the blocks when the scope changes, and draws the new page's fixtures (fails when another page's blocks are patched in place)", async () => {
    await render({ scope: "home", fixtures: revenue(9) });

    await render({ scope: "orders", fixtures: revenue(3) });

    expect(mounts).toBe(2);
    expect(shown()).toBe('{"value":3}');
  });

  it("says so when a preview drawn in a page cannot read the block types (fails when it stays blank)", async () => {
    app?.unmount();
    vi.stubGlobal("useAuthFetch", () => ({
      $authFetch: () => Promise.reject(new Error("503")),
    }));
    const { default: BlockPreview } =
      await import("../layers/dms-ui/app/components/block-preview/BlockPreview.vue");
    app = createApp(BlockPreview, { tree: { type: "Probe" } });
    app.component(
      "UAlert",
      defineComponent({
        props: { title: String, description: String },
        setup: (props) => () =>
          h("div", { role: "alert" }, [props.title, props.description]),
      }),
    );
    app.mount(host);
    await flush();

    expect(host.textContent).toContain("dms.blocks.load_error");
  });

  it("remounts the blocks on each render that names no scope, as every render did before scopes (fails when a render with no scope patches in place)", async () => {
    await render({ fixtures: revenue(9) });
    await render({ fixtures: revenue(9) });

    expect(mounts).toBe(2);
  });
});
