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
  type MockupSpec,
  moduleStates,
  parseSpec,
} from "../../../mockup";
import {
  moduleContext,
  SAAS_MODULE_ID,
  saasContext,
  saasRegistry,
} from "../../helpers/mockup-modules";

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
  modules: [{ id: "fleet", title: "Fleet" }, "saas"],
  pages: [
    { id: "vehicles", title: "Vehicles", module: "fleet", tree: [] },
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
    { id: "drivers", title: "Drivers", module: "fleet", tree: [] },
  ],
};

function spec(raw: JsonObject = SPEC) {
  const read = parseSpec(JSON.stringify(raw));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return read.spec;
}

/** The mockup's modules as the viewer draws them, with dms-saas running unless `context` says otherwise. */
function modulesOf(planned: MockupSpec, context = saasContext()) {
  return moduleStates(planned.modules ?? [], context);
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
  context = saasContext(),
): ExportPlan {
  const parsed = spec(raw);
  const planned = planExport(
    parsed,
    notes,
    options,
    NOW,
    modulesOf(parsed, context),
  );
  if (!planned.ok) throw new Error(JSON.stringify(planned.refusal));
  return planned.plan;
}

function refusal(options: ExportOptions): PlanRefusal | undefined {
  const parsed = spec();
  const planned = planExport(parsed, [], options, NOW, modulesOf(parsed));
  return planned.ok ? undefined : planned.refusal;
}

describe("[unit] mockup_export_pdf plan", () => {
  it("prints the app's pages, then each module in spec order, each page followed by its sub-pages, and nothing for a module that adds no page (fails on spec order, a flat list or a page of an installed module's own)", () => {
    const printed = plan(ALL);
    expect(planScreens(printed).map((screen) => screen.pageId)).to.deep.equal([
      "orders",
      "dashboard",
      "vehicles",
      "vehicle",
      "drivers",
    ]);
    expect(
      printed.groups.map((group) => [group.title, group.kind]),
    ).to.deep.equal([
      ["App", "app"],
      ["Fleet", "custom"],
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
      pages: 5,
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

  it("prints a sub-page a module holds once, with the pages under it, in that module (fails when it prints under its parent too, or they print with the app's)", () => {
    const printed = plan(ALL, [], {
      version: 1,
      modules: [{ id: "crm", title: "CRM" }],
      pages: [
        { id: "orders", title: "Orders", tree: [] },
        {
          id: "order",
          title: "Order",
          module: "crm",
          parent: "orders",
          tree: [],
        },
        { id: "line", title: "Line", parent: "order", tree: [] },
        { id: "lot", title: "Lot", parent: "line", tree: [] },
      ],
    });
    expect(
      printed.groups.map((group) => [
        group.title,
        group.screens.map((screen) => screen.pageId),
      ]),
    ).to.deep.equal([
      ["App", ["orders"]],
      ["CRM", ["order", "line", "lot"]],
    ]);
  });
});

describe("[unit] mockup_export_pdf plan in SaaS mode", () => {
  it("draws every page as the tenant asked, named on the cover and on each screen (fails when the tenant is not named or the pages differ from single-tenant mode)", () => {
    const printed = plan({ ...ALL, saasTenant: "acme" });
    expect(planScreens(printed).map((screen) => screen.pageId)).to.deep.equal(
      planScreens(plan(ALL)).map((screen) => screen.pageId),
    );
    expect(printed.tenant).to.deep.equal({
      id: "acme",
      name: "Acme Logistics",
    });
    expect(planScreens(printed)[0]?.mode).to.include(
      "SaaS mode: Acme Logistics",
    );
  });

  it("draws as the first tenant of the fixtures when no tenant is asked and a module provides tenancy, and single-tenant when no module the project runs or the spec lists does (fails when SaaS screens print labelled as fixtures)", () => {
    const printed = plan(ALL);
    expect(printed.tenant).to.deep.equal({
      id: "acme",
      name: "Acme Logistics",
    });
    expect(planScreens(printed)[0]?.mode).to.include(
      "SaaS mode: Acme Logistics",
    );
    const single = plan(
      ALL,
      [],
      { ...SPEC, modules: [{ id: "fleet", title: "Fleet" }] },
      moduleContext(),
    );
    expect(single.tenant).to.equal(undefined);
    expect(planScreens(single)[0]?.mode).to.not.include(
      "SaaS mode: Acme Logistics",
    );
  });

  it("refuses a tenant the spec lacks, and SaaS mode when no module the project runs or the spec lists provides tenancy (fails when the export draws single-tenant instead)", () => {
    expect(refusal({ ...ALL, saasTenant: "globex" })).to.deep.equal({
      kind: "unknown_tenant",
      id: "globex",
      known: ["acme"],
    });
    for (const modules of [[], ["mailing"]]) {
      const parsed = spec({ ...SPEC, modules, pages: [] });
      const planned = planExport(
        parsed,
        [],
        { ...ALL, saasTenant: "acme" },
        NOW,
        modulesOf(parsed, moduleContext()),
      );
      expect(planned.ok ? undefined : planned.refusal).to.deep.equal({
        kind: "no_saas",
      });
    }
  });
});

describe("[unit] mockup_export_pdf plan of extended pages", () => {
  const extended: JsonObject = {
    version: 1,
    modules: ["saas"],
    pages: [
      { id: "orders", title: "Orders", tree: [{ type: "KpiCard" }] },
      {
        id: "seats",
        title: "Seats",
        extends: "settings.workspace.members",
        tree: [{ type: "KpiCard" }],
      },
      {
        id: "seat-banner",
        title: "Seat banner",
        extends: "settings.workspace.members",
        before: "table",
        tree: [{ type: "KpiCard" }, { type: "sketch" }],
      },
      {
        id: "invoices",
        title: "Invoices",
        extends: "saas.billing",
        tree: [],
      },
    ],
  };

  it("prints an extended page once, as the page the viewer draws, under Settings or its module, with the blocks of every page that extends it (fails when each extending page prints a screen the viewer has no frame for)", () => {
    const printed = plan(ALL, [], extended);

    expect(
      printed.groups.map((group) => [
        group.title,
        group.screens.map((screen) => screen.pageId),
      ]),
    ).to.deep.equal([
      ["App", ["orders", "seats"]],
      ["SaaS", ["invoices"]],
    ]);
    const seats = planScreens(printed).find(
      (screen) => screen.pageId === "seats",
    );
    expect(seats?.path).to.deep.equal(["Settings", "Seats"]);
    expect(seats?.blocks).to.deep.equal(["KpiCard ×2", "Sketch"]);
  });

  it("prints a page that extends a page of a module the project runs under that module, though the spec does not list it (fails when only the spec's modules place the pages)", () => {
    const printed = plan(ALL, [], { ...extended, modules: [] });

    expect(
      printed.groups.map((group) => [
        group.title,
        group.screens.map((screen) => screen.pageId),
      ]),
    ).to.deep.equal([
      ["App", ["orders", "seats"]],
      ["SaaS", ["invoices"]],
    ]);
  });

  it("pins a note of any extending page on the one screen (fails when a note on a page merged into the lead is lost)", () => {
    const printed = plan(
      { ...ALL, annotations: true },
      [note("seat-banner", "move it", "open")],
      extended,
    );

    expect(
      planScreens(printed).find((screen) => screen.pageId === "seats")?.notes,
    ).to.deep.equal([{ number: 1, text: "move it" }]);
  });

  it("refuses the id of a page merged into another, which the viewer does not draw (fails when it prints a screen of the lead's frame twice)", () => {
    const parsed = spec(extended);
    const planned = planExport(
      parsed,
      [],
      { ...ALL, pages: ["seat-banner"] },
      NOW,
      modulesOf(parsed),
    );

    expect(planned.ok ? undefined : planned.refusal).to.include({
      kind: "unknown_pages",
    });
  });
});

describe("[unit] mockup_export_pdf plan of settings pages", () => {
  it("prints a settings page of the spec under Settings, after the app's own pages, whether it names a section or not (fails when a settings page prints as an app page under its category or the default section, or a page that names a section is not a settings page)", () => {
    const printed = plan(ALL, [], {
      version: 1,
      pages: [
        { id: "orders", title: "Orders", tree: [{ type: "KpiCard" }] },
        {
          id: "notifications",
          title: "Notifications",
          settings: true,
          tree: [{ type: "KpiCard" }],
        },
        {
          id: "billing",
          title: "Billing",
          settings: "workspace",
          tree: [{ type: "KpiCard" }],
        },
      ],
    });

    const screens = planScreens(printed);
    expect(screens.map((screen) => screen.pageId)).to.deep.equal([
      "orders",
      "notifications",
      "billing",
    ]);
    expect(
      screens.find((screen) => screen.pageId === "notifications")?.path,
    ).to.deep.equal(["Settings", "Notifications"]);
    expect(
      screens.find((screen) => screen.pageId === "billing")?.path,
    ).to.deep.equal(["Settings", "Billing"]);
    expect(
      screens.find((screen) => screen.pageId === "orders")?.path,
    ).to.not.include("Settings");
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

describe("[unit] mockup_export_pdf plan titles a catalog module", () => {
  const SAAS_PAGES: JsonObject = {
    version: 1,
    modules: ["saas"],
    pages: [
      {
        id: "workspaces",
        title: "Workspaces",
        module: "saas",
        tree: [],
      },
    ],
  };

  function groupTitles(context: ReturnType<typeof moduleContext>) {
    const parsed = spec(SAAS_PAGES);
    const planned = planExport(
      parsed,
      [],
      ALL,
      NOW,
      moduleStates(parsed.modules ?? [], context),
    );
    if (!planned.ok) throw new Error(JSON.stringify(planned.refusal));
    return planned.plan.groups.map((group) => group.title);
  }

  it("prints a module's registered title as it is, and its id when the title is an i18n key, for an installed module and for one the project does not run (fails when the PDF prints a raw `$…` key)", () => {
    const registry = saasRegistry(SAAS_MODULE_ID);
    const [root] = registry.modules;
    const keyed = {
      ...registry,
      modules: [{ ...root, title: "$dms_saas.title" }],
    };

    expect(groupTitles(saasContext())).to.include("SaaS");
    expect(
      groupTitles(moduleContext({ running: ["saas"], registry: keyed })),
    ).to.include("saas");
    expect(groupTitles(moduleContext())).to.deep.equal(["saas"]);
    expect(
      [
        ...groupTitles(saasContext()),
        ...groupTitles(moduleContext({ running: ["saas"], registry: keyed })),
        ...groupTitles(moduleContext()),
      ].filter((title) => title.startsWith("$")),
    ).to.deep.equal([]);
  });
});
