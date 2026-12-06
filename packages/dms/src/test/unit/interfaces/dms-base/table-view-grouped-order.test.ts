import { Controller } from "@antelopejs/interface-api";
import { DataController } from "@antelopejs/interface-data-api";
import { Sortable } from "@antelopejs/interface-data-api/metadata";
import {
  Field,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  Column,
  type GroupedOptions,
  TableView,
} from "@antelopejs/interface-dms/base/table-view";

@RegisterTable("grouped-order-rows", CORE_SCHEMA_NAME)
class Row extends Table {
  @Field("string") declare status: string;
  @Field("string") declare labels: string[];
  @Field("string") declare stage: string;
  @Field("date") declare dueAt: Date;
}

class GroupedOrderAPI extends DataController(
  Row,
  {},
  Controller("/api/grouped-order-validation"),
) {
  @Sortable()
  @Column({
    name: "Status",
    type: new DefaultDataTypes.SelectType({
      items: [
        { value: "draft", label: "Draft" },
        { value: "sent", label: "Sent" },
      ],
    }),
  })
  declare status: string;

  @Sortable()
  @Column({
    name: "Labels",
    type: new DefaultDataTypes.SelectType({
      multiple: true,
      items: [{ value: "urgent", label: "Urgent" }],
    }),
  })
  declare labels: string[];

  @Sortable()
  @Column({ name: "Stage", type: new DefaultDataTypes.StringType() })
  declare stage: string;

  @Sortable()
  @Column({ name: "Due", type: new DefaultDataTypes.DateType() })
  declare dueAt: Date;
}

function register(grouped: GroupedOptions) {
  return () => TableView(GroupedOrderAPI, { grouped, realtime: false });
}

describe("[unit] interfaces/dms-base/table-view — grouped order", () => {
  it("accepts the items of a single select, or values listed once each", () => {
    expect(register({ groupByField: "status", order: "items" })).not.to.throw();
    expect(
      register({ groupByField: "stage", order: ["late", "open", 3, true] }),
    ).not.to.throw();
  });

  it("refuses items on a column that is no single select (fails when the board's badge order is assumed)", () => {
    expect(register({ groupByField: "stage", order: "items" })).to.throw(
      /follows the items of a SelectType/,
    );
    expect(register({ groupByField: "labels", order: "items" })).to.throw(
      /multiple/,
    );
  });

  it("refuses an order on groups by day, an empty order and a value listed twice", () => {
    expect(
      register({ groupByField: "dueAt", by: "day", order: ["2026-01-01"] }),
    ).to.throw(/grouped by day/);
    expect(register({ groupByField: "stage", order: [] })).to.throw(
      /between 1 and/,
    );
    expect(register({ groupByField: "stage", order: ["a", "a"] })).to.throw(
      /a value twice/,
    );
  });
});
