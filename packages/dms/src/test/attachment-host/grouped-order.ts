import { Controller } from "@antelopejs/interface-api";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Listable,
  ModelReference,
  Optional,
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

const TABLE = "grouped-order-orders";

/** The life of an order, in the order its badge declares. */
export const ORDER_STATUSES = [
  { value: "draft", label: "Draft" },
  { value: "sent", label: "Sent" },
  { value: "received", label: "Received" },
  { value: "cancelled", label: "Cancelled" },
];

@RegisterTable(TABLE, CORE_SCHEMA_NAME)
export class GroupedOrder extends Table {
  @Field("string") declare reference: string;
  @Field("string") declare status?: string | null;
}

export class GroupedOrderModel extends BasicDataModel(GroupedOrder, TABLE) {}

@RegisterDataController()
export class GroupedOrderController extends DataController(
  GroupedOrder,
  TableViewRoutes.All,
  Controller("/api/grouped-order/orders"),
) {
  @ModelReference()
  @Model(GroupedOrderModel)
  declare model: GroupedOrderModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Sortable()
  @Column({ name: "Reference", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare reference: string;

  @Listable()
  @Sortable()
  @Optional()
  @Column({
    name: "Status",
    type: new DefaultDataTypes.SelectType({ items: ORDER_STATUSES }),
    filterable: true,
  })
  @Access(AccessMode.ReadWrite)
  declare status: string;
}

@RegisterPage()
export class GroupedOrdersPage extends RootPageController("grouped-orders", {
  displayName: "Orders",
}) {
  static content = TableView(GroupedOrderController, {
    realtime: false,
    defaultDisplay: "grouped",
    grouped: { groupByField: "status", order: "items", count: true },
    rowActions: { add: true },
  });
}
