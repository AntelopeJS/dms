import { Controller } from "@antelopejs/interface-api";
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
  Sortable,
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
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";

const TABLE = "money-invoices";

@RegisterTable(TABLE, CORE_SCHEMA_NAME)
export class MoneyInvoice extends Table {
  @Field("string") declare title: string;
  @Field("number") declare total: number;
  @Field("number") declare legacy: number;
}

export class MoneyInvoiceModel extends BasicDataModel(MoneyInvoice, TABLE) {}

@RegisterDataController()
export class MoneyInvoiceController extends DataController(
  MoneyInvoice,
  TableViewRoutes.All,
  Controller("/api/money/invoices"),
) {
  @ModelReference()
  @Model(MoneyInvoiceModel)
  declare model: MoneyInvoiceModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Sortable()
  @Mandatory("new")
  @Column({ name: "Title", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare title: string;

  /** A price that leaves its unit out: minor units, the default. */
  @Listable()
  @Sortable()
  @Column({
    name: "Total",
    type: new DefaultDataTypes.PriceType({ currency: "EUR" }),
    filterable: true,
  })
  @Access(AccessMode.ReadWrite)
  declare total: number;

  /** A price that stores decimal amounts. */
  @Listable()
  @Sortable()
  @Column({
    name: "Legacy",
    type: new DefaultDataTypes.PriceType({ unit: "major", currency: "EUR" }),
    filterable: true,
  })
  @Access(AccessMode.ReadWrite)
  declare legacy: number;
}

@RegisterPage()
export class MoneyInvoicesPage extends RootPageController("money-invoices", {
  displayName: "Money invoices",
}) {
  static content = TableView(MoneyInvoiceController, {
    realtime: false,
    rowActions: { add: true, edit: true },
    footer: {
      summary: [
        { label: "Total", field: "total", op: "sum" },
        { label: "Legacy", field: "legacy", op: "sum" },
      ],
    },
  });
}
