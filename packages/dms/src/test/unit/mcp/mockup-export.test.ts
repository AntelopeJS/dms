import { expect } from "chai";
import {
  type ExportOptions,
  type ExportPlan,
  exportDocument,
  planExport,
  planScreens,
  type PlanRefusal,
} from "../../../mcp/mockup-export";
import {
  type AnnotationInSpec,
  type JsonObject,
  parseSpec,
} from "../../../mockup";

const NOW = new Date("2026-11-29T10:00:00Z");
const ALL: ExportOptions = { annotations: false, includeSchema: false };

const SPEC: JsonObject = {
  version: 1,
  title: "Fleet CRM",
  entities: {
    customers: { tenantScoped: true, fields: { name: { type: "string" } } },
    orders: {
      tenantScoped: true,
      fields: {
        total: { type: "price" },
        customer: { type: "ref", to: "customers" },
      },
    },
  },
  fixtures: { tenants: [{ id: "acme", name: "Acme Logistics" }] },
  modules: [
    { id: "fleet", title: "Fleet", pages: ["vehicles", "drivers"] },
    "saas",
  ],
  pages: [
    { id: "vehicles", title: "Vehicles", tree: [] },
    {
      id: "orders",
      title: "Orders",
      tree: [
        {
          type: "TableView",
          children: [{ type: "KpiCard" }, { type: "KpiCard" }],
        },
      ],
    },
    { id: "vehicle", title: "Vehicle", parent: "vehicles", tree: [] },
    { id: "dashboard", title: "Dashboard", tree: [{ type: "sketch" }] },
    { id: "drivers", title: "Drivers", tree: [] },
  ],
};

function spec(raw: JsonObject = SPEC) {
  const read = parseSpec(JSON.stringify(raw));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return read.spec;
}

function note(
  page: string,
  text: string,
  status: "open" | "resolved",
): AnnotationInSpec {
  return {
    id: text,
    anchor: { page },
    offset: { x: 0, y: 0 },
    text,
    status,
    createdAt: NOW.toISOString(),
    page,
  };
}

function plan(
  options: ExportOptions,
  notes: AnnotationInSpec[] = [],
  raw?: JsonObject,
): ExportPlan {
  const planned = planExport(spec(raw), notes, options, NOW);
  if (!planned.ok) throw new Error(JSON.stringify(planned.refusal));
  return planned.plan;
}

function refusal(options: ExportOptions): PlanRefusal | undefined {
  const planned = planExport(spec(), [], options, NOW);
  return planned.ok ? undefined : planned.refusal;
}

const SAAS_PLATFORM_PAGES = [
  "saas-overview",
  "saas-customers",
  "saas-plans",
  "saas-billing",
  "saas-configuration",
];
const SAAS_TENANT_PAGES = [
  "saas-workspace-general",
  "saas-workspace-members",
  "saas-workspace-billing",
  "saas-workspace-export",
];

describe("[unit] mockup_export_pdf plan", () => {
  it("prints the app's pages, then each module in spec order, each page followed by its sub-pages (fails on spec order or a flat list)", () => {
    const printed = plan(ALL);
    expect(planScreens(printed).map((screen) => screen.pageId)).to.deep.equal([
      "orders",
      "dashboard",
      "vehicles",
      "vehicle",
      "drivers",
      ...SAAS_PLATFORM_PAGES,
    ]);
    expect(
      printed.groups.map((group) => [group.title, group.kind]),
    ).to.deep.equal([
      ["App", "app"],
      ["Fleet", "custom"],
      ["SaaS", "catalog"],
    ]);
    const vehicle = planScreens(printed)[3];
    expect(vehicle?.number).to.equal("2.2");
    expect(vehicle?.path).to.deep.equal(["Fleet", "Vehicles", "Vehicle"]);
  });

  it("lists each block type once with its count (fails when nested blocks or repeats are dropped)", () => {
    const [orders, dashboard] = planScreens(plan(ALL));
    expect(orders?.blocks).to.deep.equal(["TableView", "KpiCard ×2"]);
    expect(dashboard?.blocks).to.deep.equal(["Sketch"]);
  });

  it("keeps only the pages asked, in print order whatever order they are asked in (fails when pages is ignored or reorders)", () => {
    const printed = plan({ ...ALL, pages: ["drivers", "orders"] });
    expect(planScreens(printed).map((screen) => screen.pageId)).to.deep.equal([
      "orders",
      "drivers",
    ]);
    expect(printed.groups.map((group) => group.number)).to.deep.equal([1, 2]);
    expect(printed.counts.pages).to.equal(2);
  });

  it("refuses a page id the mockup lacks (fails when an unknown id prints nothing silently)", () => {
    expect(refusal({ ...ALL, pages: ["orders", "nope"] })).to.include({
      kind: "unknown_pages",
    });
  });

  it("prints the open annotations of a page only when asked, numbered as the viewer numbers its pins, among all notes (fails when resolved notes print, the flag is ignored, or the numbers differ from the pins)", () => {
    const notes = [
      note("orders", "resolved one", "resolved"),
      note("drivers", "open on drivers", "open"),
      note("orders", "open on orders", "open"),
    ];
    const without = planScreens(plan(ALL, notes));
    expect(without.flatMap((screen) => screen.notes)).to.deep.equal([]);
    const shown = planScreens(plan({ ...ALL, annotations: true }, notes));
    expect(
      shown.find((screen) => screen.pageId === "orders")?.notes,
    ).to.deep.equal([{ number: 3, text: "open on orders" }]);
    expect(
      shown.find((screen) => screen.pageId === "drivers")?.notes,
    ).to.deep.equal([{ number: 2, text: "open on drivers" }]);
  });

  it("ends with the data model only when asked and the spec has entities (fails when includeSchema is ignored)", () => {
    expect(plan(ALL).schema).to.equal(undefined);
    expect(plan({ ...ALL, includeSchema: true }).schema).to.deep.equal([
      {
        name: "customers",
        tenantScoped: true,
        fields: [{ name: "name", type: "string" }],
      },
      {
        name: "orders",
        tenantScoped: true,
        fields: [
          { name: "total", type: "price" },
          { name: "customer", type: "ref", to: "customers" },
        ],
      },
    ]);
    const { entities: _entities, ...bare } = SPEC;
    expect(plan({ ...ALL, includeSchema: true }, [], bare).schema).to.equal(
      undefined,
    );
  });

  it("puts the title, date and counts on the cover (fails when a count leaves out a group or the date is local time)", () => {
    const printed = plan({ ...ALL, includeSchema: true });
    expect(printed.title).to.equal("Fleet CRM");
    expect(printed.date).to.equal("29 Nov 2026");
    expect(printed.counts).to.deep.equal({
      pages: 10,
      modules: 2,
      entities: 2,
    });
  });
});

describe("[unit] mockup_export_pdf plan in menu order", () => {
  it("prints the app's pages as its menu lists them, uncategorised first, and gives a sub-page its root's category (fails on file order)", () => {
    const printed = plan(ALL, [], {
      version: 1,
      categories: [
        { id: "a", title: "Alpha" },
        { id: "b", title: "Beta" },
      ],
      pages: [
        { id: "p1", title: "P1", category: "b", tree: [] },
        { id: "p2", title: "P2", category: "a", tree: [] },
        { id: "p3", title: "P3", tree: [] },
        { id: "p1d", title: "P1 detail", parent: "p1", tree: [] },
      ],
    });
    const screens = planScreens(printed);
    expect(screens.map((screen) => screen.pageId)).to.deep.equal([
      "p3",
      "p2",
      "p1",
      "p1d",
    ]);
    expect(screens[3]?.path).to.deep.equal(["Beta", "P1", "P1 detail"]);
  });

  it("prints a sub-page a module lists once, in that module (fails when it prints under its parent too)", () => {
    const printed = plan(ALL, [], {
      version: 1,
      modules: [{ id: "crm", title: "CRM", pages: ["order"] }],
      pages: [
        { id: "orders", title: "Orders", tree: [] },
        { id: "order", title: "Order", parent: "orders", tree: [] },
      ],
    });
    expect(
      printed.groups.map((group) => [
        group.title,
        group.screens.map((screen) => screen.pageId),
      ]),
    ).to.deep.equal([
      ["App", ["orders"]],
      ["CRM", ["order"]],
    ]);
  });
});

describe("[unit] mockup_export_pdf plan in SaaS mode", () => {
  it("draws the tenant side of a module in SaaS mode, as that tenant (fails when the platform side prints or the tenant is not named)", () => {
    const printed = plan({ ...ALL, saasTenant: "acme" });
    const ids = planScreens(printed).map((screen) => screen.pageId);
    expect(ids.slice(-SAAS_TENANT_PAGES.length)).to.deep.equal(
      SAAS_TENANT_PAGES,
    );
    expect(ids).not.to.include("saas-overview");
    expect(printed.tenant).to.deep.equal({
      id: "acme",
      name: "Acme Logistics",
    });
    expect(planScreens(printed)[0]?.mode).to.include(
      "SaaS mode: Acme Logistics",
    );
  });

  it("refuses a tenant the spec lacks, and SaaS mode without the saas module (fails when the export draws single-tenant instead)", () => {
    expect(refusal({ ...ALL, saasTenant: "globex" })).to.deep.equal({
      kind: "unknown_tenant",
      id: "globex",
      known: ["acme"],
    });
    const planned = planExport(
      spec({ ...SPEC, modules: [] }),
      [],
      { ...ALL, saasTenant: "acme" },
      NOW,
    );
    expect(planned.ok ? undefined : planned.refusal).to.deep.equal({
      kind: "no_saas",
    });
  });
});

describe("[unit] mockup_export_pdf document", () => {
  it("prints the cover, one section per screen in plan order, then the schema (fails when a section is missing or out of order)", () => {
    const printed = plan({
      ...ALL,
      pages: ["orders", "drivers"],
      includeSchema: true,
    });
    const html = exportDocument(
      printed,
      "fleet-crm",
      new Map([["orders", Buffer.from("png")]]),
    );
    const sections = [
      ...html.matchAll(
        /data-export-section="(\w+)"(?: data-page="([\w-]+)")?/g,
      ),
    ].map((match) => match[2] ?? match[1]);
    expect(sections).to.deep.equal(["cover", "orders", "drivers", "schema"]);
    expect(html).to.include(
      `src="data:image/png;base64,${Buffer.from("png").toString("base64")}"`,
    );
    expect(html).to.include("The viewer drew no frame for this page.");
    expect(html).to.include('data-entity="orders"');
  });

  it("escapes the spec's text (fails when a title injects markup into the printed page)", () => {
    const html = exportDocument(
      plan(ALL, [], { ...SPEC, title: "<img src=x onerror=alert(1)>" }),
      "fleet-crm",
      new Map(),
    );
    expect(html).not.to.include("<img src=x");
    expect(html).to.include("&lt;img src=x onerror=alert(1)&gt;");
  });
});
