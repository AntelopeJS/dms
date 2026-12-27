// @vitest-environment jsdom
import { effectScope } from "vue";
import { describe, expect, it, vi } from "vitest";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import {
  fixturesForRender,
  useFixtureBatches,
} from "../layers/dms-ui/app/entries/composables/block-preview/useFixtureBatches";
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

  it("reads a batch again after a read that failed or answered no batch, and resolves with it once it arrives (fails when the first failure is taken as an answer, or a non-batch is sent to the frame)", async () => {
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
    const batches = useFixtureBatches(authFetch, { retryDelaysMs: [1, 1] });

    expect(await batches.of(page(ROUTE))).toEqual(BATCH);
    expect(asked).toEqual([ROUTE, ROUTE, ROUTE]);
  });

  it("rejects with why the last try failed once every retry did, and asks again from the start the next time (fails when a failure is kept, the retries are unbounded, or the error is lost)", async () => {
    let healthy = false;
    const { asked, authFetch } = fetcher(() =>
      healthy
        ? Promise.resolve(BATCH)
        : Promise.reject(new Error(`offline ${asked.length}`)),
    );
    const batches = useFixtureBatches(authFetch, { retryDelaysMs: [1, 1] });

    await expect(batches.of(page(ROUTE))).rejects.toThrow("offline 3");
    expect(asked).toHaveLength(3);
    healthy = true;
    expect(await batches.of(page(ROUTE))).toEqual(BATCH);
    expect(asked).toHaveLength(4);
  });

  it("stops asking once the scope it was made in is disposed (fails when a viewer that left keeps retrying)", async () => {
    const scope = effectScope();
    const { asked, authFetch } = fetcher(() =>
      Promise.reject(new Error("offline")),
    );
    const batches = scope.run(() =>
      useFixtureBatches(authFetch, { retryDelaysMs: [20, 20] }),
    );

    const failed = batches?.of(page(ROUTE));
    scope.stop();

    await expect(failed).rejects.toThrow();
    expect(asked).toHaveLength(1);
  });
});

describe("the fixtures a render of a page carries", () => {
  it("is none for a page that reads none, and its batch otherwise (fails when a page with no fixture is held back, or a batch is not carried)", async () => {
    const { authFetch } = fetcher(async () => BATCH);
    const batches = useFixtureBatches(authFetch);
    const onFailure = vi.fn();

    expect(
      await fixturesForRender(batches, page(), undefined, onFailure),
    ).toEqual({ fixtures: undefined });
    expect(
      await fixturesForRender(batches, page(ROUTE), undefined, onFailure),
    ).toEqual({ fixtures: BATCH });
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("is withheld, and its failure reported once, when its batch cannot be read, so the frame keeps what it showed (fails when the page is rendered without its fixtures, whose routes no longer answer)", async () => {
    const { authFetch } = fetcher(() => Promise.reject(new Error("offline")));
    const batches = useFixtureBatches(authFetch, { retryDelaysMs: [1] });
    const onFailure = vi.fn();

    const read = await fixturesForRender(
      batches,
      page(ROUTE),
      "acme",
      onFailure,
    );

    expect(read).toBeUndefined();
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(onFailure).toHaveBeenCalledWith(new Error("offline"));
  });
});

describe("the fixtures of a page left while they are read", () => {
  it.each([
    ["between two tries", [20, 20]],
    ["during the last try", []],
  ])(
    "tells no failure when it is left %s (fails when an error shows over the page opened since)",
    async (_when, retryDelaysMs) => {
      const scope = effectScope();
      const { authFetch } = fetcher(() => Promise.reject(new Error("offline")));
      const batches = scope.run(() =>
        useFixtureBatches(authFetch, { retryDelaysMs }),
      );
      if (!batches) throw new Error("the batches did not start");
      const onFailure = vi.fn();

      const read = fixturesForRender(
        batches,
        page(ROUTE),
        undefined,
        onFailure,
      );
      scope.stop();

      expect(await read).toBeUndefined();
      expect(onFailure).not.toHaveBeenCalled();
    },
  );
});

describe("the render a mockup page posts to its frame", () => {
  const state: MockupPageState = {
    id: "home",
    title: "Home",
    place: { kind: "app" },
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
    const bare = mockupPageRender(state, state.tree, navigation, "light");
    const scope = mockupRenderScope("home", "acme", state.tree);
    const scoped = withRenderData(bare, { scope, fixtures: BATCH });

    expect(scoped).toMatchObject({ scope, fixtures: BATCH });
    expect(bare).not.toHaveProperty("scope");
    expect(bare).not.toHaveProperty("fixtures");
    expect(withRenderData(bare, {})).toEqual(bare);
  });

  it("is the same scope for the same page, tenant, tree and row, and another for any other (fails when the scope leaves out the tenant, the tree or the row, or two ids that join alike share one)", () => {
    const scope = (
      page: string,
      tenant: string | undefined,
      tree: PreviewNode[] = state.tree,
      params?: Record<string, string>,
    ) => mockupRenderScope(page, tenant, tree, params);

    expect(scope("home", "acme")).toBe(scope("home", "acme"));
    expect(scope("home", "acme")).not.toBe(scope("home", undefined));
    expect(scope("home", "1,2")).not.toBe(scope("home,1", "2"));
    expect(scope("home", undefined)).not.toBe(
      scope("home", undefined, [
        { type: "KpiCard", options: { title: "Revenue" } },
      ]),
    );
    expect(scope("home", undefined)).not.toBe(
      scope("home", undefined, state.tree, { order: "o2" }),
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
