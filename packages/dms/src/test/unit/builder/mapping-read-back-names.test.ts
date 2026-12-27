import { expect } from "chai";
import { GetMapping, MapResources } from "../../../implementations/dms-builder";
import { createFixture, expectOk } from "./harness";
import {
  connectCatalog,
  listing,
  mappingOf,
  removeCatalog,
  textTable,
} from "./helpers/mapped-catalog";
import { MODULE, OP_TIMEOUT } from "./mapped-database";

describe("reading back a mapping whose names need escapes or hold a dot: a reader that takes the source text for the name loses the column or the table", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createFixture({ modules: [MODULE] });
  });

  after(removeCatalog);

  it("includes each column under the name the database gives it", async () => {
    const columns = ['size"', "back\\slash", "two\nlines", "it's"];
    connectCatalog([textTable("sales", "seats", columns)]);
    expectOk(
      await MapResources(mappingOf([listing("sales.seats", columns)])),
      "MapResources",
    );
    const read = expectOk(await GetMapping("shop", MODULE), "GetMapping");
    expect(read[0].included).to.include.members(columns);
  });

  it("finds a table of a schema whose name holds a dot", async () => {
    connectCatalog([textTable("my.app", "seats", ["a"])]);
    expectOk(
      await MapResources(mappingOf([listing("my.app.seats", ["a"])])),
      "MapResources",
    );
    const read = await GetMapping("shop", MODULE);
    expect(
      expectOk(read, "GetMapping").map(({ resource }) => resource.relation),
    ).to.deep.equal(["my.app.seats"]);
    expect(read.ok && read.warnings).to.equal(undefined);
  });
});
