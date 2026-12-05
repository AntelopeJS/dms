import { Controller } from "@antelopejs/interface-api";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Listable,
  ModelReference,
} from "@antelopejs/interface-data-api/metadata";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import * as pageImpl from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import * as pageInterface from "@antelopejs/interface-dms/page";
import {
  GetPageLayoutBySlug,
  PageMetadata,
  RootPageController,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { Grid, GridRow } from "@antelopejs/interface-dms/base/grid";
import {
  Column,
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";
import type { Component } from "@antelopejs/interface-dms/component";
import { ownValue } from "../../../../utils/own-value";
import { defined } from "../../../helpers/defined";
import { stubPageAccessModels } from "../../../helpers/page-access";
import { tableViewOptionsOf } from "../../../helpers/serialized-options";

const TABLE = "default-caption-invoices";

@RegisterTable(TABLE, CORE_SCHEMA_NAME)
class Invoice extends Table {
  @Field("string") declare number: string;
}

class InvoiceModel extends BasicDataModel(Invoice, TABLE) {}

@RegisterDataController()
class InvoiceAPI extends DataController(
  Invoice,
  { list: TableViewRoutes.List },
  Controller("/api/default-caption-invoices"),
) {
  @ModelReference()
  @Model(InvoiceModel)
  declare model: InvoiceModel;

  @Listable()
  @Column({ name: "Number", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadOnly)
  declare number: string;
}

const READ_ONLY = { add: false, duplicate: false, edit: false, delete: false };

const table = (caption?: string) =>
  TableView(InvoiceAPI, { realtime: false, rowActions: READ_ONLY, caption });

/** A table without form routes, the kind one instance can serve on several pages. */
const sourceTable = () =>
  TableView.fromSource({
    fetchUrl: "/api/default-caption-log",
    columns: {
      path: { name: "Path", type: new DefaultDataTypes.StringType() },
    },
  });

const registered: PageMetadata[] = [];
let pageCount = 0;

/** Register a page titled `displayName` and read what the table at `path` serves and is named. */
async function registerPage(
  displayName: string | undefined,
  components: Record<string, Component>,
) {
  pageCount += 1;
  class SomePage extends RootPageController(`default-caption-${pageCount}`, {
    displayName: displayName ?? "",
    publicAccess: true,
  }) {}
  const meta = GetMetadata(SomePage, PageMetadata);
  for (const [key, component] of Object.entries(components)) {
    meta.SetComponent(key, component);
  }
  registered.push(meta);
  await meta.Register();
  return meta;
}

interface ServedNode {
  options?: unknown;
  children?: Array<{ id: string; component: ServedNode }>;
}

/**
 * The caption the table at `path` under component `key` serves on `page`, and
 * the name the roles editor lists that position under.
 */
async function served(
  page: PageMetadata,
  component: Component,
  key: string,
  ...path: string[]
) {
  const handler = defined(GetPageLayoutBySlug(defined(page.pageInfo).fullSlug));
  const { memberModel, roleModel } = stubPageAccessModels([]);
  const layout = await handler({
    user: undefined,
    memberModel,
    roleModel,
    tenantId: "default-caption-tenant",
  });
  let node: ServedNode = defined(ownValue(layout.components, key));
  for (const id of path) {
    node = defined(node.children?.find((child) => child.id === id)).component;
  }
  const id = defined(page.ComponentPermissionIds(component)[0]);
  return {
    caption: tableViewOptionsOf(node).caption,
    name: (await permissionsInterface.GetPermission(id))?.title,
  };
}

describe("[unit] interfaces/dms-base — table view default caption", () => {
  before(() => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(pageInterface, pageImpl);
  });

  after(() => {
    for (const meta of registered) meta.Dispose();
  });

  describePageCases();
  describeSharedTableCases();
});

function describePageCases(): void {
  it("titles the only table of a page with the page's title", async () => {
    const only = table();
    const page = await registerPage("Invoices", { content: only });

    expect(await served(page, only, "content")).to.deep.equal({
      caption: "Invoices",
      name: "Invoices",
    });
  });

  it("titles a table nested in a container, the page's only one", async () => {
    const only = table();
    const grid = Grid().child("row", GridRow().child("table", only));
    const page = await registerPage("Orders", { content: grid });

    expect(await served(page, only, "content", "row", "table")).to.deep.equal({
      caption: "Orders",
      name: "Orders",
    });
  });

  it("hands a page title that is an i18n key over as the key", async () => {
    const only = table();
    const page = await registerPage("$invoices.page_title", { content: only });

    expect((await served(page, only, "content")).caption).to.equal(
      "$invoices.page_title",
    );
  });

  it("keeps the caption a table declares", async () => {
    const only = table("Open invoices");
    const page = await registerPage("Invoices", { content: only });

    expect(await served(page, only, "content")).to.deep.equal({
      caption: "Open invoices",
      name: "Open invoices",
    });
  });

  it("keeps the caption merged into a table after it is built", async () => {
    const only = table().mergeOptions({ caption: "Merged" });
    const page = await registerPage("Invoices", { content: only });

    expect((await served(page, only, "content")).caption).to.equal("Merged");
  });

  it("keeps the name a table is given while it takes the page's title as its caption", async () => {
    const only = table().meta({ name: "Billing table" });
    const page = await registerPage("Invoices", { content: only });

    expect(await served(page, only, "content")).to.deep.equal({
      caption: "Invoices",
      name: "Billing table",
    });
  });

  it("keeps an empty caption as the opt-out of a caption", async () => {
    const only = table("");
    const page = await registerPage("Invoices", { content: only });

    expect((await served(page, only, "content")).caption).to.equal("");
  });

  it("gives no table a caption when the page carries two", async () => {
    const first = table();
    const second = table();
    const page = await registerPage("Invoices", { first, second });

    expect((await served(page, first, "first")).caption).to.equal(undefined);
    expect((await served(page, second, "second")).caption).to.equal(undefined);
  });

  it("counts a table nested in a container among the page's tables", async () => {
    const top = table();
    const nested = table();
    const grid = Grid().child("row", GridRow().child("table", nested));
    const page = await registerPage("Invoices", { top, grid });

    expect((await served(page, top, "top")).caption).to.equal(undefined);
    expect(
      (await served(page, nested, "grid", "row", "table")).caption,
    ).to.equal(undefined);
  });

  it("counts a table that declares its caption among the page's tables", async () => {
    const titled = table("Open");
    const bare = table();
    const page = await registerPage("Invoices", { titled, bare });

    expect((await served(page, titled, "titled")).caption).to.equal("Open");
    expect((await served(page, bare, "bare")).caption).to.equal(undefined);
  });

  it("gives a table no caption when the page has no title", async () => {
    const only = table();
    const page = await registerPage(undefined, { content: only });

    expect((await served(page, only, "content")).caption).to.equal(undefined);
  });

  it("counts a source table among the page's tables and titles it alone", async () => {
    const source = sourceTable();
    const alone = await registerPage("Requests", { content: source });
    expect((await served(alone, source, "content")).caption).to.equal(
      "Requests",
    );

    const bare = table();
    const other = sourceTable();
    const pair = await registerPage("Log", { bare, other });
    expect((await served(pair, bare, "bare")).caption).to.equal(undefined);
    expect((await served(pair, other, "other")).caption).to.equal(undefined);
  });

  it("drops the title a table took when its page registers again with a second table", async () => {
    const first = table();
    const page = await registerPage("Alone", { content: first });
    expect((await served(page, first, "content")).caption).to.equal("Alone");

    page.SetComponent("other", table());
    await page.Register();
    expect((await served(page, first, "content")).caption).to.equal(undefined);
  });

  it("takes each page's own title when pages mount tables of their own", async () => {
    const alpha = table();
    const beta = table();
    const first = await registerPage("Alpha", { content: alpha });
    const second = await registerPage("Beta", { content: beta });

    expect((await served(first, alpha, "content")).caption).to.equal("Alpha");
    expect((await served(second, beta, "content")).caption).to.equal("Beta");
  });
}

function describeSharedTableCases(): void {
  it("serves one table on two pages the title on the page where it is alone and none where it is one of two", async () => {
    const shared = sourceTable();
    const [alone, crowded] = await Promise.all([
      registerPage("Alone", { lead: Grid(), content: shared }),
      registerPage("Crowded", { first: shared, second: sourceTable() }),
    ]);

    expect(await served(alone, shared, "content")).to.deep.equal({
      caption: "Alone",
      name: "Alone",
    });
    expect(await served(crowded, shared, "first")).to.deep.equal({
      caption: undefined,
      name: "TableView",
    });
  });

  it("serves one table on two pages the title of each when it is alone on both", async () => {
    const shared = sourceTable();
    const [alpha, beta] = await Promise.all([
      registerPage("Alpha", { lead: Grid(), content: shared }),
      registerPage("Beta", { content: shared }),
    ]);

    expect(await served(alpha, shared, "content")).to.deep.equal({
      caption: "Alpha",
      name: "Alpha",
    });
    expect(await served(beta, shared, "content")).to.deep.equal({
      caption: "Beta",
      name: "Beta",
    });
  });

  it("leaves the shared table's own options and name unwritten by the pages it is served on", async () => {
    const shared = sourceTable();
    await registerPage("Alone", { content: shared });

    expect(defined((await shared.serialize()).options).caption).to.equal(
      undefined,
    );
    expect(shared.metadata.name).to.equal("TableView");
  });
}
