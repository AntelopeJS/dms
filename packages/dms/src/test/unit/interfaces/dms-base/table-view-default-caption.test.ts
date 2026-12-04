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
  GetPermissionId,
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
import { defined } from "../../../helpers/defined";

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
  }) {}
  const meta = GetMetadata(SomePage, PageMetadata);
  for (const [key, component] of Object.entries(components)) {
    meta.SetComponent(key, component);
  }
  registered.push(meta);
  await meta.Register();
  return meta;
}

/** The caption a registered table serves, and the name the roles editor lists it under. */
async function served(component: ReturnType<typeof table>) {
  const { options } = await component.serialize();
  const id = defined(GetPermissionId(component));
  return {
    caption: defined(options).caption,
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

  it("titles the only table of a page with the page's title", async () => {
    const only = table();
    await registerPage("Invoices", { content: only });

    expect(await served(only)).to.deep.equal({
      caption: "Invoices",
      name: "Invoices",
    });
  });

  it("titles a table nested in a container, the page's only one", async () => {
    const only = table();
    const grid = Grid().child("row", GridRow().child("table", only));
    await registerPage("Orders", { content: grid });

    expect(await served(only)).to.deep.equal({
      caption: "Orders",
      name: "Orders",
    });
  });

  it("hands a page title that is an i18n key over as the key", async () => {
    const only = table();
    await registerPage("$invoices.page_title", { content: only });

    expect((await served(only)).caption).to.equal("$invoices.page_title");
  });

  it("keeps the caption a table declares", async () => {
    const only = table("Open invoices");
    await registerPage("Invoices", { content: only });

    expect(await served(only)).to.deep.equal({
      caption: "Open invoices",
      name: "Open invoices",
    });
  });

  it("keeps an empty caption as the opt-out of a caption", async () => {
    const only = table("");
    await registerPage("Invoices", { content: only });

    expect((await served(only)).caption).to.equal("");
  });

  it("gives no table a caption when the page carries two", async () => {
    const first = table();
    const second = table();
    await registerPage("Invoices", { first, second });

    expect((await served(first)).caption).to.equal(undefined);
    expect((await served(second)).caption).to.equal(undefined);
  });

  it("counts a table nested in a container among the page's tables", async () => {
    const top = table();
    const nested = table();
    const grid = Grid().child("row", GridRow().child("table", nested));
    await registerPage("Invoices", { top, grid });

    expect((await served(top)).caption).to.equal(undefined);
    expect((await served(nested)).caption).to.equal(undefined);
  });

  it("counts a table that declares its caption among the page's tables", async () => {
    const titled = table("Open");
    const bare = table();
    await registerPage("Invoices", { titled, bare });

    expect((await served(titled)).caption).to.equal("Open");
    expect((await served(bare)).caption).to.equal(undefined);
  });

  it("gives a table no caption when the page has no title", async () => {
    const only = table();
    await registerPage(undefined, { content: only });

    expect((await served(only)).caption).to.equal(undefined);
  });

  it("counts a source table among the page's tables and titles it alone", async () => {
    const source = TableView.fromSource({
      fetchUrl: "/api/default-caption-log",
      columns: {
        path: { name: "Path", type: new DefaultDataTypes.StringType() },
      },
    });
    await registerPage("Requests", { content: source });
    expect((await served(source)).caption).to.equal("Requests");

    const bare = table();
    const other = TableView.fromSource({
      fetchUrl: "/api/default-caption-log",
      columns: {
        path: { name: "Path", type: new DefaultDataTypes.StringType() },
      },
    });
    await registerPage("Log", { bare, other });
    expect((await served(bare)).caption).to.equal(undefined);
    expect((await served(other)).caption).to.equal(undefined);
  });

  it("drops the title a table took when its page registers again with a second table", async () => {
    const first = table();
    const meta = await registerPage("Alone", { content: first });
    expect((await served(first)).caption).to.equal("Alone");

    meta.SetComponent("other", table());
    await meta.Register();
    expect((await served(first)).caption).to.equal(undefined);
  });

  it("takes each page's own title when pages mount tables of their own", async () => {
    const alpha = table();
    const beta = table();
    await registerPage("Alpha", { content: alpha });
    await registerPage("Beta", { content: beta });

    expect((await served(alpha)).caption).to.equal("Alpha");
    expect((await served(beta)).caption).to.equal("Beta");
  });
});
