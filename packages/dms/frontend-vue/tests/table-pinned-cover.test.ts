import { describe, expect, it } from "vitest";
import { tableThemePinnedCell } from "./helpers/tableThemeSlot";

describe.each(["left", "right"] as const)("a cell pinned %s", (side) => {
  const classes = tableThemePinnedCell(side);

  it("is read whole: its classes hold the sticky layer and the tints of a selected, an open and an expanded row (fails when the helper reads no classes, which would pass every check below)", () => {
    expect(classes).toContain("sticky");
    expect(classes).toContain("group-data-[expanded=true]:bg-elevated");
    expect(classes.filter((name) => name.includes("color-mix"))).toHaveLength(
      2,
    );
  });

  it("covers what scrolls under it with the cover surface (fails when it reads --dms-surface-card, which a translucent card lets the cells beneath show through)", () => {
    expect(classes).toContain("bg-(--dms-surface-cover)");
    expect(classes.join(" ")).not.toContain("--dms-surface-card");
  });

  it("filters no backdrop of its own, since every pinned cell of a table would be one filtered layer (fails when the cell carries dms-surface-backdrop)", () => {
    expect(classes).not.toContain("dms-surface-backdrop");
  });

  it("mixes the selected and the open tint over the cover, so a tinted pinned cell stays opaque (fails when the tint mixes over the card)", () => {
    for (const mix of classes.filter((name) => name.includes("color-mix"))) {
      expect(mix).toContain("var(--dms-surface-cover)");
    }
  });
});
