import { expect } from "chai";
import { UpdateDesign } from "../../../implementations/dms-builder";
import {
  createDesignFixture,
  designFileNames,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "./helpers/design-harness";

const TOKEN = { $type: "dimension", $value: { value: 1, unit: "px" } };

describe("a token group that holds only a property the compiler does not support; a merge that drops the group as empty answers ok and stores nothing", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("refuses the update at that property, and writes nothing", async () => {
    for (const property of ["$root", "$ref", "$extends"]) {
      const result = await UpdateDesign({
        action: "Add a token",
        tokens: { base: { brand: { [property]: TOKEN } } },
      });
      expect(
        !result.ok &&
          result.error.code === "invalid_config" &&
          result.error.issues.map((issue) => issue.pointer),
        property,
      ).to.deep.equal([`design/tokens/base.tokens.json#/brand/${property}`]);
    }
    expect(designFileNames()).to.deep.equal([]);
  });
});
