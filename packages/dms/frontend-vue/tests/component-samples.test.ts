import { describe, expect, it } from "vitest";
import { parseComponentSamples } from "../layers/dms-ui/app/entries/utils/componentSamples";

const FIXTURE_ROUTE = "/api/mockup/demo/pages/sample/fixtures/customers";

const TABLE_SAMPLE = {
  type: "TableView",
  tree: {
    type: "TableView",
    options: { fetchUrl: FIXTURE_ROUTE },
  },
  fixtures: { [FIXTURE_ROUTE]: [{ id: "1", name: "Ada" }] },
};

describe("the samples of the block cards", () => {
  it("reads a type with its tree and its fixture batch (fails when the batch is cut away and the table preview reads the network)", () => {
    expect(parseComponentSamples({ samples: [TABLE_SAMPLE] })).toEqual([
      TABLE_SAMPLE,
    ]);
  });

  it("accepts a list of nodes as the tree, which the preview draws as it draws a page (fails when only a lone node is let through)", () => {
    const list = { ...TABLE_SAMPLE, tree: [TABLE_SAMPLE.tree] };

    expect(parseComponentSamples({ samples: [list] })).toEqual([list]);
  });

  it("drops a sample that names no type, no tree or a batch that is no JSON, and keeps the others (fails when one bad sample empties every preview)", () => {
    const parsed = parseComponentSamples({
      samples: [
        { ...TABLE_SAMPLE, type: 4 },
        { ...TABLE_SAMPLE, tree: "TableView" },
        { ...TABLE_SAMPLE, fixtures: [] },
        { ...TABLE_SAMPLE, type: "Card" },
      ],
    });

    expect(parsed?.map((sample) => sample.type)).toEqual(["Card"]);
  });

  it("reads an answer with no samples as an empty list and any other answer as none (fails when a failed read passes as a catalog with no previews)", () => {
    expect(parseComponentSamples({ samples: [] })).toEqual([]);
    expect(parseComponentSamples({ blocks: [] })).toBeUndefined();
    expect(parseComponentSamples(undefined)).toBeUndefined();
  });
});
