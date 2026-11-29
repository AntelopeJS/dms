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

@RegisterTable("grouped-pinned-rows", CORE_SCHEMA_NAME)
class Row extends Table {
  @Field("string") declare status: string;
  @Field("boolean") declare late: boolean;
}

class GroupedPinnedAPI extends DataController(
  Row,
  {},
  Controller("/api/grouped-pinned-validation"),
) {
  @Sortable()
  @Column({ name: "Status", type: new DefaultDataTypes.StringType() })
  declare status: string;

  @Column({ name: "Late", type: new DefaultDataTypes.BooleanType() })
  declare late: boolean;
}

const LATE = { field: "late", equals: true } as const;

function register(grouped: GroupedOptions, pinned = true) {
  return () =>
    TableView(GroupedPinnedAPI, {
      grouped,
      pinnedRows: pinned ? LATE : undefined,
      realtime: false,
    });
}

describe("[unit] interfaces/dms-base/table-view — grouped pinned rows", () => {
  it("accepts a pinned group, with or without its heading, beside pinnedRows", () => {
    expect(register({ groupByField: "status", pinned: true })).not.to.throw();
    expect(
      register({ groupByField: "status", pinned: true, pinnedLabel: "Late" }),
    ).not.to.throw();
  });

  it("refuses a pinned group without pinnedRows (fails when the group would silently stay empty)", () => {
    expect(register({ groupByField: "status", pinned: true }, false)).to.throw(
      /declares no pinnedRows rule/,
    );
  });

  it("refuses a heading without the pinned group", () => {
    expect(register({ groupByField: "status", pinnedLabel: "Late" })).to.throw(
      /pinnedLabel without pinned: true/,
    );
  });

  it("names the missing pinned: true for a lone pinnedLabel even without pinnedRows (fails when the pinnedRows error comes first)", () => {
    expect(
      register({ groupByField: "status", pinnedLabel: "Late" }, false),
    ).to.throw(/pinnedLabel without pinned: true/);
  });
});
