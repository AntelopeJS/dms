import { describe, expect, it } from "vitest";
import { isGroupedConfig } from "../layers/dms-ui/app/entries/composables/table-view/utils/displayOptions";

describe("grouped display options guard", () => {
  it("accepts an order of the badge's items or of values", () => {
    expect(isGroupedConfig({ groupByField: "status", order: "items" })).toBe(
      true,
    );
    expect(
      isGroupedConfig({ groupByField: "status", order: ["a", 2, false] }),
    ).toBe(true);
  });

  it("refuses an order that is no list of values (fails when the guard leaves order unchecked)", () => {
    expect(isGroupedConfig({ groupByField: "status", order: "badge" })).toBe(
      false,
    );
    expect(
      isGroupedConfig({ groupByField: "status", order: [{ value: "a" }] }),
    ).toBe(false);
  });
});
