/**
 * The empty state of a horizontally scrolled table: its body resets the
 * `nowrap` the table root sets, so the description wraps inside the viewport.
 *
 * @packageDocumentation
 */
import { describe, expect, it } from "vitest";
import { theme } from "../layers/dms-ui/app/build/components/table/tableComponentTheme";

describe("table theme", () => {
  it("wraps the empty body under a nowrap table root", () => {
    const slots = theme();
    expect(slots.tableRoot()).toContain("whitespace-nowrap");
    expect(slots.emptyBody().split(" ")).toContain("whitespace-normal");
  });
});
