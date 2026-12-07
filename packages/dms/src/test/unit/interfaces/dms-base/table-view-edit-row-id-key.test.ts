import { Controller } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import {
  DataController,
  DefaultRoutes,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  DataAPIMeta,
  ModelReference,
} from "@antelopejs/interface-data-api/metadata";
import { Schema } from "@antelopejs/interface-database";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterSchema,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { createGuardedWriteRoute } from "@antelopejs/interface-dms/base/table-view/internal/guards";
import { TableViewMeta } from "@antelopejs/interface-dms/base/table-view/meta";
import type { TableViewGuards } from "@antelopejs/interface-dms/base/types/guards";
import { expect } from "chai";
import { requestContextFixture } from "../../../helpers/request-context";

const SCHEMA = "edit-row-id-key-test";
const TABLE = "tickets";
const ctx = requestContextFixture();

@RegisterTable(TABLE, SCHEMA)
class Ticket extends Table {
  @Field("string")
  declare code: string;
  @Field("string")
  declare status: string;
}
class TicketModel extends BasicDataModel(Ticket, TABLE) {}

@RegisterDataController()
class TicketAPI extends DataController(
  Ticket,
  { edit: DefaultRoutes.Edit },
  Controller("/edit-row-id-key-test"),
) {
  @ModelReference()
  @Model(TicketModel)
  declare model: TicketModel;
  @Access(AccessMode.ReadWrite)
  declare code: string;
  @Access(AccessMode.ReadWrite)
  declare status: string;
}

@RegisterDataController()
class TicketByRefAPI extends DataController(
  Ticket,
  { edit: DefaultRoutes.Edit },
  Controller("/edit-row-id-key-ref-test"),
) {
  @ModelReference()
  @Model(TicketModel)
  declare model: TicketModel;
  @Access(AccessMode.ReadWrite)
  declare ref: string;
  @Access(AccessMode.ReadWrite)
  declare status: string;
}
GetMetadata(TicketByRefAPI, DataAPIMeta).fields.ref.dbName = "code";

const controller = new TicketAPI();
const byRef = new TicketByRefAPI();
const editRoute = createGuardedWriteRoute(DefaultRoutes.Edit, "edit");
const tableView = GetMetadata(TicketAPI, TableViewMeta);
const byRefTableView = GetMetadata(TicketByRefAPI, TableViewMeta);
const closed = Buffer.from(JSON.stringify({ status: "closed" }));

/**
 * Inserts two open rows `code` names: the one whose `code` is `code`, which an
 * edit at the row id key names, and one whose primary key is `code`.
 *
 * @returns The primary key of the first.
 */
async function rowsNamedBy(model: TicketModel, code: string): Promise<string> {
  const [named] = await model.insert({ code, status: "open" });
  await model.insert({ _id: code, code: `${code}-other`, status: "open" });
  return named;
}

describe("[unit] interfaces/dms-base/table-view — the row an edit at a row id key writes", () => {
  let model: TicketModel;

  const statusOf = async (id: string) => (await model.get(id))?.status;

  before(async () => {
    await RegisterSchema(SCHEMA);
    const schema = Schema.get(SCHEMA);
    if (!schema) throw new Error("Missing test schema");
    model = new TicketModel(schema.instance());
    controller.model = model;
    byRef.model = model;
    tableView.options.rowIdKey = "code";
    byRefTableView.options.rowIdKey = "ref";
  });

  after(() => {
    delete tableView.options.rowIdKey;
    delete byRefTableView.options.rowIdKey;
    tableView.setControllerGuards({});
    byRefTableView.setControllerGuards({});
  });

  it("writes the row its guard judged, not the row whose primary key is the edited id", async () => {
    const named = await rowsNamedBy(model, "T-1");
    const judged: string[] = [];
    const guards: TableViewGuards<{ _id: string }> = {
      edit: (_ctx, { current }) => void judged.push(current._id),
    };
    tableView.setControllerGuards(guards);

    await editRoute.func.call(controller, ctx, { id: "T-1" }, closed);

    expect(judged).to.deep.equal([named]);
    expect(await statusOf(named)).to.equal("closed");
    expect(await statusOf("T-1")).to.equal("open");
  });

  it("guards and writes the row at the column the row id key is stored in", async () => {
    const named = await rowsNamedBy(model, "T-3");
    const judged: string[] = [];
    const guards: TableViewGuards<{ _id: string }> = {
      edit: (_ctx, { current }) => void judged.push(current._id),
    };
    byRefTableView.setControllerGuards(guards);

    await editRoute.func.call(byRef, ctx, { id: "T-3" }, closed);

    expect(judged).to.deep.equal([named]);
    expect(await statusOf(named)).to.equal("closed");
    expect(await statusOf("T-3")).to.equal("open");
  });

  it("writes the row at the row id key when the table has no edit guard", async () => {
    const named = await rowsNamedBy(model, "T-2");
    tableView.setControllerGuards({});

    await editRoute.func.call(controller, ctx, { id: "T-2" }, closed);

    expect(await statusOf(named)).to.equal("closed");
    expect(await statusOf("T-2")).to.equal("open");
  });
});
