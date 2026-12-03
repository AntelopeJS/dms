// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type {
  MockupModule,
  MockupState,
} from "../layers/dms-ui/app/entries/utils/mockup";
import type {
  PreviewNavigation,
  PreviewNode,
  PreviewRenderMessage,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import {
  flush,
  mockupPage,
  mockupSpec,
  mockupState,
  mountViewer,
  rendered,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import {
  customModule,
  installedModule,
  missingModule,
} from "./helpers/mockup-module-fixtures";

const FIXTURES = "/api/mockup/demo/pages/orders/fixtures/orders";

const ORDERS_TREE: PreviewNode[] = [
  {
    type: "TableView",
    options: { source: { fetchUrl: `${FIXTURES}/rows` } },
  },
];

const PAGES = [mockupPage({ tree: ORDERS_TREE })];

const SAAS: MockupModule = installedModule({
  id: "saas",
  title: "SaaS",
  icon: "i-ph-buildings",
  package: "@antelopejs/dms-saas",
  tenancy: true,
});
const FLEET: MockupModule = customModule({
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
});

const TENANTS = [
  { id: "acme", name: "Acme Logistics", plan: "Pro" },
  { id: "nordic", name: "Nordic Freight" },
];

const ORDER_ENTITY = {
  name: "orders",
  tenantScoped: true as const,
  fields: [{ name: "id", type: "string" as const }],
  rows: [
    { id: "o1", tenantId: "acme" },
    { id: "o2", tenantId: "nordic" },
    { id: "o3", tenantId: "acme" },
  ],
  pages: ["orders"],
};

const SAAS_STATE: Partial<MockupState> = {
  pages: PAGES,
  modules: [SAAS],
  tenants: TENANTS,
  entities: [ORDER_ENTITY],
};

let viewer: MountedViewer;
let runtime: MockupRuntime;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);

async function mount(
  state: Partial<MockupState>,
  query?: Record<string, string>,
): Promise<void> {
  runtime = stubMockupRuntime({ spec: mockupSpec(), blocks: [], query });
  viewer = await mountViewer();
  await viewer.publish("state", mockupState(state));
  await viewer.say({ type: "ready" });
}

function lastRender(): PreviewRenderMessage {
  const message = rendered(viewer.posted).at(-1);
  if (!message) throw new Error("The viewer drew nothing");
  return message;
}

const sourceSchema = z.object({
  source: z.object({ fetchUrl: z.string() }),
});

/** The URL the first block of the last render fetches its rows from. */
function fetchUrlOf(message: PreviewRenderMessage): string {
  const tree = Array.isArray(message.tree) ? message.tree : [message.tree];
  return sourceSchema.parse(tree[0]?.options).source.fetchUrl;
}

function navigationOf(message: PreviewRenderMessage): PreviewNavigation {
  if (!message.navigation) throw new Error("No sidebar was drawn");
  return message.navigation;
}

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("SaaS mode of a mockup that installs a module with tenancy", () => {
  it("has no Single-tenant / SaaS toggle in the top bar, whatever modules the state lists (fails when a toggle comes back for saas, or for any module)", async () => {
    await mount(SAAS_STATE);
    expect(find("[data-dms-mockup-tenancy]")).toBeNull();
    expect(find("[data-dms-mockup-tenancy-mode]")).toBeNull();

    await viewer.publish(
      "state",
      mockupState({ pages: PAGES, modules: [FLEET] }),
    );
    expect(find("[data-dms-mockup-tenancy]")).toBeNull();
  });

  it("draws the page for the first tenant at once: its fixture URLs, the workspace with the hidden rows, and the switcher widget of the module (fails when SaaS mode waits for a choice, or a part of the redraw still reads every tenant's rows)", async () => {
    await mount(SAAS_STATE);

    const message = lastRender();
    expect(fetchUrlOf(message)).toBe(
      "/api/mockup/demo/tenants/acme/pages/orders/fixtures/orders/rows",
    );
    expect(navigationOf(message).workspace).toEqual({
      tenants: TENANTS,
      active: "acme",
      hidden: [{ entity: "orders", shown: 2, total: 3 }],
    });
  });

  it("selects the first tenant while no page is open, on the Overview that opens the viewer, so the first page opened is drawn for it with no pick made (fails when SaaS mode needs a page to be open)", async () => {
    await mount(SAAS_STATE, { name: "demo" });
    expect(rendered(viewer.posted)).toEqual([]);

    runtime.route.query = { name: "demo", page: "orders" };
    await flush();
    await viewer.say({ type: "ready" });

    const message = lastRender();
    expect(navigationOf(message).workspace?.active).toBe("acme");
  });

  it("starts on the tenant the page's query names, and on the first when it names none the spec lists (fails when the query is ignored or an unknown id stays active)", async () => {
    await mount(SAAS_STATE, { name: "demo", page: "orders", tenant: "nordic" });
    expect(navigationOf(lastRender()).workspace?.active).toBe("nordic");
    viewer.unmount();

    await mount(SAAS_STATE, { name: "demo", page: "orders", tenant: "ghost" });
    expect(navigationOf(lastRender()).workspace?.active).toBe("acme");
  });

  it("is not tied to the saas id: any installed module with tenancy turns it on (fails when the viewer looks for one module id)", async () => {
    await mount({
      ...SAAS_STATE,
      modules: [
        installedModule({
          id: "billing-suite",
          title: "Billing suite",
          icon: "i-ph-receipt",
          package: "@acme/dms-billing-suite",
          tenancy: true,
        }),
      ],
    });

    expect(navigationOf(lastRender()).workspace?.active).toBe("acme");
  });

  it("switches tenant on the frame's message and redraws for it, counting that tenant's rows (fails when the message is ignored, or the counts stay the first tenant's)", async () => {
    await mount(SAAS_STATE);

    await viewer.say({ type: "tenant", id: "nordic" });

    const message = lastRender();
    expect(fetchUrlOf(message)).toBe(
      "/api/mockup/demo/tenants/nordic/pages/orders/fixtures/orders/rows",
    );
    expect(navigationOf(message).workspace).toMatchObject({
      active: "nordic",
      hidden: [{ entity: "orders", shown: 1, total: 3 }],
    });
  });

  it("hides no row while the module store is open, which no page's rows belong to, and keeps the active tenant (fails when the store reports the first page's hidden rows)", async () => {
    await mount(SAAS_STATE);

    await viewer.say({ type: "modules" });

    expect(navigationOf(lastRender()).workspace).toEqual({
      tenants: TENANTS,
      active: "acme",
      hidden: [],
    });
  });

  it("falls back to the first tenant once the active one leaves the spec (fails when a tenant that no longer exists stays active)", async () => {
    await mount(SAAS_STATE);
    await viewer.say({ type: "tenant", id: "nordic" });

    await viewer.publish(
      "state",
      mockupState({ ...SAAS_STATE, tenants: [TENANTS[0] ?? TENANTS[1]] }),
    );

    expect(navigationOf(lastRender()).workspace?.active).toBe("acme");
  });

  it("draws no workspace and no tenant URLs for a spec that lists no tenant, while a module still has tenancy (fails when SaaS mode needs tenants to draw the page)", async () => {
    await mount({ ...SAAS_STATE, tenants: undefined });

    const message = lastRender();
    expect(fetchUrlOf(message)).toBe(`${FIXTURES}/rows`);
    expect(navigationOf(message).workspace).toBeUndefined();
  });

  it("stays out of SaaS mode while the module that owns the tenant gate is not installed (fails when a module that is only listed makes the app multi-tenant)", async () => {
    await mount({
      ...SAAS_STATE,
      modules: [
        missingModule({
          id: "saas",
          title: "$modules.store.catalog.saas.title",
          icon: "i-ph-buildings",
          package: "@antelopejs/dms-saas",
        }),
      ],
    });

    expect(fetchUrlOf(lastRender())).toBe(`${FIXTURES}/rows`);
    expect(navigationOf(lastRender()).workspace).toBeUndefined();
  });

  it("leaves SaaS mode when no installed module has tenancy any more (fails when the mode outlives the module)", async () => {
    await mount(SAAS_STATE);

    await viewer.publish(
      "state",
      mockupState({ ...SAAS_STATE, modules: [FLEET] }),
    );

    expect(fetchUrlOf(lastRender())).toBe(`${FIXTURES}/rows`);
    expect(navigationOf(lastRender()).workspace).toBeUndefined();
  });
});
