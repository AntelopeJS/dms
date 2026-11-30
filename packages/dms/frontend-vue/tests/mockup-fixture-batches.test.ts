// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { useFixtureBatches } from "../layers/dms-ui/app/build/composables/block-preview/useFixtureBatches";
import {
  mockupNavigation,
  mockupPageRender,
  withRenderData,
  mockupRenderScope,
} from "../layers/dms-ui/app/entries/utils/mockupFrame";
import { tenantFixtureRoute } from "../layers/dms-ui/app/entries/utils/mockupTenancy";
import {
  parsePreviewMessage,
  PREVIEW_CHANNEL,
  type PreviewNode,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import type { MockupPageState } from "../layers/dms-ui/app/entries/utils/mockup";

/** The scope and fixtures a test posts, whatever they are. */
interface RenderExtras {
  scope?: JsonValue;
  fixtures?:
    JsonValue | { [route: string]: JsonValue | (() => number) | undefined };
}

const ROUTE = "/api/mockup/desk/pages/home/fixtures?v=abc";
const BATCH = { "/api/mockup/desk/pages/home/fixtures/orders": [{ id: "o1" }] };

/** A `$authFetch` answering each route with `answer`, and the routes it was asked for. */
function fetcher(answer: () => Promise<JsonValue>) {
  const asked: string[] = [];
  const authFetch = (route: string) => {
    asked.push(route);
    return answer();
  };
  return { asked, authFetch };
}

const page = (fixtures?: string) => ({
  id: "home",
  ...(fixtures !== undefined && { fixtures }),
});

describe("the fixture batches the viewer posts to its frames", () => {
  it("reads a page's batch once while its route stays the same, and again when the route's digest changes (fails when each render asks again, or a changed batch is never asked for)", async () => {
    const { asked, authFetch } = fetcher(async () => BATCH);
    const batches = useFixtureBatches(authFetch);

    const first = await batches.of(page(ROUTE));
    const second = await batches.of(page(ROUTE));
    const changed = await batches.of(
      page("/api/mockup/desk/pages/home/fixtures?v=def"),
    );

    expect(first).toEqual(BATCH);
    expect(second).toBe(first);
    expect(changed).toEqual(BATCH);
    expect(asked).toEqual([
      ROUTE,
      "/api/mockup/desk/pages/home/fixtures?v=def",
    ]);
  });

  it("asks nothing for a page that reads no fixture (fails when a page with no batch route is requested)", async () => {
    const { asked, authFetch } = fetcher(async () => BATCH);

    expect(await useFixtureBatches(authFetch).of(page())).toBeUndefined();
    expect(asked).toEqual([]);
  });

  it("reads each tenant's batch from the tenant's route, kept apart from the others (fails when a tenant gets another's rows, or the tenant id is not encoded)", async () => {
    const { asked, authFetch } = fetcher(async () => BATCH);
    const batches = useFixtureBatches(authFetch);

    await batches.of(page(ROUTE), "acme");
    await batches.of(page(ROUTE), "blue cargo");
    await batches.of(page(ROUTE), "acme");
    await batches.of(page(ROUTE));

    expect(asked).toEqual([
      "/api/mockup/desk/tenants/acme/pages/home/fixtures?v=abc",
      "/api/mockup/desk/tenants/blue%20cargo/pages/home/fixtures?v=abc",
      ROUTE,
    ]);
    expect(tenantFixtureRoute(ROUTE, "a/b")).toBe(
      "/api/mockup/desk/tenants/a%2Fb/pages/home/fixtures?v=abc",
    );
  });

  it("answers undefined to a read that failed or answered no batch, and asks again the next time (fails when a failure is kept, or the frame is sent a non-batch)", async () => {
    const answers: Array<() => Promise<JsonValue>> = [
      () => Promise.reject(new Error("offline")),
      async () => "not a batch",
      async () => BATCH,
    ];
    const { asked, authFetch } = fetcher(() => {
      const next = answers.shift();
      if (!next) throw new TypeError("no answer left");
      return next();
    });
    const batches = useFixtureBatches(authFetch);

    expect(await batches.of(page(ROUTE))).toBeUndefined();
    expect(await batches.of(page(ROUTE))).toBeUndefined();
    expect(await batches.of(page(ROUTE))).toEqual(BATCH);
    expect(asked).toHaveLength(3);
  });
});

describe("the render a mockup page posts to its frame", () => {
  const state: MockupPageState = {
    id: "home",
    title: "Home",
    options: {},
    tree: [{ type: "KpiCard" }],
    paths: {},
  };
  const navigation = mockupNavigation({
    title: "Desk",
    categories: [],
    pages: [state],
    active: "home",
  });

  it("carries the scope and the fixtures it is given, and names none when it is given none (fails when a render with no scope names one, or the fixtures are dropped)", () => {
    const bare = mockupPageRender(state, state.tree, navigation);
    const scope = mockupRenderScope("home", "acme", false, state.tree);
    const scoped = withRenderData(bare, { scope, fixtures: BATCH });

    expect(scoped).toMatchObject({ scope, fixtures: BATCH });
    expect(bare).not.toHaveProperty("scope");
    expect(bare).not.toHaveProperty("fixtures");
    expect(withRenderData(bare, {})).toEqual(bare);
  });

  it("is the same scope for the same page, tenant, data mode, tree and row, and another for any other (fails when the scope leaves out the tenant, the data mode, the tree or the row, or two ids that join alike share one)", () => {
    const scope = (
      page: string,
      tenant: string | undefined,
      realData: boolean,
      tree: PreviewNode[] = state.tree,
      params?: Record<string, string>,
    ) => mockupRenderScope(page, tenant, realData, tree, params);

    expect(scope("home", "acme", false)).toBe(scope("home", "acme", false));
    expect(scope("home", undefined, false)).not.toBe(
      scope("home", undefined, true),
    );
    expect(scope("home", "acme", false)).not.toBe(
      scope("home", undefined, false),
    );
    expect(scope("home", "1,2", false)).not.toBe(scope("home,1", "2", false));
    expect(scope("home", undefined, false)).not.toBe(
      scope("home", undefined, false, [
        { type: "KpiCard", options: { title: "Revenue" } },
      ]),
    );
    expect(scope("home", undefined, false)).not.toBe(
      scope("home", undefined, false, state.tree, { order: "o2" }),
    );
  });

  it("is read by the frame with its scope and fixtures checked as strictly as its other fields (fails when a scope that is no string or fixtures that are not JSON are drawn)", () => {
    const render = (extra: RenderExtras) =>
      parsePreviewMessage({
        channel: PREVIEW_CHANNEL,
        type: "render",
        tree: [],
        ...extra,
      });

    expect(render({ scope: "home", fixtures: BATCH })).toMatchObject({
      scope: "home",
      fixtures: BATCH,
    });
    expect(render({})).toBeDefined();
    expect(render({ scope: 3 })).toBeUndefined();
    expect(render({ fixtures: "orders" })).toBeUndefined();
    expect(render({ fixtures: [] })).toBeUndefined();
    expect(render({ fixtures: { orders: () => 1 } })).toBeUndefined();
    expect(render({ fixtures: { orders: undefined } })).toBeUndefined();
  });
});
