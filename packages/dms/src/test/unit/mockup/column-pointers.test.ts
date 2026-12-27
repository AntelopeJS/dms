import { expect } from "chai";
import { compiled, spec, table } from "../../helpers/mockup-issues";

const AT = "/pages/0/tree/0/options";

describe("[unit] mockup tables: where a column's issue points", () => {
  it("escapes a column key as a JSON pointer does, in a table and a grid (fails when a/b points into a column a)", () => {
    const columns = { "a/b~c": { type: "nonsense" } };
    const grid = {
      type: "Matrix",
      options: { fetchUrl: "fixture:orders", columns },
    };

    expect(
      compiled(spec([table({ columns }), grid])).map(({ path }) => path),
    ).to.deep.equal([
      "/pages/0/tree/0/options/columns/a~1b~0c/type",
      "/pages/0/tree/1/options/columns/a~1b~0c/type",
    ]);
  });

  it("reports the fixture a relation column lacks once, at its rows (fails when the column's type is blamed too)", () => {
    const columns = {
      owner: {
        type: "relation",
        typeOptions: {
          rows: "fixture:people",
          keyMapping: { label: "name", value: "_id" },
        },
      },
    };

    expect(
      compiled(spec([table({ columns })])).map(({ path }) => path),
    ).to.deep.equal([`${AT}/columns/owner/typeOptions/rows`]);
  });
});
