/**
 * The empty state of a horizontally scrolled table: its body resets the
 * `nowrap` the table root sets, so the description wraps inside the viewport.
 *
 * @packageDocumentation
 */
import { describe, expect, it } from "vitest";
import { tableThemeSlot } from "./helpers/tableThemeSlot";

describe("table theme", () => {
  it("wraps the empty body under a nowrap table root", () => {
    expect(tableThemeSlot("tableRoot")).toContain("whitespace-nowrap");
    expect(tableThemeSlot("emptyBody")).toContain("whitespace-normal");
  });
});
