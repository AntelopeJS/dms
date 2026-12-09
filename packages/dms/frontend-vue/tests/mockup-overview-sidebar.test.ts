// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { FIRST_DESIGN } from "./helpers/mockup-design-fingerprint";
import type {
  PreviewNode,
  PreviewRenderMessage,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import type { MockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import { captureKey } from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import { installedModule } from "./helpers/mockup-module-fixtures";
import { mountOverviewViewer, overviewDriver } from "./helpers/mockup-overview";
import {
  flush,
  mockupPage,
  mockupState,
  VIEWER_LOCALE,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const FIXTURES = "/api/mockup/demo/pages/orders/fixtures/orders";

const ORDERS_TREE: PreviewNode[] = [
  { type: "TableView", options: { source: { fetchUrl: `${FIXTURES}/rows` } } },
];

const ORDERS = mockupPage({ id: "orders", title: "Orders", tree: ORDERS_TREE });

const WIDGET = {
  id: "usage",
  title: "Usage",
  html: "<p>42 %</p>",
  height: 80,
};

const TENANTS = [
  { id: "acme", name: "Acme Logistics" },
  { id: "nordic", name: "Nordic Freight" },
];

const SAAS_STATE: Partial<MockupState> = {
  pages: [ORDERS],
  sidebar: { widgets: [WIDGET] },
  modules: [
    installedModule({
      id: "saas",
      title: "SaaS",
      icon: "i-ph-buildings",
      package: "@antelopejs/dms-saas",
      tenancy: true,
    }),
  ],
  tenants: TENANTS,
  entities: [
    {
      name: "orders",
      tenantScoped: true,
      fields: [{ name: "id", type: "string" }],
      rows: [
        { id: "o1", tenantId: "acme" },
        { id: "o2", tenantId: "nordic" },
        { id: "o3", tenantId: "acme" },
      ],
      pages: ["orders"],
    },
  ],
};

let viewer: MountedViewer;
const { spyOn, sayFrom, measure, bootLive } = overviewDriver(() => viewer);

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

async function openBoard(state: Partial<MockupState>): Promise<void> {
  ({ viewer } = await mountOverviewViewer(1, [], { name: "demo" }, [ORDERS]));
  await viewer.publish("state", mockupState(state));
  await flush();
  await measure();
  await bootLive();
}

/** What the live frame of `page` is asked to draw once its preview says it is ready again. */
async function drawnBy(page: string): Promise<PreviewRenderMessage> {
  const posted = spyOn(page);
  await sayFrom(page, { type: "ready" });
  const render = posted.findLast((message) => message.type === "render");
  if (render?.type !== "render") throw new Error(`${page} drew nothing`);
  return render;
}

describe("the sidebar of an Overview frame", () => {
  it("draws the spec's sidebar sketches and, in SaaS mode, the workspace switcher on the first tenant with that tenant's rows, as the Preview does (fails when the frame's navigation leaves out the widgets or the workspace)", async () => {
    await openBoard(SAAS_STATE);

    const render = await drawnBy("orders");

    expect(render.navigation?.widgets).toEqual([
      { id: "usage", caption: "Usage", html: "<p>42 %</p>", height: 80 },
    ]);
    expect(render.navigation?.workspace).toEqual({
      tenants: TENANTS,
      active: "acme",
      hidden: [{ entity: "orders", shown: 2, total: 3 }],
    });
    expect(render.tree).toEqual([
      {
        type: "TableView",
        options: {
          source: {
            fetchUrl:
              "/api/mockup/demo/tenants/acme/pages/orders/fixtures/orders/rows",
          },
        },
      },
    ]);
  });

  it("redraws the frame for the tenant picked in the switcher, with that tenant's workspace and rows (fails when the frame keeps drawing the first tenant)", async () => {
    await openBoard(SAAS_STATE);
    await drawnBy("orders");

    const posted = spyOn("orders");
    await viewer.say({ type: "tenant", id: "nordic" });
    await flush();
    const render = posted.findLast((message) => message.type === "render");

    if (render?.type !== "render") throw new Error("orders was not redrawn");
    expect(render.navigation?.workspace?.active).toBe("nordic");
    expect(render.navigation?.workspace?.hidden).toEqual([
      { entity: "orders", shown: 1, total: 3 },
    ]);
  });

  it("draws no workspace switcher without a module that brings tenancy, and keeps the sketches (fails when single-tenant mode shows a switcher)", async () => {
    await openBoard({ ...SAAS_STATE, modules: [] });

    const render = await drawnBy("orders");

    expect(render.navigation?.widgets).toHaveLength(1);
    expect(render.navigation?.workspace).toBeUndefined();
    expect(render.tree).toEqual(ORDERS_TREE);
  });
});

describe("the key of a page's capture, with its sidebar", () => {
  const key = (sidebar?: Parameters<typeof captureKey>[4]) =>
    captureKey(ORDERS, VIEWER_LOCALE, FIRST_DESIGN, "light", sidebar);

  it("changes with the sidebar's sketches and the tenant, and stays as it was with neither (fails when a frame keeps an image drawn without the widgets or for another tenant, or when every old capture goes stale)", () => {
    const plain = key();
    const workspace = { tenants: TENANTS, active: "acme", hidden: [] };

    expect(key({})).toBe(plain);
    expect(key({ widgets: [] })).toBe(plain);
    expect(key({ widgets: [WIDGET] })).not.toBe(plain);
    expect(key({ workspace })).not.toBe(plain);
    expect(key({ workspace: { ...workspace, active: "nordic" } })).not.toBe(
      key({ workspace }),
    );
  });
});
