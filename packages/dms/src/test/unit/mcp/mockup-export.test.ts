import { expect } from "chai";
import {
  type ExportPlan,
  planExport,
  type PlanRefusal,
} from "../../../mcp/mockup-export";
import {
  type JsonObject,
  type MockupSpec,
  moduleStates,
  parseSpec,
} from "../../../mockup";
import { moduleContext, saasContext } from "../../helpers/mockup-modules";

const SPEC: JsonObject = {
  version: 1,
  title: "Fleet CRM",
  fixtures: { tenants: [{ id: "acme", name: "Acme Logistics" }] },
  modules: [{ id: "fleet", title: "Fleet" }, "saas"],
  pages: [
    { id: "vehicles", title: "Vehicles", module: "fleet", tree: [] },
    { id: "orders", title: "Orders", tree: [{ type: "TableView" }] },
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

function plan(
  saasTenant?: string,
  raw?: JsonObject,
  context = saasContext(),
): ExportPlan {
  const parsed = spec(raw);
  const planned = planExport(parsed, saasTenant, modulesOf(parsed, context));
  if (!planned.ok) throw new Error(JSON.stringify(planned.refusal));
  return planned.plan;
}

function refusal(
  saasTenant: string | undefined,
  raw?: JsonObject,
  context = saasContext(),
): PlanRefusal | undefined {
  const parsed = spec(raw);
  const planned = planExport(parsed, saasTenant, modulesOf(parsed, context));
  return planned.ok ? undefined : planned.refusal;
}

describe("[unit] mockup export plan", () => {
  it("draws the app's pages, then each module in spec order, each page followed by its sub-pages, and nothing for a module that adds no page (fails on spec order, a flat list or a page of an installed module's own)", () => {
    expect(plan().pages).to.deep.equal([
      "orders",
      "dashboard",
      "vehicles",
      "vehicle",
      "drivers",
    ]);
  });

  it("draws the app's pages as its menu lists them, uncategorised first, and a sub-page after its root (fails on file order)", () => {
    const planned = plan(undefined, {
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
    expect(planned.pages).to.deep.equal(["p3", "p2", "p1", "p1d"]);
  });

  it("draws a sub-page a module holds once, with the pages under it, in that module (fails when it comes under its parent too, or with the app's pages)", () => {
    const planned = plan(undefined, {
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
        { id: "invoices", title: "Invoices", tree: [] },
      ],
    });
    expect(planned.pages).to.deep.equal([
      "orders",
      "invoices",
      "order",
      "line",
      "lot",
    ]);
  });
});

describe("[unit] mockup export plan in SaaS mode", () => {
  it("draws every page as the tenant asked (fails when the tenant is dropped or the pages differ from single-tenant mode)", () => {
    const planned = plan("acme");
    expect(planned.pages).to.deep.equal(plan().pages);
    expect(planned.tenant).to.equal("acme");
  });

  it("draws as the first tenant of the fixtures when no tenant is asked and a module provides tenancy, and single-tenant when no module the project runs or the spec lists does (fails when SaaS pages are drawn single-tenant)", () => {
    expect(plan().tenant).to.equal("acme");
    const single = plan(
      undefined,
      { ...SPEC, modules: [{ id: "fleet", title: "Fleet" }] },
      moduleContext(),
    );
    expect(single.tenant).to.equal(undefined);
  });

  it("refuses a tenant the spec lacks, and SaaS mode when no module the project runs or the spec lists provides tenancy (fails when the export draws single-tenant instead)", () => {
    expect(refusal("globex")).to.deep.equal({
      kind: "unknown_tenant",
      id: "globex",
      known: ["acme"],
    });
    for (const modules of [[], ["mailing"]]) {
      expect(
        refusal("acme", { ...SPEC, modules, pages: [] }, moduleContext()),
      ).to.deep.equal({ kind: "no_saas" });
    }
  });
});

describe("[unit] mockup export plan of extended pages", () => {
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

  it("draws an extended page once, as the page the viewer draws, with the app's pages or in its module (fails when each extending page is drawn, though the viewer has no frame for it)", () => {
    expect(plan(undefined, extended).pages).to.deep.equal([
      "orders",
      "seats",
      "invoices",
    ]);
  });

  it("draws a page that extends a page of a module the project runs in that module, though the spec does not list it (fails when only the spec's modules place the pages)", () => {
    const unlisted: JsonObject = {
      version: 1,
      modules: [],
      pages: [
        {
          id: "invoices",
          title: "Invoices",
          extends: "saas.billing",
          tree: [],
        },
        { id: "orders", title: "Orders", tree: [{ type: "KpiCard" }] },
      ],
    };
    expect(plan(undefined, unlisted).pages).to.deep.equal([
      "orders",
      "invoices",
    ]);
  });
});
