// @vitest-environment jsdom
/**
 * `$authFetch` of a preview frame answers a GET the fixture batch covers from
 * the batch, and sends every other request to the network.
 *
 * @packageDocumentation
 */
import { createApp, defineComponent, h, ref, shallowRef } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { setLocalFetchAnswerer } from "../layers/dms-core/app/utils/localFetchAnswers";
import { useBlockPreviewEmbed } from "../layers/dms-ui/app/entries/composables/block-preview/useBlockPreviewEmbed";
import { PREVIEW_CHANNEL } from "../layers/dms-ui/app/entries/utils/blockPreview";
import { createPreviewFixtureAnswers } from "../layers/dms-ui/app/entries/utils/previewFixtureAnswers";

const engine = await import("#dms/frontend-module");
vi.stubGlobal("$fetch", engine.$fetch);
vi.stubGlobal("useDmsState", engine.useDmsState);
vi.stubGlobal("useDmsRuntimeConfig", () => ({
  public: { dms: { baseURL: "https://backend.test" } },
}));
vi.stubGlobal("useDmsApp", () => ({ $i18n: { locale: ref("en") } }));
vi.stubGlobal("HTTP_UNAUTHORIZED", 401);
vi.stubGlobal("useDmsUserSession", () => ({ loggedIn: ref(true) }));
vi.stubGlobal("useSessionRecovery", () => ({
  refreshSession: vi.fn(async () => true),
  reconcileSession: vi.fn(),
  redirectToAuth: vi.fn(),
}));
const { useAuthFetch } =
  await import("../layers/dms-core/app/composables/auth/useAuthFetch");

const FIXTURES = "/api/mockup/desk/pages/home/fixtures";
const ORDERS = [
  { _id: "o1", status: "paid", total: 120 },
  { _id: "o2", status: "pending", total: 480 },
  { _id: "o3", status: "paid", total: 75 },
];

const sent: string[] = [];
const platformFetch = vi.fn(
  async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    sent.push(`${init?.method ?? "GET"} ${String(input)}`);
    return new Response(JSON.stringify({ from: "network" }), {
      headers: { "content-type": "application/json" },
    });
  },
);

function authFetch() {
  const app = createApp({});
  engine.provideDmsFrontendRuntime(app, engine.createDmsFrontendRuntime());
  return app.runWithContext(() => {
    engine.useDmsState("dms.realtime.sessionId", () => undefined);
    return useAuthFetch();
  }).$authFetch;
}

function install(batch: Record<string, JsonValue>): void {
  const answers = createPreviewFixtureAnswers();
  answers.replace(batch);
  setLocalFetchAnswerer(answers.answer);
}

beforeEach(() => {
  sent.length = 0;
  platformFetch.mockClear();
  vi.stubGlobal("fetch", platformFetch);
  install({ [`${FIXTURES}/orders`]: ORDERS });
});

afterEach(() => {
  setLocalFetchAnswerer(undefined);
});

it("answers a GET of a fixture the batch holds with no request, its query read from the options as the network would have received it (fails when a covered read is sent, or the query option is dropped)", async () => {
  const $authFetch = authFetch();

  const fixture = await $authFetch<JsonValue>(`${FIXTURES}/orders`);
  const page = await $authFetch<JsonValue>(`${FIXTURES}/orders/rows`, {
    query: { sortKey: "total", sortDirection: "desc", limit: 2 },
  });
  const paid = await $authFetch<JsonValue>(`${FIXTURES}/orders/rows`, {
    params: { filter_status: ["is:paid", "is_not:pending"] },
  });

  expect(fixture).toEqual(ORDERS);
  expect(page).toEqual({ results: [ORDERS[1], ORDERS[0]], total: 3 });
  expect(paid).toEqual({ results: [ORDERS[0], ORDERS[2]], total: 2 });
  expect(platformFetch).not.toHaveBeenCalled();
});

it("answers a read of a row it lacks with the 404 a block reads, as the route did (fails when the failure carries no status or body)", async () => {
  const $authFetch = authFetch();

  await expect(
    $authFetch(`${FIXTURES}/orders/record?id=o9`),
  ).rejects.toMatchObject({
    status: 404,
    statusCode: 404,
    data: { message: "$dms.refusals.mockup.row_not_found" },
    response: { status: 404 },
  });
  expect(platformFetch).not.toHaveBeenCalled();
});

it("sends the saves to the network, a write under a fixture's route included (fails when every request under a fixture is answered locally)", async () => {
  const $authFetch = authFetch();

  await $authFetch(`${FIXTURES}/orders/rows?id=o1`, {
    method: "PUT",
    body: { total: 1 },
  });
  await $authFetch(`${FIXTURES}/orders/rows/archive`, {
    method: "put",
    body: {},
  });

  expect(sent).toEqual([
    `PUT https://backend.test${FIXTURES}/orders/rows?id=o1`,
    `PUT https://backend.test${FIXTURES}/orders/rows/archive`,
  ]);
});

it("sends a GET the batch cannot answer to the network, a download and a request with a body included (fails when a miss answers an empty list)", async () => {
  const $authFetch = authFetch();

  await $authFetch(`${FIXTURES}/nothing`);
  await $authFetch("/api/orders");
  await $authFetch(`${FIXTURES}/orders`, { responseType: "blob" });
  await $authFetch(`${FIXTURES}/orders/rows`, { body: { limit: 1 } });

  expect(sent).toHaveLength(4);
});

it("goes back to the network once the answerer is removed (fails when a frame that was torn down keeps answering)", async () => {
  const $authFetch = authFetch();
  setLocalFetchAnswerer(undefined);

  await $authFetch(`${FIXTURES}/orders`);

  expect(sent).toEqual([`GET https://backend.test${FIXTURES}/orders`]);
});

/** Mounts the embed side of `/dms-preview` as a frame of the mockup viewer; the returned function takes it down. */
function mountViewerFrame(): () => void {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = () => undefined;
      disconnect = () => undefined;
    },
  );
  const app = createApp(
    defineComponent({
      setup() {
        const root = shallowRef<HTMLElement | null>(null);
        useBlockPreviewEmbed({
          root,
          initialState: { tree: [{ type: "Form" }] },
          setLocale: () => undefined,
          isMockupFrame: true,
        });
        return () => h("div", { ref: root });
      },
    }),
  );
  app.mount(document.createElement("div"));
  return () => app.unmount();
}

function renderFrom(origin: string): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: {
        channel: PREVIEW_CHANNEL,
        type: "render",
        tree: [{ type: "Form" }],
      },
      source: window.parent,
      origin,
    }),
  );
}

it("sends a write from a preview frame only while the tree drawn is the viewer's, and every read (fails when a button of a link's or another site's tree saves with the visitor's session, through the raw fetch or a lower-case method included)", async () => {
  const $authFetch = authFetch();
  const unmount = mountViewerFrame();
  const save = () => $authFetch("/api/orders/o1", { method: "delete" });
  const refusal = {
    status: 403,
    data: { message: "$error.read_only_demo" },
  };

  await expect(save()).rejects.toMatchObject(refusal);
  await expect(
    $authFetch.raw("/api/orders", { method: "POST", body: {} }),
  ).rejects.toMatchObject(refusal);
  await $authFetch("/api/orders");
  expect(sent.splice(0)).toEqual(["GET https://backend.test/api/orders"]);

  renderFrom(window.location.origin);
  await save();
  renderFrom("https://docs.example");
  await expect(save()).rejects.toMatchObject(refusal);
  expect(sent.splice(0)).toHaveLength(1);

  unmount();
  await save();
  expect(sent).toHaveLength(1);
});
