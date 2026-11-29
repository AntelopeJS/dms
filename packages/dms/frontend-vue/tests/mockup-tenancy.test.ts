import { describe, expect, it } from "vitest";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import type { isObject } from "../layers/dms-core/app/utils/type-check";
import {
  isPreviewNavigation,
  parsePreviewOutboundMessage,
  PREVIEW_CHANNEL,
  type PreviewNavigation,
  type PreviewNode,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import {
  type MockupModule,
  parseMockupState,
} from "../layers/dms-ui/app/entries/utils/mockup";
import { mockupNavigation } from "../layers/dms-ui/app/entries/utils/mockupFrame";
import {
  activeTenantId,
  hiddenRows,
  mockupWorkspace,
  withTenantFixtures,
} from "../layers/dms-ui/app/entries/utils/mockupTenancy";
import { mockupState } from "./helpers/mockup-runtime";

/** What a stream event may carry: anything, once parsed. */
type Received = Parameters<typeof isObject>[0];

const TENANTS = [
  { id: "acme", name: "Acme Logistics", plan: "Pro" },
  { id: "nordic", name: "Nordic Freight" },
];

const FIXTURES = "/api/mockup/demo/pages/orders/fixtures/orders";
const TENANT_FIXTURES =
  "/api/mockup/demo/tenants/acme/pages/orders/fixtures/orders";

describe("the tenant URL of a page's tree", () => {
  it("moves every fixture URL under the tenant, at any depth, keeping each suffix and query (fails when only a top-level option is moved, or a suffix is dropped)", () => {
    const tree: PreviewNode[] = [
      {
        type: "TableView",
        options: {
          source: { fetchUrl: `${FIXTURES}/rows` },
          detailsUrl: `${FIXTURES}/rows/get?id={{params.id}}`,
          nested: { deep: [{ url: `${FIXTURES}/record?id=1` }] },
        },
        children: [
          {
            id: "child",
            type: "Form",
            options: { saveUrl: `${FIXTURES}/rows?id=1` },
            children: [
              { type: "Kanban", options: { url: `${FIXTURES}/rows/list` } },
            ],
          },
        ],
      },
    ];

    expect(withTenantFixtures(tree, "demo", "acme")).toEqual([
      {
        type: "TableView",
        options: {
          source: { fetchUrl: `${TENANT_FIXTURES}/rows` },
          detailsUrl: `${TENANT_FIXTURES}/rows/get?id={{params.id}}`,
          nested: { deep: [{ url: `${TENANT_FIXTURES}/record?id=1` }] },
        },
        children: [
          {
            id: "child",
            type: "Form",
            options: { saveUrl: `${TENANT_FIXTURES}/rows?id=1` },
            children: [
              {
                type: "Kanban",
                options: { url: `${TENANT_FIXTURES}/rows/list` },
              },
            ],
          },
        ],
      },
    ]);
  });

  it("leaves another mockup's routes, a route of this mockup that is no fixture's, and a string that only holds the prefix as they are (fails when a prefix match is loose: another mockup whose name starts the same, history, or prose)", () => {
    const untouched = {
      other: "/api/mockup/demo2/pages/orders/fixtures/orders/rows",
      spec: "/api/mockup/demo/spec",
      history: "/api/mockup/demo/history/3/pages/orders/fixtures/orders",
      live: "/api/orders",
      prose: `see ${FIXTURES}`,
      number: 3,
      flag: true,
      nothing: null,
    };
    const tree: PreviewNode[] = [{ type: "Text", options: untouched }];

    expect(withTenantFixtures(tree, "demo", "acme")).toEqual(tree);
  });

  it("encodes the tenant id the way a URL path takes it, and leaves its input as it was (fails when an id with a space or a slash breaks the path, or the tree is rewritten in place)", () => {
    const tree: PreviewNode[] = [
      { type: "Table", options: { url: `${FIXTURES}/rows` } },
    ];
    const before = structuredClone(tree);

    const scoped = withTenantFixtures(tree, "demo", "blue cargo/eu");

    expect(scoped[0]?.options?.url).toBe(
      "/api/mockup/demo/tenants/blue%20cargo%2Feu/pages/orders/fixtures/orders/rows",
    );
    expect(tree).toEqual(before);
  });

  it("keeps a node's own fields, and a node with neither options nor children as it is (fails when the rewrite rebuilds a node and drops its type, id or slot)", () => {
    const tree: PreviewNode[] = [
      { componentName: "dms-section" },
      {
        type: "Grid",
        children: [{ id: "a", slot: "main", colSpan: 2, type: "Text" }],
      },
    ];

    expect(withTenantFixtures(tree, "demo", "acme")).toEqual(tree);
  });
});

const ORDER_PAGES = ["orders", "dashboard"];

function entity(
  name: string,
  tenantScoped: boolean,
  rows: Array<Record<string, JsonValue>>,
  pages = ORDER_PAGES,
) {
  return {
    name,
    ...(tenantScoped && { tenantScoped: true as const }),
    fields: [{ name: "id", type: "string" as const }],
    rows,
    pages,
  };
}

const SCOPED_ORDERS = entity("orders", true, [
  { id: "o1", tenantId: "acme" },
  { id: "o2", tenantId: "nordic" },
  { id: "o3", tenantId: "acme" },
  { id: "o4" },
]);

describe("the rows a tenant sees on a page", () => {
  it("counts, for each tenant-scoped entity the page holds, the rows whose tenantId is the tenant's, out of all of them (fails when another tenant's rows are counted, a row without a tenantId is shown, or the total is the shown count)", () => {
    expect(hiddenRows([SCOPED_ORDERS], "orders", "acme")).toEqual([
      { entity: "orders", shown: 2, total: 4 },
    ]);
    expect(hiddenRows([SCOPED_ORDERS], "orders", "ghost")).toEqual([
      { entity: "orders", shown: 0, total: 4 },
    ]);
  });

  it("joins the counts of several entities in the entities' order, and skips an entity that is not tenant-scoped or that the page does not hold (fails when a plain entity is counted, or an entity of another page is)", () => {
    const shipments = entity("shipments", true, [
      { id: "s1", tenantId: "nordic" },
    ]);
    const customers = entity("customers", false, [{ id: "c1" }]);
    const elsewhere = entity(
      "invoices",
      true,
      [{ id: "i1", tenantId: "acme" }],
      ["billing"],
    );

    expect(
      hiddenRows(
        [SCOPED_ORDERS, customers, shipments, elsewhere],
        "orders",
        "nordic",
      ),
    ).toEqual([
      { entity: "orders", shown: 1, total: 4 },
      { entity: "shipments", shown: 1, total: 1 },
    ]);
  });

  it("counts nothing for a page no entity holds, no page, or no entities (fails when the first entity is counted for any page)", () => {
    expect(hiddenRows([SCOPED_ORDERS], "settings", "acme")).toEqual([]);
    expect(hiddenRows([SCOPED_ORDERS], undefined, "acme")).toEqual([]);
    expect(hiddenRows(undefined, "orders", "acme")).toEqual([]);
  });
});

describe("the active tenant and the workspace the frame draws", () => {
  it("is the tenant picked while the spec lists it, else the first one, and none for a spec without tenants (fails when an unknown id stays active)", () => {
    expect(activeTenantId(TENANTS, "nordic")).toBe("nordic");
    expect(activeTenantId(TENANTS, "gone")).toBe("acme");
    expect(activeTenantId(TENANTS, undefined)).toBe("acme");
    expect(activeTenantId([], "acme")).toBeUndefined();
  });

  it("is drawn in SaaS mode alone, with the tenants, the active id and the hidden rows of the page (fails when single-tenant mode draws a switcher, or a spec without tenants does)", () => {
    const saas = { mode: "saas", tenant: "acme" } as const;

    expect(mockupWorkspace(TENANTS, saas, [SCOPED_ORDERS], "orders")).toEqual({
      tenants: TENANTS,
      active: "acme",
      hidden: [{ entity: "orders", shown: 2, total: 4 }],
    });
    expect(
      mockupWorkspace(TENANTS, { mode: "single" }, [SCOPED_ORDERS], "orders"),
    ).toBeUndefined();
    expect(
      mockupWorkspace([], saas, [SCOPED_ORDERS], "orders"),
    ).toBeUndefined();
    expect(
      mockupWorkspace(TENANTS, { mode: "saas" }, [SCOPED_ORDERS], "orders"),
    ).toBeUndefined();
  });
});

const SAAS: MockupModule = {
  id: "saas",
  title: "SaaS",
  icon: "i-ph-buildings",
  package: "@antelopejs/dms-saas",
  categories: [{ id: "saas-catalog", title: "Catalog" }],
  pages: ["saas-overview", "saas-plans"],
  tenant: {
    title: "Workspace",
    categories: [],
    pages: ["saas-workspace-general", "saas-workspace-members"],
  },
};
const FLEET: MockupModule = {
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
  categories: [],
  pages: ["vehicles"],
};

const PAGES = [
  { id: "home", title: "Home" },
  { id: "vehicles", title: "Vehicles" },
  { id: "saas-overview", title: "Overview" },
  { id: "saas-plans", title: "Plans", category: "saas-catalog" },
  { id: "saas-workspace-general", title: "General", icon: "i-ph-gear" },
  { id: "saas-workspace-members", title: "Members", icon: "i-ph-users" },
];

function navigationOf(
  tenancy?: Parameters<typeof mockupNavigation>[0]["tenancy"],
): PreviewNavigation {
  return mockupNavigation({
    title: "Fleet CRM",
    categories: [],
    pages: PAGES,
    active: "home",
    modules: [SAAS, FLEET],
    tenancy,
  });
}

const itemIds = (navigation: PreviewNavigation, module: string) =>
  navigation.modules
    ?.find((entry) => entry.id === module)
    ?.sections.flatMap((section) => section.items.map((item) => item.id));

describe("the module menu per mode", () => {
  it("draws the platform side in single-tenant mode and when no mode is given, and the tenant side in SaaS mode, under the side's title (fails when SaaS mode lists the platform pages, or single-tenant mode lists the workspace pages)", () => {
    const single = navigationOf({ mode: "single" });
    const saas = navigationOf({ mode: "saas", tenant: "acme" });

    expect(itemIds(single, "saas")).toEqual(["saas-overview", "saas-plans"]);
    expect(navigationOf().modules).toEqual(single.modules);
    expect(single.modules?.[0]?.title).toBe("SaaS");
    expect(itemIds(saas, "saas")).toEqual([
      "saas-workspace-general",
      "saas-workspace-members",
    ]);
    expect(saas.modules?.[0]?.title).toBe("Workspace");
    expect(saas.modules?.[0]?.icon).toBe("i-ph-buildings");
  });

  it("draws a module without a tenant side as it is in SaaS mode, and draws the SaaS mode menu without a tenant when the spec lists none (fails when SaaS mode empties a module with no tenant side)", () => {
    const saas = navigationOf({ mode: "saas" });

    expect(itemIds(saas, "fleet")).toEqual(["vehicles"]);
    expect(itemIds(saas, "saas")).toEqual([
      "saas-workspace-general",
      "saas-workspace-members",
    ]);
  });

  it("never lists a page of either side among the spec's sections, in either mode (fails when the side not drawn falls back into the default section)", () => {
    for (const tenancy of [
      { mode: "single" },
      { mode: "saas", tenant: "acme" },
    ] as const) {
      expect(
        navigationOf(tenancy).sections.flatMap((section) =>
          section.items.map((item) => item.id),
        ),
      ).toEqual(["home"]);
    }
  });

  it("carries the workspace it is given, and none otherwise (fails when the workspace is dropped or invented)", () => {
    const workspace = { tenants: TENANTS, active: "acme", hidden: [] };

    expect(
      mockupNavigation({
        title: "Fleet CRM",
        categories: [],
        pages: PAGES,
        active: "home",
        workspace,
      }).workspace,
    ).toEqual(workspace);
    expect(navigationOf({ mode: "saas", tenant: "acme" }).workspace).toBe(
      undefined,
    );
  });
});

function parsedWith(changes: Record<string, Received>) {
  return parseMockupState({ ...mockupState(), ...changes });
}

describe("the tenants of a mockup state", () => {
  it("keeps the tenants and a module's tenant side the contract sends (fails when the guard drops either)", () => {
    const parsed = parsedWith({ tenants: TENANTS, modules: [SAAS] });

    expect(parsed?.tenants).toEqual(TENANTS);
    expect(parsed?.modules?.[0]?.tenant).toEqual(SAAS.tenant);
  });

  it("keeps a state with no tenants, as the spec without fixtures sends it (fails when the guard requires them)", () => {
    expect(parsedWith({})?.tenants).toBeUndefined();
  });

  it.each([
    ["tenants that are not a list", { tenants: { id: "acme", name: "A" } }],
    ["a tenant that is not an object", { tenants: [3] }],
    ["a tenant without an id", { tenants: [{ name: "Acme" }] }],
    ["a tenant without a name", { tenants: [{ id: "acme" }] }],
    ["a plan that is not a string", { tenants: [{ ...TENANTS[0], plan: 3 }] }],
    [
      "a tenant side without a title",
      { modules: [{ ...SAAS, tenant: { categories: [], pages: [] } }] },
    ],
    [
      "a tenant side page that is not an id",
      { modules: [{ ...SAAS, tenant: { ...SAAS.tenant, pages: [3] } }] },
    ],
    [
      "a tenant side category that is not one",
      { modules: [{ ...SAAS, tenant: { ...SAAS.tenant, categories: [1] } }] },
    ],
    [
      "a tenant side that is not an object",
      { modules: [{ ...SAAS, tenant: 1 }] },
    ],
  ])(
    "refuses a state with %s (fails when the guard skips that part)",
    (_part, changes) => {
      expect(parsedWith(changes)).toBeUndefined();
    },
  );
});

describe("the workspace of a preview navigation, and the tenant message", () => {
  const navigation: PreviewNavigation = {
    sections: [],
    workspace: {
      tenants: TENANTS,
      active: "acme",
      hidden: [{ entity: "orders", shown: 2, total: 4 }],
    },
  };

  it("accepts a navigation with a workspace, and refuses one whose tenants, active id or hidden rows are malformed (fails when the guard reads the workspace's top level alone)", () => {
    expect(isPreviewNavigation(navigation)).toBe(true);
    expect(isPreviewNavigation({ sections: [] })).toBe(true);
    for (const workspace of [
      3,
      { ...navigation.workspace, tenants: [{ id: "a" }] },
      { ...navigation.workspace, tenants: "acme" },
      { ...navigation.workspace, active: 4 },
      { ...navigation.workspace, hidden: [{ entity: "orders", shown: 2 }] },
      {
        ...navigation.workspace,
        hidden: [{ entity: "orders", shown: Number.NaN, total: 4 }],
      },
      { ...navigation.workspace, hidden: [{ entity: 3, shown: 1, total: 2 }] },
      { tenants: TENANTS, active: "acme" },
    ]) {
      expect(isPreviewNavigation({ ...navigation, workspace })).toBe(false);
    }
  });

  it("parses a tenant message from the frame, and refuses one without a string id (fails when the message is dropped, or accepted without its id)", () => {
    expect(
      parsePreviewOutboundMessage({
        channel: PREVIEW_CHANNEL,
        type: "tenant",
        id: "nordic",
      }),
    ).toEqual({ channel: PREVIEW_CHANNEL, type: "tenant", id: "nordic" });
    expect(
      parsePreviewOutboundMessage({ channel: PREVIEW_CHANNEL, type: "tenant" }),
    ).toBeUndefined();
    expect(
      parsePreviewOutboundMessage({
        channel: PREVIEW_CHANNEL,
        type: "tenant",
        id: 4,
      }),
    ).toBeUndefined();
  });
});
