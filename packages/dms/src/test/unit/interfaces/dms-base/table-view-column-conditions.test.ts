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
import type { FieldCondition } from "@antelopejs/interface-dms/base/form-types";
import {
  Column,
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";

const TABLE = "column-conditions-deals";

@RegisterTable(TABLE, CORE_SCHEMA_NAME)
class Deal extends Table {
  @Field("number") declare amount: number;
  @Field("string") declare approver: string;
}

class DealModel extends BasicDataModel(Deal, TABLE) {}

const READ_ONLY = { add: false, duplicate: false, edit: false, delete: false };
const IS_BIG: FieldCondition = { field: "amount", atLeast: 1000 };

let declared = 0;

function tableShowingApproverWhen(visibleWhen: FieldCondition) {
  declared += 1;
  class DealAPI extends DataController(
    Deal,
    { list: TableViewRoutes.List },
    Controller(`/api/column-conditions-deals/${declared}`),
  ) {
    @ModelReference()
    @Model(DealModel)
    declare model: DealModel;

    @Listable()
    @Column({
      name: "Amount",
      type: new DefaultDataTypes.PriceType({ unit: "minor" }),
    })
    @Access(AccessMode.ReadOnly)
    declare amount: number;

    @Listable()
    @Column({
      name: "Approver",
      type: new DefaultDataTypes.StringType(),
      visibleWhen,
    })
    @Access(AccessMode.ReadOnly)
    declare approver: string;
  }
  return () => TableView(DealAPI, { realtime: false, rowActions: READ_ONLY });
}

const REFUSED: Array<{ condition: FieldCondition; message: string }> = [
  {
    condition: { field: "price", in: [1] },
    message:
      'TableView visibleWhen of column "approver" on DealAPI references unknown column "price"',
  },
  {
    condition: {
      all: [
        IS_BIG,
        { any: [IS_BIG, { not: { field: "price", empty: true } }] },
      ],
    },
    message:
      'TableView visibleWhen.all[1].any[1].not of column "approver" on DealAPI references unknown column "price"',
  },
  {
    condition: { not: { field: "approver", filled: true } },
    message:
      'TableView visibleWhen.not of column "approver" on DealAPI must name another column',
  },
  {
    condition: { any: [IS_BIG, { field: "amount", in: [] }] },
    message:
      'TableView visibleWhen.any[1].in of column "approver" on DealAPI must list at least one value',
  },
  {
    condition: { not: { all: [] } },
    message:
      'TableView visibleWhen.not.all of column "approver" on DealAPI must combine at least one condition',
  },
  {
    condition: { not: { field: "amount", less: "next week" } },
    message:
      'TableView visibleWhen.not.less of column "approver" on DealAPI must be a number or a date',
  },
  {
    condition: { field: "amount", atLeast: 10, less: 20 },
    message:
      'TableView visibleWhen of column "approver" on DealAPI must hold exactly one of in, greater, atLeast, less, atMost, empty, filled, all, any, not',
  },
];

describe("[unit] interfaces/dms-base — a column condition is checked as the table is declared", () => {
  for (const { condition, message } of REFUSED) {
    it(`refuses ${JSON.stringify(condition)}, naming where (fails when the check stops at the top)`, () => {
      expect(tableShowingApproverWhen(condition)).to.throw(message);
    });
  }

  it("accepts a nested condition that names known columns (fails when a combined condition is taken for a test)", () => {
    expect(
      tableShowingApproverWhen({
        any: [IS_BIG, { not: { field: "amount", filled: true } }],
      }),
    ).to.not.throw();
  });
});
