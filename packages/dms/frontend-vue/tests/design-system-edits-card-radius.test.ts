import { describe, expect, it } from "vitest";
import { patchOf } from "../layers/dms-ui/app/entries/utils/designSystemEdits";
import { compiledComponents, mergeGroup } from "./helpers/mockup-design-values";

describe("the radius edit and the card atom", () => {
  it("leaves no card atom radius to win over the card token, whether the design sets one or not (fails when a preset's card keeps its own radius)", () => {
    const withRadius = { components: { card: { "*": { radius: "lg" } } } };
    const without = { components: {} };
    const patch = patchOf({ kind: "radius", px: 0 }).theme ?? {};
    expect(compiledComponents(withRadius.components).css).toContain(
      "border-radius",
    );
    for (const theme of [withRadius, without]) {
      const { components } = mergeGroup(theme, patch);
      expect(compiledComponents(components ?? {}).css).not.toContain(
        "border-radius",
      );
    }
  });
});
