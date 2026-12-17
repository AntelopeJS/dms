import { describe, expect, expectTypeOf, it } from "vitest";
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
  providesTenancy,
} from "../layers/dms-ui/app/entries/utils/mockup";
import { mockupNavigation } from "../layers/dms-ui/app/entries/utils/mockupFrame";
import {
  activeTenantId,
  hiddenRows,
  mockupSidebarWorkspace,
  mockupWorkspace,
  withTenantFixtures,
} from "../layers/dms-ui/app/entries/utils/mockupTenancy";
import {
  customModule,
  installedModule,
  missingModule,
} from "./helpers/mockup-module-fixtures";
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

  it("is drawn for an active tenant alone, with the tenants, the active id and the hidden rows of the page, also while no page is open (fails when single-tenant mode draws a switcher, a spec without tenants does, or no open page loses the workspace)", () => {
    const spec = { tenants: TENANTS, entities: [SCOPED_ORDERS] };
    expect(mockupWorkspace(spec, "acme", "orders")).toEqual({
      tenants: TENANTS,
      active: "acme",
      hidden: [{ entity: "orders", shown: 2, total: 4 }],
    });
    expect(mockupWorkspace(spec, "acme", undefined)).toEqual({
      tenants: TENANTS,
      active: "acme",
      hidden: [],
    });
    expect(mockupWorkspace(spec, undefined, "orders")).toBeUndefined();
    expect(
      mockupWorkspace({ ...spec, tenants: [] }, "acme", "orders"),
    ).toBeUndefined();
    expect(mockupWorkspace(undefined, "acme", "orders")).toBeUndefined();
  });
});

const SAAS: MockupModule = installedModule({
  id: "saas",
  title: "SaaS",
  icon: "i-ph-buildings",
  package: "@antelopejs/dms-saas",
  tenancy: true,
  settings: [
    {
      id: "settings.workspace.billing",
      title: "Billing",
      icon: "i-ph-currency-eur",
      kind: "page",
    },
  ],
});
const FLEET: MockupModule = customModule({
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
});

const PAGES = [
  { id: "home", title: "Home", place: { kind: "app" } },
  {
    id: "vehicles",
    title: "Vehicles",
    place: { kind: "module", module: "fleet" },
  },
] satisfies Parameters<typeof mockupNavigation>[0]["pages"];

function navigationOf(
  modules: readonly MockupModule[],
  workspace?: Parameters<typeof mockupNavigation>[0]["workspace"],
): PreviewNavigation {
  return mockupNavigation({
    title: "Fleet CRM",
    categories: [],
    pages: PAGES,
    active: "home",
    modules,
    workspace,
  });
}

describe("the workspace a spec names in its sidebar", () => {
  const NAMED = {
    sidebar: { workspace: { name: "Atelier Lumen", plan: "PRO" } },
  };

  it("is drawn as one fixed workspace when SaaS mode gives none, and not at all when the spec names none (fails when the name is dropped, the plan is lost, or the workspace is not fixed)", () => {
    expect(mockupSidebarWorkspace(NAMED, undefined, undefined)).toEqual({
      tenants: [{ id: "declared", name: "Atelier Lumen", plan: "PRO" }],
      active: "declared",
      hidden: [],
      fixed: true,
    });
    expect(
      mockupSidebarWorkspace(
        { sidebar: { workspace: { name: "A" } } },
        undefined,
        undefined,
      )?.tenants,
    ).toEqual([{ id: "declared", name: "A" }]);
    expect(mockupSidebarWorkspace({}, undefined, undefined)).toBeUndefined();
    expect(
      mockupSidebarWorkspace(undefined, undefined, undefined),
    ).toBeUndefined();
  });

  it("gives way to the tenants of SaaS mode (fails when the named workspace hides the tenant switcher)", () => {
    expect(
      mockupSidebarWorkspace({ ...NAMED, tenants: TENANTS }, "acme", undefined),
    ).toEqual({ tenants: TENANTS, active: "acme", hidden: [] });
  });
});

describe("what the modules put in the navigation", () => {
  it("carries the workspace it is given, and none otherwise, whatever modules are installed (fails when the workspace is dropped or invented from a module)", () => {
    const workspace = { tenants: TENANTS, active: "acme", hidden: [] };

    expect(navigationOf([SAAS], workspace).workspace).toEqual(workspace);
    expect(navigationOf([SAAS]).workspace).toBe(undefined);
  });

  it("marks the store card of an installed module that provides tenancy and no other, and the navigation guard keeps the mark and refuses one that is not true (fails when the card drops the mark so the sidebar cannot hide its widgets, a module that does not run or a custom one carries it, or the guard lets a non-true mark in)", () => {
    const mailing = installedModule({
      id: "mailing",
      title: "Mailing",
      icon: "i-ph-envelope-simple",
      package: "@antelopejs/dms-mailing",
    });
    const payments = missingModule({
      id: "payments",
      title: "$modules.store.catalog.payments.title",
      icon: "i-ph-credit-card",
      package: "@antelopejs/dms-payments",
    });
    const navigation = navigationOf([SAAS, mailing, payments, FLEET]);

    expect(
      navigation.modules?.map((card) => [card.id, card.tenancy ?? false]),
    ).toEqual([
      ["saas", true],
      ["mailing", false],
      ["payments", false],
      ["fleet", false],
    ]);
    expect(isPreviewNavigation(navigation)).toBe(true);
    const [saas, ...others] = navigation.modules ?? [];
    expect(
      isPreviewNavigation({
        ...navigation,
        modules: [{ ...saas, tenancy: 1 }, ...others],
      }),
    ).toBe(false);
  });

  it("never lists a module page in the spec's sections, with or without a tenancy module (fails when a module's page falls back into the default section)", () => {
    for (const modules of [[FLEET], [SAAS, FLEET]]) {
      expect(
        navigationOf(modules).sections.flatMap((section) =>
          section.items.map((item) => item.id),
        ),
      ).toEqual(["home"]);
    }
  });
});

function parsedWith(changes: Record<string, Received>) {
  return parseMockupState({ ...mockupState(), ...changes });
}

describe("the tenants of a mockup state", () => {
  it("keeps the tenants and an installed module's tenancy the contract sends, and only an installed module provides it (fails when the guard drops either, or a missing module is read as multi-tenant)", () => {
    const parsed = parsedWith({ tenants: TENANTS, modules: [SAAS] });
    const missing = missingModule({
      id: "saas",
      title: "$modules.store.catalog.saas.title",
      icon: "i-ph-buildings",
      package: "@antelopejs/dms-saas",
    });

    expect(parsed?.tenants).toEqual(TENANTS);
    const [first] = parsed?.modules ?? [];
    expect(first && providesTenancy(first)).toBe(true);
    expect(providesTenancy(missing)).toBe(false);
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
    ["a tenancy that is not true", { modules: [{ ...SAAS, tenancy: 1 }] }],
    [
      "an installed module without its pages",
      { modules: [{ ...SAAS, pages: undefined }] },
    ],
    [
      "an installed module whose extension has no target",
      { modules: [{ ...SAAS, extensions: [{ name: "x" }] }] },
    ],
    [
      "a settings entry of an unknown kind",
      {
        modules: [
          {
            ...SAAS,
            settings: [{ id: "settings.a", title: "A", kind: "widget" }],
          },
        ],
      },
    ],
    [
      "a page whose blocks are not strings",
      {
        modules: [
          {
            ...SAAS,
            pages: [{ id: "saas.a", title: "A", blocks: [3] }],
          },
        ],
      },
    ],
    [
      "a module of an unknown kind",
      { modules: [{ ...SAAS, kind: "builtin" }] },
    ],
    [
      "a missing module without its command",
      {
        modules: [
          {
            kind: "catalog",
            installed: false,
            id: "saas",
            package: "@antelopejs/dms-saas",
            icon: "i-ph-buildings",
            title: "SaaS",
          },
        ],
      },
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
    expectTypeOf(isPreviewNavigation).guards.toExtend<PreviewNavigation>();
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
