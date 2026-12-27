import { expect } from "chai";
import type { DataTypeDescriptor } from "@antelopejs/interface-dms-builder";
import { GetCatalog } from "../../../implementations/dms-builder";
import { createFixture, destroyFixture } from "./harness";

let dataTypes: DataTypeDescriptor[] = [];

describe("a DataType whose options are an intersection or belong to the class it extends: listed without any, a caller cannot know the ones it takes", () => {
  before(async function () {
    this.timeout(60_000);
    createFixture();
    ({ dataTypes } = await GetCatalog());
  });

  after(() => destroyFixture());

  it("lists the options of a price and a percentage, beside the ones of the number they extend", () => {
    const optionsOf = (id: string) =>
      Object.keys(dataTypes.find((type) => type.id === id)?.config ?? {});
    const shared = optionsOf("number");
    expect(shared).to.include("min");
    expect(optionsOf("percentage")).to.have.members(shared);
    expect(optionsOf("price")).to.include.members([
      ...shared,
      "currency",
      "currencyFrom",
      "unit",
    ]);
  });
});
