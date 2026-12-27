import { describe, expect, it } from "vitest";
import { applyMockupEdit } from "../layers/dms-ui/app/entries/utils/mockupEdit";
import {
  nodeAt,
  type MockupSpecDocument,
} from "../layers/dms-ui/app/entries/utils/mockupSpec";

const CARD = "/pages/0/tree/0";
const FOOT = `${CARD}/children/1`;
const foot = { id: "foot", type: "HStack", slot: "footer" };
const slotted: MockupSpecDocument = {
  version: 1,
  pages: [
    {
      id: "orders",
      title: "Orders",
      tree: [
        { type: "Card", children: [{ id: "body", type: "Text" }, foot] },
        { type: "GridRow", children: [] },
      ],
    },
  ],
};

describe("a block in a slot of its parent", () => {
  it("leaves the slot when it moves to another parent (fails when the new parent, which has no such slot, draws an error in its place)", () => {
    const { spec, select } = applyMockupEdit(slotted, {
      kind: "moveNode",
      from: FOOT,
      parent: "/pages/0/tree/1",
      index: 0,
    });
    expect(nodeAt(spec, select ?? "")).toEqual({ id: "foot", type: "HStack" });
  });

  it("keeps the slot when it moves among its siblings (fails when a reorder empties the slot)", () => {
    const { spec, select } = applyMockupEdit(slotted, {
      kind: "moveNode",
      from: FOOT,
      parent: CARD,
      index: 0,
    });
    expect(nodeAt(spec, select ?? "")).toEqual(foot);
  });

  it("keeps the slot to itself when it is duplicated (fails when the copy takes the slot too, which draws only one of them)", () => {
    const { spec, select } = applyMockupEdit(slotted, {
      kind: "duplicateNode",
      pointer: FOOT,
    });
    expect(nodeAt(spec, FOOT)).toEqual(foot);
    expect(select).toBe(`${CARD}/children/2`);
    expect(nodeAt(spec, `${CARD}/children/2`)?.type).toBe("HStack");
    expect(nodeAt(spec, `${CARD}/children/2`)?.slot).toBeUndefined();
  });
});
