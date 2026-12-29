import { Controller } from "@antelopejs/interface-api";
import { DataController } from "@antelopejs/interface-data-api";
import type { Parameters } from "@antelopejs/interface-data-api/components";
import {
  Access,
  AccessMode,
  Computed,
  Filter,
  ModelReference,
  Sortable,
  type StoredRow,
} from "@antelopejs/interface-data-api/metadata";
import { Schema, ValueProxy } from "@antelopejs/interface-database";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterSchema,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import type { RowActionRule } from "@antelopejs/interface-dms/base/types/row-action";
import { assertRowRule } from "@antelopejs/interface-dms/base/table-view/internal/row-rule-shape";
import {
  compileRowRule,
  summarizeWithSearch,
} from "../../../../implementations/dms-base/services";
import { requestContextFixture } from "../../../helpers/request-context";

const field = (name: string): ValueProxy<StoredRow[string]> =>
  ValueProxy.constant<StoredRow[string]>(name);

const fromJson = (json: string): RowActionRule => {
  const parsed: unknown = JSON.parse(json);
  assertRowRule(parsed, "Malformed row rule");
  return parsed;
};

const compile = (rule: RowActionRule) => compileRowRule(rule, field);

describe("[unit] dms-base — footer summary rules", () => {
  it("compiles field comparisons", () => {
    expect(compile({ field: "status", equals: "open" })).to.deep.equal(
      field("status").eq("open"),
    );
    expect(compile({ field: "status", notEquals: "open" })).to.deep.equal(
      field("status").ne("open"),
    );
    expect(compile({ field: "status", in: ["open", "late"] })).to.deep.equal(
      field("status").eq("open").or(field("status").eq("late")),
    );
    expect(compile({ field: "status", notIn: ["open"] })).to.deep.equal(
      field("status").eq("open").not(),
    );
  });

  it("combines rules, folding the literals of empty lists away", () => {
    expect(
      compile({
        and: [
          { field: "status", equals: "open" },
          { not: { field: "amount", equals: 0 } },
        ],
      }),
    ).to.deep.equal(
      field("status").eq("open").and(field("amount").eq(0).not()),
    );
    expect(compile({ field: "status", in: [] })).to.equal(false);
    expect(compile({ field: "status", notIn: [] })).to.equal(true);
    expect(
      compile({
        or: [
          { field: "status", in: [] },
          { field: "a", equals: 1 },
        ],
      }),
    ).to.deep.equal(field("a").eq(1));
    expect(
      compile({
        and: [
          { field: "status", in: [] },
          { field: "a", equals: 1 },
        ],
      }),
    ).to.equal(false);
  });

  it("rejects mixed-key rules whose dispatched operand is malformed, not first-key dispatch that throws a TypeError", () => {
    const andOperand = { field: "amount", equals: 41, and: 123 };
    const inOperand = { field: "amount", notIn: [41], in: 123 };
    expect(() => compile(andOperand)).to.throw(
      Error,
      /rule\.and must be an array of rules/,
    );
    expect(() => compile(inOperand)).to.throw(
      Error,
      /rule\.in must be an array/,
    );
  });

  it("rejects malformed operands nested in and, or and not instead of throwing a TypeError", () => {
    expect(() =>
      compile(
        fromJson('{"and":[{"field":"a","equals":1},{"field":"b","in":"x"}]}'),
      ),
    ).to.throw(Error, /rule\.and\[1\]\.in must be an array/);
    expect(() =>
      compile(
        fromJson(
          '{"or":[{"field":"a","equals":1},{"not":{"field":"b","notIn":7}}]}',
        ),
      ),
    ).to.throw(Error, /rule\.or\[1\]\.not\.notIn must be an array/);
    expect(() =>
      compile(fromJson('{"not":{"field":"b","equals":1,"or":{}}}')),
    ).to.throw(Error, /rule\.not\.or must be an array of rules/);
    expect(() => compile(fromJson('{"not":null}'))).to.throw(
      Error,
      /rule\.not must be a rule object/,
    );
    expect(() => compile(fromJson('{"not":[]}'))).to.throw(
      Error,
      /rule\.not must be a rule object/,
    );
    expect(() => compile(fromJson('{"and":[null]}'))).to.throw(
      Error,
      /rule\.and\[0\] must be a rule object/,
    );
    expect(() => compile(fromJson('{"or":[[]]}'))).to.throw(
      Error,
      /rule\.or\[0\] must be a rule object/,
    );
  });

  it("rejects an operand no provider records, alone or in a list or a nested rule", () => {
    expect(() => compile({ field: "amount", equals: 41n })).to.throw(
      Error,
      /Malformed row rule: equals must hold plain values/,
    );
    expect(() => compile({ field: "amount", in: [41, Symbol("x")] })).to.throw(
      Error,
      /Malformed row rule: in must hold plain values/,
    );
    expect(() =>
      compile({ not: { field: "amount", notEquals: () => 1 } }),
    ).to.throw(Error, /Malformed row rule: notEquals must hold plain values/);
  });

  it("keeps compiling a valid rule that carries a shadowed operator", () => {
    expect(
      compile({
        field: "amount",
        equals: 41,
        and: [{ field: "a", equals: 1 }],
      }),
    ).to.deep.equal(field("a").eq(1));
  });
});

const SCHEMA = "footer-summary-test";
const TABLE = "footer-lines";

@RegisterTable(TABLE, SCHEMA)
class Line extends Table {
  @Field("number")
  declare price: number;

  @Field("number")
  declare quantity: number;
}
class LineModel extends BasicDataModel(Line, TABLE) {}

class LineAPI extends DataController(
  Line,
  {},
  Controller("/footer-summary-test"),
) {
  @ModelReference()
  @Model(LineModel)
  declare model: LineModel;

  @Access(AccessMode.ReadOnly)
  declare price: number;

  @Computed((row) =>
    row.key<Line, "price">("price").mul(row.key<Line, "quantity">("quantity")),
  )
  declare total: number;

  @Filter((_ctx, row, _key, value) => row.gt(Number(value)))
  @Sortable()
  @Computed((row) => row.key<Line, "quantity">("quantity").mul(10))
  declare quantity: number;
}

describe("[unit] dms-base — footer summary figures", () => {
  const controller = new LineAPI();

  before(async () => {
    await RegisterSchema(SCHEMA);
    const schema = Schema.get(SCHEMA);
    if (!schema) throw new Error("Missing test schema");
    controller.model = new LineModel(schema.instance());
    await controller.model.insert([
      { price: 1000, quantity: 3 },
      { price: 1500, quantity: 2 },
    ]);
  });

  it("sums a computed column over the values its rows show, and a stored one as before (fails when the sum reads the stored field, which a computed column has none of)", async () => {
    const figures = await summarizeWithSearch(
      controller,
      requestContextFixture(new URL("http://localhost/summary")),
      {},
      {
        total: { label: "Total", field: "total", op: "sum" },
        price: { label: "Price", field: "price", op: "sum" },
      },
    );
    expect(figures).to.deep.equal({ total: 6000, price: 2500 });
  });

  it("computes a column once when the list already filters or sorts by it (fails when a column that reads its own stored field is computed a second time)", async () => {
    const quantityOf = (params: Parameters.ListParameters) =>
      summarizeWithSearch(
        controller,
        requestContextFixture(new URL("http://localhost/summary")),
        params,
        { quantity: { label: "Quantity", field: "quantity", op: "sum" } },
      );
    expect(await quantityOf({})).to.deep.equal({ quantity: 50 });
    expect(
      await quantityOf({ filters: { quantity: ["25", "greater_than"] } }),
    ).to.deep.equal({ quantity: 30 });
    expect(
      await quantityOf({ sortKey: "quantity", sortDirection: "asc" }),
    ).to.deep.equal({ quantity: 50 });
  });
});
