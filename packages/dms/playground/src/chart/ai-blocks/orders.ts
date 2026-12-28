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
  Sortable,
} from "@antelopejs/interface-data-api/metadata";
import {
  BasicDataModel,
  Field,
  Fixture,
  Model,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  Column,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";

const TABLE_NAME = "playground_ai_orders";
const ORDER_COUNT = 240;
const HOURS_BETWEEN_ORDERS = 37;
const MS_PER_HOUR = 3_600_000;
const AMOUNT_MIN = 4900;
const AMOUNT_STEP = 7919;
const AMOUNT_RANGE = 90_000;
const MARGIN_RATE = 0.31;
const REFERENCE_DIGITS = 4;
const CHANNELS = ["Direct", "Marketplace", "Partner"];

/** The orders the table is seeded with. */
export function demoOrders() {
  const now = Date.now();
  return Array.from({ length: ORDER_COUNT }, (_, index) => {
    const amount = AMOUNT_MIN + ((index * AMOUNT_STEP) % AMOUNT_RANGE);
    const reference = `AI-${String(index + 1).padStart(REFERENCE_DIGITS, "0")}`;
    return {
      _id: reference,
      reference,
      channel: CHANNELS[index % CHANNELS.length],
      amount,
      margin: Math.round(amount * MARGIN_RATE),
      placedAt: new Date(now - index * HOURS_BETWEEN_ORDERS * MS_PER_HOUR),
    };
  });
}

@RegisterTable(TABLE_NAME, CORE_SCHEMA_NAME)
@Fixture(demoOrders)
export class AiOrder extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare reference: string;
  @Field("string") declare channel: string;
  @Field("number") declare amount: number;
  @Field("number", { hiddenFromAi: true }) declare margin: number;
  @Field("date") declare placedAt: Date;
}

export class AiOrderModel extends BasicDataModel(AiOrder, TABLE_NAME) {}

@RegisterDataController()
export class aiOrdersDataAPI extends DataController(
  AiOrder,
  TableViewRoutes.All,
  Controller("/api/ai-blocks/orders"),
) {
  @ModelReference()
  @Model(AiOrderModel)
  declare model: AiOrderModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Column({ name: "Reference", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadOnly)
  declare reference: string;

  @Listable()
  @Column({ name: "Channel", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadOnly)
  declare channel: string;

  @Listable()
  @Sortable()
  @Column({
    name: "Amount",
    type: new DefaultDataTypes.PriceType({ unit: "minor", currency: "EUR" }),
  })
  @Access(AccessMode.ReadOnly)
  declare amount: number;

  @Listable()
  @Column({
    name: "Margin",
    type: new DefaultDataTypes.PriceType({ unit: "minor", currency: "EUR" }),
  })
  @Access(AccessMode.ReadOnly)
  declare margin: number;

  @Listable()
  @Sortable()
  @Column({ name: "Placed on", type: new DefaultDataTypes.DateType() })
  @Access(AccessMode.ReadOnly)
  declare placedAt: Date;
}
