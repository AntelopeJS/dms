import { Controller } from "@antelopejs/interface-api";
import { ImplementInterface } from "@antelopejs/interface-core";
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
import { z } from "zod";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import {
  Column,
  TableView,
  type TableViewOptions,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";

const PERMISSION_ID = "pages.read-only-add.table";

@RegisterTable("read-only-add-rows", CORE_SCHEMA_NAME)
class Row extends Table {
  @Field("string") declare name: string;
}

class RowModel extends BasicDataModel(Row, "read-only-add-rows") {}

@RegisterDataController()
class ReadOnlyAPI extends DataController(
  Row,
  { list: TableViewRoutes.List, get: TableViewRoutes.Get },
  Controller("/api/read-only-add-rows"),
) {
  @ModelReference()
  @Model(RowModel)
  declare model: RowModel;

  @Listable()
  @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare name: string;
}

@RegisterDataController()
class WritableAPI extends DataController(
  Row,
  {
    list: TableViewRoutes.List,
    get: TableViewRoutes.Get,
    new: TableViewRoutes.New,
    edit: TableViewRoutes.Edit,
    delete: TableViewRoutes.Delete,
  },
  Controller("/api/writable-add-rows"),
) {
  @ModelReference()
  @Model(RowModel)
  declare model: RowModel;

  @Listable()
  @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadOnly)
  declare name: string;
}

const ServedRowAction = z.union([z.boolean(), z.object({}).passthrough()]);

const ServedOptions = z.object({
  rowActions: z
    .object({
      add: ServedRowAction.optional(),
      duplicate: ServedRowAction.optional(),
      edit: ServedRowAction.optional(),
      delete: ServedRowAction.optional(),
      details: ServedRowAction.optional(),
    })
    .optional(),
  inlineEdit: z.boolean().optional(),
  formComponents: z.object({
    new: z.unknown().optional(),
    edit: z.unknown().optional(),
  }),
});

async function servedOptions(
  controller: typeof ReadOnlyAPI | typeof WritableAPI,
  tableOptions: Pick<TableViewOptions, "inlineEdit" | "formContainer"> = {},
) {
  const builder = TableView(controller, { realtime: false, ...tableOptions });
  const { options } = builder.serializeSync();
  const filter = builder.onFilterCallback;
  if (!filter || !options) throw new Error("table view without a filter");
  return ServedOptions.parse(
    await filter(new Set(["*"]), options, PERMISSION_ID, {
      tenantId: "read-only-tenant",
      user: undefined,
    }),
  );
}

describe("[unit] interfaces/dms-base/table-view: no action without its route", () => {
  before(() => {
    ImplementInterface(permissionsInterface, permissionsImpl);
  });

  it("does not offer add or duplicate on a controller with no new route, even for a caller holding every permission", async () => {
    const options = await servedOptions(ReadOnlyAPI);
    expect(options.rowActions?.add).to.equal(false);
    expect(options.rowActions?.duplicate).to.equal(false);
  });

  it("offers add where the controller mounts the new route and the caller holds add", async () => {
    const options = await servedOptions(WritableAPI);
    expect(options.rowActions?.add).to.not.equal(false);
  });

  it("offers details instead of edit, no inline edit and no delete on a controller with neither route, even for a caller holding every permission", async () => {
    const options = await servedOptions(ReadOnlyAPI, { inlineEdit: true });
    expect(options.rowActions?.edit).to.equal(false);
    expect(options.rowActions?.delete).to.equal(false);
    expect(options.rowActions?.details).to.equal(true);
    expect(options.inlineEdit).to.equal(undefined);
  });

  it("offers edit, inline edit and delete where the controller mounts their routes", async () => {
    const options = await servedOptions(WritableAPI, { inlineEdit: true });
    expect(options.rowActions?.edit).to.equal(true);
    expect(options.rowActions?.delete).to.equal(true);
    expect(options.inlineEdit).to.equal(true);
  });

  it("offers add and edit, without inline edit or a form that posts to a missing route, where hand-written pages save the row", async () => {
    const options = await servedOptions(ReadOnlyAPI, {
      inlineEdit: true,
      formContainer: {
        type: "page",
        pages: {
          new: { urlSlug: "new", customPage: true },
          edit: { urlSlug: ":id/edit", customPage: true },
        },
      },
    });
    expect(options.rowActions?.add).to.equal(true);
    expect(options.rowActions?.edit).to.equal(true);
    expect(options.inlineEdit).to.equal(undefined);
    expect(options.formComponents.new).to.equal(undefined);
    expect(options.formComponents.edit).to.equal(undefined);
  });
});
