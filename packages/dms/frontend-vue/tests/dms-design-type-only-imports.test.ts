import { describe, expect, it } from "vitest";
import { layersWithValueImports } from "./helpers/dms-design-value-imports";

describe("@antelopejs/dms-design in the dashboard's browser code", () => {
  it("is imported for types only under layers/, which the dev dashboard cannot value-import from its CommonJS build", () => {
    expect(layersWithValueImports()).toEqual([]);
  });
});
