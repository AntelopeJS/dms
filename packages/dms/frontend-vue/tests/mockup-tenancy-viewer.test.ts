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
  type MountedViewer,
} from "./helpers/mockup-runtime";

const FIXTURES = "/api/mockup/demo/pages/orders/fixtures/orders";

const ORDERS_TREE: PreviewNode[] = [
  {
    type: "TableView",
    options: { source: { fetchUrl: `${FIXTURES}/rows` } },
  },
];

const PAGES = [
  mockupPage({ tree: ORDERS_TREE }),
  mockupPage({ id: "saas-overview", title: "Overview", tree: [] }),
  mockupPage({ id: "saas-workspace-general", title: "General", tree: [] }),
];

const SAAS: MockupModule = {
  id: "saas",
  title: "SaaS",
  icon: "i-ph-buildings",
  package: "@antelopejs/dms-saas",
  categories: [],
  pages: ["saas-overview"],
  tenant: {
    title: "Workspace",
    categories: [],
    pages: ["saas-workspace-general"],
  },
};
const FLEET: MockupModule = {
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
  categories: [],
  pages: [],
};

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

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);

async function mount(state: Partial<MockupState>): Promise<void> {
  stubMockupRuntime({ spec: mockupSpec(), blocks: [] });
  viewer = await mountViewer();
  await viewer.publish("state", mockupState(state));
  await viewer.say({ type: "ready" });
}

async function chooseMode(mode: "single" | "saas"): Promise<void> {
  find(`[data-dms-mockup-tenancy-mode="${mode}"]`)?.click();
  await flush();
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

describe("the Single-tenant / SaaS toggle of the top bar", () => {
  it("shows while the state lists the saas module, and not for a mockup that lists others (fails when it shows for any module, or hides for saas next to another module)", async () => {
    await mount({ pages: PAGES, modules: [FLEET] });
    expect(find("[data-dms-mockup-tenancy]")).toBeNull();

    await viewer.publish(
      "state",
      mockupState({ pages: PAGES, modules: [FLEET, SAAS] }),
    );
    expect(find("[data-dms-mockup-tenancy]")).not.toBeNull();

    await viewer.publish("state", mockupState({ pages: PAGES }));
    expect(find("[data-dms-mockup-tenancy]")).toBeNull();
  });

  it("starts in single-tenant mode: the frame draws the platform side, the plain fixture URLs and no workspace (fails when SaaS mode is the default)", async () => {
    await mount(SAAS_STATE);

    const message = lastRender();
    expect(fetchUrlOf(message)).toBe(`${FIXTURES}/rows`);
    expect(navigationOf(message).workspace).toBeUndefined();
    expect(
      navigationOf(message).modules?.[0]?.sections[0]?.items.map(
        (item) => item.id,
      ),
    ).toEqual(["saas-overview"]);
    expect(
      find('[data-dms-mockup-tenancy-mode="single"]')?.getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");
  });
});

describe("SaaS mode in the viewer", () => {
  it("redraws the page for the first tenant: its fixture URLs, the tenant side of the menu and the workspace with the hidden rows (fails when a part of the redraw still reads the platform side or every tenant's rows)", async () => {
    await mount(SAAS_STATE);

    await chooseMode("saas");

    const message = lastRender();
    expect(fetchUrlOf(message)).toBe(
      "/api/mockup/demo/tenants/acme/pages/orders/fixtures/orders/rows",
    );
    expect(navigationOf(message).workspace).toEqual({
      tenants: TENANTS,
      active: "acme",
      hidden: [{ entity: "orders", shown: 2, total: 3 }],
    });
    expect(navigationOf(message).modules?.[0]).toMatchObject({
      id: "saas",
      title: "Workspace",
      sections: [{ items: [{ id: "saas-workspace-general" }] }],
    });
    expect(
      find('[data-dms-mockup-tenancy-mode="saas"]')?.getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");
  });

  it("goes back to the page as written when single-tenant mode is chosen again (fails when the tenant URLs stay)", async () => {
    await mount(SAAS_STATE);
    await chooseMode("saas");

    await chooseMode("single");

    const message = lastRender();
    expect(fetchUrlOf(message)).toBe(`${FIXTURES}/rows`);
    expect(navigationOf(message).workspace).toBeUndefined();
  });

  it("switches tenant on the frame's message and redraws for it, counting that tenant's rows (fails when the message is ignored, or the counts stay the first tenant's)", async () => {
    await mount(SAAS_STATE);
    await chooseMode("saas");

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

  it("falls back to the first tenant once the active one leaves the spec (fails when a tenant that no longer exists stays active)", async () => {
    await mount(SAAS_STATE);
    await chooseMode("saas");
    await viewer.say({ type: "tenant", id: "nordic" });

    await viewer.publish(
      "state",
      mockupState({ ...SAAS_STATE, tenants: [TENANTS[0] ?? TENANTS[1]] }),
    );

    expect(navigationOf(lastRender()).workspace?.active).toBe("acme");
  });

  it("draws the tenant side without a switcher or tenant URLs for a spec that lists no tenant (fails when SaaS mode needs tenants to draw its menu)", async () => {
    await mount({ ...SAAS_STATE, tenants: undefined });

    await chooseMode("saas");

    const message = lastRender();
    expect(fetchUrlOf(message)).toBe(`${FIXTURES}/rows`);
    expect(navigationOf(message).workspace).toBeUndefined();
    expect(navigationOf(message).modules?.[0]?.title).toBe("Workspace");
  });

  it("leaves SaaS mode when the spec stops listing the saas module (fails when the mode outlives the module)", async () => {
    await mount(SAAS_STATE);
    await chooseMode("saas");

    await viewer.publish(
      "state",
      mockupState({ ...SAAS_STATE, modules: [FLEET] }),
    );

    expect(fetchUrlOf(lastRender())).toBe(`${FIXTURES}/rows`);
    expect(navigationOf(lastRender()).workspace).toBeUndefined();
  });
});
