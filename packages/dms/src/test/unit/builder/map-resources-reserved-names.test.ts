import { expect } from "chai";
import {
  ListResources,
  MapResources,
  PreviewMapResources,
} from "../../../implementations/dms-builder";
import { createFixture, expectOk } from "./harness";
import {
  answerText,
  connectCatalog,
  listing,
  mappingOf,
  removeCatalog,
  textTable,
} from "./helpers/mapped-catalog";
import { MODULE, OP_TIMEOUT } from "./mapped-database";

async function mappedTables(): Promise<string[]> {
  return (await ListResources()).map((resource) => resource.tableName).sort();
}

describe("mapping tables and columns named as the generated code or the language names something else: a mapping that writes them as they come fails the whole call on a compiler error", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createFixture({ modules: [MODULE] });
  });

  after(removeCatalog);

  it("skips a table whose class name the generated files use, asks for a className, and writes the others", async () => {
    connectCatalog([
      textTable("sales", "tables", ["a"]),
      textTable("sales", "models", ["a"]),
      textTable("sales", "columns", ["a"]),
      textTable("sales", "switches", ["a"]),
      textTable("sales", "users", ["a"]),
    ]);
    const mapped = await MapResources(
      mappingOf([
        listing("sales.tables", ["a"]),
        listing("sales.models", ["a"]),
        listing("sales.columns", ["a"]),
        listing("sales.switches", ["a"], { className: "switch" }),
        listing("sales.users", ["a"]),
      ]),
    );
    expectOk(mapped, "MapResources");
    expect(await mappedTables()).to.deep.equal(["users"]);
    for (const name of ["Table", "Model", "Column", "switch"]) {
      expect(answerText(mapped)).to.include(`className: \\"${name}\\"`);
    }
  });

  it("maps a table named records, and asks for a className once a column of it is an object", async () => {
    const records = textTable("sales", "records", ["a"]);
    connectCatalog([
      {
        ...records,
        columns: [
          ...records.columns,
          {
            ...records.columns[1],
            name: "meta",
            accepts: [{ declared: "object" }],
          },
        ],
      },
    ]);
    expectOk(
      await MapResources(mappingOf([listing("sales.records", ["a"])])),
      "without the object",
    );
    const refused = await MapResources(
      mappingOf([listing("sales.records", ["a", "meta"])]),
    );
    expect(refused.ok).to.equal(false);
    expect(answerText(refused)).to.include("className");
  });

  it("declares a column named table on the table class alone", async () => {
    connectCatalog([textTable("sales", "seats", ["table", "a"])]);
    const mapped = expectOk(
      await MapResources(mappingOf([listing("sales.seats", ["table", "a"])])),
      "MapResources",
    );
    expect(mapped.leftOut.map(({ column }) => column)).to.deep.equal(["table"]);
  });

  it("skips a table asked for a constructor column or one column twice, in the preview too", async () => {
    connectCatalog([
      textTable("sales", "plans", ["constructor", "a"]),
      textTable("sales", "seats", ["a"]),
      textTable("sales", "users", ["a"]),
    ]);
    const refusedAlone = [
      listing("sales.plans", ["constructor", "a"]),
      listing("sales.seats", ["a", "a"]),
    ];
    for (const resource of refusedAlone) {
      const preview = await PreviewMapResources(mappingOf([resource]));
      expect(preview.ok, `${resource.relation} previews`).to.equal(false);
    }
    const mapped = await MapResources(
      mappingOf([...refusedAlone, listing("sales.users", ["a"])]),
    );
    expectOk(mapped, "MapResources");
    expect(await mappedTables()).to.deep.equal(["users"]);
  });
});
