// @vitest-environment jsdom
/**
 * The blocks of `/dms-preview` read their options once, when they mount: an
 * edit of a block on the open page reaches the screen only because the scope
 * the viewer names for its render moves with the page's tree. The render
 * messages here are the viewer's own (`mockupPageRender`, `mockupRenderScope`)
 * and the block is the real KpiCard.
 *
 * @packageDocumentation
 */
import { createApp, nextTick, ref, type App } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { answerFetchLocally } from "../layers/dms-core/app/utils/localFetchAnswers";
import type {
  PreviewBlockTypes,
  PreviewNode,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import {
  mockupNavigation,
  mockupPageRender,
  mockupRenderScope,
  withRenderData,
} from "../layers/dms-ui/app/entries/utils/mockupFrame";
import type { MockupPageState } from "../layers/dms-ui/app/entries/utils/mockup";
import { useRealDataEngine } from "./fixtures/dataEngine";
import {
  installBlockNetwork,
  provideBlockRuntime,
  registerBlockUi,
} from "./helpers/block-network-runtime";
import { stubDmsState } from "./helpers/dms-state-stub";

const FIXTURES = "/api/mockup/desk/pages/home/fixtures";
const BLOCK_TYPES: PreviewBlockTypes = {
  KpiCard: { componentName: "dms-kpi-card" },
};

const { default: KpiCard } =
  await import("../layers/dms-ui/app/components/kpi/KpiCard.vue");
const { default: BlockPreview } =
  await import("../layers/dms-ui/app/components/block-preview/BlockPreview.vue");
const { default: RecursiveComponent } =
  await import("../layers/dms-ui/app/components/RecursiveComponent.vue");

const parentWindow = { postMessage: vi.fn() };
let app: App | undefined;
let host: HTMLElement;

class FakeResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const page: MockupPageState = {
  id: "home",
  title: "Home",
  place: { kind: "app" },
  options: {},
  tree: [],
  paths: {},
};
const navigation = mockupNavigation({
  title: "Desk",
  categories: [],
  pages: [page],
  active: "home",
});

/** The KPI of the page reading the fixture `key`. */
const kpi = (title: string, key: string): PreviewNode => ({
  type: "KpiCard",
  options: { title, fetchUrl: `${FIXTURES}/${key}` },
});

/** The fixtures a render brings: each `key` answering `{ value }`. */
const batch = (values: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      `${FIXTURES}/${key}`,
      { value },
    ]),
  );

/** Posts the render the viewer posts for `tree` and `fixtures`, and lets the blocks draw it. */
async function render(
  tree: PreviewNode[],
  fixtures: Record<string, JsonValue>,
): Promise<void> {
  const message = withRenderData(mockupPageRender(page, tree, navigation, "light"), {
    scope: mockupRenderScope("home", undefined, false, tree),
    fixtures,
  });
  window.dispatchEvent(
    new MessageEvent("message", { data: message, source: window.parent }),
  );
  await settle();
}

/** Long enough for a block's debounced read (`DEBOUNCE_FRAME_MS`, 180 ms) to land. */
const SETTLE_MS = 300;

async function settle(): Promise<void> {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
}

const blocks = () => [...host.querySelectorAll("[data-dms-preview-block]")];
const texts = () => blocks().map((block) => block.textContent?.trim());

beforeEach(async () => {
  useRealDataEngine();
  await installBlockNetwork(
    (url: string, options?: Parameters<typeof answerFetchLocally>[1]) =>
      answerFetchLocally(url, options) ??
      Promise.reject(new Error(`no fixture answers ${url}`)),
  );
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: ref("en-US"),
    locales: ref([]),
    setLocale: vi.fn(),
  }));
  vi.stubGlobal("useDmsRoute", () => ({ query: {} }));
  vi.stubGlobal("resolveDmsComponent", (name: string) =>
    name === "dms-kpi-card" ? KpiCard : undefined,
  );
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  stubDmsState(new Map());
  Object.defineProperty(window, "parent", {
    value: parentWindow,
    configurable: true,
  });
  host = document.createElement("div");
  document.body.append(host);
  app = createApp(BlockPreview, { embed: true, blockTypes: BLOCK_TYPES });
  await provideBlockRuntime(app);
  registerBlockUi(app);
  app.component("DmsRecursiveComponent", RecursiveComponent);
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

describe("the real blocks of a page whose tree is edited while it is open", () => {
  it("draws the fixture a KPI was edited to read (fails when a tree edit patches the mounted KpiCard in place, which read its fetchUrl once)", async () => {
    const fixtures = batch({ revenue: 4321, orders: 12 });
    await render([kpi("Revenue", "revenue")], fixtures);
    expect(texts()[0]).toContain("4.3K");

    await render([kpi("Revenue", "orders")], fixtures);

    expect(texts()[0]).toContain("12");
    expect(texts()[0]).not.toContain("4.3K");
  });

  it("draws each KPI that is left with its own fixture when the first of three is removed (fails when the blocks are keyed on their position, so the first block of the old tree is reused for the second)", async () => {
    const fixtures = batch({ revenue: 4321, orders: 12, refunds: 7 });
    await render(
      [
        kpi("Revenue", "revenue"),
        kpi("Orders", "orders"),
        kpi("Refunds", "refunds"),
      ],
      fixtures,
    );

    await render(
      [kpi("Orders", "orders"), kpi("Refunds", "refunds")],
      fixtures,
    );

    expect(texts()).toHaveLength(2);
    expect(texts()[0]).toContain("12");
    expect(texts()[1]).toContain("7");
    expect(host.textContent).not.toContain("4.3K");
  });

  it("keeps the mounted KpiCard and draws its new value when only the fixtures of the same tree changed (fails when a changed batch remounts the blocks, or is not read again)", async () => {
    const tree = [kpi("Revenue", "revenue")];
    await render(tree, batch({ revenue: 4321 }));
    const mounted = blocks()[0];

    await render(tree, batch({ revenue: 9876 }));

    expect(blocks()[0]).toBe(mounted);
    expect(texts()[0]).toContain("9.9K");
  });
});
