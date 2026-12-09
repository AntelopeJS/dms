import { describe, expect, it } from "vitest";
import { mockupMenu } from "../layers/dms-layout/app/entries/components/layout/mockupMenu";
import type { PreviewNavigation } from "../layers/dms-ui/app/entries/utils/blockPreview";

const MESSAGES = new Map([
  ["en", new Map([["HELIO.NAV.ROOT", "Helio"]])],
  ["fr", new Map([["HELIO.NAV.ROOT", "Hélio"]])],
]);

const NAVIGATION: PreviewNavigation = {
  sections: [
    {
      category: { id: "root", title: "$HELIO.NAV.ROOT" },
      items: [{ id: "dashboard", label: "Dashboard" }],
    },
  ],
};

function headerLabels(locale: string): unknown[] {
  const menu = mockupMenu(NAVIGATION, {
    defaultSection: "Pages",
    emptySection: "No page yet",
    select: () => {},
    translate: (title) =>
      title.startsWith("$")
        ? (MESSAGES.get(locale)?.get(title.slice(1)) ?? title)
        : title,
  });
  return menu.groups
    .flat()
    .filter((item) => item.type === "label")
    .map((item) => item.label);
}

describe("the section header of a built page's category", () => {
  it("shows the translated label of a $ key, in each language, never the key", () => {
    expect(headerLabels("en")).toEqual(["Helio"]);
    expect(headerLabels("fr")).toEqual(["Hélio"]);
  });
});
