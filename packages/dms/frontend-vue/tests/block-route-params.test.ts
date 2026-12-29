// @vitest-environment jsdom
/**
 * A data block on a detail page reads the record of that page: the
 * `{{params.X}}` / `{{query.X}}` tokens of its `fetchUrl` are filled from the
 * page URL, again when it changes, and a URL with a token left unresolved is
 * never requested.
 *
 * @packageDocumentation
 */
import {
  type Component,
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRealDataEngine } from "./fixtures/dataEngine";
import { stubBlockRuntime } from "./helpers/block-runtime";
import {
  replaceUrlVariables,
  resolveTextVariables,
  resolveUrlVariables,
} from "../layers/dms-ui/app/entries/utils/urlVariables";

const requests: string[] = [];
let route: ReturnType<typeof useRealDataEngine>["route"];

async function authFetch(url: string) {
  requests.push(url);
  return { items: [{ label: url }] };
}

const { useChartFetch } =
  await import("../layers/dms-ui/app/composables/chart/useChartFetch");
const { useBlockItems } =
  await import("../layers/dms-ui/app/entries/composables/blocks/useBlockItems");

const SETTLE_MS = 250;
const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

const mounted: Array<{ unmount: () => void }> = [];

function mount(component: Component) {
  const app = createApp(component);
  app.mount(document.createElement("div"));
  mounted.push(app);
}

beforeEach(() => {
  route = useRealDataEngine().route;
});

beforeEach(async () => {
  await stubBlockRuntime(authFetch);
  requests.length = 0;
  route.query = {};
});

afterEach(() => {
  mounted.splice(0).forEach((app) => app.unmount());
  vi.unstubAllGlobals();
});

describe("resolveUrlVariables", () => {
  it("fills route parameters and query values", () => {
    expect(
      resolveUrlVariables("/api/ws/{{params.id}}/facts?tab={{query.tab}}", {
        routeParams: { id: "ws-1" },
        routeQuery: { tab: "billing" },
      }),
    ).toBe("/api/ws/ws-1/facts?tab=billing");
  });

  it("reaches one occurrence of a repeated parameter", () => {
    expect(
      resolveUrlVariables("/api/ws/{{params.id:1}}/rows/{{params.id}}", {
        routeParams: { id: "row-7", "id:1": "ws-1", "id:2": "row-7" },
        routeQuery: {},
      }),
    ).toBe("/api/ws/ws-1/rows/row-7");
  });

  it("gives nothing while a token has no value", () => {
    const context = { routeParams: {}, routeQuery: {} };
    expect(resolveUrlVariables("/api/ws/{{params.id}}", context)).toBe(
      undefined,
    );
    expect(replaceUrlVariables("/api/ws/{{params.id}}", context)).toBe(
      "/api/ws/{{params.id}}",
    );
  });

  it("encodes the values it fills, so each stays one parameter", () => {
    expect(
      resolveUrlVariables("/api/log/{{params.id}}?route={{query.route}}", {
        routeParams: { id: "a b" },
        routeQuery: { route: "GET /api/a?b=c&d" },
      }),
    ).toBe("/api/log/a%20b?route=GET%20%2Fapi%2Fa%3Fb%3Dc%26d");
  });

  it("encodes a route parameter as its value reads (fails when a value that holds an escape is decoded again)", () => {
    expect(
      replaceUrlVariables("/api/ws/{{params.id}}", {
        routeParams: { id: "café bar" },
        routeQuery: {},
      }),
    ).toBe("/api/ws/caf%C3%A9%20bar");
    expect(
      replaceUrlVariables("/api/ws/{{params.id}}", {
        routeParams: { id: "100%" },
        routeQuery: {},
      }),
    ).toBe("/api/ws/100%25");
    expect(
      replaceUrlVariables("/api/ws/{{params.id}}", {
        routeParams: { id: "100%25" },
        routeQuery: {},
      }),
    ).toBe("/api/ws/100%2525");
  });

  it("writes response values as answered", () => {
    expect(
      replaceUrlVariables("{{response.redirectPath}}&tab={{query.tab}}", {
        routeQuery: { tab: "a&b" },
        response: { redirectPath: "/settings/users?invited=1" },
      }),
    ).toBe("/settings/users?invited=1&tab=a%26b");
  });

  it("fills a plain value without encoding it", () => {
    expect(
      resolveTextVariables("{{query.status}} / {{params.id}}", {
        routeParams: { id: "ws-1" },
        routeQuery: { status: "on hold" },
      }),
    ).toBe("on hold / ws-1");
    expect(resolveTextVariables("{{query.status}}", { routeQuery: {} })).toBe(
      undefined,
    );
  });

  it("leaves a URL without tokens as it is", () => {
    expect(resolveUrlVariables("/api/plain", { routeQuery: {} })).toBe(
      "/api/plain",
    );
  });
});

describe("useChartFetch with a templated fetchUrl", () => {
  function mountFetch(
    fetchUrl: string,
    routeParams: () => Record<string, string> | undefined,
  ) {
    const state: Partial<Pick<ReturnType<typeof useChartFetch>, "isLoading">> =
      {};
    const Probe = defineComponent({
      setup() {
        const { isLoading } = useChartFetch<unknown>({ fetchUrl, routeParams });
        state.isLoading = isLoading;
        return () => h("div");
      },
    });
    mount(Probe);
    return state;
  }

  it("requests the URL of the page's record", async () => {
    mountFetch("/api/ws/{{params.id}}/facts", () => ({ id: "ws-1" }));
    await settle();
    expect(requests).toEqual(["/api/ws/ws-1/facts"]);
  });

  it("requests nothing, and shows no skeleton, while a token is unresolved", async () => {
    const state = mountFetch("/api/ws/{{params.id}}/facts", () => ({}));
    await settle();
    expect(requests).toEqual([]);
    expect(state.isLoading?.value).toBe(false);
  });

  it("follows the route to another record", async () => {
    const params = ref<Record<string, string>>({ id: "ws-1" });
    mountFetch("/api/ws/{{params.id}}/facts", () => params.value);
    await settle();
    params.value = { id: "ws-2" };
    await nextTick();
    await settle();
    expect(requests).toEqual(["/api/ws/ws-1/facts", "/api/ws/ws-2/facts"]);
  });

  it("fetches once a query value it waited for appears", async () => {
    mountFetch("/api/activity?actor={{query.actor}}", () => ({}));
    await settle();
    expect(requests).toEqual([]);
    route.query = { actor: "u-1" };
    await nextTick();
    await settle();
    expect(requests).toEqual(["/api/activity?actor=u-1"]);
  });
});

describe("useBlockItems with a templated fetchUrl", () => {
  function mountItems(routeParams: Record<string, string>) {
    const state: Partial<
      Pick<ReturnType<typeof useBlockItems<{ label: string }>>, "items">
    > = {};
    const Probe = defineComponent({
      setup() {
        const { items } = useBlockItems<{ label: string }>({
          items: () => [{ label: "static" }],
          fetchUrl: "/api/ws/{{params.id}}/billing-info",
          routeParams: () => routeParams,
        });
        state.items = items;
        return () => h("div");
      },
    });
    mount(Probe);
    return state;
  }

  it("lists the items of the page's record", async () => {
    const state = mountItems({ id: "ws-1" });
    await settle();
    expect(requests).toEqual(["/api/ws/ws-1/billing-info"]);
    expect(state.items?.value).toEqual([
      { label: "/api/ws/ws-1/billing-info" },
    ]);
  });

  it("shows its empty state, not the static items, without the record", async () => {
    const state = mountItems({});
    await settle();
    expect(requests).toEqual([]);
    expect(state.items?.value).toEqual([]);
  });
});
