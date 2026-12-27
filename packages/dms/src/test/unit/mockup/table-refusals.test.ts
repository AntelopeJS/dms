import { expect } from "chai";
import type { Json, JsonObject } from "../../../mockup";
import { compiled, spec, table } from "../../helpers/mockup-issues";

const AT = "/pages/0/tree/0/options";

const BADGE = {
  kind: "badge",
  items: [{ value: "new", label: "New", tone: "info" }],
};

const STAGE = { type: "select", sortable: true, display: BADGE };

const SEVERAL = { ...STAGE, typeOptions: { multiple: true } };

function pathsOf(options: JsonObject): string[] {
  return compiled(spec([table(options)])).map(({ path }) => path);
}

const values = (count: number): Json[] =>
  Array.from({ length: count }, (_, index) => `v${index}`);

describe("[unit] mockup tables: options the real TableView refuses", () => {
  it("refuses a kanban and an order by items on a column of several values, and takes both on one value (fails when only the column's type is read)", () => {
    const board = (stage: JsonObject): JsonObject => ({
      columns: { stage },
      kanban: { groupByField: "stage" },
    });
    const groups = (stage: JsonObject): JsonObject => ({
      columns: { stage },
      grouped: { groupByField: "stage", order: "items" },
    });

    expect(pathsOf(board(SEVERAL))).to.deep.equal([
      `${AT}/kanban/groupByField`,
    ]);
    expect(pathsOf(groups(SEVERAL))).to.deep.equal([`${AT}/grouped/order`]);
    expect(pathsOf(board(STAGE))).to.deep.equal([]);
    expect(pathsOf(groups(STAGE))).to.deep.equal([]);
  });

  it("refuses an order that repeats a value, at the second one, or lists more than 50 (fails when the list passes and the built page does not start)", () => {
    const ordered = (order: Json[]): JsonObject => ({
      columns: { stage: STAGE },
      grouped: { groupByField: "stage", order },
    });

    expect(pathsOf(ordered(["a", "b", "a"]))).to.deep.equal([
      `${AT}/grouped/order/2`,
    ]);
    expect(pathsOf(ordered([1, "1"]))).to.deep.equal([]);
    expect(pathsOf(ordered(values(50)))).to.deep.equal([]);
    expect(pathsOf(ordered(values(51)))).to.deep.equal([`${AT}/grouped/order`]);
  });

  it("refuses a pinnedLabel with no pinned group (fails when the label is dropped in silence)", () => {
    expect(
      pathsOf({
        columns: { stage: STAGE },
        grouped: { groupByField: "stage", pinnedLabel: "First" },
      }),
    ).to.deep.equal([`${AT}/grouped/pinnedLabel`]);
  });

  it("refuses a quick filter on a column that does not filter, and takes one that does (fails when only an unknown column is refused)", () => {
    const filtered = (filterable: boolean): JsonObject => ({
      columns: { stage: { ...STAGE, filterable } },
      quickFilters: [{ field: "stage" }],
    });

    expect(pathsOf(filtered(false))).to.deep.equal([
      `${AT}/quickFilters/0/field`,
    ]);
    expect(pathsOf(filtered(true))).to.deep.equal([]);
  });
});
