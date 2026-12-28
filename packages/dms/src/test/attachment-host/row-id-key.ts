import {
  Context,
  Controller,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  DataAPIMeta,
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
import { AuthUser } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import {
  RegisterPage,
  RootPageController,
} from "@antelopejs/interface-dms/page";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  ArchiveField,
  Column,
  resolveBulkRowIds,
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";

export const ROW_KEY_TICKETS_TABLE = "row-key-tickets";
/** The table view whose row id key is the `code` column. */
export const BY_CODE_LOCATION = "/api/row-key/by-code";
/** The table view whose row id key, `ref`, is stored in the `code` column. */
export const BY_REF_LOCATION = "/api/row-key/by-ref";
/** The table view whose row id key is the `code` column and which has a file column. */
export const SCANNED_LOCATION = "/api/row-key/scanned";
/** The status of a ticket the row rules refuse to delete or archive, and the by-code table view refuses to edit. */
export const LOCKED_STATUS = "locked";
/** The status under which a ticket shows its note. */
export const OPEN_STATUS = "open";

@RegisterTable(ROW_KEY_TICKETS_TABLE, CORE_SCHEMA_NAME)
export class RowKeyTicket extends Table {
  @Field("string") declare code: string;
  @Field("string") declare status: string;
  @Field("string") declare note?: string;
  @Field("string") declare scan?: string;
  @Field("boolean") declare isArchived?: boolean;
}

export class RowKeyTicketModel extends BasicDataModel(
  RowKeyTicket,
  ROW_KEY_TICKETS_TABLE,
) {}

@RegisterDataController()
export class ByCodeTicketController extends DataController(
  RowKeyTicket,
  TableViewRoutes.All,
  Controller(BY_CODE_LOCATION),
) {
  @ModelReference()
  @Model(RowKeyTicketModel)
  declare model: RowKeyTicketModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare code: string;

  @Listable()
  @Column({ name: "Status", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare status: string;

  @ArchiveField()
  declare isArchived: boolean;
}

@RegisterDataController()
export class ByRefTicketController extends DataController(
  RowKeyTicket,
  TableViewRoutes.All,
  Controller(BY_REF_LOCATION),
) {
  @ModelReference()
  @Model(RowKeyTicketModel)
  declare model: RowKeyTicketModel;

  @Listable(["code"])
  @Access(AccessMode.ReadOnly)
  declare ref: string;

  @Listable()
  @Column({ name: "Status", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare status: string;

  @Listable()
  @Column({
    name: "Note",
    type: new DefaultDataTypes.StringType(),
    visibleWhen: { field: "status", in: [OPEN_STATUS] },
  })
  @Access(AccessMode.ReadWrite)
  declare note: string;

  @ArchiveField()
  declare isArchived: boolean;

  /** The rows a bulk action runs on: the selected refs, or every row the filters match. */
  @Post("matching")
  async matching(
    @Context() ctx: RequestContext,
    @AuthUser() user: User,
  ): Promise<{ ids: string[] }> {
    return { ids: await resolveBulkRowIds(this, ctx, user) };
  }
}

GetMetadata(ByRefTicketController, DataAPIMeta).fields.ref.dbName = "code";

@RegisterDataController()
export class ScannedTicketController extends DataController(
  RowKeyTicket,
  {
    get: TableViewRoutes.Get,
    new: TableViewRoutes.New,
    edit: TableViewRoutes.Edit,
    delete: TableViewRoutes.Delete,
  },
  Controller(SCANNED_LOCATION),
) {
  @ModelReference()
  @Model(RowKeyTicketModel)
  declare model: RowKeyTicketModel;

  @Access(AccessMode.ReadOnly) declare _id: string;

  @Column({ name: "Code", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare code: string;

  @Column({ name: "Scan", type: new DefaultDataTypes.FileType() })
  @Access(AccessMode.ReadWrite)
  declare scan: string;
}

@RegisterPage()
export class ByCodeTicketsPage extends RootPageController("row-key-by-code", {
  displayName: "Tickets by code",
}) {
  static content = TableView(ByCodeTicketController, {
    rowIdKey: "code",
    realtime: false,
    archiveMode: true,
    rowActions: {
      edit: { rule: { field: "status", notEquals: LOCKED_STATUS } },
      delete: { rule: { field: "status", notEquals: LOCKED_STATUS } },
      archive: { rule: { field: "status", notEquals: LOCKED_STATUS } },
    },
    audit: { fields: ["status"] },
  });
}

@RegisterPage()
export class ByRefTicketsPage extends RootPageController("row-key-by-ref", {
  displayName: "Tickets by ref",
}) {
  static content = TableView(ByRefTicketController, {
    rowIdKey: "ref",
    realtime: false,
    archiveMode: true,
    rowActions: {
      edit: true,
      delete: { rule: { field: "status", notEquals: LOCKED_STATUS } },
      archive: { rule: { field: "status", notEquals: LOCKED_STATUS } },
    },
    audit: { fields: ["status"] },
  });
}

@RegisterPage()
export class ScannedTicketsPage extends RootPageController("row-key-scanned", {
  displayName: "Scanned tickets",
}) {
  static content = TableView(ScannedTicketController, {
    rowIdKey: "code",
    realtime: false,
    rowActions: { add: true, edit: true, delete: true },
  });
}
