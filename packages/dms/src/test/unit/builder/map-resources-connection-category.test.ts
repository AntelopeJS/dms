import { expect } from "chai";
import {
  CreateCategory,
  ListPages,
  ListResources,
  MapResources,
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

const SECOND_MODULE = "more-tables";
const TABLES = [
  textTable("sales", "seats", ["a"]),
  textTable("sales", "users", ["a"]),
];

describe("mapping a table whose page has no category to go in: a mapping that finds out after it wrote the tables leaves them without a page", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createFixture({ modules: [MODULE, SECOND_MODULE] });
  });

  after(removeCatalog);

  it("refuses a connection whose name cannot name a category, and writes the page in the one sent", async () => {
    connectCatalog(TABLES, "shop_main");
    const seats = listing("sales.seats", ["a"]);
    const refused = await MapResources(mappingOf([seats], "shop_main"));
    expect(refused.ok, "the mapping is ok").to.equal(false);
    expect(answerText(refused)).to.include("category");
    expect(await ListResources()).to.deep.equal([]);
    const section = expectOk(
      await CreateCategory({
        name: "sales",
        displayName: "Sales",
        module: MODULE,
      }),
      "CreateCategory",
    );
    const sent = mappingOf([{ ...seats, category: section.ref }], "shop_main");
    expectOk(await MapResources(sent), "with a category");
    expectOk(
      await MapResources(mappingOf([seats], "shop_main")),
      "a remap that leaves the category out",
    );
    expect(await ListPages()).to.have.length(1);
  });

  it("writes a stats-only table of such a connection", async () => {
    connectCatalog(TABLES, "shop_main");
    const mapped = await MapResources(
      mappingOf(
        [listing("sales.seats", ["a"], { tableView: false })],
        "shop_main",
      ),
    );
    expect(expectOk(mapped, "MapResources").resources).to.have.length(1);
  });

  it("refuses a second module of the connection, whose category the first one declares", async () => {
    connectCatalog(TABLES);
    expectOk(
      await MapResources(mappingOf([listing("sales.seats", ["a"])])),
      "first module",
    );
    const refused = await MapResources({
      ...mappingOf([listing("sales.users", ["a"])]),
      module: SECOND_MODULE,
    });
    expect(refused.ok, "the second module is ok").to.equal(false);
    expect(answerText(refused)).to.include(MODULE);
    expect(await ListResources()).to.have.length(1);
  });
});
