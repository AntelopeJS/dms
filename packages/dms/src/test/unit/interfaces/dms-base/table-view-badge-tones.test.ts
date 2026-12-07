import { Controller } from "@antelopejs/interface-api";
import { DataController } from "@antelopejs/interface-data-api";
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
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  Column,
  type ColumnOptions,
  DefaultDisplays,
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";

const TABLE = "badge-tones-orders";

@RegisterTable(TABLE, CORE_SCHEMA_NAME)
class Order extends Table {
  @Field("string") declare status: string;
}

class OrderModel extends BasicDataModel(Order, TABLE) {}

const READ_ONLY = { add: false, duplicate: false, edit: false, delete: false };

let declared = 0;

/** A table view over one `status` column declared as given. */
function tableOver(status: ColumnOptions) {
  declared += 1;
  class OrderAPI extends DataController(
    Order,
    { list: TableViewRoutes.List },
    Controller(`/api/badge-tones-orders/${declared}`),
  ) {
    @ModelReference()
    @Model(OrderModel)
    declare model: OrderModel;

    @Listable()
    @Column(status)
    @Access(AccessMode.ReadOnly)
    declare status: string;
  }
  return () => TableView(OrderAPI, { realtime: false, rowActions: READ_ONLY });
}

const select = (items: DefaultDataTypes.SelectTypeOptions["items"]) =>
  new DefaultDataTypes.SelectType({ items });

const PAID = { value: "paid", label: "Paid", textColor: "success" };
const REFUNDED = { value: "refunded", label: "Refunded" };

describe("[unit] interfaces/dms-base — a status badge tones every value", () => {
  it("refuses a status pill whose select item has no tone and is missing from tones", () => {
    const table = tableOver({
      name: "Status",
      type: select([PAID, REFUNDED]),
      display: new DefaultDisplays.StatusPillDisplay({
        tones: { paid: "success" },
      }),
    });
    expect(table).to.throw(
      'TableView column "status" on OrderAPI draws a status badge, but its value "refunded" has no tone: give it one in the status pill\'s tones or as the select item\'s textColor',
    );
  });

  it("refuses a live value no tone covers, and names it", () => {
    const table = tableOver({
      name: "Status",
      type: select([PAID]),
      display: new DefaultDisplays.StatusPillDisplay({
        liveValues: ["syncing"],
      }),
    });
    expect(table).to.throw('its value "syncing" has no tone');
  });

  it("refuses a status pill over a column that is no select when a live value has no tone", () => {
    const table = tableOver({
      name: "Status",
      type: new DefaultDataTypes.StringType(),
      display: new DefaultDisplays.StatusPillDisplay({
        tones: { open: "info" },
        liveValues: ["running"],
      }),
    });
    expect(table).to.throw('its value "running" has no tone');
  });

  it("names every untoned value", () => {
    const table = tableOver({
      name: "Status",
      type: select([REFUNDED, { value: "void", label: "Void" }]),
      display: new DefaultDisplays.StatusPillDisplay(),
    });
    expect(table).to.throw(
      'its values "refunded", "void" have no tone: give each one in',
    );
  });

  it("accepts a status pill whose toneField tones each row", () => {
    const table = tableOver({
      name: "Status",
      type: select([PAID, REFUNDED]),
      display: new DefaultDisplays.StatusPillDisplay({ toneField: "tone" }),
    });
    expect(table).not.to.throw();
  });

  it("accepts a status pill whose values are toned by tones, by textColor or by iconColor", () => {
    const table = tableOver({
      name: "Status",
      type: select([
        PAID,
        { value: "void", label: "Void", iconColor: "neutral" },
        REFUNDED,
      ]),
      display: new DefaultDisplays.StatusPillDisplay({
        tones: { refunded: "error" },
        liveValues: ["paid"],
      }),
    });
    expect(table).not.to.throw();
  });

  it("accepts a status pill over a select that reads its items from the rows", () => {
    const table = tableOver({
      name: "Status",
      type: new DefaultDataTypes.SelectType({
        items: [],
        itemsFrom: { column: "status" },
      }),
      display: new DefaultDisplays.StatusPillDisplay(),
    });
    expect(table).not.to.throw();
  });

  it("refuses a plain select that tones one item and leaves another without", () => {
    const table = tableOver({
      name: "Status",
      type: select([PAID, REFUNDED]),
    });
    expect(table).to.throw('its value "refunded" has no tone');
  });

  it("accepts a plain select that tones none of its items", () => {
    const table = tableOver({
      name: "Status",
      type: select([
        { value: "paid", label: "Paid" },
        { value: "void", label: "Void", icon: "i-ph-x" },
      ]),
    });
    expect(table).not.to.throw();
  });

  it("accepts a plain select that tones all of its items", () => {
    const table = tableOver({
      name: "Status",
      type: select([PAID, { ...REFUNDED, textColor: "error" }]),
    });
    expect(table).not.to.throw();
  });

  it("leaves a select drawn by another display alone", () => {
    const table = tableOver({
      name: "Status",
      type: select([PAID, REFUNDED]),
      display: new DefaultDisplays.PillsDisplay(),
    });
    expect(table).not.to.throw();
  });
});
