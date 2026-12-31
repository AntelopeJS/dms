// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  matchShortcuts,
  type MockupView,
} from "../layers/dms-ui/app/entries/utils/mockupShortcuts";

const VIEWS: readonly MockupView[] = [
  "current",
  "version",
  "overview",
  "overview_version",
  "preview",
  "database",
  "design",
  "flows",
];

describe("the shortcut that closes the floating panel", () => {
  it.each(VIEWS)(
    "is tried before every other Escape shortcut in the %s view (fails when Escape steps back from the selection, closes the page or leaves Preview before it closes the open panel)",
    (view) => {
      const fired = matchShortcuts(
        new KeyboardEvent("keydown", { key: "Escape" }),
        view,
      );
      expect(fired[0]).toBe("close_panel");
    },
  );

  it("fires on Escape alone (fails when another key closes the panel)", () => {
    for (const key of ["Enter", "Delete", "x", "["]) {
      expect(
        matchShortcuts(new KeyboardEvent("keydown", { key }), "current"),
      ).not.toContain("close_panel");
    }
  });

  it("leaves Escape to an open menu, popover or dialog (fails when Escape closes the panel under an open menu)", () => {
    const layer = document.createElement("div");
    layer.setAttribute("data-dismissable-layer", "");
    document.body.append(layer);
    try {
      expect(
        matchShortcuts(
          new KeyboardEvent("keydown", { key: "Escape" }),
          "design",
        ),
      ).toEqual([]);
    } finally {
      layer.remove();
    }
  });
});
