import { expect } from "chai";
import { structureOf } from "../../../mcp/data";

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

  it("gives an array the sorted distinct types of its items, never an item", () => {
    expect(
      structureOf(["zq-a", 7, "zq-b", null, { zq: 1 }, [2], false, 8]),
    ).to.deep.equal({
      type: "array",
      itemTypes: ["array", "boolean", "null", "number", "object", "string"],
    });
    expect(structureOf([])).to.deep.equal({ type: "array", itemTypes: [] });
  });

  it("gives an array the same structure whatever its length, which a script can take from a value (fails if the length is kept)", () => {
    for (const length of [120, 80]) {
      expect(structureOf(Array.from({ length }, () => null))).to.deep.equal({
        type: "array",
        itemTypes: ["null"],
      });
    }
  });

  it("gives an object its type alone, neither its keys nor their count, which a script can take from a value (fails if the keys or their count are kept)", () => {
    const structure = structureOf({ "zq-key-a": 1, "zq-key-b": "zq-value" });
    expect(structure).to.deep.equal({ type: "object" });
    expect(JSON.stringify(structure)).to.not.include("zq-");
    for (const length of [120, 80]) {
      expect(
        structureOf(
          Object.fromEntries(Array.from({ length }, (_, key) => [key, 0])),
        ),
      ).to.deep.equal({ type: "object" });
    }
  });

  it("tells an array from an object and an empty object from a null", () => {
    expect(structureOf({})).to.deep.equal({ type: "object" });
    expect(structureOf({ 0: "a" })).to.deep.equal({ type: "object" });
    expect(structureOf(null)).to.deep.equal({ type: "null" });
  });
});
