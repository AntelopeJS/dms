import { Controller } from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Listable,
  Mandatory,
  ModelReference,
} from "@antelopejs/interface-data-api/metadata";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import {
  RegisterPage,
  RootPageController,
} from "@antelopejs/interface-dms/page";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  Column,
  Exported,
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";

const TABLE = "import-orders";

export const LOCKED_REFERENCE = "LOCKED";
/** The table view whose row id key, `reference`, is written by its users and not unique. */
export const BY_REFERENCE_LOCATION = "/api/import/orders-by-reference";

const STATUSES = [
  { value: "open", label: "Open" },
  { value: "paid", label: "Paid" },
];

const LABELS = [
  { value: "urgent", label: "Urgent" },
  { value: "export", label: "Export" },
];

@RegisterTable(TABLE, CORE_SCHEMA_NAME)
export class ImportOrder extends Table {
  @Field("string") declare reference: string;
  @Field("string") declare note?: string;
  @Field("number") declare quantity?: number;
  @Field("boolean") declare paid?: boolean;
  @Field("string") declare status?: string;
  @Field(["string"]) declare labels?: string[] | null;
  @Field("date") declare dueAt?: Date;
  @Field("object") declare period?: { start: Date; end: Date };
  @Field("string") declare currency?: string;
  @Field("number") declare total?: number;
  @Field("number") declare legacy?: number;
  @Field("number") declare fee?: number;
}

export class ImportOrderModel extends BasicDataModel(ImportOrder, TABLE) {}

@RegisterDataController()
export class ImportOrderController extends DataController(
  ImportOrder,
  TableViewRoutes.All,
  Controller("/api/import/orders"),
) {
  @ModelReference()
  @Model(ImportOrderModel)
  declare model: ImportOrderModel;

  @Listable()
  @Exported()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Exported()
  @Mandatory("new")
  @Column({ name: "Reference", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare reference: string;

  @Listable()
  @Exported()
  @Column({ name: "Note", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare note: string;

  @Listable()
  @Exported()
  @Column({ name: "Quantity", type: new DefaultDataTypes.NumberType() })
  @Access(AccessMode.ReadWrite)
  declare quantity: number;

  @Listable()
  @Exported()
  @Column({ name: "Paid", type: new DefaultDataTypes.BooleanType() })
  @Access(AccessMode.ReadWrite)
  declare paid: boolean;

  @Listable()
  @Exported()
  @Column({
    name: "Status",
    type: new DefaultDataTypes.SelectType({ items: STATUSES }),
  })
  @Access(AccessMode.ReadWrite)
  declare status: string;

  @Listable()
  @Exported()
  @Column({
    name: "Labels",
    type: new DefaultDataTypes.SelectType({ items: LABELS, multiple: true }),
  })
  @Access(AccessMode.ReadWrite)
  declare labels: string[];

  @Listable()
  @Exported()
  @Column({ name: "Due", type: new DefaultDataTypes.DateType() })
  @Access(AccessMode.ReadWrite)
  declare dueAt: Date;

  @Listable()
  @Exported()
  @Column({
    name: "Billing period",
    type: new DefaultDataTypes.DateType({ range: true }),
  })
  @Access(AccessMode.ReadWrite)
  declare period: { start: Date; end: Date };

  @Listable()
  @Exported()
  @Column({ name: "Currency", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare currency: string;

  @Listable()
  @Exported()
  @Column({
    name: "Total",
    type: new DefaultDataTypes.PriceType({ currency: "EUR" }),
  })
  @Access(AccessMode.ReadWrite)
  declare total: number;

  @Listable()
  @Exported()
  @Column({
    name: "Legacy",
    type: new DefaultDataTypes.PriceType({ unit: "major", currency: "EUR" }),
  })
  @Access(AccessMode.ReadWrite)
  declare legacy: number;

  @Listable()
  @Exported()
  @Column({
    name: "Fee",
    type: new DefaultDataTypes.PriceType({
      unit: "minor",
      currencyFrom: { column: "currency" },
    }),
  })
  @Access(AccessMode.ReadWrite)
  declare fee: number;
}

@RegisterDataController()
export class ImportOrderByReferenceController extends DataController(
  ImportOrder,
  TableViewRoutes.All,
  Controller(BY_REFERENCE_LOCATION),
) {
  @ModelReference()
  @Model(ImportOrderModel)
  declare model: ImportOrderModel;

  @Listable()
  @Exported()
  @Mandatory("new")
  @Column({ name: "Reference", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare reference: string;
}

function refuseLocked(body: { reference?: unknown }): void {
  assert(
    body.reference !== LOCKED_REFERENCE,
    400,
    "$dms.refusals.table.edit_not_allowed",
  );
}

@RegisterPage()
export class ImportOrdersByReferencePage extends RootPageController(
  "import-orders-by-reference",
  { displayName: "Import orders by reference" },
) {
  static content = TableView(ImportOrderByReferenceController, {
    rowIdKey: "reference",
    realtime: false,
    rowActions: { add: true },
    guards: { new: (_ctx, { body }) => refuseLocked(body) },
  });
}

@RegisterPage()
export class ImportOrdersPage extends RootPageController("import-orders", {
  displayName: "Import orders",
}) {
  static content = TableView(ImportOrderController, {
    realtime: false,
    rowActions: { add: true },
    guards: {
      new: (_ctx, { body }) => refuseLocked(body),
    },
  });
}
