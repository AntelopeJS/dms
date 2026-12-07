// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  collectPreviewIssues,
  resolvePreviewTree,
  type PreviewBlockTypes,
} from "../layers/dms-ui/app/entries/utils/blockPreview";

const BLOCK_TYPES: PreviewBlockTypes = {
  Card: { componentName: "dms-card-block", slots: ["actions", "footer"] },
};

describe("sketch nodes", () => {
  it("resolves a sketch node to a sketch, not an unknown block", () => {
    const [node] = resolvePreviewTree(
      { type: "sketch", options: { html: "<p>Hi</p>", css: "p{color:red}" } },
      BLOCK_TYPES,
    );
    expect(node.issue).toBeUndefined();
    expect(node.sketch).toEqual({
      html: "<p>Hi</p>",
      css: "p{color:red}",
      height: 320,
    });
    expect(node.componentName).toBeUndefined();
  });

  it("keeps the caption and clamps the height to the sketch bounds", () => {
    const heights = [10, 5000, 410.4, "tall"].map(
      (height) =>
        resolvePreviewTree(
          {
            type: "sketch",
            options: { html: "", caption: "x".repeat(300), height },
          },
          BLOCK_TYPES,
        )[0].sketch,
    );
    expect(heights.map((sketch) => sketch?.height)).toEqual([
      80, 3000, 410, 320,
    ]);
    expect(heights[0]?.caption).toHaveLength(200);
  });

  it.each([
    ["no options", undefined],
    ["no html", { css: "p{}" }],
    ["a html that is not a string", { html: 3 }],
  ])("refuses a sketch with %s and says why", (_label, options) => {
    const nodes = resolvePreviewTree(
      { type: "sketch", ...(options && { options }) },
      BLOCK_TYPES,
    );
    expect(nodes[0].sketch).toBeUndefined();
    expect(collectPreviewIssues(nodes)).toEqual([
      { key: "invalid_sketch", name: "sketch" },
    ]);
  });

  it("keeps the slot and span of a sketch placed in a container", () => {
    const [card] = resolvePreviewTree(
      {
        type: "Card",
        children: [
          {
            id: "mock",
            type: "sketch",
            slot: "footer",
            colSpan: 2,
            options: { html: "<b>x</b>" },
          },
        ],
      },
      BLOCK_TYPES,
    );
    expect(card.children[0]).toMatchObject({
      id: "mock",
      slot: "footer",
      colSpan: 2,
      sketch: { html: "<b>x</b>" },
    });
  });
});
