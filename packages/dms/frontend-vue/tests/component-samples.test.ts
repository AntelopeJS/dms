import { describe, expect, it } from "vitest";
import {
  parseComponentSamples,
  sampleCardId,
} from "../layers/dms-ui/app/entries/utils/componentSamples";

const FIXTURE_ROUTE = "/api/mockup/demo/pages/sample/fixtures/customers";

const TABLE_SAMPLE = {
  kind: "block",
  type: "TableView",
  id: "default",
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

  it("reads the tab a sample is: its id, its label and whether it draws a loading block (fails when a tab loses its id or its loading mark)", () => {
    const tab = {
      ...TABLE_SAMPLE,
      id: "loading",
      label: "Loading",
      loading: true,
    };

    expect(parseComponentSamples({ samples: [tab] })).toEqual([tab]);
  });

  it("drops a sample that names no type, no id, no tree or a batch that is no JSON, a label that is no text and a loading mark that is not true, and keeps the others (fails when one bad sample empties every preview, or a tab with no id is let through)", () => {
    const { id: _id, ...unnamed } = TABLE_SAMPLE;
    const parsed = parseComponentSamples({
      samples: [
        { ...TABLE_SAMPLE, type: 4 },
        unnamed,
        { ...TABLE_SAMPLE, id: 1 },
        { ...TABLE_SAMPLE, label: 2 },
        { ...TABLE_SAMPLE, loading: false },
        { ...TABLE_SAMPLE, tree: "TableView" },
        { ...TABLE_SAMPLE, fixtures: [] },
        { ...TABLE_SAMPLE, type: "Card" },
      ],
    });

    expect(
      parsed?.map((sample) => sample.kind === "block" && sample.type),
    ).toEqual(["Card"]);
  });

  it("reads an answer with no samples as an empty list and any other answer as none (fails when a failed read passes as a catalog with no previews)", () => {
    expect(parseComponentSamples({ samples: [] })).toEqual([]);
    expect(parseComponentSamples({ blocks: [] })).toBeUndefined();
    expect(parseComponentSamples(undefined)).toBeUndefined();
  });

  it("reads a module component's tab by its component name, and files it under the card of the component, not of a block type of that name (fails when a component entry, which has no type, is dropped as malformed, or filed under the block's card)", () => {
    const meter = {
      kind: "component",
      component: "TableView",
      id: "default",
      tree: { componentName: "TableView", options: { seats: 8 } },
      fixtures: {},
    };
    const parsed = parseComponentSamples({ samples: [TABLE_SAMPLE, meter] });

    expect(parsed).toEqual([TABLE_SAMPLE, meter]);
    expect(parsed?.map(sampleCardId)).toEqual([
      "block:TableView",
      "component:TableView",
    ]);
  });

  it("drops an entry of no known kind, a block with no type and a component with no name (fails when an entry is read as a block for want of a kind, or a component with a block's type passes)", () => {
    const { kind: _kind, ...unkinded } = TABLE_SAMPLE;
    const { type: _type, ...untyped } = TABLE_SAMPLE;
    const parsed = parseComponentSamples({
      samples: [
        unkinded,
        { ...TABLE_SAMPLE, kind: "page" },
        { ...TABLE_SAMPLE, kind: "component" },
        untyped,
        { ...TABLE_SAMPLE, type: "Card" },
      ],
    });

    expect(
      parsed?.map((sample) => sample.kind === "block" && sample.type),
    ).toEqual(["Card"]);
  });
});
