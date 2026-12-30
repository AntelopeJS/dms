import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import type { PageInfo } from "@antelopejs/interface-dms/page";
import { expect } from "chai";
import { isToolAllowed } from "../../../mcp/access";
import {
  compareDrawn,
  listFailures,
  pickMember,
  openers,
  type PageProbe,
  type PageReport,
  pairBlocks,
  readDataBlocks,
  readLayout,
  type RenderedBlock,
  resolvePage,
  withoutEditor,
} from "../../../mcp/page-verify";
import { MCP_TOOLS } from "../../../mcp/tools";
import { pagesBySlug } from "../../../utils";

const ORDER_SLUG = "sales/orders/:orderId";

function orderPage(): PageInfo {
  return {
    id: "order",
    fullId: "sales.order",
    fullSlug: ORDER_SLUG,
    displayName: "Order",
    category: undefined,
    layoutUrl: `/dms/pages/${ORDER_SLUG}/pagelayout`,
  };
}

function block(path: string, component: string): RenderedBlock {
  return { path, component, present: true, visible: true };
}

function servedLayout(layout: JsonValue): Parameters<typeof readLayout>[0] {
  const answered = {
    ok: () => true,
    status: () => 200,
    json: async () => layout,
    text: async () => JSON.stringify(layout),
  };
  return { request: { get: async () => answered, post: async () => answered } };
}

function emptyReport(): Omit<PageReport, "ok" | "failures"> {
  return {
    page: "/sales",
    render: { viewports: [] },
    data: [],
    errors: { console: [], failedRequests: [] },
    interactions: [],
    permissions: [],
  };
}

function findsPages(): void {
  it("is served in MCP mode, since it only reads", () => {
    const tool = MCP_TOOLS.find(
      (candidate) => candidate.name === "page_verify",
    );
    expect(tool?.effect).to.equal("read");
    expect(tool !== undefined && isToolAllowed(tool, "safe")).to.equal(true);
  });

  it("opens a page with parameters at the route asked, its layout endpoint filled the same way", () => {
    pagesBySlug[ORDER_SLUG] = orderPage();
    const target = resolvePage("/sales/orders/42?tab=lines");
    expect(target?.route).to.equal("/sales/orders/42");
    expect(target?.layoutPath).to.equal(
      "/dms/pages/sales/orders/42/pagelayout",
    );
  });

  it("takes the page registered at the route asked over one with a parameter there, as the dashboard does (fails when the first page that matches wins)", () => {
    const added = ["sales/orders/:id", "sales/orders/new"];
    try {
      for (const fullSlug of added) {
        pagesBySlug[fullSlug] = { ...orderPage(), fullSlug, fullId: fullSlug };
      }
      expect(resolvePage("/sales/orders/new")?.info.fullSlug).to.equal(
        "sales/orders/new",
      );
      expect(resolvePage("/sales/orders/7")?.info.fullSlug).to.equal(
        "sales/orders/:id",
      );
    } finally {
      for (const slug of added) delete pagesBySlug[slug];
    }
  });

  it("finds a page by its full id, and none for a route no page serves", () => {
    pagesBySlug[ORDER_SLUG] = orderPage();
    expect(resolvePage("sales.order")?.info.fullSlug).to.equal(ORDER_SLUG);
    expect(resolvePage("/sales/invoices/42")).to.equal(undefined);
  });

  it("refuses an empty parameter segment when matching a parameterized page", () => {
    const slug = "sales/orders/:orderId/lines";
    pagesBySlug[slug] = { ...orderPage(), fullSlug: slug, fullId: slug };
    try {
      expect(resolvePage("/sales/orders/42/lines")?.info.fullSlug).to.equal(
        slug,
      );
      expect(resolvePage("/sales/orders//lines")).to.equal(undefined);
    } finally {
      delete pagesBySlug[slug];
    }
  });
}

function readsPageBlocks(): void {
  it("reads a preview notice as the block's data state, and an unknown state as an error", () => {
    const probe: PageProbe = {
      blocks: [
        {
          path: "orders",
          componentName: "",
          issue: "needs_backend",
          rect: null,
        },
        { path: "total", componentName: "dms-kpi-card", rect: null },
      ],
      viewportWidth: 1440,
      documentWidth: 1440,
      dataBlocks: [{ path: "total", type: "KpiCard", state: "stale" }],
      fixtures: 0,
    };
    expect(
      readDataBlocks(probe, "desktop").map((entry) => [
        entry.path,
        entry.state,
      ]),
    ).to.deep.equal([
      ["total", "error"],
      ["orders", "needs_backend"],
    ]);
  });

  it("pairs a mockup block with the page block of its path first, then with the next one drawing the same component", () => {
    const mockup = [
      { path: "kpis.revenue", componentName: "dms-kpi-card", rect: null },
      { path: "block-0", componentName: "dms-kpi-card", rect: null },
      { path: "block-1", componentName: "dms-table-view", rect: null },
    ];
    const page = [
      block("kpis.orders", "dms-kpi-card"),
      block("kpis.revenue", "dms-kpi-card"),
      block("chart", "dms-chart-card"),
    ];
    const paired = pairBlocks(mockup, page);
    expect(paired.get("kpis.revenue")?.path).to.equal("kpis.revenue");
    expect(paired.get("block-0")?.path).to.equal("kpis.orders");
    expect(paired.has("block-1")).to.equal(false);
  });

  it("pairs a mockup Composition linked to a custom component with the page block drawing that component, never with one the dashboard cannot resolve (fails pairing by dms-composition, or a link to a deleted component read as present)", () => {
    const mockup = [
      {
        path: "loyalty",
        componentName: "dms-composition",
        builtBy: "ShopLoyaltyBanner",
        rect: null,
      },
    ];
    const drawn = block("banner", "ShopLoyaltyBanner");

    expect(pairBlocks(mockup, [drawn]).get("loyalty")?.path).to.equal("banner");
    expect(
      pairBlocks(mockup, [
        block("loyalty", "dms-composition"),
        { ...drawn, unresolved: true },
      ]).has("loyalty"),
    ).to.equal(false);
  });

  it("reads a layout whose block options are null or name no string fetchUrl", async () => {
    const layout = {
      components: {
        banner: { componentName: "dms-banner-block", options: null },
        chart: { componentName: "dms-chart-card", options: { fetchUrl: 42 } },
        kpi: {
          componentName: "dms-kpi-card",
          options: { fetchUrl: "/api/kpi" },
        },
      },
    };
    const answer = await readLayout(
      servedLayout(layout),
      "/dms/pages/x/pagelayout",
    );
    expect(answer).to.deep.equal({
      status: "served",
      blocks: [
        { path: "banner", component: "dms-banner-block" },
        { path: "chart", component: "dms-chart-card" },
        { path: "kpi", component: "dms-kpi-card", source: "/api/kpi" },
      ],
    });
  });
}

function namesSourcesAndJudgesOpeners(): void {
  it("names the URL each table view lists from: its source's, else its controller's list route", async () => {
    const layout = {
      components: {
        orders: {
          componentName: "dms-table-view",
          options: { location: "/api/orders" },
        },
        feed: {
          componentName: "dms-table-view",
          options: {
            location: "/api/feed",
            source: { fetchUrl: "/api/feed?mine=1" },
          },
        },
      },
    };
    const answer = await readLayout(
      servedLayout(layout),
      "/dms/pages/x/pagelayout",
    );
    expect(answer).to.deep.equal({
      status: "served",
      blocks: [
        {
          path: "orders",
          component: "dms-table-view",
          source: "/api/orders/list",
        },
        {
          path: "feed",
          component: "dms-table-view",
          source: "/api/feed?mine=1",
        },
      ],
    });
  });

  it("opens each form once: the Edit icon every table row draws is one opener, not one per row (fails when it takes every button named like an opener, so a submit rewrites several rows)", async () => {
    const button = (name: string, visible = true) => ({
      getAttribute: async (attribute: string) =>
        attribute === "aria-label" ? name : null,
      innerText: async () => "",
      isVisible: async () => visible,
    });
    const buttons = [
      button("New order"),
      button("Edit"),
      button("Edit"),
      button("Edit"),
      button("Export"),
      button("Add line", false),
      button("edit"),
      button("Add line"),
    ];
    const page = {
      locator: () => ({
        count: async () => buttons.length,
        nth: (index: number) => buttons[index] ?? button(""),
      }),
    };

    const found = await openers(page);

    expect(found).to.deep.equal([buttons[0], buttons[1], buttons[7]]);
  });

  it("reads an opener that opened a dropdown menu as acting, and one with no effect as broken", () => {
    const guard = { submit: false, writes: [] };
    const menu = withoutEditor(
      {
        wrote: false,
        menu: ["Blank order", "From template"],
        changedPage: false,
      },
      guard,
    );
    expect(menu).to.deep.equal({
      ok: true,
      detail:
        'not checked: the click opened a menu of "Blank order", "From template"',
    });
    expect(
      withoutEditor({ wrote: false, changedPage: false }, guard).ok,
    ).to.equal(false);
  });
}

function reportsBrokenLinks(): void {
  it("names a broken link: the custom component a mockup Composition is built by, which the page does not draw (fails a line that names only dms-composition)", () => {
    const report = emptyReport();
    report.render.mockup = {
      mockup: "shop",
      page: "customers",
      blocks: [
        {
          mockupPath: "loyalty",
          type: "dms-composition",
          builtBy: "ShopLoyaltyBanner",
          status: "missing",
        },
        { mockupPath: "chart", type: "dms-chart-card", status: "missing" },
      ],
      extraPageBlocks: [],
    };

    expect(listFailures(report)).to.deep.equal([
      "mockup: block loyalty is built by the custom component ShopLoyaltyBanner, which the page does not draw: the link is broken (place the component on the page, or link the Composition to the one that builds it)",
      "mockup: block chart (dms-chart-card) has no counterpart on the page",
    ]);
  });
}

function checksRolesAndListsFailures(): void {
  it("checks a role only through a member of the workspace holding that role alone, never through an owner or a member with more roles", async () => {
    const tenant = "page-verify-pick-member";
    const member = (
      userId: string,
      roleIds: string[],
      isTenantOwner = false,
    ) => ({
      _id: `${tenant}-${userId}`,
      userId,
      roleIds,
      isTenantOwner,
      joinedAt: new Date("2026-06-01T00:00:00Z"),
      invitedBy: null,
    });
    const members = GetModel(TenantMemberModel, tenant);
    await members.insert([
      member("both", ["nobody", "viewer"]),
      member("owner", ["viewer"], true),
      member("platform", ["viewer"]),
      member("viewer-only", ["viewer"]),
      member("auditor-only", ["auditor"]),
    ]);
    await members.table
      .insert({
        _id: `${tenant}-unflagged`,
        userId: "unflagged",
        roleIds: ["editor"],
        joinedAt: new Date("2026-06-01T00:00:00Z"),
        invitedBy: null,
      })
      .run();
    await GetModel(TenantMemberModel, `${tenant}-other`).insert([
      member("elsewhere", ["solo"]),
    ]);
    const owners = new Set(["platform"]);

    expect(await pickMember(members, "nobody", owners)).to.equal(undefined);
    expect(await pickMember(members, "solo", new Set())).to.equal(undefined);
    expect((await pickMember(members, "viewer", owners))?.userId).to.equal(
      "viewer-only",
    );
    expect((await pickMember(members, "auditor", new Set()))?.userId).to.equal(
      "auditor-only",
    );
    expect(
      await pickMember(members, "auditor", new Set(["auditor-only"])),
    ).to.equal(undefined);
    expect((await pickMember(members, "editor", owners))?.userId).to.equal(
      "unflagged",
    );
  });

  it("lists one line per failed check, a sample value left on the page included, and none for the checks that passed", () => {
    const report = emptyReport();
    report.render.viewports.push({
      viewport: "mobile",
      width: 390,
      height: 844,
      blocks: [
        block("total", "dms-kpi-card"),
        { ...block("chart", "dms-chart-card"), present: false },
        {
          ...block("status", "dms-banner-block"),
          visible: false,
          drewNothing: true,
        },
        { ...block("wide", "dms-grid-block"), visible: false },
      ],
      fixtures: 2,
      layout: {
        horizontalOverflow: true,
        overflowingBlocks: [],
        overlappingBlocks: [],
      },
    });
    report.data.push(
      { path: "total", type: "KpiCard", state: "ok", viewport: "mobile" },
      {
        path: "orders",
        type: "TableView",
        state: "empty",
        viewport: "mobile",
        source: "/api/orders",
      },
      {
        path: "orders.chart",
        type: "Chart",
        state: "empty",
        viewport: "mobile",
      },
    );
    report.interactions.push(
      {
        kind: "tab",
        target: 'tab "Lines"',
        ok: true,
        detail: "selected on click",
      },
      {
        kind: "form",
        target: 'form "New order"',
        ok: false,
        detail: "no form opened on click",
      },
    );
    report.permissions.push(
      { role: "Sales", expected: "allowed", observed: "rendered", ok: true },
      { role: "Support", expected: "refused", observed: "rendered", ok: false },
    );
    expect(listFailures(report)).to.deep.equal([
      "mobile: block chart (dms-chart-card) is missing",
      "mobile: block wide (dms-grid-block) reaches outside the page width",
      "mobile: the page scrolls sideways",
      "mobile: 2 values marked as sample data (data-fixture) still show",
      "data: TableView at orders is empty (reads /api/orders)",
      'form: form "New order": no form opened on click',
      "permissions: role Support should be refused but the page rendered",
    ]);
  });
}

function pairsAnExtensionsRealBlocks(): void {
  it("pairs the real blocks the viewer draws for an extension's target with the page's own, and reports a mockup block the page lacks as missing (fails when a real block is filtered out as a placeholder, or the mockup's block is reported matched)", () => {
    const drawn = [
      { path: "block-0", componentName: "dms-kpi-card", rect: null },
      { path: "block-1", componentName: "dms-table-view", rect: null },
      { path: "block-2", componentName: "dms-chart-card", rect: null },
    ];
    const target = { name: "shop", page: "order" };
    const built = compareDrawn(drawn, target, [
      block("block-0", "dms-kpi-card"),
      block("table", "dms-table-view"),
      block("block-2", "dms-chart-card"),
    ]);
    expect(
      built.blocks.map((entry) => [entry.mockupPath, entry.status]),
    ).to.deep.equal([
      ["block-0", "matched"],
      ["block-1", "matched"],
      ["block-2", "matched"],
    ]);
    expect(built.extraPageBlocks).to.deep.equal([]);
    const lacking = compareDrawn(drawn, target, [
      block("block-0", "dms-kpi-card"),
      block("table", "dms-table-view"),
    ]);
    expect(
      lacking.blocks.map((entry) => [entry.mockupPath, entry.status]),
    ).to.deep.equal([
      ["block-0", "matched"],
      ["block-1", "matched"],
      ["block-2", "missing"],
    ]);
  });
}

describe("[unit] mcp page_verify", () => {
  afterEach(() => {
    delete pagesBySlug[ORDER_SLUG];
  });

  findsPages();
  readsPageBlocks();
  namesSourcesAndJudgesOpeners();
  checksRolesAndListsFailures();
  reportsBrokenLinks();
  pairsAnExtensionsRealBlocks();
});
