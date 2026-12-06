import { expect } from "chai";
import { structureOf } from "../../../mcp/data/result-structure";

describe("[unit] the structure of a data_compute result", () => {
  for (const [type, value] of [
    ["null", null],
    ["boolean", true],
    ["number", 4471.5],
    ["string", "zq-canary"],
  ] as const) {
    it(`gives a ${type} its type alone (fails if the value or its length is kept)`, () => {
      expect(structureOf(value)).to.deep.equal({ type });
    });
  }

  it("gives an array its length and the sorted distinct types of its items, never an item", () => {
    expect(
      structureOf(["zq-a", 7, "zq-b", null, { zq: 1 }, [2], false, 8]),
    ).to.deep.equal({
      type: "array",
      length: 8,
      itemTypes: ["array", "boolean", "null", "number", "object", "string"],
    });
    expect(structureOf([])).to.deep.equal({
      type: "array",
      length: 0,
      itemTypes: [],
    });
  });

  it("gives an object its key count and not one of its keys, which a grouping takes from the rows (fails if the keys are listed)", () => {
    const structure = structureOf({ "zq-key-a": 1, "zq-key-b": "zq-value" });
    expect(structure).to.deep.equal({ type: "object", keyCount: 2 });
    expect(JSON.stringify(structure)).to.not.include("zq-");
  });

  it("tells an array from an object and an empty object from a null", () => {
    expect(structureOf({})).to.deep.equal({ type: "object", keyCount: 0 });
    expect(structureOf({ 0: "a" })).to.deep.equal({
      type: "object",
      keyCount: 1,
    });
    expect(structureOf(null)).to.deep.equal({ type: "null" });
  });
});
