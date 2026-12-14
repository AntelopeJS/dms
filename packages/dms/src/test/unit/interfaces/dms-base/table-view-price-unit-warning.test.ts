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
} from "@antelopejs/interface-data-api/metadata";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  Column,
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import { expect } from "chai";
import { captureWarnings } from "../../../helpers/logging";

const TABLE = "price-unit-warning-orders";

@RegisterTable(TABLE, CORE_SCHEMA_NAME)
class Order extends Table {
  @Field("number") declare total: number;
  @Field("number") declare tax: number;
  @Field("number") declare net: number;
  @Field("number") declare gross: number;
}

class OrderModel extends BasicDataModel(Order, TABLE) {}

@RegisterDataController()
class MixedOrders extends DataController(
  Order,
  { list: TableViewRoutes.List },
  Controller("/api/price-unit-warning-mixed"),
) {
  @ModelReference()
  @Model(OrderModel)
  declare model: OrderModel;

  @Listable()
  @Column({ name: "Total", type: new DefaultDataTypes.PriceType() })
  @Access(AccessMode.ReadOnly)
  declare total: number;

  @Listable()
  @Column({
    name: "Tax",
    type: new DefaultDataTypes.PriceType({ currency: "EUR" }),
  })
  @Access(AccessMode.ReadOnly)
  declare tax: number;

  @Listable()
  @Column({
    name: "Net",
    type: new DefaultDataTypes.PriceType({ unit: "major" }),
  })
  @Access(AccessMode.ReadOnly)
  declare net: number;

  @Listable()
  @Column({
    name: "Gross",
    type: new DefaultDataTypes.PriceType({ unit: "minor" }),
  })
  @Access(AccessMode.ReadOnly)
  declare gross: number;
}

@RegisterDataController()
class StatedOrders extends DataController(
  Order,
  { list: TableViewRoutes.List },
  Controller("/api/price-unit-warning-stated"),
) {
  @ModelReference()
  @Model(OrderModel)
  declare model: OrderModel;

  @Listable()
  @Column({
    name: "Net",
    type: new DefaultDataTypes.PriceType({ unit: "major" }),
  })
  @Access(AccessMode.ReadOnly)
  declare net: number;

  @Listable()
  @Column({
    name: "Gross",
    type: new DefaultDataTypes.PriceType({ unit: "minor" }),
  })
  @Access(AccessMode.ReadOnly)
  declare gross: number;
}

const READ_ONLY = { add: false, duplicate: false, edit: false, delete: false };

function priceUnitWarnings(build: () => void): string[] {
  const warnings = captureWarnings();
  try {
    build();
  } finally {
    warnings.restore();
  }
  return warnings.messages.filter((message) => message.includes("no unit"));
}

describe("[unit] interfaces/dms-base — table view price unit warning", () => {
  it("names the price columns that leave the unit out, once per controller, and no column that states one", () => {
    const warnings = priceUnitWarnings(() => {
      TableView(MixedOrders, { realtime: false, rowActions: READ_ONLY });
      TableView(MixedOrders, { realtime: false, rowActions: READ_ONLY });
    });

    expect(warnings).to.have.lengthOf(1);
    expect(warnings[0]).to.contain(
      '"MixedOrders" (/api/price-unit-warning-mixed)',
    );
    expect(warnings[0]).to.contain('"total", "tax"');
    expect(warnings[0]).to.not.contain('"net"');
    expect(warnings[0]).to.not.contain('"gross"');
    expect(warnings[0]).to.contain("whole minor units");
  });

  it("says nothing of a table whose price columns state their unit", () => {
    const warnings = priceUnitWarnings(() => {
      TableView(StatedOrders, { realtime: false, rowActions: READ_ONLY });
    });

    expect(warnings).to.deep.equal([]);
  });
});
