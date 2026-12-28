// @vitest-environment jsdom
/**
 * A period-scoped card must issue exactly one request on mount, before any
 * interaction — see AntelopeJS/dms#365. The failure mode is silent (the card
 * renders an empty value and nothing throws), so only an assertion on the
 * request count catches it, and only a run that covers both mount orders:
 * the selector registers its scope during its own setup, which may run before
 * or after the cards'.
 *
 * @packageDocumentation
 */
import {
  computed,
  createApp,
  createSSRApp,
  defineAsyncComponent,
  defineComponent,
  effectScope,
  h,
  nextTick,
  ref,
  type App,
  type Component,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRealDataEngine } from "./fixtures/dataEngine";
import type { PeriodState } from "../layers/dms-core/app/composables/period/types";
import { defined } from "./helpers/defined";

const requests: string[] = [];

vi.stubGlobal("useAuthFetch", () => ({
  $authFetch: async (url: string) => {
    requests.push(url);
    return { value: 1 };
  },
}));
vi.stubGlobal("useI18n", () => ({
  locale: ref("fr-FR"),
  t: (key: string, fallback?: string) => fallback ?? key,
}));
vi.stubGlobal("useTranslation", () => ({
  processI18n: (text: string) => text,
}));
vi.stubGlobal("useComponentEvent", () => ({}));
vi.stubGlobal("useWatch", () => ({ state: ref({}) }));

const { usePeriod } =
  await import("../layers/dms-core/app/composables/period/usePeriod");
const { registerPeriodScope, usePeriodScope } =
  await import("../layers/dms-core/app/composables/period/usePeriodScope");
const { useChartFetch, PENDING_SCOPE_TIMEOUT_MS } =
  await import("../layers/dms-ui/app/composables/chart/useChartFetch");
const KpiCard = (
  await import("../layers/dms-ui/app/components/kpi/KpiCard.vue")
).default;

const SCOPE = "demo";

const MISSING_SCOPE_WARN_MS = 250;

const SETTLE_MS = 300;

/** Same registration shape as PeriodSelector.vue: usePeriod() in setup. */
const Selector = defineComponent({
  setup() {
    const period = usePeriod({ defaultPreset: "last-7-days" });
    registerPeriodScope(SCOPE, period.state);
    return () => h("div", { class: "selector" }, period.state.value.key);
  },
});

const Card = defineComponent({
  props: {
    url: { type: String, required: true },
    scope: { type: String, default: SCOPE },
  },
  setup(props) {
    const { isLoading } = useChartFetch<{ value: number }>({
      fetchUrl: props.url,
      periodScope: props.scope || undefined,
    });
    return () => h("div", { class: "card" }, String(isLoading.value));
  },
});

const Passthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.() ?? []),
});
const Skeleton = defineComponent({ setup: () => () => h("div", "SKELETON") });

/** Defer a component's resolution to mimic a lazily chunked global. */
function lazy(component: Component, delayMs: number) {
  return defineAsyncComponent(
    () =>
      new Promise<Component>((resolve) =>
        setTimeout(() => resolve(component), delayMs),
      ),
  );
}

function page(selectorDelayMs: number, cardDelayMs: number) {
  const LazySelector = lazy(Selector, selectorDelayMs);
  const LazyCard = lazy(Card, cardDelayMs);
  return defineComponent({
    setup: () => () =>
      h("main", [
        h(LazySelector),
        h(LazyCard, { url: "/api/metrics/kpi/a" }),
        h(LazyCard, { url: "/api/metrics/kpi/b" }),
      ]),
  });
}

/**
 * Every component resolved in the same flush, the selector's setup running
 * after the cards'. This is the order measured in the running dashboard: the
 * cards register their watcher with no scope, the selector registers one, the
 * pre-flush watcher fires the first fetch, and only then does onMounted run.
 */
function sameFlushPage() {
  return defineComponent({
    setup: () => () =>
      h("main", [
        h(Card, { url: "/api/metrics/kpi/a" }),
        h(Card, { url: "/api/metrics/kpi/b" }),
        h(Selector),
      ]),
  });
}

const mounted: Array<{ unmount: () => void }> = [];

async function ssrThenHydrate(
  root: Component,
  components: Record<string, Component> = {},
) {
  const html = await renderToString(
    withComponents(createSSRApp(root), components),
  );
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.appendChild(container);

  const payload = structuredClone(engine.serializeDmsPayload(renderRuntime));
  const browser = engine.createDmsFrontendRuntime(undefined, {});
  engine.restoreDmsPayload(browser, payload);
  const app = withComponents(createSSRApp(root), components);
  engine.provideDmsFrontendRuntime(app, browser);
  app.mount(container);
  mounted.push(app);
  const deadline = Date.now() + SETTLE_MS;
  while (Date.now() < deadline) {
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 12));
  }
  return { container, html };
}

function withComponents(app: App, components: Record<string, Component>): App {
  for (const [name, component] of Object.entries(components)) {
    app.component(name, component);
  }
  return app;
}

const engine = await import("#dms/frontend-module");
let renderRuntime: ReturnType<typeof useRealDataEngine>;

beforeEach(() => {
  renderRuntime = useRealDataEngine();
});

beforeEach(() => {
  requests.length = 0;
});
afterEach(() => {
  for (const app of mounted.splice(0)) app.unmount();
  document.body.innerHTML = "";
});

describe("period-scoped cards on first paint", () => {
  it.each([
    ["selector chunk first", 0, 8],
    ["card chunks first", 8, 0],
    ["same tick", 0, 0],
  ])(
    "issues exactly one request per card (%s)",
    async (_label, selectorDelay, cardDelay) => {
      await ssrThenHydrate(page(selectorDelay, cardDelay));

      expect(requests).toHaveLength(2);
      expect(new Set(requests).size).toBe(2);
      for (const url of requests) {
        expect(url).toMatch(/[?&]from=/);
        expect(url).toMatch(/[?&]to=/);
        expect(url).toMatch(/[?&]preset=last-7-days/);
      }
    },
  );

  it("does not fetch twice when the scope registers between setup and mount", async () => {
    await ssrThenHydrate(sameFlushPage());

    expect(requests).toHaveLength(2);
    expect(new Set(requests).size).toBe(2);
  });

  it("fetches a pending period after its scope disappears and returns", async () => {
    const scope = "returning-scope";
    const state = ref<PeriodState>({
      key: "initial",
      preset: "custom",
      comparison: "none",
      range: { from: new Date("2026-01-01"), to: new Date("2026-02-01") },
      compareRange: null,
    });
    const period = computed(() => state.value);
    let unregister = registerPeriodScope(scope, period);
    try {
      await ssrThenHydrate(
        defineComponent({
          setup: () => () => h(Card, { url: "/api/metrics/returning", scope }),
        }),
      );
      expect(requests).toHaveLength(1);
      state.value = {
        ...state.value,
        key: "next",
        range: { from: new Date("2026-02-01"), to: new Date("2026-03-01") },
      };
      await nextTick();
      unregister();
      await nextTick();
      unregister = registerPeriodScope(scope, period);
      await nextTick();
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
      expect(requests).toHaveLength(2);
      const query = new URL(defined(requests[1]), "https://example.test")
        .searchParams;
      expect(query.get("from")).toBe("2026-02-01T00:00:00.000Z");
      expect(query.get("to")).toBe("2026-03-01T00:00:00.000Z");
    } finally {
      unregister();
    }
  });

  it("shows a loading placeholder server-side rather than an empty value", async () => {
    const app = createSSRApp({
      render: () =>
        h(KpiCard, {
          title: "Revenue",
          componentId: "card",
          pageId: "page",
          fetchUrl: "/api/metrics/kpi/revenue",
          periodScope: "unregistered-scope",
        }),
    });
    withComponents(app, {
      DmsCardPanel: Passthrough,
      UIcon: Passthrough,
      USkeleton: Skeleton,
      DmsTrendBadge: Passthrough,
      DmsSparklineChart: Passthrough,
      ClientOnly: Passthrough,
    });

    const html = await renderToString(app);

    expect(html).toContain("SKELETON");
    expect(html).not.toContain("<span>0</span>");
  });

  it("keeps loading while a late selector may still register the scope", async () => {
    const Late = defineComponent({
      setup: () => () =>
        h(Card, { url: "/api/metrics/kpi/late", scope: "late-scope" }),
    });
    const { container } = await ssrThenHydrate(Late);
    await new Promise((resolve) =>
      setTimeout(resolve, MISSING_SCOPE_WARN_MS + 50),
    );
    await nextTick();

    expect(requests).toHaveLength(0);
    expect(container.querySelector(".card")?.textContent).toBe("true");
  });

  it("stops loading when no selector ever registers the scope", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const Orphan = defineComponent({
        setup: () => () =>
          h(Card, {
            url: "/api/metrics/kpi/orphan",
            scope: "never-registered",
          }),
      });
      const { container } = await ssrThenHydrate(Orphan);
      vi.advanceTimersByTime(PENDING_SCOPE_TIMEOUT_MS + 50);
      await nextTick();

      expect(requests).toHaveLength(0);
      expect(container.querySelector(".card")?.textContent).toBe("false");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("chart fetch loading state", () => {
  it("stays loading when an aborted request settles after a newer one started", async () => {
    const pending: Array<{
      url: string;
      resolve: (value: { value: number }) => void;
      reject: (error: Error) => void;
    }> = [];
    vi.stubGlobal("useAuthFetch", () => ({
      $authFetch: (url: string, opts: { signal: AbortSignal }) =>
        new Promise<{ value: number }>((resolve, reject) => {
          pending.push({ url, resolve, reject });
          opts.signal.addEventListener("abort", () =>
            reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
          );
        }),
    }));
    const watched = ref(0);
    let loading: { value: boolean } | undefined;
    let refresh: (() => Promise<void>) | undefined;
    const Probe = defineComponent({
      setup() {
        const fetch = useChartFetch<{ value: number }>({
          fetchUrl: "/api/metrics/kpi/race",
          watchSource: () => watched.value,
        });
        loading = fetch.isLoading;
        refresh = fetch.refresh;
        return () => h("div");
      },
    });
    const app = createApp(Probe);
    app.mount(document.createElement("div"));
    mounted.push(app);
    await nextTick();
    expect(pending).toHaveLength(1);

    const refreshed = refresh?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(pending).toHaveLength(2);
    expect(loading?.value).toBe(true);

    defined(pending[1]).resolve({ value: 2 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loading?.value).toBe(false);
    await refreshed;

    watched.value = 1;
    await nextTick();
    expect(loading?.value).toBe(true);
    vi.stubGlobal("useAuthFetch", () => ({
      $authFetch: async (url: string) => {
        requests.push(url);
        return { value: 1 };
      },
    }));
  });
});

it("follows the selector still mounted once the last one leaves (fails when the scope keeps the period of an unmounted selector)", () => {
  const periodOf = (key: string) =>
    computed<PeriodState>(() => ({
      key,
      preset: "custom",
      comparison: "none",
      range: { from: new Date("2026-01-01"), to: new Date("2026-02-01") },
      compareRange: null,
    }));
  const page = effectScope();
  page.run(() => {
    const leavePage = registerPeriodScope("shared", periodOf("page"));
    const leaveDrawer = registerPeriodScope("shared", periodOf("drawer"));
    const period = usePeriodScope("shared");
    expect(period.value?.key).toBe("drawer");
    leaveDrawer();
    expect(period.value?.key).toBe("page");
    leavePage();
    expect(period.value).toBeNull();
  });
  page.stop();
});
